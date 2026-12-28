import * as THREE from 'three'
import { box, cylinder, gold, print, silk as ink, steel as tin } from './parts.js'

const resin = 0x222d38
const ceramic = 0xc4ac88

// Local coordinates follow the component side of the DevEBox board, USB at -Z.
function place(root, x, z, angle = 0) {
  const part = new THREE.Group()
  part.position.set(x, 0, z)
  part.rotation.y = angle
  root.add(part)
  return part
}

// Each row has individual solder lands, feet, bent legs and package shoulders.
function leads(side, count, pitch, edge) {
  const w = pitch * .53
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * pitch
    box(side, 0x95aaae, x, .003, edge + .052, w * 1.32, .006, .065, 0, .65)
    box(side, tin, x, .011, edge + .053, w, .01, .052, 0, .65)
    box(side, tin, x, .032, edge + .027, w, .01, .05, 0, .65).rotation.x = 1.23
    box(side, tin, x, .053, edge + .007, w, .01, .035, 0, .65)
  }
}

function mcu(board) {
  const chip = place(board, 0, .08, Math.PI / 4)
  for (let i = 0; i < 4; i++) {
    leads(place(chip, 0, 0, i * Math.PI / 2), 12, .029, .205)
  }
  box(chip, resin, 0, .057, 0, .41, .084, .41, .014)
  cylinder(chip, 0x555d66, -.159, .099, .159, .019, .003)
  print(chip, 'STM32', 0xd8e1e4, 0, .101, -.042, .285, .083)
  print(chip, 'G431CBT6', 0xadbcc4, 0, .101, .043, .267, .053)
}

function usbC(board) {
  const port = place(board, -.357, -1.44)
  box(port, tin, 0, .092, 0, .485, .184, .39, .062, .65)
  box(port, 0x1b2730, 0, .092, -.192, .436, .136, .016, .007)
  box(port, 0x61798a, 0, .092, -.2, .323, .029, .024, .006)
  for (let i = 0; i < 12; i++) {
    const dx = (i - 5.5) * .025
    box(port, gold, dx, .092, -.213, .013, .015, .004, 0, .65)
    box(port, tin, dx, .011, .205, .015, .022, .057, 0, .65)
  }
  for (const dir of [-1, 1]) {
    for (const dz of [-.118, .118]) {
      box(port, tin, dir * .233, .022, dz, .058, .044, .076, .008, .65)
    }
    box(port, 0x77858f, dir * .103, .184, -.045, .058, .004, .112, .002, .65)
  }
}

function header(board, x, z, n) {
  for (let i = 0; i < n; i++) {
    const px = x + (i - (n - 1) / 2) * .14
    box(board, resin, px, .053, z, .14, .106, .138, .019)
    box(board, gold, px, .171, z, .036, .267, .036, .004, .65)
  }
}

function passive(board, x, z, color = ceramic) {
  box(board, color, x, .021, z, .061, .042, .053)
  for (const dir of [-1, 1]) {
    box(board, tin, x + dir * .041, .021, z, .024, .042, .054, 0, .65)
  }
}

function button(board, x, label) {
  print(board, label, ink, x, .003, 1.169, .158, .066)
  for (const z of [1.27, 1.53]) {
    box(board, tin, x, .018, z, .124, .032, .092, .006, .65)
  }
  box(board, resin, x, .054, 1.4, .166, .099, .24, .015)
  box(board, tin, x, .103, 1.4, .162, .021, .225, .008, .65)
  cylinder(board, 0x263542, x, .129, 1.4, .061, .05)
}

export function addProcessor(root, x, z, y) {
  const board = place(root, x, z)
  board.position.y = y
  usbC(board)
  header(board, .28, -1.42, 5)
  print(board, 'SWD', ink, .116, .003, -1.545, .154, .061)
  print(board, '3V3  GND  DIO  CLK  RST', ink, .29, .003, -1.294, .61, .054)
  header(board, 0, -1.102, 8)
  print(board, 'OLED/TFT', ink, .338, .003, -.968, .324, .064)

  mcu(board)
  print(board, 'STM32G431', ink, 0, .003, -.489, .63, .108)
  for (const dx of [-.071, 0, .071]) {
    box(board, tin, dx, .014, -.78, .034, .028, .208, 0, .65)
  }
  box(board, resin, 0, .056, -.78, .194, .088, .121, .008)
  for (const [px, pz] of [[-.32, -.8], [-.32, -.699], [.254, -.8], [.254, -.699],
    [.437, -.33], [.437, -.227], [.437, -.124], [-.427, .402], [-.427, .505],
    [-.129, .599], [-.129, .704], [-.425, 1.394], [-.226, 1.394]]) {
    passive(board, px, pz, pz > 1 ? resin : ceramic)
  }

  // Metal crystal can, RTC crystal and the eight-pin EEPROM.
  box(board, resin, .347, .019, .745, .253, .038, .56, .017)
  box(board, tin, .347, .1, .745, .224, .156, .525, .077, .65)
  const rtc = cylinder(board, tin, .061, .058, .796, .057, .374, .65)
  rtc.rotation.x = Math.PI / 2
  for (const dx of [.032, .09]) {
    box(board, tin, dx, .032, .57, .014, .016, .121, 0, .65).rotation.x = -.39
  }
  const memory = place(board, -.305, 1.056)
  box(memory, resin, 0, .063, 0, .293, .107, .18, .013)
  leads(memory, 4, .067, .09)
  leads(place(memory, 0, 0, Math.PI), 4, .067, .09)
  print(memory, '24C04', 0xb9c5cd, 0, .118, 0, .2, .058)
  button(board, .153, 'RST')
  button(board, .406, 'KEY')
}
