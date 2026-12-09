import { useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import CanvasPlot from './CanvasPlot'
import { factorColor } from './chartColors'
import { factorGroups, factors, factorsPerGroup, factorSpan, factorUnit, groupIndices, normalizedValue } from './factors'
import { formatNumber, formatTimeTicks } from './format'
import type { Point } from './model'
import { monotoneTangents } from './monotoneCurve'

const plotInsetX = 4
const plotInsetY = 6
const tickFractions = [0, 0.25, 0.5, 0.75, 1]
const allIndices = factors.map((_, index) => index)
const groupDashes = [[], [6, 4], [2, 4], [6, 4, 2, 4]]
const groupSwatches = [
  undefined,
  'repeating-linear-gradient(90deg, currentColor 0 6px, transparent 6px 10px)',
  'repeating-linear-gradient(90deg, currentColor 0 2px, transparent 2px 6px)',
  'repeating-linear-gradient(90deg, currentColor 0 6px, transparent 6px 10px, currentColor 10px 12px, transparent 12px 16px)',
]
const dashFor = (index: number) => groupDashes[Math.floor(index / factorsPerGroup)]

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
  const digits = Math.min(8, Math.max(0, 2 - Math.floor(Math.log10((top - bottom) / 4))))
  return { bottom, top, digits }
}

type PlotProps = {
  points: Point[]
  indices: number[]
  normalized: boolean
  distinguishGroups?: boolean
  mark: number
  showCursor: boolean
  onPointChange: (point: number | null) => void
}

function plotValue(point: Point, index: number, normalized: boolean) {
  const value = point.values[index]
  return normalized ? normalizedValue(value, index) : value
}

function TrendPlot({ points, indices, normalized, distinguishGroups, mark, showCursor, onPointChange }: PlotProps) {
  const { bottom, top, digits } = normalized
    ? { bottom: 0, top: 1, digits: 2 }
    : axis(points.map((point) => point.values[indices[0]]), indices[0])
  const last = points.length - 1
  const horizon = points[last].time
  const timeTicks = tickFractions.map((fraction) => formatNumber(horizon * fraction, 5))
  const label = indices.length === 1 ? `График «${factors[indices[0]].name}»` : 'Общий график нормированных факторов'

  function draw(plot: CanvasRenderingContext2D, width: number, height: number) {
    const plotWidth = width - 2 * plotInsetX
    const plotHeight = height - 2 * plotInsetY
    // Keep dense forecasts bounded by the plot width when drawing many series.
    const stride = Math.max(1, Math.floor(last / Math.max(1, plotWidth * 2)))
    const samples = Array.from({ length: Math.ceil(last / stride) + 1 }, (_, i) => points[Math.min(i * stride, last)])
    const times = samples.map(({ time }) => time)
    const xAt = (time: number) => plotInsetX + time / horizon * plotWidth
    const x = times.map(xAt)
    const markerX = xAt(points[mark].time)
    const y = (value: number) => plotInsetY + (top - value) / (top - bottom) * plotHeight

    plot.beginPath()
    for (const fraction of tickFractions) {
      const gridY = plotInsetY + fraction * plotHeight
      const gridX = plotInsetX + fraction * plotWidth
      plot.moveTo(plotInsetX, gridY)
      plot.lineTo(width - plotInsetX, gridY)
      plot.moveTo(gridX, plotInsetY)
      plot.lineTo(gridX, height - plotInsetY)
    }
    plot.strokeStyle = '#dedede'
    plot.lineWidth = 1
    plot.stroke()
    plot.beginPath()
    plot.moveTo(plotInsetX, plotInsetY)
    plot.lineTo(plotInsetX, height - plotInsetY)
    plot.lineTo(width - plotInsetX, height - plotInsetY)
    plot.strokeStyle = '#979797'
    plot.stroke()

    for (const index of indices) {
      const values = samples.map((point) => plotValue(point, index, normalized))
      const tangents = monotoneTangents(times, values)
      plot.beginPath()
      plot.moveTo(x[0], y(values[0]))
      for (let i = 1; i < samples.length; i++) {
        const timeOffset = (times[i] - times[i - 1]) / 3
        const xOffset = (x[i] - x[i - 1]) / 3
        plot.bezierCurveTo(
          x[i - 1] + xOffset, y(values[i - 1] + tangents[i - 1] * timeOffset),
          x[i] - xOffset, y(values[i] - tangents[i] * timeOffset),
          x[i], y(values[i]),
        )
      }
      plot.strokeStyle = factorColor(index)
      plot.lineWidth = 2.25
      plot.lineJoin = 'round'
      plot.lineCap = 'round'
      plot.setLineDash(distinguishGroups ? dashFor(index) : [])
      plot.stroke()
    }

    if (showCursor) {
      plot.beginPath()
      plot.moveTo(markerX, plotInsetY)
      plot.lineTo(markerX, height - plotInsetY)
      plot.strokeStyle = '#979797'
      plot.lineWidth = 1
      plot.setLineDash([3, 3])
      plot.stroke()
    }
    for (const index of indices) {
      plot.beginPath()
      plot.arc(markerX, y(plotValue(points[mark], index, normalized)), 3, 0, Math.PI * 2)
      plot.fillStyle = factorColor(index)
      plot.fill()
    }
  }

  function pointAtPointer(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const plotWidth = width - 2 * plotInsetX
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

  return <div className="chart">
    <div className="chart-y" style={{ marginBlock: plotInsetY }} aria-hidden="true">
      {tickFractions.map((fraction) => (
        <span key={fraction} style={{ top: `${100 * fraction}%` }}>
          {formatNumber(bottom + (top - bottom) * (1 - fraction), digits)}
        </span>
      ))}
    </div>
    <div className="chart-plot" tabIndex={0} onPointerMove={pointAtPointer} onPointerLeave={() => onPointChange(null)}
      onKeyDown={moveMarker} onBlur={() => onPointChange(null)}
      aria-label={`${label}. Для просмотра точек используйте клавиши со стрелками.`}>
      <CanvasPlot className="trend-canvas" draw={draw} />
    </div>
    <div className="chart-x" style={{ marginInline: plotInsetX }} aria-hidden="true">
      {tickFractions.map((fraction, i) => (
        <span key={fraction} style={{ left: `${100 * fraction}%` }}>{timeTicks[i]}</span>
      ))}
    </div>
  </div>
}

export default function TrendChart({ points }: { points: Point[] }) {
  const [selected, setSelected] = useState('group-0')
  const [normalized, setNormalized] = useState(false)
  const [hidden, setHidden] = useState<number[]>([])
  const [active, setActive] = useState<number | null>(null)
  const all = selected === 'all'
  const isGroup = selected.startsWith('group-')
  const indices = all ? allIndices : isGroup ? groupIndices(Number(selected.slice(6))) : [Number(selected)]
  const visible = indices.filter((index) => !hidden.includes(index))
  const last = points.length - 1
  const mark = active === null ? last : Math.min(active, last)
  const selectedPoint = points[mark]
  const timeLabel = formatTimeTicks(points.slice(Math.max(0, mark - 1), mark + 1).map(({ time }) => time), 6).at(-1)
  const plotProps = { points, mark, showCursor: active !== null, onPointChange: setActive }

  return <div className={indices.length > 1 && !normalized ? 'trend trend-group' : 'trend'}>
    <div className="trend-controls">
      <select aria-label="Группа или фактор на графике" value={selected} onChange={(event) => {
        setSelected(event.target.value)
        setActive(null)
      }}>
        <option value="all">Все факторы</option>
        <optgroup label="Группы факторов">{factorGroups.map((name, i) => (
          <option key={name} value={`group-${i}`}>Группа «{name}»</option>
        ))}</optgroup>
        <optgroup label="Отдельные факторы">{factors.map(({ name }, i) => (
          <option key={name} value={i}>m{i + 1} · {name}</option>
        ))}</optgroup>
      </select>
      <label className="trend-scale">
        <span>Шкала Y</span>
        <select value={normalized ? 'normalized' : 'physical'} onChange={(event) => setNormalized(event.target.value === 'normalized')}>
          <option value="physical">Исходные единицы</option>
          <option value="normalized">Нормированная (0–1)</option>
        </select>
      </label>
    </div>
    <div className="chart-caption">
      <span className="axis-title">X · Время прогноза, ед.</span>
      <span className="result-time">t = {timeLabel}</span>
    </div>
    {normalized && visible.length > 0 && <TrendPlot {...plotProps} indices={visible} normalized distinguishGroups={all} />}
    <ul className="trend-series" aria-label="Графики факторов и значения в выбранный момент">
      {indices.map((factorIndex) => {
        const checked = !hidden.includes(factorIndex)
        const color = factorColor(factorIndex)
        const pattern = all && normalized ? groupSwatches[Math.floor(factorIndex / factorsPerGroup)] : undefined
        const unit = normalized ? '' : factorUnit(factorIndex)
        const value = plotValue(selectedPoint, factorIndex, normalized)
        return <li key={factorIndex}>
          <div className="trend-series-heading">
            <label>
              <input type="checkbox" checked={checked} style={{ accentColor: color }} onChange={() => {
                setHidden((previous) => checked ? [...previous, factorIndex] : previous.filter((index) => index !== factorIndex))
              }} />
              <span className="trend-swatch" aria-hidden="true" style={{
                color, backgroundImage: pattern, backgroundColor: pattern ? undefined : color,
              }} />
              <span>m{factorIndex + 1} · {factors[factorIndex].name}{unit && `, ${unit}`}</span>
            </label>
            {checked && <strong>{formatNumber(value, 8)}{unit && ` ${unit}`}</strong>}
          </div>
          {checked && !normalized && <TrendPlot {...plotProps} indices={[factorIndex]} normalized={false} />}
        </li>
      })}
    </ul>
  </div>
}
