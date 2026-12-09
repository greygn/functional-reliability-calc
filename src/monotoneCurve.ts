// Steffen's slope limiter for monotone cubic Hermite interpolation.
export function monotoneTangents(x: number[], y: number[]) {
  const widths = x.slice(1).map((value, i) => value - x[i])
  const slopes = widths.map((width, i) => (y[i + 1] - y[i]) / width)

  return x.map((_, i) => {
    if (i === 0) return slopes[0] ?? 0
    if (i === x.length - 1) return slopes[i - 1]

    const before = slopes[i - 1]
    const after = slopes[i]
    if (Math.sign(before) !== Math.sign(after)) return 0

    const left = widths[i - 1]
    const right = widths[i]
    const weighted = (before * right + after * left) / (left + right)
    return Math.sign(before) * Math.min(2 * Math.abs(before), 2 * Math.abs(after), Math.abs(weighted))
  })
}
