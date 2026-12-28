import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const gold = 0xe8ae54
export const steel = 0xbac8d3
export const ink = 0x203347
export const silk = 0xe9f5fc
export const top = .22 // component side of each PCB
export const up = [0, 1, 0]
export const left = [-1, 0, 0]
export const right = [1, 0, 0]
export const back = [0, 0, -1]

export function solid(root, geometry, color, x, y, z, metalness = 0) {
  const material = new THREE.MeshStandardMaterial({ color, metalness, roughness: metalness ? .34 : .56 })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  root.add(mesh)
  return mesh
}

export function box(root, color, x, y, z, w, h, d, bevel = 0, metalness = 0) {
  const shape = bevel ? new RoundedBoxGeometry(w, h, d, 2, bevel) : new THREE.BoxGeometry(w, h, d)
  return solid(root, shape, color, x, y, z, metalness)
}

export function cylinder(root, color, x, y, z, r, h, metalness = 0, segments = 20) {
  return solid(root, new THREE.CylinderGeometry(r, r, h, segments), color, x, y, z, metalness)
}

export function offset(point, axis, len) {
  return point.map((v, i) => v + axis[i] * len)
}

export function shaft(root, color, point, axis, start, end, radius, metal = 0, segments = 16) {
  const center = offset(point, axis, (start + end) / 2)
  const mesh = cylinder(root, color, ...center, radius, end - start, metal, segments)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(...up), new THREE.Vector3(...axis))
  return mesh
}

// Keep legends on the actual surface, including when the camera is rotated.
export function print(root, text, color, x, y, z, w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const context = canvas.getContext('2d')
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#' + color.toString(16).padStart(6, '0')
  context.font = '700 58px Segoe UI, Microsoft YaHei, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, 256, 64, 500)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(x, y + .004, z)
  mesh.userData.legend = text
  root.add(mesh)
  return mesh
}

// Pack the small silkscreen legends into one texture and one draw call.
function lettering(labels) {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  const rows = Math.ceil(labels.length / 8)
  canvas.height = rows * 64
  const ctx = canvas.getContext('2d')
  ctx.font = 'bold 50px Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'white'
  labels.forEach(({ geometry, userData }, i) => {
    const col = i % 8
    const row = Math.floor(i / 8)
    const text = userData.legend
    ctx.fillText(text, col * 256 + 128, row * 64 + 34, 246)
    const span = Math.min(1, (ctx.measureText(text).width + 10) / 256)
    const uv = geometry.getAttribute('uv')
    for (let j = 0; j < uv.count; j++) {
      uv.setXY(j, (col + .5 + (uv.getX(j) - .5) * span) / 8, 1 - (row + 1 - uv.getY(j)) / rows)
    }
  })
  const map = new THREE.CanvasTexture(canvas)
  map.anisotropy = 4
  return new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false })
}

// Merge fixed parts by finish. Keep the state-dependent lights and wire jackets separate.
export function bakeParts(parts) {
  parts.updateMatrixWorld(true)
  const sets = new Map()
  parts.traverse(mesh => {
    if (!mesh.isMesh) return
    const key = mesh.userData.legend ? 'ink' : mesh.material.metalness || 0
    if (!sets.has(key)) sets.set(key, [])
    sets.get(key).push(mesh)
  })
  const result = new THREE.Group()
  for (const [key, meshes] of sets) {
    const material = key === 'ink' ? lettering(meshes)
      : new THREE.MeshStandardMaterial({ vertexColors: true, metalness: key, roughness: key ? .34 : .56 })
    const pieces = meshes.map(mesh => {
      const g = mesh.geometry
      if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i))
      g.applyMatrix4(mesh.matrixWorld)
      const rgb = new Float32Array(g.attributes.position.count * 3)
      for (let i = 0; i < rgb.length; i += 3) mesh.material.color.toArray(rgb, i)
      g.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
      mesh.material.dispose()
      return g
    })
    const mesh = new THREE.Mesh(mergeGeometries(pieces), material)
    mesh.castShadow = mesh.receiveShadow = key !== 'ink'
    result.add(mesh)
    pieces.forEach(piece => piece.dispose())
  }
  return result
}

export function screw(root, x, y, z, r = .06) {
  cylinder(root, ink, x, y, z, r * 1.18, .014)
  cylinder(root, steel, x, y + .011, z, r, .023, .65)
  for (const angle of [.24, .24 + Math.PI / 2]) {
    box(root, 0x465363, x, y + .023, z, r * 1.55, .003, r * .28).rotation.y = angle + x + z
  }
}

export function pcb(root, color, x, z, w, d, inset = .11) {
  box(root, color, x, top - .039, z, w, .078, d, .022)
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
    const px = x + dx * (w / 2 - inset)
    const pz = z + dz * (d / 2 - inset)
    cylinder(root, gold, px, .075, pz, .068, .15, .65, 6)
    cylinder(root, gold, px, top, pz, .075, .009, .65)
    screw(root, px, top + .008, pz, .052)
  }
}

export function chip(root, x, z, width, count, pitch = .091) {
  const length = count * pitch + .03
  box(root, 0x1c2734, x, top + .065, z, width, .103, length, .016)
  cylinder(root, 0x647586, x - width / 2 + .044, top + .117, z - length / 2 + .044, .019, .003)
  for (const side of [-1, 1]) for (let i = 0; i < count; i++) {
    const pz = z + (i - (count - 1) / 2) * pitch
    const px = x + side * width / 2
    box(root, steel, px + side * .061, top + .011, pz, .08, .022, .047, 0, .65)
    box(root, steel, px + side * .022, top + .044, pz, .025, .083, .037, 0, .65).rotation.z = side * .48
  }
}

export function smd(root, x, z, color = 0xa08967, w = .14) {
  box(root, steel, x, top + .018, z, w, .035, .068, 0, .65)
  box(root, color, x, top + .022, z, w * .61, .043, .071)
}
