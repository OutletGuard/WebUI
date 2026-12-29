/**
 * Deterministic RMS and first-order thermal model for the V3 demonstration rig.
 * The source sees a series contact resistance and two parallel branches.
 * Nominal load ratings apply at 230 V. All time inputs are in milliseconds.
 * The thermal parameters are illustrative, pending bench calibration.
 */
export const SIMULATION_MODEL_VERSION = 'physical-discrete-v2'
export const PROBE_MAX_MS = 5000
export const PROBE_SETTLE_MS = 2000
export const MAX_PROBE_OHM = 2000
export const MAX_CONTACT_OHM = 20
// V3 BOM specifies a normally closed 95 °C KSD9700. The return temperature
// is an illustrative 20 °C hysteresis pending bench data for the exact part.
export const PROBE_TRIP_C = 95
export const PROBE_RESET_C = 75
const RATED_V = 230

export const DEFAULT_PHYSICAL_MODEL = Object.freeze({
  probeResistanceOhm: 1000,
  thermalCapacityJPerC: 85,
  coolingWPerC: 0.85,
  probeThermalCapacityJPerC: 130,
  probeCoolingWPerC: 1.8,
})

const finite = (value, fallback) => value != null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export function resolveRelay(command, stuck = false, refused = false) {
  if (stuck && refused) return undefined
  if (stuck) return true
  if (refused) return false
  return command === true
}

export function createPhysicalSimulation(overrides = {}) {
  const model = { ...DEFAULT_PHYSICAL_MODEL }
  for (const key of Object.keys(model)) {
    const value = finite(overrides[key], model[key])
    if (value > 0) model[key] = value
  }
  return {
    model,
    timeMs: 0,
    boardTempC: 26,
    probeTempC: 26,
    thermalCutoutOpen: false,
    k1RequestMs: 0,
    probeOnMs: 0,
    energyWh: 0,
    contactEnergyWh: 0,
    probeEnergyWh: 0,
    last: undefined,
  }
}

/** Parallel complex admittance Y = G - jB, fed through a purely resistive contact. */
function solveCircuit(circuit, probeClosed) {
  const { sourceVoltageV, contactResistanceOhm: r, probeResistanceOhm, loadG, loadB } = circuit
  const probeG = probeClosed ? 1 / probeResistanceOhm : 0
  const g = loadG + probeG
  const voltageV = sourceVoltageV / Math.hypot(1 + r * g, r * loadB)
  const branchCurrentA = voltageV * Math.hypot(loadG, loadB)
  const probeCurrentA = voltageV * probeG
  const totalCurrentA = voltageV * Math.hypot(g, loadB)
  const loadPowerW = voltageV ** 2 * loadG
  const probePowerW = voltageV ** 2 * probeG
  const activePowerW = loadPowerW + probePowerW
  const reactivePowerVar = voltageV ** 2 * loadB
  const apparentPowerVA = voltageV * totalCurrentA
  const contactLossW = totalCurrentA ** 2 * r
  return {
    voltageV, branchCurrentA, probeCurrentA, totalCurrentA,
    loadPowerW, probePowerW, activePowerW, reactivePowerVar, apparentPowerVA,
    powerFactor: apparentPowerVA > 0 ? Math.min(1, activePowerW / apparentPowerVA) : 0,
    contactDropV: totalCurrentA * r,
    contactLossW,
    sourcePowerW: activePowerW + contactLossW,
  }
}

// Exact RC solution for a constant heat input during a single integration segment.
function heat(initialC, ambientC, powerW, capacity, cooling, seconds) {
  const fraction = -Math.expm1(-cooling * seconds / capacity)
  return initialC + (ambientC + powerW / cooling - initialC) * fraction
}

function integrate(state, solved, ambientC, durationMs) {
  if (durationMs <= 0) return
  const { model } = state
  const seconds = durationMs / 1000
  state.boardTempC = heat(state.boardTempC, ambientC, solved.contactLossW,
    model.thermalCapacityJPerC, model.coolingWPerC, seconds)
  state.probeTempC = heat(state.probeTempC, ambientC, solved.probePowerW,
    model.probeThermalCapacityJPerC, model.probeCoolingWPerC, seconds)
  state.energyWh += solved.activePowerW * seconds / 3600
  state.contactEnergyWh += solved.contactLossW * seconds / 3600
  state.probeEnergyWh += solved.probePowerW * seconds / 3600
  state.probeOnMs = solved.probeCurrentA > 0 ? state.probeOnMs + durationMs : 0
}

// KSD9700 is in series with the probe only, downstream of the K1 contacts.
// Solve the instant of each thermal transition, including repeated cycles if
// K1 welds closed. This avoids heating for the remainder of an oversized step.
function advanceContact(state, circuit, closed, ambientC, durationMs) {
  const { probeCoolingWPerC: cooling, probeThermalCapacityJPerC: capacity } = state.model
  let remainingMs = durationMs
  while (remainingMs > 0) {
    const open = state.thermalCutoutOpen
    const solved = solveCircuit(circuit, closed && !open)
    const equilibriumC = ambientC + solved.probePowerW / cooling
    const limitC = open ? PROBE_RESET_C : PROBE_TRIP_C
    const canCross = open ? equilibriumC < limitC : equilibriumC > limitC
    const crossingMs = canCross
      ? -1000 * capacity / cooling * Math.log1p((limitC - state.probeTempC) / (state.probeTempC - equilibriumC))
      : Infinity
    integrate(state, solved, ambientC, Math.min(remainingMs, crossingMs))
    if (crossingMs > remainingMs) break
    state.probeTempC = limitC
    state.thermalCutoutOpen = !open
    state.probeOnMs = 0
    remainingMs -= crossingMs
  }
}

/**
 * Advance an immutable state. A zero-length step refreshes the snapshot without
 * adding energy or heat. The controller owns K2 trips and K1 cooldown policy.
 */
export function stepPhysicalSimulation(previous, input = {}, dtMs = 500) {
  const state = { ...(previous ?? createPhysicalSimulation()) }
  const dt = Math.max(0, finite(dtMs, 500))
  const { meter = {}, temperature = {}, measurement = {}, environment = {}, outputs = {}, faults = {} } = input
  const meterOnline = meter.online !== false && !meter.frameError && !meter.calibrationFault && !meter.stale
  const temperatureOnline = temperature.online !== false && !temperature.probeOpen && !temperature.timeout && !temperature.crcError && !temperature.stale
  const serialOnline = !faults.serialError
  const sourceVoltageV = clamp(finite(meter.voltageV, 231.8), 0, 300)
  const ambientC = clamp(finite(environment.ambientC, 26), -40, 120)
  const contactResistanceOhm = clamp(finite(measurement.impedanceOhm, 0.18), 0, MAX_CONTACT_OHM)
  const probeResistanceOhm = clamp(finite(environment.probeResistanceOhm, state.model.probeResistanceOhm), 1, MAX_PROBE_OHM)
  const nominalPowerW = clamp(finite(meter.powerW, 423.1), 0, 7360)
  // PF=0 cannot define finite impedance from a positive active power rating.
  const loadPf = clamp(finite(meter.powerFactor, 0.99), 0.05, 1)
  const commandK2 = outputs.k2 === true
  const k2 = resolveRelay(commandK2, faults.k2Stuck, faults.k2Refused)
  const loadG = k2 ? nominalPowerW / RATED_V ** 2 : 0
  const loadB = loadG * Math.sqrt(1 - loadPf ** 2) / loadPf
  const circuit = { sourceVoltageV, contactResistanceOhm, probeResistanceOhm, loadG, loadB }

  if (!state.last) {
    state.boardTempC = state.probeTempC = ambientC
    state.thermalCutoutOpen = ambientC >= PROBE_TRIP_C
  }
  // Only release and reassertion can start another pulse. Split a long step
  // exactly at the deadline so no extra electrical energy is deposited.
  const requestedK1 = outputs.k1 === true
  const remainingMs = requestedK1 ? Math.max(0, PROBE_MAX_MS - state.k1RequestMs) : 0
  const coilOnMs = Math.min(remainingMs, dt)
  const k1DuringPulse = resolveRelay(true, faults.k1Stuck, faults.k1Refused)
  const k1AfterPulse = resolveRelay(false, faults.k1Stuck, faults.k1Refused)
  advanceContact(state, circuit, k1DuringPulse, ambientC, coilOnMs)
  advanceContact(state, circuit, k1AfterPulse, ambientC, dt - coilOnMs)
  state.timeMs += dt
  state.k1RequestMs = requestedK1 ? Math.min(PROBE_MAX_MS, state.k1RequestMs + dt) : 0
  const commandK1 = requestedK1 && state.k1RequestMs < PROBE_MAX_MS
  const k1 = commandK1 ? k1DuringPulse : k1AfterPulse
  const probeConnected = k1 === true && !state.thermalCutoutOpen
  const solved = solveCircuit(circuit, probeConnected)
  if (!solved.probeCurrentA) state.probeOnMs = 0
  const powered = sourceVoltageV > 0
  const temperatureC = temperature.override === true ? finite(temperature.temperatureC, state.boardTempC) : state.boardTempC
  // This is the hook's known resistance. A simulated pulse has separate quality
  // flags so an injected parameter cannot be confused with a completed test.
  const valid = powered && meterOnline && measurement.valid !== false
  const stable = valid && commandK1 && probeConnected && !faults.k1Stuck && state.probeOnMs >= PROBE_SETTLE_MS
  const impedanceOhm = valid ? contactResistanceOhm : undefined
  const physical = {
    model: SIMULATION_MODEL_VERSION,
    sourceVoltageV, contactResistanceOhm, probeResistanceOhm, ambientC,
    ...solved,
    boardTempC: state.boardTempC,
    probeTempC: state.probeTempC,
    thermalCutoutOpen: state.thermalCutoutOpen,
    probeOnMs: state.probeOnMs,
    energyWh: state.energyWh,
    probeEnergyWh: state.probeEnergyWh,
    contactEnergyWh: state.contactEnergyWh,
    sourceEnergyWh: state.energyWh + state.contactEnergyWh,
    meterOnline, temperatureOnline, serialOnline,
    topology: {
      inputToMeter: powered,
      meterToK2: powered,
      loadBranch: powered && k2 === true,
      probeBranch: powered && probeConnected,
      neutralReturn: solved.totalCurrentA > 0,
    },
    relays: {
      k1: { requested: requestedK1, command: commandK1, effective: k1, stuck: Boolean(faults.k1Stuck), refused: Boolean(faults.k1Refused) },
      k2: { command: commandK2, effective: k2, stuck: Boolean(faults.k2Stuck), refused: Boolean(faults.k2Refused) },
    },
    warnings: [
      k1 === undefined && 'K1 粘连/拒动故障冲突',
      k2 === undefined && 'K2 粘连/拒动故障冲突',
      !meterOnline && 'HLW8032 数据链路无效',
      !temperatureOnline && 'NTA8A01 温度链路无效',
      !serialOnline && 'USART2 通信异常',
      state.thermalCutoutOpen && 'KSD9700 已断开，探测支路停止导通',
      !commandK1 && k1 === true && 'K1 线圈已释放，触点仍闭合',
      !commandK2 && k2 === true && 'K2 线圈已释放，触点仍闭合',
    ].filter(Boolean),
  }
  state.last = {
    values: {
      voltageV: meterOnline ? solved.voltageV : undefined,
      currentA: meterOnline ? solved.totalCurrentA : undefined,
      powerW: meterOnline ? solved.activePowerW : undefined,
      powerFactor: meterOnline ? solved.powerFactor : undefined,
      temperatureC: temperatureOnline ? temperatureC : undefined,
      impedanceOhm,
    },
    meterOnline, temperatureOnline, serialOnline,
    measurement: { valid, stable, impedanceOhm, probeOnMs: state.probeOnMs, source: 'simulator-hook' },
    physical,
  }
  return state
}

export function getPhysicalSnapshot(state) {
  return state?.last ?? { values: {}, measurement: { valid: false }, physical: {} }
}
