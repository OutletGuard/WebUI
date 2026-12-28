import { useCallback, useMemo, useState } from 'react'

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
    currentA: 1.842,
    powerW: 423.1,
    powerFactor: 0.99,
    frameError: false,
    calibrationFault: false,
    stale: false,
  }),
  temperature: Object.freeze({
    online: true,
    temperatureC: 31.6,
    probeOpen: false,
    timeout: false,
    crcError: false,
    stale: false,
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
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

const asBoolean = (value, fallback) => typeof value === 'boolean' ? value : fallback

/** Return a complete, range-checked simulator hook value. */
export function normalizeDeviceHookValues(input = {}) {
  input = input ?? {}
  const meter = input.meter ?? {}
  const temperature = input.temperature ?? {}
  const measurement = input.measurement ?? {}
  const outputs = input.outputs ?? {}
  const faults = input.faults ?? {}
  return {
    source: 'simulator-hook',
    meter: {
      online: asBoolean(meter.online, DEFAULT_DEVICE_HOOK_VALUES.meter.online),
      voltageV: finiteNumber(meter.voltageV, DEFAULT_DEVICE_HOOK_VALUES.meter.voltageV, 0, 300),
      currentA: finiteNumber(meter.currentA, DEFAULT_DEVICE_HOOK_VALUES.meter.currentA, 0, 32),
      powerW: finiteNumber(meter.powerW, DEFAULT_DEVICE_HOOK_VALUES.meter.powerW, 0, 7360),
      powerFactor: finiteNumber(meter.powerFactor, DEFAULT_DEVICE_HOOK_VALUES.meter.powerFactor, 0, 1),
      frameError: asBoolean(meter.frameError, false),
      calibrationFault: asBoolean(meter.calibrationFault, false),
      stale: asBoolean(meter.stale, false),
    },
    temperature: {
      online: asBoolean(temperature.online, DEFAULT_DEVICE_HOOK_VALUES.temperature.online),
      temperatureC: finiteNumber(temperature.temperatureC, DEFAULT_DEVICE_HOOK_VALUES.temperature.temperatureC, -40, 200),
      probeOpen: asBoolean(temperature.probeOpen, false),
      timeout: asBoolean(temperature.timeout, false),
      crcError: asBoolean(temperature.crcError, false),
      stale: asBoolean(temperature.stale, false),
    },
    measurement: {
      impedanceOhm: finiteNumber(measurement.impedanceOhm, DEFAULT_DEVICE_HOOK_VALUES.measurement.impedanceOhm, 0, 5),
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
    temperature: { ...base.temperature, ...next.temperature },
    measurement: { ...base.measurement, ...next.measurement },
    outputs: { ...base.outputs, ...next.outputs },
    faults: { ...base.faults, ...next.faults },
  })
}

/**
 * Convert hook controls into a timestamped simulator sample. Quality is
 * derived from input health and explicitly remains marked as simulated.
 */
export function createDeviceHookSample(values, simulatedAt = Date.now()) {
  const snapshot = normalizeDeviceHookValues(values)
  const meterFault = !snapshot.meter.online || snapshot.meter.frameError ||
    snapshot.meter.calibrationFault || snapshot.meter.stale
  const temperatureFault = !snapshot.temperature.online || snapshot.temperature.probeOpen ||
    snapshot.temperature.timeout || snapshot.temperature.crcError || snapshot.temperature.stale
  return {
    source: 'simulator-hook',
    simulatedAt,
    quality: meterFault || temperatureFault || !snapshot.measurement.valid || snapshot.faults.serialError ? 'fault' : 'valid',
    values: {
      voltageV: snapshot.meter.voltageV,
      currentA: snapshot.meter.currentA,
      powerW: snapshot.meter.powerW,
      powerFactor: snapshot.meter.powerFactor,
      temperatureC: snapshot.temperature.temperatureC,
      impedanceOhm: snapshot.measurement.impedanceOhm,
    },
    measurement: { ...snapshot.measurement },
    devices: {
      meterOnline: snapshot.meter.online && !snapshot.meter.frameError &&
        !snapshot.meter.calibrationFault && !snapshot.meter.stale,
      temperatureOnline: snapshot.temperature.online && !snapshot.temperature.probeOpen &&
        !snapshot.temperature.timeout && !snapshot.temperature.crcError && !snapshot.temperature.stale,
    },
    outputs: { ...snapshot.outputs },
    faults: { ...snapshot.faults },
  }
}

/**
 * Optional state helper for a parent workspace.
 *
 * const hook = useDeviceHooks()
 * <DeviceManagerPanel values={hook.values} onChange={hook.onChange} />
 * <SimulatorPanel state={createDeviceHookSample(hook.values)} />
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
