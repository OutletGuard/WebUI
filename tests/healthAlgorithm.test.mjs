import test from 'node:test'
import assert from 'node:assert/strict'
import { assessDevice, median3 } from '../src/healthAlgorithm.js'

const baseline = { impedanceOhm: 0.18, temperatureC: 30 }
const sample = changes => ({
  meterValid: true, temperatureValid: true,
  voltageV: 230, currentA: 2, powerW: 460, temperatureC: 31,
  impedanceOhm: 0.20, faults: {}, ...changes,
})

test('median3 uses the middle of the most recent three finite readings', () => {
  assert.equal(median3([0.2, 9, 0.21]), 0.21)
  assert.equal(median3([1, Number.NaN, 3]), 3)
  assert.equal(median3([]), undefined)
})

test('missing meter data blocks assessment and never requests a trip', () => {
  const result = assessDevice(sample({ faults: { meterOffline: true } }), baseline)
  assert.equal(result.health, 'unknown')
  assert.equal(result.tripRequested, false)
})

test('healthy resistance remains healthy at ordinary load', () => {
  const result = assessDevice(sample({}), baseline)
  assert.equal(result.health, 'healthy')
  assert.equal(result.operating, 'normal_load')
  assert.equal(result.tripRequested, false)
})

test('high power and heat alone are classified as a load condition', () => {
  const result = assessDevice(sample({
    currentA: 9, powerW: 2050, temperatureC: 66, impedanceOhm: 0.20,
  }), baseline)
  assert.equal(result.health, 'healthy')
  assert.equal(result.operating, 'high_load')
  assert.equal(result.tripRequested, false)
})

test('high resistance plus low-load heat is escalated and explained', () => {
  const result = assessDevice(sample({
    currentA: 1, powerW: 180, temperatureC: 66, impedanceOhm: 0.48,
  }), baseline)
  assert.equal(result.health, 'degraded')
  assert.equal(result.operating, 'thermal_risk')
  assert.equal(result.tripRequested, false)
})

test('three recent impedance samples suppress an isolated measurement spike', () => {
  const result = assessDevice(sample({
    impedanceOhm: 1.2,
    impedanceSamples: [0.20, 1.20, 0.21],
  }), baseline)
  assert.equal(result.health, 'healthy')
  assert.ok(Math.abs(result.deltaROhm - 0.03) < 1e-9)
})

test('critical resistance or absolute cut limits request host arbitration', () => {
  for (const impedanceOhm of [1.0, 5.111, 9.999]) {
    assert.equal(assessDevice(sample({ impedanceOhm }), baseline).tripRequested, false)
  }
  assert.equal(assessDevice(sample({ impedanceOhm: 10 }), baseline).tripRequested, true)
  assert.equal(assessDevice(sample({ impedanceOhm: 10.59 }), { impedanceOhm: 0.59 }).tripRequested, true)
  assert.equal(assessDevice(sample({ temperatureC: 80 }), baseline).tripRequested, true)
  assert.equal(assessDevice(sample({ powerW: 2200 }), baseline).tripRequested, true)
})

