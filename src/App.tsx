import { useState } from 'react'
import type { ComponentProps, FormEvent } from 'react'
import { disturbances, disturbanceValue, factorGroups, factorInputValue, factors, factorsPerGroup, groupIndices, presets } from './factors'
import { formatInput, formatNumber, parseDecimal } from './format'
import { startRangeViolation, suggestedTargets, summarizeForecast } from './forecast'
import type { FactorForecast, Range } from './forecast'
import { createScenario, defaultHorizon, defaultModelRate, maxHorizon, minHorizon, modelRates, simulate } from './model'
import type { Point } from './model'
import ForecastResults from './ForecastResults'
import ModelFormulas, { MatrixFactorDerivative } from './ModelFormulas'
import TrendChart from './TrendChart'
import './App.css'

type Run = {
  values: number[]
  targets: Range[]
  horizon: number
  rate: number
  scenario: number[]
  points: Point[]
  forecasts: FactorForecast[]
}

const inputText = (value: number) => String(value).replace('.', ',')
const parseFactor = (value: string, index: number) => factorInputValue(parseDecimal(value), index)
const targetInput = ({ min, max }: Range) => ({
  min: inputText(min), max: inputText(max), suggested: true,
})
const targetInputs = (targets: Range[]) => targets.map(targetInput)
const initialValues = presets[0].values.map(factorInputValue)
const initialTargets = suggestedTargets(initialValues)

function DecimalInput({ value, onChange, ...props }: Omit<ComponentProps<'input'>, 'value' | 'onChange'> & {
  value: string
  onChange: (value: string) => void
}) {
  const [editing, setEditing] = useState(false)
  return <input {...props} type="text" inputMode="decimal" value={editing ? value : formatInput(value)}
    onChange={(event) => {
      setEditing(true)
      onChange(event.target.value)
    }}
    onBlur={() => setEditing(false)} />
}

function FactorGroups({ label, fields, group, onSelect }: {
  label: string
  fields: string
  group: number
  onSelect: (group: number) => void
}) {
  return <div className="factor-groups" role="group" aria-label={label}>
    {factorGroups.map((name, i) => <button type="button" key={name} onClick={() => onSelect(i)}
      aria-pressed={group === i} aria-controls={fields}>{name}</button>)}
  </div>
}

function factorHint(index: number) {
  const { min, max, unit, terms, scores } = factors[index]
  if (terms || scores) return `${unit ?? 'уровни'} · ${min}–${max}`
  const scale = max === undefined ? `от ${formatNumber(min)}` : `${formatNumber(min)}–${formatNumber(max)}`
  return unit ? `${scale} ${unit}` : scale
}

function runModel(
  values: number[], targets: Range[], horizon: number, scenario: number[], rate: number,
): Run {
  const points = simulate(values, horizon, scenario, rate)
  return { values, targets, horizon, scenario, rate, points, forecasts: summarizeForecast(points, targets) }
}

function DisturbancePanel({ scenario }: { scenario: number[] }) {
  return <section className="panel shocks-panel" aria-labelledby="shocks-heading">
    <div className="panel-header">
      <div>
        <h2 id="shocks-heading">Возмущения</h2>
        <p>Фиксируются на старте и действуют на всём горизонте прогноза.</p>
      </div>
    </div>
    <div className="shocks-grid">
      {disturbances.map(({ name, unit, max, levels }, i) => {
        const value = disturbanceValue(scenario[i], i)
        return <div className="shock" key={name}>
          <div className="shock-label"><span className="math-index">Fak<sub>{i + 1}</sub></span><span>{name}</span></div>
          <div className="shock-value">
            {levels ? <>{levels[scenario[i]]} <small>· {formatNumber(value)}</small></> : formatNumber(value)}
            {unit && <small> {unit}</small>}
          </div>
          <div className="shock-bar" aria-hidden="true"><span style={{ width: `${value / max * 100}%` }} /></div>
        </div>
      })}
    </div>
  </section>
}

function SummaryPanel({ run, pending, onRegenerate }: { run: Run; pending: boolean; onRegenerate: () => void }) {
  const breaches = run.forecasts.filter(({ firstBreach }) => firstBreach !== null).length
  return <section className="panel result-panel" id="dynamics" aria-labelledby="result-heading">
    <div className="panel-header">
      <div>
        <h2 id="result-heading">Динамика факторов</h2>
      </div>
      <div className="result-links"><a href="#forecast">Диаграммы</a><a href="#factor-values">Значения</a></div>
    </div>
    <div className="result-content">
      <div className="scenario-actions">
        <p className={breaches ? 'forecast-status breach-text' : 'forecast-status'} role="status">
          {breaches ? `Выход из желаемого диапазона у ${breaches} из ${factors.length} факторов` : 'Все факторы в желаемых диапазонах на всём горизонте'}
        </p>
        <button type="button" className="button button-outline" onClick={onRegenerate}>
          <span aria-hidden="true" className="refresh-icon">⟳</span> Новый сценарий
        </button>
      </div>
      {pending && <p className="pending" role="status">Показан последний расчёт. Примените изменения кнопкой «Рассчитать».</p>}
      <TrendChart points={run.points} scenario={run.scenario} />
    </div>
  </section>
}

export default function App() {
  const [draft, setDraft] = useState(() => presets[0].values.map(inputText))
  const [targetDraft, setTargetDraft] = useState(() => targetInputs(initialTargets))
  const [horizon, setHorizon] = useState(inputText(defaultHorizon))
  const [rate, setRate] = useState(defaultModelRate)
  const [run, setRun] = useState(() => runModel(initialValues, initialTargets, defaultHorizon, createScenario(), defaultModelRate))
  const [initialGroup, setInitialGroup] = useState(0)
  const [targetGroup, setTargetGroup] = useState(0)
  const [error, setError] = useState<{ field: string; message: string } | null>(null)

  const activePreset = presets.findIndex(({ values }) => values.every((value, i) => value === parseDecimal(draft[i])))
  const draftValues = draft.map(parseFactor)
  const pending = rate !== run.rate || parseDecimal(horizon) !== run.horizon
    || run.values.some((value, i) => value !== draftValues[i])
    || run.targets.some(({ min, max }, i) => min !== parseDecimal(targetDraft[i].min) || max !== parseDecimal(targetDraft[i].max))
  const errorMessage = error && <p id="input-error" className="input-error" role="alert">{error.message}</p>

  function inferHorizon() {
    const time = parseDecimal(horizon)
    return Number.isFinite(time) && time >= minHorizon && time <= maxHorizon ? time : null
  }

  function choosePreset(index: number) {
    const codes = presets[index].values
    const values = codes.map(factorInputValue)
    const time = inferHorizon() ?? run.horizon
    setDraft(codes.map(inputText))
    setHorizon(inputText(time))
    applyForecast(values, time)
  }

  function clearFactorError(index: number) {
    if (error?.field === `factor-${index}` || error?.field === `target-min-${index}` || error?.field === `target-max-${index}`) {
      setError(null)
    }
  }

  function updateFactor(index: number, value: string) {
    setDraft(draft.map((entry, i) => i === index ? value : entry))
    clearFactorError(index)
  }

  function updateTarget(index: number, bound: keyof Range, value: string) {
    setTargetDraft(targetDraft.map((range, i) => i === index ? { ...range, [bound]: value, suggested: false } : range))
    clearFactorError(index)
  }

  function showError(field: string, message: string, index?: number) {
    setError({ field, message })
    if (index !== undefined) {
      const group = Math.floor(index / factorsPerGroup)
      if (field.startsWith('target-')) setTargetGroup(group)
      else setInitialGroup(group)
    }
    requestAnimationFrame(() => document.getElementById(field)?.focus())
  }

  function inScale(value: number, i: number) {
    const { min, max } = factors[i]
    return Number.isFinite(value) && value >= min && (max === undefined || value <= max)
  }

  function scaleText(i: number) {
    const { min, max } = factors[i]
    return max === undefined ? `от ${formatNumber(min)}` : `от ${formatNumber(min)} до ${formatNumber(max)}`
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const invalid = draftValues.findIndex((value, i) => !inScale(value, i))
    if (invalid !== -1) {
      const { name, terms, scores } = factors[invalid]
      const requirement = terms || scores ? 'выберите значение из списка' : `введите число ${scaleText(invalid)}`
      showError(`factor-${invalid}`, `«${name}» — ${requirement}.`, invalid)
      return
    }

    applyForecast(draftValues, inferHorizon())
  }

  function applyForecast(values: number[], time: number | null) {
    if (time === null) {
      showError('horizon', `Укажите время расчёта от ${formatNumber(minHorizon)} до ${formatNumber(maxHorizon)}.`)
      return
    }
    let inputs = targetDraft
    if (targetDraft.some((target) => target.suggested)) {
      const suggested = targetInputs(suggestedTargets(values, time, rate))
      inputs = targetDraft.map((target, i) => target.suggested ? suggested[i] : target)
    }
    const targets = inputs.map(({ min, max }) => ({ min: parseDecimal(min), max: parseDecimal(max) }))
    const invalidTarget = targets.findIndex(({ min, max }, i) => !inScale(min, i) || !inScale(max, i) || min >= max)
    if (invalidTarget !== -1) {
      const { min, max } = targets[invalidTarget]
      const name = factors[invalidTarget].name
      const badMin = !inScale(min, invalidTarget)
      const badMax = !inScale(max, invalidTarget)
      const bound = badMin ? 'min' : 'max'
      const message = badMin || badMax
        ? `«${name}» — укажите границы ${scaleText(invalidTarget)}.`
        : `«${name}» — верхняя граница должна быть выше нижней.`
      showError(`target-${bound}-${invalidTarget}`, message, invalidTarget)
      return
    }

    for (const [i, value] of values.entries()) {
      const bound = startRangeViolation(value, targets[i], i)
      if (bound !== null) {
        const requirement = bound === 'min' ? 'нижняя граница должна быть ниже' : 'верхняя граница должна быть выше'
        showError(`target-${bound}-${i}`, `«${factors[i].name}» — ${requirement} исходного значения ${formatNumber(value)}.`, i)
        return
      }
    }

    setError(null)
    setTargetDraft(inputs)
    setRun((current) => runModel(values, targets, time, current.scenario, rate))
  }

  return (
    <main className="shell">
      <section id="calculator" className="intro" aria-labelledby="page-title">
        <div className="intro-text">
          <h1 id="page-title">Функциональная<br className="title-break" /> надёжность</h1>
          <div className="intro-meta">
            <p>Сценарный прогноз факторов информационной системы и проверка желаемых диапазонов</p>
            <a href="#dynamics">График динамики</a>
            <a href="#formulas">Формулы модели</a>
          </div>
        </div>
        <div className="intro-model" aria-hidden="true">
          <MatrixFactorDerivative />
        </div>
      </section>
      <div className="workspace">
        <form className="calculation-form" noValidate onSubmit={calculate} aria-label="Настройки расчёта">
          <section className="panel input-panel" aria-labelledby="inputs-heading">
            <div className="panel-header">
              <h2 id="inputs-heading">Первоначальные значения</h2>
            </div>
            <div className="presets" role="group" aria-label="Пресеты">
              {presets.map(({ name }, i) => <button className="preset" type="button" key={name}
                aria-pressed={activePreset === i} onClick={() => choosePreset(i)}>{name}</button>)}
            </div>
            <FactorGroups label="Группы первоначальных значений" fields="initial-fields"
              group={initialGroup} onSelect={setInitialGroup} />
            <div id="initial-fields" className="factor-fields">
              {groupIndices(initialGroup).map((i) => {
                const { name, min, unit, terms, scores } = factors[i]
                const choices = terms ?? scores
                const id = `factor-${i}`
                const hint = `hint-initial-${i}`
                const invalid = error?.field === id
                const describedBy = invalid ? `${hint} input-error` : hint
                return <div className="factor-field" key={i}>
                  <span className="math-index factor-index" aria-hidden="true">m<sub>{i + 1}</sub></span>
                  <div className="field-caption">
                    <label htmlFor={id}>{name}</label>
                    <small id={hint}>
                      {factorHint(i)}
                      {terms && <> · В расчёте {formatNumber(draftValues[i])}</>}
                    </small>
                  </div>
                  {choices
                    ? <select id={id} aria-invalid={invalid} aria-describedby={describedBy}
                      title={terms?.[Number(draft[i]) - min]}
                      value={draft[i]} onChange={(event) => updateFactor(i, event.target.value)}>
                      {choices.map((choice, j) => <option key={choice} value={scores?.[j] ?? min + j}>
                        {unit === 'CMMI' ? `${min + j} · ${choice}` : choice}
                      </option>)}
                    </select>
                    : <DecimalInput id={id} aria-invalid={invalid} aria-describedby={describedBy}
                      value={draft[i]} onChange={(value) => updateFactor(i, value)} />}
                </div>
              })}
            </div>
            {error?.field.startsWith('factor-') && errorMessage}
          </section>
          <section className="panel input-panel" aria-labelledby="target-heading">
            <div className="panel-header">
              <h2 id="target-heading">Желаемые диапазоны</h2>
            </div>
            <div className="target-help">
              <p>Автоматические границы учитывают прогноз без возмущений.</p>
              <button type="button" className="preset" onClick={() => {
                const values = draftValues.map((value, i) => inScale(value, i) ? value : run.values[i])
                setTargetDraft(targetInputs(suggestedTargets(values, inferHorizon() ?? run.horizon, rate)))
                if (error?.field.startsWith('target-')) setError(null)
              }}>Вернуть базовые</button>
            </div>
            <FactorGroups label="Группы желаемых диапазонов" fields="target-fields"
              group={targetGroup} onSelect={setTargetGroup} />
            <div id="target-fields" className="factor-fields">
              {groupIndices(targetGroup).map((i) => {
                const { name } = factors[i]
                const hint = `hint-target-${i}`
                return <div className="factor-field factor-field-target" key={i}>
                  <span className="math-index factor-index" aria-hidden="true">m<sub>{i + 1}</sub></span>
                  <div className="field-caption">
                    {name}
                    <small id={hint}>
                      {factorHint(i)} · Исходное значение {Number.isFinite(draftValues[i]) ? formatNumber(draftValues[i]) : '—'}
                    </small>
                  </div>
                  {(['min', 'max'] as const).map((bound) => {
                    const id = `target-${bound}-${i}`
                    const invalid = error?.field === id
                    const title = bound === 'min' ? 'От' : 'До'
                    return <label className="target-bound" key={bound}>
                      <span>{title}</span>
                      <DecimalInput id={id} aria-label={`${title} — ${name}`}
                        aria-invalid={invalid} aria-describedby={invalid ? `${hint} input-error` : hint}
                        value={targetDraft[i][bound]} onChange={(value) => updateTarget(i, bound, value)} />
                    </label>
                  })}
                </div>
              })}
            </div>
            {error?.field.startsWith('target-') && errorMessage}
          </section>
          <div className="panel calculation-controls">
            {error?.field === 'horizon' && errorMessage}
            <div className="form-footer">
              <label className="calculation-rate">
                <span>Темп модели</span>
                <select id="model-rate" value={rate} onChange={(event) => setRate(Number(event.target.value))}>
                  {modelRates.map((value) => <option value={value} key={value}>
                    {formatNumber(value)}× · {value === 1 ? 'Базовый' : 'Замедленный'}
                  </option>)}
                </select>
              </label>
              <div className="calculation-horizon">
                <div className="field-caption">
                  <label htmlFor="horizon">Горизонт расчёта</label>
                  <small id="horizon-hint">{formatNumber(minHorizon)}–{formatNumber(maxHorizon)} ед. прогноза</small>
                </div>
                <DecimalInput id="horizon" value={horizon} aria-invalid={error?.field === 'horizon'}
                  aria-describedby={error?.field === 'horizon' ? 'horizon-hint input-error' : 'horizon-hint'}
                  onChange={(value) => {
                    setHorizon(value)
                    if (error?.field === 'horizon') setError(null)
                  }} />
              </div>
              <button className="button button-primary" type="submit">Рассчитать</button>
            </div>
          </div>
        </form>
        <SummaryPanel run={run} pending={pending}
          onRegenerate={() => setRun(runModel(run.values, run.targets, run.horizon, createScenario(), run.rate))} />
        <ForecastResults forecasts={run.forecasts} />
        <DisturbancePanel scenario={run.scenario} />
      </div>
      <ModelFormulas />
    </main>
  )
}
