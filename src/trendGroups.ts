import { factors, normalizedValue } from './factors'
import type { Point } from './model'
import { monotoneTangents } from './monotoneCurve'

export const trendGap = 0.025
export const maxCloseFraction = 0.1

export function trendCurve(times: number[], values: number[]) {
  const tangents = monotoneTangents(times, values)
  return times.slice(1).map((right, i) => {
    const offset = (right - times[i]) / 3
    return [values[i] + tangents[i] * offset, values[i + 1] - tangents[i + 1] * offset, values[i + 1]]
  })
}

export function groupTrends<T extends Point>(points: T[]) {
  const last = points.length - 1
  const stride = Math.max(1, Math.ceil(last / 1024))
  const samples = Array.from({ length: Math.ceil(last / stride) + 1 }, (_, i) => points[Math.min(i * stride, last)])
  const times = samples.map(({ time }) => time)
  const closeTimeLimit = (times.at(-1)! - times[0]) * maxCloseFraction
  const curves = factors.map((_, index) => {
    const values = samples.map(({ values }) => normalizedValue(values[index], index))
    return { start: values[0], segments: trendCurve(times, values) }
  })

  function conflict(a: number, b: number) {
    const first = curves[a]
    const second = curves[b]
    let startGap = first.start - second.start
    let closeTime = 0
    for (let i = 0; i < first.segments.length; i++) {
      const [left, right, end] = first.segments[i]
      const [otherLeft, otherRight, otherEnd] = second.segments[i]
      const gaps = [startGap, left - otherLeft, right - otherRight, end - otherEnd]
      // The signed Bézier gap stays inside the range of its four control ordinates.
      if (Math.min(...gaps) < trendGap && Math.max(...gaps) > -trendGap) {
        closeTime += times[i + 1] - times[i]
        if (closeTime > closeTimeLimit) return true
      }
      startGap = gaps[3]
    }
    return false
  }

  const conflicts = curves.map(() => new Set<number>())
  for (let a = 0; a < curves.length; a++) {
    for (let b = a + 1; b < curves.length; b++) {
      if (conflict(a, b)) {
        conflicts[a].add(b)
        conflicts[b].add(a)
      }
    }
  }

  const groups: number[][] = []
  const pending = new Set(curves.keys())
  while (pending.size) {
    // Place factors blocked from the most groups first. Use the smallest compatible group.
    const options = Array.from(pending, (index) => ({
      index,
      compatible: groups.filter((members) => members.every((member) => !conflicts[index].has(member))),
    }))
    options.sort((a, b) => a.compatible.length - b.compatible.length || conflicts[b.index].size - conflicts[a.index].size)
    const { index, compatible } = options[0]
    const group = compatible.sort((a, b) => a.length - b.length)[0]
    pending.delete(index)
    if (group) group.push(index)
    else groups.push([index])
  }
  groups.forEach((members) => members.sort((a, b) => a - b))
  groups.sort((a, b) => b.length - a.length || a[0] - b[0])
  return { samples, curves, groups }
}
