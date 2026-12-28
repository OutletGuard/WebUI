import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { addMains } from './rig/mains.js'
import { addControl } from './rig/control.js'
import { cableGeometry } from './rig/connectors.js'

const COLORS = Object.freeze({
  mainsL: 0xb74747,
  mainsN: 0x3975bd,
  earth: 0x3b8759,
  signal: 0x64798b,
  power: 0x3d9b79,
  active: 0xe5a443,
})

function lighting(scene) {
  scene.background = new THREE.Color(0xf3f7fa)
  scene.fog = new THREE.Fog(0xf3f7fa, 22, 34)
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb7c6d1, 1.8))
  const key = new THREE.DirectionalLight(0xffffff, 3.6)
  key.position.set(-5, 10, 7)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.left = -10
  key.shadow.camera.right = 10
  key.shadow.camera.top = 8
  key.shadow.camera.bottom = -8
  key.shadow.bias = -.00025
  scene.add(key)
  const fill = new THREE.DirectionalLight(0xd9ecff, .75)
  fill.position.set(8, 5, -6)
  scene.add(fill)
}

function makeGround(scene) {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(18, 7), new THREE.ShadowMaterial({ color: 0x526879, opacity: .17 }))
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -.02
  ground.receiveShadow = true
  scene.add(ground)
}

function addCable(root, dynamic, name, start, end, guides, color, key, radius = .028) {
  if (!start || !end) return
  const material = new THREE.MeshStandardMaterial({ color, roughness: .48, metalness: .06 })
  const mesh = new THREE.Mesh(cableGeometry(start, end, guides, radius), material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.userData = { name, baseColor: color, key, material }
  root.add(mesh)
  dynamic.cables.push(mesh)
  return mesh
}

function setColor(mesh, color) {
  mesh.material.color.setHex(color)
  mesh.material.emissive?.setHex(color)
}

function connectStrong(root, dynamic, pins) {
  const { mainsL: L, mainsN: N, earth: PE } = COLORS
  const y = .58
  const guide = (...points) => points.map(([x, z], index) => [x, y + (index === 0 || index === points.length - 1 ? .01 : 0), z])
  addCable(root, dynamic, 'L-in-fuse', pins['J1.L'], pins['F1.in'], guide([-6.05, -.24]), L, 'supply', .036)
  addCable(root, dynamic, 'fuse-K1', pins['F1.out'], pins['K1.COM'], guide([-4.92, -.72], [-3.95, -.72]), L, 'supply', .036)
  addCable(root, dynamic, 'fuse-K2', pins['F1.out'], pins['K2.COM'], guide([-4.8, -.35], [-3.95, -.35]), L, 'supply', .036)
  addCable(root, dynamic, 'fuse-meter-L', pins['F1.out'], pins['HLW.L'], guide([-4.75, -.02], [-.05, .05], [-.05, .83]), L, 'supply', .034)
  addCable(root, dynamic, 'fuse-PS1-L', pins['F1.out'], pins['PS1.L'], guide([-4.55, .32], [-3.73, .32]), L, 'supply', .034)
  addCable(root, dynamic, 'K1-TH1', pins['K1.NO'], pins['TH1.in'], guide([-3.95, -1.52], [-3.95, -1.44]), L, 'k1', .034)
  addCable(root, dynamic, 'TH1-R1', pins['TH1.out'], pins['R1.in'], guide([-4.15, -1.71], [-4.15, -1.8]), L, 'k1', .03)
  addCable(root, dynamic, 'TH1-R2', pins['TH1.out'], pins['R2.in'], guide([-4.15, -1.71], [-4.15, -1.02]), L, 'k1', .03)
  addCable(root, dynamic, 'K2-outlet-L', pins['K2.NO'], pins['J2.L'], guide([-3.8, .08], [-3.8, .97]), L, 'k2', .036)
  addCable(root, dynamic, 'J1-N-meter-N', pins['J1.N'], pins['HLW.N'], guide([-5.9, .05], [-.3, .05], [-.3, .83]), N, 'neutral', .034)
  addCable(root, dynamic, 'J1-PE-outlet-PE', pins['J1.PE'], pins['J2.PE'], guide([-5.9, .4], [-4.05, .4], [-4.05, 1.71]), PE, 'earth', .032)
  addCable(root, dynamic, 'R1-meter-I+', pins['R1.out'], pins['HLW.I+'], guide([-6.68, -1.8], [-6.68, 2.45], [-.52, 2.45], [-.52, .83]), N, 'neutral', .031)
  addCable(root, dynamic, 'R2-meter-I+', pins['R2.out'], pins['HLW.I+'], guide([-6.55, -1.02], [-6.55, 2.23], [-.7, 2.23], [-.7, .83]), N, 'neutral', .031)
  addCable(root, dynamic, 'outlet-N-meter-I+', pins['J2.N'], pins['HLW.I+'], guide([-4.05, 1.34], [-3.72, 1.34], [-3.72, 2.0], [-.9, 2.0], [-.9, .83]), N, 'neutral', .031)
  addCable(root, dynamic, 'PS1-N-meter-I+', pins['PS1.N'], pins['HLW.I+'], guide([-3.72, 1.74], [-3.48, 1.74], [-3.48, 2.28], [-1.1, 2.28], [-1.1, .83]), N, 'neutral', .03)
}

function connectLowVoltage(root, dynamic, pins) {
  const V = COLORS.power
  const S = COLORS.signal
  const y = .72
  const g = (...points) => points.map(([x, z]) => [x, y, z])
  const wire = (name, a, b, points, color = V, key = 'power', radius = .018) => addCable(root, dynamic, name, pins[a], pins[b], g(...points), color, key, radius)
  // Shared rails are intentionally routed along the upper edge of the low-voltage zone.
  wire('5V-meter', 'PS1.5V', 'HLW.5V', [[-1.3, 1.45], [.9, 1.45], [1.15, 1.35]])
  wire('5V-temp', 'PS1.5V', 'NTA.5V', [[-1.25, 1.45], [4.1, 1.45], [4.85, 1.23]])
  wire('5V-relay', 'PS1.5V', 'K.5V', [[-1.25, 1.45], [-1.35, 1.45], [-1.35, -1.5]])
  wire('5V-cpu', 'PS1.5V', 'U2.5V', [[-1.2, 1.45], [1.2, 1.45], [1.2, -1.55], [2.39, -1.55]])
  wire('GND-meter', 'PS1.GND', 'HLW.GND', [[-1.35, 1.68], [1.55, 1.68], [1.55, 1.82]])
  wire('GND-temp', 'PS1.GND', 'NTA.GND', [[-1.45, 1.68], [4.25, 1.68], [4.87, .84]])
  wire('GND-relay', 'PS1.GND', 'K.GND', [[-1.5, 1.68], [-1.62, 1.68], [-1.62, -1.0]])
  wire('GND-cpu', 'PS1.GND', 'U2.GND', [[-1.55, 1.68], [1.75, 1.68], [1.75, 1.6], [2.39, 1.1]])
  wire('GND-buzzer', 'PS1.GND', 'BZ.GND', [[-1.65, 1.68], [5.1, 1.68], [4.87, -1.25]])
  wire('GND-uart', 'PS1.GND', 'J3.GND', [[-1.75, 1.68], [4.5, 1.68], [4.87, -.52]])
  wire('HLW-TX', 'HLW.TX', 'U2.PA10', [[1.15, 1.08], [1.9, 1.08], [1.9, -.28], [2.39, -.28]], S, 'signal', .014)
  wire('NTA-TX', 'NTA.TXD', 'U2.PB11', [[4.87, .84], [4.55, .84], [4.55, -.05], [2.39, -.05]], S, 'signal', .014)
  wire('NTA-RX', 'NTA.RXD', 'U2.PB10', [[4.87, .64], [4.3, .64], [4.3, -.19], [2.39, -.19]], S, 'signal', .014)
  wire('K1-drive', 'K.PB1', 'U2.PB1', [[-1.26, -1.15], [1.7, -1.15], [1.7, .18], [2.39, .18]], S, 'signal', .014)
  wire('K2-drive', 'K.PB2', 'U2.PB2', [[-1.26, -.98], [1.86, -.98], [1.86, .04], [2.39, .04]], S, 'signal', .014)
  wire('Buzzer-IO', 'BZ.IO', 'U2.PB0', [[4.87, -.32], [4.55, -.32], [4.55, .32], [2.39, .32]], S, 'signal', .014)
  wire('UART-RX', 'J3.RXD', 'U2.PA2', [[4.87, -.15], [4.1, -.15], [4.1, .88], [2.39, .88]], S, 'signal', .014)
  wire('UART-TX', 'J3.TXD', 'U2.PA3', [[4.87, -.34], [3.95, -.34], [3.95, .74], [2.39, .74]], S, 'signal', .014)
  for (const [index, name] of ['ledGreen', 'ledYellow', 'ledRed'].entries()) {
    wire(name + '-drive', 'U2.' + ['PB3', 'PB4', 'PB5'][index], name + '.A', [[2.39, .18 + index * .14], [1.55, .18 + index * .14], [1.55, -1.126 + index * .582]], S, 'signal', .014)
    wire(name + '-return', name + '.K', 'U2.GND', [[-.25, -1.126 + index * .582], [-.25, 2.55], [2.1, 2.55], [2.1, 1.1]], V, 'ground', .014)
  }
}

function connectAll(root, dynamic, pins) {
  connectStrong(root, dynamic, pins)
  connectLowVoltage(root, dynamic, pins)
}

function createScene({ physical = {}, outputs = {} }) {
  const scene = new THREE.Scene()
  lighting(scene)
  makeGround(scene)
  const root = new THREE.Group()
  root.rotation.y = -.08
  scene.add(root)
  const pins = {}
  const lamps = {}
  const dynamic = { cables: [], relayLamps: {}, leds: {}, buzzer: null }
  addMains(root, pins, dynamic.relayLamps)
  addControl(root, pins, dynamic.leds)
  dynamic.buzzer = dynamic.leds.buzzer
  connectAll(root, dynamic, pins)
  return { scene, root, dynamic }
}

function updateScene(dynamic, physical = {}, outputs = {}) {
  const k1 = physical?.relays?.k1?.effective === true
  const k2 = physical?.relays?.k2?.effective === true
  const supply = Number(physical?.sourceVoltageV) > 0
  // The wiring colours stay legible in the overview. Only switched mains branches glow
  // when the simulated relay is actually closed.
  const active = { supply, k1, k2, neutral: false, power: false, signal: false, ground: false }
  dynamic.cables.forEach(mesh => setColor(mesh, active[mesh.userData.key] ? COLORS.active : mesh.userData.baseColor))
  const ledNames = ['ledGreen', 'ledYellow', 'ledRed']
  ledNames.forEach((name, index) => {
    const mesh = dynamic.leds[name]
    if (!mesh) return
    const on = outputs?.[name] === true
    const color = on ? mesh.userData.onColor || [0x1ab685, 0xffb335, 0xe94e57][index] : 0x687985
    mesh.material.color.setHex(color)
    mesh.material.emissive?.setHex(on ? color : 0x000000)
    mesh.material.emissiveIntensity = on ? .55 : 0
  })
  Object.entries(dynamic.relayLamps).forEach(([name, mesh]) => {
    const on = name === 'K1' ? k1 : k2
    mesh.material.color.setHex(on ? 0x54e2a0 : 0xa6b3bf)
    mesh.material.emissive?.setHex(on ? 0x54e2a0 : 0x000000)
  })
  if (dynamic.buzzer) {
    const on = outputs?.buzzer === true
    dynamic.buzzer.material.color.setHex(on ? 0xe5a443 : 0x111a25)
  }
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
    renderer.domElement.setAttribute('aria-label', '触安 V3.0 低矮三维器件仿真')
    host.replaceChildren(renderer.domElement)
    const sceneData = createScene({ physical, outputs })
    sceneRef.current = sceneData
    const camera = new THREE.OrthographicCamera(-8, 8, 3.2, -3.2, .1, 45)
    camera.position.set(-.15, 20.5, 6.5)
    camera.lookAt(-.15, 0, .25)
    sceneData.scene.add(camera)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = .08
    controls.enablePan = false
    controls.minZoom = .66
    controls.maxZoom = 2.4
    controls.minPolarAngle = .38
    controls.maxPolarAngle = 1.32
    controls.target.set(-.15, 0, .25)
    controls.update()
    controls.zoomToCursor = true
    viewRef.current = { camera, controls }
    const resize = () => {
      const width = Math.max(320, host.clientWidth)
      const height = Math.max(220, host.clientHeight)
      const aspect = width / height
      const view = 3.0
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
          const mats = Array.isArray(object.material) ? object.material : [object.material]
          mats.forEach(item => { item.map?.dispose(); item.dispose() })
        }
      })
      renderer.dispose()
      controls.dispose()
      sceneRef.current = null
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
    view.camera.position.set(-.15, 20.5, 6.5)
    view.camera.zoom = 1
    view.controls.target.set(-.15, 0, .25)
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
    <span className="og-rig-hint">拖拽旋转 · 滚轮缩放 · 端子与引脚已显示</span>
  </div>
}

export default PhysicalRig3D
