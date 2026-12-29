import { useEffect, useId, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { addMains } from './rig/mains.js'
import { addControl } from './rig/control.js'
import { cableGeometry, cableCurve } from './rig/connectors.js'
import { connectLowVoltage } from './rig/auxiliary.js'
import { currentPaths, mainsHarness } from './rig/wiring.js'
import { rigView } from './rig/view.js'

const pulseSpacing = 1.08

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

function addCable(root, dynamic, name, start, end, guides, color, key, radius = .028, flow = null) {
  if (!start || !end) return
  const material = new THREE.MeshStandardMaterial({ color, roughness: .48, metalness: .06 })
  const curve = cableCurve(start, end, guides)
  const mesh = new THREE.Mesh(cableGeometry(curve, radius), material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.userData = { name, core: ['supply', 'k1', 'k2', 'neutral', 'earth'].includes(key), flow, curve }
  root.add(mesh)
  dynamic.cables.push(mesh)
  if (flow) {
    material.emissive.setHex(key === 'neutral' ? 0x135cba : 0xc83818)
    material.emissiveIntensity = 0
    // Share a pulse phase at junctions, including the second incoming leg
    // at the collector. Distance along the curve sets speed, not wire count.
    const length = curve.getLength()
    const arrival = dynamic.phases.get(end)
    const phase = dynamic.phases.get(start) ?? (arrival === undefined ? 0 : arrival - length)
    dynamic.phases.set(end, (phase + length) % pulseSpacing)
    for (let index = 0; index < Math.ceil(length / pulseSpacing); index += 1) {
      const bead = new THREE.Mesh(
        new THREE.SphereGeometry(.061, 16, 10),
        new THREE.MeshBasicMaterial({ color: 0xffa132, toneMapped: false, transparent: true, opacity: .98 }),
      )
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(.117, 16, 10),
        new THREE.MeshBasicMaterial({ color: 0xffa132, toneMapped: false, transparent: true, opacity: .2, depthWrite: false, blending: THREE.AdditiveBlending }),
      )
      bead.visible = false
      halo.visible = false
      bead.userData = { cable: mesh, offset: index * pulseSpacing, length, phase, halo }
      root.add(bead)
      root.add(halo)
      dynamic.flowBeads.push(bead)
    }
  }
  return mesh
}

function connectAll(root, dynamic, pins) {
  const { junctions, wires } = mainsHarness(pins)
  for (const { from, to, start, end, guides, color, key, radius, flow } of wires) {
    addCable(root, dynamic, from + '-' + to, start, end, guides, color, key, radius, flow)
  }
  for (const { position, color } of Object.values(junctions)) {
    const junction = new THREE.Mesh(
      new THREE.SphereGeometry(.079, 20, 12),
      new THREE.MeshStandardMaterial({ color, roughness: .32, metalness: .18 }),
    )
    junction.position.set(...position)
    junction.castShadow = true
    root.add(junction)
  }
  connectLowVoltage(root, dynamic, pins, addCable)
}

function createScene() {
  const scene = new THREE.Scene()
  lighting(scene)
  makeGround(scene)
  const root = new THREE.Group()
  scene.add(root)
  const pins = {}
  const dynamic = { cables: [], flowBeads: [], phases: new Map(), relayLamps: {}, leds: {}, buzzer: null }
  addMains(root, pins, dynamic.relayLamps)
  addControl(root, pins, dynamic.leds)
  dynamic.buzzer = dynamic.leds.buzzer
  connectAll(root, dynamic, pins)
  return { scene, root, dynamic }
}

function updateScene(dynamic, physical = {}, outputs = {}, coreOnly = false) {
  const k1 = physical?.relays?.k1?.effective === true
  const k2 = physical?.relays?.k2?.effective === true
  const active = currentPaths(physical)
  dynamic.cables.forEach(mesh => {
    mesh.visible = !coreOnly || mesh.userData.core
    const flowing = Boolean(mesh.userData.flow && active[mesh.userData.flow])
    mesh.userData.flowing = flowing
    mesh.material.emissiveIntensity = flowing ? .58 : 0
  })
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

const minHeight = 220

function rigDimensions() {
  return {
    initial: window.innerWidth <= 560 ? 300 : window.innerWidth <= 900 ? 350 : 400,
    max: Math.max(480, window.innerHeight - 80),
  }
}

function useRigHeight() {
  const drag = useRef(null)
  const [{ initial, max }, setDimensions] = useState(rigDimensions)
  const [custom, setCustom] = useState(null)
  const clamp = value => Math.min(max, Math.max(minHeight, Math.round(value)))
  const height = clamp(custom ?? initial)
  useEffect(() => {
    const resize = () => setDimensions(rigDimensions())
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  const start = event => {
    if (!event.isPrimary || event.button !== 0 || drag.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, y: event.pageY, height }
  }
  const move = event => {
    const origin = drag.current
    if (origin?.id !== event.pointerId) return
    setCustom(clamp(origin.height + event.pageY - origin.y))
  }
  const stop = event => {
    if (drag.current?.id === event.pointerId) drag.current = null
  }
  const keyDown = event => {
    const step = event.shiftKey ? 50 : 10
    switch (event.key) {
      case 'ArrowUp': setCustom(clamp(height - step)); break
      case 'ArrowDown': setCustom(clamp(height + step)); break
      case 'Home': setCustom(minHeight); break
      case 'End': setCustom(max); break
      case 'Enter': setCustom(null); break
      default: return
    }
    event.preventDefault()
  }
  return {
    height,
    handle: {
      'aria-valuemin': minHeight, 'aria-valuemax': max,
      'aria-valuenow': height, 'aria-valuetext': height + ' 像素',
      onPointerDown: start, onPointerMove: move, onPointerUp: stop,
      onPointerCancel: stop, onLostPointerCapture: stop,
      onKeyDown: keyDown, onDoubleClick: () => setCustom(null),
    },
  }
}

export function PhysicalRig3D({ physical = {}, outputs = {}, mode = 'simulation' }) {
  const canvasId = useId()
  const { height, handle } = useRigHeight()
  const hostRef = useRef(null)
  const sceneRef = useRef(null)
  const viewRef = useRef(null)
  const [coreOnly, setCoreOnly] = useState(false)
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
    const sceneData = createScene()
    sceneRef.current = sceneData
    const camera = new THREE.OrthographicCamera(-8, 8, 3.2, -3.2, .1, 45)
    sceneData.scene.add(camera)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = .08
    controls.enablePan = false
    controls.minZoom = .66
    controls.maxZoom = 2.4
    controls.zoomToCursor = true
    const view = rigView(controls, new THREE.Box3().setFromObject(sceneData.root))
    viewRef.current = view
    const resize = () => {
      const width = host.clientWidth
      const height = host.clientHeight
      if (!width || !height) return
      view.resize(width, height)
      renderer.setSize(width, height, false)
      renderer.render(sceneData.scene, camera)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()
    let frame = 0
    const animate = () => {
      frame = requestAnimationFrame(animate)
      const distance = performance.now() * .0016
      sceneData.dynamic.flowBeads.forEach(bead => {
        const { cable, phase, length, offset, halo } = bead.userData
        const travel = (distance - phase + pulseSpacing) % pulseSpacing + offset
        const flowing = cable.visible && cable.userData.flowing && travel < length
        bead.visible = halo.visible = flowing
        if (flowing) {
          cable.userData.curve.getPoint(travel / length, bead.position)
          halo.position.copy(bead.position)
        }
      })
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
    if (sceneRef.current) updateScene(sceneRef.current.dynamic, physical, outputs, coreOnly)
  }, [physical, outputs, mode, coreOnly])
  const changeZoom = factor => {
    const view = viewRef.current
    if (!view) return
    view.camera.zoom = Math.min(view.controls.maxZoom, Math.max(view.controls.minZoom, view.camera.zoom * factor))
    view.camera.updateProjectionMatrix()
  }
  return <div className="og-rig-3d" role="group" aria-label="触安 V3.0 三维器件仿真" style={{ height }}>
    <div id={canvasId} className="og-rig-canvas" ref={hostRef} />
    <button type="button" className={`og-rig-core-toggle ${coreOnly ? 'is-active' : ''}`} aria-pressed={coreOnly}
      aria-label={coreOnly ? '显示全部模块接线' : '仅显示核心高压接线'}
      onClick={() => setCoreOnly(value => !value)}>{coreOnly ? '显示全部接线' : '仅看核心高压'}</button>
    <div className="og-rig-tools" aria-label="三维视角控制">
      <button type="button" onClick={() => changeZoom(1.18)} aria-label="放大">+</button>
      <button type="button" onClick={() => changeZoom(.85)} aria-label="缩小">−</button>
      <button type="button" className="og-rig-preset" onClick={() => viewRef.current?.overhead()} aria-label="俯视">俯视</button>
      <button type="button" className="og-rig-preset" onClick={() => viewRef.current?.reset()} aria-label="复位视角">复位</button>
    </div>
    {coreOnly && <span className="og-rig-flow-legend"><i aria-hidden="true" />I+ 回流 · 单支路 R1 {physical.probeResistanceOhm ?? 1000} Ω · 光点表示电流</span>}
    <span className="og-rig-hint">拖拽旋转 · 滚轮缩放 · 拖动底边调高度</span>
    <div className="og-rig-resize" role="separator" tabIndex={0} aria-orientation="horizontal"
      aria-label="调整演示区高度" aria-controls={canvasId}
      title="上下拖动调整高度，双击恢复默认高度" {...handle} />
  </div>
}

export default PhysicalRig3D
