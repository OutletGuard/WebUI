import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldBoolean, fieldNumber, fieldText, healthGrade, measurementFailure, meterStatus, isNoDropResult, mobileHealthGrade, mobileImpedanceLabel, operatingState, telemetryTemperatureC } from '../src/fieldMapping.js'
import { decodeFrame } from '../src/serialProtocol.js'

test('host telemetry reports signed temperature in tenths of a degree', () => {
  const frame = decodeFrame('@OG1,FFFF,TELEMETRY,VALID=1,METER_OK=1,TEMP_OK=1,METER_ERR=NONE,TEMP_ERR=NONE,V_X100=23195,I_MA=17,P_X10=6,PF_X100=15,T_X10=166,METER_AGE_MS=75,P_AGE_MS=4562,K1=0,K2=0,UTC=1798549360*14B2')
  assert.equal(telemetryTemperatureC(frame.fields), 16.6)
  assert.equal(telemetryTemperatureC({ TEMP_OK: '1', T_X10: '-12', VALID: '0', METER_ERR: 'P_WAIT' }), -1.2)
  assert.equal(telemetryTemperatureC({ T_X10: '0' }), 0)
  assert.equal(telemetryTemperatureC({ TEMP_X10: '222' }), 22.2)
  assert.equal(telemetryTemperatureC({ TEMP: '22.3' }), 22.3)
  assert.equal(telemetryTemperatureC({ TEMPERATURE_C: '22.4' }), 22.4)
})

test('missing and invalid temperature samples stay blank', () => {
  for (const fields of [{}, { T_X10: '-32768' }, { TEMP_OK: '0', T_X10: '166' }, { TEMP_VALID: '0', TEMP: '25' }]) {
    assert.equal(telemetryTemperatureC(fields), undefined)
  }
})

test('mobile contact impedance rounds to the nearest test level, with ties going up', () => {
  for (const [ohms, label] of [
    [0, '≈ 0'], [2.499, '≈ 0'], [2.5, '≈ 5'], [4.457, '≈ 5'], [7.499, '≈ 5'],
    [7.5, '≈ 10'], [10, '≈ 10'], [12.499, '≈ 10'], [12.5, '≈ 15'], [14.872, '≈ 15'], [23, '≈ 15'],
  ]) assert.equal(mobileImpedanceLabel(ohms), label)
})

test('mobile zero level resolves a resistance watch only when normal operation is confirmed', () => {
  const status = { health: healthGrade('WARNING'), operating: operatingState('LOAD_ON'),
    impedanceOhm: 1.080, sensorsReady: true, fault: false }
  assert.equal(mobileHealthGrade(status), 'healthy')
  assert.equal(status.health, 'watch')
  assert.equal(mobileHealthGrade({ ...status, impedanceOhm: 2.499 }), 'healthy')
  for (const patch of [{ impedanceOhm: 2.5 }, { impedanceOhm: undefined }, { sensorsReady: false },
    { operating: 'thermal_risk' }, { operating: 'meter_fault' }, { operating: 'sensor_fault' }]) {
    assert.equal(mobileHealthGrade({ ...status, ...patch }), 'watch')
  }
  assert.equal(mobileHealthGrade({ ...status, fault: true }), 'critical')
  for (const health of ['critical', 'degraded', 'unknown']) {
    assert.equal(mobileHealthGrade({ ...status, health }), health)
  }
})

test('mobile contact impedance never rounds missing or invalid readings to zero', () => {
  for (const invalid of [null, undefined, NaN, Infinity, -0.01, '']) {
    assert.equal(mobileImpedanceLabel(invalid), '—')
  }
})

test('only an explicit no-drop frame with a zero display floor qualifies', () => {
  const fields = { RESULT: 'NO_DROP', R_MOHM: '0', VALID: '0', V1_X100: '23149', V2_X100: '23195' }
  assert.equal(isNoDropResult(fields), true)
  const validZero = { RESULT: 'OK', R_MOHM: '0', METHOD: 'CLAMP_ZERO' }
  assert.equal(isNoDropResult(validZero), false)
  assert.equal(fieldNumber(validZero, ['R_MOHM'], 1000), 0)
  assert.equal(isNoDropResult({ ...fields, VALID: '1' }), false)
  assert.equal(isNoDropResult({ ...fields, RESULT: 'ERROR' }), false)
  assert.equal(isNoDropResult({ ...fields, R_MOHM: '100' }), false)
})

test('measurement diagnostics distinguish no pulse, an unresolved drop and cooldown', () => {
  assert.match(measurementFailure({ NAME: 'BASELINE_TIMEOUT', NP1: '0' }), /K1 未接通.*新功率 0 帧/)
  assert.match(measurementFailure({ NAME: 'MEASURE_NO_VOLTAGE_DROP', V1_X100: '23149', V2_X100: '23149' }), /231\.49 → 231\.49 V/)
  assert.match(measurementFailure({ NAME: 'MEASURE_DROP_TIMEOUT' }), /5 秒内未取得连续 4 帧稳定压降/)
  assert.match(measurementFailure({ CODE: 'PROBE_COOLDOWN' }), /K1 断开满 10 秒/)
})

test('meter status distinguishes pending power, stale power and loss of frames', () => {
  assert.equal(meterStatus(true, 'P_WAIT'), '等待新功率')
  assert.equal(meterStatus(false, 'P_STALE'), '功率更新超时')
  assert.equal(meterStatus(false, 'P_STALE', 'WAIT_METER'), '等待首次功率')
  assert.equal(meterStatus(false, 'P_STALE', 'READY'), '功率更新超时')
  assert.equal(meterStatus(false, 'NO_FRAME'), '通信超时')
  assert.equal(meterStatus(false, 'P_WAIT'), '计量异常')
  assert.equal(meterStatus(true, 'NONE'), '在线')
})

test('numeric aliases use their own scale without scaling a simultaneous direct field', () => {
  assert.equal(fieldNumber({ V: '230.4', V_X100: '23180' }, ['V', 'V_X100'], { V_X100: 100 }), 230.4)
  assert.equal(fieldNumber({ V_X100: '23180' }, ['V', 'V_X100'], { V_X100: 100 }), 231.8)
})

test('field mapping preserves false, zero, and fallback behavior', () => {
  assert.equal(fieldNumber({ VALUE: '0' }, ['VALUE']), 0)
  assert.equal(fieldBoolean({ ENABLED: '0' }, ['ENABLED']), false)
  assert.equal(fieldBoolean({}, ['ENABLED']), undefined)
  assert.equal(fieldText({ NAME: 'ready' }, ['NAME'], 'unknown'), 'ready')
  assert.equal(fieldText({}, ['NAME'], 'unknown'), 'unknown')
})

test('host health and operating enums map into client display states', () => {
  assert.equal(healthGrade('WARNING'), 'watch')
  assert.equal(healthGrade('DANGER'), 'critical')
  assert.equal(operatingState('LOAD_ON'), 'normal_load')
  assert.equal(operatingState('HIGH_LOAD'), 'high_load')
  assert.equal(operatingState('TEMP_RISE'), 'thermal_risk')
})
