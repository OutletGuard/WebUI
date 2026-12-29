import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, OrthographicCamera, Vector3 } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { cableCurve, port } from '../src/rig/connectors.js'
import { rigView } from '../src/rig/view.js'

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

test('overhead view centers the whole rig, keeps the axes level and resets to the oblique view', () => {
  const camera = new OrthographicCamera(-8, 8, 3, -3, .1, 45)
  const controls = new OrbitControls(camera)
  controls.enableDamping = true
  const bounds = new Box3(new Vector3(-7.2, 0, -2.2), new Vector3(6.8, .9, 2.7))
  const view = rigView(controls, bounds)
  const initial = camera.position.clone()
  camera.zoom = 2.4
  controls.target.set(1, 0, 1)
  view.overhead()
  controls.update()
  assert.ok(controls.getPolarAngle() < .000002)
  assert.equal(camera.zoom, 1)
  assert.ok(controls.target.equals(bounds.getCenter(new Vector3())))
  assert.ok(camera.getWorldDirection(new Vector3()).y < -.99999999)
  assert.ok(new Vector3(1, 0, 0).applyQuaternion(camera.quaternion).x > .99999999)
  for (const [width, height] of [[1166, 400], [775, 400], [305, 300]]) {
    view.resize(width, height)
    camera.updateMatrixWorld()
    for (const corner of [bounds.min, bounds.max]) {
      const projected = corner.clone().project(camera)
      assert.ok(Math.abs(projected.x) < 1)
      assert.ok(Math.abs(projected.y) < 1 - 90 / height)
    }
  }
  view.reset()
  assert.ok(camera.position.distanceTo(initial) < 1e-8)
  assert.ok(controls.getPolarAngle() > .5)
  assert.equal(controls.enableDamping, true)
})
