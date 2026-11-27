import { useState } from 'react'
import type { FormEvent } from 'react'
import { disturbances, factorAspects, factorGroups, factors, presets, reliabilityAspects } from './factors'
import { formatFixed, formatNumber, parseDecimal } from './format'
import { createScenario, defaultHorizon, epsilon, interval, maxHorizon, minHorizon, scenarioLength, simulate } from './model'
import type { Point } from './model'
import ModelFormulas, { FactorDerivative } from './ModelFormulas'
import TrendChart from './TrendChart'
import './App.css'

type Run = {
  values: number[]
  horizon: number
  scenario: number[][]
  points: Point[]
}

const inputText = (value: number) => String(value).replace('.', ',')
const signed = (value: number) => (value >= 0 ? '+' : '−') + formatFixed(Math.abs(value), 3)

function runModel(values: number[], horizon: number, scenario: number[][]): Run {
  return { values, horizon, scenario, points: simulate(values, horizon, scenario) }
}

function FactorResults({ run }: { run: Run }) {
  const first = run.points[0]
  const last = run.points.at(-1)!
  return <details className="factor-results">
    <summary>Результаты по всем факторам</summary>
    <p>Начальное состояние после нормировки и итог на момент t = {formatNumber(run.horizon)}.</p>
    <div className="table-scroll" tabIndex={0} aria-label="Результаты по факторам">
      <table>
        <thead><tr><th scope="col">Фактор</th><th scope="col">Составляющая</th><th scope="col">Ввод</th><th scope="col">Начало</th><th scope="col">Итог</th><th scope="col">Шкала</th></tr></thead>
        <tbody>{factors.map(({ name, unit, levels }, i) => <tr key={name}>
          <th scope="row"><span className="math-index">m<sub>{i + 1}</sub></span> {name}</th>
          <td>{reliabilityAspects[factorAspects[i]]}</td>
          <td>{formatNumber(run.values[i], 8)}</td>
          <td>{formatNumber(first.values[i], 8)}</td>
          <td>{formatNumber(last.values[i], 8)}</td>
          <td>{unit ?? (levels ? 'уровень' : '—')}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </details>
}

function DisturbancePanel({ run, onRegenerate }: { run: Run; onRegenerate: () => void }) {
  const [segment, setSegment] = useState(0)
  const segmentCount = scenarioLength(run.horizon)
  const currentSegment = Math.min(segment, segmentCount - 1)
  const inputs = run.scenario[currentSegment]
  return <section className="panel shocks-panel" aria-labelledby="shocks-heading">
    <div className="panel-header">
      <div><h2 id="shocks-heading">Возмущения</h2><p>Внешние входы генерируются случайно.</p></div>
      <button type="button" className="button button-outline" onClick={onRegenerate}>
        <span aria-hidden="true" className="refresh-icon">⟳</span> Новый сценарий
      </button>
    </div>
    <div className="shocks-content">
      <div className="shocks-time">
        <label htmlFor="shock-interval">Интервал модельного времени</label>
        <select id="shock-interval" value={currentSegment} onChange={(event) => setSegment(Number(event.target.value))}>
          {Array.from({ length: segmentCount }, (_, i) => (
            <option key={i} value={i}>{formatNumber(i * interval)}–{formatNumber(Math.min((i + 1) * interval, run.horizon))}</option>
          ))}
        </select>
      </div>
      <div className="shocks-grid">
        {disturbances.map(({ name, unit, max, levels, digits }, i) => (
          <div className="shock" key={name}>
            <div className="shock-label"><span className="math-index">Fak<sub>{i + 1}</sub></span><span>{name}</span></div>
            <div className="shock-value">{levels ? levels[inputs[i]] : formatNumber(inputs[i], digits)}{unit && <small> {unit}</small>}</div>
            <div className="shock-bar" aria-hidden="true"><span style={{ width: `${inputs[i] / max * 100}%` }} /></div>
          </div>
        ))}
      </div>
    </div>
  </section>
}

function SummaryPanel({ run, pending }: { run: Run; pending: boolean }) {
  const start = run.points[0]
  const end = run.points.at(-1)!
  return <section className="panel result-panel" aria-labelledby="result-heading">
    <div className="panel-header">
      <h2 id="result-heading">Результат</h2>
      <span className="result-time">t = {formatNumber(end.time)}</span>
    </div>
    <div className="result-content">
      <div className="metric-title">Оценка готовности <a href="#readiness">Формула</a></div>
      <div className="metric-line" aria-live="polite">
        <strong className="metric">{formatFixed(end.availability * 100, 3)}<span> %</span></strong>
        <span className="metric-delta">{signed((end.availability - start.availability) * 100)} п. п.</span>
      </div>
      <p className="metric-start">В начале {formatFixed(start.availability * 100, 3)} %</p>
      {pending && <p className="pending" role="status">Показан последний расчёт. Примените изменения кнопкой «Рассчитать».</p>}
      <div className="mini-metrics">
        <div><span>Интенсивность отказов</span><strong>{formatNumber(end.values[5], 6)} <small>1/ч</small></strong></div>
        <div><span>Восстановление · MTTR</span><strong>{formatNumber(end.values[17], 2)} <small>ч</small></strong></div>
      </div>
      <TrendChart points={run.points} />
    </div>
  </section>
}

export default function App() {
  const [draft, setDraft] = useState(() => presets[0].values.map(inputText))
  const [horizon, setHorizon] = useState(inputText(defaultHorizon))
  const [run, setRun] = useState(() => runModel(presets[0].values, defaultHorizon, createScenario()))
  const [group, setGroup] = useState(0)
  const [error, setError] = useState<{ index: number; message: string } | null>(null)

  const activePreset = presets.findIndex(({ values }) => values.every((value, i) => value === parseDecimal(draft[i])))
  const pending = parseDecimal(horizon) !== run.horizon || run.values.some((value, i) => value !== parseDecimal(draft[i]))

  function inferHorizon() {
    const time = parseDecimal(horizon)
    return Number.isFinite(time) && time >= minHorizon && time <= maxHorizon ? time : null
  }

  function choosePreset(index: number) {
    const values = presets[index].values
    const time = inferHorizon() ?? run.horizon
    setDraft(values.map(inputText))
    setHorizon(inputText(time))
    setError(null)
    setRun(runModel(values, time, run.scenario))
  }

  function updateFactor(index: number, value: string) {
    setDraft(draft.map((entry, i) => i === index ? value : entry))
    if (error?.index === index) setError(null)
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = draft.map(parseDecimal)
    const invalid = values.findIndex((value, i) => {
      const { min, max, openScale, levels } = factors[i]
      return !Number.isFinite(value) || value < min || (!openScale && value > max) || Boolean(levels && !Number.isInteger(value))
    })
    if (invalid !== -1) {
      const { name, min, max, openScale } = factors[invalid]
      const range = openScale ? `от ${formatNumber(min)}` : `от ${formatNumber(min)} до ${formatNumber(max, 6)}`
      setError({ index: invalid, message: `«${name}» — введите число ${range}.` })
      setGroup(Math.floor(invalid / 5))
      requestAnimationFrame(() => document.getElementById(`factor-${invalid}`)?.focus())
      return
    }

    const time = inferHorizon()
    if (time === null) {
      setError({ index: -1, message: `Укажите время расчёта от ${formatNumber(minHorizon)} до ${formatNumber(maxHorizon)}.` })
      document.getElementById('horizon')?.focus()
      return
    }
    setError(null)
    setRun(runModel(values, time, run.scenario))
  }

  return (
    <main className="shell">
      <section id="calculator" className="intro" aria-labelledby="page-title">
        <div className="intro-text">
          <h1 id="page-title">Функциональная<br className="title-break" /> надёжность</h1>
          <div className="intro-meta">
            <p>Калькулятор для информационных систем</p>
            <a href="#formulas">Формулы модели</a>
          </div>
        </div>
        <div className="intro-model" aria-hidden="true">
          <FactorDerivative />
        </div>
      </section>
      <div className="workspace">
        <form className="panel input-panel" noValidate onSubmit={calculate} aria-labelledby="inputs-heading">
          <div className="panel-header">
            <div><h2 id="inputs-heading">Исходные факторы</h2><p>Выберите пресет или измените значения вручную.</p></div>
          </div>
          <div className="presets" role="group" aria-label="Пресеты">
            {presets.map(({ name }, i) => <button className="preset" type="button" key={name}
              aria-pressed={activePreset === i} onClick={() => choosePreset(i)}>{name}</button>)}
          </div>
          <div className="factor-groups" role="group" aria-label="Группы факторов">
            {factorGroups.map((name, i) => <button type="button" key={name} onClick={() => setGroup(i)}
              aria-pressed={group === i} aria-controls="factor-fields">{name}</button>)}
          </div>
          <div id="factor-fields" className="factor-fields">
            {factors.slice(group * 5, group * 5 + 5).map(({ name, min, max, unit, levels, openScale }, localIndex) => {
              const i = group * 5 + localIndex
              const invalid = error?.index === i
              const hint = levels ? (unit ?? 'уровень') : openScale
                ? `${formatNumber(min)}…∞${unit ? ` ${unit}` : ''} · модель до ${formatNumber(max, 6)}`
                : `${formatNumber(min)}–${formatNumber(max, 6)}${unit ? ` ${unit}` : ''}`
              return <div className="factor-field" key={i}>
                <span className="math-index factor-index" aria-hidden="true">m<sub>{i + 1}</sub></span>
                <div className="field-caption">
                  <label htmlFor={`factor-${i}`}>{name}</label>
                  <small id={`hint-${i}`}>{hint}</small>
                </div>
                {levels
                  ? <select id={`factor-${i}`} aria-invalid={invalid} aria-describedby={`hint-${i}`}
                    title={levels[Number(draft[i]) - min]}
                    value={draft[i]} onChange={(event) => updateFactor(i, event.target.value)}>
                    {levels.map((level, j) => <option key={level} value={min + j}>
                      {unit === 'CMMI' ? `${min + j} · ${level}` : level}
                    </option>)}
                  </select>
                  : <input id={`factor-${i}`} inputMode="decimal" type="text" aria-invalid={invalid}
                    aria-describedby={invalid ? `hint-${i} input-error` : `hint-${i}`}
                    value={draft[i]} onChange={(event) => updateFactor(i, event.target.value)} />}
              </div>
            })}
          </div>
          {error && <p id="input-error" className="input-error" role="alert">{error.message}</p>}
          <div className="form-footer">
            <div className="field-caption">
              <label htmlFor="horizon">Горизонт расчёта</label>
              <small id="horizon-hint">{formatNumber(minHorizon)}–{formatNumber(maxHorizon)} ед. модельного времени</small>
            </div>
            <input id="horizon" type="text" inputMode="decimal" value={horizon} aria-invalid={error?.index === -1}
              aria-describedby={error?.index === -1 ? 'horizon-hint input-error' : 'horizon-hint'}
              onChange={(event) => {
                setHorizon(event.target.value)
                if (error?.index === -1) setError(null)
              }} />
            <button className="button button-primary" type="submit">Рассчитать</button>
          </div>
          {run.values.some((value, i) => value > factors[i].max ||
            value < factors[i].min + epsilon * (factors[i].max - factors[i].min))
          && <p className="clip-note">Часть введённых значений приведена к <a href="#formulas">границам нормировки</a>.</p>}
        </form>
        <SummaryPanel run={run} pending={pending} />
        <DisturbancePanel run={run} onRegenerate={() => setRun(runModel(run.values, run.horizon, createScenario()))} />
        <FactorResults run={run} />
      </div>
      <ModelFormulas />
    </main>
  )
}
