import test from 'node:test'
import assert from 'node:assert/strict'
import { cableCurve, port } from '../src/rig/connectors.js'

test('animated cable paths start and finish at their terminal mouths', () => {
  const start = port([0, .2, 0], [1, 0, 0], .08)
  const end = port([2, .2, 1], [0, 0, -1], .06)
  const path = cableCurve(start, end, [[.8, .48, 0], [.8, .48, .72], [1.8, .48, .72]])
  const expectedStart = [-.009, .2, 0]
  const expectedEnd = [2, .2, 1.009]
  for (const [actual, expected] of [[path.getPointAt(0), expectedStart], [path.getPointAt(1), expectedEnd]]) {
    assert.ok(Math.hypot(actual.x - expected[0], actual.y - expected[1], actual.z - expected[2]) < .00001)
  }
})
