import { factors, normalizedValue, workloadFactorIndex } from './factors'

// For these factors a lower physical value represents better conditions.
export const lowerIsBetter = new Set([1, 3, 6, 7, 8, 12, 14, 17, 18, 19])
export const workloadWeight = 0.25
const otherFactorWeight = (1 - workloadWeight) / (factors.length - 1)

export type ReliabilityMethod = 'weighted' | 'interaction'

export const interactionWeights = { hardware: 0.40, software: 0.35, operator: 0.25 }
export const interactionStrength = 0.5

function normalizedFactor(value: number, index: number) {
  return Math.min(1, Math.max(0, normalizedValue(value, index)))
}

export function overallReliability(values: number[], method: ReliabilityMethod = 'weighted') {
  if (method === 'interaction') {
    const x = (factor: number) => normalizedFactor(values[factor - 1], factor - 1)
    const hardware = x(6) * (1 - interactionStrength * x(9))
    const software = x(1) * (1 - interactionStrength * x(5))
    const error = x(14)
    const operator = error * (1 + interactionStrength * x(12) * (1 - error))
    return 1 - Math.sqrt(
      interactionWeights.hardware * hardware ** 2
      + interactionWeights.software * software ** 2
      + interactionWeights.operator * operator ** 2,
    )
  }

  const score = values.reduce((sum, value, index) => {
    const normalized = normalizedFactor(value, index)
    const factorScore = lowerIsBetter.has(index + 1) ? 1 - normalized : normalized
    const weight = index === workloadFactorIndex ? workloadWeight : otherFactorWeight
    return sum + weight * factorScore
  }, 0)
  return Math.min(1, score)
}
