import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createPhysicalSimulation, getPhysicalSnapshot, resolveRelay, stepPhysicalSimulation,
  PROBE_MAX_MS, PROBE_SETTLE_MS, PROBE_RESET_C, PROBE_TRIP_C,
} from '../src/simulationCore.js'

function near(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected}`)
}

const normal = {
  meter: { online: true, voltageV: 230, powerW: 460, powerFactor: 1 },
  temperature: { online: true, temperatureC: 30 },
  measurement: { impedanceOhm: 0.18, valid: true },
  outputs: { k1: false, k2: true },
  faults: {},
}

const ideal = { ...normal, measurement: { impedanceOhm: 0 } }
const isolatedProbe = { ...ideal, outputs: { k1: true, k2: false } }
const off = { ...normal, outputs: { k1: false, k2: false } }

test('physical model computes a connected load branch and contact loss', () => {
  const result = stepPhysicalSimulation(createPhysicalSimulation(), normal, 1000)
  assert.equal(result.last.physical.topology.loadBranch, true)
  assert.ok(result.last.values.currentA > 1.9)
  assert.ok(result.last.values.powerW > 450)
  assert.ok(result.last.physical.contactLossW > 0)
})

test('K2 open removes load power while K1 adds probe branch power', () => {
  const result = stepPhysicalSimulation(createPhysicalSimulation(), {
    ...normal, outputs: { k1: true, k2: false },
  }, 500)
  assert.equal(result.last.physical.loadPowerW, 0)
  near(result.last.physical.probePowerW, (230 / 1000.18) ** 2 * 1000)
  assert.equal(result.last.physical.topology.probeBranch, true)
})

test('relay faults change the effective circuit instead of only changing labels', () => {
  assert.equal(resolveRelay(false, true, false), true)
  assert.equal(resolveRelay(true, false, true), false)
  const refused = stepPhysicalSimulation(createPhysicalSimulation(), {
    ...normal, outputs: { k1: false, k2: true }, faults: { k2Refused: true },
  }, 1000)
  assert.equal(refused.last.physical.loadPowerW, 0)
  assert.equal(refused.last.physical.relays.k2.effective, false)
})

test('probe measurement becomes stable during the bounded K1 pulse', () => {
  const first = stepPhysicalSimulation(createPhysicalSimulation(), { ...normal, outputs: { k1: true, k2: true } }, PROBE_SETTLE_MS)
  assert.equal(first.last.measurement.stable, true)
  assert.equal(first.last.measurement.valid, true)
  assert.equal(first.last.measurement.impedanceOhm, 0.18)
})

test('thermal model increases board temperature with contact loss and cools at idle', () => {
  let state = createPhysicalSimulation()
  for (let i = 0; i < 120; i += 1) state = stepPhysicalSimulation(state, normal, 1000)
  const hot = state.last.physical.boardTempC
  state = stepPhysicalSimulation(state, { ...normal, outputs: { k1: false, k2: false } }, 1000)
  assert.ok(hot > 26)
  assert.ok(state.last.physical.boardTempC < hot)
})

test('nominal 230 V constant-impedance load follows voltage squared and K2 isolates it', () => {
  const rated = stepPhysicalSimulation(undefined, ideal, 1000)
  near(rated.last.values.currentA, 2)
  near(rated.last.values.powerW, 460)
  const low = stepPhysicalSimulation(rated, { ...ideal, meter: { ...ideal.meter, voltageV: 115 } }, 1000)
  near(low.last.values.powerW, 115)
  near(low.energyWh, (460 + 115) / 3600)
  const idle = stepPhysicalSimulation(low, off, 1000)
  near(idle.last.values.voltageV, 230)
  near(idle.last.values.currentA, 0)
  near(idle.last.values.powerW, 0)
  near(idle.energyWh, low.energyWh)
  assert.equal(idle.last.physical.topology.neutralReturn, false)
})

test('mixed PF branches combine as phasors and conserve source power', () => {
  const input = {
    ...normal, meter: { ...normal.meter, powerFactor: 0.8 },
    outputs: { k1: true, k2: true }, measurement: { impedanceOhm: 1.5 },
  }
  const p = stepPhysicalSimulation(undefined, input, 300).last.physical
  assert.ok(p.totalCurrentA < p.branchCurrentA + p.probeCurrentA)
  assert.ok(p.powerFactor > 0.8 && p.powerFactor < 1)
  near(p.apparentPowerVA, Math.hypot(p.activePowerW, p.reactivePowerVar))
  near(p.sourceVoltageV * p.totalCurrentA, Math.hypot(p.sourcePowerW, p.reactivePowerVar))
  near(p.sourcePowerW, p.loadPowerW + p.probePowerW + p.totalCurrentA ** 2 * 1.5)
  near(p.sourceEnergyWh, p.sourcePowerW * 0.3 / 3600)
})

test('changing contact resistance immediately affects loaded voltage without advancing time', () => {
  const before = stepPhysicalSimulation(undefined, ideal, 200)
  const original = structuredClone(before)
  const after = stepPhysicalSimulation(before, { ...ideal, measurement: { impedanceOhm: 2 } }, 0)
  assert.deepEqual(before, original)
  assert.equal(after.energyWh, before.energyWh)
  assert.equal(after.timeMs, before.timeMs)
  assert.equal(after.boardTempC, before.boardTempC)
  const p = getPhysicalSnapshot(after).physical
  near(p.voltageV, 230 * 115 / (115 + 2))
  near(p.sourceVoltageV - p.voltageV, p.contactDropV)
  near(p.contactLossW, 2 * p.totalCurrentA ** 2)
})

test('K1 settles at 2000 ms, drops at 5000 ms and cannot retrigger while held', () => {
  const probePower = 52.9
  const starting = stepPhysicalSimulation(undefined, isolatedProbe, 1999)
  assert.equal(starting.last.measurement.stable, false)
  const active = stepPhysicalSimulation(starting, isolatedProbe, 1)
  near(active.last.physical.probeCurrentA, 0.23)
  near(active.last.physical.probePowerW, probePower)
  assert.equal(active.last.measurement.stable, true)
  const last = stepPhysicalSimulation(active, isolatedProbe, 2999)
  assert.equal(last.last.measurement.stable, true)
  const released = stepPhysicalSimulation(last, isolatedProbe, 1)
  assert.equal(released.last.physical.relays.k1.requested, true)
  assert.equal(released.last.physical.relays.k1.command, false)
  assert.equal(released.last.physical.relays.k1.effective, false)
  assert.equal(released.last.physical.probePowerW, 0)
  near(released.probeEnergyWh, probePower * 5 / 3600)
  const held = stepPhysicalSimulation(released, isolatedProbe, 5000)
  near(held.probeEnergyWh, released.probeEnergyWh)
  const cleared = stepPhysicalSimulation(held, off, 0)
  const second = stepPhysicalSimulation(cleared, isolatedProbe, 100)
  near(second.probeEnergyWh, probePower * 5.1 / 3600)
})

test('long steps split power, heat and contact feedback at the exact K1 deadline', () => {
  const input = { ...normal, outputs: { k1: true, k2: true } }
  const long = stepPhysicalSimulation(undefined, input, 6000)
  let short
  for (let i = 0; i < 60; i++) short = stepPhysicalSimulation(short, input, 100)
  for (const key of ['probeTempC', 'boardTempC', 'probeEnergyWh', 'contactEnergyWh', 'energyWh']) {
    near(long[key], short[key])
  }
  const on = stepPhysicalSimulation(undefined, input, 0).last.physical
  const idle = stepPhysicalSimulation(undefined, normal, 0).last.physical
  near(long.probeEnergyWh, on.probePowerW * PROBE_MAX_MS / 3600000)
  near(long.energyWh, (on.activePowerW * PROBE_MAX_MS + idle.activePowerW * (6000 - PROBE_MAX_MS)) / 3600000)
  near(long.last.physical.voltageV, idle.voltageV)
})

test('K1 refusal and welding change current independently of coil drive', () => {
  const refused = stepPhysicalSimulation(undefined, { ...isolatedProbe, faults: { k1Refused: true } }, 500)
  assert.equal(refused.last.physical.relays.k1.command, true)
  assert.equal(refused.last.measurement.stable, false)
  assert.equal(refused.probeEnergyWh, 0)
  const welded = stepPhysicalSimulation(undefined, { ...isolatedProbe, faults: { k1Stuck: true } }, PROBE_MAX_MS)
  assert.equal(welded.last.physical.relays.k1.command, false)
  assert.equal(welded.last.physical.relays.k1.effective, true)
  near(welded.probeEnergyWh, 52.9 * PROBE_MAX_MS / 3600000)
  const weldedK2 = stepPhysicalSimulation(undefined, { ...off, faults: { k2Stuck: true } }, 10)
  assert.ok(weldedK2.last.physical.loadPowerW > 0)
  assert.equal(resolveRelay(true, true, true), undefined)
})

test('95 °C KSD9700 cuts current through a welded K1 while K2 still powers the load', () => {
  // Preheat the fixture: at room temperature 52.9 W cannot trip this thermal model.
  const input = { ...ideal, environment: { ambientC: 70 }, faults: { k1Stuck: true } }
  let state = stepPhysicalSimulation(undefined, input, 145000)
  const p = state.last.physical
  assert.equal(p.thermalCutoutOpen, true)
  assert.equal(p.relays.k1.effective, true)
  assert.equal(p.topology.probeBranch, false)
  near(p.probePowerW, 0)
  near(p.activePowerW, 460)
  const power = 52.9
  const tripSec = -130 / 1.8 * Math.log1p(-(PROBE_TRIP_C - 70) * 1.8 / power)
  near(p.probeEnergyWh, power * tripSec / 3600)
  assert.ok(p.probeTempC > PROBE_RESET_C && p.probeTempC < PROBE_TRIP_C)
  state = stepPhysicalSimulation(state, ideal, 30000)
  assert.equal(state.last.physical.thermalCutoutOpen, false)
  assert.ok(state.probeTempC < PROBE_RESET_C)
  near(state.probeEnergyWh, p.probeEnergyWh)
})

test('thermal cutout can interrupt a short pulse, or cycle repeatedly during a persistent weld', () => {
  const pulse = { ...isolatedProbe, environment: { ambientC: 94, probeResistanceOhm: 40 } }
  const trip = stepPhysicalSimulation(undefined, pulse, 500)
  assert.equal(trip.last.physical.probeResistanceOhm, 40)
  assert.equal(trip.last.physical.thermalCutoutOpen, true)
  assert.equal(trip.last.physical.relays.k1.command, true)
  assert.equal(trip.last.measurement.stable, false)
  assert.ok(trip.probeEnergyWh < 230 ** 2 / 40 * 0.5 / 3600)
  const input = { ...normal, environment: { probeResistanceOhm: 40 }, faults: { k1Stuck: true } }
  const long = stepPhysicalSimulation(undefined, input, 120000)
  let short
  for (let i = 0; i < 1200; i++) short = stepPhysicalSimulation(short, input, 100)
  assert.equal(long.thermalCutoutOpen, short.thermalCutoutOpen)
  for (const key of ['probeTempC', 'boardTempC', 'probeEnergyWh', 'contactEnergyWh', 'energyWh']) {
    near(long[key], short[key])
  }
})

test('sensor overrides and transport faults do not change heat or power flow', () => {
  const base = stepPhysicalSimulation(undefined, normal, 1000)
  const failed = stepPhysicalSimulation(undefined, {
    ...normal, meter: { ...normal.meter, stale: true }, faults: { serialError: true },
    temperature: { override: true, temperatureC: 98 },
  }, 1000)
  assert.equal(failed.last.values.temperatureC, 98)
  assert.equal(failed.last.values.powerW, undefined)
  assert.equal(failed.last.values.impedanceOhm, undefined)
  assert.equal(failed.last.serialOnline, false)
  near(failed.energyWh, base.energyWh)
  near(failed.boardTempC, base.boardTempC)
  const disconnected = stepPhysicalSimulation(undefined, {
    ...normal, faults: { serialError: true }, temperature: { override: true, temperatureC: 98, probeOpen: true },
  }, 1000)
  assert.equal(disconnected.last.temperatureOnline, false)
  assert.equal(disconnected.last.values.temperatureC, undefined)
  assert.equal(disconnected.last.values.powerW, base.last.values.powerW)
})

test('loss of supply prevents both branches from drawing energy or reporting a stable probe', () => {
  const result = stepPhysicalSimulation(undefined, {
    ...normal, outputs: { k1: true, k2: true }, meter: { ...normal.meter, voltageV: 0 },
  }, 400)
  assert.equal(result.last.measurement.valid, false)
  assert.equal(result.last.measurement.stable, false)
  assert.equal(result.energyWh, 0)
  assert.equal(result.last.physical.topology.probeBranch, false)
  assert.equal(result.last.physical.topology.loadBranch, false)
})
