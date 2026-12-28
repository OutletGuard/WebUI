import { memo } from 'react'

const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i))
const finish = name => `url(#rig-${name})`
const raised = { filter: finish('shadow') }

function Materials() {
  const finishes = {
    wood: ['#ffedcd', '#f4d8ac', '#f9e3be', '#eccea1'],
    steel: ['#797c79', '#eef1eb', '#fff', '#a8afb1', '#596167', '#c4cccd'],
    brass: ['#8e530f', '#fbd575', '#fff4af', '#d99932', '#774109', '#f8c46b'],
    black: ['#52565b', '#272a30', '#15171a'], navy: ['#30353a', '#181f25', '#141b20'],
    blue: ['#1e86cb', '#1266ae', '#064783'], green: ['#30a47c', '#137653', '#09583e'],
    red: ['#d13a3d', '#a9232a', '#841d2d'], ceramic: ['#fff', '#f5f4ed', '#e4e3df'],
    amber: ['#bc6812', '#ffbc28', '#ffe398', '#f19a10', '#ffcf58', '#8e440b'],
    buzzer: ['#4f5355', '#222629', '#101114', '#303338'],
  }
  return <defs>
    {Object.entries(finishes).map(([id, colors]) => <linearGradient key={id} id={`rig-${id}`}
      x2="1" y2={['steel', 'brass', 'amber'].includes(id) ? '0' : '1'}>
      {colors.map((color, i) => <stop key={i} offset={i / (colors.length - 1)} stopColor={color}/>)}</linearGradient>)}
    <filter id="rig-shadow" x="-35%" y="-35%" width="180%" height="200%" colorInterpolationFilters="sRGB">
      <feDropShadow dx="1" dy="2" stdDeviation="1.2" floodOpacity=".42" floodColor="#231605"/>
      <feDropShadow dx="4" dy="6" stdDeviation="4.3" floodOpacity=".27" floodColor="#351d0d"/>
    </filter>
    <filter id="rig-cable" x="-10%" y="-20%" width="125%" height="150%" colorInterpolationFilters="sRGB">
      <feDropShadow dx="2" dy="4" stdDeviation="2.1" floodColor="#27180a" floodOpacity=".5"/>
    </filter>
    <pattern id="rig-grain" width="1060" height="164" patternUnits="userSpaceOnUse">
      {repeat(64, i => <path key={i} d={`M0 ${i*2.6} q${130+i%3*60} ${Math.sin(i)*10} 440 0t620 0`}
        fill="none" stroke={i % 3 ? '#9a652b' : '#fff'} opacity={i%4 === 1 ? .13 : .07} strokeWidth={i%5*.38+.25}/>)}</pattern>
    <pattern id="rig-holes" width="12" height="12" patternUnits="userSpaceOnUse">
      <rect x="3" y="3" width="6" height="6" rx="1" fill="#c6c4ba" stroke="#fff"/>
      <rect x="4" y="4" width="4" height="4" rx=".7" fill="#454440"/>
    </pattern>
    <radialGradient id="rig-heat"><stop stopColor="#fffec6"/><stop offset=".18" stopColor="#ffe519"/>
      <stop offset=".42" stopColor="#ff6926" stopOpacity=".88"/><stop offset=".75" stopColor="#de1343" stopOpacity=".52"/><stop offset="1" stopColor="#c0024f" stopOpacity="0"/>
    </radialGradient>
    <radialGradient id="rig-glow"><stop stopColor="white"/><stop offset=".34" stopColor="currentColor" stopOpacity=".9"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></radialGradient>
    <g id="rig-pin"><rect width="10" height="10" rx="1.6" fill="#11171b" stroke="#616265" strokeWidth=".7"/><rect x="3" y="3" width="4.4" height="4.4" fill="url(#rig-brass)"/></g>
    <g id="rig-screw"><circle r="10.5" cy="1" fill="#271c15" opacity=".65"/><circle r="10" fill="url(#rig-steel)" stroke="#686662"/>
      <circle r="8" fill="url(#rig-steel)" stroke="#faf9ef" transform="rotate(73)"/><path d="M-5 0H5M0-5V5" stroke="#333536" strokeWidth="2.6" transform="rotate(32)"/></g>
    <g id="rig-stud"><path d="M-8 0l4-7h8l4 7-4 7h-8Z" fill="url(#rig-brass)" stroke="#744104"/><circle r="4" fill="url(#rig-brass)" stroke="#714b24"/><circle r="2" fill="#593915"/></g>
  </defs>
}

function Screws({ x, y, w, h, large = false }) {
  return [[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([cx,cy], i) =>
    <use key={i} href={large ? '#rig-screw' : '#rig-stud'} transform={`translate(${cx} ${cy}) rotate(${i*57})`}/> )
}

function Chip({ x, y, w, h, pins, label, square = false }) {
  return <g transform={`translate(${x} ${y})`}>
    {repeat(square ? 4 : 2, i => <g key={i} transform={`rotate(${i*(square ? 90 : 180)} ${w/2} ${h/2})`}>
      {repeat(pins, j => <rect key={j} x="-5.5" y={h*(j+.22)/pins} width="8" height={h*.55/pins} rx=".7" fill={finish('steel')}/>)}</g>)}
    <rect width={w} height={h} rx="2" fill="#0c0f13" stroke="#15161a" strokeWidth="2"/>
    <rect width={w} height={h-2} rx="2" fill={finish('black')} stroke="#55595d" strokeWidth=".6"/>
    <circle cx="4" cy="4" r="1.6" fill="#11141a"/>
    {label && <text x={w/2} y={h*.54} textAnchor="middle" fill="#c4c6c4" fontSize="8.5">{label}</text>}
  </g>
}

function Terminal({ x, y, count, spacing = 26, color = 'green' }) {
  return <g transform={`translate(${x} ${y})`}>{repeat(count, i => <g key={i} transform={`translate(0 ${i*spacing})`}>
    <rect x="-17" y={-spacing/2} width="33" height={spacing} fill={finish(color)} stroke="#001928" strokeOpacity=".5" rx="1.5"/>
    <path d={`M-14 ${-spacing/2+1}h27M12 ${-spacing/2+2}v${spacing-3}`} stroke="white" opacity=".37" fill="none"/>
    <circle r="10" fill="#10222c"/><use href="#rig-screw" transform={`rotate(${i*42}) scale(.83)`}/>
  </g>)}</g>
}

function Light({ x, y, color, on, r = 6 }) {
  return <g transform={`translate(${x} ${y})`}>
    <circle cy="1" r={r+1.5} fill="#1e2527"/><circle r={r} fill={color} opacity={on ? 1 : .38}/>
    <circle r={r-.6} stroke="#fff" strokeOpacity=".45" fill="none"/><ellipse cx={-r*.25} cy={-r*.42} rx={r*.38} ry={r*.19} fill="#fff" opacity=".75" transform="rotate(-27)"/>
    {on && <><circle r={r*3.1} fill={finish('glow')}/><circle r={r*.55} fill="white"/></>}
  </g>
}

function Wire({ d, color, width = 8, flow, energized }) {
  return <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} stroke="#160f0c" strokeOpacity=".78" strokeWidth={width+1.1}/>
    <path d={d} stroke={color} strokeWidth={width}/>
    <path d={d} transform={`translate(${-width*.1} ${-width*.16})`} stroke="#fff" strokeOpacity=".38" strokeWidth={width*.22}/>
    {energized && <path d={d} stroke="#ffe375" strokeOpacity=".5" strokeWidth={width*.52}/>}
    {flow && <path className="rig-current" d={d} stroke="#fff7bf" strokeWidth={width*.54} strokeDasharray="9 21"/>}
  </g>
}

function HeatSpot({ x, y, t, ambient, radius }) {
  if (!Number.isFinite(t)) return null
  return <g transform={`translate(${x} ${y})`}><circle r={radius} fill={finish('heat')} opacity={Math.min(.94, Math.max(.03,(t-ambient)/22))}/>
    <rect x="-41" y="-14" width="82" height="28" rx="7" fill="#27242b" opacity=".9"/>
    <text textAnchor="middle" y="5" fill="#fff" fontSize="15" fontWeight="700">{t.toFixed(1)} °C</text>
  </g>
}

function InputParts({ heat, physical }) {
  return <>
    <g {...raised}>
      <rect x="61" y="92" width="132" height="125" rx="5" fill="#484c50"/>
      {repeat(25, i => <rect key={i} x={65+i*5} y="94" width="3" height="121" fill={finish('steel')}/>)}
      {[96,157].map(x => <g key={x} transform={`translate(${x} 155)`}>
        <rect x="-7" y="-75" width="14" height="148" rx="4" fill={finish('black')}/>
        <rect x="-26" y="-59" width="52" height="118" fill={finish('amber')} rx="4"/>
        <rect x="-19" y="-64" width="38" height="128" fill={finish('amber')} rx="4" stroke="#935608"/>
        {[-18,-14,10,14].map(dx => <rect key={dx} x={dx} y="-63" width="4" height="126" fill={finish('amber')}/>)}
        <text transform="rotate(-90)" textAnchor="middle" y="3" fontSize="9" fill="#804413" fontWeight="700">RX24  100W  100Ω</text>
        <use href="#rig-screw" transform="translate(-22 -49) scale(.5)"/><use href="#rig-screw" transform="translate(22 49) scale(.5)"/>
        <circle cy="-59" r="4" fill={finish('brass')} stroke="#744209"/><circle cy="59" r="4" fill={finish('brass')} stroke="#744209"/>
      </g>)}
      <rect x="175" y="66" width="67" height="22" rx="6" fill={finish('black')}/>
      <rect x="181" y="68" width="55" height="16" rx="3" fill={finish('steel')}/>
      <text x="185" y="80" fill="#282d32" fontSize="10" fontWeight="700">KSD 95°C</text>
      <g transform="translate(124 245)"><rect width="75" height="25" rx="4" fill={finish('black')}/>
        <rect x="4" y="4" width="67" height="15" fill={finish('ceramic')} rx="3"/>
        <rect x="4" y="3" width="13" height="17" rx="2" fill={finish('steel')}/><rect x="58" y="3" width="13" height="17" rx="2" fill={finish('steel')}/>
        <text x="21" y="15" fill="#54585b" fontSize="9.5" fontWeight="bold">F1 15A</text>
      </g>
    </g>
    {heat && <><HeatSpot x={127} y={155} t={physical.probeTempC} ambient={physical.ambientC} radius={104}/>
      <HeatSpot x={146} y={457} t={physical.boardTempC} ambient={physical.ambientC} radius={68}/></>}
  </>
}

function Socket({ voltage, fault }) {
  return <g transform="translate(75 0)" {...raised}>
    <rect x="-3" y="4" width="141" height="135" rx="8" fill="#aba9a3"/>
    <rect width="135" height="135" rx="8" fill={finish('ceramic')} stroke="#fff" strokeWidth="2"/>
    <rect x="5" y="5" width="125" height="125" rx="5" fill="none" stroke="#cac7bf"/>
    {[[45,34,0],[90,34,0],[67.5,65,0],[41,92,-30],[94,92,30]].map(([x,y,a],i) => <g key={i} transform={`translate(${x} ${y}) rotate(${a})`}>
      <rect x="-5" y="-12" width="10" height="24" rx="1" fill="#252626" stroke="#fff" strokeWidth="1.5"/><path d="M-4 9H4V-9" stroke="#73726f" strokeWidth="2" fill="none"/>
    </g>)}
    <text x="67.5" y="122" fontSize="10" fontWeight="bold" textAnchor="middle" letterSpacing="1.8" fill="#87847d">AC OUT</text>
    {voltage > 0 && <rect x="4" y="4" width="127" height="127" rx="6" fill="none" stroke={fault ? '#db271b' : '#f5ae31'} strokeWidth="3" opacity=".88"/>}
  </g>
}

function ControlTerminalPanel({ x, y, physical }) {
  return <g transform={`translate(${x} ${y})`} {...raised}>
    <rect x="-4" y="4" width="220" height="156" rx="8" fill="#596269"/>
    <rect width="214" height="156" rx="7" fill={finish('ceramic')} stroke="#c5cbc8" strokeWidth="2"/>
    <text x="14" y="21" fill="#4b5558" fontSize="9" fontWeight="800">LOW-VOLTAGE CONTROL TERMINALS</text>
    <path d="M14 30h186" stroke="#aeb6b4"/>
    {[['K1 COIL','#db4b39'],['K2 COIL','#db4b39'],['HLW USART','#2d78b8'],['NTA8A01','#2b875d'],['LED / BZ1','#a26d1d']].map(([label,color], i) => <g key={label} transform={`translate(19 ${48+i*20})`}>
      <circle r="6" fill={color} stroke="#fff" strokeWidth="1.5"/><text x="14" y="4" fill="#4a555b" fontSize="8" fontWeight="700">{label}</text>
      <line x1="105" x2="186" stroke={color} strokeWidth="2"/><circle cx="190" r="5" fill="#d7d8d1" stroke="#636966"/>
    </g>)}
    <text x="14" y="149" fill="#777f7c" fontSize="7">端子排重排 · 不复原照片中的跨接乱线</text>
  </g>
}

function SensorProbe({ x, y, temperature, online }) {
  return <g transform={`translate(${x} ${y}) rotate(-12)`} {...raised}>
    <path d="M-122 1C-58 -11 -25 -4 -5 0" fill="none" stroke="#192122" strokeWidth="6"/><path d="M-122 0C-58 -12 -25 -3 -5 1" fill="none" stroke="#515653" strokeWidth="2"/>
    <rect x="-8" y="-12" width="112" height="24" rx="12" fill={finish('steel')} stroke="#454d4d" strokeWidth="1.2"/>
    <ellipse cx="101" cy="0" rx="12" ry="12" fill={finish('steel')} stroke="#777"/><path d="M6 -8H92" stroke="#fff" strokeOpacity=".75"/>
    <circle cx="32" cy="-1" r="5" fill={online === false ? '#d8343a' : '#34804d'} stroke="#fff"/>
    <text x="38" y="26" textAnchor="middle" fill="#4c4942" fontSize="8.5">NTC · 5×25 mm</text>
    {Number.isFinite(temperature) && <g><rect x="-5" y="-36" width="95" height="18" rx="5" fill="#222629"/><text x="42" y="-23" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="700">{temperature.toFixed(1)} °C</text></g>}
  </g>
}

function DualRelay({ x, y, physical }) {
  const relayRows = [physical?.relays?.k1, physical?.relays?.k2]
  return <g transform={`translate(${x} ${y})`} {...raised}>
    <rect width="220" height="194" x="3" y="5" rx="5" fill="#271523" opacity=".5"/>
    <rect width="222" height="196" rx="5" fill={finish('red')} stroke="#68152b" strokeWidth="2"/>
    <rect x="5" y="5" width="212" height="186" rx="4" fill={finish('red')} stroke="#ec6765" strokeOpacity=".6"/>
    {/* Driver and flyback components visible between physical relay modules. */}
    {relayRows.map((relay, i) => <g key={i} transform={`translate(${19 + i*101} 11)`}>
      <rect x="-4" y="14" width="91" height="70" rx="3" fill="#102733"/>
      <rect width="83" height="79" y="9" rx="3" fill={finish('blue')} stroke="#1d3870" strokeWidth="2"/>
      <rect x="8" y="18" width="68" height="43" rx="4" fill="#1371ba" opacity=".75"/>
      <path d="M11 19Q20 13 36 17T68 14M9 59Q22 66 47 60" stroke="#69a6da" strokeWidth="1.3" fill="none"/>
      <rect x="22" y="30" width="37" height="20" rx="2" fill="#d6d3c5" stroke="#43474a" strokeWidth="1.4"/>
      <rect x="27" y="34" width="27" height="12" rx="1.5" fill="#42464a"/>
      <text x="40.5" y="42.5" textAnchor="middle" fill="#dedacb" fontSize="6.3" fontWeight="700">SRD-05VDC</text>
      <circle cx="67" cy="70" r="4" fill={relay?.effective === true ? '#36ed89' : '#5d403c'}
        stroke="#eee0b9" strokeWidth="1"/>
      {relay?.effective === true && <circle cx="67" cy="70" r="12" fill="#24ff7b" opacity=".24"/>}
      <text x="41" y="76" textAnchor="middle" fill="#eef5e8" fontWeight="700" fontSize="9">{i === 0 ? 'K1  ·  TEST' : 'K2  ·  OUTLET'}</text>
      <rect x="5" y="82" width="72" height="8" fill="url(#rig-holes)" opacity=".45"/>
      {repeat(5, j => <rect key={j} x={7+j*16} y="-2" width="8" height="13" rx="1" fill={finish('brass')}/>)}
      <Terminal x={i===0 ? 116 : 116} y={20} count={3} spacing={25} color="blue"/>
      <text x="93" y="103" textAnchor="middle" fill="#fff1db" fontSize="9" fontWeight="700">5V  /  10A</text>
      {relay?.stuck && <text x="41" y="100" textAnchor="middle" fill="#fff" fontSize="8">触点粘连注入</text>}
      {relay?.refused && <text x="41" y="100" textAnchor="middle" fill="#fff" fontSize="8">吸合拒动注入</text>}
    </g>)}
    {repeat(12, i => <circle key={i} cx={13+(i%6)*38} cy={125+Math.floor(i/6)*39} r="2.4" fill={finish('brass')}/>)}
    <path d="M8 112h206M8 184h206" stroke="#fd726b" strokeOpacity=".4"/>
    <text x="109" y="147" textAnchor="middle" fill="#ffb9a1" fontSize="9">双路光耦隔离继电器模块</text>
  </g>
}

function PowerSupply({ x, y }) {
  return <g transform={`translate(${x} ${y})`} {...raised}>
    <rect x="-3" y="3" width="183" height="135" rx="5" fill="#213b2e"/>
    <rect width="180" height="136" rx="5" fill={finish('green')} stroke="#12543d" strokeWidth="2"/>
    <path d="M8 17h164M8 120h164M12 22v93M166 18v101" stroke="#a2e4b1" opacity=".45" fill="none"/>
    <rect x="52" y="21" width="69" height="93" rx="3" fill="#b9b29c" stroke="#324c39"/>
    <path d="M58 26v81m57-81v81" stroke="#f4df9d" strokeWidth="2"/>
    <path d="M64 37q-23 10 0 19t0 19 0 19" fill="none" stroke="#b47624" strokeWidth="6"/>
    <rect x="72" y="31" width="29" height="23" rx="2" fill="#e8dbb5" stroke="#817957"/>
    <text x="86" y="46" textAnchor="middle" fontSize="7" fontWeight="700" fill="#555440">5V ISO</text>
    {[25,42,133,151].map((cx, i) => <g key={i} transform={`translate(${cx} ${35+(i%2)*61})`}>
      <rect x="-6" y="-3" width="12" height="10" fill="#393c37" stroke="#111" strokeWidth=".8"/>
      <ellipse cy="-4" rx="7" ry="4.8" fill="url(#rig-black)" stroke="#111"/>
      <path d="M-5 -7h10" stroke="#bbc4a6" strokeWidth=".8"/>
    </g>)}
    {[19,161].map(cx => <g key={cx} transform={`translate(${cx} 124)`}>
      <rect x="-7" y="-17" width="14" height="29" rx="3" fill="#111519"/><rect x="-5" y="-13" width="10" height="20" fill="#292d31"/>
      <circle cy="10" r="2" fill="url(#rig-brass)"/>
    </g>)}
    <text x="90" y="132" textAnchor="middle" fill="#d5f3dd" fontSize="8" fontWeight="700">PS1 · 隔离电源</text>
  </g>
}

function MeterBoard({ x, y, physical }) {
  const v = physical?.voltageV
  const amp = physical?.totalCurrentA
  return <g transform={`translate(${x} ${y})`} {...raised}>
    <rect x="-4" y="6" width="198" height="148" rx="4" fill="#55584f"/>
    <rect width="194" height="149" rx="4" fill={finish('green')} stroke="#315e4d" strokeWidth="1.7"/>
    <rect x="13" y="17" width="167" height="111" rx="3" fill="none" stroke="#9ebc9c" strokeOpacity=".42"/>
    <path d="M12 42h168M13 113h165M28 21v104M163 20v105" fill="none" stroke="#bce7b5" strokeOpacity=".46"/>
    {[36,96,156].map((cx, i) => <g key={i} transform={`translate(${cx} 18)`}>
      <rect x="-17" y="-1" width="34" height="30" rx="2" fill="#bfc2b8" stroke="#526156" strokeWidth="1.5"/>
      <circle cy="11" r="10.5" fill="url(#rig-steel)" stroke="#737978"/>
      <circle cy="11" r="7.2" fill="#343836"/><path d="M-5 11H5" stroke="#d6d4c6" strokeWidth="1.5"/>
      <text y="-6" textAnchor="middle" fontSize="7.5" fill="#113d2d" fontWeight="bold">{['I+','N','L'][i]}</text>
      <text y="36" textAnchor="middle" fontSize="6.7" fill="#d8ead3">{['负载回流','电网N','L取样'][i]}</text>
    </g>)}
    <path d="M36 40V48H49l4-5 5 10 6-10 6 10 5-5H96V40" fill="none" stroke="#e1bd72" strokeWidth="2.3" strokeLinecap="round"/>
    <rect x="55" y="43" width="17" height="9" rx="2" fill="#17241d" stroke="#f2d99d"/>
    <text x="63.5" y="50" textAnchor="middle" fill="#e6d3a5" fontSize="5.7">RSH</text>
    <text x="66" y="58" textAnchor="middle" fill="#d9edd3" fontSize="6.3">I+ → N · 电流采样</text>
    <Chip x={69} y={60} w={51} h={48} pins={7} label="HLW8032" square/>
    <Chip x={131} y={63} w={25} h={37} pins={5} label="" />
    {[36,48,135,150,36,51,146,162].map((cx,i) => {
      const cy = i < 4 ? 120 : 137
      return <rect key={i} x={cx} y={cy} width="8" height="4" rx="1" fill="url(#rig-steel)"/>
    })}
    <circle cx="19" cy="53" r="3" fill="#fff" stroke="#33433d"/>
    <circle cx="176" cy="53" r="3" fill="#fff" stroke="#33433d"/>
    <text x="97" y="148" textAnchor="middle" fill="#def4d5" fontSize="8" fontWeight="700">HLW8032 · 隔离计量</text>
    <g transform="translate(103 94)">
      <rect x="-40" y="-12" width="80" height="26" rx="3" fill="#111a17" opacity=".83"/>
      <text x="0" y="-1" textAnchor="middle" fill="#a6ffa8" fontSize="9" fontWeight="700">{Number.isFinite(v) ? `U ${v.toFixed(1)} V` : 'U --.- V'}</text>
      <text x="0" y="10" textAnchor="middle" fill="#a6ffa8" fontSize="8">{Number.isFinite(amp) ? `I ${amp.toFixed(2)} A` : 'I --.-- A'}</text>
    </g>
  </g>
}

function DevBoard({ x, y, leds, buzzer, physical }) {
  return <g transform={`translate(${x} ${y})`} {...raised}>
    <rect x="-5" y="7" width="164" height="304" rx="8" fill="#252a2d"/>
    <rect width="160" height="302" rx="7" fill={finish('navy')} stroke="#454b50" strokeWidth="2"/>
    <path d="M5 8h150v285H5z" fill="none" stroke="#71797c" strokeOpacity=".4"/>
    <rect x="39" y="1" width="82" height="17" rx="7" fill="#17191b" stroke="#686c6c" strokeWidth="1.2"/>
    <rect x="50" y="4" width="60" height="12" rx="5" fill="url(#rig-steel)"/>
    <path d="M61 9h39" stroke="#fff"/>
    {repeat(17, i => <g key={i} transform={`translate(10 ${25+i*15})`}>
      <rect x="-4" y="-2" width="11" height="8" fill={finish('brass')}/>
      <rect x="143" y="-2" width="11" height="8" fill={finish('brass')}/>
      <rect x="-1" y="-1" width="7" height="6" fill="#17191a"/>
      <rect x="143" y="-1" width="7" height="6" fill="#17191a"/>
    </g>)}
    <rect x="34" y="50" width="93" height="217" rx="3" fill="#1a252f" stroke="#717c81"/>
    <rect x="39" y="55" width="83" height="207" rx="2" fill={finish('navy')}/>
    <rect x="57" y="69" width="51" height="4" fill="#aaaeb0"/>
    <text x="80" y="91" textAnchor="middle" fill="#f1f2eb" fontSize="12" fontWeight="800">DevEBox</text>
    <text x="80" y="107" textAnchor="middle" fill="#b6c2c7" fontSize="8">STM32G431CBT6</text>
    <text x="80" y="119" textAnchor="middle" fill="#798e98" fontSize="6.5">V3.0 HOST · 2026</text>
    <Chip x={61} y={130} w={42} h={48} pins={7} label="" square/>
    <text x="82" y="188" textAnchor="middle" fill="#b4b9b7" fontSize="7">ARM Cortex-M4</text>
    <text x="82" y="201" textAnchor="middle" fill="#b4b9b7" fontSize="7">USART  /  GPIO</text>
    <rect x="62" y="216" width="41" height="31" rx="3" fill="#131b22" stroke="#768385"/>
    <path d="M71 224h23v13H71z" fill="url(#rig-steel)" stroke="#747c7c"/>
    <circle cx="48" cy="72" r="3" fill="#e7e6df"/><circle cx="114" cy="72" r="3" fill="#bdc8bb"/>
    <text x="80" y="257" textAnchor="middle" fill="#acb8b6" fontSize="7">CH340 · USB</text>
    <Light x={48} y={279} color="#2bd58b" on={leds?.green === true} r={4}/>
    <Light x={81} y={279} color="#ffc92c" on={leds?.yellow === true} r={4}/>
    <Light x={114} y={279} color="#f43d44" on={leds?.red === true} r={4}/>
    <text x="47" y="293" textAnchor="middle" fill="#f0e9cc" fontSize="7">G</text>
    <text x="81" y="293" textAnchor="middle" fill="#f0e9cc" fontSize="7">Y</text>
    <text x="114" y="293" textAnchor="middle" fill="#f0e9cc" fontSize="7">R</text>
    <g transform="translate(0 258)">
      <rect x="178" y="15" width="19" height="31" rx="8" fill={finish('buzzer')} stroke="#111"/>
      <circle cx="187.5" cy="30" r="5.4" fill="#101214"/><circle cx="187.5" cy="30" r="2.5" fill="#484a49"/>
      {buzzer && <><path d="M203 22q9 8 0 16m4-22q14 14 0 28" fill="none" stroke="#f4ad33" strokeWidth="2"/>
      <path d="M217 16h24v42h-24z" fill="url(#rig-glow)" style={{ color:'#ffae27' }}/></>}
      <text x="187" y="58" textAnchor="middle" fill="#fff" fontSize="7.5">BZ1 {buzzer ? '鳴叫' : '静音'}</text>
    </g>
    <g transform="translate(181 18)">
      <rect width="34" height="31" rx="3" fill="#171b1d" stroke="#747875"/>
      <path d="M8 6h18v3H8zm0 8h18v3H8zm0 8h18v3H8z" fill="url(#rig-steel)"/>
      <text x="17" y="-4" textAnchor="middle" fill="#6e5b3e" fontSize="7.5" fontWeight="bold">USART3</text>
    </g>
    <text x="80" y="301" textAnchor="middle" fill="#789099" fontSize="6.5">{physical?.serialOnline === false ? '通信故障注入' : 'HOST CONTROLLER'}</text>
  </g>
}

function Harness({ physical }) {
  const live = physical?.sourceVoltageV > 0
  const probe = physical?.topology?.probeBranch
  const main = physical?.topology?.loadBranch
  // A deliberately re-routed harness. The prototype photo informs the parts,
  // while this view uses separated orthogonal runs for teaching the topology.
  return <g className="rig-harness">
    {/* Incoming L/N and the F1 output rail. */}
    <Wire d="M7 263 H124" color="#a73723" width={10} energized={live}/>
    <Wire d="M199 263 H266 V110 H402" color="#a8222b" width={9} energized={live}/>
    <Wire d="M266 211 H402" color="#b0262e" width={9} energized={live}/>
    <Wire d="M7 311 H86" color="#174e91" width={10}/>
    {/* HLW8032 voltage sense is a thin upstream lead, not a load conductor. */}
    <Wire d="M226 263 H530 V469 H466" color="#904a34" width={4} energized={live}/>

    {/* K1 → KSD9700 → two parallel RX24 resistors → I+. */}
    <Wire d="M421 135 H500 V65 H242" color="#c5263a" width={8} flow={probe} energized={probe}/>
    <Wire d="M242 65 H82 V105 M242 65 H157 V105" color="#c5263a" width={7} flow={probe} energized={probe}/>
    <Wire d="M96 205 V235 H157 V205" color="#187eac" width={7} flow={probe}/>
    <Wire d="M126 235 V405 H346 V469" color="#187eac" width={9} flow={probe} energized={probe}/>

    {/* K2 → the clean AC OUT line terminal. */}
    <Wire d="M421 236 H560 V405 H215 V445" color="#d62c3d" width={9} flow={main} energized={main}/>
    <Wire d="M280 575 H310 V520 H346 V469" color="#1966ad" width={9} flow={main}/>
    {/* Common return enters I+, passes HLW's shunt to N, then returns to the inlet. */}
    <Wire d="M346 469 H406 V620 H86 V311" color="#2566a6" width={9} flow={main || probe} energized={live}/>

    {/* Clean low-voltage control harness, kept separate from mains conductors. */}
    <Wire d="M500 150 H535 V350 H550" color="#e79a25" width={3}/>
    <Wire d="M500 250 H525 V370 H550" color="#2e9ac1" width={3}/>
    <Wire d="M735 350 H760 V330 H786" color="#2b865e" width={3}/>
    <Wire d="M735 375 H770 V345 H786" color="#8d4e34" width={3}/>
    <Wire d="M735 400 H780 V360 H786" color="#2d6fba" width={3}/>

    {/* Small traveling tracer overlays communicate which branch conducts. */}
    {main && <path className="rig-current" d="M421 236 H560 V405 H215 V445" fill="none" stroke="#fff6b0" strokeWidth="3" strokeDasharray="10 21" strokeLinecap="round"/>}
    {probe && <path className="rig-current" d="M421 135 H500 V65 H242 H82 V105" fill="none" stroke="#fff6b0" strokeWidth="3" strokeDasharray="8 17" strokeLinecap="round"/>}
  </g>
}

function PhysicalBadges({ physical, k1, k2, pulse }) {
  const p = physical || {}
  const current = Number.isFinite(p.totalCurrentA) ? p.totalCurrentA.toFixed(2) : '--'
  const voltage = Number.isFinite(p.voltageV) ? p.voltageV.toFixed(1) : '--'
  return <g>
    <g transform="translate(520 240)">
      <rect width="202" height="30" rx="8" fill="#122531" opacity=".93" stroke="#efebcf"/>
      <circle cx="12" cy="15" r="5" fill={p.sourceVoltageV > 0 ? '#ffd148' : '#748079'}/>
      <text x="25" y="19" fill="#f7f5e8" fontSize="11" fontWeight="700">母线 {p.sourceVoltageV > 0 ? p.sourceVoltageV.toFixed(1) : '0.0'} V</text>
      <text x="117" y="19" fill="#d7ece9" fontSize="10">计量 {voltage} V · {current} A</text>
    </g>
    <g transform="translate(260 612)">
      <rect width="524" height="35" rx="9" fill="#20292b" opacity=".95" stroke="#f4e4bc"/>
      <text x="14" y="15" fill="#fff" fontSize="9" fontWeight="700">实际导通拓扑</text>
      <text x="14" y="29" fill="#e5ddc9" fontSize="9">L → 熔断器 → K1 → KSD9700 → Rprobe ⇢ I+ → HLW采样 → N</text>
      <text x="276" y="15" fill="#e5ddc9" fontSize="9">L → 熔断器 → K2 → 五孔插座负载 ⇢ I+ → HLW采样 → N</text>
    </g>
    <g transform="translate(741 105)">
      <rect width="256" height="55" rx="10" fill="#17232b" opacity=".94" stroke={p.thermalCutoutOpen ? '#eb473c' : '#e8dfca'} strokeWidth={p.thermalCutoutOpen ? 3 : 1}/>
      <text x="13" y="20" fill="#fff" fontSize="10" fontWeight="700">K1 探测保护链路</text>
      <circle cx="15" cy="39" r="4" fill={k1 === true ? '#2fe590' : '#777e79'}/>
      <text x="25" y="43" fill="#e6eee7" fontSize="9">K1 {k1 === true ? '吸合' : k1 === false ? '释放' : '状态未知'}</text>
      <circle cx="108" cy="39" r="4" fill={p.thermalCutoutOpen ? '#ff3939' : '#38d28b'}/>
      <text x="118" y="43" fill="#e6eee7" fontSize="9">KSD {p.thermalCutoutOpen ? '断开' : '闭合'}</text>
      <circle cx="202" cy="39" r="4" fill={p.topology?.probeBranch ? '#ffc445' : '#767c7a'}/>
      <text x="212" y="43" fill="#e6eee7" fontSize="9" textAnchor="start">{p.topology?.probeBranch ? '通' : '断'}</text>
    </g>
    <g transform="translate(741 172)">
      <rect width="256" height="52" rx="9" fill="#1c282e" opacity=".94" stroke="#d8c99b"/>
      <text x="12" y="17" fill="#fff" fontSize="9" fontWeight="700">叠加载荷测量 · 最大 800 ms</text>
      <circle cx="16" cy="36" r="4" fill={pulse?.status === 'success' ? '#39da94' : pulse?.status === 'failed' ? '#f14348' : pulse?.status === 'running' ? '#ffd448' : '#79817c'}/>
      <text x="26" y="40" fill="#eef1e9" fontSize="8.5">{pulse?.status === 'success' ? '测量有效' : pulse?.status === 'failed' ? pulse.reason : pulse?.status === 'running' ? '等待稳定样本' : '等待测量请求'}</text>
      <text x="249" y="40" fill="#dfe6df" fontSize="8" textAnchor="end">{pulse?.status === 'success' && Number.isFinite(pulse.impedanceOhm) ? `R ${pulse.impedanceOhm.toFixed(3)} Ω` : `脉冲 ${Math.min(800, pulse?.elapsedMs || 0)} ms`}</text>
    </g>
    <g transform="translate(31 680)">
      <text fill="#fcf1d8" fontSize="9">电气路径按器件拓扑计算 · 线缆和器件位置为参考照片的示意复原</text>
      <text x="1019" textAnchor="end" fill="#fcf1d8" fontSize="9">K1 {p.probePowerW > 0 ? `${p.probePowerW.toFixed(0)} W` : '0 W'}  ·  K2 {p.loadPowerW > 0 ? `${p.loadPowerW.toFixed(0)} W` : '0 W'}  ·  Rc损耗 {p.contactLossW?.toFixed(2) ?? '0.00'} W</text>
    </g>
  </g>
}

/** SVG scene assembled from project photographs and the V3 electrical topology. */
export const PrototypeBoard = memo(function PrototypeBoard({
  physical = {}, leds = {}, buzzer = false, k1, k2, pulse, mode = 'simulation',
}) {
  const p = physical || {}
  const sensorOnline = p.temperatureOnline
  const relayDetail = state => state === true ? '闭合' : state === false ? '断开' : '未知'
  return <div className="og-rig-wrap">
    <svg className="og-rig-svg" viewBox="0 0 1080 700" role="img"
      aria-labelledby="og-rig-title og-rig-desc">
      <title id="og-rig-title">触安 V3.0 实物台架物理状态仿真</title>
      <desc id="og-rig-desc">木质安装板上的真实布局复原，含五孔插座、双继电器、两只并联铝壳探测电阻、HLW8032、隔离电源、STM32G431、温度探头和电气支路。支路导通、计量、温度和保护状态由工程物理模型驱动。</desc>
      <Materials/>
      <rect width="1080" height="700" fill="#b1a59a"/>
      <path d="M0 0H1080V700H0Z" fill="url(#rig-wood)" opacity=".22"/>
      <g transform="translate(0 7)" filter={finish('shadow')}>
        <rect x="21" y="15" width="1038" height="657" rx="16" fill="#b48750"/>
        <rect x="21" y="9" width="1038" height="658" rx="14" fill={finish('wood')} stroke="#dac293" strokeWidth="2"/>
        <rect x="22" y="10" width="1036" height="656" rx="14" fill="url(#rig-grain)" stroke="#fff7e1" strokeOpacity=".75"/>
        <Screws large x={44} y={33} w={992} h={610}/>
        <text x="70" y="51" fill="#76532f" fontSize="13" fontWeight="800" letterSpacing="2">OUTLETGUARD  V3.0  ·  原型台架布局</text>
        <text x="932" y="51" fill="#76532f" fontSize="10" fontWeight="700">REROUTED ENGINEERING RIG</text>
      </g>
      <g transform="translate(0 7)">
        <Harness physical={p}/>
        <InputParts heat physical={p}/>
        <g transform="translate(95 445)"><Socket voltage={p.sourceVoltageV} fault={p.thermalCutoutOpen}/></g>
        <PowerSupply x={318} y={296}/>
        <MeterBoard x={310} y={451} physical={p}/>
        <DualRelay x={286} y={79} physical={p}/>
        <DevBoard x={550} y={278} leds={leds} buzzer={buzzer} physical={p}/>
        <ControlTerminalPanel x={782} y={351} physical={p}/>
        <SensorProbe x={977} y={207} temperature={p.boardTempC} online={sensorOnline}/>
        <g transform="translate(786 274)" {...raised}>
          <rect x="-6" y="-4" width="86" height="56" rx="6" fill="url(#rig-ceramic)" stroke="#777"/>
          <path d="M5 13h63M5 22h63M5 31h63" stroke="#b6b2a8"/>
          <circle cx="7" cy="12" r="3" fill="url(#rig-brass)"/><circle cx="66" cy="32" r="3" fill="url(#rig-brass)"/>
          <text x="39" y="46" textAnchor="middle" fontSize="7" fill="#605a50">NTA8A01 RS232</text>
        </g>
        <PhysicalBadges physical={p} k1={k1} k2={k2} pulse={pulse}/>
        <g transform="translate(866 220)">
          <rect x="-9" y="-8" width="160" height="28" rx="6" fill="#fbf8ea" opacity=".9"/>
          <text x="0" y="11" fill="#526057" fontSize="9" fontWeight="700">插座实际负载由 K2 供电</text>
        </g>
      </g>
      {mode === 'hardware' && <g transform="translate(39 72)">
        <rect width="213" height="25" rx="7" fill="#11344d"/>
        <text x="11" y="17" fontSize="10" fill="#e4f0f7">实机显示 · 继电器触点无反馈</text>
      </g>}
    </svg>
  </div>
})
