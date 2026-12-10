import { equations, reliabilityEquation } from './equations'
import type { Activation, Flow } from './equations'
import { disturbances, disturbanceValue, factors, factorSpan, normalizedValue, workloadFactorIndex } from './factors'

export const interval = 0.1
export const integrationStep = 0.001
export const maxEquationStep = 0.00025
export const responseTime = 0.1
export const maxSmoothingFraction = 0.08
export const maxHorizon = 10
export const minHorizon = interval
export const defaultHorizon = 10
export const defaultModelRate = 0.1
export const modelRates = [defaultModelRate, 1]
export const periodicFactorIndex = workloadFactorIndex
export const periodicFactorPeriod = 2

export function speedResponseTime(rate: number) {
  // Allow at least 0.05 equation time units for a response, and at least one integration interval.
  return Math.max(interval, 0.05 / Math.max(rate, defaultModelRate))
}

const intervalsPerTimeUnit = 1 / interval
const intervalTime = (index: number) => index / intervalsPerTimeUnit
const intervalCount = (horizon: number) => {
  const completed = Math.floor(horizon * intervalsPerTimeUnit)
  return horizon > intervalTime(completed) ? completed + 1 : completed
}

function project(value: number, index: number) {
  const { min, max } = factors[index]
  return Math.min(max ?? Infinity, Math.max(min, value))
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
  return disturbances.map(({ max, chance, digits, count, shape = 1 }) => {
    if (random() >= chance) return 0
    const fraction = ((random() + random()) / 2) ** shape
    if (count) return Math.min(max, 1 + Math.floor(max * fraction))
    return Number((max * fraction).toFixed(digits))
  })
}

// Each influence function is divided by its value at the initial normalized state x(0).
function flowValue({ terms, shocks }: Flow, state: number[], inputs: number[], reference: number[]) {
  const product = terms.reduce((value, term) => (
    value * (activate(term, state[term[1] - 1]) / activate(term, reference[term[1] - 1]))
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

// Growth and decline flows of the overall reliability R at the given factor values.
export function reliabilityFlows(state: number[], scenario: number[], initial: number[]) {
  const normalized = state.map(normalizedValue)
  const reference = initial.map(normalizedValue)
  const inputs = scenario.map(normalizedDisturbance)
  return {
    growth: flowValue(reliabilityEquation.B, normalized, inputs, reference),
    decline: flowValue(reliabilityEquation.D, normalized, inputs, reference),
  }
}

function instantaneousTargets(state: number[], inputs: number[], reference: number[]) {
  const normalized = state.map(normalizedValue)
  return equations.map(({ B, D }, i) => factorTarget(
    i, flowValue(B, normalized, inputs, reference), flowValue(D, normalized, inputs, reference),
  ))
}

export function normalizedDisturbance(value: number, index: number) {
  return disturbanceValue(value, index) / disturbances[index].max
}

const strongestInputs = disturbances.map(({ max }, index) => normalizedDisturbance(max, index))
const upperLimits = (reference: number[]) => equations.map(({ B, D }, i) => {
  const { max } = factors[i]
  if (max !== undefined) return max
  // Open scales use the largest target allowed by the scenario input ranges.
  const growth = flowValue(B, factors.map(() => 1), strongestInputs, reference)
  const decline = flowValue(D, factors.map(() => 0), disturbances.map(() => 0), reference)
  return factorTarget(i, growth, decline)
})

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
  values: number[], horizon: number, scenario: number[] = disturbances.map(() => 0), rate = defaultModelRate,
): Point[] {
  let state = values.map(project)
  const points: Point[] = [{ time: 0, values: state }]
  const segmentCount = intervalCount(horizon)
  if (segmentCount <= 0) return points

  const inputs = scenario.map(normalizedDisturbance)
  const reference = state.map(normalizedValue)
  const limits = upperLimits(reference)
  const initialTargets = instantaneousTargets(state, inputs, reference)
  const workloadStart = state[periodicFactorIndex]
  const workloadAtHalfPeriod = initialTargets[periodicFactorIndex]
  function workloadAt(time: number) {
    if (workloadStart === workloadAtHalfPeriod) return workloadStart
    const phase = (time % periodicFactorPeriod) / periodicFactorPeriod
    const weight = Math.sin(Math.PI * phase) ** 2
    return (1 - weight) * workloadStart + weight * workloadAtHalfPeriod
  }

  const motions = state.map((value, i) => {
    // Workload follows its periodic trajectory directly at both stages of the solver.
    const gap = i === periodicFactorIndex ? 0 : initialTargets[i] - value
    return {
      direction: Math.sign(gap),
      limit: gap > 0 ? limits[i] : factors[i].min,
      width: Math.min(Math.abs(gap), maxSmoothingFraction * factorSpan(i)),
    }
  })
  let speeds = desiredSpeeds(state, initialTargets, motions)
  const speedTime = speedResponseTime(rate)
  const stepLimit = Math.min(integrationStep, maxEquationStep / rate)
  const stepsPerInterval = Math.ceil(interval / stepLimit)
  for (let segment = 0; segment < segmentCount; segment++) {
    let time = intervalTime(segment)
    const end = Math.min(horizon, intervalTime(segment + 1))

    for (let index = 1; index <= stepsPerInterval && time < end; index++) {
      // Shortening the horizon keeps the same grid and only shortens the last step.
      const stepEnd = Math.min(end, intervalTime(segment + index / stepsPerInterval))
      const step = stepEnd - time
      const startTargets = instantaneousTargets(state, inputs, reference)
      const startSpeeds = desiredSpeeds(state, startTargets, motions)
      const midpoint = relax(state, motions, speeds, startSpeeds, step / 2, rate, speedTime)
      midpoint.values[periodicFactorIndex] = workloadAt(time + step / 2)
      const middleTargets = instantaneousTargets(midpoint.values, inputs, reference)
      const middleSpeeds = desiredSpeeds(midpoint.values, middleTargets, motions)
      const accepted = relax(state, motions, speeds, middleSpeeds, step, rate, speedTime)
      state = accepted.values
      state[periodicFactorIndex] = workloadAt(stepEnd)
      speeds = accepted.speeds
      points.push({ time: stepEnd, values: state })
      time = stepEnd
    }
  }
  return points
}
