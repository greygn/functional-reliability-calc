import { Fragment, useRef } from 'react'
import type { ReactNode } from 'react'
import { equations } from './equations'
import type { Activation, Flow } from './equations'
import { disturbances, factors, reliabilityAspects, workloadFactorIndex } from './factors'
import { formatNumber } from './format'
import { forecastIntervalCount } from './forecast'
import { maxCloseFraction, trendGap } from './trendGroups'
import { lowerIsBetter, workloadWeight } from './reliability'
import ReliabilityFormula from './ReliabilityFormula'
import { defaultModelRate, integrationStep, maxEquationStep, maxSmoothingFraction, periodicFactorIndex, periodicFactorPeriod, responseTime, speedResponseTime } from './model'

const num = (value: number) => <mn>{formatNumber(value)}</mn>
const variable = (name: string) => <mi>{name}</mi>
const sub = (name: string, index: number | string) => <msub>{variable(name)}{typeof index === 'number' ? <mn>{index}</mn> : <mi>{index}</mi>}</msub>
const parens = (...nodes: ReactNode[]) => <mrow><mo>(</mo>{nodes.map((node, i) => <Fragment key={i}>{node}</Fragment>)}<mo>)</mo></mrow>
const frac = (top: ReactNode, bottom: ReactNode) => <mfrac>{top}{bottom}</mfrac>
const add = (...nodes: ReactNode[]) => combine('+', nodes)
const mul = (...nodes: ReactNode[]) => combine('·', nodes)
const time = parens(variable('t'))
const atTime = (name: string, index: number | string) => <mrow>{sub(name, index)}{time}</mrow>
const targetAt = (index: number | 'i', moment = time) => <mrow><msup>{sub('m', index)}<mo>*</mo></msup>{moment}</mrow>

function combine(sign: string, nodes: ReactNode[]) {
  return <mrow>{nodes.map((node, i) => <Fragment key={i}>{i > 0 && <mo>{sign}</mo>}{node}</Fragment>)}</mrow>
}

function Formula({ children }: { children: ReactNode }) {
  return <math display="block">{children}</math>
}

function activationFormula([id, source, kind, a, b, c, center]: Activation) {
  const x = sub('x', source)
  const e = (exponent: ReactNode) => <msup><mi mathvariant="normal">e</mi>{exponent}</msup>
  let expression: ReactNode

  switch (kind) {
    case 'power':
      expression = add(num(a), mul(num(b), <msup>{x}{num(c)}</msup>))
      break
    case 'exp':
      expression = mul(num(a), e(mul(num(b), x)))
      break
    case 'linear':
      expression = add(num(a), mul(num(b), x))
      break
    case 'log':
      expression = add(num(a), mul(num(b), <mrow><mi mathvariant="normal">ln</mi>{parens(add(num(1), mul(num(c), x)))}</mrow>))
      break
    case 'sigmoid':
      expression = add(num(a), frac(num(b), add(num(1), e(
        <mrow><mo>−</mo>{num(c)}{parens(combine('−', [x, num(center)]))}</mrow>,
      ))))
      break
    case 'rational':
      expression = add(num(a), frac(mul(num(b), x), combine('−', [num(1), mul(num(c), x)])))
      break
  }

  return <Formula>{sub('f', id)}{parens(x)}<mo>=</mo>{expression}</Formula>
}

function flowFormula(name: 'B' | 'D', factor: number, flow: Flow) {
  const terms = flow.terms.map(([id, source]) => frac(
    <mrow>{sub('f', id)}{parens(atTime('x', source))}</mrow>,
    <mrow>{sub('f', id)}{parens(num(0.5))}</mrow>,
  ))
  const shocks = flow.shocks.map((id) => sub('u', id))
  const meanShock = shocks.length === 1 ? shocks[0] : frac(add(...shocks), num(shocks.length))
  const product = terms.length === 1 ? terms[0] : <msup>{parens(mul(...terms))}{frac(num(1), num(terms.length))}</msup>

  return <Formula>{atTime(name, factor)}<mo>=</mo>{shocks.length ? mul(product, parens(add(num(1), meanShock))) : product}</Formula>
}

function balanceFormula(index: number | 'i', openScale: boolean) {
  const growth = atTime('B', index)
  const decline = atTime('D', index)
  const balance = openScale ? frac(growth, mul(num(2), decline)) : frac(growth, add(growth, decline))
  return <Formula>{atTime('q', index)}<mo>=</mo>{balance}</Formula>
}

function targetFormula(index: number | 'i') {
  return <Formula>{targetAt(index)}<mo>=</mo>{add(sub('L', index), mul(sub('s', index), atTime('q', index)))}</Formula>
}

function directionFormula(index: number | 'i') {
  const start = parens(num(0))
  const gap = combine('−', [targetAt(index, start), <mrow>{sub('m', index)}{start}</mrow>])
  return <Formula>{sub('σ', index)}<mo>=</mo><mi mathvariant="normal">sgn</mi>{parens(gap)}</Formula>
}

function periodicFactorFormula() {
  const index = periodicFactorIndex + 1
  const start = parens(num(0))
  const initial = <mrow>{sub('m', index)}{start}</mrow>
  const range = parens(combine('−', [targetAt(index, start), initial]))
  const sine = <mrow><msup><mi mathvariant="normal">sin</mi>{num(2)}</msup>
    {parens(frac(mul(variable('π'), variable('t')), num(periodicFactorPeriod)))}</mrow>
  return <Formula>{atTime('m', index)}<mo>=</mo>{add(initial, mul(range, sine))}</Formula>
}

export function FactorDerivative({ index = 'i' }: { index?: number | 'i' }) {
  const gap = combine('−', [sub('ℓ', index), atTime('m', index)])
  return <Formula>{frac(<mrow><mi>d</mi>{sub('m', index)}</mrow>, <mrow><mi>d</mi><mi>t</mi></mrow>)}
    <mo>=</mo>{mul(frac(variable('r'), variable('T')), atTime('κ', index), parens(gap))}
  </Formula>
}

function Matrix() {
  const columns = [...factors.map((_, i) => ['m', i + 1] as const), ...disturbances.map((_, i) => ['Fak', i + 1] as const)]
  return <div className="table-scroll" tabIndex={0} aria-label="Матрица знаковых связей">
    <table className="matrix">
      <thead><tr><th scope="col">Фактор</th>{columns.map(([name, i]) => (
        <th scope="col" key={name + i}>{name}<sub>{i}</sub></th>
      ))}</tr></thead>
      <tbody>{equations.map(({ B, D }, i) => {
        const growth = new Set([...B.terms.map((term) => term[1]), ...B.shocks.map((id) => factors.length + id)])
        const decline = new Set([...D.terms.map((term) => term[1]), ...D.shocks.map((id) => factors.length + id)])
        return <tr key={i}><th scope="row">m<sub>{i + 1}</sub></th>
          {columns.map((_, col) => {
            const sign = growth.has(col + 1) ? '+1' : decline.has(col + 1) ? '−1' : '0'
            return <td key={col} className={sign === '0' ? 'matrix-zero' : undefined}>{sign}</td>
          })}
        </tr>
      })}</tbody>
    </table>
  </div>
}

function DisturbancePassport() {
  return <div className="table-scroll" tabIndex={0} aria-label="Паспорт возмущений">
    <table>
      <thead><tr><th scope="col">Возмущение</th><th scope="col">Физическая шкала</th><th scope="col">Связи в модели</th><th scope="col">Составляющие</th></tr></thead>
      <tbody>
        {disturbances.map(({ name, unit, max, levels, aspects }, i) => (
          <tr key={name}>
            <th scope="row"><span className="math-index">Fak<sub>{i + 1}</sub></span> {name}</th>
            <td>{levels ? levels.join(' / ') : `0…${i === 3 ? max : '∞'} ${unit}`}</td>
            <td>{equations.flatMap(({ B, D }, j) => {
              const sign = B.shocks.includes(i + 1) ? '+' : D.shocks.includes(i + 1) ? '−' : ''
              return sign ? [<span className="passport-link" key={j}>{sign}m<sub>{j + 1}</sub></span>] : []
            })}</td>
            <td>{aspects.map((aspect) => reliabilityAspects[aspect]).join(', ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
}

export default function ModelFormulas() {
  const equationList = useRef<HTMLDivElement>(null)
  const physical = atTime('m', 'i')
  const min = sub('L', 'i')
  const relative = sub('z', 'i')
  const normalized = sub('x', 'i')
  const span = sub('s', 'i')

  return <section id="formulas" className="formula-section" aria-labelledby="formula-heading">
    <div className="section-intro">
      <div><h2 id="formula-heading">Формулы модели</h2><p>Дефаззификация, сценарная динамика факторов и функции влияния.</p></div>
      <a className="button button-outline" href="#calculator">К калькулятору</a>
    </div>
    <div className="method-grid">
      <section className="method">
        <h3>Нормировка факторов</h3>
        <p>Перед расчётом каждый качественный уровень переводится в число методом центра тяжести по практическим работам 5–6. Центры гауссовых функций принадлежат равномерной сетке уровней. Ширина σ равна шагу между центрами, делённому на 2,2. Дефаззификация даёт среднее по 201 точке шкалы с весами, равными степеням принадлежности.</p>
        <Formula>{relative}<mo>=</mo>{frac(combine('−', [physical, min]), span)}</Formula>
        <p>L — физический минимум. Для ограниченных шкал s — ширина диапазона и x = z. Для открытых шкал s — опорный масштаб. От 0 до 0,5 сохраняется x = z, затем аргумент функций влияния плавно приближается к 1.</p>
        <Formula>{normalized}<mo>=</mo>{combine('−', [num(1), frac(num(0.25), relative)])}
          <mspace width="1em" />{relative}<mo>&gt;</mo>{num(0.5)}
        </Formula>
        <p>Расчёт и проверка целей используют физические значения. У открытых шкал есть физический минимум и гладкая шкала влияния.</p>
        <details className="formula-details">
          <summary>Опорные масштабы открытых шкал</summary>
          <div className="table-scroll">
            <table>
              <thead><tr><th scope="col">Фактор</th><th scope="col">Масштаб</th></tr></thead>
              <tbody>{factors.map(({ name, scale, unit }) => scale !== undefined && (
                <tr key={name}><th scope="row">{name}</th><td>{formatNumber(scale)} {unit}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </details>
      </section>
      <section className="method">
        <h3>Динамика состояния</h3>
        <FactorDerivative />
        {directionFormula('i')}
        <p>Для факторов с односторонней динамикой направление σ определяется один раз по начальному состоянию и фиксированным возмущениям. Оно равно +1 для роста, −1 для снижения и 0 для постоянного значения.</p>
        <p>Интенсивность нагрузки m<sub>{periodicFactorIndex + 1}</sub> меняется с периодом {formatNumber(periodicFactorPeriod)} ед. времени прогноза. В начале цикла она равна исходному значению, а в середине достигает цели, рассчитанной при t = 0.</p>
        {periodicFactorFormula()}
        <p>По текущим значениям связанных факторов и фиксированным возмущениям рассчитываются мгновенная цель m* и желаемый коэффициент скорости k. Фактический коэффициент κ плавно приближается к k, поэтому изменения цели распределяются во времени. Когда цель оказывается позади, фактор замедляется и продолжает движение в выбранном направлении.</p>
        {targetFormula('i')}
        <p>Для ограниченных шкал</p>
        {balanceFormula('i', false)}
        <p>Для открытых шкал</p>
        {balanceFormula('i', true)}
        <p>B и D — безразмерные геометрические средние отношений f(x) к f(0,5), умноженные на единицу плюс среднее нормированных возмущений соответствующего потока. При нулевых возмущениях множитель равен единице. Если при этом все факторы начинают с x = 0,5, то B = D = 1, σ = 0 и состояние равновесно.</p>
        <p>Предел движения ℓ — нижняя граница при снижении и верхняя при росте. Для открытой шкалы предел роста равен наибольшей цели по диапазонам входов. При σ = 0 оба коэффициента скорости равны нулю.</p>
        <p>При σ ≠ 0 коэффициент k = (1 + (a + b) / (√(a² + ε²) + √(b² + ε²))) / 2. Здесь a = σ(m* − m), b = σ(m* − ℓ), а ε — модуль начального отклонения, ограниченный {formatNumber(maxSmoothingFraction * 100)} % ширины шкалы или опорного масштаба. Оба коэффициента скорости лежат между 0 и 1.</p>
        <p>В начале κ = k. Далее dκ/dt = (k − κ)/τ. Характерное время τ равно {formatNumber(speedResponseTime(defaultModelRate))} ед. прогноза при темпе {formatNumber(defaultModelRate)}× и {formatNumber(speedResponseTime(1))} ед. прогноза при 1×. Решатель прогнозирует состояние на полшага, вычисляет k по срединному состоянию и затем интегрирует κ и значение фактора на полном шаге. Шаг составляет до {formatNumber(integrationStep)} ед. прогноза и до {formatNumber(maxEquationStep)} ед. времени уравнений. При неполном интервале укорачивается только последний шаг.</p>
        <p>t — время прогноза в условных единицах, r — число единиц времени уравнений на единицу прогноза, T = {formatNumber(responseTime)} — сценарное время реакции в единицах уравнений. Производная выражена в единицах фактора на единицу прогноза. При одинаковых значениях фактора и κ темп {formatNumber(defaultModelRate)}× даёт скорость в десять раз меньше, чем 1×.</p>
      </section>
      <section className="method">
        <h3>Внешние возмущения</h3>
        <Formula>{sub('u', 'k')}<mo>=</mo>{frac(
          sub('v', 'k'), <msub><mi>v</mi><mrow><mi>k</mi><mo>,</mo><mi>max</mi></mrow></msub>,
        )}</Formula>
        <p>v — фиксированное значение возмущения Fak, v с индексом max — максимум его шкалы в генераторе, u — безразмерное значение для расчёта B и D.</p>
        <p>На старте генератор независимо разыгрывает срабатывание каждого возмущения. Величина зависит от среднего двух равномерных чисел из [0; 1]. Для аномальных данных среднее возводится в четвёртую степень, для канала связи и стресса — в третью. Так высокие значения встречаются реже. Число инцидентов и уровни принимают целые значения от 1 до 3 при срабатывании и 0 в штатном состоянии. При округлении непрерывного возмущения также возможен ноль.</p>
        <p>Сгенерированные уровни отказов смежных систем и стресса персонала дефаззифицируются перед расчётом. Штатное состояние соответствует нулевому воздействию.</p>
        <p>Каждое из шести значений фиксируется на весь горизонт. Для автоматических желаемых диапазонов рассчитывается базовый прогноз с нулевыми возмущениями.</p>
        <div className="table-scroll" tabIndex={0} aria-label="Параметры случайных возмущений">
          <table>
            <thead><tr><th scope="col">Возмущение</th><th scope="col">Диапазон</th><th scope="col">Вероятность срабатывания</th></tr></thead>
            <tbody>{disturbances.map(({ name, max: limit, unit, chance, levels }) => (
              <tr key={name}><th scope="row">{name}</th><td title={levels?.join(' / ')}>0–{limit} {unit ?? 'ур.'}</td><td>{Math.round(chance * 100)} %</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>
      <section className="method">
        <h3>Желаемые диапазоны и общая надёжность</h3>
        <Formula>{sub('a', 'i')}<mo>≤</mo>{physical}<mo>≤</mo>{sub('b', 'i')}</Formula>
        <p>Автоматический диапазон охватывает прогноз без возмущений при выбранных горизонте и темпе. Запас с каждой стороны равен 4 % шкалы плюс 10 % размаха за прогноз. Дополнительный запас ограничен 4 % шкалы. Для открытых шкал доли берутся от опорного масштаба.</p>
        <p>Желаемые границы a и b задаются в исходных единицах фактора. На старте нужен запас с обеих сторон, кроме случая, когда исходное значение уже на физическом пределе шкалы. В процессе прогноза достижение границы ещё считается попаданием в диапазон. Первое пересечение оценивается линейной интерполяцией между последней точкой в диапазоне и первой точкой снаружи.</p>
        <p>Время на графиках нормировано по горизонту T по формуле τ = t/T. Временные графики используют монотонную кубическую интерполяцию. По управляющим точкам кривых Безье оценивается время, когда пара линий может сближаться менее чем на {formatNumber(trendGap * 100)} % шкалы Y. Такие участки могут занимать до {maxCloseFraction * 100} % горизонта для любой пары внутри группы.</p>
        <p>Прогноз разбит на {forecastIntervalCount} равных участков. Лепестковая диаграмма показывает все {factors.length} факторов в конце своего участка. Значения между расчётными точками получены линейной интерполяцией. Красный квадрат отмечает значение за границей.</p>
        <p>R(t) — сценарный индекс от 0 до 1. Метод выбирается над графиком и применяется в каждой точке прогноза.</p>
        <h4>Средневзвешенное всех факторов</h4>
        <ReliabilityFormula method="weighted" />
        <p>Оценка sᵢ равна 1 − xᵢ для факторов {Array.from(lowerIsBetter, (index) => `m${index}`).join(', ')}. Для остальных факторов sᵢ = xᵢ.</p>
        <p>Вес нагрузки m<sub>{workloadFactorIndex + 1}</sub> выбран равным {formatNumber(workloadWeight * 100)} % для заметной реакции индекса на её колебания. Остаток поровну распределён между остальными факторами.</p>
        <h4>Формула с взаимодействием факторов</h4>
        <ReliabilityFormula method="interaction" />
        <p>Веса и коэффициент взаимодействия заданы для сценария. Квадраты в формуле усиливают влияние большого вклада отдельной пары факторов.</p>
        <p>Статус показывает попадание в желаемый диапазон по траектории сценария. Для оценки вероятности функционального отказа нужны конкретная функция системы, критерий её отказа, физическое время и данные о её работе.</p>
      </section>
    </div>
    <details className="formula-details">
      <summary>Паспорт шести возмущений</summary>
      <DisturbancePassport />
    </details>
    <details className="formula-details">
      <summary>Матрица причинно-следственных связей</summary>
          <p>Строка задаёт фактор, столбец — влияющую переменную. +1 усиливает поток роста, −1 усиливает поток снижения, 0 означает отсутствие прямой связи. Для m<sub>{periodicFactorIndex + 1}</sub> входящие связи задают цель в начале прогноза.</p>
      <Matrix />
    </details>
    <details className="formula-details">
      <summary>Источники и калибровка</summary>
      <p>Состав потоков, знаки 175 прямых связей и коэффициенты 151 функции влияния взяты из спецификации code_artifact_(0).md.</p>
      <p>Модель Вейбулла описывает зависимость интенсивности отказов от наработки. Для независимых одинаковых компонентов модель «k из n» связывает надёжность системы с надёжностью компонентов. <a href="https://www.itl.nist.gov/div898/handbook/apr/section1/apr162.htm">NIST, модель Вейбулла</a> · <a href="https://www.itl.nist.gov/div898/handbook/apr/section1/apr184.htm">NIST, резервирование «k из n»</a></p>
      <p>SPAR-H связывает вероятность ошибки человека с условиями выполнения задачи. В модели очереди M/M/1 среднее время в системе зависит от входной интенсивности и скорости обслуживания. CMMI задаёт порядковые уровни зрелости. <a href="https://www.nrc.gov/reading-rm/doc-collections/nuregs/contract/cr6883/cr6883.pdf#page=100">NRC, SPAR-H</a> · <a href="https://ocw.mit.edu/courses/15-763j-manufacturing-system-and-supply-chain-design-spring-2005/22f4805864deb06eee85acc1601463ba_queueing_note.pdf">MIT, теория очередей</a> · <a href="https://insights.sei.cmu.edu/documents/853/2010_005_001_15287.pdf#page=39">SEI, уровни CMMI</a></p>
      <p>В работах о методе Раша–Ларсена аналитическое экспоненциальное обновление строится для скалярного уравнения с коэффициентами, зафиксированными на шаге. <a href="https://pubmed.ncbi.nlm.nih.gov/19237339/">Sundnes и др., 2009</a></p>
      <p>Здесь правило выбора направления, ширина сглаживания, время реакции коэффициента скорости, геометрическое усреднение, формулы q, время реакции факторов, опорные масштабы, параметры возмущений и коэффициенты всех 151 функций заданы для сценарного расчёта. Оценка по данным реальной системы требует наблюдений.</p>
    </details>
    <div className="equations-heading">
      <h3>Уравнения факторов</h3>
      <button className="button button-outline" type="button" onClick={() => {
        const rows = Array.from(equationList.current?.querySelectorAll('details') ?? [])
        const open = rows.some((row) => !row.open)
        rows.forEach((row) => { row.open = open })
      }}>Развернуть / свернуть все</button>
    </div>
    <div className="equation-list" ref={equationList}>
      {equations.map(({ B, D }, i) => (
        <details className="formula-details" key={i} open={i === 0}>
          <summary><span className="math-index">m<sub>{i + 1}</sub></span> {factors[i].name}</summary>
          <div className="flows" tabIndex={0} aria-label={'Уравнение фактора ' + (i + 1)}>
            {flowFormula('B', i + 1, B)}
            {flowFormula('D', i + 1, D)}
            {balanceFormula(i + 1, factors[i].max === undefined)}
            {targetFormula(i + 1)}
            {i === periodicFactorIndex ? periodicFactorFormula() : <>
              {directionFormula(i + 1)}
              <FactorDerivative index={i + 1} />
            </>}
          </div>
          <div className="activation-list">
            {[...B.terms, ...D.terms].map((term) => <div key={term[0]}>{activationFormula(term)}</div>)}
          </div>
        </details>
      ))}
    </div>
  </section>
}
