import { port } from './connectors.js'

const jacket = { signal: 0x748ca1, power: 0x64a68e, ground: 0x53697b }

// A branch ends on its parent wire. Both are regular auxiliary cables so
// switching to the mains view leaves no floating junctions.
const tap = (x, y, z) => port([x, y, z], [0, 0, 0], 0)

export function connectLowVoltage(root, dynamic, pins, addCable) {
  const pin = value => typeof value === 'string' ? pins[value] : value
  const z = name => pins[name].position[2]
  function wire(name, a, b, guides, key = 'signal') {
    addCable(root, dynamic, name, pin(a), pin(b), guides, jacket[key], key, key === 'signal' ? .014 : .017)
  }

  // Supply and return run along the edges of the meter and MCU. Short
  // take-offs replace the fan of individual wires across the module faces.
  for (const [rail, key, y, x, rear, front, meterX, tempX] of [
    ['5V', 'power', .84, -1.04, -1.78, 2.47, 1.48, 4.23],
    ['GND', 'ground', .76, -.92, -1.66, 2.35, 1.37, 4.1],
  ]) {
    const ps = 'PS1.' + rail
    const cpu = 'U2.' + rail
    const meter = 'HLW.' + rail
    const temp = 'NTA.' + rail
    const relay = 'K.' + rail
    const edge = rail === '5V' ? -1.46 : -1.33
    const elbow = rail === '5V' ? 2.17 : 2.06
    wire(rail + '-cpu', ps, cpu, [
      [x, y, z(ps)], [x, y, rear], [elbow, y, rear], [elbow, y, z(cpu)],
    ], key)
    wire(rail + '-relay', relay, tap(x, y, z(relay)), [[x, .314, z(relay)]], key)
    wire(rail + '-temp', ps, temp, [
      [edge, y, z(ps)], [edge, y, front], [tempX, y, front],
      [tempX, y, z(temp)], [tempX, .314, z(temp)],
    ], key)
    wire(rail + '-meter', meter, tap(meterX, y, front), [[meterX, y, z(meter)]], key)
  }

  // Relay pair behind the USB end of the MCU, clear of its silkscreen.
  for (const [n, x, rear, right] of [[1, -.79, -2.19, 4.16], [2, -.68, -2.08, 4.06]]) {
    const a = 'K.PB' + n
    const b = 'U2.PB' + n
    wire('K' + n + '-drive', a, b, [
      [x, .314, z(a)], [x, .94, z(a)], [x, .94, rear], [right, .94, rear],
      [right, .94, z(b)], [pins[b].position[0], .94, z(b)],
    ])
  }

  // Keep the three cathodes on a single return behind the indicator bank.
  const commonX = -.43
  wire('LED-common', 'ledRed.K', tap(commonX, .76, -1.66), [
    [commonX, .203, z('ledRed.K')], [commonX, .203, -1.42],
  ], 'ground')
  for (const [i, name] of ['ledGreen', 'ledYellow', 'ledRed'].entries()) {
    const cpu = 'U2.PB' + (3 + i)
    const x = 1.83 - i * .13
    const row = z(name + '.A')
    wire(name + '-drive', name + '.A', cpu, [
      [x, .203, row], [x, .78, row], [x, .78, z(cpu)],
    ])
    if (i < 2) wire(name + '-return', name + '.K', tap(commonX, .203, row), [], 'ground')
  }
  wire('HLW-TX', 'HLW.TX', 'U2.PA10', [[2.04, .89, z('HLW.TX')], [2.04, .89, z('U2.PA10')]])

  // Stagger the heights in the narrow channel between the two header rows.
  for (const [name, module, cpu, x, y, key] of [
    ['Buzzer-3V3', 'BZ.3V3', 'U2.3V3', 4.26, .69, 'power'],
    ['GND-buzzer', 'BZ.GND', 'U2.GND2', 4.24, .69, 'ground'],
    ['Buzzer-IO', 'BZ.IO', 'U2.PB0', 4.34, .57],
    ['GND-uart', 'J3.GND', 'U2.GND2', 4.29, .79, 'ground'],
    ['UART-TX', 'J3.TXD', 'U2.PA3', 4.14, .58],
    ['UART-RX', 'J3.RXD', 'U2.PA2', 4.24, .58],
    ['NTA-TX', 'NTA.TXD', 'U2.PB11', 4.06, .85],
    ['NTA-RX', 'NTA.RXD', 'U2.PB10', 4.16, .85],
  ]) {
    wire(name, module, cpu, [
      [x, .314, z(module)], [x, y, z(module)], [x, y, z(cpu)],
    ], key)
  }

  // Two conductors leave the white socket and turn back into the probe boot.
  for (const i of [0, 1]) {
    const a = 'NTA.P' + i
    const b = 'NTC.P' + i
    const x = 7.15 - i * .11
    wire('NTC-' + i, a, b, [[x, .387, z(a)], [x, .205 + i * .12, z(b)]])
  }
}
