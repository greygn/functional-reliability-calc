import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { factors } from './factors'
import { formatFixed, formatNumber } from './format'
import type { Point } from './model'

function axis(values: number[], percentage: boolean) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const spread = Math.max(max - min, max * 0.012, 0.00001)
  const rough = spread / 3
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 2.5, 5, 10].find((value) => value * magnitude >= rough) ?? 10) * magnitude
  const bottom = Math.max(0, Math.floor((min - 0.08 * spread) / step) * step)
  const top = Math.min(percentage ? 100 : Infinity, Math.ceil((max + 0.08 * spread) / step) * step)
  return { bottom, top, digits: Math.min(8, Math.max(0, 1 - Math.floor(Math.log10(step)))) }
}

export default function TrendChart({ points }: { points: Point[] }) {
  const [series, setSeries] = useState('availability')
  const [active, setActive] = useState<number | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const isAvailability = series === 'availability'
  const factor = factors[Number(series)]
  const unit = isAvailability ? '%' : factor.unit ?? (factor.levels ? 'балл' : '')
  const values = useMemo(() => points.map((point) => (
    isAvailability ? point.availability * 100 : point.values[Number(series)]
  )), [isAvailability, points, series])
  const { bottom, top, digits } = axis(values, isAvailability)
  const horizon = points.at(-1)!.time
  const mark = active === null ? null : Math.min(active, points.length - 1)
  const yScale = (value: number) => (top - value) / (top - bottom)

  useEffect(() => {
    const element = canvas.current!
    const context = element.getContext('2d')
    if (!context) return
    const plot = context

    function draw() {
      const { width, height } = element.getBoundingClientRect()
      if (!width || !height) return
      const density = window.devicePixelRatio || 1
      element.width = Math.round(width * density)
      element.height = Math.round(height * density)
      plot.setTransform(density, 0, 0, density, 0, 0)
      const x = (index: number) => 2 + points[index].time / horizon * (width - 4)
      const y = (index: number) => 4 + (top - values[index]) / (top - bottom) * (height - 8)

      plot.beginPath()
      for (let i = 0; i <= 4; i++) {
        const gridY = 4 + (height - 8) * i / 4
        plot.moveTo(0, gridY)
        plot.lineTo(width, gridY)
        if (i < 1) continue
        const gridX = 2 + (width - 4) * i / 4
        plot.moveTo(gridX, 4)
        plot.lineTo(gridX, height - 4)
      }
      plot.strokeStyle = '#dedede'
      plot.lineWidth = 1
      plot.stroke()

      plot.beginPath()
      points.forEach((_, i) => i === 0 ? plot.moveTo(x(i), y(i)) : plot.lineTo(x(i), y(i)))
      plot.lineJoin = 'round'
      plot.lineCap = 'round'
      plot.strokeStyle = '#151515'
      plot.lineWidth = 2
      plot.stroke()

      const selected = mark ?? points.length - 1
      if (mark !== null) {
        plot.beginPath()
        plot.setLineDash([4, 3])
        plot.moveTo(x(mark), 4)
        plot.lineTo(x(mark), height - 4)
        plot.strokeStyle = '#7a7a7a'
        plot.lineWidth = 1
        plot.stroke()
        plot.setLineDash([])
      }
      plot.beginPath()
      plot.arc(x(selected), y(selected), 3.2, 0, Math.PI * 2)
      plot.fillStyle = '#151515'
      plot.fill()
    }

    const observer = new ResizeObserver(draw)
    observer.observe(element)
    draw()
    return () => observer.disconnect()
  }, [bottom, horizon, mark, points, top, values])

  function pointAtPointer(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const time = (event.clientX - left) / width * horizon
    const nearest = points.reduce((best, point, index) => (
      Math.abs(point.time - time) < Math.abs(points[best].time - time) ? index : best
    ), 0)
    setActive(nearest)
  }

  function moveMarker(event: KeyboardEvent<HTMLDivElement>) {
    const last = points.length - 1
    switch (event.key) {
      case 'ArrowLeft':
        setActive(Math.max(0, (mark ?? last) - 1))
        break
      case 'ArrowRight':
        setActive(Math.min(last, (mark ?? 0) + 1))
        break
      case 'Home':
        setActive(0)
        break
      case 'End':
        setActive(last)
        break
      default:
        return
    }
    event.preventDefault()
  }

  const index = mark ?? points.length - 1
  const current = values[index]

  return <section className="trend" aria-labelledby="trend-heading">
    <div className="trend-header">
      <h3 id="trend-heading">Динамика</h3>
      <select aria-label="Показатель на графике" value={series} onChange={(event) => {
        setSeries(event.target.value)
        setActive(null)
      }}>
        <option value="availability">Оценка готовности</option>
        {factors.map(({ name }, i) => <option key={name} value={i}>m{i + 1} · {name}</option>)}
      </select>
    </div>
    <div className="chart">
      <div className="chart-y" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i}>{formatNumber(top - (top - bottom) * i / 4, digits)}</span>
        ))}
      </div>
      <div className="chart-plot" tabIndex={0} onPointerMove={pointAtPointer} onPointerLeave={() => setActive(null)}
        onKeyDown={moveMarker} onBlur={() => setActive(null)} aria-label="График. Для просмотра точек используйте клавиши со стрелками.">
        <canvas ref={canvas} aria-hidden="true" />
        {mark !== null && <span className="chart-tooltip" aria-hidden="true" style={{
          left: `${Math.min(80, Math.max(20, points[mark].time / horizon * 100))}%`,
          top: `${Math.min(73, Math.max(4, yScale(current) * 100 - 18))}%`,
        }}>{formatNumber(current, isAvailability ? 4 : 6)} {unit}</span>}
      </div>
      <div className="chart-x" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => <span key={i}>{formatNumber(horizon * i / 4)}</span>)}
      </div>
    </div>
    <div className="chart-caption">
      <span>Модельное время</span>
      <output aria-live="polite">t = {formatNumber(points[index].time)} · {isAvailability ? formatFixed(current, 3) : formatNumber(current, 6)} {unit}</output>
    </div>
  </section>
}
