import { useState } from 'react'
import type { FormEvent } from 'react'
import { disturbances, disturbanceValue, factorGroups, factorInputValue, factors, factorsPerGroup, groupIndices, presets } from './factors'
import { formatNumber, formatTimeTicks, parseDecimal } from './format'
import { startRangeViolation, suggestedTargets, summarizeForecast } from './forecast'
import type { FactorForecast, Range } from './forecast'
import { appliedScenario, createScenario, defaultHorizon, defaultModelRate, maxHorizon, minHorizon, modelRates, scenarioLength, scenarioTime, simulate } from './model'
import type { DisturbanceMode, Point } from './model'
import ForecastResults from './ForecastResults'
import ModelFormulas, { FactorDerivative } from './ModelFormulas'
import TrendChart from './TrendChart'
import './App.css'

type Run = {
  values: number[]
  targets: Range[]
  horizon: number
  rate: number
  disturbanceMode: DisturbanceMode
  scenario: number[][]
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

function runModel(
  values: number[], targets: Range[], horizon: number, scenario: number[][], rate: number, disturbanceMode: DisturbanceMode,
): Run {
  const points = simulate(values, horizon, scenario, rate, disturbanceMode)
  return { values, targets, horizon, scenario, rate, disturbanceMode, points, forecasts: summarizeForecast(points, targets) }
}

const disturbanceModeLabels: Record<DisturbanceMode, string> = {
  varying: 'Меняются по интервалам',
  fixed: 'Фиксируются на старте',
  off: 'Без возмущений',
}

const disturbanceDescriptions: Record<DisturbanceMode, string> = {
  varying: 'Опорные значения случайного сценария. После первого интервала воздействие плавно меняется от предыдущего уровня к новому.',
  fixed: 'Начальные значения текущего сценария действуют на всём горизонте прогноза.',
  off: 'Все воздействия равны нулю. При включении возмущений снова используется текущий сценарий.',
}

function DisturbancePanel({ run }: { run: Run }) {
  const [segment, setSegment] = useState(0)
  const varying = run.disturbanceMode === 'varying'
  const segmentCount = varying ? scenarioLength(run.horizon) : 1
  const currentSegment = Math.min(segment, segmentCount - 1)
  const inputs = appliedScenario(run.scenario, run.disturbanceMode)[currentSegment]
  const timeLabels = formatTimeTicks([...Array.from({ length: segmentCount }, (_, i) => scenarioTime(i)), run.horizon])
  return <section className="panel shocks-panel" aria-labelledby="shocks-heading">
    <div className="panel-header">
      <div>
        <h2 id="shocks-heading">Возмущения</h2>
        <p>{disturbanceDescriptions[run.disturbanceMode]}</p>
      </div>
    </div>
    <div className="shocks-content">
      {varying && <div className="shocks-time">
          <label htmlFor="shock-interval">Интервал прогноза</label>
        <select id="shock-interval" value={currentSegment} onChange={(event) => setSegment(Number(event.target.value))}>
          {Array.from({ length: segmentCount }, (_, i) => (
            <option key={i} value={i}>{timeLabels[i]}–{timeLabels[i + 1]}</option>
          ))}
        </select>
      </div>}
      <div className="shocks-grid">
        {disturbances.map(({ name, unit, max, levels, digits }, i) => {
          const value = disturbanceValue(inputs[i], i)
          return <div className="shock" key={name}>
            <div className="shock-label"><span className="math-index">Fak<sub>{i + 1}</sub></span><span>{name}</span></div>
            <div className="shock-value">
              {levels ? <>{levels[inputs[i]]} <small>· {formatNumber(value, 4)}</small></> : formatNumber(value, digits)}
              {unit && <small> {unit}</small>}
            </div>
            <div className="shock-bar" aria-hidden="true"><span style={{ width: `${value / max * 100}%` }} /></div>
          </div>
        })}
      </div>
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
        <button type="button" className="button button-outline" onClick={onRegenerate} disabled={run.disturbanceMode === 'off'}>
          <span aria-hidden="true" className="refresh-icon">⟳</span> Новый сценарий
        </button>
      </div>
      {pending && <p className="pending" role="status">Показан последний расчёт. Примените изменения кнопкой «Рассчитать».</p>}
      <TrendChart points={run.points} />
    </div>
  </section>
}

export default function App() {
  const [draft, setDraft] = useState(() => presets[0].values.map(inputText))
  const [targetDraft, setTargetDraft] = useState(() => targetInputs(initialTargets))
  const [horizon, setHorizon] = useState(inputText(defaultHorizon))
  const [rate, setRate] = useState(defaultModelRate)
  const [run, setRun] = useState(() => runModel(initialValues, initialTargets, defaultHorizon, createScenario(), defaultModelRate, 'varying'))
  const [group, setGroup] = useState(0)
  const [editor, setEditor] = useState<'initial' | 'target'>('initial')
  const [error, setError] = useState<{ field: string; message: string } | null>(null)

  const activePreset = presets.findIndex(({ values }) => values.every((value, i) => value === parseDecimal(draft[i])))
  const draftValues = draft.map(parseFactor)
  const pending = rate !== run.rate || parseDecimal(horizon) !== run.horizon
    || run.values.some((value, i) => value !== draftValues[i])
    || run.targets.some(({ min, max }, i) => min !== parseDecimal(targetDraft[i].min) || max !== parseDecimal(targetDraft[i].max))

  function inferHorizon() {
    const time = parseDecimal(horizon)
    return Number.isFinite(time) && time >= minHorizon && time <= maxHorizon ? time : null
  }

  function changeDisturbanceMode(mode: DisturbanceMode) {
    setRun((current) => runModel(current.values, current.targets, current.horizon, current.scenario, current.rate, mode))
  }

  function choosePreset(index: number) {
    const codes = presets[index].values
    const values = codes.map(factorInputValue)
    const time = inferHorizon() ?? run.horizon
    setDraft(codes.map(inputText))
    setHorizon(inputText(time))
    applyForecast(values, time, 'target')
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

  function showError(field: string, message: string, index?: number, mode: typeof editor = 'initial') {
    setError({ field, message })
    if (index !== undefined) {
      setGroup(Math.floor(index / factorsPerGroup))
      setEditor(mode)
    }
    requestAnimationFrame(() => document.getElementById(field)?.focus())
  }

  function showStartRangeError(index: number, value: number, bound: keyof Range, mode: typeof editor) {
    const field = mode === 'initial' ? `factor-${index}` : `target-${bound}-${index}`
    const requirement = bound === 'min' ? 'нижняя граница должна быть ниже' : 'верхняя граница должна быть выше'
    showError(field, `«${factors[index].name}» — ${requirement} исходного значения ${formatNumber(value, 8)}.`, index, mode)
  }

  function inScale(value: number, i: number) {
    const { min, max } = factors[i]
    return Number.isFinite(value) && value >= min && (max === undefined || value <= max)
  }

  function scaleText(i: number) {
    const { min, max } = factors[i]
    return max === undefined ? `от ${formatNumber(min)}` : `от ${formatNumber(min)} до ${formatNumber(max, 8)}`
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

    applyForecast(draftValues, inferHorizon(), editor)
  }

  function applyForecast(values: number[], time: number | null, mode: typeof editor) {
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
      showError(`target-${bound}-${invalidTarget}`, message, invalidTarget, 'target')
      return
    }

    for (const [i, value] of values.entries()) {
      const bound = startRangeViolation(value, targets[i], i)
      if (bound !== null) {
        showStartRangeError(i, value, bound, mode)
        return
      }
    }

    setError(null)
    setTargetDraft(inputs)
    setRun((current) => runModel(values, targets, time, current.scenario, rate, current.disturbanceMode))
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
          <FactorDerivative />
        </div>
      </section>
      <div className="workspace">
        <form className="panel input-panel" noValidate onSubmit={calculate} aria-labelledby="inputs-heading">
          <div className="panel-header">
            <h2 id="inputs-heading">Параметры прогноза</h2>
          </div>
          <div className="editor-modes" role="group" aria-label="Что редактировать">
            <button type="button" className="preset" onClick={() => setEditor('initial')}
              aria-pressed={editor === 'initial'} aria-controls="factor-fields">Исходные значения</button>
            <button type="button" className="preset" onClick={() => setEditor('target')}
              aria-pressed={editor === 'target'} aria-controls="factor-fields">Желаемые диапазоны</button>
          </div>
          {editor === 'initial' ? <div className="presets" role="group" aria-label="Пресеты">
            {presets.map(({ name }, i) => <button className="preset" type="button" key={name}
              aria-pressed={activePreset === i} onClick={() => choosePreset(i)}>{name}</button>)}
          </div> : <div className="target-help">
            <p>Автоматические диапазоны учитывают прогноз без возмущений и обновляются при расчёте. Ручные границы задавайте с запасом от исходного значения.</p>
            <button type="button" className="preset" onClick={() => {
              const values = draftValues.map((value, i) => inScale(value, i) ? value : run.values[i])
              setTargetDraft(targetInputs(suggestedTargets(values, inferHorizon() ?? run.horizon, rate)))
              setError(null)
            }}>Вернуть базовые</button>
          </div>}
          <div className="factor-groups" role="group" aria-label="Группы факторов">
            {factorGroups.map((name, i) => <button type="button" key={name} onClick={() => setGroup(i)}
              aria-pressed={group === i} aria-controls="factor-fields">{name}</button>)}
          </div>
          <div id="factor-fields" className="factor-fields">
            {groupIndices(group).map((i) => {
              const { name, min, max, unit, terms, scores } = factors[i]
              const choices = terms ?? scores
              const initialId = `factor-${i}`
              const invalid = error?.field === initialId
              const hint = choices ? `${unit ?? 'уровни'} · ${min}–${max}` : max === undefined
                ? `от ${formatNumber(min)}${unit ? ` ${unit}` : ''}`
                : `${formatNumber(min)}–${formatNumber(max, 6)}${unit ? ` ${unit}` : ''}`
              return <div className={editor === 'target' ? 'factor-field factor-field-target' : 'factor-field'} key={i}>
                <span className="math-index factor-index" aria-hidden="true">m<sub>{i + 1}</sub></span>
                <div className="field-caption">
                  {editor === 'initial' ? <label htmlFor={initialId}>{name}</label> : name}
                  <small id={`hint-${i}`}>
                    {hint}
                    {(editor === 'target' || terms) && <> · {editor === 'target' ? 'Исходное значение' : 'В расчёте'} {Number.isFinite(draftValues[i]) ? formatNumber(draftValues[i], 4) : '—'}</>}
                  </small>
                </div>
                {editor === 'target' ? (['min', 'max'] as const).map((bound) => {
                  const id = `target-${bound}-${i}`
                  const invalid = error?.field === id
                  const title = bound === 'min' ? 'От' : 'До'
                  return <label className="target-bound" key={bound}>
                    <span>{title}</span>
                    <input id={id} type="text" inputMode="decimal" aria-label={`${title} — ${name}`}
                      aria-invalid={invalid} aria-describedby={invalid ? `hint-${i} input-error` : `hint-${i}`}
                      value={targetDraft[i][bound]} onChange={(event) => updateTarget(i, bound, event.target.value)} />
                  </label>
                }) : choices
                  ? <select id={initialId} aria-invalid={invalid} aria-describedby={invalid ? `hint-${i} input-error` : `hint-${i}`}
                    title={terms?.[Number(draft[i]) - min]}
                    value={draft[i]} onChange={(event) => updateFactor(i, event.target.value)}>
                    {choices.map((choice, j) => <option key={choice} value={scores?.[j] ?? min + j}>
                      {unit === 'CMMI' ? `${min + j} · ${choice}` : choice}
                    </option>)}
                  </select>
                  : <input id={initialId} inputMode="decimal" type="text" aria-invalid={invalid}
                    aria-describedby={invalid ? `hint-${i} input-error` : `hint-${i}`}
                    value={draft[i]} onChange={(event) => updateFactor(i, event.target.value)} />}
              </div>
            })}
          </div>
          {error && <p id="input-error" className="input-error" role="alert">{error.message}</p>}
          <div className="model-rate">
            <label htmlFor="model-rate">Темп модели</label>
            <select id="model-rate" value={rate} onChange={(event) => setRate(Number(event.target.value))}>
              {modelRates.map((value) => <option value={value} key={value}>
                {formatNumber(value)}× · {value === 1 ? 'Базовый' : 'Замедленный'}
              </option>)}
            </select>
          </div>
          <div className="model-rate">
            <label htmlFor="disturbance-mode">Возмущения</label>
            <select id="disturbance-mode" value={run.disturbanceMode} onChange={(event) => {
              changeDisturbanceMode(event.target.value as DisturbanceMode)
            }}>
              {Object.entries(disturbanceModeLabels).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
            </select>
          </div>
          <div className="form-footer">
            <div className="field-caption">
              <label htmlFor="horizon">Горизонт расчёта</label>
              <small id="horizon-hint">{formatNumber(minHorizon)}–{formatNumber(maxHorizon)} ед. прогноза</small>
            </div>
            <input id="horizon" type="text" inputMode="decimal" value={horizon} aria-invalid={error?.field === 'horizon'}
              aria-describedby={error?.field === 'horizon' ? 'horizon-hint input-error' : 'horizon-hint'}
              onChange={(event) => {
                setHorizon(event.target.value)
                if (error?.field === 'horizon') setError(null)
              }} />
            <button className="button button-primary" type="submit">Рассчитать</button>
          </div>
        </form>
        <SummaryPanel run={run} pending={pending}
          onRegenerate={() => setRun(runModel(run.values, run.targets, run.horizon, createScenario(), run.rate, run.disturbanceMode))} />
        <ForecastResults forecasts={run.forecasts} />
        <DisturbancePanel run={run} />
      </div>
      <ModelFormulas />
    </main>
  )
}
