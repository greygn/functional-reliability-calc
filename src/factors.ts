type Factor = {
  name: string
  min: number
  max: number
  unit?: string
  openScale?: boolean
  levels?: readonly string[]
}

export const factors: readonly Factor[] = [
  { name: 'Плотность остаточных дефектов', min: 0, max: 20, unit: 'деф./KLOC', openScale: true },
  { name: 'Полнота тестирования', min: 0, max: 100, unit: '%' },
  { name: 'Сложность кода', min: 1, max: 30, openScale: true },
  { name: 'Зрелость процесса разработки', min: 1, max: 5, unit: 'CMMI', levels: ['Начальный', 'Управляемый', 'Определённый', 'Количественно управляемый', 'Оптимизируемый'] },
  { name: 'Программная отказоустойчивость', min: 1, max: 3, levels: ['Низкая', 'Средняя', 'Высокая'] },
  { name: 'Интенсивность отказов компонентов', min: 0, max: 0.01, unit: '1/ч', openScale: true },
  { name: 'Износ оборудования', min: 0, max: 100, unit: '%' },
  { name: 'Жёсткость условий эксплуатации', min: 1, max: 4, levels: ['Нормальные', 'Повышенные', 'Тяжёлые', 'Экстремальные'] },
  { name: 'Вид аппаратного резервирования', min: 1, max: 4, levels: ['Нет', 'Холодное', 'Тёплое', 'Горячее'] },
  { name: 'Качество электропитания', min: 1, max: 4, levels: ['Нестабильное', 'Удовлетворительное', 'Стабильное', 'Стабильное с ИБП'] },
  { name: 'Квалификация оператора', min: 1, max: 4, levels: ['Новичок', 'Базовый', 'Опытный', 'Эксперт'] },
  { name: 'Нагрузка на оператора', min: 0, max: 120, unit: 'оп./ч', openScale: true },
  { name: 'Эргономика интерфейса', min: 1, max: 5, unit: 'баллы', levels: ['1', '2', '3', '4', '5'] },
  { name: 'Вероятность ошибки оператора', min: 0, max: 1, unit: 'доля' },
  { name: 'Качество регламентов и документации', min: 1, max: 4, levels: ['Отсутствуют', 'Частичные', 'Полные', 'Полные и регулярно проверяемые'] },
  { name: 'Архитектурная структура', min: 1, max: 4, levels: ['Последовательная', 'Параллельная', 'Смешанная', 'С голосованием (k из n)'] },
  { name: 'Интенсивность нагрузки', min: 0, max: 2000, unit: 'запр./с', openScale: true },
  { name: 'Среднее время восстановления', min: 0, max: 24, unit: 'ч', openScale: true },
  { name: 'Доля ошибок во входных данных', min: 0, max: 100, unit: '%' },
  { name: 'Полнота диагностики', min: 0, max: 100, unit: '%' },
]

export const factorGroups = ['ПО', 'Оборудование', 'Оператор', 'Система']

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
