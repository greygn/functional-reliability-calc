import { Fragment, useRef } from 'react'
import type { ReactNode } from 'react'
import { equations } from './equations'
import type { Activation, Flow } from './equations'
import { disturbances, factors, reliabilityAspects } from './factors'
import { formatNumber } from './format'
import { epsilon, integrationStep, interval } from './model'

const num = (value: number) => <mn>{String(value).replace('.', ',')}</mn>
const variable = (name: string) => <mi>{name}</mi>
const sub = (name: string, index: number | string) => <msub>{variable(name)}{typeof index === 'number' ? <mn>{index}</mn> : <mi>{index}</mi>}</msub>
const parens = (...nodes: ReactNode[]) => <mrow><mo>(</mo>{nodes.map((node, i) => <Fragment key={i}>{node}</Fragment>)}<mo>)</mo></mrow>
const frac = (top: ReactNode, bottom: ReactNode) => <mfrac>{top}{bottom}</mfrac>
const add = (...nodes: ReactNode[]) => combine('+', nodes)
const mul = (...nodes: ReactNode[]) => combine('·', nodes)
const time = parens(variable('t'))
const atTime = (name: string, index: number) => <mrow>{sub(name, index)}{time}</mrow>

function combine(sign: string, nodes: ReactNode[]) {
  return <mrow>{nodes.map((node, i) => <Fragment key={i}>{i > 0 && <mo>{sign}</mo>}{node}</Fragment>)}</mrow>
}

function Formula({ children }: { children: ReactNode }) {
  return <math display="block">{children}</math>
}

function activationFormula([id, source, kind, a, b, c, center]: Activation) {
  const x = sub('m', source)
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
  const terms = flow.terms.map(([id, source]) => <mrow>{sub('f', id)}{parens(atTime('m', source))}</mrow>)
  const shocks = flow.shocks.map((id) => atTime('Fak', id))
  if (shocks.length > 0) terms.push(shocks.length === 1 ? shocks[0] : parens(add(...shocks)))

  return <Formula>{atTime(name, factor)}<mo>=</mo>{mul(...terms)}</Formula>
}

export function FactorDerivative({ index = 'i' }: { index?: string | number }) {
  return <Formula>{frac(<mrow><mi>d</mi>{sub('m', index)}</mrow>, <mrow><mi>d</mi><mi>t</mi></mrow>)}
    <mo>=</mo>{frac(<mrow>{sub('B', index)}{time}<mo>−</mo>{sub('D', index)}{time}</mrow>, sub('m', index))}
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
  const physical = <msubsup><mi>m</mi><mi>i</mi><mtext>физ</mtext></msubsup>
  const min = <msub><mi>m</mi><mrow><mi>i</mi><mo>,</mo><mi>min</mi></mrow></msub>
  const max = <msub><mi>m</mi><mrow><mi>i</mi><mo>,</mo><mi>max</mi></mrow></msub>

  return <section id="formulas" className="formula-section" aria-labelledby="formula-heading">
    <div className="section-intro">
      <div><h2 id="formula-heading">Формулы модели</h2><p>Нормировка, система уравнений и все функции влияния.</p></div>
      <a className="button button-outline" href="#calculator">К калькулятору</a>
    </div>
    <div className="method-grid">
      <section className="method">
        <h3>Нормировка факторов</h3>
        <Formula>{sub('m', 'i')}<mo>=</mo><mi>clip</mi>{parens(
          frac(combine('−', [physical, min]), combine('−', [max, min])),
          <mo>,</mo>, <mi>ε</mi>, <mo>,</mo>, num(1),
        )}</Formula>
        <p>Нижняя граница ε = {formatNumber(epsilon)}. Порядковые уровни кодируются числами от 1. Для открытых шкал рабочий максимум указан у поля ввода. Значения ниже ε и выше 1 приводятся к ближайшей границе.</p>
        <Formula>{physical}<mo>=</mo>{add(min, mul(sub('m', 'i'), parens(combine('−', [max, min]))))}</Formula>
        <p>Результаты порядковых факторов показываются в баллах. После интегрирования возможны дробные значения.</p>
      </section>
      <section className="method">
        <h3>Динамика состояния</h3>
        <FactorDerivative />
        <p>В каждом потоке перемножаются функции влияния. При наличии возмущений произведение умножается на их сумму.</p>
        <Formula>{sub('y', 'i')}<mo>=</mo><msup>{sub('m', 'i')}{num(2)}</msup><mspace width="1em" />
          {frac(<mrow><mi>d</mi>{sub('y', 'i')}</mrow>, <mrow><mi>d</mi><mi>t</mi></mrow>)}<mo>=</mo>
          {mul(num(2), parens(combine('−', [sub('B', 'i'), sub('D', 'i')])))}
        </Formula>
        <p>Интегрирование методом Рунге–Кутты 4-го порядка с шагом до {formatNumber(integrationStep)} ед. модельного времени. Состояния ограничиваются интервалом [ε; 1].</p>
      </section>
      <section className="method">
        <h3>Внешние возмущения</h3>
        <Formula>{sub('Fak', 'k')}{time}<mo>=</mo>{frac(
          <mrow>{sub('v', 'k')}{time}</mrow>, <msub><mi>v</mi><mrow><mi>k</mi><mo>,</mo><mi>max</mi></mrow></msub>,
        )}</Formula>
        <p>Каждые {formatNumber(interval)} ед. модельного времени генератор независимо разыгрывает наличие каждого события. Величина зависит от среднего двух равномерных чисел из [0; 1]. Для аномальных данных среднее возводится в четвёртую степень, для канала связи и стресса — в третью. Так высокие значения встречаются реже. Число инцидентов и уровни принимают целые значения от 1 до 3 при наличии события и 0 в штатном состоянии.</p>
        <div className="table-scroll" tabIndex={0} aria-label="Параметры случайных возмущений">
          <table>
            <thead><tr><th scope="col">Возмущение</th><th scope="col">Диапазон</th><th scope="col">Шанс</th></tr></thead>
            <tbody>{disturbances.map(({ name, max: limit, unit, chance, levels }) => (
              <tr key={name}><th scope="row">{name}</th><td title={levels?.join(' / ')}>0–{limit} {unit ?? 'ур.'}</td><td>{Math.round(chance * 100)} %</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>
      <section className="method" id="readiness">
        <h3>Оценка готовности</h3>
        <Formula><mi>A</mi>{time}<mo>=</mo>{frac(num(1), add(num(1), mul(
          <mrow><mi>λ</mi>{time}</mrow>, <mrow><mi>MTTR</mi>{time}</mrow>,
        )))}</Formula>
        <p>Справочная оценка стационарной готовности при фиксированных на выбранном срезе λ и MTTR. На графике каждый срез даёт собственную оценку.</p>
        <p><a href="https://www.nasa.gov/wp-content/uploads/2023/11/170508-formulas-inherent-availability-and-reliability-with-constant-failure-and-repair-rates.pdf" target="_blank" rel="noreferrer">Формулы готовности NASA</a></p>
        <p>В модели три составляющие функциональной надёжности, для которых исходные уравнения задают динамику факторов без общей формулы свёртки.</p>
        <ul className="aspects-list">{reliabilityAspects.map((aspect) => <li key={aspect}>{aspect}</li>)}</ul>
      </section>
    </div>
    <details className="formula-details">
      <summary>Паспорт шести возмущений</summary>
      <DisturbancePassport />
    </details>
    <details className="formula-details">
      <summary>Матрица причинно-следственных связей</summary>
      <p>Строка задаёт фактор, столбец — влияющую переменную. +1 усиливает поток роста, −1 усиливает поток снижения, 0 означает отсутствие прямой связи.</p>
      <Matrix />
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
            <FactorDerivative index={i + 1} />
          </div>
          <div className="activation-list">
            {[...B.terms, ...D.terms].map((term) => <div key={term[0]}>{activationFormula(term)}</div>)}
          </div>
        </details>
      ))}
    </div>
  </section>
}
