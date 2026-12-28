import {
  DEFAULT_DEVICE_HOOK_VALUES,
  mergeDeviceHookValues,
  normalizeDeviceHookValues,
} from './deviceHooks'
import './simulator.css'

const readBoolean = (...candidates) => candidates.find(value => typeof value === 'boolean')
const readNumber = (...candidates) => {
  for (const value of candidates) {
    if (value === null || value === undefined || value === '') continue
    const number = typeof value === 'number' ? value : Number(value)
    if (Number.isFinite(number)) return number
  }
  return null
}

function statusText(value, onText = '接通', offText = '断开') {
  return value === true ? onText : value === false ? offText : '未知'
}

function relayResult(command, stuck, refused, hardware) {
  if (hardware) {
    const detail = stuck && refused ? '主机报冲突'
      : stuck ? '主机报粘连'
        : refused ? '主机报拒动'
          : `主机回报 ${statusText(command)}`
    return { active: command, detail, faulted: Boolean(stuck || refused) }
  }
  if (stuck && refused) return { active: undefined, detail: '故障冲突', faulted: true }
  if (stuck) return {
    active: true,
    detail: command === false ? '粘连覆盖·接通' : '粘连注入·接通',
    faulted: true,
  }
  if (refused) return {
    active: false,
    detail: command === true ? '拒动覆盖·断开' : '拒动注入·断开',
    faulted: true,
  }
  return { active: command, detail: statusText(command), faulted: false }
}

function formatValue(value, digits, unit) {
  return value === null ? '—' : `${value.toFixed(digits)}${unit}`
}

function Relay({ x, y, name, active, detail, faulted }) {
  const stateClass = active === true ? 'og-active' : active === false ? 'og-inactive' : 'og-unknown'
  return <g className={`og-svg-device ${stateClass} ${faulted ? 'og-faulted' : ''}`}>
    <rect x={x} y={y} width="89" height="48" rx="9" className="og-svg-relay"
      style={faulted ? { stroke: '#c85b5b', strokeWidth: 1.8 } : undefined} />
    <text x={x + 12} y={y + 20} className="og-svg-label">{name}</text>
    <text x={x + 12} y={y + 37} className="og-svg-micro"
      style={faulted ? { fill: '#b54146', fontWeight: 700 } : undefined}>{detail}</text>
    <circle cx={x + 74} cy={y + 16} r="4" className="og-svg-indicator" />
    <path d={`M${x + 11} ${y + 28}h20m7 0h18m-18 0 14-10`} className="og-svg-contact" />
  </g>
}

function DeviceBlock({ x, y, width, title, subtitle, className = '' }) {
  return <g className={`og-svg-module ${className}`}>
    <rect x={x} y={y} width={width} height="47" rx="8" />
    <text x={x + 12} y={y + 20} className="og-svg-label">{title}</text>
    <text x={x + 12} y={y + 36} className="og-svg-micro">{subtitle}</text>
  </g>
}

function StatusLed({ x, y, label, color, active }) {
  const stateClass = active === true ? 'og-lit' : active === undefined ? 'og-unknown' : ''
  return <g className={`og-svg-led ${stateClass}`}>
    <circle cx={x} cy={y} r="8" style={{ '--og-led-color': color }} />
    <text x={x + 14} y={y + 4} className="og-svg-micro">{label}</text>
  </g>
}

function BoardDiagram({ k1, k2, k1Detail, k2Detail, k1Faulted, k2Faulted, leds, buzzer, mode }) {
  const hardware = mode === 'hardware'
  return <svg className="og-board-svg" viewBox="0 0 760 425" role="img" aria-labelledby="og-board-title og-board-description">
    <title id="og-board-title">触安主机二维状态仿真</title>
    <desc id="og-board-description">功能路径示意图。K1控制探测支路，K2控制主负载路径，LED和蜂鸣器显示模拟输出状态。</desc>
    <defs>
      <linearGradient id="ogBoardGradient" x1="0" x2="1" y1="0" y2="1">
        <stop offset="0" stopColor="#183b54" />
        <stop offset="1" stopColor="#0b2237" />
      </linearGradient>
    </defs>
    <rect x="124" y="50" width="520" height="326" rx="23" className="og-board" fill="url(#ogBoardGradient)" />
    <text x="150" y="76" className="og-board-mark">OUTLETGUARD · V3.0</text>
    <text x="557" y="76" textAnchor="end" className="og-board-mark og-board-rev">STATE VIEW</text>

    {/* Functional main path from meter through K2 to the load output. */}
    <path d="M31 137H119M214 137H285" className="og-wire og-wire-base" />
    <path d="M374 137H714" className={`og-wire og-wire-base ${k2 === true ? 'og-wire-live' : ''}`} />
    <path d="M31 322H714" className="og-wire og-wire-base" />
    <path d="M31 137H119M214 137H285M374 137H714" className={`og-wire og-wire-hot ${k2 === true ? 'og-wire-live' : k2 === false ? 'og-wire-muted' : ''}`} />
    <path d="M263 137V217H282M371 241H397V322" className={`og-wire og-wire-branch ${k1 === true ? 'og-wire-live' : k1 === false ? 'og-wire-muted' : ''}`} />
    <path d="M31 322H124" className="og-wire og-wire-neutral" />
    <text x="26" y="119" className="og-svg-port">L · 输入</text>
    <text x="26" y="348" className="og-svg-port">N · 输入</text>
    <text x="712" y="119" textAnchor="end" className="og-svg-port">负载输出</text>

    <DeviceBlock x={128} y={105} width={86} title="HLW8032" subtitle="电量计" className="og-meter-block" />
    <Relay x={285} y={113} name="K2 主继电器" active={k2} detail={k2Detail} faulted={k2Faulted} />
    <Relay x={192} y={217} name="K1 探测继电器" active={k1} detail={k1Detail} faulted={k1Faulted} />
    <g className={`og-svg-module ${k1 === true ? 'og-probe-live' : ''}`}>
      <rect x="302" y="218" width="69" height="47" rx="8" />
      <path d="M316 231h7l5 20 7-20 7 20 7-20h7" className="og-svg-resistor" />
      <text x="336" y="281" textAnchor="middle" className="og-svg-micro">Rprobe</text>
    </g>

    <rect x="401" y="176" width="125" height="87" rx="13" className="og-mcu" />
    <text x="463.5" y="207" textAnchor="middle" className="og-mcu-name">STM32</text>
    <text x="463.5" y="227" textAnchor="middle" className="og-svg-micro">G431CBT6</text>
    <g className="og-mcu-pins">
      {Array.from({ length: 5 }, (_, i) => <rect key={`left-${i}`} x="395" y={187 + i * 13} width="6" height="4" rx="1" />)}
      {Array.from({ length: 5 }, (_, i) => <rect key={`right-${i}`} x="526" y={187 + i * 13} width="6" height="4" rx="1" />)}
    </g>
    <path d="M214 128H237V97H373V176M511 137V157H535V174M526 219H579V251" className="og-wire og-signal-wire" />

    <DeviceBlock x={548} y={93} width={83} title="USART1" subtitle="计量接收" className="og-uart-block" />
    <DeviceBlock x={548} y={176} width={83} title="NTA8A01" subtitle="温度模块" className="og-temp-block" />
    <path d="M579 223v25m-8 0h16m-12 6h8m-5 6h2" className="og-thermistor" />
    <text x="601" y="260" className="og-svg-micro">NTC</text>

    <StatusLed x={168} y={290} label="绿" color="#39d9a4" active={leds.green} />
    <StatusLed x={213} y={290} label="黄" color="#ffc24d" active={leds.yellow} />
    <StatusLed x={258} y={290} label="红" color="#ff6270" active={leds.red} />
    <g className={`og-buzzer ${buzzer === true ? 'og-buzzing' : ''}`} transform="translate(468 292)">
      <path d="M0 10h11l14-11v31L11 19H0z" />
      <path d="M31 8q8 7 0 14m7-20q14 13 0 26" />
      <text x="0" y="48" className="og-svg-micro">蜂鸣器 {statusText(buzzer, '鸣叫', '静音')}</text>
    </g>
    <text x="148" y="357" className="og-board-note">功能关系示意 · 非接线图</text>
    <text x="626" y="357" textAnchor="end" className="og-board-note">{hardware ? '主机回报 · 无触点反馈' : '所有状态均为仿真'}</text>
  </svg>
}

/** 2D functional state view. Input state is read-only and always labelled simulated. */
export function SimulatorPanel({ state = {}, mode = 'simulation' }) {
  const source = state ?? {}
  const hardware = mode === 'hardware'
  const readings = source.values ?? source.telemetry ?? source.readings ?? source
  const outputs = source.outputs ?? source.relays ?? {}
  const meter = source.meter ?? source.devices?.meter ?? {}
  const temperature = source.temperature ?? source.devices?.temperature ?? {}
  const k1 = readBoolean(outputs.k1, outputs.K1, source.k1, source.probe)
  const k2 = readBoolean(outputs.k2, outputs.K2, source.k2, source.load)
  const faults = source.faults ?? {}
  const k1Result = relayResult(k1, faults.k1Stuck, faults.k1Refused, hardware)
  const k2Result = relayResult(k2, faults.k2Stuck, faults.k2Refused, hardware)
  const leds = {
    green: readBoolean(outputs.ledGreen, outputs.green, source.ledGreen, source.leds?.green),
    yellow: readBoolean(outputs.ledYellow, outputs.yellow, source.ledYellow, source.leds?.yellow),
    red: readBoolean(outputs.ledRed, outputs.red, source.ledRed, source.leds?.red),
  }
  const buzzer = readBoolean(outputs.buzzer, source.buzzer)
  const voltage = readNumber(readings.voltageV, readings.v, meter.voltageV)
  const current = readNumber(readings.currentA, readings.i, meter.currentA)
  const power = readNumber(readings.powerW, readings.activePowerW, readings.p, meter.powerW)
  const temp = readNumber(readings.temperatureC, readings.tempC, readings.t, temperature.temperatureC)
  const impedance = readNumber(readings.impedanceOhm, source.measurement?.impedanceOhm, source.impedanceOhm)
  const meterOnline = readBoolean(source.devices?.meterOnline, meter.online)
  const temperatureOnline = readBoolean(source.devices?.temperatureOnline, temperature.online)
  const eventTime = source.simulatedAt ?? source.receivedAt ?? source.updatedAt
  const sampleTime = eventTime === undefined ? '等待输入' : new Date(eventTime).toLocaleTimeString()
  const fault = Boolean(faults.serialError)
  const activeFaults = [
    faults.k1Stuck && 'K1 触点粘连',
    faults.k1Refused && 'K1 拒动',
    faults.k2Stuck && 'K2 触点粘连',
    faults.k2Refused && 'K2 拒动',
    faults.serialError && 'USART2 通信异常',
  ].filter(Boolean)
  const healthLabels = { healthy: '正常', watch: '观察', degraded: '需检查', critical: '风险较高', unknown: '待确认' }
  const operatingLabels = { normal_load: '常规负载', high_load: '大负载', thermal_risk: '温升异常', meter_fault: '计量故障', sensor_fault: '传感器故障', idle: '空载', unknown: '待确认' }
  const health = source.health ? healthLabels[source.health] || source.health : ''
  const operating = source.operating ? operatingLabels[source.operating] || source.operating : ''

  return <section className="og-panel og-simulator-panel" aria-labelledby="og-simulator-heading">
    <header className="og-panel-heading">
      <div>
        <p className="og-eyebrow">硬件状态预览</p>
        <h2 id="og-simulator-heading">主机二维仿真</h2>
      </div>
      <span className={`og-sim-badge ${hardware ? 'og-hardware' : ''}`}><span aria-hidden="true" />{hardware ? '实机状态（主机回报）' : '模拟状态'}</span>
    </header>
    <div className={`og-sim-notice ${hardware ? 'og-hardware' : ''}`} role="note">
      <span className="og-sim-notice-icon" aria-hidden="true">{hardware ? 'LIVE' : 'SIM'}</span>
      <span>{hardware ? '显示主机回报的命令状态，当前硬件没有继电器触点反馈' : '前端仿真输入与输出，不代表实体开发板反馈'}</span>
      <span className="og-sim-time">{sampleTime}</span>
    </div>
    {(health || operating || source.tripRequested) && <div className={`og-sim-assessment ${source.tripRequested ? 'og-assessment-trip' : ''}`}>
      {health && <span>健康 <strong>{health}</strong></span>}
      {operating && <span>工况 <strong>{operating}</strong></span>}
      {source.tripRequested && <b>保护状态：K2 仿真断开</b>}
    </div>}
    {activeFaults.length > 0 && <div className="og-sim-notice og-active-faults" role="status" aria-live="polite"
      style={{ borderColor: '#ebc5c7', background: '#fff6f6', color: '#983c43' }}>
      <span className="og-status-error"><strong>{hardware ? '主机报告故障' : '仿真故障注入已激活'}</strong></span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {activeFaults.map(label => <span key={label} style={{ padding: '3px 7px', border: '1px solid #edc9cb', borderRadius: 999, background: '#fff', fontSize: 10 }}>{label}</span>)}
      </div>
    </div>}
    <div className="og-board-wrap"><BoardDiagram k1={k1Result.active} k2={k2Result.active} k1Detail={k1Result.detail} k2Detail={k2Result.detail} k1Faulted={k1Result.faulted} k2Faulted={k2Result.faulted} leds={leds} buzzer={buzzer} mode={mode} /></div>
    <div className="og-sim-summary">
      <div className="og-sim-reading"><span>电压</span><strong>{formatValue(voltage, 2, ' V')}</strong></div>
      <div className="og-sim-reading"><span>电流</span><strong>{formatValue(current, 3, ' A')}</strong></div>
      <div className="og-sim-reading"><span>有功功率</span><strong>{formatValue(power, 1, ' W')}</strong></div>
      <div className="og-sim-reading"><span>温度</span><strong>{formatValue(temp, 1, ' °C')}</strong></div>
      <div className={`og-sim-reading ${source.measurement?.valid === false ? 'og-reading-invalid' : ''}`}><span>接触阻抗</span><strong>{formatValue(impedance, 2, ' Ω')}</strong></div>
    </div>
    <footer className="og-sim-footer">
      <span className={meterOnline === false ? 'og-status-error' : 'og-status-good'}>
        HLW8032 {meterOnline === undefined ? '状态未知' : meterOnline ? (hardware ? '主机在线' : '模拟在线') : (hardware ? '主机异常' : '模拟异常')}
      </span>
      <span className={temperatureOnline === false ? 'og-status-error' : 'og-status-good'}>
        NTA8A01 {temperatureOnline === undefined ? '状态未知' : temperatureOnline ? (hardware ? '主机在线' : '模拟在线') : (hardware ? '主机异常' : '模拟异常')}
      </span>
      {fault && <span className="og-status-error">{hardware ? '串口异常' : '仿真串口异常'}</span>}
      {source.measurement?.valid === false && <span className="og-status-error">阻抗结果无效</span>}
      <span>K1 {k1Result.detail}</span>
      <span>K2 {k2Result.detail}</span>
    </footer>
  </section>
}

export default SimulatorPanel

/**
 * External sensor/output hook controls for the simulator only.
 * `onChange` receives the complete normalized snapshot for controlled parents.
 */
export function DeviceManagerPanel({ values, onChange, disabled = false }) {
  const hookValues = normalizeDeviceHookValues(values)
  const updateGroup = (group, key, value) => {
    if (disabled) return
    onChange?.(mergeDeviceHookValues(hookValues, { [group]: { ...hookValues[group], [key]: value } }))
  }
  const applyPreset = (patch) => {
    if (!disabled) onChange?.(mergeDeviceHookValues(hookValues, patch))
  }
  const setNumber = (group, key, raw) => {
    if (raw === '') return
    updateGroup(group, key, Number(raw))
  }
  const reset = () => {
    if (!disabled) onChange?.(normalizeDeviceHookValues(DEFAULT_DEVICE_HOOK_VALUES))
  }

  return <section className="og-panel og-manager-panel" aria-labelledby="og-manager-heading">
    <header className="og-panel-heading">
      <div>
        <p className="og-eyebrow">外接模拟输入</p>
        <h2 id="og-manager-heading">设备管理</h2>
      </div>
      <div className="og-manager-header-actions">
        <span className="og-sim-badge"><span aria-hidden="true" />HOOK</span>
        <button type="button" className="og-manager-reset" disabled={disabled} onClick={reset}>恢复默认</button>
      </div>
    </header>
    <div className={`og-sim-notice ${disabled ? 'og-manager-locked' : ''}`} role="note">
      <span className="og-sim-notice-icon" aria-hidden="true">HOOK</span>
      <span>{disabled ? '实机模式下 hook 不生效，当前展示值不会注入设备' : '仅向前端仿真注入设备状态，不连接或控制实体硬件'}</span>
    </div>

    <div className={`og-manager-body ${disabled ? 'og-manager-disabled' : ''}`} aria-disabled={disabled}>
      <section className="og-manager-group" aria-labelledby="og-hook-meter-heading">
        <h3 id="og-hook-meter-heading"><span className="og-manager-icon">W</span>HLW8032 电量计输入</h3>
        <div className="og-manager-fields">
          <label className="og-manager-field">电压 · V
            <input type="number" min="0" max="300" step="0.01" value={hookValues.meter.voltageV} disabled={disabled} aria-label="模拟电压，伏特" onChange={event => setNumber('meter', 'voltageV', event.target.value)} />
          </label>
          <label className="og-manager-field">电流 · A
            <input type="number" min="0" max="32" step="0.001" value={hookValues.meter.currentA} disabled={disabled} aria-label="模拟电流，安培" onChange={event => setNumber('meter', 'currentA', event.target.value)} />
          </label>
          <label className="og-manager-field">有功功率 · W
            <input type="number" min="0" max="7360" step="0.1" value={hookValues.meter.powerW} disabled={disabled} aria-label="模拟有功功率，瓦特" onChange={event => setNumber('meter', 'powerW', event.target.value)} />
          </label>
          <label className="og-manager-field">功率因数 · PF
            <input type="number" min="0" max="1" step="0.01" value={hookValues.meter.powerFactor} disabled={disabled} aria-label="模拟功率因数" onChange={event => setNumber('meter', 'powerFactor', event.target.value)} />
          </label>
        </div>
        <div className="og-manager-switches">
          <HookSwitch disabled={disabled} label="模块在线" checked={hookValues.meter.online} onChange={value => updateGroup('meter', 'online', value)} />
          <HookSwitch disabled={disabled} label="帧校验错误" checked={hookValues.meter.frameError} onChange={value => updateGroup('meter', 'frameError', value)} />
          <HookSwitch disabled={disabled} label="校准异常" checked={hookValues.meter.calibrationFault} onChange={value => updateGroup('meter', 'calibrationFault', value)} />
          <HookSwitch disabled={disabled} label="数据陈旧" checked={hookValues.meter.stale} onChange={value => updateGroup('meter', 'stale', value)} />
        </div>
      </section>

      <section className="og-manager-group" aria-labelledby="og-hook-temp-heading">
        <h3 id="og-hook-temp-heading"><span className="og-manager-icon">°C</span>NTA8A01 温度输入</h3>
        <div className="og-manager-fields">
          <label className="og-manager-field">探头温度 · °C
            <input type="number" min="-40" max="200" step="0.1" value={hookValues.temperature.temperatureC} disabled={disabled} aria-label="模拟温度，摄氏度" onChange={event => setNumber('temperature', 'temperatureC', event.target.value)} />
          </label>
          <div className="og-manager-field"><span>输入来源</span><output className="og-manager-source">仿真 hook</output></div>
        </div>
        <div className="og-manager-switches">
          <HookSwitch disabled={disabled} label="模块在线" checked={hookValues.temperature.online} onChange={value => updateGroup('temperature', 'online', value)} />
          <HookSwitch disabled={disabled} label="探头开路" checked={hookValues.temperature.probeOpen} onChange={value => updateGroup('temperature', 'probeOpen', value)} />
          <HookSwitch disabled={disabled} label="Modbus 超时" checked={hookValues.temperature.timeout} onChange={value => updateGroup('temperature', 'timeout', value)} />
          <HookSwitch disabled={disabled} label="CRC 错误" checked={hookValues.temperature.crcError} onChange={value => updateGroup('temperature', 'crcError', value)} />
          <HookSwitch disabled={disabled} label="数据陈旧" checked={hookValues.temperature.stale} onChange={value => updateGroup('temperature', 'stale', value)} />
        </div>
      </section>

      <section className="og-manager-group" aria-labelledby="og-hook-measurement-heading">
        <h3 id="og-hook-measurement-heading"><span className="og-manager-icon">Ω</span>健康测量输入</h3>
        <div className="og-manager-fields">
          <label className="og-manager-field">接触阻抗 · Ω
            <input type="number" min="0" max="5" step="0.01" value={hookValues.measurement.impedanceOhm} disabled={disabled} aria-label="模拟接触阻抗，欧姆" onChange={event => setNumber('measurement', 'impedanceOhm', event.target.value)} />
          </label>
          <div className="og-manager-field"><span>结果状态</span><output className={`og-manager-source ${hookValues.measurement.valid ? '' : 'og-invalid-source'}`}>{hookValues.measurement.valid ? '有效' : '无效'}</output></div>
        </div>
        <div className="og-manager-switches">
          <HookSwitch disabled={disabled} label="测量结果有效" checked={hookValues.measurement.valid} onChange={value => updateGroup('measurement', 'valid', value)} />
        </div>
      </section>

      <section className="og-manager-group" aria-labelledby="og-hook-output-heading">
        <h3 id="og-hook-output-heading"><span className="og-manager-icon">IO</span>模拟板级输出</h3>
        <div className="og-manager-switches">
          <HookSwitch disabled={disabled} label="K1 探测支路" checked={hookValues.outputs.k1} onChange={value => updateGroup('outputs', 'k1', value)} />
          <HookSwitch disabled={disabled} label="K2 主负载" checked={hookValues.outputs.k2} onChange={value => updateGroup('outputs', 'k2', value)} />
          <HookSwitch disabled={disabled} label="绿灯" checked={hookValues.outputs.ledGreen} onChange={value => updateGroup('outputs', 'ledGreen', value)} />
          <HookSwitch disabled={disabled} label="黄灯" checked={hookValues.outputs.ledYellow} onChange={value => updateGroup('outputs', 'ledYellow', value)} />
          <HookSwitch disabled={disabled} label="红灯" checked={hookValues.outputs.ledRed} onChange={value => updateGroup('outputs', 'ledRed', value)} />
          <HookSwitch disabled={disabled} label="蜂鸣器" checked={hookValues.outputs.buzzer} onChange={value => updateGroup('outputs', 'buzzer', value)} />
        </div>
      </section>

      <section className="og-manager-group" aria-labelledby="og-hook-fault-heading">
        <h3 id="og-hook-fault-heading"><span className="og-manager-icon">!</span>通信与继电器故障</h3>
        <div className="og-manager-switches">
          <HookSwitch disabled={disabled} label="串口异常" checked={hookValues.faults.serialError} onChange={value => updateGroup('faults', 'serialError', value)} />
          <HookSwitch disabled={disabled} label="K1 粘连" checked={hookValues.faults.k1Stuck} onChange={value => updateGroup('faults', 'k1Stuck', value)} />
          <HookSwitch disabled={disabled} label="K1 拒动" checked={hookValues.faults.k1Refused} onChange={value => updateGroup('faults', 'k1Refused', value)} />
          <HookSwitch disabled={disabled} label="K2 粘连" checked={hookValues.faults.k2Stuck} onChange={value => updateGroup('faults', 'k2Stuck', value)} />
          <HookSwitch disabled={disabled} label="K2 拒动" checked={hookValues.faults.k2Refused} onChange={value => updateGroup('faults', 'k2Refused', value)} />
        </div>
      </section>

      <section className="og-manager-group og-manager-presets" aria-labelledby="og-hook-preset-heading">
        <h3 id="og-hook-preset-heading"><span className="og-manager-icon">SC</span>快速场景</h3>
        <div className="og-preset-buttons">
          <button type="button" disabled={disabled} onClick={() => applyPreset({ meter: { online: false } })}>电量计离线</button>
          <button type="button" disabled={disabled} onClick={() => applyPreset({ temperature: { probeOpen: true } })}>温度探头开路</button>
          <button type="button" disabled={disabled} onClick={() => applyPreset({ meter: { powerW: 38, currentA: 0.17 }, temperature: { temperatureC: 78 } })}>低功率高温</button>
          <button type="button" disabled={disabled} onClick={() => applyPreset({ faults: { k1Refused: true }, outputs: { k1: false } })}>K1 拒动</button>
        </div>
      </section>
    </div>
    <p className="og-manager-footnote"><strong>模拟安全提示</strong> 这些开关仅生成仿真输入和显示状态。它们不会操作真实继电器，也不会向主机固件注入数据。</p>
  </section>
}

function HookSwitch({ label, checked, onChange, disabled = false }) {
  return <label className="og-manager-switch">
    <input type="checkbox" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />
    <span>{label}</span>
  </label>
}
