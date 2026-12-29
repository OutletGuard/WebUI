import * as THREE from 'three'
import { box, cylinder, shaft, offset, screw, print, steel, silk, ink, gold, top, up, right } from './parts.js'

// A port is the mouth of a fitting and the direction a cable must leave it.
// Each wire starts a little inside the fitting, on the same axis as its pin.
export function port(position, axis, straight = .1) {
  return { position, axis, straight }
}

// The opening faces local +X. The metal cage sits behind a three-sided moulding.
export function terminal(root, x, base, z, axis, label, color, occupied = true) {
  const unit = new THREE.Group()
  root.add(unit)
  unit.position.set(x, base, z)
  unit.rotation.y = -Math.atan2(axis[2], axis[0])
  box(unit, color, -.068, .178, 0, .218, .356, .31, .015)
  box(unit, color, .1, .044, 0, .146, .088, .31, .009)
  box(unit, color, .1, .3, 0, .146, .112, .31, .01)
  for (const side of [-1, 1]) {
    box(unit, color, .1, .166, side * .127, .146, .16, .056)
    box(unit, color, -.03, .362, side * .141, .29, .016, .022)
  }
  box(unit, 0x172637, .044, .166, 0, .012, .166, .2)
  box(unit, gold, .094, .101, 0, .098, .024, .187, 0, .65)
  cylinder(unit, 0x173143, -.023, .356, 0, .114, .012)
  screw(unit, -.023, .362, 0, .083)
  box(unit, steel, -.023, -.044, 0, .05, .116, .053, 0, .65)
  print(unit, label, silk, .123, .357, 0, Math.min(.16, label.length * .058), .062).rotation.z = Math.PI / 2
  if (occupied) {
    shaft(unit, steel, [0, .169, 0], right, .074, .222, .049, .65)
    shaft(unit, 0x293f51, [0, .169, 0], right, .195, .278, .069)
    shaft(unit, steel, [0, .169, 0], right, .207, .222, .071, .65)
  }
  return port(offset([x, base + .169, z], axis, .266), axis, .09)
}

export function header(root, x, z, wired, y = top) {
  cylinder(root, gold, x, y, z, .058, .012, .65, 12)
  box(root, ink, x, y + .059, z, .126, .106, .126, .012)
  box(root, gold, x, y + .149, z, .035, .446, .035, 0, .65)
  if (!wired) {
    // A tapered point keeps the unused male pins readable in close-up.
    const tip = cylinder(root, gold, x, y + .377, z, .017, .021, .65, 4)
    tip.rotation.y = Math.PI / 4
    return
  }
  box(root, 0x233344, x, y + .291, z, .123, .272, .123, .009)
  for (const side of [-1, 1]) {
    box(root, 0x0c1a2a, x + side * .062, y + .301, z, .004, .11, .07)
    box(root, gold, x + side * .064, y + .296, z, .004, .067, .043, 0, .65)
  }
  cylinder(root, 0x121e2a, x, y + .428, z, .046, .028)
  return port([x, y + .438, z], up, .07)
}

export function bentPin(root, x, z, axis) {
  const dir = axis[0]
  box(root, gold, x, top + .006, z, .047, .205, .046, 0, .65)
  box(root, gold, x + dir * .103, top + .094, z, .228, .037, .037, 0, .65)
  box(root, ink, x + dir * .072, top + .094, z, .088, .153, .151, .009)
  box(root, 0x243549, x + dir * .291, top + .094, z, .241, .14, .14, .011)
  box(root, gold, x + dir * .29, top + .166, z, .077, .005, .041, 0, .65)
  return port([x + dir * .403, top + .094, z], axis)
}

function roundedPath(points) {
  const path = new THREE.CurvePath()
  let prev = points[0]
  for (let i = 1; i < points.length - 1; i++) {
    const corner = points[i]
    const next = points[i + 1]
    const a = corner.distanceTo(points[i - 1])
    const b = corner.distanceTo(next)
    const r = Math.min(.18, a * .48, b * .48)
    if (r < .0001) continue
    const entry = corner.clone().lerp(points[i - 1], r / a)
    const exit = corner.clone().lerp(next, r / b)
    path.add(new THREE.LineCurve3(prev, entry))
    path.add(new THREE.QuadraticBezierCurve3(entry, corner, exit))
    prev = exit
  }
  path.add(new THREE.LineCurve3(prev, points.at(-1)))
  return path
}

export function cableCurve(start, end, guides) {
  const mouth = p => offset(p.position, p.axis, -.009)
  const exit = p => offset(p.position, p.axis, p.straight)
  const points = []
  for (const xyz of [mouth(start), exit(start), ...guides, exit(end), mouth(end)]) {
    const point = new THREE.Vector3(...xyz)
    const last = points.at(-1)
    if (last && last.distanceTo(point) < .00001) continue
    // Combine straight sections before rounding. A joint has no exit stub.
    if (points.length > 1 && last.clone().sub(points.at(-2)).normalize()
      .dot(point.clone().sub(last).normalize()) > .999999) points.pop()
    points.push(point)
  }
  return roundedPath(points)
}

export function cableGeometry(curve, radius) {
  // Spend the tube rings on the bends, regardless of the length of the
  // straight runs. Keep the underlying curve arc-length based for animation.
  const rings = [{ part: curve.curves[0], t: 0 }]
  for (const part of curve.curves) {
    const count = part.isLineCurve3 ? 1 : 8
    for (let i = 1; i <= count; i++) rings.push({ part, t: i / count })
  }
  const steps = rings.length - 1
  const tube = new THREE.Curve()
  tube.getPointAt = (u, target) => {
    const { part, t } = rings[Math.round(u * steps)]
    return part.getPoint(t, target)
  }
  tube.getTangentAt = (u, target) => {
    const { part, t } = rings[Math.round(u * steps)]
    return part.getTangent(t, target)
  }
  return new THREE.TubeGeometry(tube, steps, radius, 10, false)
}
