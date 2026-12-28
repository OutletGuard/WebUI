import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

const COLORS = Object.freeze({
  relayBoard: 0x91b8ca,
  relayBody: 0x55768a,
  meterBoard: 0x679d93,
  powerBoard: 0x719e94,
  hostBoard: 0x3d5868,
  ntaBoard: 0x6b9d96,
  socket: 0xdce6ea,
  resistor: 0xb49a6d,
  terminal: 0x52636b,
  cableL: 0xb74747,
  cableN: 0x3975bd,
  cablePe: 0x3b8759,
  cableSignal: 0x64798b,
  cableActive: 0xe5a443,
})

function roundedBox(width, height, depth, radius = 0.04) {
  const shape = new THREE.Shape()
  const x = width / 2
  const z = depth / 2
  const r = Math.min(radius, x * .8, z * .8)
  shape.moveTo(-x + r, -z)
  shape.lineTo(x - r, -z)
  shape.quadraticCurveTo(x, -z, x, -z + r)
  shape.lineTo(x, z - r)
  shape.quadraticCurveTo(x, z, x - r, z)
  shape.lineTo(-x + r, z)
  shape.quadraticCurveTo(-x, z, -x, z - r)
  shape.lineTo(-x, -z + r)
  shape.quadraticCurveTo(-x, -z, -x + r, -z)
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: true, bevelSegments: 2, bevelSize: .025, bevelThickness: .025, curveSegments: 3 })
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, height / 2, 0)
  geometry.computeVertexNormals()
  return geometry
}

function makeMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: .64, metalness: .08, ...options })
}

function box(width, height, depth, color, options = {}) {
  const mesh = new THREE.Mesh(roundedBox(width, height, depth, options.radius ?? .05), makeMaterial(color, options.material))
  mesh.position.set(options.x ?? 0, options.y ?? height / 2, options.z ?? 0)
  return mesh
}

function cylinder(radius, height, color, options = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, options.segments ?? 20), makeMaterial(color, options.material))
  mesh.position.set(options.x ?? 0, options.y ?? height / 2, options.z ?? 0)
  return mesh
}

function makeLabel(text, color = '#405467', scale = [1.05, .24, 1]) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const context = canvas.getContext('2d')
  context.font = '700 44px Segoe UI, Microsoft YaHei, sans-serif'
  context.fillStyle = color
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, 256, 64)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }))
  sprite.scale.set(...scale)
  return sprite
}

function setGroupColor(group, color) {
  group.traverse(object => {
    if (object.material?.color) object.material.color.setHex(color)
  })
}

function makeCable(points, baseColor, radius = .028, active = false, activeKey = '') {
  const group = new THREE.Group()
  group.userData = { baseColor, activeKey }
  const cableMaterial = makeMaterial(active ? COLORS.cableActive : baseColor, { roughness: .55, metalness: .02 })
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = new THREE.Vector3(...points[index])
    const b = new THREE.Vector3(...points[index + 1])
    const direction = b.clone().sub(a)
    const length = direction.length()
    if (!length) continue
    const segment = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 10), cableMaterial)
    segment.position.copy(a).add(b).multiplyScalar(.5)
    segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
    group.add(segment)
  }
  points.forEach(point => {
    const joint = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.03, 10, 8), cableMaterial)
    joint.position.set(...point)
    group.add(joint)
  })
  return group
}

function addLabelledBox(root, text, position, size, color, textColor = '#405467') {
  const [x, z] = position
  const [width, height, depth] = size
  const item = box(width, height, depth, color, { x, y: height / 2, z, radius: Math.min(.08, width / 5, depth / 5) })
  item.castShadow = true
  root.add(item)
  const inset = box(width * .88, .018, depth * .84, 0xdfeaf1, { x, y: height + .018, z, radius: Math.min(.06, width / 6, depth / 6) })
  inset.castShadow = true
  root.add(inset)
  if (width > .55 && depth > .5) {
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const screw = cylinder(.022, .012, 0x7f99a6, { x: x + dx * (width / 2 - .1), y: height + .045, z: z + dz * (depth / 2 - .1), segments: 12, material: { metalness: .55, roughness: .32 } })
      root.add(screw)
    }
  }
  const title = makeLabel(text, textColor, [Math.max(.42, width * .7), .2, 1])
  title.position.set(x, height + .13, z)
  root.add(title)
  return item
}

function createScene({ physical = {}, outputs = {} }) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xf3f6f8)
  scene.fog = new THREE.Fog(0xf3f6f8, 15, 25)
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c5cf, 1.75))
  const key = new THREE.DirectionalLight(0xffffff, 3.0)
  key.position.set(-4, 8, 6)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.left = -8
  key.shadow.camera.right = 8
  key.shadow.camera.top = 8
  key.shadow.camera.bottom = -8
  key.shadow.bias = -.0004
  scene.add(key)
  const fill = new THREE.DirectionalLight(0xdceaff, .8)
  fill.position.set(6, 4, -5)
  fill.intensity = .45
  scene.add(fill)

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(12, 7), new THREE.ShadowMaterial({ color: 0x526979, opacity: .18 }))
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -.015
  ground.receiveShadow = true
  scene.add(ground)

  const root = new THREE.Group()
  root.rotation.y = -.08
  scene.add(root)
  const dynamic = { relayLeds: [], leds: [], halos: [], cables: [] }

  // Strong-current row follows the EDA order: input, fuse, K1/K2, TH1, R1/R2, meter, socket.
  addLabelledBox(root, 'J1 220V IN', [-4.25, .5], [.6, .18, .86], 0xe9e6d8, '#5b6469')
  ;[['L', .36, COLORS.cableL], ['N', .57, COLORS.cableN], ['PE', .78, COLORS.cablePe]].forEach(([text, z, color]) => {
    const terminal = cylinder(.055, .045, color, { x: -4.25, y: .22, z, segments: 14 })
    root.add(terminal)
    const title = makeLabel(text, '#5b6469', [.22, .11, 1])
    title.position.set(-4.25, .34, z)
    root.add(title)
  })
  addLabelledBox(root, 'F1 15A', [-3.55, .5], [.38, .14, .45], 0xe2c678, '#6d572b')
  const relayBoard = addLabelledBox(root, 'K1 / K2', [-2.05, .52], [2.05, .16, 1.45], COLORS.relayBoard, '#fff8f3')
  ;[-2.55, -1.55].forEach((x, index) => {
    const relay = box(.72, .23, .72, COLORS.relayBody, { x, y: .31, z: .52, radius: .05 })
    relay.castShadow = true
    root.add(relay)
    root.add(box(.46, .012, .42, 0x6b9aab, { x, y: .435, z: .52, radius: .02 }))
    const led = cylinder(.045, .025, 0x52666d, { x: x + .25, y: .46, z: .76, segments: 16 })
    root.add(led)
    dynamic.relayLeds.push(led)
    const title = makeLabel(index === 0 ? 'K1 TEST' : 'K2 LOAD', '#e7f0f2', [.5, .12, 1])
    title.position.set(x, .59, .22)
    root.add(title)
  })
  addLabelledBox(root, 'TH1 95°C', [-.55, .52], [.42, .12, .34], 0xe7dfd0, '#685d50')
  ;[.08, .58].forEach((x, index) => {
    const resistor = box(.28, .2, 1.18, COLORS.resistor, { x, y: .1, z: .52, radius: .04 })
    resistor.castShadow = true
    root.add(resistor)
    root.add(cylinder(.065, .05, 0xc6cbd0, { x, y: .23, z: -.02, segments: 12 }))
    root.add(cylinder(.065, .05, 0xc6cbd0, { x, y: .23, z: 1.06, segments: 12 }))
    const title = makeLabel(index === 0 ? 'R1 100Ω' : 'R2 100Ω', '#85551e', [.55, .12, 1])
    title.position.set(x, .46, .52)
    root.add(title)
  })
  addLabelledBox(root, 'HLW8032', [1.75, .52], [1.35, .15, 1.16], COLORS.meterBoard, '#effff8')
  ;[1.35, 1.75, 2.15].forEach((x, index) => {
    root.add(cylinder(.095, .075, 0xb7bbb5, { x, y: .23, z: .91, segments: 16 }))
    const title = makeLabel(['I+', 'N', 'L'][index], '#dbeee5', [.18, .1, 1])
    title.position.set(x, .35, .91)
    root.add(title)
  })
  root.add(box(.42, .03, .36, 0x1d2726, { x: 1.75, y: .24, z: .35, radius: .02 }))
  addLabelledBox(root, 'AC OUT', [3.25, 1.58], [1.05, .17, .88], COLORS.socket, '#5c666a')
  root.add(box(.76, .018, .66, 0xf8f6ef, { x: 3.25, y: .19, z: 1.58, radius: .06 }))
  ;[[-.22, 1.74], [.22, 1.74], [0, 1.55], [-.22, 1.4], [.22, 1.4]].forEach(([x, z]) => root.add(box(.065, .012, .18, 0x363a3b, { x: 3.25 + x, y: .205, z, radius: .01 })))

  // Low-voltage row is physically separated from the strong-current row.
  addLabelledBox(root, 'PS1 5V ISO', [-.15, 2.05], [1.25, .14, .82], COLORS.powerBoard, '#e8fff1')
  root.add(box(.5, .18, .38, 0xd4c49b, { x: -.15, y: .24, z: 2.05, radius: .03 }))
  addLabelledBox(root, 'STM32G431', [3.0, .12], [1.05, .13, 1.7], COLORS.hostBoard, '#e5f3f4')
  root.add(box(.48, .025, .75, 0x253d46, { x: 3.0, y: .18, z: .12, radius: .02 }))
  for (let i = 0; i < 7; i += 1) {
    root.add(box(.04, .025, .08, 0xc18a41, { x: 2.42, y: .17, z: -.57 + i * .19, radius: .01 }))
    root.add(box(.04, .025, .08, 0xc18a41, { x: 3.58, y: .17, z: -.57 + i * .19, radius: .01 }))
  }
  addLabelledBox(root, 'NTA8A01', [2.45, 2.05], [1.0, .13, .7], COLORS.ntaBoard, '#ecfff7')
  const probe = cylinder(.09, .72, 0xb4bdc1, { x: 3.85, y: .36, z: 2.05, segments: 20 })
  probe.rotation.z = Math.PI / 2
  probe.castShadow = true
  root.add(probe)
  const probeLabel = makeLabel('NTC 探头', '#5f6e77', [.7, .15, 1])
  probeLabel.position.set(3.85, .67, 2.05)
  root.add(probeLabel)

  ;['LED G', 'LED Y', 'LED R'].forEach((text, index) => {
    const colors = [0x28b889, 0xe4aa36, 0xd5545e]
    const led = cylinder(.08, .08, 0x78858b, { x: 3.7 + index * .28, y: .08, z: -.86, segments: 18, material: { roughness: .38, metalness: .02 } })
    led.userData.onColor = colors[index]
    led.castShadow = true
    root.add(led)
    dynamic.leds.push(led)
    const halo = new THREE.Mesh(new THREE.SphereGeometry(.15, 16, 12), new THREE.MeshBasicMaterial({ color: colors[index], transparent: true, opacity: 0 }))
    halo.position.set(3.7 + index * .28, .16, -.86)
    root.add(halo)
    dynamic.halos.push(halo)
    const title = makeLabel(text, '#596871', [.5, .13, 1])
    title.position.set(3.7 + index * .28, .32, -.86)
    root.add(title)
  })
  const buzzer = cylinder(.14, .1, 0x252b2f, { x: 4.45, y: .05, z: -.42, segments: 24 })
  buzzer.castShadow = true
  root.add(buzzer)
  root.add(makeLabel('BZ1', '#596871', [.4, .13, 1])).position.set(4.45, .27, -.42)

  const paths = [
    { points: [[-4.25, .27, .36], [-3.75, .27, .36]], color: COLORS.cableL, key: 'supply' },
    { points: [[-3.35, .27, .36], [-3.12, .27, .36], [-3.12, .27, .45], [-3.05, .27, .45]], color: COLORS.cableL, key: 'supply' },
    { points: [[-3.12, .27, .36], [-3.12, .27, .74], [-3.05, .27, .74]], color: COLORS.cableL, key: 'k2' },
    { points: [[-1.05, .27, .45], [-.76, .27, .45]], color: COLORS.cableL, key: 'k1' },
    { points: [[-.34, .27, .45], [-.12, .27, .45], [.08, .27, 1.06]], color: COLORS.cableL, key: 'k1' },
    { points: [[.08, .27, 1.06], [.58, .27, 1.06], [1.05, .27, -.02]], color: COLORS.cableL, key: 'k1' },
    { points: [[.58, .27, 1.06], [.58, .27, -.02], [1.05, .27, -.02]], color: COLORS.cableL, key: 'k1' },
    { points: [[-1.05, .27, .74], [-.85, .27, .74], [-.85, .27, 1.58], [2.72, .27, 1.58]], color: COLORS.cableL, key: 'k2' },
    { points: [[-4.25, .27, .57], [-4.05, .27, .57], [-4.05, .27, 2.52], [-.78, .27, 2.52]], color: COLORS.cableN, key: 'neutral' },
    { points: [[-.78, .27, 2.52], [1.05, .27, 2.52], [1.05, .27, .91]], color: COLORS.cableN, key: 'neutral' },
    { points: [[2.42, .27, 2.52], [2.42, .27, 2.4]], color: COLORS.cableSignal, key: 'signal' },
    { points: [[2.45, .27, 1.7], [2.45, .27, 1.34], [2.55, .27, .95], [2.55, .27, .65]], color: COLORS.cableSignal, key: 'signal' },
    { points: [[2.55, .27, .65], [2.55, .27, .12], [2.42, .27, .12]], color: COLORS.cableSignal, key: 'signal' },
    { points: [[3.58, .27, -.3], [4.0, .27, -.3], [4.0, .27, -.86]], color: COLORS.cableSignal, key: 'signal' },
    { points: [[2.42, .27, -.45], [2.2, .27, -.45], [-2.55, .27, -.1]], color: COLORS.cableSignal, key: 'signal' },
  ]
  paths.forEach(path => {
    const group = makeCable(path.points, path.color, path.key === 'signal' ? .016 : .035, false, path.key)
    root.add(group)
    dynamic.cables.push(group)
  })

  root.scale.setScalar(1.08)
  root.position.x = -.3
  root.position.y = .02
  root.traverse(object => {
    if (object.isMesh) {
      object.castShadow = true
      object.receiveShadow = true
    }
  })
  return { scene, root, dynamic }
}

function updateScene(dynamic, physical = {}, outputs = {}) {
  const k1 = physical?.relays?.k1?.effective === true
  const k2 = physical?.relays?.k2?.effective === true
  const supply = Number(physical?.sourceVoltageV) > 0
  const active = { supply, k1, k2, neutral: supply && (k1 || k2), signal: false }
  dynamic.relayLeds.forEach((mesh, index) => mesh.material.color.setHex(index === 0 && k1 || index === 1 && k2 ? 0x4ee29a : 0x52666d))
  dynamic.leds.forEach((mesh, index) => {
    const on = [outputs?.ledGreen, outputs?.ledYellow, outputs?.ledRed][index] === true
    mesh.material.color.setHex(on ? mesh.userData.onColor : 0x78858b)
    mesh.material.emissive?.setHex(on ? mesh.userData.onColor : 0x000000)
    if (mesh.material.emissiveIntensity !== undefined) mesh.material.emissiveIntensity = on ? .55 : 0
    dynamic.halos[index].material.opacity = on ? .18 : 0
  })
  dynamic.cables.forEach(group => setGroupColor(group, active[group.userData.activeKey] ? COLORS.cableActive : group.userData.baseColor))
}

export function PhysicalRig3D({ physical = {}, outputs = {}, mode = 'simulation' }) {
  const hostRef = useRef(null)
  const sceneRef = useRef(null)
  const viewRef = useRef(null)
  useEffect(() => {
    const host = hostRef.current
    if (!host) return undefined
    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    } catch {
      host.textContent = '当前浏览器不支持三维预览'
      return undefined
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.domElement.setAttribute('aria-label', '触安 V3.0 低矮三维台架仿真')
    host.replaceChildren(renderer.domElement)
    const sceneData = createScene({ physical, outputs })
    sceneRef.current = sceneData
    const camera = new THREE.OrthographicCamera(-5, 5, 2.9, -2.9, .1, 40)
    camera.position.set(6.3, 6.4, 8.8)
    camera.lookAt(-.25, 0, .9)
    sceneData.scene.add(camera)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = .08
    controls.enablePan = false
    controls.minZoom = .72
    controls.maxZoom = 2.3
    controls.minPolarAngle = .35
    controls.maxPolarAngle = 1.35
    controls.target.set(-.25, 0, .9)
    controls.update()
    viewRef.current = { camera, controls }
    const resize = () => {
      const width = Math.max(320, host.clientWidth)
      const height = Math.max(220, host.clientHeight)
      const aspect = width / height
      const view = 2.9
      camera.left = -view * aspect
      camera.right = view * aspect
      camera.top = view
      camera.bottom = -view
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      renderer.render(sceneData.scene, camera)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()
    let frame = 0
    const animate = () => {
      frame = requestAnimationFrame(animate)
      controls.update()
      renderer.render(sceneData.scene, camera)
    }
    animate()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      sceneData.scene.traverse(object => {
        object.geometry?.dispose()
        if (object.material) {
          const materials = Array.isArray(object.material) ? object.material : [object.material]
          materials.forEach(item => { item.map?.dispose(); item.dispose() })
        }
      })
      renderer.dispose()
      sceneRef.current = null
      controls.dispose()
      viewRef.current = null
      host.replaceChildren()
    }
  }, [])
  useEffect(() => {
    if (sceneRef.current) updateScene(sceneRef.current.dynamic, physical, outputs)
  }, [physical, outputs, mode])
  const changeZoom = factor => {
    const view = viewRef.current
    if (!view) return
    view.camera.zoom = Math.min(view.controls.maxZoom, Math.max(view.controls.minZoom, view.camera.zoom * factor))
    view.camera.updateProjectionMatrix()
  }
  const resetView = () => {
    const view = viewRef.current
    if (!view) return
    view.camera.position.set(6.3, 6.4, 8.8)
    view.camera.zoom = 1
    view.controls.target.set(-.25, 0, .9)
    view.controls.update()
    view.camera.updateProjectionMatrix()
  }
  return <div className="og-rig-3d" role="img" aria-label="触安 V3.0 三维器件仿真">
    <div className="og-rig-canvas" ref={hostRef} />
    <div className="og-rig-tools" aria-label="三维视角控制">
      <button type="button" onClick={() => changeZoom(1.18)} aria-label="放大">+</button>
      <button type="button" onClick={() => changeZoom(.85)} aria-label="缩小">−</button>
      <button type="button" onClick={resetView} aria-label="复位视角">复位</button>
    </div>
    <span className="og-rig-hint">拖拽旋转 · 滚轮缩放</span>
  </div>
}

export default PhysicalRig3D
