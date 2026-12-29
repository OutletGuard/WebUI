import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_DEVICE_HOOK_VALUES, applyDeviceReadingOverrides, createDeviceHookSample,
  mergeDeviceHookValues, normalizeDeviceHookValues,
} from '../src/deviceHooks.js'
import { createPhysicalSimulation, stepPhysicalSimulation } from '../src/simulationCore.js'

const solve = hooks => stepPhysicalSimulation(createPhysicalSimulation(), hooks, 300).last

test('defaults separate environment, circuit and inactive readout overrides', () => {
  const values = normalizeDeviceHookValues()
  assert.deepEqual(values, DEFAULT_DEVICE_HOOK_VALUES)
  assert.deepEqual(values.environment, { ambientC: 26, probeResistanceOhm: 1000 })
  assert.equal(values.temperature.override, false)
  assert.equal(values.meter.override, false)
  assert.equal('currentA' in values.meter, false)
  const solved = solve(values)
  const sample = createDeviceHookSample(values, 123, solved.values)
  assert.equal(sample.source, 'simulator-hook')
  assert.equal(sample.simulatedAt, 123)
  assert.deepEqual(sample.values, solved.values)
  assert.ok(sample.values.currentA > 0)
  assert.notEqual(sample.values.temperatureC, values.temperature.temperatureC)
})

test('range checks apply independently to physical settings and readouts', () => {
  const values = normalizeDeviceHookValues({
    meter: { voltageV: 315, powerW: -5, powerFactor: 0, readPowerFactor: 0, readCurrentA: 40 },
    environment: { ambientC: -100, probeResistanceOhm: 0 },
    measurement: { impedanceOhm: 25 },
    temperature: { temperatureC: 300 },
  })
  assert.equal(values.meter.voltageV, 300)
  assert.equal(values.meter.powerW, 0)
  assert.equal(values.meter.powerFactor, 0.05)
  assert.equal(values.meter.readPowerFactor, 0)
  assert.equal(values.meter.readCurrentA, 32)
  assert.deepEqual(values.environment, { ambientC: -40, probeResistanceOhm: 1 })
  assert.equal(values.measurement.impedanceOhm, 20)
  assert.equal(values.temperature.temperatureC, 200)
  const changed = mergeDeviceHookValues(values, { environment: { ambientC: '24.6' }, meter: { readCurrentA: 0 } })
  assert.deepEqual(changed.environment, { ambientC: 24.6, probeResistanceOhm: 1 })
  assert.equal(changed.meter.voltageV, 300)
  assert.equal(changed.meter.readCurrentA, 0)
  assert.equal(values.environment.ambientC, -40)
  assert.equal(normalizeDeviceHookValues({ environment: { ambientC: null } }).environment.ambientC, 26)
})

test('reported voltage, current, power, PF and temperature never drive circuit physics', () => {
  const defaults = normalizeDeviceHookValues()
  const manual = mergeDeviceHookValues(defaults, {
    meter: { override: true, readVoltageV: 209, readCurrentA: 0, readPowerW: 0, readPowerFactor: 0 },
    temperature: { override: true, temperatureC: 78 },
  })
  const solved = solve(defaults)
  const manualSolved = solve(manual)
  assert.deepEqual(manualSolved.physical, solved.physical)
  const original = Object.freeze({ ...solved.values })
  assert.deepEqual(applyDeviceReadingOverrides(manual, original), {
    ...original, voltageV: 209, currentA: 0, powerW: 0, powerFactor: 0, temperatureC: 78,
  })
  assert.ok(original.powerW > 0)
  const automatic = mergeDeviceHookValues(manual, { meter: { override: false }, temperature: { override: false } })
  assert.deepEqual(createDeviceHookSample(automatic, 0, original).values, original)
})

test('bad frames and open probes suppress manual readings, clear independently', () => {
  const failed = normalizeDeviceHookValues({
    meter: { override: true, frameError: true },
    temperature: { override: true, probeOpen: true },
  })
  const invalid = createDeviceHookSample(failed, 0, solve(failed).values)
  assert.equal(invalid.quality, 'fault')
  assert.equal(invalid.measurement.valid, false)
  assert.deepEqual(invalid.devices, { meterOnline: false, temperatureOnline: false })
  for (const key of ['voltageV', 'currentA', 'powerW', 'powerFactor', 'temperatureC', 'impedanceOhm']) {
    assert.equal(invalid.values[key], undefined)
  }
  const recovered = mergeDeviceHookValues(failed, { meter: { frameError: false } })
  const report = createDeviceHookSample(recovered, 300, solve(recovered).values)
  assert.equal(report.values.currentA, recovered.meter.readCurrentA)
  assert.equal(report.values.temperatureC, undefined)
  assert.equal(report.devices.meterOnline, true)
  assert.equal(report.devices.temperatureOnline, false)
})
