import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldBoolean, fieldNumber, fieldText, healthGrade, operatingState } from '../src/fieldMapping.js'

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
