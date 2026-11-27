export const formatNumber = (value: number, digits = 3) => new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: digits,
}).format(value)

export const formatFixed = (value: number, digits: number) => new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: digits,
  maximumFractionDigits: digits,
}).format(value)

export function parseDecimal(value: string) {
  const trimmed = value.trim()
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) return NaN
  return Number(trimmed.replace(',', '.'))
}
