import { port } from './connectors.js'

// The two measurement resistors share BOTH nodes. The socket has its own
// switched live, but uses the same fused feed and I+ return as the probe.
export function mainsHarness(pins) {
  const live = 0xc7443e
  const neutral = 0x246bbf
  const wires = []
  const junctions = {}
  function joint(name, position, color) {
    junctions[name] = { ...port(position, [0, 0, 0], 0), color }
  }
  function wire(from, to, key, flow, guides = [], radius = .038) {
    const color = key === 'neutral' ? neutral : key === 'earth' ? 0x419761 : live
    const start = pins[from] ?? junctions[from]
    const end = pins[to] ?? junctions[to]
    wires.push({ from, to, start, end, guides, color, key, radius, flow })
  }

  const feedX = -4.12
  const returnX = -7.63
  const probeZ = pins['TH1.out'].position[2]
  const socketZ = pins['J2.L'].position[2]
  const frontZ = 2.98
  joint('fused', [-4.48, .32, -.24], live)
  joint('split', [feedX, .32, -.24], live)
  joint('probeL', [-4.56, .207, probeZ], live)
  joint('probeN', [-7.08, .207, probeZ], neutral)
  joint('return', [returnX, .34, socketZ], neutral)
  joint('psReturn', [-3.76, .34, frontZ], neutral)
  joint('sense', [-3.76, .35, .69], live)

  wire('J1.L', 'F1.in', 'supply', 'common')
  wire('F1.out', 'fused', 'supply', 'common')
  wire('fused', 'split', 'supply', 'common')
  wire('split', 'K1.COM', 'k1', 'k1', [[feedX, .389, -1.2]])
  wire('split', 'K2.COM', 'k2', 'k2')
  wire('K1.NO', 'TH1.in', 'k1', 'k1')
  wire('TH1.out', 'probeL', 'k1', 'k1')
  for (const r of ['R1', 'R2']) {
    const z = pins[r + '.in'].position[2]
    wire('probeL', r + '.in', 'k1', 'k1', [[junctions.probeL.position[0], .207, z]])
    wire(r + '.out', 'probeN', 'neutral', 'k1', [[junctions.probeN.position[0], .207, z]])
  }
  wire('probeN', 'return', 'neutral', 'k1', [[returnX, .34, probeZ]])
  // The outlet lead bridges the two transverse wires in one continuous arch.
  wire('K2.NO', 'J2.L', 'k2', 'k2', [
    [feedX, .389, .08], [feedX, .74, .39], [feedX, .74, .8],
    [feedX, .235, 1.31], [feedX, .235, socketZ],
  ])
  wire('J2.N', 'return', 'neutral', 'k2')
  wire('return', 'psReturn', 'neutral', 'common', [[returnX, .34, frontZ]])
  wire('psReturn', 'HLW.I+', 'neutral', 'common', [[pins['HLW.I+'].position[0], .34, frontZ]])

  // Run the two cross-board wires below the switched output. The meter's
  // neutral input stays electrically separate from the blue I+ collector.
  wire('fused', 'sense', 'supply', null, [[-4.48, .35, .69]], .026)
  wire('sense', 'HLW.L', 'supply', null, [[pins['HLW.L'].position[0], .35, .69]], .026)
  wire('sense', 'PS1.L', 'supply', null, [[-3.76, .389, 1.386]], .027)
  wire('PS1.N', 'psReturn', 'neutral', null, [[-3.76, .389, 1.741]], .027)
  wire('HLW.N', 'J1.N', 'neutral', 'common', [
    [pins['HLW.N'].position[0], .51, .47], [-5.12, .51, .47], [-5.12, .287, .08],
  ], .033)
  wire('J1.PE', 'J2.PE', 'earth', null, [[-5.82, .235, .4]], .03)
  return { junctions, wires }
}

// The simulation solves the probe and outlet currents independently. A closed
// contact alone does not imply current, e.g. an empty outlet or an open TH1.
export function currentPaths(physical) {
  const powered = physical.sourceVoltageV > 0
  const k1 = powered && physical.topology?.probeBranch === true && physical.probeCurrentA > 0
  const k2 = powered && physical.topology?.loadBranch === true && physical.branchCurrentA > 0
  return { k1, k2, common: (k1 || k2) && physical.totalCurrentA > 0 }
}
