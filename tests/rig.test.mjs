import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Group, OrthographicCamera, Vector3 } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { cableCurve, cableGeometry, port } from '../src/rig/connectors.js'
import { addMains } from '../src/rig/mains.js'
import { addControl } from '../src/rig/control.js'
import { connectLowVoltage } from '../src/rig/auxiliary.js'
import { currentPaths, mainsHarness } from '../src/rig/wiring.js'
import { stepPhysicalSimulation } from '../src/simulationCore.js'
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

// Build the real terminal positions in Node. Only silkscreen printing needs a canvas.
function rigWires() {
  const root = new Group()
  const pins = {}
  const previous = globalThis.document
  globalThis.document = { createElement: () => ({ getContext: () => ({ clearRect() {}, fillText() {} }) }) }
  try {
    addMains(root, pins, {})
    addControl(root, pins, {})
  } finally {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  }
  const { wires, junctions } = mainsHarness(pins)
  const auxiliary = []
  connectLowVoltage(root, {}, pins, (_, __, name, start, end, guides, color, key, radius) => {
    auxiliary.push({ name, start, end, guides, radius })
  })
  return { pins, wires, junctions, auxiliary }
}

test('the probe and outlet share a fused input and an I+ collector, with no bypass around the meter', () => {
  const { pins, wires, junctions } = rigWires()
  const adjacent = name => wires.flatMap(({ from, to }) =>
    from === name ? [to] : to === name ? [from] : []).sort()
  for (const [name, joint] of Object.entries(junctions)) {
    assert.equal(adjacent(name).length, 3, name)
    assert.ok(wires.some(w => w.start === joint || w.end === joint))
  }
  for (const name of Object.keys(pins).filter(name => /^(J[12]|F1|K[12]|TH1|R[12])\.|^(HLW|PS1)\.(L|N|I\+)$/.test(name))) {
    assert.equal(adjacent(name).length, 1, name)
  }
  assert.deepEqual(adjacent('split'), ['K1.COM', 'K2.COM', 'fused'])
  assert.deepEqual(adjacent('fused'), ['F1.out', 'sense', 'split'])
  assert.deepEqual(adjacent('K1.NO'), ['TH1.in'])
  assert.deepEqual(adjacent('K2.NO'), ['J2.L'])
  assert.deepEqual(adjacent('TH1.out'), ['R1.in'])
  assert.deepEqual(adjacent('R1.out'), ['return'])
  assert.ok(!pins['R2.in'] && !pins['R2.out'])
  assert.deepEqual(adjacent('return'), ['J2.N', 'R1.out', 'psReturn'])
  assert.deepEqual(adjacent('psReturn'), ['HLW.I+', 'PS1.N', 'return'])
  assert.deepEqual(adjacent('HLW.N'), ['J1.N'])
  assert.deepEqual(adjacent('J1.PE'), ['J2.PE'])
  assert.deepEqual(adjacent('sense'), ['HLW.L', 'PS1.L', 'fused'])
})

test('cable bends have finite vertices and unrelated wires clear the mains crossovers', () => {
  const { wires, auxiliary } = rigWires()
  const routes = [...wires, ...auxiliary].map(w => {
    const name = w.name ?? w.from + '-' + w.to
    assert.ok(w.start && w.end, name)
    const curve = cableCurve(w.start, w.end, w.guides)
    const geometry = cableGeometry(curve, w.radius)
    assert.ok(geometry.attributes.position.array.every(Number.isFinite), name)
    geometry.dispose()
    const count = Math.ceil(curve.getLength() / .025)
    const points = Array.from({ length: count + 1 }, (_, i) => curve.getPoint(i / count))
    return { ...w, name, points }
  })
  for (const [i, a] of routes.slice(0, wires.length).entries()) {
    for (const b of routes.slice(i + 1)) {
      if ([a.start, a.end].some(p => p === b.start || p === b.end)) continue
      const minDistanceSq = (a.radius + b.radius + .015) ** 2
      const collision = a.points.some(p => b.points.some(q => p.distanceToSquared(q) < minDistanceSq))
      assert.equal(collision, false, a.name + ' crosses ' + b.name)
    }
  }
})

test('the animation follows branch currents through no-load, pulse and thermal cutoff', () => {
  const simulate = (outputs, meter = {}, environment = {}) =>
    currentPaths(stepPhysicalSimulation(undefined, { outputs, meter, environment }, 50).last.physical)
  const both = { k1: true, k2: true }
  const off = { k1: false, k2: false, common: false }
  assert.deepEqual(simulate({ k2: true }, { powerW: 0 }), off)
  assert.deepEqual(simulate(both, { voltageV: 0 }), off)
  assert.deepEqual(simulate(both), { ...both, common: true })
  assert.deepEqual(simulate({ k1: true }), { k1: true, k2: false, common: true })
  assert.deepEqual(simulate(both, {}, { ambientC: 100 }), { k1: false, k2: true, common: true })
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
