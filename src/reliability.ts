import { factors, normalizedValue, workloadFactorIndex } from './factors'

// For these factors a lower physical value represents better conditions.
export const lowerIsBetter = new Set([1, 3, 6, 7, 8, 12, 14, 17, 18, 19])
export const workloadWeight = 0.25
const otherFactorWeight = (1 - workloadWeight) / (factors.length - 1)

export function overallReliability(values: number[]) {
  const logTotal = values.reduce((sum, value, index) => {
    const normalized = Math.min(1, Math.max(0, normalizedValue(value, index)))
    const logScore = lowerIsBetter.has(index + 1) ? Math.log1p(-normalized) : Math.log(normalized)
    const weight = index === workloadFactorIndex ? workloadWeight : otherFactorWeight
    return sum + weight * logScore
  }, 0)
  return Math.exp(logTotal)
}
