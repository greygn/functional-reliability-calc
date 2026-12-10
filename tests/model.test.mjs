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

const { createScenario, integrationStep, maxEquationStep, maxHorizon, modelRates, periodicFactorIndex, periodicFactorPeriod, simulate } = await vite.ssrLoadModule('/src/model.ts')
const { formatInput, formatNumber, parseDecimal } = await vite.ssrLoadModule('/src/format.ts')
const { disturbances, disturbanceValue, factorInputValue, factors, factorSpan, presets } = await vite.ssrLoadModule('/src/factors.ts')
const { isOutside, startRangeViolation, suggestedTargets, summarizeForecast } = await vite.ssrLoadModule('/src/forecast.ts')
const { monotoneTangents } = await vite.ssrLoadModule('/src/monotoneCurve.ts')
const { groupTrends, maxCloseFraction, trendGap } = await vite.ssrLoadModule('/src/trendGroups.ts')
const { overallReliability } = await vite.ssrLoadModule('/src/reliability.ts')

const zero = disturbances.map(() => 0)
const maximum = disturbances.map(({ max }) => max)
let seed = 42
const generated = createScenario(() => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2 ** 32
})
const mixed = maximum.map((value, i) => i % 2 === 0 ? value : 0)

test('weighted reliability includes all factors and gives workload a quarter of the total weight', () => {
  const nominal = factors.map(({ min }, i) => min + factorSpan(i) / 2)
  assert.ok(Math.abs(overallReliability(nominal) - 0.5) < 1e-14)
  const workload = [...nominal]
  workload[periodicFactorIndex] = 0
  assert.ok(Math.abs(overallReliability(workload) - 0.625) < 1e-14)
  const diagnostics = [...nominal]
  diagnostics[19] = 100
  assert.ok(Math.abs(overallReliability(diagnostics) - (0.5 + 0.5 * 0.75 / 19)) < 1e-14)
  diagnostics[19] = 0
  assert.ok(Math.abs(overallReliability(diagnostics) - (0.5 - 0.5 * 0.75 / 19)) < 1e-14)
})

test('interaction formula responds to failures, defects, and operator errors with their paired factors', () => {
  const nominal = factors.map(({ min }, i) => min + factorSpan(i) / 2)
  const baseline = overallReliability(nominal, 'interaction')
  assert.ok(Math.abs(baseline - (1 - Math.sqrt(0.75 * 0.375 ** 2 + 0.25 * 0.5625 ** 2))) < 1e-14)
  for (const index of [0, 5, 11, 13]) {
    const values = [...nominal]
    values[index] = factors[index].min
    assert.ok(overallReliability(values, 'interaction') > baseline)
  }
  for (const index of [4, 8]) {
    const values = [...nominal]
    values[index] = factors[index].max
    assert.ok(overallReliability(values, 'interaction') > baseline)
  }
  nominal[16] = 0
  assert.equal(overallReliability(nominal, 'interaction'), baseline)
  const minimums = factors.map(({ min }) => min)
  assert.equal(overallReliability(minimums, 'interaction'), 1)
  minimums[0] = Number.MAX_VALUE
  minimums[5] = Number.MAX_VALUE
  minimums[13] = 1
  assert.equal(overallReliability(minimums, 'interaction'), 0)
})

test('workload repeats after two time units and affects the coupled forecast', () => {
  const values = presets[0].values.map(factorInputValue)
  const horizon = 2 * periodicFactorPeriod
  const points = simulate(values, horizon, generated)
  const at = new Map(points.map(({ time, values }) => [time, values[periodicFactorIndex]]))
  const start = values[periodicFactorIndex]
  assert.equal(at.get(0), start)
  assert.equal(at.get(horizon), start)
  assert.notEqual(at.get(periodicFactorPeriod / 2), start)
  const midpoint = at.get(periodicFactorPeriod / 2)
  assert.ok(Math.abs(at.get(periodicFactorPeriod / 4) - (start + midpoint) / 2) < 1e-9)
  const peakLoadOnly = [...values]
  peakLoadOnly[periodicFactorIndex] = midpoint
  assert.ok(overallReliability(values) > overallReliability(peakLoadOnly))
  for (const time of [0, 0.25, 0.5, 0.9, 1, 1.6]) {
    assert.ok(Math.abs(at.get(time) - at.get(time + periodicFactorPeriod)) < 1e-9)
  }
  const withLightLoad = [...generated]
  withLightLoad[0] = 0
  const lightRun = simulate(values, horizon, withLightLoad)
  assert.ok(at.get(1) > lightRun.find(({ time }) => time === 1).values[periodicFactorIndex])
  assert.notEqual(points.at(-1).values[2], lightRun.at(-1).values[2])

  const target = suggestedTargets(values, horizon)[periodicFactorIndex]
  const quietRun = summarizeForecast(simulate(values, horizon), suggestedTargets(values, horizon))[periodicFactorIndex]
  assert.equal(quietRun.start, quietRun.end)
  assert.ok(quietRun.max > quietRun.start || quietRun.min < quietRun.start)
  assert.ok(quietRun.min >= target.min && quietRun.max <= target.max)
  assert.equal(quietRun.firstBreach, null)
})

test('display formatting rounds to hundredths and keeps small values visible', () => {
  assert.equal(formatNumber(1.3595), '1,36')
  assert.equal(formatNumber(-1.12345), '-1,12')
  assert.equal(parseDecimal(formatInput('0,004')), 0.004)
  assert.equal(formatInput('1,63713'), '1,64')
  assert.equal(formatInput('-'), '-')
})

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
    const points = simulate(values, 0.1, categorical)
    assert.deepEqual(points, simulate(values, 0.1, numerical))
    assert.notDeepEqual(points.at(-1), simulate(values, 0.1, zero).at(-1))
  }
})

test('a single set of disturbances applies through the extended horizon', () => {
  const values = presets[0].values.map(factorInputValue)
  const scenario = createScenario(() => 0)
  assert.equal(scenario.length, disturbances.length)
  assert.deepEqual(createScenario(() => 1), zero)
  const points = simulate(values, maxHorizon, scenario, 1)
  assert.equal(points.at(-1).time, maxHorizon)
  assertTrajectory(points, 'fixed scenario')
  assert.notDeepEqual(points.at(-1).values, simulate(values, maxHorizon, undefined, 1).at(-1).values)
  assert.ok(summarizeForecast(points, suggestedTargets(values)).every(({ intervals }) => intervals.at(-1).to === maxHorizon))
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
    const forecasts = (scenario) => summarizeForecast(simulate(values, horizon, scenario), targets)
    const quietRun = forecasts(zero)
    const typicalRun = forecasts(generated)
    const stressedRun = forecasts(maximum)
    assert.ok(quietRun.every(({ firstBreach }) => firstBreach === null))
    const typicalBreaches = typicalRun.filter(({ firstBreach }) => firstBreach !== null).length
    const stressedBreaches = stressedRun.filter(({ firstBreach }) => firstBreach !== null).length
    assert.ok(typicalBreaches > 0 && typicalBreaches < stressedBreaches)
    assert.notEqual(stressedRun[2].firstBreach, null) // Code complexity.
    assert.notEqual(stressedRun[16].firstBreach, null) // Workload.
    for (const [i, { min, max }] of quietRun.entries()) {
      assert.ok(min >= factors[i].min && max <= (factors[i].max ?? Infinity))
      const { min: lower, max: upper } = targets[i]
      const baseMargin = 0.04 * factorSpan(i)
      const margin = baseMargin + Math.min(baseMargin, 0.1 * (max - min))
      assert.equal(lower, Math.max(factors[i].min, min - margin))
      assert.equal(upper, Math.min(factors[i].max ?? Number.MAX_VALUE, max + margin))
    }
  }
})

test('ten forecast slices retain boundary values and detect a spike inside a slice', () => {
  const values = (value) => factors.map(() => value)
  const targets = factors.map(() => ({ min: 1, max: 9 }))
  for (const horizon of [0.1, 0.63713, 2]) {
    const points = [
      { time: 0, values: values(4) },
      { time: horizon / 20, values: values(10) },
      { time: horizon / 10, values: values(5) },
      { time: horizon, values: values(8) },
    ]
    const [forecast] = summarizeForecast(points, targets)
    assert.equal(forecast.intervals.length, 10)
    assert.equal(forecast.start, 4)
    assert.equal(forecast.intervals[0].from, 0)
    assert.equal(forecast.intervals.at(-1).to, horizon)
    assert.equal(forecast.intervals.at(-1).end, 8)
    const { to, ...firstInterval } = forecast.intervals[0]
    assert.ok(Math.abs(to - horizon / 10) < Number.EPSILON)
    assert.deepEqual(firstInterval, { from: 0, end: 5, min: 4, max: 10, outside: true })
    assert.ok(Math.abs(forecast.firstBreach - (5 / 6) * (horizon / 20)) < Number.EPSILON)
    forecast.intervals.forEach(({ from, to }, i) => {
      assert.ok(Math.abs(from / horizon - i / 10) < Number.EPSILON)
      assert.ok(Math.abs(to / horizon - (i + 1) / 10) < Number.EPSILON)
    })
  }
})

test('trend groups admit short crossings and separate sustained overlaps', () => {
  const [steady, crossing, coincident, close] = [0, 1, 2, 3]
  const points = Array.from({ length: 101 }, (_, i) => {
    const time = i / 100
    return {
      time,
      values: factors.map(({ min }, index) => {
        const position = [0.25, 0.9 * time, 0.25, 0.26][index] ?? 0.25
        return min + position * factorSpan(index)
      }),
    }
  })
  const { groups } = groupTrends(points)
  const steadyGroup = groups.find((members) => members.includes(steady))
  assert.ok(steadyGroup.includes(crossing))
  assert.ok(!steadyGroup.includes(coincident))
  assert.ok(!steadyGroup.includes(close))
})

test('trend grouping fits several lines per plot on a long fixed forecast', () => {
  const points = simulate(presets[0].values.map(factorInputValue), 10, generated, 1)
  const { groups, samples, curves } = groupTrends(points)
  assert.deepEqual(groups.flat().sort((a, b) => a - b), factors.map((_, i) => i))
  assert.ok(groups.length <= 6)
  assert.ok(groups.filter((members) => members.length >= 3).length > groups.length / 2)
  for (const members of groups) {
    for (let i = 0; i < members.length; i++) {
      for (const other of members.slice(i + 1)) {
        const a = curves[members[i]]
        const b = curves[other]
        let closeTime = 0
        for (let j = 0; j < a.segments.length; j++) {
          const [p, q, r] = a.segments[j].map((value, k) => value - b.segments[j][k])
          const start = j === 0 ? a.start - b.start : a.segments[j - 1][2] - b.segments[j - 1][2]
          for (const t of [0.2, 0.5, 0.8]) {
            const u = 1 - t
            const distance = Math.abs(start * u ** 3 + 3 * p * u ** 2 * t + 3 * q * u * t ** 2 + r * t ** 3)
            if (distance < trendGap) closeTime += (samples[j + 1].time - samples[j].time) / 3
          }
        }
        assert.ok(closeTime <= maxCloseFraction * 10)
      }
    }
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
      if (i !== periodicFactorIndex && ((value > before && directions[i] !== 1) || (value < before && directions[i] !== -1))) {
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
  test(`the 19 one-way factors are monotone at ${rate}× and all factors stay within their scales`, () => {
    for (const preset of presets) {
      const values = preset.values.map(factorInputValue)
      for (const [label, scenario] of Object.entries({ zero, generated, mixed, maximum })) {
        const points = simulate(values, 2, scenario, rate)
        assertTrajectory(points, `${preset.name}, ${label}`)
        const last = points.at(-1)
        assert.equal(last.time, 2)

        const results = summarizeForecast(points, suggestedTargets(values))
        for (const [i, result] of results.entries()) {
          assert.equal(result.start, values[i])
          assert.equal(result.end, last.values[i])
          if (i !== periodicFactorIndex) {
            assert.equal(result.min, Math.min(result.start, result.end))
            assert.equal(result.max, Math.max(result.start, result.end))
          }
        }
      }
    }
  })

  test(`nominal equilibrium and the initial direction rule at ${rate}×`, () => {
    const nominal = factors.map(({ min }, i) => min + factorSpan(i) / 2)
    const equilibrium = simulate(nominal, 2, zero, rate)
    for (const point of equilibrium) assert.deepEqual(point.values, nominal)

    const peakLoad = [...zero]
    peakLoad[0] = maximum[0]
    const early = simulate(nominal, 2, peakLoad, rate)
    assertTrajectory(early, 'nominal with fixed load')
    assert.ok(early.at(-1).values[4] < nominal[4]) // Fak1 → m5 is negative.
    assert.ok(early.at(-1).values[5] > nominal[5]) // Fak1 → m6 is positive.
    assert.equal(early.at(-1).values[3], nominal[3]) // m4 starts in balance.

    const minima = factors.map(({ min }) => min)
    const maxima = factors.map(({ min, max }, i) => max ?? min + 100 * factorSpan(i))
    for (const values of [minima, maxima]) {
      const points = simulate(values, 2, mixed, rate)
      assertTrajectory(points, 'start at scale limits')
      assert.ok(points[1].values.some((value, i) => value !== values[i]))
    }
  })

  test(`a partial interval retains the full grid and step limits at ${rate}×`, () => {
    const values = presets[0].values
    const full = simulate(values, 2, mixed, rate)
    const horizon = 1.63713
    const partial = simulate(values, horizon, mixed, rate)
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
