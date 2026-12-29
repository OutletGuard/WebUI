import { useCallback, useMemo, useState } from 'react'
import { DEFAULT_PHYSICAL_MODEL, MAX_CONTACT_OHM, MAX_PROBE_OHM } from './simulationCore.js'

/**
 * External simulator input contract. Keep this adapter outside the firmware
 * and serial transport. A consumer can connect these values to SimulationCore
 * without introducing test-only logic into the STM32 program.
 */
export const DEFAULT_DEVICE_HOOK_VALUES = Object.freeze({
  source: 'simulator-hook',
  meter: Object.freeze({
    online: true,
    voltageV: 231.8,
    powerW: 423.1,
    powerFactor: 0.99,
    override: false,
    readVoltageV: 231.8,
    readCurrentA: 1.842,
    readPowerW: 423.1,
    readPowerFactor: 0.99,
    frameError: false,
    calibrationFault: false,
    stale: false,
  }),
  temperature: Object.freeze({
    online: true,
    override: false,
    temperatureC: 31.6,
    probeOpen: false,
    timeout: false,
    crcError: false,
    stale: false,
  }),
  environment: Object.freeze({
    ambientC: 26,
    probeResistanceOhm: DEFAULT_PHYSICAL_MODEL.probeResistanceOhm,
  }),
  measurement: Object.freeze({
    impedanceOhm: 0.18,
    valid: true,
  }),
  outputs: Object.freeze({
    k1: false,
    k2: true,
    ledGreen: true,
    ledYellow: false,
    ledRed: false,
    buzzer: false,
  }),
  faults: Object.freeze({
    serialError: false,
    k1Stuck: false,
    k1Refused: false,
    k2Stuck: false,
    k2Refused: false,
  }),
})

const finiteNumber = (value, fallback, min, max) => {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

const asBoolean = (value, fallback) => typeof value === 'boolean' ? value : fallback

/** Return a complete, range-checked simulator hook value. */
export function normalizeDeviceHookValues(input = {}) {
  input = input ?? {}
  const meter = input.meter ?? {}
  const environment = input.environment ?? {}
  const temperature = input.temperature ?? {}
  const measurement = input.measurement ?? {}
  const outputs = input.outputs ?? {}
  const faults = input.faults ?? {}
  return {
    source: 'simulator-hook',
    meter: {
      online: asBoolean(meter.online, DEFAULT_DEVICE_HOOK_VALUES.meter.online),
      // Physical load inputs. The simulation solves branch current at the loaded voltage.
      voltageV: finiteNumber(meter.voltageV, DEFAULT_DEVICE_HOOK_VALUES.meter.voltageV, 0, 300),
      powerW: finiteNumber(meter.powerW, DEFAULT_DEVICE_HOOK_VALUES.meter.powerW, 0, 7360),
      powerFactor: finiteNumber(meter.powerFactor, DEFAULT_DEVICE_HOOK_VALUES.meter.powerFactor, 0.05, 1),
      // Report-only overrides must never change circuit power, heating or relay state.
      override: asBoolean(meter.override, false),
      readVoltageV: finiteNumber(meter.readVoltageV, DEFAULT_DEVICE_HOOK_VALUES.meter.readVoltageV, 0, 300),
      readCurrentA: finiteNumber(meter.readCurrentA, DEFAULT_DEVICE_HOOK_VALUES.meter.readCurrentA, 0, 32),
      readPowerW: finiteNumber(meter.readPowerW, DEFAULT_DEVICE_HOOK_VALUES.meter.readPowerW, 0, 7360),
      readPowerFactor: finiteNumber(meter.readPowerFactor, DEFAULT_DEVICE_HOOK_VALUES.meter.readPowerFactor, 0, 1),
      frameError: asBoolean(meter.frameError, false),
      calibrationFault: asBoolean(meter.calibrationFault, false),
      stale: asBoolean(meter.stale, false),
    },
    temperature: {
      online: asBoolean(temperature.online, DEFAULT_DEVICE_HOOK_VALUES.temperature.online),
      override: asBoolean(temperature.override, false),
      temperatureC: finiteNumber(temperature.temperatureC, DEFAULT_DEVICE_HOOK_VALUES.temperature.temperatureC, -40, 200),
      probeOpen: asBoolean(temperature.probeOpen, false),
      timeout: asBoolean(temperature.timeout, false),
      crcError: asBoolean(temperature.crcError, false),
      stale: asBoolean(temperature.stale, false),
    },
    environment: {
      ambientC: finiteNumber(environment.ambientC, DEFAULT_DEVICE_HOOK_VALUES.environment.ambientC, -40, 120),
      probeResistanceOhm: finiteNumber(environment.probeResistanceOhm, DEFAULT_DEVICE_HOOK_VALUES.environment.probeResistanceOhm, 1, MAX_PROBE_OHM),
    },
    measurement: {
      impedanceOhm: finiteNumber(measurement.impedanceOhm, DEFAULT_DEVICE_HOOK_VALUES.measurement.impedanceOhm, 0, MAX_CONTACT_OHM),
      valid: asBoolean(measurement.valid, DEFAULT_DEVICE_HOOK_VALUES.measurement.valid),
    },
    outputs: {
      k1: asBoolean(outputs.k1, DEFAULT_DEVICE_HOOK_VALUES.outputs.k1),
      k2: asBoolean(outputs.k2, DEFAULT_DEVICE_HOOK_VALUES.outputs.k2),
      ledGreen: asBoolean(outputs.ledGreen, DEFAULT_DEVICE_HOOK_VALUES.outputs.ledGreen),
      ledYellow: asBoolean(outputs.ledYellow, DEFAULT_DEVICE_HOOK_VALUES.outputs.ledYellow),
      ledRed: asBoolean(outputs.ledRed, DEFAULT_DEVICE_HOOK_VALUES.outputs.ledRed),
      buzzer: asBoolean(outputs.buzzer, DEFAULT_DEVICE_HOOK_VALUES.outputs.buzzer),
    },
    faults: {
      serialError: asBoolean(faults.serialError, false),
      k1Stuck: asBoolean(faults.k1Stuck, false),
      k1Refused: asBoolean(faults.k1Refused, false),
      k2Stuck: asBoolean(faults.k2Stuck, false),
      k2Refused: asBoolean(faults.k2Refused, false),
    },
  }
}

/** Deep-merge one partial hook update and normalize the resulting snapshot. */
export function mergeDeviceHookValues(current, patch) {
  const base = normalizeDeviceHookValues(current)
  const next = patch ?? {}
  return normalizeDeviceHookValues({
    ...base,
    ...next,
    meter: { ...base.meter, ...next.meter },
    environment: { ...base.environment, ...next.environment },
    temperature: { ...base.temperature, ...next.temperature },
    measurement: { ...base.measurement, ...next.measurement },
    outputs: { ...base.outputs, ...next.outputs },
    faults: { ...base.faults, ...next.faults },
  })
}

function deviceStatus({ meter, temperature }) {
  return {
    meterOnline: meter.online && !meter.frameError && !meter.calibrationFault && !meter.stale,
    temperatureOnline: temperature.online && !temperature.probeOpen &&
      !temperature.timeout && !temperature.crcError && !temperature.stale,
  }
}

// Readings are a reporting layer over the solved circuit. Missing / bad frames
// take priority even when a manual instrument reading has been configured.
function reportReadings({ meter, temperature }, readings, devices) {
  const result = { ...readings }
  if (!devices.meterOnline || meter.override) {
    result.voltageV = devices.meterOnline ? meter.readVoltageV : undefined
    result.currentA = devices.meterOnline ? meter.readCurrentA : undefined
    result.powerW = devices.meterOnline ? meter.readPowerW : undefined
    result.powerFactor = devices.meterOnline ? meter.readPowerFactor : undefined
  }
  if (!devices.temperatureOnline || temperature.override) {
    result.temperatureC = devices.temperatureOnline ? temperature.temperatureC : undefined
  }
  return result
}

export function applyDeviceReadingOverrides(values, readings = {}) {
  const snapshot = normalizeDeviceHookValues(values)
  return reportReadings(snapshot, readings, deviceStatus(snapshot))
}

/** Unsolved inputs are never substituted for model-derived meter readings. */
export function createDeviceHookSample(values, simulatedAt = Date.now(), readings = {}) {
  const snapshot = normalizeDeviceHookValues(values)
  const devices = deviceStatus(snapshot)
  const measurement = {
    ...snapshot.measurement,
    valid: devices.meterOnline && snapshot.measurement.valid && snapshot.meter.voltageV > 0,
  }
  const reported = reportReadings(snapshot, readings, devices)
  reported.impedanceOhm = measurement.valid ? measurement.impedanceOhm : undefined
  return {
    source: 'simulator-hook',
    simulatedAt,
    quality: !devices.meterOnline || !devices.temperatureOnline || !measurement.valid || snapshot.faults.serialError ? 'fault' : 'valid',
    values: reported,
    measurement,
    devices,
    outputs: { ...snapshot.outputs },
    faults: { ...snapshot.faults },
  }
}

/**
 * Optional state helper for a parent workspace.
 *
 * const hook = useDeviceHooks()
 * <DeviceManagerPanel values={hook.values} onChange={hook.onChange} onReset={hook.reset} />
 * <SimulatorPanel state={createDeviceHookSample(hook.values, Date.now(), solved.values)} />
 */
export function useDeviceHooks(initialValues = DEFAULT_DEVICE_HOOK_VALUES) {
  const [rawValues, setRawValues] = useState(() => normalizeDeviceHookValues(initialValues))
  const values = useMemo(() => normalizeDeviceHookValues(rawValues), [rawValues])
  const onChange = useCallback((patch) => {
    setRawValues(previous => mergeDeviceHookValues(previous, patch))
  }, [])
  const reset = useCallback(() => setRawValues(normalizeDeviceHookValues(DEFAULT_DEVICE_HOOK_VALUES)), [])
  return { values, onChange, reset, sample: createDeviceHookSample(values) }
}
