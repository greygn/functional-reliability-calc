import { factors } from './factors'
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

// Editable example targets, in the physical units of m1 through m20.
const defaultTargets: readonly Range[] = [
  { min: 0, max: 5 }, { min: 80, max: 100 }, { min: 1, max: 12 }, { min: 3, max: 5 }, { min: 2, max: 3 },
  { min: 0, max: 0.003 }, { min: 0, max: 40 }, { min: 1, max: 2 }, { min: 2, max: 4 }, { min: 3, max: 4 },
  { min: 3, max: 4 }, { min: 0, max: 72 }, { min: 3, max: 5 }, { min: 0, max: 0.1 }, { min: 3, max: 4 },
  { min: 2, max: 4 }, { min: 0, max: 1200 }, { min: 0, max: 6 }, { min: 0, max: 8 }, { min: 75, max: 100 },
]

export function suggestedTarget(value: number, index: number): Range {
  const { min, max } = defaultTargets[index]
  const margin = Math.max((max - min) * 0.1, Math.abs(value) * Number.EPSILON)
  return {
    min: Math.max(factors[index].min, Math.min(min, value - margin)),
    max: Math.min(factors[index].max ?? Number.MAX_VALUE, Math.max(max, value + margin)),
  }
}

export function suggestedTargets(values: readonly number[]): Range[] {
  return values.map(suggestedTarget)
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
