import { equations } from './equations'
import type { Activation, Flow } from './equations'
import { disturbances, factors } from './factors'

export const epsilon = 0.05
export const interval = 0.1
export const integrationStep = 0.002
export const maxHorizon = 2
export const minHorizon = interval
export const defaultHorizon = 0.4

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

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
  return Array.from({ length: Math.round(maxHorizon / interval) }, () => (
    disturbances.map(({ max, chance, digits, count, shape = 1 }) => {
      if (random() >= chance) return 0
      const fraction = ((random() + random()) / 2) ** shape
      if (count) return Math.min(max, 1 + Math.floor(max * fraction))
      return Number((max * fraction).toFixed(digits))
    })
  ))
}

function flowValue({ terms, shocks }: Flow, state: number[], inputs: number[]) {
  const product = terms.reduce((value, term) => value * activate(term, state[term[1] - 1]), 1)
  const multiplier = shocks.length
    ? shocks.reduce((sum, shock) => sum + inputs[shock - 1], 0)
    : 1
  return product * multiplier
}

function squaredDerivative(state: number[], inputs: number[]) {
  const normalized = state.map((value) => Math.sqrt(clamp(value, epsilon ** 2, 1)))
  return equations.map(({ B, D }) => 2 * (flowValue(B, normalized, inputs) - flowValue(D, normalized, inputs)))
}

function advance(state: number[], inputs: number[], step: number) {
  const k1 = squaredDerivative(state, inputs)
  const k2 = squaredDerivative(state.map((value, i) => value + step * k1[i] / 2), inputs)
  const k3 = squaredDerivative(state.map((value, i) => value + step * k2[i] / 2), inputs)
  const k4 = squaredDerivative(state.map((value, i) => value + step * k3[i]), inputs)
  return state.map((value, i) => clamp(
    value + step * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) / 6,
    epsilon ** 2, 1,
  ))
}

export function availability(lambda: number, mttr: number) {
  return 1 / (1 + lambda * mttr)
}

export type Point = { time: number; values: number[]; availability: number }

export const scenarioLength = (horizon: number) => Math.ceil(Number((horizon / interval).toFixed(10)))

export function simulate(values: number[], horizon: number, scenario: number[][]): Point[] {
  let state = values.map((value, i) => {
    const { min, max } = factors[i]
    return clamp((value - min) / (max - min), epsilon, 1) ** 2
  })

  function sample(time: number): Point {
    const physical = state.map((value, i) => {
      const { min, max } = factors[i]
      return min + Math.sqrt(value) * (max - min)
    })
    return { time, values: physical, availability: availability(physical[5], physical[17]) }
  }

  const points = [sample(0)]
  // Integrate m² to remove the apparent singularity at the lower bound.
  // Each step lies inside one interval of constant external inputs.
  const segmentCount = scenarioLength(horizon)
  for (let segment = 0; segment < segmentCount; segment++) {
    const start = segment * interval
    const end = Math.min((segment + 1) * interval, horizon)
    const steps = Math.ceil(Number(((end - start) / integrationStep).toFixed(10)))
    const step = (end - start) / steps
    const inputs = scenario[segment].map((value, i) => value / disturbances[i].max)

    for (let index = 1; index <= steps; index++) {
      state = advance(state, inputs, step)
      if (index % 5 === 0 || index === steps) {
        points.push(sample(index === steps ? end : start + step * index))
      }
    }
  }
  return points
}
