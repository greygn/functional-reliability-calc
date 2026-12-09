import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false },
})
after(() => vite.close())

const { appliedScenario, createScenario, integrationStep, maxEquationStep, maxHorizon, modelRates, scenarioLength, simulate } = await vite.ssrLoadModule('/src/model.ts')
const { disturbances, disturbanceValue, factorInputValue, factors, factorSpan, presets } = await vite.ssrLoadModule('/src/factors.ts')
const { isOutside, startRangeViolation, suggestedTargets, summarizeForecast } = await vite.ssrLoadModule('/src/forecast.ts')
const { monotoneTangents } = await vite.ssrLoadModule('/src/monotoneCurve.ts')

const zero = disturbances.map(() => 0)
const maximum = disturbances.map(({ max }) => max)
const quiet = Array(20).fill(zero)
let seed = 42
const generated = createScenario(() => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2 ** 32
})
const alternating = Array.from({ length: 20 }, (_, i) => i % 2 ? zero : maximum)
const pulse = Array.from({ length: 20 }, (_, i) => i >= 10 && i < 16 ? maximum : zero)

test('trend interpolation has shared tangents and preserves flat and monotone sections', () => {
  const times = [0, 0.1, 0.2, 0.23, 0.3, 0.31]
  const values = [0, 1, 1, 1.1, 12, 12.01]
  const tangents = monotoneTangents(times, values)
  assert.equal(tangents[1], 0)
  assert.equal(tangents[2], 0)
  assert.ok(tangents[3] > 0)
  assert.ok(tangents[4] > 0)

  for (const sign of [-1, 1]) {
    const series = values.map((value) => sign * value)
    const slopes = monotoneTangents(times, series)
    for (let i = 1; i < times.length; i++) {
      const duration = times[i] - times[i - 1]
      const difference = series[i] - series[i - 1]
      const first = slopes[i - 1] * duration / 3
      const last = slopes[i] * duration / 3
      for (let sample = 0; sample <= 20; sample++) {
        const t = sample / 20
        const derivative = 3 * ((1 - t) ** 2 * first + 2 * t * (1 - t) * (difference - first - last) + t ** 2 * last)
        assert.ok(sign * derivative >= -1e-12)
      }
    }
  }
})

test('linguistic inputs use Gaussian centroids and numerical inputs keep their values', () => {
  assert.deepEqual([1, 2, 3].map((level) => factorInputValue(level, 4).toFixed(4)), ['1.3595', '2.0000', '2.6405'])
  assert.equal(factorInputValue(0.004, 5), 0.004)
  assert.equal(factorInputValue(5, 12), 5)
  assert.ok(Number.isNaN(factorInputValue(4, 4)))
  assert.ok(Number.isNaN(factorInputValue(1.5, 4)))

  for (const [i, { min, max, terms }] of factors.entries()) {
    if (!terms) continue
    const values = terms.map((_, j) => factorInputValue(min + j, i))
    assert.ok(values.every((value, j) => value > (values[j - 1] ?? min) && value < max))
  }
})

test('categorical disturbances are converted before they affect the forecast', () => {
  const values = presets[0].values.map(factorInputValue)
  for (const [i, { levels, max }] of disturbances.entries()) {
    if (!levels) continue
    assert.equal(disturbanceValue(0, i), 0)
    const converted = disturbanceValue(max, i)
    assert.equal(converted.toFixed(4), '2.6421')
    const categorical = [...zero]
    categorical[i] = max
    const numerical = [...zero]
    numerical[i] = converted
    const points = simulate(values, 0.1, [categorical])
    assert.deepEqual(points, simulate(values, 0.1, [numerical]))
    assert.notDeepEqual(points.at(-1), simulate(values, 0.1, [zero]).at(-1))
  }
})

test('slow forecasts damp alternating shocks and respond to sustained shocks', () => {
  const values = presets[0].values.map(factorInputValue)
  const forecast = (level) => simulate(values, 2, quiet.map((row, i) => {
    const fraction = i === 0 ? 0.5 : level(i)
    return row.map((value, j) => j === 0 || j === 3 ? maximum[j] * fraction : value)
  }))
  const steady = forecast(() => 0.5)
  const alternating = forecast((i) => i % 2)
  const sustained = forecast(() => 1)

  for (const [i, slopeLimit, sustainedChange] of [[0, 0.3, 2], [2, 1.1, 5], [4, 0.005, -0.008]]) {
    const deviations = alternating.map(({ values }, j) => values[i] - steady[j].values[i])
    const slopeChange = Math.max(...deviations.slice(1).map((value, j) => (
      Math.abs(value - deviations[j]) / (alternating[j + 1].time - alternating[j].time)
    )))
    assert.ok(slopeChange < slopeLimit, `m${i + 1}: ${slopeChange}`)
    const endChange = sustained.at(-1).values[i] - steady.at(-1).values[i]
    assert.ok(endChange / sustainedChange > 1, `m${i + 1}: ${endChange}`)
  }
})

test('both disturbance modes reach the extended horizon and fixed mode uses only the first row', () => {
  const values = presets[0].values.map(factorInputValue)
  const targets = suggestedTargets(values)
  const scenario = createScenario(() => 0)
  assert.equal(scenario.length, scenarioLength(maxHorizon))
  const varyingScenario = scenario.map((row, i) => i === 0 ? row : zero)

  const fixed = simulate(values, maxHorizon, varyingScenario, 1, 'fixed')
  const varying = simulate(values, maxHorizon, varyingScenario, 1)
  const constant = simulate(values, maxHorizon, Array(scenario.length).fill(scenario[0]), 1)

  assert.deepEqual(fixed, constant)
  assert.notDeepEqual(varying.at(-1).values, fixed.at(-1).values)
  for (const [mode, points] of Object.entries({ fixed, varying })) {
    assert.equal(points.at(-1).time, maxHorizon)
    assertTrajectory(points, mode)
    assert.ok(summarizeForecast(points, targets).every(({ intervals }) => intervals.at(-1).to === maxHorizon))
  }
})

test('switching disturbance modes reuses the same scenario and zeroes only the applied inputs', () => {
  const values = presets[0].values.map(factorInputValue)
  const scenario = [maximum.slice(), zero.slice(), maximum.slice()]
  const saved = scenario.map((row) => row.slice())
  const horizon = 0.3
  const original = simulate(values, horizon, scenario)

  assert.deepEqual(appliedScenario(scenario, 'off'), [zero])
  const withoutDisturbances = simulate(values, horizon, scenario, undefined, 'off')
  assert.deepEqual(withoutDisturbances, simulate(values, horizon, quiet))
  assert.notDeepEqual(withoutDisturbances.at(-1), original.at(-1))

  assert.deepEqual(appliedScenario(scenario, 'fixed'), [saved[0]])
  assert.deepEqual(scenario, saved)
  assert.deepEqual(simulate(values, horizon, scenario, undefined, 'varying'), original)
})

test('a forecast must start with room inside its target range', () => {
  const manual = { min: 4, max: 8 }
  assert.equal(startRangeViolation(6, manual, 0), null)
  assert.equal(startRangeViolation(4, manual, 0), 'min')
  assert.equal(startRangeViolation(8, manual, 0), 'max')
  assert.equal(startRangeViolation(8.5, manual, 0), 'max')
  assert.equal(isOutside(8, manual), false)
  assert.equal(startRangeViolation(0, { min: 0, max: 8 }, 0), null)
  assert.equal(startRangeViolation(100, { min: 80, max: 100 }, 1), null)

  for (const preset of presets) {
    const values = preset.values.map(factorInputValue)
    const targets = suggestedTargets(values)
    for (const [i, value] of values.entries()) {
      assert.ok(targets[i].min < targets[i].max)
      assert.equal(startRangeViolation(value, targets[i], i), null)
    }
  }
  const updatedValues = presets[0].values.map(factorInputValue)
  updatedValues[0] = 20
  assert.equal(startRangeViolation(20, suggestedTargets(updatedValues)[0], 0), null)
})

test('automatic ranges allow baseline drift but flag additional stress on the resilient preset', () => {
  const values = presets[1].values.map(factorInputValue)
  for (const horizon of [2, maxHorizon]) {
    const targets = suggestedTargets(values, horizon)
    const forecasts = (scenario, mode) => summarizeForecast(simulate(values, horizon, scenario, undefined, mode), targets)
    const quietRun = forecasts([], 'off')
    const typicalRun = forecasts(generated, 'varying')
    const stressedRun = forecasts([maximum], 'fixed')
    assert.ok(quietRun.every(({ firstBreach }) => firstBreach === null))
    assert.ok(typicalRun.filter(({ firstBreach }) => firstBreach !== null).length <= 6)
    assert.notEqual(stressedRun[2].firstBreach, null) // Code complexity.
    assert.notEqual(stressedRun[16].firstBreach, null) // Workload.
    for (const [i, { min, max, start, end }] of quietRun.entries()) {
      assert.ok(min >= factors[i].min && max <= (factors[i].max ?? Infinity))
      const { min: lower, max: upper } = targets[i]
      assert.ok(upper - lower <= Math.abs(end - start) + 0.321 * factorSpan(i))
    }
  }
})

test('a radar includes both endpoints on every horizon and detects a missed spike', () => {
  const values = (value) => factors.map(() => value)
  const targets = factors.map(() => ({ min: 1, max: 9 }))
  for (const horizon of [0.1, 0.63713, 2]) {
    const points = [
      { time: 0, values: values(4) },
      { time: horizon / 22, values: values(10) },
      { time: horizon / 11, values: values(5) },
      { time: horizon, values: values(8) },
    ]
    const [forecast] = summarizeForecast(points, targets)
    assert.equal(forecast.intervals.length, 11)
    assert.equal(forecast.start, 4)
    assert.equal(forecast.intervals[0].from, 0)
    assert.equal(forecast.intervals.at(-1).to, horizon)
    assert.equal(forecast.intervals.at(-1).end, 8)
    const { to, ...firstInterval } = forecast.intervals[0]
    assert.ok(Math.abs(to - horizon / 11) < Number.EPSILON)
    assert.deepEqual(firstInterval, { from: 0, end: 5, min: 4, max: 10, outside: true })
    assert.ok(Math.abs(forecast.firstBreach - (5 / 6) * (horizon / 22)) < Number.EPSILON)
  }
})

function assertTrajectory(points, label) {
  const first = points[0].values
  const last = points.at(-1).values
  const directions = last.map((value, i) => Math.sign(value - first[i]))
  for (let k = 1; k < points.length; k++) {
    const { values, time } = points[k]
    assert.ok(time > points[k - 1].time, label)
    for (const [i, { min, max = Infinity }] of factors.entries()) {
      const value = values[i]
      const before = points[k - 1].values[i]
      if (!Number.isFinite(value) || value < min || value > max) {
        assert.fail(`${label}: m${i + 1} вне шкалы при t = ${time}`)
      }
      if ((value > before && directions[i] !== 1) || (value < before && directions[i] !== -1)) {
        assert.fail(`${label}: разворот m${i + 1} при t = ${time}`)
      }
    }
  }
}

test('moving factors keep changing through the former plateaus at 1×', () => {
  const points = simulate(presets[0].values, 2, generated, 1)
  const checkedFactors = [0, 2, 3]
  for (let k = 1; k < points.length; k++) {
    for (const i of checkedFactors) {
      assert.ok(points[k].values[i] > points[k - 1].values[i], `m${i + 1} stalled at ${points[k].time}`)
    }
  }
  const late = points.find(({ time }) => time === 1.9)
  for (const i of checkedFactors) {
    assert.ok(points.at(-1).values[i] - late.values[i] > 0.002 * factorSpan(i))
  }
})

for (const rate of modelRates) {
  test(`all factors and presets are monotone at ${rate}×`, () => {
    for (const preset of presets) {
      const values = preset.values.map(factorInputValue)
      for (const [label, scenario] of Object.entries({ quiet, generated, alternating, pulse })) {
        const points = simulate(values, 2, scenario, rate)
        assertTrajectory(points, `${preset.name}, ${label}`)
        const last = points.at(-1)
        assert.equal(last.time, 2)

        const results = summarizeForecast(points, suggestedTargets(values))
        for (const [i, result] of results.entries()) {
          assert.equal(result.start, values[i])
          assert.equal(result.end, last.values[i])
          assert.equal(result.min, Math.min(result.start, result.end))
          assert.equal(result.max, Math.max(result.start, result.end))
        }
      }
    }
  })

  test(`nominal equilibrium and the initial direction rule at ${rate}×`, () => {
    const nominal = factors.map(({ min }, i) => min + factorSpan(i) / 2)
    const equilibrium = simulate(nominal, 2, quiet, rate)
    for (const point of equilibrium) assert.deepEqual(point.values, nominal)

    const peakLoad = [...zero]
    peakLoad[0] = maximum[0]
    const earlyLoad = [peakLoad, ...quiet.slice(1)]
    const early = simulate(nominal, 2, earlyLoad, rate)
    assertTrajectory(early, 'nominal with load in the first interval')
    assert.ok(early.at(-1).values[4] < nominal[4]) // Fak1 → m5 is negative.
    assert.ok(early.at(-1).values[5] > nominal[5]) // Fak1 → m6 is positive.
    assert.equal(early.at(-1).values[3], nominal[3]) // m4 starts in balance.

    const late = simulate(nominal, 2, pulse, rate)
    for (const point of late) assert.deepEqual(point.values, nominal)

    const minima = factors.map(({ min }) => min)
    const maxima = factors.map(({ min, max }, i) => max ?? min + 100 * factorSpan(i))
    for (const values of [minima, maxima]) {
      const points = simulate(values, 2, alternating, rate)
      assertTrajectory(points, 'start at scale limits')
      assert.ok(points[1].values.some((value, i) => value !== values[i]))
    }
  })

  test(`a partial interval retains the full grid and step limits at ${rate}×`, () => {
    const values = presets[0].values
    const full = simulate(values, 2, pulse, rate)
    const horizon = 1.63713
    const partial = simulate(values, horizon, pulse, rate)
    const last = partial.at(-1)
    assert.equal(last.time, horizon)
    assert.deepEqual(partial.slice(0, -1), full.slice(0, partial.length - 1))
    assertTrajectory(partial, 'partial interval')
    const stepLimit = Math.min(integrationStep, maxEquationStep / rate)
    for (const points of [full, partial]) {
      for (let i = 1; i < points.length; i++) {
        const time = points[i].time
        const roundingTolerance = 4 * Number.EPSILON * time
        assert.ok(time - points[i - 1].time <= stepLimit + roundingTolerance)
      }
    }
  })
}
