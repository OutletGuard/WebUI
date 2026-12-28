import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceSimulation } from '../src/simulationController.js'
import { DEFAULT_DEVICE_HOOK_VALUES, mergeDeviceHookValues } from '../src/deviceHooks.js'
import { DEFAULT_DEVICE_CONFIG } from '../src/healthAlgorithm.js'

const input = patch => mergeDeviceHookValues(DEFAULT_DEVICE_HOOK_VALUES, patch)
const run = (previous, patch, dt = 0, clearTrip = false, config = DEFAULT_DEVICE_CONFIG) =>
  advanceSimulation(previous, input(patch), config, dt, clearTrip)

test('null previous state produces the complete shared board snapshot and leaves hooks untouched', () => {
  const hooks = input({ meter: { override: true, readVoltageV: 219.5, readCurrentA: 1.25, readPowerW: 250 } })
  const original = structuredClone(hooks)
  const state = advanceSimulation(null, hooks, DEFAULT_DEVICE_CONFIG, 0)
  assert.deepEqual(hooks, original)
  assert.equal(state.board.source, 'simulator-hook')
  assert.equal(state.board.values.voltageV, 219.5)
  assert.equal(state.board.values.currentA, 1.25)
  assert.ok(state.board.physical)
  assert.equal(state.board.physical.relays.k2.effective, true)
  assert.equal(state.board.outputs.k2, true)
  assert.equal(state.tripReason, '')
})

test('a protection trip latches, commands both relays off, and preserves a welded K2 contact', () => {
  const state = run(null, {
    outputs: { k1: true, k2: true },
    measurement: { impedanceOhm: 1.1 },
    faults: { k2Stuck: true },
  }, 100)
  assert.equal(state.tripReason, '阻抗增量达到严重等级')
  assert.equal(state.assessment.tripRequested, true)
  assert.equal(state.board.outputs.k1, false)
  assert.equal(state.board.outputs.k2, false)
  assert.equal(state.board.outputs.ledRed, true)
  assert.equal(state.board.outputs.buzzer, true)
  assert.equal(state.board.physical.relays.k2.command, false)
  assert.equal(state.board.physical.relays.k2.effective, true)
})

test('clearTrip is rejected while its trip cause remains and clears into an off state after recovery', () => {
  const tripped = run(null, { meter: { powerW: 2300 }, outputs: { k2: true } }, 100)
  assert.equal(tripped.tripReason, '功率达到断电阈值')
  const stillOverPower = run(tripped, { meter: { powerW: 2300 }, outputs: { k2: true } }, 0, true)
  assert.equal(stillOverPower.tripReason, tripped.tripReason)
  assert.equal(stillOverPower.board.outputs.k2, false)
  const recovered = run(stillOverPower, {
    meter: { powerW: 400 }, outputs: { k1: false, k2: true },
  }, 0, true)
  assert.equal(recovered.tripReason, '')
  assert.equal(recovered.board.outputs.k1, false)
  assert.equal(recovered.board.outputs.k2, false)
})

test('meter loss trips safely; link diagnostics and temperature faults alone do not invent a relay trip', () => {
  const lost = run(null, { meter: { online: false }, outputs: { k2: true } }, 10)
  assert.equal(lost.tripReason, '电量计离线或数据无效')
  assert.equal(lost.board.outputs.k2, false)
  const serial = run(null, { faults: { serialError: true } }, 100)
  assert.equal(serial.tripReason, '')
  const temperatureSensorFault = run(null, { temperature: { probeOpen: true } }, 100)
  assert.equal(temperatureSensorFault.tripReason, '')
})

test('high power and temperature with normal resistance show a load warning, not ageing', () => {
  const state = run(null, {
    meter: { powerW: 2050 },
    temperature: { override: true, temperatureC: 66 },
    measurement: { impedanceOhm: 0.2 },
  }, 0)
  assert.equal(state.tripReason, '')
  assert.equal(state.assessment.health, 'healthy')
  assert.equal(state.assessment.operating, 'high_load')
  assert.equal(state.board.outputs.ledYellow, true)
})

test('a low-load temperature alarm needs abnormal impedance to raise ageing health', () => {
  const ordinaryResistance = run(null, {
    meter: { powerW: 150 },
    temperature: { override: true, temperatureC: 66 },
    measurement: { impedanceOhm: 0.2 },
  }, 0)
  assert.equal(ordinaryResistance.assessment.health, 'healthy')
  const abnormalResistance = run(null, {
    meter: { powerW: 150 },
    temperature: { override: true, temperatureC: 66 },
    measurement: { impedanceOhm: 0.45 },
  }, 0)
  assert.equal(abnormalResistance.assessment.health, 'degraded')
  assert.equal(abnormalResistance.assessment.operating, 'thermal_risk')
})

test('temperature and supply cutouts latch and reject clearing until the reading is safe', () => {
  const hot = run(null, { temperature: { override: true, temperatureC: 85 } }, 0)
  assert.equal(hot.tripReason, '温度达到断电阈值')
  const hotAgain = run(hot, { temperature: { override: true, temperatureC: 85 } }, 0, true)
  assert.equal(hotAgain.tripReason, hot.tripReason)
  const cool = run(hotAgain, { temperature: { override: true, temperatureC: 40 }, outputs: { k2: true } }, 0, true)
  assert.equal(cool.tripReason, '')
  assert.equal(cool.board.outputs.k2, false)

  const lowVoltage = run(null, { meter: { voltageV: 50 } }, 0)
  assert.equal(lowVoltage.tripReason, '供电电压异常')
})

test('K1 pulse estimates contact resistance from pre-pulse and stable energized readings', () => {
  const state = run(null, { outputs: { k1: true, k2: false } }, 800)
  assert.equal(state.pulse.status, 'success')
  assert.equal(state.pulse.valid, true)
  assert.equal(state.pulse.before.powerW, 0)
  assert.ok(state.pulse.after.powerW > state.pulse.before.powerW)
  assert.ok(Math.abs(state.pulse.impedanceOhm - 0.18) < 0.01)
  assert.equal(state.core.k1RequestMs, 800)
  assert.equal(state.board.outputs.k1, false)
})

test('K1 refusal, weld, abnormal meter power, and early pulse release keep visible failed results', () => {
  const refused = run(null, { outputs: { k1: true, k2: false }, faults: { k1Refused: true } }, 800)
  assert.equal(refused.pulse.status, 'failed')
  assert.match(refused.pulse.reason, /拒动/)

  const welded = run(null, { outputs: { k1: true, k2: false }, faults: { k1Stuck: true } }, 300)
  assert.equal(welded.pulse.status, 'failed')
  assert.match(welded.pulse.reason, /粘连/)

  const unreasonable = run(null, {
    outputs: { k1: true, k2: false }, meter: { override: true, readPowerW: 1800 },
  }, 800)
  assert.equal(unreasonable.pulse.status, 'failed')
  assert.match(unreasonable.pulse.reason, /阶跃不合理/)

  const partial = run(null, { outputs: { k1: true, k2: false } }, 400)
  const released = run(partial, { outputs: { k1: false, k2: false } }, 0)
  assert.equal(released.pulse.status, 'failed')
  assert.match(released.pulse.reason, /提前终止/)
})

test('failed or completed pulses remain available until a later pulse begins', () => {
  const done = run(null, { outputs: { k1: true, k2: false } }, 800)
  const stillDone = run(done, { outputs: { k1: false, k2: false } }, 0)
  assert.equal(stillDone.pulse.status, 'success')
})
