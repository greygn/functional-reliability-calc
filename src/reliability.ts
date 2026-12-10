import { reliabilityEquation } from './equations'
import type { Equation } from './equations'
import { disturbances, factors, normalizedValue, workloadFactorIndex } from './factors'
import { reliabilityFlows } from './model'

// For these factors a lower physical value represents better conditions.
export const lowerIsBetter = new Set([1, 3, 6, 7, 8, 12, 14, 17, 18, 19])

export const workloadWeight = 0.25
const otherFactorWeight = (1 - workloadWeight) / (factors.length - 1)

export type ReliabilityMethod = 'weighted' | 'matrix'

// Matrix row: columns m1…m20, then Fak1…Fak6. +1 — growth flow, −1 — decline flow.
export function matrixRow({ B, D }: Equation) {
  const growth = new Set([...B.terms.map((term) => term[1]), ...B.shocks.map((id) => factors.length + id)])
  const decline = new Set([...D.terms.map((term) => term[1]), ...D.shocks.map((id) => factors.length + id)])
  return Array.from({ length: factors.length + disturbances.length }, (_, col) => (
    growth.has(col + 1) ? 1 : decline.has(col + 1) ? -1 : 0
  ))
}

export const reliabilityLinks = matrixRow(reliabilityEquation)

function normalizedFactor(value: number, index: number) {
  return Math.min(1, Math.max(0, normalizedValue(value, index)))
}

export function overallReliability(
  values: number[], method: ReliabilityMethod = 'weighted', scenario: number[] = disturbances.map(() => 0),
  initial: number[] = values,
) {
  if (method === 'matrix') {
    // Bounded scale from 0 to 1: L = 0, s = 1, so R = q_R = B / (B + D).
    const { growth, decline } = reliabilityFlows(values, scenario, initial)
    return growth / (growth + decline)
  }

  const score = values.reduce((sum, value, index) => {
    const normalized = normalizedFactor(value, index)
    const factorScore = lowerIsBetter.has(index + 1) ? 1 - normalized : normalized
    const weight = index === workloadFactorIndex ? workloadWeight : otherFactorWeight
    return sum + weight * factorScore
  }, 0)
  return Math.min(1, score)
}
