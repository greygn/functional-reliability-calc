import { useState } from 'react'
import CanvasPlot from './CanvasPlot'
import { factorAspects, factorGroups, factors, factorUnit, groupIndices, reliabilityAspects } from './factors'
import { formatNumber, formatTimeTicks } from './format'
import { isOutside, radarVertexCount } from './forecast'
import type { FactorForecast, Range } from './forecast'

const valueText = (value: number) => formatNumber(value, 8)
const rangeText = ({ min, max }: Range) => `${valueText(min)} – ${valueText(max)}`
const changeText = (change: number) => Math.abs(change) < 0.000000005
  ? '0'
  : `${change > 0 ? '+' : '−'}${valueText(Math.abs(change))}`
const targetFill = 'rgba(86, 118, 157, 0.18)'
const targetBoundary = '#e00020'
const breachColor = '#9a2222'
const measurementColor = '#000'
const innerRadius = 0.16

function Radar({ forecast, index }: { forecast: FactorForecast; index: number }) {
  const { intervals, target, firstBreach, start, end } = forecast
  const factor = factors[index]
  const unit = factorUnit(index)
  const alert = firstBreach !== null
  const timeLabels = formatTimeTicks([intervals[0].from, ...intervals.map(({ to }) => to)])
  const measurements = [start, ...intervals.map(({ end }) => end)]
  const scale = {
    min: Math.min(target.min, forecast.min),
    max: Math.max(target.max, forecast.max),
  }
  const span = scale.max - scale.min
  const ratio = (value: number) => innerRadius + (1 - innerRadius) * ((value - scale.min) / span)

  function draw(plot: CanvasRenderingContext2D, width: number, height: number) {
    const cx = width / 2
    const cy = height / 2
    const radius = Math.max(5, Math.min(cx - 29, cy - 25))
    const angleStep = Math.PI * 2 / measurements.length
    const angles = measurements.map((_, i) => -Math.PI / 2 + i * angleStep)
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

    const low = ratio(target.min)
    const high = ratio(target.max)
    plot.beginPath()
    polygon(angles.map(() => high))
    polygon(angles.map(() => low))
    plot.fillStyle = targetFill
    plot.fill('evenodd')

    plot.beginPath()
    for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
      polygon(angles.map(() => innerRadius + (1 - innerRadius) * fraction))
    }
    for (const angle of angles) {
      const inner = position(angle, innerRadius)
      const outer = position(angle, 1)
      plot.moveTo(inner.x, inner.y)
      plot.lineTo(outer.x, outer.y)
    }
    plot.strokeStyle = '#c9c9c9'
    plot.lineWidth = 1
    plot.stroke()

    function drawBoundary(fraction: number, dash: number[]) {
      plot.beginPath()
      polygon(angles.map(() => fraction))
      plot.strokeStyle = targetBoundary
      plot.lineWidth = 2.6
      plot.lineJoin = 'round'
      plot.setLineDash(dash)
      plot.stroke()
    }

    drawBoundary(high, [])
    drawBoundary(low, [5, 4])
    plot.setLineDash([])

    plot.beginPath()
    polygon(measurements.map(ratio))
    plot.strokeStyle = measurementColor
    plot.lineWidth = 2.25
    plot.lineJoin = 'round'
    plot.stroke()

    plot.font = '13px system-ui, sans-serif'
    plot.textAlign = 'center'
    plot.textBaseline = 'middle'
    measurements.forEach((value, i) => {
      const outside = isOutside(value, target)
      const point = position(angles[i], ratio(value))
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
        plot.arc(point.x, point.y, 3.5, 0, Math.PI * 2)
        plot.fillStyle = measurementColor
        plot.fill()
      }
      const text = timeLabels[i]
      const halfWidth = plot.measureText(text).width / 2
      plot.fillStyle = outside ? breachColor : '#424242'
      plot.fillText(text, Math.max(halfWidth, Math.min(width - halfWidth, label.x)), label.y)
    })
  }

  return <article className="radar-card">
    <h3><span className="math-index">m<sub>{index + 1}</sub></span> {factor.name}</h3>
    <CanvasPlot className="radar-canvas" draw={draw} />
    <dl className="radar-values">
      <div>
        <dt><i className="radar-boundary-swatch radar-boundary-lower" style={{ borderColor: targetBoundary }} aria-hidden="true" />Нижняя граница</dt>
        <dd>{valueText(target.min)} {unit}</dd>
      </div>
      <div>
        <dt><i className="radar-boundary-swatch" style={{ borderColor: targetBoundary }} aria-hidden="true" />Верхняя граница</dt>
        <dd>{valueText(target.max)} {unit}</dd>
      </div>
      <div><dt>Начало</dt><dd>{valueText(start)} {unit}</dd></div>
      <div><dt>Итог</dt><dd>{valueText(end)} {unit}</dd></div>
      <div><dt>Радиальная шкала</dt><dd>{rangeText(scale)} {unit}</dd></div>
    </dl>
    <p className={alert ? 'breach-text radar-status' : 'radar-status'}>
      {alert ? `Выход за пределы при t ≈ ${formatNumber(firstBreach, 6)}` : 'В диапазоне весь прогноз'}
    </p>
    <details className="radar-details">
      <summary>Значения по интервалам</summary>
      <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">Время, ед.</th><th scope="col">В конце</th><th scope="col">Мин. – макс.</th></tr></thead>
          <tbody>{intervals.map((interval, i) => {
            const endOutside = isOutside(interval.end, target)
            return <tr key={interval.to} className={interval.outside ? 'breach-row' : undefined}>
              <th scope="row">{timeLabels[i]}–{timeLabels[i + 1]}</th>
              <td>{valueText(interval.end)}{endOutside && <span className="interval-breach"> · за границей</span>}</td>
              <td>{rangeText(interval)}{interval.outside && !endOutside && <span className="interval-breach"> · выход на интервале</span>}</td>
            </tr>
          })}</tbody>
        </table>
      </div>
    </details>
  </article>
}

export default function ForecastResults({ forecasts }: { forecasts: FactorForecast[] }) {
  const [group, setGroup] = useState(0)

  return <>
    <section className="panel forecast-panel" id="forecast" aria-labelledby="forecast-heading">
      <div className="panel-header">
        <div>
          <h2 id="forecast-heading">Лепестковые диаграммы</h2>
          <p>{radarVertexCount} вершин показывают значения в равномерные моменты от начала до конца прогноза.</p>
        </div>
        <select aria-label="Группа лепестковых диаграмм" value={group} onChange={(event) => setGroup(Number(event.target.value))}>
          {factorGroups.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </div>
      <ul className="radar-legend">
        <li><i className="trend-swatch" style={{ borderColor: measurementColor }} aria-hidden="true" />Значения фактора</li>
        <li><i className="range-swatch" style={{ backgroundColor: targetFill }} aria-hidden="true" />Желаемый диапазон</li>
        <li><i className="radar-breach-point-swatch" style={{ backgroundColor: breachColor }} aria-hidden="true" />Точка за границей</li>
      </ul>
      <div className="radar-grid">
        {groupIndices(group).map((index) => <Radar key={index} index={index} forecast={forecasts[index]} />)}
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
              <td>{valueText(start)}</td>
              <td className="result-end">{valueText(end)}</td>
              <td>{changeText(end - start)}</td>
              <td>{rangeText({ min, max })}</td>
              <td>{rangeText(target)}</td>
              <td className={firstBreach !== null ? 'breach-text' : undefined}>
                {firstBreach !== null ? `Выход при t ≈ ${formatNumber(firstBreach, 6)}` : 'В диапазоне'}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  </>
}
