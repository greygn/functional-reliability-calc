const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
const ungroupedDecimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2, useGrouping: false })
const scientific = new Intl.NumberFormat('ru-RU', { notation: 'scientific', maximumFractionDigits: 2 })

function usesScientificNotation(value: number) {
  const magnitude = Math.abs(value)
  return magnitude >= 1e9 || (magnitude > 0 && magnitude < 0.005)
}

export function formatNumber(value: number, useScientific = false) {
  return (useScientific || usesScientificNotation(value) ? scientific : decimal).format(value)
}

export function formatInput(text: string) {
  const value = parseDecimal(text)
  if (!Number.isFinite(value)) return text
  return (usesScientificNotation(value) ? scientific : ungroupedDecimal).format(value)
}

export function parseDecimal(value: string) {
  const trimmed = value.trim()
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) return NaN
  return Number(trimmed.replace(',', '.'))
}
