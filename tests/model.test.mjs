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

const { createScenario, integrationStep, maxEquationStep, modelRates, simulate } = await vite.ssrLoadModule('/src/model.ts')
const { disturbances, factors, factorSpan, presets } = await vite.ssrLoadModule('/src/factors.ts')
const { isOutside, startRangeViolation, suggestedTarget, suggestedTargets, summarizeForecast } = await vite.ssrLoadModule('/src/forecast.ts')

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

test('a forecast must start with room inside its target range', () => {
  const manual = { min: 4, max: 8 }
  assert.equal(startRangeViolation(6, manual, 0), null)
  assert.equal(startRangeViolation(4, manual, 0), 'min')
  assert.equal(startRangeViolation(8, manual, 0), 'max')
  assert.equal(startRangeViolation(8.5, manual, 0), 'max')
  assert.equal(isOutside(8, manual), false)
  assert.equal(startRangeViolation(0, { min: 0, max: 8 }, 0), null)
  assert.equal(startRangeViolation(100, { min: 80, max: 100 }, 1), null)

  for (const { values } of presets) {
    const targets = suggestedTargets(values)
    for (const [i, value] of values.entries()) {
      assert.ok(targets[i].min < targets[i].max)
      assert.equal(startRangeViolation(value, targets[i], i), null)
    }
  }
  const updated = suggestedTarget(20, 0)
  assert.equal(startRangeViolation(20, updated, 0), null)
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
      for (const [label, scenario] of Object.entries({ quiet, generated, alternating, pulse })) {
        const points = simulate(preset.values, 2, scenario, rate)
        assertTrajectory(points, `${preset.name}, ${label}`)
        const last = points.at(-1)
        assert.equal(last.time, 2)

        const results = summarizeForecast(points, suggestedTargets(preset.values))
        for (const [i, result] of results.entries()) {
          assert.equal(result.start, preset.values[i])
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
