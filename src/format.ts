export function formatNumber(value: number, digits = 3) {
  const magnitude = Math.abs(value)
  const scientific = magnitude >= 1e9 || (magnitude > 0 && magnitude < 0.5 * 10 ** -digits)
  return new Intl.NumberFormat('ru-RU', {
    notation: scientific ? 'scientific' : 'standard',
    maximumFractionDigits: scientific ? 4 : digits,
  }).format(value)
}

export function formatTimeTicks(times: number[], digits = 3) {
  let labels = times.map((time) => formatNumber(time, digits))
  while (digits < 17 && labels.some((label, i) => i > 0 && label === labels[i - 1] && times[i] !== times[i - 1])) {
    digits++
    labels = times.map((time) => formatNumber(time, digits))
  }
  return labels
}

export function parseDecimal(value: string) {
  const trimmed = value.trim()
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) return NaN
  return Number(trimmed.replace(',', '.'))
}
