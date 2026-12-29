import './simulator.css'
import PhysicalRig3D from './PhysicalRig3D'
import { meterStatus } from './fieldMapping'

export { default as DeviceManagerPanel } from './DeviceManagerPanel'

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

function relayDetail(command, stuck, refused, hardware) {
  if (hardware) {
    if (stuck && refused) return '主机报冲突'
    if (stuck) return '主机报粘连'
    if (refused) return '主机报拒动'
    return `主机回报 ${statusText(command)}`
  }
  if (stuck && refused) return '故障冲突'
  if (stuck) return command === false ? '粘连覆盖·接通' : '粘连注入·接通'
  if (refused) return command === true ? '拒动覆盖·断开' : '拒动注入·断开'
  return statusText(command)
}

function formatValue(value, digits, unit) {
  return value === null ? '—' : `${value.toFixed(digits)}${unit}`
}

export function SimulatorPanel({ state = {}, mode = 'simulation', noDrop }) {
  const source = state ?? {}
  const hardware = mode === 'hardware'
  const readings = source.values ?? source.telemetry ?? source.readings ?? source
  const outputs = source.outputs ?? source.relays ?? {}
  const meter = source.meter ?? source.devices?.meter ?? {}
  const temperature = source.temperature ?? source.devices?.temperature ?? {}
  const k1 = readBoolean(outputs.k1, outputs.K1, source.k1, source.probe)
  const k2 = readBoolean(outputs.k2, outputs.K2, source.k2, source.load)
  const faults = source.faults ?? {}
  const k1Detail = relayDetail(k1, faults.k1Stuck, faults.k1Refused, hardware)
  const k2Detail = relayDetail(k2, faults.k2Stuck, faults.k2Refused, hardware)
  const voltage = readNumber(readings.voltageV, readings.v, meter.voltageV)
  const current = readNumber(readings.currentA, readings.i, meter.currentA)
  const power = readNumber(readings.powerW, readings.activePowerW, readings.p, meter.powerW)
  const temp = readNumber(readings.temperatureC, readings.tempC, readings.t, temperature.temperatureC)
  const impedance = readNumber(source.pulse?.impedanceOhm, readings.impedanceOhm, source.measurement?.impedanceOhm, source.impedanceOhm)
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
      <h2 id="og-simulator-heading">设备状态</h2>
      <span className={`og-sim-badge ${hardware ? 'og-hardware' : ''}`}><span aria-hidden="true" />{hardware ? '实机状态（主机回报）' : '模拟状态'}</span>
    </header>
    <div className={`og-sim-notice ${hardware ? 'og-hardware' : ''}`} role="note">
      <span className="og-sim-notice-icon" aria-hidden="true">{hardware ? 'LIVE' : 'SIM'}</span>
      <span>{hardware ? '显示主机回报的命令状态，当前硬件没有继电器触点反馈' : '按器件拓扑与一阶电热模型计算，不代表实体开发板反馈'}</span>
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
    <PhysicalRig3D physical={source.physical} outputs={outputs} mode={mode} />
    <div className="og-sim-summary">
      <div className="og-sim-reading"><span>电压</span><strong>{formatValue(voltage, 2, ' V')}</strong></div>
      <div className="og-sim-reading"><span>电流</span><strong>{formatValue(current, 3, ' A')}</strong></div>
      <div className="og-sim-reading"><span>有功功率</span><strong>{formatValue(power, 1, ' W')}</strong></div>
      <div className="og-sim-reading"><span>温度</span><strong>{formatValue(temp, 1, ' °C')}</strong></div>
      <div className={`og-sim-reading ${!noDrop && source.measurement?.valid === false ? 'og-reading-invalid' : ''}`}><span>{noDrop ? '未检出压降' : '接触阻抗'}</span><strong>{noDrop ? '0.000 Ω' : formatValue(impedance, 3, ' Ω')}</strong></div>
    </div>
    <footer className="og-sim-footer">
      <span className={meterOnline === false ? 'og-status-error' : 'og-status-good'}>
        HLW8032 {hardware ? meterStatus(meterOnline, source.meterError, source.boot?.label) : meterOnline === undefined ? '状态未知' : meterOnline ? '模拟在线' : '模拟异常'}
      </span>
      <span className={temperatureOnline === false ? 'og-status-error' : 'og-status-good'}>
        NTA8A01 {temperatureOnline === undefined ? '状态未知' : temperatureOnline ? (hardware ? '在线' : '模拟在线') : (hardware ? '温度数据异常' : '模拟异常')}
      </span>
      {fault && <span className="og-status-error">{hardware ? '串口异常' : '仿真串口异常'}</span>}
      {!noDrop && source.measurement?.valid === false && <span className="og-status-error">阻抗结果无效</span>}
      <span>K1 {k1Detail}</span>
      <span>K2 {k2Detail}</span>
    </footer>
  </section>
}

export default SimulatorPanel
