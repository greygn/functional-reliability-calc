import CanvasPlot from './CanvasPlot'
import { factorAspects, factors, factorUnit, normalizedValue, reliabilityAspects } from './factors'
import { formatNumber } from './format'
import { forecastIntervalCount, isOutside } from './forecast'
import type { FactorForecast, Range } from './forecast'

const rangeText = ({ min, max }: Range) => `${formatNumber(min)} – ${formatNumber(max)}`
const changeText = (change: number) => change === 0
  ? '0'
  : `${change > 0 ? '+' : '−'}${formatNumber(Math.abs(change))}`
const targetFill = 'rgba(86, 118, 157, 0.18)'
const targetBoundaryColor = '#b01532'
const breachColor = '#9a2222'
const measurementColor = '#000'
function Radar({ forecasts, index }: { forecasts: FactorForecast[]; index: number }) {
  const rows = forecasts.map(({ intervals, target }, i) => ({
    interval: intervals[index],
    target,
    measured: normalizedValue(intervals[index].end, i),
    low: normalizedValue(target.min, i),
    high: normalizedValue(target.max, i),
    outside: isOutside(intervals[index].end, target),
  }))
  const { from, to } = rows[0].interval
  const tauFrom = formatNumber(index / forecastIntervalCount)
  const tauTo = formatNumber((index + 1) / forecastIntervalCount)

  function draw(plot: CanvasRenderingContext2D, width: number, height: number) {
    const cx = width / 2
    const cy = height / 2
    const radius = Math.max(5, Math.min(cx - 29, cy - 25))
    const angleStep = Math.PI * 2 / rows.length
    const angles = rows.map((_, i) => -Math.PI / 2 + i * angleStep)
    const position = (angle: number, fraction: number) => ({
      x: cx + Math.cos(angle) * radius * fraction,
      y: cy + Math.sin(angle) * radius * fraction,
    })

    function polygon(ratios: number[]) {
      ratios.forEach((fraction, i) => {
        const { x, y } = position(angles[i], fraction)
        if (i === 0) plot.moveTo(x, y)
        else plot.lineTo(x, y)
      })
      plot.closePath()
    }

    const low = rows.map((row) => row.low)
    const high = rows.map((row) => row.high)
    plot.beginPath()
    polygon(high)
    polygon(low)
    plot.fillStyle = targetFill
    plot.fill('evenodd')

    plot.beginPath()
    for (const fraction of [0.25, 0.5, 0.75, 1]) {
      polygon(angles.map(() => fraction))
    }
    for (const angle of angles) {
      const outer = position(angle, 1)
      plot.moveTo(cx, cy)
      plot.lineTo(outer.x, outer.y)
    }
    plot.strokeStyle = '#c9c9c9'
    plot.lineWidth = 1
    plot.stroke()

    function drawBoundary(ratios: number[]) {
      plot.beginPath()
      polygon(ratios)
      plot.strokeStyle = targetBoundaryColor
      plot.lineWidth = 1.75
      plot.lineJoin = 'round'
      plot.stroke()
    }

    drawBoundary(high)
    plot.setLineDash([6, 4])
    drawBoundary(low)
    plot.setLineDash([])

    plot.beginPath()
    polygon(rows.map((row) => row.measured))
    plot.strokeStyle = measurementColor
    plot.lineWidth = 2.25
    plot.lineJoin = 'round'
    plot.stroke()

    plot.font = '11px system-ui, sans-serif'
    plot.textAlign = 'center'
    plot.textBaseline = 'middle'
    rows.forEach(({ measured, outside }, i) => {
      const point = position(angles[i], measured)
      const label = position(angles[i], 1 + 16 / radius)
      plot.beginPath()
      if (outside) {
        plot.rect(point.x - 4.5, point.y - 4.5, 9, 9)
        plot.fillStyle = breachColor
        plot.fill()
        plot.strokeStyle = '#fff'
        plot.lineWidth = 1.5
        plot.stroke()
      } else {
        plot.arc(point.x, point.y, 2.5, 0, Math.PI * 2)
        plot.fillStyle = measurementColor
        plot.fill()
      }
      const text = `m${i + 1}`
      const halfWidth = plot.measureText(text).width / 2
      plot.fillStyle = outside ? breachColor : '#424242'
      plot.fillText(text, Math.max(halfWidth, Math.min(width - halfWidth, label.x)), label.y)
    })
  }

  return <article className="radar-card">
    <h3><span className="math-index">t<sub>{index + 1}</sub></span> · τ {tauFrom}–{tauTo}</h3>
    <p className="radar-time">Время прогноза {formatNumber(from)}–{formatNumber(to)} ед.</p>
    <CanvasPlot className="radar-canvas" draw={draw} />
    <details className="radar-details">
      <summary>Значения факторов на участке</summary>
      <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">Фактор</th><th scope="col">В конце</th><th scope="col">Мин. – макс.</th><th scope="col">Цель</th></tr></thead>
          <tbody>{rows.map(({ interval, target, outside: endOutside }, i) => (
            <tr key={i} className={interval.outside ? 'breach-row' : undefined}>
              <th scope="row">m{i + 1} · {factors[i].name}{factorUnit(i) && `, ${factorUnit(i)}`}</th>
              <td>{formatNumber(interval.end)}{endOutside && <span className="interval-breach"> · за границей</span>}</td>
              <td>{rangeText(interval)}{interval.outside && !endOutside && <span className="interval-breach"> · выход на интервале</span>}</td>
              <td>{rangeText(target)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </details>
  </article>
}

export default function ForecastResults({ forecasts }: { forecasts: FactorForecast[] }) {
  const horizon = forecasts[0].intervals.at(-1)!.to

  return <>
    <section className="panel forecast-panel" id="forecast" aria-labelledby="forecast-heading">
      <div className="panel-header">
        <div>
          <h2 id="forecast-heading">Лепестковые диаграммы</h2>
          <p>На каждой диаграмме показаны все {factors.length} факторов в конце одного из {forecastIntervalCount} равных участков. Время τ = t/T, радиальная шкала от 0 до 1.</p>
        </div>
      </div>
      <ul className="radar-legend">
        <li><i className="trend-swatch" style={{ backgroundColor: measurementColor }} aria-hidden="true" />Значения факторов</li>
        <li><i className="range-swatch" style={{ backgroundColor: targetFill }} aria-hidden="true" />Желаемый диапазон</li>
        <li><i className="radar-boundary-swatch radar-boundary-lower" style={{ borderColor: targetBoundaryColor }} aria-hidden="true" />Нижняя граница</li>
        <li><i className="radar-boundary-swatch" style={{ borderColor: targetBoundaryColor }} aria-hidden="true" />Верхняя граница</li>
        <li><i className="radar-breach-point-swatch" style={{ backgroundColor: breachColor }} aria-hidden="true" />Точка за границей</li>
      </ul>
      <div className="radar-grid">
        {forecasts[0].intervals.map((_, index) => <Radar key={index} index={index} forecasts={forecasts} />)}
      </div>
    </section>
    <section className="panel factor-results" id="factor-values" aria-labelledby="factor-results-heading">
      <div className="panel-header">
        <div>
          <h2 id="factor-results-heading">Значения всех факторов</h2>
          <p>Исходные, итоговые и крайние значения за весь прогноз.</p>
        </div>
      </div>
      <div className="table-scroll" tabIndex={0} aria-label="Результаты по факторам">
        <table>
          <thead><tr>
            <th scope="col">Фактор</th><th scope="col">Начало</th><th scope="col">Итог</th><th scope="col">Изменение</th>
            <th scope="col">Мин. – макс.</th><th scope="col">Цель</th><th scope="col">Статус</th>
          </tr></thead>
          <tbody>{forecasts.map(({ start, end, min, max, target, firstBreach }, index) => (
            <tr key={index} className={firstBreach !== null ? 'breach-row' : undefined}>
              <th scope="row">
                <span className="math-index">m<sub>{index + 1}</sub></span> {factors[index].name}
                <small className="result-factor-meta">
                  {[factorUnit(index), reliabilityAspects[factorAspects[index]]].filter(Boolean).join(' · ')}
                </small>
              </th>
              <td>{formatNumber(start)}</td>
              <td className="result-end">{formatNumber(end)}</td>
              <td>{changeText(end - start)}</td>
              <td>{rangeText({ min, max })}</td>
              <td>{rangeText(target)}</td>
              <td className={firstBreach !== null ? 'breach-text' : undefined}>
                {firstBreach !== null ? `Выход при τ ≈ ${formatNumber(firstBreach / horizon)}` : 'В диапазоне'}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  </>
}
