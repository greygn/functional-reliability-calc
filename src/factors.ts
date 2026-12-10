export const workloadFactorIndex = 16

type Factor = {
  name: string
  min: number
  unit?: string
  scores?: readonly number[]
} & ({ max: number; scale?: never; terms?: readonly string[] } | { scale: number; max?: never; terms?: never })

export const factors: readonly Factor[] = [
  { name: 'Плотность остаточных дефектов', min: 0, scale: 20, unit: 'деф./KLOC' },
  { name: 'Полнота тестирования', min: 0, max: 100, unit: '%' },
  { name: 'Сложность кода', min: 1, scale: 29 },
  { name: 'Зрелость процесса разработки', min: 1, max: 5, unit: 'CMMI', terms: ['Начальный', 'Управляемый', 'Определённый', 'Количественно управляемый', 'Оптимизируемый'] },
  { name: 'Программная отказоустойчивость', min: 1, max: 3, terms: ['Низкая', 'Средняя', 'Высокая'] },
  { name: 'Интенсивность отказов компонентов', min: 0, scale: 0.01, unit: '1/ч' },
  { name: 'Износ оборудования', min: 0, max: 100, unit: '%' },
  { name: 'Жёсткость условий эксплуатации', min: 1, max: 4, terms: ['Нормальные', 'Повышенные', 'Тяжёлые', 'Экстремальные'] },
  { name: 'Вид аппаратного резервирования', min: 1, max: 4, terms: ['Нет', 'Холодное', 'Тёплое', 'Горячее'] },
  { name: 'Качество электропитания', min: 1, max: 4, terms: ['Нестабильное', 'Удовлетворительное', 'Стабильное', 'Стабильное с ИБП'] },
  { name: 'Квалификация оператора', min: 1, max: 4, terms: ['Новичок', 'Базовый', 'Опытный', 'Эксперт'] },
  { name: 'Нагрузка на оператора', min: 0, scale: 120, unit: 'оп./ч' },
  { name: 'Эргономика интерфейса', min: 1, max: 5, unit: 'баллы', scores: [1, 2, 3, 4, 5] },
  { name: 'Вероятность ошибки оператора', min: 0, max: 1, unit: 'доля' },
  { name: 'Качество регламентов и документации', min: 1, max: 4, terms: ['Отсутствуют', 'Частичные', 'Полные', 'Полные и регулярно проверяемые'] },
  { name: 'Архитектурная структура', min: 1, max: 4, terms: ['Последовательная', 'Параллельная', 'Смешанная', 'С голосованием (k из n)'] },
  { name: 'Интенсивность нагрузки', min: 0, scale: 2000, unit: 'запр./с' },
  { name: 'Среднее время восстановления', min: 0, scale: 24, unit: 'ч' },
  { name: 'Доля ошибок во входных данных', min: 0, max: 100, unit: '%' },
  { name: 'Полнота диагностики', min: 0, max: 100, unit: '%' },
]

function termCentroids(termCount: number, min: number, max: number) {
  const spacing = (max - min) / (termCount - 1)
  const sigma = spacing / 2.2
  const subdivisions = 200
  return Array.from({ length: termCount }, (_, index) => {
    const center = min + index * spacing
    // The middle term is symmetric over the full scale.
    if (2 * index === termCount - 1) return center

    let moment = 0
    let mass = 0
    for (let sample = 0; sample <= subdivisions; sample++) {
      const x = min + (max - min) * (sample / subdivisions)
      const membership = Math.exp(-0.5 * ((x - center) / sigma) ** 2)
      moment += x * membership
      mass += membership
    }
    return moment / mass
  })
}

const factorTermValues = factors.map(({ terms, min, max }) => terms && termCentroids(terms.length, min, max))

// Selects and presets store term codes. The model and targets use their numerical values.
export function factorInputValue(value: number, index: number) {
  const terms = factorTermValues[index]
  const { min, scores } = factors[index]
  if (terms) return terms[value - min] ?? NaN
  return scores && !scores.includes(value) ? NaN : value
}

export function factorSpan(index: number) {
  const { scale, min, max } = factors[index]
  return scale ?? (max - min)
}

export function relativeFactorValue(value: number, index: number) {
  return (value - factors[index].min) / factorSpan(index)
}

export function normalizedValue(value: number, index: number) {
  const z = relativeFactorValue(value, index)
  // Match the linear scale through the nominal point, then approach 1 smoothly.
  return factors[index].max === undefined && z > 0.5 ? 1 - 0.25 / z : z
}

export const factorGroups = ['ПО', 'Оборудование', 'Оператор', 'Система']
export const factorsPerGroup = 5

export function groupIndices(group: number) {
  return Array.from({ length: factorsPerGroup }, (_, i) => group * factorsPerGroup + i)
}

export function factorUnit(index: number) {
  const { unit, terms } = factors[index]
  return unit ?? (terms ? 'уровень' : '')
}

export const reliabilityAspects = ['Безошибочность', 'Временна́я устойчивость', 'Устойчивость к условиям']
export const factorAspects = [0, 0, 0, 0, 2, 1, 1, 2, 1, 2, 0, 2, 0, 0, 0, 1, 2, 1, 0, 1]

export const presets = [
  { name: 'Типовая', values: [6, 65, 12, 3, 2, 0.004, 42, 2, 2, 3, 3, 56, 3, 0.08, 3, 2, 750, 7, 6, 64] },
  { name: 'Отказоустойчивая', values: [0.8, 94, 5, 5, 3, 0.0006, 12, 1, 4, 4, 4, 24, 5, 0.006, 4, 4, 420, 1.5, 0.4, 96] },
  { name: 'Перегруженная', values: [14, 42, 22, 2, 1, 0.0075, 78, 3, 1, 2, 2, 104, 2, 0.23, 2, 1, 1750, 14, 12, 42] },
]

type Disturbance = {
  name: string
  unit?: string
  levels?: readonly string[]
  max: number
  chance: number
  digits: number
  count?: boolean
  shape?: number
  aspects: readonly number[]
}

export const disturbances: readonly Disturbance[] = [
  { name: 'Пиковые всплески внешней нагрузки', unit: '% сверх номинала', max: 60, chance: 0.85, digits: 0, aspects: [2, 1] },
  { name: 'Кибератаки и вредоносные воздействия', unit: 'инц./сутки', max: 3, chance: 0.4, digits: 0, count: true, aspects: [0, 1] },
  { name: 'Перебои во внешнем электропитании', unit: 'ч за период', max: 2, chance: 0.4, digits: 2, aspects: [1, 2] },
  { name: 'Аномальные данные от внешних источников', unit: '%', max: 100, chance: 0.8, digits: 1, shape: 4, aspects: [0] },
  { name: 'Отказы и деградация смежных систем и каналов связи', levels: ['Штатное', 'Деградация', 'Частичная потеря', 'Полная потеря'], max: 3, chance: 0.6, digits: 0, count: true, shape: 3, aspects: [1] },
  { name: 'Стресс персонала во внештатных ситуациях', levels: ['Штатный', 'Повышенный', 'Высокий', 'Аварийный'], max: 3, chance: 0.75, digits: 0, count: true, shape: 3, aspects: [0, 2] },
]

const disturbanceTermValues = disturbances.map(({ levels, max }) => levels && termCentroids(levels.length, 0, max))

export function disturbanceValue(value: number, index: number) {
  // Zero denotes the absence of an external disturbance.
  return value === 0 ? 0 : disturbanceTermValues[index]?.[value] ?? value
}
