import { factors, factorSpan } from './factors'
import { defaultHorizon, defaultModelRate, simulate } from './model'
import type { Point } from './model'

export const radarVertexCount = 12

export type Range = { min: number; max: number }
export type ForecastInterval = Range & { from: number; to: number; end: number; outside: boolean }
export type FactorForecast = Range & {
  target: Range
  start: number
  end: number
  firstBreach: number | null
  intervals: ForecastInterval[]
}

export function suggestedTargets(values: number[], horizon = defaultHorizon, rate = defaultModelRate): Range[] {
  const baseline = simulate(values, horizon, [], rate, 'off').at(-1)!.values
  // Each baseline factor is monotone, so its extrema are its start and end.
  return values.map((value, i) => {
    const end = baseline[i]
    const baseMargin = factorSpan(i) * 0.08
    const driftMargin = Math.min(baseMargin, Math.abs(end - value) * 0.2)
    const margin = Math.max(baseMargin + driftMargin, Math.abs(value) * Number.EPSILON)
    return {
      min: Math.max(factors[i].min, Math.min(value, end) - margin),
      max: Math.min(factors[i].max ?? Number.MAX_VALUE, Math.max(value, end) + margin),
    }
  })
}

export function startRangeViolation(value: number, target: Range, index: number): keyof Range | null {
  const { min, max = Number.MAX_VALUE } = factors[index]
  if (value < target.min || (value === target.min && value !== min)) return 'min'
  if (value > target.max || (value === target.max && value !== max)) return 'max'
  return null
}

export function isOutside(value: number, target: Range) {
  const tolerance = (bound: number) => 8 * Number.EPSILON * Math.abs(bound)
  return value < target.min - tolerance(target.min) || value > target.max + tolerance(target.max)
}

function interpolate(points: Point[], time: number): Point {
  const rightIndex = points.findIndex((point) => point.time >= time)
  const right = points[rightIndex]
  if (rightIndex <= 0 || right.time === time) return right ?? points.at(-1)!

  const left = points[rightIndex - 1]
  const position = (time - left.time) / (right.time - left.time)
  return { time, values: left.values.map((value, i) => value + position * (right.values[i] - value)) }
}

export function summarizeForecast(points: Point[], targets: Range[]): FactorForecast[] {
  const start = points[0]
  const end = points.at(-1)!
  const intervalCount = radarVertexCount - 1
  const edges = Array.from({ length: radarVertexCount }, (_, i) => {
    if (i === 0) return start
    if (i === intervalCount) return end
    const time = start.time + (end.time - start.time) * (i / intervalCount)
    return interpolate(points, time)
  })
  const segments = edges.slice(1).map((right, i) => {
    const left = edges[i]
    return [left, ...points.filter(({ time }) => left.time < time && time < right.time), right]
  })

  return targets.map((target, i) => {
    const values = points.map((point) => point.values[i])
    const breachIndex = values.findIndex((value) => isOutside(value, target))
    let firstBreach = null
    if (breachIndex === 0) firstBreach = start.time
    if (breachIndex > 0) {
      const before = values[breachIndex - 1]
      const after = values[breachIndex]
      const boundary = after < target.min ? target.min : target.max
      const fraction = Math.max(0, Math.min(1, (boundary - before) / (after - before)))
      const from = points[breachIndex - 1].time
      firstBreach = from + fraction * (points[breachIndex].time - from)
    }
    const intervals = segments.map((segment) => {
      const values = segment.map((point) => point.values[i])
      const min = Math.min(...values)
      const max = Math.max(...values)
      const last = segment.at(-1)!
      return {
        from: segment[0].time, to: last.time, end: last.values[i], min, max,
        outside: isOutside(min, target) || isOutside(max, target),
      }
    })
    return { target, start: start.values[i], end: end.values[i], min: Math.min(...values), max: Math.max(...values), firstBreach, intervals }
  })
}
