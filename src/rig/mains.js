import { box, cylinder, shaft, screw, print, pcb, chip, smd, steel, silk, ink, gold, top, left, right, back } from './parts.js'
import { port, terminal, header, bentPin } from './connectors.js'

const blue = 0x347bbb
const teal = 0x279785
const front = [0, 0, 1]

function input(root, pins) {
  const x = -6.77
  box(root, 0x66889f, x, .059, .08, .56, .118, 1.17, .044)
  for (const [i, label] of ['L', 'N', 'PE'].entries()) {
    const z = -.24 + i * .32
    pins['J1.' + label] = terminal(root, x, .118, z, right, label, [0xb2544b, blue, teal][i])
    shaft(root, ink, [x - .17, .287, z], left, 0, .14, .081)
    shaft(root, steel, [x - .17, .287, z], left, .05, .08, .085, .65)
  }
  print(root, 'J1   AC IN', 0x42627b, x, .006, -.65, .57, .116)
}

function fuse(root, pins) {
  const c = [-5.48, .289, -.24]
  box(root, 0x30465b, c[0], .067, c[2], 1.29, .133, .402, .052)
  shaft(root, 0xf6f3e5, c, right, -.38, .38, .148)
  print(root, 'F1   15 A', 0x4e6171, c[0], .438, c[2], .49, .113)
  for (const axis of [left, right]) {
    const x = c[0] + axis[0] * .46
    shaft(root, steel, c, axis, .341, .585, .169, .65, 28)
    shaft(root, gold, c, axis, .404, .518, .184, .65, 28)
    for (const side of [-1, 1]) {
      box(root, gold, x, .253, c[2] + side * .167, .113, .265, .032, .009, .65)
    }
    shaft(root, steel, c, axis, .582, .701, .05, .65)
    shaft(root, ink, c, axis, .662, .749, .072)
    pins[axis === left ? 'F1.in' : 'F1.out'] = port([c[0] + axis[0] * .739, c[1], c[2]], axis, .054)
  }
}

function outlet(root, pins) {
  const x = -5.82
  const z = 1.78
  box(root, 0x577087, x, .186, z, 1.58, .353, 1.54, .092)
  box(root, 0xabc0d0, x, .381, z, 1.785, .095, 1.68, .044)
  box(root, 0xeef4f8, x, .483, z, 1.8, .179, 1.71, .075)
  box(root, 0xbacdda, x, .575, z, 1.33, .032, 1.439, .016)
  box(root, 0xf8fafb, x, .59, z, 1.305, .044, 1.414, .021)
  for (const [dx, dz, angle] of [[-.28, -.416, 0], [.28, -.416, 0], [0, -.014, 0], [-.306, .376, -.54], [.306, .376, .54]]) {
    box(root, 0x8294a6, x + dx, .612, z + dz, .117, .012, .33, .006).rotation.y = angle
    box(root, 0x1f2d39, x + dx, .619, z + dz, .084, .007, .302).rotation.y = angle
  }
  // Face the load terminals towards the same two buses as the test load.
  pins['J2.L'] = terminal(root, x + .99, .066, z, right, 'L', 0x526d84)
  pins['J2.N'] = terminal(root, x - .99, .066, z, left, 'N', 0x526d84)
  pins['J2.PE'] = terminal(root, x, .066, z - .93, back, 'PE', 0x526d84)
}

function thermalSwitch(root, pins) {
  const x = -4.02
  const z = -1.52
  box(root, 0x384d62, x, .14, z, .404, .28, .425, .065)
  cylinder(root, steel, x, .3, z, .192, .116, .65, 32)
  cylinder(root, 0xe6edf3, x, .357, z, .155, .017, .35)
  print(root, '95°C', ink, x, .368, z, .232, .091)
  shaft(root, steel, [x, .183, z], left, .2, .276, .051, .65)
  shaft(root, steel, [x, .183, z], right, .2, .278, .051, .65)
  pins['TH1.out'] = port([x - .267, .183, z], left, .038)
  pins['TH1.in'] = port([x + .267, .183, z], right, .053)
}

function resistor(root, pins, name, z) {
  const x = -5.82
  const aluminum = 0xe1a14d
  box(root, aluminum, x, .06, z, 1.585, .12, .602, .031, .48)
  box(root, 0xc78236, x, .215, z, 1.54, .323, .433, .06, .48)
  for (const sign of [-1, 1]) {
    for (const dz of [-.24, .24]) screw(root, x + sign * .69, .128, z + dz, .046)
    for (const dz of [.112, .181]) box(root, aluminum, x, .38, z + sign * dz, 1.533, .107, .036, .012, .48)
  }
  print(root, 'RX24   100Ω   100W', 0x54371a, x, .381, z, 1.195, .125)
  for (const axis of [left, right]) {
    const p = [x, .207, z]
    shaft(root, ink, p, axis, .76, .849, .121)
    shaft(root, steel, p, axis, .841, .977, .046, .65)
    shaft(root, 0x304154, p, axis, .938, 1.026, .069)
    pins[name + (axis === left ? '.out' : '.in')] = port([x + axis[0] * 1.018, p[1], z], axis, .033)
  }
}

function relays(root, pins, lamps) {
  pcb(root, 0x355b80, -2.5, -.8, 1.93, 2.23)
  for (const [i, name] of ['K1', 'K2'].entries()) {
    const z = -1.2 + i * .96
    const x = -2.587
    const labels = i ? ['NC', 'COM', 'NO'] : ['NO', 'COM', 'NC']
    labels.forEach((label, j) => {
      const pz = z + .32 * (j - 1)
      const contact = terminal(root, -3.255, top, pz, left, label, blue, label !== 'NC')
      if (label !== 'NC') pins[name + '.' + label] = contact
    })
    box(root, 0x213b56, x, .27, z, .879, .084, .881, .018)
    box(root, 0x387eb8, x, .56, z, .836, .54, .845, .041)
    box(root, 0x5697cb, x, .831, z, .752, .015, .768, .007)
    print(root, name, silk, x, .841, z - .112, .371, .221)
    print(root, i ? 'MAIN' : 'TEST', silk, x, .841, z + .09, .404, .123)
    print(root, '5VDC   16A', 0xe7f7fc, x, .841, z + .253, .47, .071)
    chip(root, -1.99, z, .154, 2)
    smd(root, -1.996, z - .221, ink)
    smd(root, -1.996, z + .21)
    box(root, steel, -1.99, .25, z + .346, .182, .05, .102, .01, .65)
    lamps[name] = box(root, 0xa6b3bf, -1.99, .298, z + .346, .132, .068, .097, .017)
  }
  for (const [i, label] of ['5V', 'PB1', 'PB2', 'GND'].entries()) {
    pins['K.' + label] = bentPin(root, -1.657, -1.508 + i * .175, right)
  }
}

function power(root, pins) {
  pcb(root, 0x357e7f, -2.5, 1.572, 1.99, 1.248)
  pins['PS1.L'] = terminal(root, -3.276, top, 1.386, left, 'L', teal)
  pins['PS1.N'] = terminal(root, -3.276, top, 1.741, left, 'N', teal)
  box(root, ink, -2.46, .455, 1.515, .664, .465, .69, .037)
  box(root, 0xe4b256, -2.46, .485, 1.515, .454, .512, .744, .038)
  print(root, 'PS1', ink, -2.46, .744, 1.423, .298, .133)
  print(root, '5V ISO', ink, -2.46, .744, 1.622, .358, .094)
  for (const [x,z,r,h] of [[-2.954,1.225,.131,.374],[-2.954,1.859,.136,.369],[-1.924,1.336,.158,.462],[-1.925,1.855,.131,.36]]) {
    cylinder(root, 0x254659, x, top + h / 2, z, r, h)
    cylinder(root, steel, x, top + h, z, r * .845, .014, .65)
    for (const a of [-.7, .7]) box(root, 0x687e8e, x, top + h + .008, z, .013, .003, r * 1.36).rotation.y = a
  }
  for (let i = 0; i < 3; i++) smd(root, -2.708 + i * .246, 2.046, ink)
  pins['PS1.5V'] = header(root, -1.627, 1.452, true)
  pins['PS1.GND'] = header(root, -1.627, 1.668, true)
}

function meter(root, pins) {
  pcb(root, 0x347f82, .116, 1.54, 2.361, 1.37)
  pins['HLW.L'] = terminal(root, -.644, top, 1.098, back, 'L', teal)
  pins['HLW.N'] = terminal(root, -.301, top, 1.098, back, 'N', teal)
  pins['HLW.I+'] = terminal(root, -.644, top, 1.982, front, 'I+', teal)
  chip(root, -.21, 1.754, .33, 4)
  chip(root, .673, 1.612, .347, 4)
  for (const z of [1.19, 1.368, 1.544, 1.718, 1.894]) smd(root, .123, z, ink)
  for (const z of [1.44, 1.593, 1.746, 1.899]) smd(root, -.88, z, 0xa08967, .11)
  box(root, 0x23555d, .333, top, 1.564, .046, .004, 1.042)
  print(root, 'HLW8032', silk, .708, top, 1.128, .554, .118)
  print(root, 'ISOLATED', silk, .686, top, 2.034, .468, .081)
  for (const [i, label] of ['PF', 'TX', '5V', 'GND'].entries()) {
    const z = 1.301 + i * .173
    const pin = header(root, 1.147, z, i !== 0)
    if (pin) pins['HLW.' + label] = pin
  }
}

export function addMains(root, pins, lamps) {
  input(root, pins)
  fuse(root, pins)
  outlet(root, pins)
  thermalSwitch(root, pins)
  resistor(root, pins, 'R1', -2.08)
  resistor(root, pins, 'R2', -.96)
  relays(root, pins, lamps)
  power(root, pins)
  meter(root, pins)
}
