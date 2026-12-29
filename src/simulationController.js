import { createDeviceHookSample, normalizeDeviceHookValues } from './deviceHooks.js'
import { DEFAULT_DEVICE_CONFIG, assessDevice } from './healthAlgorithm.js'
import { PROBE_MAX_MS, stepPhysicalSimulation } from './simulationCore.js'

const BASELINE = { impedanceOhm: 0.18, temperatureC: 30 }
const METER_FAULT = '电量计离线或数据无效'
const SUPPLY_FAULT = '供电电压异常'
const TEMPERATURE_TRIP = '温度达到断电阈值'
const POWER_TRIP = '功率达到断电阈值'
const IMPEDANCE_TRIP = '总阻抗或阻抗增量达到断电阈值'
const SAMPLE_MS = 100

const nominalVoltage = v => Number.isFinite(v) && v >= 80 && v <= 280
const withoutRelays = hooks => ({ ...hooks, outputs: { ...hooks.outputs, k1: false, k2: false } })
const readings = ({ voltageV, currentA, powerW, powerFactor }) => ({ voltageV, currentA, powerW, powerFactor })

// Keep the instrument report separate from the circuit solution. A failed
// thermometer cannot prove overheating, and losing the PC link is not a trip.
function observe(core, hooks, config) {
  const sample = createDeviceHookSample(hooks, core.timeMs, core.last.values)
  const { values, devices } = sample
  const voltageOK = nominalVoltage(values.voltageV) && nominalVoltage(core.last.physical.sourceVoltageV)
  const assessment = assessDevice({
    ...values,
    meterValid: devices.meterOnline && voltageOK,
    temperatureValid: devices.temperatureOnline,
    faults: { meterOffline: !devices.meterOnline, temperatureOffline: !devices.temperatureOnline },
  }, BASELINE, config)
  let reason = ''
  if (!devices.meterOnline) reason = METER_FAULT
  else if (!voltageOK) reason = SUPPLY_FAULT
  else if (values.temperatureC >= config.cutTempC) reason = TEMPERATURE_TRIP
  else if (values.powerW >= config.cutPowerW) reason = POWER_TRIP
  else if (assessment.tripRequested) reason = IMPEDANCE_TRIP
  return { sample, assessment, reason }
}

function beginPulse(previous, hooks) {
  // A pulse may be the very first input. Obtain the open-probe reading at
  // the same virtual instant without advancing thermal state or energy.
  const baseline = previous?.board ?? (() => {
    const open = { ...hooks, outputs: { ...hooks.outputs, k1: false } }
    const core = stepPhysicalSimulation(undefined, open, 0)
    return createDeviceHookSample(open, core.timeMs, core.last.values)
  })()
  return {
    status: 'running', valid: undefined, reason: '', elapsedMs: 0,
    startedAt: baseline.simulatedAt, before: readings(baseline.values),
    sourceVoltageV: previous?.board.physical.sourceVoltageV ?? hooks.meter.voltageV,
    loadConnected: previous?.board.physical.topology.loadBranch,
  }
}

function failPulse(pulse, reason) {
  return {
    ...pulse, status: 'failed', valid: false, reason,
    completedAt: pulse.startedAt + pulse.elapsedMs,
  }
}

function finishPulse(pulse, probeResistanceOhm) {
  if (!pulse.after) return failPulse(pulse, '脉冲内未取得稳定样本')
  const { voltageV: v1, powerW: p1 } = pulse.before
  const { voltageV: v2, powerW: p2 } = pulse.after
  if (!nominalVoltage(v1) || !nominalVoltage(v2)) return failPulse(pulse, SUPPLY_FAULT)
  const powerRatio = (p2 - p1) / (v2 ** 2 / probeResistanceOhm)
  const currentStep = p2 / v2 - p1 / v1
  if (!Number.isFinite(powerRatio) || powerRatio < 0.7 || powerRatio > 1.3 || currentStep <= 0.1) {
    return failPulse({ ...pulse, powerRatio }, '探测功率阶跃不合理')
  }
  if (v2 < v1) {
    if (pulse.frames.some(frame => frame.voltageV >= v1)) return failPulse(pulse, '压降不稳定')
    if (pulse.frames.some(frame => frame.sourceChanged)) return failPulse(pulse, '探测期间供电电压变化')
  }
  return {
    ...pulse, status: 'success', valid: true, reason: '', powerRatio,
    completedAt: pulse.startedAt + pulse.elapsedMs,
    impedanceOhm: Math.max(0, v1 - v2) / currentStep,
  }
}

function samplePulse(pulse, core, sample, tripReason) {
  if (pulse?.status !== 'running') return pulse
  const { physical, measurement } = core.last
  const next = { ...pulse, elapsedMs: Math.min(PROBE_MAX_MS, core.timeMs - pulse.startedAt) }
  if (tripReason) return failPulse(next, tripReason)
  if (physical.relays.k1.stuck) return failPulse(next, 'K1 触点粘连')
  if (physical.relays.k1.refused) return failPulse(next, 'K1 拒动')
  if (physical.thermalCutoutOpen) return failPulse(next, '探测支路过热，温控开关已断开')
  if (!measurement.valid) return failPulse(next, '阻抗样本无效')
  if (pulse.loadConnected !== undefined && pulse.loadConnected !== physical.topology.loadBranch) {
    return failPulse(next, '探测期间主负载通断发生变化')
  }
  if (!physical.relays.k1.requested) return failPulse(next, '脉冲提前终止')
  if (core.k1RequestMs >= PROBE_MAX_MS) {
    return failPulse(next, '脉冲内未取得稳定样本')
  }
  if (!measurement.stable || next.elapsedMs % SAMPLE_MS || pulse.sampledAt === next.elapsedMs) return next
  next.sampledAt = next.elapsedMs
  // The simulator knows the supply voltage. Do not attribute a supply change to the contact.
  const frame = { ...readings(sample.values), sourceChanged: physical.sourceVoltageV !== pulse.sourceVoltageV }
  const frames = [...(pulse.frames ?? []).slice(-3), frame]
  next.frames = frames
  if (frames.length < 4) return next
  const mean = key => frames.reduce((sum, frame) => sum + frame[key], 0) / frames.length
  const stable = (key, fraction, floor) => {
    const values = frames.map(frame => frame[key])
    return Math.max(...values) - Math.min(...values) <= Math.max(floor, mean(key) * fraction)
  }
  if (!stable('voltageV', 0.01, 1) || !stable('powerW', 0.1, 10)) return next
  next.after = { voltageV: mean('voltageV'), currentA: mean('currentA'), powerW: mean('powerW'), powerFactor: mean('powerFactor') }
  return finishPulse(next, physical.probeResistanceOhm)
}

/**
 * Pure controller for the simulator. Pass the whole previous return value,
 * or null for a cold start. A clear request only releases the latch. The UI
 * keeps both requested coils off until the next deliberate control action.
 */
export function advanceSimulation(previous, hooks, config, dtMs = 0, clearTrip = false) {
  const input = normalizeDeviceHookValues(hooks)
  const limits = { ...DEFAULT_DEVICE_CONFIG, ...config }
  const dt = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0
  let core = previous?.core
  let tripReason = previous?.tripReason ?? ''
  let pulse = previous?.pulse ?? null
  let drive = input
  if (tripReason) {
    drive = withoutRelays(input)
    if (clearTrip) {
      // Check requested load at zero elapsed time so a rejected clear never
      // injects power. Missing evidence cannot clear a temperature or R trip.
      const check = observe(stepPhysicalSimulation(core, input, 0), input, limits)
      const missing = (tripReason === TEMPERATURE_TRIP && !check.sample.devices.temperatureOnline) ||
        (tripReason === IMPEDANCE_TRIP && !check.sample.measurement.valid)
      if (!check.reason && !missing) tripReason = ''
    }
  } else if (input.outputs.k1 && !previous?.k1Requested) {
    pulse = beginPulse(previous, input)
  } else if (input.outputs.k1 && pulse?.status !== 'running') {
    drive = { ...input, outputs: { ...input.outputs, k1: false } }
  }

  let view
  function advance(ms) {
    core = stepPhysicalSimulation(core, drive, ms)
    view = observe(core, drive, limits)
    tripReason ||= view.reason
    pulse = samplePulse(pulse, core, view.sample, tripReason)
    if ((tripReason && (drive.outputs.k1 || drive.outputs.k2)) || (drive.outputs.k1 && pulse?.status !== 'running')) {
      drive = tripReason ? withoutRelays(input) : { ...drive, outputs: { ...drive.outputs, k1: false } }
      core = stepPhysicalSimulation(core, drive, 0)
      view = observe(core, drive, limits)
    }
  }

  // Split long UI updates at sampling boundaries and release immediately on completion.
  advance(0)
  let remaining = dt
  while (pulse?.status === 'running' && remaining > 0) {
    const step = Math.min(remaining, SAMPLE_MS - (core.k1RequestMs % SAMPLE_MS))
    advance(step)
    remaining -= step
  }
  if (remaining > 0) advance(remaining)

  const { sample } = view
  const { physical, measurement } = core.last
  const assessment = { ...view.assessment, tripRequested: Boolean(tripReason) }
  if (tripReason) assessment.reasons = [tripReason, ...assessment.reasons.filter(r => r !== tripReason)]
  const warning = assessment.powerAlarm || assessment.health !== 'healthy' ||
    assessment.operating === 'thermal_risk' || sample.values.temperatureC >= limits.alarmTempC ||
    physical.warnings.length > 0
  const outputs = { ...sample.outputs, k1: physical.relays.k1.command, k2: physical.relays.k2.command }
  if (tripReason) Object.assign(outputs, { ledGreen: false, ledYellow: false, ledRed: true, buzzer: true })
  else if (warning) Object.assign(outputs, { ledGreen: false, ledYellow: true, ledRed: false })
  const board = {
    ...sample, physical, measurement, outputs,
    health: assessment.health, operating: assessment.operating, tripRequested: assessment.tripRequested,
  }
  return { core, board, assessment, tripReason, pulse, k1Requested: input.outputs.k1 }
}
