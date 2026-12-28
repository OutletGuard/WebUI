import * as THREE from 'three'
import { pcb, box, solid, cylinder, shaft, print, smd, chip, steel, silk, gold, ink, top, left, right } from './parts.js'
import { header, bentPin, port } from './connectors.js'
import { addProcessor } from './stm32.js'

// DevEBox STM32G431C, component side, USB at the rear. Pin pitch 2.54 mm.
const rows = [
  ['5V','3V3','GND','PB12','PB13','PB14','PB15','PA8','PA9','PA10','PA11','PA12','PA15','PB3','PB4','PB5','PB6','PB7','PB8','PB9'],
  ['3V3','VDDA','VR+','GND','PB11','PB10','PB2','PB1','PB0','PA7','PA6','PA5','PA4','PA3','PA2','PA1','PA0','PC15','PC14','PC13'],
]

function cpu(root, pins) {
  const x = 3.15
  const z = -.22
  pcb(root, 0x1b415b, x, z, 1.7, 3.2, .121)
  addProcessor(root, x, z, top)
  rows.forEach((row, side) => {
    const dir = side ? 1 : -1
    const used = side ? [0,3,4,5,6,7,8,13,14] : [0,2,9,13,14,15]
    row.forEach((label, index) => {
      const pz = z + (index - 9.5) * .14
      const pin = header(root, x + dir * .76, pz, used.includes(index))
      if (pin) pins['U2.' + (side && label === 'GND' ? 'GND2' : label)] = pin
      print(root, label, silk, x + dir * .603, top + .001, pz, label.length * .035, .059)
    })
  })
}

// The three discrete indicators are mounted outside the MCU module. Both legs,
// the flange and the axial series resistor remain visible from the side.
function indicator(root, pins, lamps, name, z, tint) {
  const x = .103
  const y = .203
  for (const axis of [left, right]) {
    const px = x + axis[0] * .071
    box(root, steel, px, .338, z, .034, .304, .036, 0, .65)
    box(root, steel, px + axis[0] * .077, y, z, .167, .034, .036, 0, .65)
    shaft(root, steel, [px, y, z], axis, .133, .223, .045, .65)
  }
  box(root, 0xa2b8c9, x, .079, z, .27, .158, .218, .03)
  cylinder(root, ink, x, .187, z, .118, .07)
  cylinder(root, ink, x, .396, z, .197, .074)
  cylinder(root, tint, x, .449, z, .177, .046)
  const body = cylinder(root, tint, x, .537, z, .153, .134, 0, 32)
  const dome = solid(root, new THREE.SphereGeometry(.153, 32, 16, 0, 2 * Math.PI, 0, Math.PI / 2), tint, x, .603, z)
  dome.material.roughness = .215
  body.material.dispose()
  body.material = dome.material
  lamps[name] = dome
  const p = [x, y, z]
  shaft(root, steel, p, right, .246, .89, .021, .65)
  shaft(root, 0x87becd, p, right, .357, .799, .076)
  for (const [offset, color] of [[.419,0x399667],[.483,0x6d4037],[.547,0x6d4037],[.714,gold]]) {
    shaft(root, color, p, right, offset, offset + .034, .078)
  }
  shaft(root, ink, p, right, .856, .958, .047)
  shaft(root, ink, p, left, .231, .314, .047)
  pins[name + '.A'] = port([x + .951, y, z], right)
  pins[name + '.K'] = port([x - .308, y, z], left, .047)
}

function buzzer(root, pins, lamps) {
  pcb(root, 0x35617b, 5.784, -1.455, 1.986, 1.017)
  cylinder(root, ink, 6.106, .275, -1.455, .435, .118)
  cylinder(root, 0x192734, 6.106, .506, -1.455, .398, .492, 0, 40)
  cylinder(root, 0x374655, 6.106, .753, -1.455, .37, .033, 0, 40)
  cylinder(root, 0x0d161f, 6.106, .774, -1.455, .117, .022)
  lamps.buzzer = cylinder(root, 0x111a25, 6.106, .787, -1.455, .087, .007)
  print(root, '+', silk, 5.869, .774, -1.455, .105, .117)
  print(root, 'BZ1', silk, 5.35, top, -1.728, .319, .137)
  smd(root, 5.36, -1.515)
  smd(root, 5.36, -1.356, ink)
  smd(root, 5.36, -1.197)
  for (const [i, label] of ['3V3','IO','GND'].entries()) {
    pins['BZ.' + label] = bentPin(root, 4.915, -1.665 + .21 * i, left)
  }
}

function uart(root, pins) {
  pcb(root, 0x427994, 5.569, -.326, 1.604, .814)
  chip(root, 5.537, -.324, .32, 8, .069)
  print(root, 'CH340', silk, 5.54, .339, -.326, .273, .077)
  for (const z of [-.53, -.342, -.154]) smd(root, 5.99, z)
  box(root, steel, 6.428, .338, -.326, .652, .236, .556, .03, .65)
  box(root, ink, 6.755, .337, -.326, .007, .184, .512)
  box(root, 0x50769b, 6.759, .341, -.326, .014, .056, .449)
  for (const z of [-.452, -.2]) box(root, 0x435d72, 6.503, .457, z, .137, .006, .09)
  for (const [i, label] of ['GND','TXD','RXD'].entries()) {
    const z = -.521 + .195 * i
    pins['J3.' + label] = bentPin(root, 4.875, z, left)
    print(root, label, silk, 5.107, top, z, .173, .081)
  }
}

function temperature(root, pins) {
  pcb(root, 0x367bab, 5.712, .941, 1.966, 1.144)
  chip(root, 5.696, .929, .414, 8)
  print(root, 'NTA8A01', silk, 5.69, 1 * top + .119, .935, .371, .079)
  for (const z of [.683, .927, 1.171]) smd(root, 6.151, z)
  for (const [i, label] of ['RXD','TXD','GND','5V'].entries()) {
    const z = .644 + i * .194
    pins['NTA.' + label] = bentPin(root, 4.869, z, left)
    print(root, label, silk, 5.117, top, z, .169, .073)
  }
  box(root, silk, 6.429, .381, .937, .379, .334, .517, .024)
  box(root, 0x7b8e9e, 6.617, .376, .937, .017, .256, .444)
  box(root, 0xd8e3ea, 6.631, .386, .937, .119, .214, .383, .012)
  box(root, silk, 6.462, .556, .937, .22, .061, .214, .009)
  for (let i = 0; i < 2; i++) {
    const z = .849 + i * .175
    shaft(root, ink, [6.679, .387, z], right, 0, .069, .051)
    pins['NTA.P' + i] = port([6.734, .387, z], right, .048)
    pins['NTC.P' + i] = port([5.937, .205, 1.983 + i * .057], right)
  }
  const p = [4.307, .205, 2.012]
  shaft(root, steel, p, right, 0, 1.272, .129, .77, 32)
  shaft(root, ink, p, right, 1.217, 1.514, .132)
  shaft(root, ink, p, right, 1.513, 1.642, .075)
  for (const dx of [.202, 1.039]) {
    box(root, 0x849bad, p[0] + dx, .071, p[2], .109, .142, .336, .018)
    shaft(root, 0x637d8d, p, right, dx - .053, dx + .053, .142, .35)
  }
}

export function addControl(root, pins, lamps) {
  cpu(root, pins)
  indicator(root, pins, lamps, 'ledGreen', -1.126, 0x1ab685)
  indicator(root, pins, lamps, 'ledYellow', -.544, 0xffb335)
  indicator(root, pins, lamps, 'ledRed', .038, 0xe94e57)
  buzzer(root, pins, lamps)
  uart(root, pins)
  temperature(root, pins)
}
