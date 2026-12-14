import { useRef } from 'react'
import type { ReactNode } from 'react'
import { equations, reliabilityEquation } from './equations'
import type { Equation } from './equations'
import { activationFormula, add, atTime, combine, flowFormula, frac, matrixFlowExpression, mul, num, parens, sub, targetAt, variable } from './mathParts'
import { disturbances, factors, reliabilityAspects, workloadFactorIndex } from './factors'
import { formatNumber } from './format'
import { forecastIntervalCount } from './forecast'
import { maxCloseFraction, trendGap } from './trendGroups'
import { lowerIsBetter, matrixRow, reliabilityLinks, workloadWeight } from './reliability'
import ReliabilityFormula from './ReliabilityFormula'
import { defaultModelRate, integrationStep, maxEquationStep, maxSmoothingFraction, periodicFactorIndex, periodicFactorPeriod, responseTime, speedResponseTime } from './model'

function Formula({ children }: { children: ReactNode }) {
  return <math display="block">{children}</math>
}

function balanceFormula(index: number | string, openScale: boolean) {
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

export function MatrixFactorDerivative({
  index = 'i', equation,
}: { index?: number | 'i'; equation?: Equation }) {
  const maximum = <msup>{sub('m', index)}<mo>*</mo></msup>
  const growth = equation ? matrixFlowExpression(equation.B) : atTime('B', index)
  const decline = equation ? matrixFlowExpression(equation.D) : atTime('D', index)
  return <Formula>
    {frac(<mrow><mi>d</mi>{atTime('m', index)}</mrow>, <mrow><mi>d</mi><mi>t</mi></mrow>)}
    <mo>=</mo>{mul(frac(num(1), maximum), parens(combine('−', [growth, decline])))}
  </Formula>
}

const signText = (sign: number) => sign > 0 ? '+1' : sign < 0 ? '−1' : '0'

const matrixRows = () => equations.map(matrixRow)

function Matrix() {
  const columns = [...factors.map((_, i) => ['m', i + 1] as const), ...disturbances.map((_, i) => ['Fak', i + 1] as const)]
  const row = (signs: readonly number[]) => signs.map((sign, col) => (
    <td key={col} className={sign === 0 ? 'matrix-zero' : undefined}>{signText(sign)}</td>
  ))
  return <div className="table-scroll" tabIndex={0} aria-label="Матрица знаковых связей">
    <table className="matrix">
      <thead><tr><th scope="col">Фактор</th>{columns.map(([name, i]) => (
        <th scope="col" key={name + i}>{name}<sub>{i}</sub></th>
      ))}</tr></thead>
      <tbody>
        {matrixRows().map((signs, i) => <tr key={i}><th scope="row">m<sub>{i + 1}</sub></th>{row(signs)}</tr>)}
        <tr className="matrix-total"><th scope="row" title="Общая надёжность">R</th>{row(reliabilityLinks)}</tr>
      </tbody>
    </table>
  </div>
}

function MatrixFormulas() {
  const c = (row: string, col: string) => <msub><mi>c</mi><mrow><mi>{row}</mi><mi>{col}</mi></mrow></msub>
  const set = (name: string, sign: '+' | '−', index = 'i') => <msubsup><mi>{name}</mi><mi>{index}</mi><mo>{sign}</mo></msubsup>
  const setDefinition = (name: string, sign: '+' | '−', col: string, value: string) => <Formula>
    {set(name, sign)}<mo>=</mo><mo>{'{'}</mo><mi>{col}</mi><mo>:</mo>{c('i', col)}<mo>=</mo><mn>{value}</mn><mo>{'}'}</mo>
  </Formula>
  const flow = (name: 'B' | 'D', sign: '+' | '−') => {
    const ratio = frac(
      <mrow>{sub('f', 'ij')}{parens(atTime('x', 'j'))}</mrow>,
      <mrow>{sub('f', 'ij')}{parens(<mrow>{sub('x', 'j')}{parens(num(0))}</mrow>)}</mrow>,
    )
    const size = (name: string) => <mrow><mo>|</mo>{set(name, sign)}<mo>|</mo></mrow>
    return <Formula>{atTime(name, 'i')}<mo>=</mo>
      <msup>{parens(<munder><mo>∏</mo><mrow><mi>j</mi><mo>∈</mo>{set('M', sign)}</mrow></munder>, ratio)}{frac(num(1), size('M'))}</msup>
      <mo>·</mo>
      {parens(add(num(1), mul(frac(num(1), size('U')), <mrow>
        <munder><mo>∑</mo><mrow><mi>k</mi><mo>∈</mo>{set('U', sign)}</mrow></munder>{sub('u', 'k')}
      </mrow>)))}
    </Formula>
  }
  const rows = matrixRows()
  const links = rows.flat().filter((sign) => sign !== 0).length
  const totalLinks = reliabilityLinks.filter((sign) => sign !== 0).length

  return <div className="matrix-formulas">
    <h4>Расчёт по матрице</h4>
    <p>Матрица C = (c<sub>ij</sub>) имеет размер {factors.length + 1} × {factors.length + disturbances.length}. Строки — {factors.length} факторов и общая надёжность R, столбцы — {factors.length} факторов m и {disturbances.length} возмущений Fak. Строка i задаёт множества влияющих переменных для потоков роста и снижения.</p>
    {setDefinition('M', '+', 'j', '+1')}
    {setDefinition('M', '−', 'j', '−1')}
    <p>j пробегает столбцы факторов m<sub>1</sub>…m<sub>{factors.length}</sub>. Множества возмущений U<sub>i</sub><sup>+</sup> и U<sub>i</sub><sup>−</sup> строятся так же по столбцам Fak<sub>1</sub>…Fak<sub>{disturbances.length}</sub>.</p>
    {flow('B', '+')}
    {flow('D', '−')}
    <p>Пустое произведение и пустая сумма дают множитель 1. f<sub>ij</sub> — функция влияния переменной j в уравнении строки i. Для строки R функции влияния и потоки задаются так же, как для факторов, а q<sub>R</sub> вычисляется по формуле ограниченной шкалы. Шкала R — от 0 до 1, поэтому L = 0, s = 1 и R = q<sub>R</sub>.</p>
    <ReliabilityFormula method="matrix" />
    <p>xⱼ(0) — нормированное начальное значение фактора. В момент t = 0 при нулевых возмущениях B<sub>R</sub> = D<sub>R</sub> = 1 и R = 0,5; дальше R показывает, как изменилась надёжность относительно начального состояния.</p>
    <p>Ненулевых связей между факторами и возмущениями: {links}. Строка R добавляет ещё {totalLinks}.</p>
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
        <p>B и D — безразмерные геометрические средние отношений f(x(t)) к f(x(0)) — значению функции влияния при начальном нормированном значении фактора, умноженные на единицу плюс среднее нормированных возмущений соответствующего потока. При нулевых возмущениях множитель равен единице. Поэтому в момент t = 0 без возмущений B = D = 1: q = 0,5, и цель каждого фактора — середина его шкалы (для открытых шкал — половина опорного масштаба).</p>
        <p>Предел движения ℓ — нижняя граница при снижении и верхняя при росте. Для открытой шкалы предел роста равен наибольшей цели по диапазонам входов. При σ = 0 оба коэффициента скорости равны нулю.</p>
        <p>При σ ≠ 0 коэффициент k = (1 + (a + b) / (√(a² + ε²) + √(b² + ε²))) / 2. Здесь a = σ(m* − m), b = σ(m* − ℓ), а ε — модуль начального отклонения, ограниченный {formatNumber(maxSmoothingFraction * 100)} % ширины шкалы или опорного масштаба. Оба коэффициента скорости лежат между 0 и 1.</p>
        <p>В начале κ = k. Далее dκ/dt = (k − κ)/T<sub>κ</sub>. Характерное время T<sub>κ</sub> равно {formatNumber(speedResponseTime(defaultModelRate))} ед. прогноза при темпе {formatNumber(defaultModelRate)}× и {formatNumber(speedResponseTime(1))} ед. прогноза при 1×. Решатель прогнозирует состояние на полшага, вычисляет k по срединному состоянию и затем интегрирует κ и значение фактора на полном шаге. Шаг составляет до {formatNumber(integrationStep)} ед. прогноза и до {formatNumber(maxEquationStep)} ед. времени уравнений. При неполном интервале укорачивается только последний шаг.</p>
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
        <p>На графиках t/T показывает долю горизонта прогноза. Временные графики используют монотонную кубическую интерполяцию. По управляющим точкам кривых Безье оценивается время, когда пара линий может сближаться менее чем на {formatNumber(trendGap * 100)} % шкалы Y. Такие участки могут занимать до {maxCloseFraction * 100} % горизонта для любой пары внутри группы.</p>
        <p>Прогноз разбит на {forecastIntervalCount} равных участков. Лепестковая диаграмма показывает все {factors.length} факторов в конце своего участка. Значения между расчётными точками получены линейной интерполяцией. Красный квадрат отмечает значение за границей.</p>
        <p>R(t) — сценарный индекс от 0 до 1. Метод выбирается над графиком и применяется в каждой точке прогноза.</p>
        <h4>Средневзвешенное всех факторов</h4>
        <ReliabilityFormula method="weighted" />
        <p>Оценка sᵢ равна 1 − xᵢ для факторов {Array.from(lowerIsBetter, (index) => `m${index}`).join(', ')}. Для остальных факторов sᵢ = xᵢ.</p>
        <p>Вес нагрузки m<sub>{workloadFactorIndex + 1}</sub> выбран равным {formatNumber(workloadWeight * 100)} % для заметной реакции индекса на её колебания. Остаток поровну распределён между остальными факторами.</p>
        <h4>По матрице причинно-следственных связей</h4>
        <p>Общая надёжность R — отдельная строка матрицы. Как и для факторов, +1 усиливает поток роста B<sub>R</sub>, −1 — поток снижения D<sub>R</sub>. Прямую связь с R имеют {reliabilityLinks.slice(0, factors.length).filter((sign) => sign !== 0).length} из {factors.length} факторов — основные по каждой группе, остальные влияют на R через другие факторы. Все возмущения отмечены −1. Формулы приведены под матрицей.</p>
        <p>Статус показывает попадание в желаемый диапазон по траектории сценария. Для оценки вероятности функционального отказа нужны конкретная функция системы, критерий её отказа, физическое время и данные о её работе.</p>
      </section>
    </div>
    <details className="formula-details">
      <summary>Паспорт шести возмущений</summary>
      <DisturbancePassport />
    </details>
    <details className="formula-details">
      <summary>Матрица причинно-следственных связей</summary>
      <p>Строка задаёт фактор или общую надёжность R, столбец — влияющую переменную. +1 усиливает поток роста, −1 усиливает поток снижения, 0 означает отсутствие прямой связи. Для m<sub>{periodicFactorIndex + 1}</sub> входящие связи задают цель в начале прогноза.</p>
      <Matrix />
      <MatrixFormulas />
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
      <h3>Уравнения факторов по матрице</h3>
      <button className="button button-outline" type="button" onClick={() => {
        const rows = Array.from(equationList.current?.querySelectorAll('details') ?? [])
        const open = rows.some((row) => !row.open)
        rows.forEach((row) => { row.open = open })
      }}>Развернуть / свернуть все</button>
    </div>
    <p>В записи по образцу (3.10)–(3.11) m<sub>i</sub><sup>*</sup> — максимум шкалы или опорное значение для открытой шкалы, x<sub>j</sub> — нормированный фактор. Формула расчёта траекторий приведена в разделе «Динамика состояния».</p>
    <div className="equation-list" ref={equationList}>
      {equations.map((equation, i) => (
        <details className="formula-details" key={i} open={i === 0}>
          <summary><span className="math-index">m<sub>{i + 1}</sub></span> {factors[i].name}</summary>
          <div className="flows" tabIndex={0} aria-label={'Уравнение фактора ' + (i + 1)}>
            <MatrixFactorDerivative index={i + 1} />
            {flowFormula('B', i + 1, equation.B)}
            {flowFormula('D', i + 1, equation.D)}
            <MatrixFactorDerivative index={i + 1} equation={equation} />
          </div>
          <div className="activation-list">
            {[...equation.B.terms, ...equation.D.terms].map((term) => <div key={term[0]}>{activationFormula(term)}</div>)}
          </div>
        </details>
      ))}
      <details className="formula-details">
        <summary><span className="math-index">R</span> Общая надёжность</summary>
        <div className="flows" tabIndex={0} aria-label="Уравнение общей надёжности">
          <ReliabilityFormula method="matrix" />
        </div>
        <div className="activation-list">
          {[...reliabilityEquation.B.terms, ...reliabilityEquation.D.terms].map((term) => <div key={term[0]}>{activationFormula(term)}</div>)}
        </div>
      </details>
    </div>
  </section>
}
