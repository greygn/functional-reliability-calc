import { useMemo, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import CanvasPlot from './CanvasPlot'
import ReliabilityFormula from './ReliabilityFormula'
import { factorColor } from './chartColors'
import { factors, factorSpan, factorUnit, normalizedValue } from './factors'
import { formatNumber } from './format'
import { periodicFactorIndex, periodicFactorPeriod } from './model'
import type { Point } from './model'
import { overallReliability } from './reliability'
import type { ReliabilityMethod } from './reliability'
import { groupTrends, trendCurve } from './trendGroups'

const plotInsetX = 4
const plotInsetY = 6
const connectorWidth = 14
const labelGap = 0.044
const tickFractions = [0, 0.25, 0.5, 0.75, 1]
const reliabilityIndex = factors.length
const reliabilityColor = '#171717'
type TrendPoint = Point & { reliability: number }

function axis(values: number[], factorIndex: number) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const factor = factors[factorIndex]
  const spread = Math.max(max - min, max * 0.02, min === max ? factorSpan(factorIndex) * 0.0001 : 0, Number.MIN_VALUE * 16)
  const rough = spread / 4
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 2.5, 5, 10].find((value) => value * magnitude >= rough) ?? 10) * magnitude
  const bottom = Math.max(factor.min, Math.floor((min - 0.08 * spread) / step) * step)
  const top = Math.min(factor.max ?? Number.MAX_VALUE, Math.ceil((max + 0.08 * spread) / step) * step)
  return { bottom, top }
}

type PlotProps = {
  points: TrendPoint[]
  indices: number[]
  normalized: boolean
  colors: string[]
  curves?: ReturnType<typeof groupTrends>['curves']
  mark: number
  showCursor: boolean
  onPointChange: (point: number | null) => void
}

function plotValue(point: TrendPoint, index: number, normalized: boolean) {
  if (index === reliabilityIndex) return point.reliability
  const value = point.values[index]
  return normalized ? normalizedValue(value, index) : value
}

function TrendPlot({ points, indices, normalized, colors, curves, mark, showCursor, onPointChange }: PlotProps) {
  const { bottom, top } = normalized
    ? { bottom: 0, top: 1 }
    : axis(points.map((point) => point.values[indices[0]]), indices[0])
  const last = points.length - 1
  const horizon = points[last].time
  const reliabilityOnly = indices.length === 1 && indices[0] === reliabilityIndex
  const label = reliabilityOnly ? 'График общей надёжности R(t)' : indices.length === 1
    ? `График «${factors[indices[0]].name}»` : 'График факторов и общей надёжности R(t)'
  const unit = normalized ? '' : factorUnit(indices[0])
  const axisTitle = reliabilityOnly ? 'Y · Общая надёжность R(t)' : normalized
    ? 'Y · Нормированные значения факторов и R(t)'
    : `Y · Значение фактора${unit ? `, ${unit}` : ''}`
  const yFraction = (value: number) => (top - value) / (top - bottom)
  const endpoints = indices.map((index) => ({
    index, end: yFraction(plotValue(points[last], index, normalized)),
  })).sort((a, b) => a.end - b.end)
  const labels: { index: number; end: number; position: number }[] = []
  let nextLabel = 0
  for (const [i, { index, end }] of endpoints.entries()) {
    const position = Math.max(nextLabel, Math.min(end, 1 - (endpoints.length - 1 - i) * labelGap))
    nextLabel = position + labelGap
    labels.push({ index, end, position })
  }

  function draw(plot: CanvasRenderingContext2D, width: number, height: number) {
    const plotWidth = width - 2 * plotInsetX - connectorWidth
    const rightEdge = plotInsetX + plotWidth
    const plotHeight = height - 2 * plotInsetY
    // Keep dense forecasts bounded by the plot width when drawing many series.
    const stride = curves ? 1 : Math.max(1, Math.floor(last / Math.max(1, plotWidth * 2)))
    const samples = Array.from({ length: Math.ceil(last / stride) + 1 }, (_, i) => points[Math.min(i * stride, last)])
    const times = samples.map(({ time }) => time)
    const xAt = (time: number) => plotInsetX + time / horizon * plotWidth
    const x = times.map(xAt)
    const markerX = xAt(points[mark].time)
    const y = (value: number) => plotInsetY + yFraction(value) * plotHeight

    plot.beginPath()
    for (const fraction of tickFractions) {
      const gridY = plotInsetY + fraction * plotHeight
      const gridX = plotInsetX + fraction * plotWidth
      plot.moveTo(plotInsetX, gridY)
      plot.lineTo(rightEdge, gridY)
      plot.moveTo(gridX, plotInsetY)
      plot.lineTo(gridX, height - plotInsetY)
    }
    plot.strokeStyle = '#dedede'
    plot.lineWidth = 1
    plot.stroke()
    plot.beginPath()
    plot.moveTo(plotInsetX, plotInsetY)
    plot.lineTo(plotInsetX, height - plotInsetY)
    plot.lineTo(rightEdge, height - plotInsetY)
    plot.strokeStyle = '#979797'
    plot.stroke()

    for (const index of indices) {
      let curve = curves?.[index]
      if (!curve) {
        const values = samples.map((point) => plotValue(point, index, normalized))
        curve = { start: values[0], segments: trendCurve(times, values) }
      }
      plot.beginPath()
      plot.moveTo(x[0], y(curve.start))
      curve.segments.forEach(([leftControl, rightControl, end], i) => {
        const xOffset = (x[i + 1] - x[i]) / 3
        plot.bezierCurveTo(
          x[i] + xOffset, y(leftControl),
          x[i + 1] - xOffset, y(rightControl),
          x[i + 1], y(end),
        )
      })
      plot.lineJoin = 'round'
      plot.lineCap = 'round'
      const reliability = index === reliabilityIndex
      if (reliability && !reliabilityOnly) {
        plot.strokeStyle = '#fff'
        plot.lineWidth = 5.5
        plot.stroke()
      }
      plot.strokeStyle = colors[index]
      plot.lineWidth = reliability ? 3 : 2.5
      plot.stroke()
    }

    for (const { index, end, position } of labels) {
      plot.beginPath()
      plot.moveTo(rightEdge, plotInsetY + end * plotHeight)
      plot.lineTo(rightEdge + connectorWidth, plotInsetY + position * plotHeight)
      plot.strokeStyle = colors[index]
      plot.lineWidth = 1.5
      plot.stroke()
    }

    if (showCursor) {
      plot.beginPath()
      plot.moveTo(markerX, plotInsetY)
      plot.lineTo(markerX, height - plotInsetY)
      plot.strokeStyle = '#979797'
      plot.lineWidth = 1
      plot.stroke()
    }
    for (const index of indices) {
      plot.beginPath()
      plot.arc(markerX, y(plotValue(points[mark], index, normalized)), 3, 0, Math.PI * 2)
      plot.fillStyle = colors[index]
      plot.fill()
    }
  }

  function pointAtPointer(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const plotWidth = width - 2 * plotInsetX - connectorWidth
    if (plotWidth <= 0) return
    const time = (event.clientX - left - plotInsetX) / plotWidth * horizon
    const nearest = points.reduce((best, point, index) => (
      Math.abs(point.time - time) < Math.abs(points[best].time - time) ? index : best
    ), 0)
    onPointChange(nearest)
  }

  function moveMarker(event: KeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case 'ArrowLeft': onPointChange(Math.max(0, mark - 1)); break
      case 'ArrowRight': onPointChange(Math.min(last, (showCursor ? mark : 0) + 1)); break
      case 'Home': onPointChange(0); break
      case 'End': onPointChange(last); break
      default: return
    }
    event.preventDefault()
  }

  return <figure className="trend-figure">
    <figcaption className="axis-title">{axisTitle}</figcaption>
    <div className="chart">
      <div className="chart-y" style={{ marginBlock: plotInsetY }} aria-hidden="true">
        {tickFractions.map((fraction) => (
          <span key={fraction} style={{ top: `${100 * fraction}%` }}>
            {formatNumber(bottom + (top - bottom) * (1 - fraction), top - bottom < 0.04)}
          </span>
        ))}
      </div>
      <div className="chart-plot" tabIndex={0} onPointerMove={pointAtPointer} onPointerLeave={() => onPointChange(null)}
        onKeyDown={moveMarker} onBlur={() => onPointChange(null)}
        aria-label={`${label}. ${axisTitle}. X · Нормированное время. Для просмотра точек используйте клавиши со стрелками.`}>
        <CanvasPlot className="trend-canvas" draw={draw} />
      </div>
      <div className="chart-line-labels" style={{ marginBlock: plotInsetY }}>
        {labels.map(({ index, position }) => (
          <span key={index} style={{
            top: `${100 * position}%`,
            color: colors[index],
          }}>{index === reliabilityIndex ? 'R(t)' : `m${index + 1}`}</span>
        ))}
      </div>
      <div className="chart-x" style={{ marginInlineStart: plotInsetX, marginInlineEnd: plotInsetX + connectorWidth }} aria-hidden="true">
        {tickFractions.map((fraction) => (
          <span key={fraction} style={{ left: `${100 * fraction}%` }}>{formatNumber(fraction)}</span>
        ))}
      </div>
      <div className="axis-title chart-x-title">X · Нормированное время t/T</div>
    </div>
  </figure>
}

export default function TrendChart({ points: forecastPoints, scenario }: { points: Point[]; scenario: number[] }) {
  const [selection, setSelected] = useState<string | null>(null)
  const [normalized, setNormalized] = useState(true)
  const [reliabilityMethod, setReliabilityMethod] = useState<ReliabilityMethod>('weighted')
  const [hidden, setHidden] = useState<number[]>([])
  const [active, setActive] = useState<number | null>(null)
  const { groups, samples, curves, fullPoints } = useMemo(() => {
    const fullPoints = forecastPoints.map((point) => ({
      ...point, reliability: overallReliability(point.values, reliabilityMethod, scenario, forecastPoints[0].values),
    }))
    const grouped = groupTrends(fullPoints)
    const values = grouped.samples.map((point) => point.reliability)
    const reliabilityCurve = { start: values[0], segments: trendCurve(grouped.samples.map(({ time }) => time), values) }
    return { ...grouped, curves: [...grouped.curves, reliabilityCurve], fullPoints }
  }, [forecastPoints, reliabilityMethod, scenario])
  const selected = selection ?? `group-${groups.findIndex((members) => members.includes(periodicFactorIndex))}`
  const colors: string[] = []
  for (const members of groups) members.forEach((index, slot) => { colors[index] = factorColor(slot) })
  colors[reliabilityIndex] = reliabilityColor
  const points = normalized ? samples : fullPoints
  const all = selected === 'all'
  const group = selected.startsWith('group-') ? Number(selected.slice(6)) : -1
  const selectedGroup = group >= 0 ? Math.min(group, groups.length - 1) : group
  const plots = all ? groups : [selectedGroup >= 0 ? groups[selectedGroup] : [Number(selected)]]
  const last = points.length - 1
  const mark = active === null ? last : Math.min(active, last)
  const selectedPoint = points[mark]
  const horizonFraction = selectedPoint.time / points[last].time
  const plotProps = { points, colors, mark, showCursor: active !== null, onPointChange: setActive }

  const multiplePlots = all || (!normalized && plots[0].length > 1)

  return <div className={multiplePlots ? 'trend trend-group' : 'trend'}>
    <div className="trend-controls">
      <select aria-label="Группа или фактор на графике" value={selectedGroup >= 0 ? `group-${selectedGroup}` : selected} onChange={(event) => {
        setSelected(event.target.value)
        setActive(null)
      }}>
        <option value="all">Все факторы</option>
        <optgroup label="Расчётные группы">{groups.map((members, i) => (
          <option key={i} value={`group-${i}`}>Группа {i + 1} · {members.map((index) => `m${index + 1}`).join(', ')}</option>
        ))}</optgroup>
        <optgroup label="Отдельные факторы">{factors.map(({ name }, i) => (
          <option key={name} value={i}>m{i + 1} · {name}</option>
        ))}</optgroup>
      </select>
      <label className="trend-scale">
        <span>Шкала Y</span>
        <select value={normalized ? 'normalized' : 'physical'} onChange={(event) => {
          setNormalized(event.target.value === 'normalized')
          setActive(null)
        }}>
          <option value="physical">Исходные единицы</option>
          <option value="normalized">Нормированная (0–1)</option>
        </select>
      </label>
      <label className="trend-method">
        <span>Метод расчёта R(t)</span>
        <select value={reliabilityMethod} onChange={(event) => {
          setReliabilityMethod(event.target.value === 'matrix' ? 'matrix' : 'weighted')
        }}>
          <option value="weighted">Средневзвешенное всех факторов</option>
          <option value="matrix">По матрице причинно-следственных связей</option>
        </select>
      </label>
    </div>
    <div className="chart-caption">
      <span className="reliability-readout">
        <i className="trend-swatch" style={{ backgroundColor: reliabilityColor }} aria-hidden="true" />
        <span>R(t) · Общая надёжность</span>
        <strong>{formatNumber(selectedPoint.reliability)}</strong>
      </span>
      <span className="result-time">t/T = {formatNumber(horizonFraction)} · t = {formatNumber(selectedPoint.time)} ед.</span>
    </div>
    <ReliabilityFormula method={reliabilityMethod} />
    {!normalized && <TrendPlot {...plotProps} indices={[reliabilityIndex]} normalized />}
    {plots.map((members, i) => {
      const visible = members.filter((index) => !hidden.includes(index))
      return <div key={i} className="trend-plot-group">
        {all && <h3>Группа {i + 1}</h3>}
        {normalized && <TrendPlot {...plotProps} indices={[...visible, reliabilityIndex]} normalized curves={curves} />}
        <ul className="trend-series" aria-label="Графики факторов и значения в выбранный момент">
          {members.map((factorIndex) => {
            const checked = !hidden.includes(factorIndex)
            const color = colors[factorIndex]
            const unit = normalized ? '' : factorUnit(factorIndex)
            const value = plotValue(selectedPoint, factorIndex, normalized)
            return <li key={factorIndex}>
              <div className="trend-series-heading">
                <label>
                  <input type="checkbox" checked={checked} style={{ accentColor: color }} onChange={() => {
                    setHidden((previous) => checked ? [...previous, factorIndex] : previous.filter((index) => index !== factorIndex))
                  }} />
                  <span className="trend-swatch" aria-hidden="true" style={{ backgroundColor: color }} />
                  <span>m{factorIndex + 1} · {factors[factorIndex].name}{unit && `, ${unit}`}
                    {factorIndex === periodicFactorIndex && ` · период ${formatNumber(periodicFactorPeriod)} ед. времени`}
                  </span>
                </label>
                {checked && <strong>{formatNumber(value)}{unit && ` ${unit}`}</strong>}
              </div>
              {checked && !normalized && <TrendPlot {...plotProps} indices={[factorIndex]} normalized={false} />}
            </li>
          })}
        </ul>
      </div>
    })}
  </div>
}
