import { equations } from './equations'
import type { Activation, Flow } from './equations'
import { disturbances, disturbanceValue, factors, factorSpan, normalizedValue } from './factors'

export const interval = 0.1
export const integrationStep = 0.001
export const maxEquationStep = 0.00025
export const responseTime = 0.1
export const maxSmoothingFraction = 0.08
export const maxHorizon = 10
export const minHorizon = interval
export const defaultHorizon = 0.4
export const defaultModelRate = 0.1
export const modelRates = [defaultModelRate, 1]

export function speedResponseTime(rate: number) {
  // Allow at least 0.05 equation time units for a response, and at least one scenario interval.
  return Math.max(interval, 0.05 / Math.max(rate, defaultModelRate))
}

const intervalsPerTimeUnit = 1 / interval
export const scenarioTime = (index: number) => index / intervalsPerTimeUnit
export const scenarioLength = (horizon: number) => {
  const completed = Math.floor(horizon * intervalsPerTimeUnit)
  return horizon > scenarioTime(completed) ? completed + 1 : completed
}

function project(value: number, index: number) {
  const { min, max } = factors[index]
  return Math.min(max ?? Infinity, Math.max(min, value))
}

function smoothStep(u: number) {
  return u * u * (3 - 2 * u)
}

export function activate([, , kind, a, b, c, center]: Activation, x: number) {
  switch (kind) {
    case 'power': return a + b * x ** c
    case 'exp': return a * Math.exp(b * x)
    case 'linear': return a + b * x
    case 'log': return a + b * Math.log1p(c * x)
    case 'sigmoid': return a + b / (1 + Math.exp(-c * (x - center)))
    case 'rational': return a + (b * x) / (1 - c * x)
  }
}

export function createScenario(random = Math.random) {
  return Array.from({ length: scenarioLength(maxHorizon) }, () => (
    disturbances.map(({ max, chance, digits, count, shape = 1 }) => {
      if (random() >= chance) return 0
      const fraction = ((random() + random()) / 2) ** shape
      if (count) return Math.min(max, 1 + Math.floor(max * fraction))
      return Number((max * fraction).toFixed(digits))
    })
  ))
}

export type DisturbanceMode = 'varying' | 'fixed' | 'off'

export function appliedScenario(scenario: number[][], mode: DisturbanceMode) {
  if (mode === 'off') return [disturbances.map(() => 0)]
  return mode === 'fixed' ? scenario.slice(0, 1) : scenario
}

const referenceActivations = new Map(
  equations.flatMap(({ B, D }) => [...B.terms, ...D.terms].map((term) => [term[0], activate(term, 0.5)] as const)),
)

function flowValue({ terms, shocks }: Flow, state: number[], inputs: number[]) {
  const product = terms.reduce((value, term) => (
    value * (activate(term, state[term[1] - 1]) / referenceActivations.get(term[0])!)
  ), 1)
  const meanShock = shocks.length
    ? shocks.reduce((sum, shock) => sum + inputs[shock - 1], 0) / shocks.length
    : 0
  return product ** (1 / terms.length) * (1 + meanShock)
}

function factorTarget(index: number, growth: number, decline: number) {
  const { min, max } = factors[index]
  const target = max === undefined ? 0.5 * growth / decline : growth / (growth + decline)
  return min + factorSpan(index) * target
}

function instantaneousTargets(state: number[], inputs: number[]) {
  const normalized = state.map(normalizedValue)
  return equations.map(({ B, D }, i) => factorTarget(i, flowValue(B, normalized, inputs), flowValue(D, normalized, inputs)))
}

function normalizedDisturbance(value: number, index: number) {
  return disturbanceValue(value, index) / disturbances[index].max
}

const strongestInputs = disturbances.map(({ max }, index) => normalizedDisturbance(max, index))
const upperLimits = equations.map(({ B, D }, i) => {
  const { max } = factors[i]
  if (max !== undefined) return max
  // Open scales use the largest target allowed by the scenario input ranges.
  const growth = flowValue(B, factors.map(() => 1), strongestInputs)
  const decline = flowValue(D, factors.map(() => 0), disturbances.map(() => 0))
  return factorTarget(i, growth, decline)
})

function smoothInputs(previous: number[], next: number[], progress: number) {
  if (previous === next || progress >= 1) return next
  const weight = smoothStep(progress)
  return previous.map((value, i) => value + weight * (next[i] - value))
}

type Motion = { direction: number; limit: number; width: number }

function desiredSpeeds(state: number[], targets: number[], motions: Motion[]) {
  return state.map((value, i) => {
    const { direction, limit, width } = motions[i]
    if (direction === 0) return 0

    const gap = direction * (targets[i] - value)
    const limitGap = direction * (targets[i] - limit)
    // Divided difference of (x + hypot(x, width)) / 2, valid also at the limit.
    const total = Math.hypot(gap, width) + Math.hypot(limitGap, width)
    return 0.5 * (1 + (gap + limitGap) / total)
  })
}

function relax(
  state: number[], motions: Motion[], speeds: number[], desired: number[], step: number, rate: number, speedTime: number,
) {
  const speedWeight = -Math.expm1(-step / speedTime)
  const initialTime = speedTime * speedWeight
  const desiredTime = Math.max(0, step - initialTime)
  const values = state.map((value, i) => {
    // Integrate the exponentially changing speed while the desired speed is fixed.
    const exposure = speeds[i] * initialTime + desired[i] * desiredTime
    const weight = -Math.expm1(-rate * exposure / responseTime)
    return value + weight * (motions[i].limit - value)
  })
  return { values, speeds: speeds.map((speed, i) => speed + speedWeight * (desired[i] - speed)) }
}

export type Point = { time: number; values: number[] }

export function simulate(
  values: number[], horizon: number, scenario: number[][], rate = defaultModelRate, mode: DisturbanceMode = 'varying',
): Point[] {
  let state = values.map(project)
  const points: Point[] = [{ time: 0, values: state }]
  const segmentCount = scenarioLength(horizon)
  if (segmentCount <= 0) return points

  const activeScenario = appliedScenario(scenario, mode).slice(0, segmentCount)
  const inputs = activeScenario.map((row) => row.map(normalizedDisturbance))
  const initialTargets = instantaneousTargets(state, inputs[0])
  const motions = state.map((value, i) => {
    const gap = initialTargets[i] - value
    return {
      direction: Math.sign(gap),
      limit: gap > 0 ? upperLimits[i] : factors[i].min,
      width: Math.min(Math.abs(gap), maxSmoothingFraction * factorSpan(i)),
    }
  })
  let speeds = desiredSpeeds(state, initialTargets, motions)
  const speedTime = speedResponseTime(rate)
  const stepLimit = Math.min(integrationStep, maxEquationStep / rate)
  const stepsPerInterval = Math.ceil(interval / stepLimit)
  for (let segment = 0; segment < segmentCount; segment++) {
    const start = scenarioTime(segment)
    const intervalEnd = scenarioTime(segment + 1)
    const end = Math.min(horizon, intervalEnd)
    const duration = intervalEnd - start
    const previous = inputs[mode === 'varying' ? Math.max(0, segment - 1) : 0]
    const next = inputs[mode === 'varying' ? segment : 0]
    let time = start
    let startInputs = previous

    for (let index = 1; index <= stepsPerInterval && time < end; index++) {
      // Shortening the horizon keeps the same grid and only shortens the last step.
      const stepEnd = Math.min(end, scenarioTime(segment + index / stepsPerInterval))
      const step = stepEnd - time
      const middleInputs = smoothInputs(previous, next, (time - start + step / 2) / duration)
      const startTargets = instantaneousTargets(state, startInputs)
      const startSpeeds = desiredSpeeds(state, startTargets, motions)
      const midpoint = relax(state, motions, speeds, startSpeeds, step / 2, rate, speedTime)
      const middleTargets = instantaneousTargets(midpoint.values, middleInputs)
      const middleSpeeds = desiredSpeeds(midpoint.values, middleTargets, motions)
      const accepted = relax(state, motions, speeds, middleSpeeds, step, rate, speedTime)
      state = accepted.values
      speeds = accepted.speeds
      points.push({ time: stepEnd, values: state })
      time = stepEnd
      startInputs = smoothInputs(previous, next, (time - start) / duration)
    }
  }
  return points
}
