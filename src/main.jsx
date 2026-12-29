import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Alert, Button, ConfigProvider, Modal, Segmented, Switch, Tag, Tooltip } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { Activity, ArrowDownToLine, Cable, CircleHelp, Cpu, PlugZap, ShieldCheck, Usb, Wifi, WifiOff } from 'lucide-react'
import { Phone } from './Mobile'
import SimulatorPanel, { DeviceManagerPanel } from './SimulatorPanel'
import { useDeviceHooks } from './deviceHooks'
import { SerialTransport } from './serialTransport'
import { fieldBoolean, fieldNumber, fieldText, healthGrade, measurementFailure, meterStatus, isNoDropResult, mobileHealthGrade, mobileImpedanceLabel, operatingState, telemetryTemperatureC } from './fieldMapping'
import { DEFAULT_DEVICE_CONFIG } from './healthAlgorithm'
import { advanceSimulation } from './simulationController'
import { PROBE_MAX_MS, PROBE_SETTLE_MS } from './simulationCore'
import './style.css'

const initialConfig = Object.freeze({
  ...DEFAULT_DEVICE_CONFIG,
  checkEnabled: true,
  checkPeriodMin: 1440,
  checkMinute: 720,
  checkDays: 127,
})

const emptyHardware = () => ({
  connected: false,
  latest: null,
  outputs: { k1: undefined, k2: undefined, ledGreen: undefined, ledYellow: undefined, ledRed: undefined, buzzer: undefined },
  devices: { meterOnline: undefined, temperatureOnline: undefined },
  measurement: { valid: undefined, pending: false, reason: '' },
  faultLatched: false,
  faultCode: 0,
  health: 'unknown',
  operating: 'unknown',
  boot: { label: '等待设备连接', detail: '主机启动阶段将在连接后读取', progress: 0 },
  config: null,
  error: '',
})

function timeText(timestamp = Date.now()) {
  return new Date(timestamp).toTimeString().slice(0, 8)
}

function formatReadings(values) {
  const as = (value, digits) => Number.isFinite(value) ? value.toFixed(digits) : '—'
  return `V ${as(values.voltageV, 2)}V · I ${as(values.currentA, 3)}A · P ${as(values.powerW, 1)}W · T ${as(values.temperatureC, 1)}°C`
}

function EventLog({ mode, events, protocolLog, onFetchDeviceLog, canFetch, deviceLog, deviceLogHasMore, deviceLogHasRequested }) {
  const exportLog = () => {
    const content = [
      `触安 OSafe OS · ${mode === 'simulation' ? '仿真会话' : '实机串口会话'}`,
      ...events.map(item => `${item.time} ${item.kind} ${item.text}`),
      ...deviceLog.map(item => `${item.time} DEVICE ${item.text}`),
      ...protocolLog.slice(-50).map(item => `${timeText(item.at)} ${item.direction} ${item.raw ?? item.text ?? ''}`),
    ].join('\r\n')
    const anchor = document.createElement('a')
    anchor.href = URL.createObjectURL(new Blob(['\uFEFF' + content], { type: 'text/plain;charset=utf-8' }))
    anchor.download = 'OSafe-设备会话日志.txt'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
  }
  return <section className="event-log-panel">
    <div className="event-log-head">
      <div><p className="event-log-eyebrow">运行与串口记录</p><h2>会话日志</h2></div>
      <div className="event-log-actions">
        <Button size="small" icon={<ArrowDownToLine size={15}/>} onClick={exportLog}>导出会话</Button>
        {mode === 'hardware' && <Button size="small" disabled={!canFetch || (deviceLogHasRequested && !deviceLogHasMore)} onClick={onFetchDeviceLog}>{deviceLogHasRequested ? (deviceLogHasMore ? '读取更多主机日志' : '已读取到最新记录') : '读取主机 Flash 日志'}</Button>}
      </div>
    </div>
    {mode === 'hardware' && <p className="log-source-note">浏览器会话日志与主机 Flash 日志分开显示。GPIO 状态是主机回报的命令态，没有继电器触点反馈。</p>}
    <div className="event-log-list">
      {[...events, ...deviceLog.slice().reverse().map(item => ({ ...item, kind: '主机 Flash' }))].slice(0, 14).map((item, index) =>
        <div className="event-log-row" key={`${item.time}-${item.kind}-${index}`}><time>{item.time}</time><b>{item.kind}</b><span>{item.text}</span></div>)}
      {!events.length && !deviceLog.length && <div className="event-log-empty"><CircleHelp size={16}/>暂无运行记录</div>}
    </div>
  </section>
}

function HardwareManager({ hardware, linkState, lastSeen, onClearFault, onRunMeasurement, onCancelMeasurement, noDrop }) {
  const meterReady = hardware.devices?.meterOnline && hardware.latest?.valid
  const settings = hardware.config ?? {}
  const demoSupported = linkState === 'connected' && fieldBoolean(settings, ['DEMO_CD_CAP']) === true
  const [skipCooldown, setSkipCooldown] = useState(false)
  useEffect(() => {
    if (!demoSupported) setSkipCooldown(false)
  }, [demoSupported])
  const demoActive = demoSupported && skipCooldown
  const baseOhm = hardware.measurement?.baseOhm ?? fieldNumber(settings, ['BASE_R_MOHM'], 1000)
  const tripOhm = fieldNumber(settings, ['R_TRIP_MOHM'], 1000)
  const deltaTripOhm = fieldNumber(settings, ['DELTA_TRIP_MOHM'], 1000)
  const checks = [
    ['HLW8032 电量计', hardware.latest?.powerPending ? undefined : hardware.devices?.meterOnline,
      meterStatus(hardware.devices?.meterOnline, hardware.latest?.meterError, hardware.boot?.label)],
    ['NTA8A01 温度模块', hardware.devices?.temperatureOnline],
    ['串口链路', linkState === 'connected'],
    ['最近数据', hardware.latest && Date.now() - hardware.latest.receivedAt < 3000],
  ]
  return <section className="hardware-manager">
    <header className="tool-card-heading"><div><p>实体设备状态</p><h2>主机诊断</h2></div><Tag color={linkState === 'connected' ? 'green' : 'default'}>{linkState === 'connected' ? '真实串口' : '未连接'}</Tag></header>
    <div className="hardware-check-grid">{checks.map(([name, ok, status]) => {
      const label = status ?? (name === '串口链路' ? (ok ? '已连接' : '未连接')
        : name === '最近数据' ? (ok ? '新鲜' : hardware.latest ? '陈旧' : '暂无')
          : ok === undefined ? '待确认' : ok ? '在线' : '异常')
      return <div className="hardware-check" key={name}>
      <span className={'hardware-check-dot ' + (ok === true ? 'ok' : ok === undefined ? 'unknown' : 'off')}/><span>{name}</span><b>{label}</b>
    </div>})}</div>
    <div className="hardware-statusline"><span>最近数据</span><strong>{lastSeen || '—'}</strong><span>启动阶段</span><strong>{hardware.boot?.label || '等待状态'}</strong></div>
    <div className="hardware-statusline"><span>阻抗测量</span>
      {hardware.health === 'watch' && <Tag color="orange">主机阻抗预警</Tag>}
      {noDrop ? <strong>0.000 Ω · 未检出压降</strong> :
        <strong>{hardware.measurement?.pending ? (hardware.outputs.k1 ? '探测中' : hardware.measurement.reason) : hardware.measurement?.valid === true ? `有效 · ${hardware.measurement.impedanceOhm?.toFixed(3)} Ω` : hardware.measurement?.valid === false ? `无效 · ${hardware.measurement.reason}` : '尚无结果'}</strong>}
    </div>
    {tripOhm > 0 && deltaTripOhm > 0 && <div className="hardware-statusline">
      <span>阻抗基准</span><strong>{baseOhm > 0 ? `${baseOhm.toFixed(3)} Ω` : '未建立'}</strong>
      <span>跳闸条件</span><strong>总阻抗 ≥ {tripOhm.toFixed(3)} Ω 或增量 ≥ {deltaTripOhm.toFixed(3)} Ω</strong>
    </div>}
    <div className="hardware-action-row">
      {hardware.measurement?.pending
        ? <Button danger size="small" disabled={linkState !== 'connected'} onClick={onCancelMeasurement}>取消测量</Button>
        : <Button size="small" disabled={linkState !== 'connected' || !meterReady} onClick={() => onRunMeasurement(demoActive)}>立即运行测量</Button>}
      <div className="demo-cooldown">
        <Switch size="small" id="skip-probe-cooldown" checked={demoActive}
          disabled={!demoSupported || hardware.measurement?.pending} onChange={setSkipCooldown}/>
        <label htmlFor="skip-probe-cooldown">演示时跳过 10 秒冷却</label>
      </div>
      {demoActive && <span className="demo-cooldown-note">仅本次连接的手动测量跳过冷却。连续探测会积热。</span>}
      {linkState === 'connected' && hardware.config && !demoSupported && <span>当前固件不支持跳过冷却。</span>}
      <span>基线采集最长 5 秒，轻载最长 20 秒。K1 接通 {PROBE_SETTLE_MS / 1000} 秒后采样，收齐 4 帧稳定数据即断开，最长通电 {PROBE_MAX_MS / 1000} 秒。</span>
    </div>
    {hardware.faultLatched && <div className="hardware-fault-action">
      <span>{hardware.faultCode === 12
        ? '阻抗超限锁存（代码 12）。现场检查确认安全后，保持 K2 断开并重新测量。复测有效且低于跳闸阈值后才能人工解锁，解锁后 K2 仍断开。'
        : <>{hardware.faultCode === 1 ? '计量检查失败，主机已锁存保护（代码 1）。' : `主机故障锁存（代码 ${hardware.faultCode}）。`}确认现场已检查后可解除锁存，K2 会保持断开。</>}</span>
      <Button danger size="small" disabled={linkState !== 'connected' || !meterReady} onClick={onClearFault}>人工确认并解除锁存</Button>
    </div>}
    <div className="hardware-telemetry"><Cpu size={17}/><span>{hardware.latest ? formatReadings(hardware.latest) : '连接后读取设备快照与遥测。没有数据时保持未知，不以模拟值填充。'}{hardware.latest?.powerPending && ' · 负载切换中，等待新功率'}</span></div>
    <p className="hardware-warning">调试输出只展示固件 ACK 和 GPIO 命令状态。当前硬件没有 K1/K2 触点反馈，软件无法证明继电器实际吸合或负载已断电。</p>
  </section>
}

function App() {
  const [mode, setMode] = useState('simulation')
  const [linkState, setLinkState] = useState('disconnected')
  const [hardware, setHardware] = useState(emptyHardware)
  const [config, setConfig] = useState(initialConfig)
  const [settingsPending, setSettingsPending] = useState(false)
  const [settingsSaved, setSettingsSaved] = useState(true)
  const [protocolLog, setProtocolLog] = useState([])
  const [deviceLog, setDeviceLog] = useState([])
  const [deviceLogNextFrom, setDeviceLogNextFrom] = useState(0)
  const [deviceLogHasMore, setDeviceLogHasMore] = useState(true)
  const [deviceLogHasRequested, setDeviceLogHasRequested] = useState(false)
  const [events, setEvents] = useState([])
  const { values: hookValues, onChange: updateHooks, reset: resetHooks } = useDeviceHooks()
  const simulationRef = useRef(null)
  if (!simulationRef.current) simulationRef.current = advanceSimulation(null, hookValues, config, 0)
  const [simSimulation, setSimSimulation] = useState(simulationRef.current)
  const transportRef = useRef(null)
  const [simRows, setSimRows] = useState([])
  const [hardwareRows, setHardwareRows] = useState([])
  const lastSimTrip = useRef('')
  const lastSimRowAt = useRef(0)

  if (!transportRef.current) transportRef.current = new SerialTransport()
  const transport = transportRef.current
  const serialSupported = transport.supported
  const simPhysical = simSimulation.core.last
  const simSample = simSimulation.board
  // Older firmware emitted an explicit invalid NO_DROP instead of a successful zero.
  const noDrop = mode === 'hardware' && hardware.measurement?.noDrop && !hardware.measurement.pending
  const simBoardState = { ...simSample, pulse: simSimulation.pulse }
  const simAssessment = simSimulation.assessment
  const simSafetyActive = Boolean(simSimulation.tripReason)
  const simImpedance = Number.isFinite(simSimulation.pulse?.impedanceOhm)
    ? simSimulation.pulse.impedanceOhm
    : simSample.measurement?.impedanceOhm
  const addEvent = useCallback((text, kind = '设备', mobileText = text) => {
    setEvents(previous => [{ time: timeText(), kind, text, mobileText }, ...previous].slice(0, 40))
  }, [])

  useEffect(() => {
    const reason = simSimulation.tripReason
    if (reason && lastSimTrip.current !== reason) addEvent('仿真保护锁存：' + reason + '，继电器命令已断开', '仿真保护')
    lastSimTrip.current = reason
  }, [simSimulation.tripReason, addEvent])
  const applyHardwareFrame = useCallback(({ frame, receivedAt }) => {
    const { type, fields } = frame
    setProtocolLog(previous => [{ direction: 'rx', at: receivedAt, raw: frame.raw, type, fields }, ...previous].slice(0, 100))
    if (type === 'STATUS') {
      const outputs = {
        k1: fieldBoolean(fields, ['K1']),
        k2: fieldBoolean(fields, ['K2']),
        ledGreen: fieldBoolean(fields, ['LED_G', 'GREEN']),
        ledYellow: fieldBoolean(fields, ['LED_Y', 'YELLOW']),
        ledRed: fieldBoolean(fields, ['LED_R', 'RED']),
        buzzer: fieldBoolean(fields, ['BUZZER']),
      }
      const devices = {
        meterOnline: fieldBoolean(fields, ['METER_OK', 'HLW_OK']),
        temperatureOnline: fieldBoolean(fields, ['TEMP_OK', 'NTA_OK']),
      }
      setHardware(previous => ({
        ...previous,
        outputs: Object.fromEntries(Object.entries(outputs).map(([key, value]) => [key, value ?? previous.outputs[key]])),
        measurement: fields.OPERATING === 'MEASURING' && !previous.measurement.pending
          ? { pending: true, reason: '主机正在测量' } : previous.measurement,
        devices: Object.fromEntries(Object.entries(devices).map(([key, value]) => [key, value ?? previous.devices[key]])),
        health: healthGrade(fieldText(fields, ['HEALTH'], previous.health), previous.health),
        operating: operatingState(fieldText(fields, ['OPERATING', 'MODE'], previous.operating), previous.operating),
        faultLatched: fieldBoolean(fields, ['LOCK', 'FAULT_LATCHED']) ?? previous.faultLatched,
        faultCode: fieldNumber(fields, ['FAULT', 'FAULT_CODE']) ?? previous.faultCode,
        boot: { ...previous.boot, label: fieldText(fields, ['BOOT', 'STAGE'], previous.boot.label), progress: fieldNumber(fields, ['BOOT_PCT', 'PROGRESS']) ?? previous.boot.progress },
      }))
    } else if (type === 'MEASURE_RESULT') {
      if (isNoDropResult(fields)) {
        const measurement = { valid: false, pending: false, noDrop: true, receivedAt }
        setHardware(previous => ({ ...previous, measurement }))
        addEvent('未检出压降，显示按 0 Ω 计，未记录有效阻抗', '测量', '未检出压降，暂无有效阻抗')
        return
      }
      const valid = fieldText(fields, ['RESULT'], '') === 'OK'
      const impedanceOhm = fieldNumber(fields, ['R_OHM', 'R_MOHM', 'R_TOTAL_MOHM'], { R_MOHM: 1000, R_TOTAL_MOHM: 1000 })
      const selfResistanceOhm = fieldNumber(fields, ['R_SELF_OHM', 'R_SELF_MOHM'], { R_SELF_MOHM: 1000 })
      if (!valid || !Number.isFinite(impedanceOhm)) {
        const reason = measurementFailure(fields)
        setHardware(previous => ({ ...previous, measurement: { valid: false, pending: false, reason, receivedAt } }))
        addEvent(`测量失败：${reason}`, '测量')
        return
      }
      const baseOhm = fieldNumber(fields, ['BASE_R_MOHM'], 1000)
      const deltaR = fieldNumber(fields, ['DELTA_R_OHM', 'DELTA_R_MOHM'], { DELTA_R_MOHM: 1000 })
        ?? (baseOhm > 0 ? Math.max(0, impedanceOhm - baseOhm) : undefined)
      const measurement = { valid: true, pending: false, reason: '', impedanceOhm, selfResistanceOhm, baseOhm, deltaR, receivedAt }
      setHardware(previous => ({ ...previous, measurement }))
      setHardwareRows(previous => [...previous.slice(-119), {
        time: timeText(receivedAt), second: receivedAt,
        v: undefined, i: undefined, p: undefined, pf: undefined, t: undefined,
        load: undefined, probe: undefined,
        impedanceOhm,
        deltaR,
        measurementValid: true,
      }])
      addEvent(`阻抗测量完成：${impedanceOhm.toFixed(3)} Ω`, '测量', `接触阻抗 ${mobileImpedanceLabel(impedanceOhm)} Ω`)
    } else if (type === 'TELEMETRY') {
      const value = {
        voltageV: fieldNumber(fields, ['V', 'VOLTAGE_V', 'V_X100'], { V_X100: 100 }),
        currentA: fieldNumber(fields, ['I', 'CURRENT_A', 'I_MA'], { I_MA: 1000 }),
        powerW: fieldNumber(fields, ['P', 'POWER_W', 'P_X10'], { P_X10: 10 }),
        powerFactor: fieldNumber(fields, ['PF', 'PF_X100'], { PF_X100: 100 }),
        temperatureC: telemetryTemperatureC(fields),
        impedanceOhm: fieldNumber(fields, ['R_OHM', 'IMPEDANCE_OHM', 'R_MOHM', 'R_TOTAL_MOHM'], { R_MOHM: 1000, R_TOTAL_MOHM: 1000 }),
        selfResistanceOhm: fieldNumber(fields, ['R_SELF_OHM', 'R_SELF_MOHM'], { R_SELF_MOHM: 1000 }),
        valid: fieldBoolean(fields, ['VALID', 'OK']) ?? true,
        receivedAt,
      }
      const meterValid = fieldBoolean(fields, ['METER_VALID', 'METER_OK']) ?? value.valid
      const temperatureValid = fieldBoolean(fields, ['TEMP_VALID', 'TEMP_OK']) ?? (Number.isFinite(value.temperatureC) ? true : undefined)
      const readingsPresent = [value.voltageV, value.currentA, value.powerW].every(Number.isFinite)
      if (!value.valid || !meterValid || !readingsPresent) {
        const powerPending = meterValid && fields.METER_ERR === 'P_WAIT'
        setHardware(previous => ({
          ...previous,
          latest: {
            valid: false, receivedAt, powerPending, meterError: fields.METER_ERR,
            temperatureC: value.temperatureC,
            voltageV: powerPending ? value.voltageV : undefined,
            currentA: powerPending ? value.currentA : undefined,
          },
          devices: {
            ...previous.devices,
            meterOnline: fieldBoolean(fields, ['METER_OK', 'METER_VALID', 'METER_ONLINE', 'HLW_ONLINE']) ?? meterValid,
            ...(temperatureValid === undefined ? {} : { temperatureOnline: temperatureValid }),
          },
        }))
        return
      }
      const row = {
        time: timeText(receivedAt), second: receivedAt,
        v: value.voltageV, i: value.currentA, p: value.powerW,
        pf: value.powerFactor, t: value.temperatureC,
        load: fieldBoolean(fields, ['K2']), probe: fieldBoolean(fields, ['K1']),
        impedanceOhm: value.impedanceOhm,
        deltaR: fieldNumber(fields, ['DELTA_R_OHM', 'DELTA_R_MOHM'], { DELTA_R_MOHM: 1000 }),
      }
      setHardware(previous => ({
        ...previous, latest: value,
        health: healthGrade(fieldText(fields, ['HEALTH'], previous.health), previous.health),
        operating: operatingState(fieldText(fields, ['OPERATING', 'MODE'], previous.operating), previous.operating),
        devices: {
          ...previous.devices,
          meterOnline: true,
          ...(temperatureValid === undefined ? {} : { temperatureOnline: temperatureValid }),
        },
      }))
      setHardwareRows(previous => [...previous.slice(-119), row])
    } else if (type === 'CONFIG') {
      setHardware(previous => ({ ...previous, config: fields }))
      const mapped = {
        checkEnabled: fieldBoolean(fields, ['CHECK_ENABLED']) ?? config.checkEnabled,
        checkPeriodMin: fieldNumber(fields, ['PERIOD_MIN']) ?? config.checkPeriodMin,
        checkMinute: fieldNumber(fields, ['LOCAL_MIN']) ?? config.checkMinute,
        checkDays: fieldNumber(fields, ['WEEK_MASK']) ?? config.checkDays,
        alarmPowerW: fieldNumber(fields, ['POWER_WARN_W']) ?? config.alarmPowerW,
        cutPowerW: fieldNumber(fields, ['POWER_TRIP_W']) ?? config.cutPowerW,
        alarmTempC: fieldNumber(fields, ['TEMP_WARN_X10'], 10) ?? config.alarmTempC,
        cutTempC: fieldNumber(fields, ['TEMP_TRIP_X10'], 10) ?? config.cutTempC,
      }
      setConfig(previous => ({ ...previous, ...mapped }))
    } else if (type === 'EVENT') {
      const event = fieldText(fields, ['EVENT', 'NAME', 'CODE'], '主机状态变化')
      const stage = fieldText(fields, ['STAGE', 'BOOT'], '')
      const detail = fieldText(fields, ['DETAIL', 'REASON', 'MODULE'], '')
      const progress = fieldNumber(fields, ['PROGRESS', 'BOOT_PCT'])
      if (/BOOT|SELFTEST|SELF_TEST/i.test(event + stage)) {
        setHardware(previous => ({ ...previous, boot: {
          label: stage || event,
          progress: progress ?? (previous.boot.progress || 0),
          detail: detail || event,
        } }))
      }
      addEvent([event, stage, detail].filter(Boolean).join(' · '), '主机事件')
    } else if (type === 'LOG') {
      if (fields.NEXT_FROM !== undefined && fields.COUNT !== undefined) {
        setDeviceLogNextFrom(fieldNumber(fields, ['NEXT_FROM']) ?? 0)
        setDeviceLogHasMore(fieldBoolean(fields, ['MORE']) ?? false)
        setDeviceLogHasRequested(true)
      } else {
        const id = fieldNumber(fields, ['ID'])
        const code = fieldNumber(fields, ['CODE'])
        const utc = fieldNumber(fields, ['UTC'])
        const recordedResistance = code === 5 ? fieldNumber(fields, ['R_MOHM'], { R_MOHM: 1000 }) : undefined
        const readings = [
          Number.isFinite(fieldNumber(fields, ['V_X100'], { V_X100: 100 })) ? `V ${fieldNumber(fields, ['V_X100'], { V_X100: 100 }).toFixed(1)}V` : '',
          Number.isFinite(fieldNumber(fields, ['P_X10'], { P_X10: 10 })) ? `P ${fieldNumber(fields, ['P_X10'], { P_X10: 10 }).toFixed(1)}W` : '',
          code === 21 ? '未检出压降' : Number.isFinite(recordedResistance) ? `R ${recordedResistance.toFixed(3)}Ω` : '',
        ].filter(Boolean).join(' · ')
        const text = fieldText(fields, ['TEXT', 'EVENT', 'NAME'], [`记录 ${id ?? ''}`, Number.isFinite(code) ? `事件码 ${code}` : '', readings].filter(Boolean).join(' · ') || frame.raw)
        const time = Number.isFinite(utc) && utc > 0 ? new Date(utc * 1000).toLocaleString() : fieldText(fields, ['TIME'], timeText(receivedAt))
        setDeviceLog(previous => [...previous, { time, text }].slice(-100))
      }
    }
  }, [addEvent, config])

  useEffect(() => {
    const unsubs = [
      transport.on('state', event => setLinkState(event.state)),
      transport.on('frame', applyHardwareFrame),
      transport.on('protocol-log', item => {
        setProtocolLog(previous => [{ ...item }, ...previous].slice(0, 100))
      }),
      transport.on('protocol-error', error => addEvent(`协议帧错误：${error.code}`, '通信')),
      transport.on('error', error => {
        if (!error.cancelled) setHardware(previous => ({ ...previous, error: `${error.phase || '串口'}：${error.error?.message || '连接失败'}` }))
      }),
      transport.on('disconnect', event => {
        setHardware(previous => ({ ...previous, connected: false, error: event.reason === 'user' ? '' : '串口连接已断开' }))
        addEvent(event.reason === 'user' ? '串口已断开' : '设备串口意外断开', '通信')
      }),
      transport.on('connect', () => {
        setHardware(previous => ({ ...previous, connected: true, error: '', boot: { label: '等待主机响应', progress: 5, detail: '串口已打开，正在读取主机状态' } }))
        addEvent('串口已打开，等待协议响应', '通信')
      }),
    ]
    return () => unsubs.forEach(unsubscribe => unsubscribe())
  }, [transport, applyHardwareFrame, addEvent])

  useEffect(() => {
    const now = Date.now()
    if (!lastSimRowAt.current || now - lastSimRowAt.current >= 1000) {
      lastSimRowAt.current = now
      const physical = simSample.physical
      const resistance = simSimulation.pulse?.valid ? simSimulation.pulse.impedanceOhm : undefined
      const seed = {
        v: simSample.values.voltageV, i: simSample.values.currentA, p: simSample.values.powerW,
        pf: simSample.values.powerFactor, t: simSample.values.temperatureC,
        probe: physical?.relays?.k1?.effective, load: physical?.relays?.k2?.effective,
        impedanceOhm: resistance,
        deltaR: Number.isFinite(resistance) ? Math.max(0, resistance - 0.18) : undefined,
        measurementValid: simSimulation.pulse?.valid,
        physical,
      }
      setSimRows(previous => {
        if (!previous.length) return Array.from({ length: 60 }, (_, index) =>
          ({ ...seed, time: timeText(now - (59 - index) * 1000), second: now - (59 - index) * 1000 }))
        return [...previous.slice(-59), { ...seed, time: timeText(now), second: now }]
      })
    }
  }, [simSimulation, simSample])

  useEffect(() => {
    if (mode !== 'simulation') return undefined
    const advance = (dtMs = 100) => {
      const next = advanceSimulation(simulationRef.current, hookValues, config, dtMs)
      simulationRef.current = next
      setSimSimulation(next)
      if (hookValues.outputs.k1 && next.pulse?.status !== 'running') updateHooks({ outputs: { k1: false } })
    }
    advance(0)
    const timer = setInterval(() => advance(100), 100)
    return () => clearInterval(timer)
  }, [mode, hookValues, config, updateHooks])
  const connectDevice = async () => {
    setMode('hardware')
    setHardware(emptyHardware())
    setHardware(previous => ({ ...previous, boot: { label: '正在选择串口', progress: 2, detail: '请在系统对话框中选择 CH340 端口' } }))
    try {
      await transport.connect()
      setHardware(previous => ({ ...previous, connected: true, boot: { label: '已连接串口', progress: 10, detail: '读取主机状态与配置' } }))
      await transport.sendCommand('GET_STATUS', {}, { timeoutMs: 2500 })
      await transport.sendCommand('GET_CONFIG', {}, { timeoutMs: 2500 })
      await transport.sendCommand('SET_TIME', { UTC: Math.floor(Date.now() / 1000), TZ_MIN: -new Date().getTimezoneOffset() }, { timeoutMs: 2500 })
      setHardware(previous => ({ ...previous, connected: true }))
    } catch (error) {
      if (error?.name === 'NotFoundError' || error?.name === 'AbortError') return
      setHardware(previous => ({ ...previous, connected: false, error: error.message || '串口连接失败' }))
      addEvent(`连接失败：${error.message || '串口连接失败'}`, '错误')
    }
  }

  const disconnectDevice = async () => {
    await transport.disconnect()
    setHardware(previous => ({ ...previous, connected: false }))
  }

  const switchMode = async next => {
    if (next === mode) return
    if (mode === 'hardware' && linkState === 'connected') {
      Modal.confirm({
        title: '切换到仿真模式？',
        content: '网页将断开串口连接，真实主机将保持当前继电器状态。仿真输入不会发送到硬件。',
        okText: '断开并切换', cancelText: '取消',
        onOk: async () => { await disconnectDevice(); setMode(next) },
      })
      return
    }
    setMode(next)
  }

  const sendHardwareCommand = async (type, fields = {}) => {
    if (!transport.connected) throw new Error('设备未连接')
    const ack = await transport.sendCommand(type, fields, { timeoutMs: 2500 })
    setProtocolLog(previous => [{ direction: 'rx', at: Date.now(), raw: ack.raw, type: 'ACK', fields: ack.fields }, ...previous].slice(0, 100))
    return ack
  }

  const setLoad = async enabled => {
    if (mode === 'simulation') {
      if (enabled && simSafetyActive) {
        addEvent('接通请求被仿真安全条件拦截', '仿真保护')
        return
      }
      updateHooks({ outputs: { k2: enabled } })
      if (hookValues.faults.k2Stuck) addEvent('K2 粘连注入生效，触点保持接通', '仿真故障')
      else if (enabled && hookValues.faults.k2Refused) addEvent('K2 拒动注入生效，触点未接通', '仿真故障')
      else addEvent(enabled ? '模拟 K2 接通' : '模拟 K2 断开', '仿真')
      return
    }
    try {
      const ack = await sendHardwareCommand('SET_OUTPUT', { K2: enabled ? 1 : 0 })
      if (ack.fields.RESULT && ack.fields.RESULT !== 'OK') throw new Error(ack.fields.REASON || ack.fields.RESULT)
      const reported = fieldBoolean(ack.fields, ['K2'])
      if (reported !== undefined) {
        setHardware(previous => ({ ...previous, outputs: { ...previous.outputs, k2: reported } }))
        addEvent('K2 实际 GPIO 命令态为' + (reported ? '接通' : '断开') + '，继电器触点未反馈', '控制')
      } else {
        addEvent('K2 ' + (enabled ? '接通' : '断开') + '命令已确认，等待主机状态回报', '控制')
        await sendHardwareCommand('GET_STATUS')
      }
    } catch (error) { addEvent('K2 命令未确认：' + error.message, '错误') }
  }

  const clearSimulationTrip = () => {
    const next = advanceSimulation(simulationRef.current, hookValues, config, 0, true)
    simulationRef.current = next
    setSimSimulation(next)
    if (next.tripReason) {
      addEvent('保护仍未解除：' + next.tripReason, '仿真保护')
      return
    }
    updateHooks({ outputs: { k1: false, k2: false } })
    addEvent('已人工确认仿真故障，K1/K2 保持断开', '仿真保护')
  }
  const clearHardwareFault = async () => {
    try {
      const ack = await sendHardwareCommand('CLEAR_FAULT')
      if (ack.fields.RESULT && ack.fields.RESULT !== 'OK') throw new Error(ack.fields.REASON || ack.fields.RESULT)
      addEvent('主机已确认人工解除故障锁存，K2 仍保持断开', '控制')
      await sendHardwareCommand('GET_STATUS')
    } catch (error) { addEvent(`故障锁存未解除：${error.message}`, '错误') }
  }

  const runHardwareMeasurement = async (skipCooldown = false) => {
    setHardware(previous => ({ ...previous, measurement: { ...previous.measurement, pending: true, reason: '等待主机测量结果' } }))
    try {
      const ack = await sendHardwareCommand('RUN_MEASURE', skipCooldown ? { DEMO_SKIP_CD: 1 } : {})
      if (ack.fields.RESULT && !['OK', 'QUEUED'].includes(ack.fields.RESULT)) throw new Error(ack.fields.REASON || ack.fields.RESULT)
      const preMs = fieldNumber(ack.fields, ['PRE_MS'])
      if (preMs) setHardware(previous => previous.measurement.pending ? { ...previous, measurement: {
        ...previous.measurement, reason: `等待稳定基线，最长 ${preMs / 1000} 秒`,
      } } : previous)
      addEvent(ack.fields.DEMO_SKIP_CD === '1'
        ? '主机已接受演示测量，本次跳过 10 秒冷却'
        : '主机已接受测量任务，正在等待 MEASURE_RESULT', '测量')
    } catch (error) {
      const reason = error.frame ? measurementFailure(error.frame.fields) : error.message
      setHardware(previous => ({ ...previous, measurement: { pending: false, valid: false, reason } }))
      addEvent(`测量任务未确认：${reason}`, '错误')
    }
  }

  const cancelHardwareMeasurement = async () => {
    try {
      await sendHardwareCommand('SET_OUTPUT', { K1: 0 })
      setHardware(previous => previous.measurement.pending
        ? { ...previous, measurement: { pending: false, valid: false, reason: '已取消测量' } } : previous)
      addEvent('主机已确认 K1 断开命令', '测量')
    } catch (error) { addEvent(`取消测量未确认：${error.message}`, '错误') }
  }

  const saveConfig = async next => {
    if (next.checkDays === 0) return addEvent('至少需要选择一个运行日期', '设置错误')
    if (mode === 'simulation') {
      setConfig(next)
      setSettingsSaved(true)

      addEvent('仿真设置已应用', '仿真设置')
      return
    }
    setSettingsPending(true)
    setSettingsSaved(false)
    try {
      const ack = await sendHardwareCommand('SET_CONFIG', {
        CHECK_ENABLED: next.checkEnabled ? 1 : 0,
        PERIOD_MIN: next.checkPeriodMin,
        LOCAL_MIN: next.checkMinute,
        WEEK_MASK: next.checkDays,
        POWER_WARN_W: next.alarmPowerW,
        POWER_TRIP_W: next.cutPowerW,
        TEMP_WARN_X10: Math.round(next.alarmTempC * 10),
        TEMP_TRIP_X10: Math.round(next.cutTempC * 10),
      })
      if (ack.fields.RESULT && ack.fields.RESULT !== 'OK') throw new Error(ack.fields.REASON || ack.fields.RESULT)
      setConfig(next)
      setSettingsSaved(true)
      addEvent('配置已由主机确认并保存', '设置')
    } catch (error) {
      setSettingsSaved(false)
      addEvent(`设置未保存：${error.message}`, '错误')
    } finally { setSettingsPending(false) }
  }

  const syncTime = async () => {
    const fields = { UTC: Math.floor(Date.now() / 1000), TZ_MIN: -new Date().getTimezoneOffset() }
    if (mode === 'simulation') {
      addEvent(`仿真时间已校准至 ${new Date(fields.UTC * 1000).toLocaleString()}`, '仿真设置')
      setSettingsSaved(true)
      return
    }
    try { await sendHardwareCommand('SET_TIME', fields); addEvent('主机已确认电脑系统时间', '时间校准') }
    catch (error) { addEvent(`时间校准失败：${error.message}`, '错误') }
  }

  const fetchDeviceLog = async () => {
    try { await sendHardwareCommand('GET_LOG', { FROM: deviceLogNextFrom, COUNT: 8 }); addEvent(`已请求主机 Flash 日志，起始 ID ${deviceLogNextFrom || '最早'}`, '日志') }
    catch (error) { addEvent(`读取 Flash 日志失败：${error.message}`, '错误') }
  }

  const changeHook = next => updateHooks(next)

  const sampleTime = Date.now()
  const simCurrent = {
    time: timeText(sampleTime), second: Math.floor(sampleTime / 1000),
    v: simSample.values.voltageV, i: simSample.values.currentA, p: simSample.values.powerW,
    pf: simSample.values.powerFactor, t: simSample.values.temperatureC,
    probe: simPhysical.physical?.relays?.k1?.effective, load: simPhysical.physical?.relays?.k2?.effective,
    impedanceOhm: simImpedance,
    deltaR: Number.isFinite(simImpedance) ? Math.max(0, simImpedance - 0.18) : undefined,
    measurementValid: simSimulation.pulse?.valid,
  }
  const hardwareCurrent = hardware.latest ? {
    time: timeText(hardware.latest.receivedAt), second: hardware.latest.receivedAt,
    v: hardware.latest.voltageV, i: hardware.latest.currentA, p: hardware.latest.powerW,
    pf: hardware.latest.powerFactor, t: hardware.latest.temperatureC,
    probe: hardware.outputs.k1, load: hardware.outputs.k2,
    impedanceOhm: hardware.measurement?.impedanceOhm ?? hardware.latest.impedanceOhm, deltaR: noDrop ? undefined : hardware.measurement?.deltaR ?? hardware.latest.deltaROhm,
  } : { time: '--:--:--', second: 0, v: undefined, i: undefined, p: undefined, pf: undefined, t: undefined, probe: hardware.outputs.k1, load: hardware.outputs.k2 }
  const current = mode === 'simulation' ? simCurrent : hardwareCurrent
  const mobileImpedance = mode === 'simulation'
    ? (simSample.measurement?.valid ? simImpedance : undefined)
    : (hardware.measurement?.pending || hardware.measurement?.valid === false ? undefined
      : hardware.measurement?.impedanceOhm ?? hardware.latest?.impedanceOhm)
  const mobileStatus = mode === 'simulation' ? simAssessment : hardware
  const mobileHealth = mobileHealthGrade({
    health: mobileStatus.health, operating: mobileStatus.operating, impedanceOhm: mobileImpedance,
    sensorsReady: mode === 'simulation'
      ? simSample.devices.meterOnline && simSample.devices.temperatureOnline
      : hardware.devices.meterOnline && hardware.devices.temperatureOnline && hardware.latest?.valid,
    fault: mode === 'simulation' ? simSafetyActive : hardware.faultLatched || hardware.faultCode,
  })
  const rows = mode === 'simulation' ? simRows : hardwareRows
  const connected = mode === 'simulation' || hardware.connected
  const boardState = mode === 'simulation' ? simBoardState : {
    source: 'hardware', receivedAt: hardware.latest?.receivedAt,
    values: {
      voltageV: hardware.latest?.voltageV, currentA: hardware.latest?.currentA,
      powerW: hardware.latest?.powerW, temperatureC: hardware.latest?.temperatureC,
      impedanceOhm: hardware.measurement?.impedanceOhm ?? hardware.latest?.impedanceOhm,
    },
    outputs: hardware.outputs,
    meterError: hardware.latest?.meterError,
    boot: hardware.boot,
    devices: hardware.devices,
  }
  const lastSeen = hardware.latest?.receivedAt ? new Date(hardware.latest.receivedAt).toLocaleTimeString() : ''

  const settingsBoot = mode === 'hardware' && hardware.boot?.progress < 100 ? hardware.boot : null

  return <ConfigProvider locale={zhCN} theme={{
    token: { colorPrimary: '#146fdf', colorText: '#172c46', fontFamily: '"Segoe UI", "Noto Sans SC", "Microsoft YaHei", sans-serif', borderRadius: 12, fontSize: 14, controlHeight: 36, colorBorder: '#d6e0ec' },
    components: { Button: { primaryShadow: 'none' }, Statistic: { contentFontSize: 32, titleFontSize: 14 } },
  }}>
    <main className="workspace">
      <section className="client-column" aria-label="移动客户端预览">
        <div className="client-label"><div><ShieldCheck size={21}/><strong>OSafe 移动客户端</strong></div><Tag color={mode === 'simulation' ? 'gold' : 'blue'}>{mode === 'simulation' ? '模拟预览' : '实机客户端'}</Tag></div>
        <Phone current={current} rows={rows} connected={connected} paused={false} load={current.load} setLoad={setLoad} probe={current.probe}
          events={events.map(item => `${item.time} · ${item.mobileText}`)} mode={mode} supported={serialSupported} onConnect={connectDevice}
          health={mobileHealth} operating={mobileStatus.operating}
          impedanceOhm={mobileImpedance}
          config={config} onSaveConfig={saveConfig} onSyncTime={syncTime} settingsPending={settingsPending} settingsSaved={settingsSaved} boot={settingsBoot}/>
      </section>
      <section className="platform-column" aria-label="触安桌面上位机">
        <header className="platform-toolbar">
          <div className="platform-brand"><div className="platform-brand-icon"><PlugZap size={20}/></div><div><h1>触安 <span>OSafe OS</span></h1><p>设备管理与仿真平台</p></div></div>
          <div className="toolbar-mode"><span>运行模式</span><Segmented value={mode} onChange={switchMode} options={[{label:'仿真演示',value:'simulation'},{label:'实体串口',value:'hardware'}]}/></div>
          <div className="toolbar-connection">
            <span className={'connection-pip ' + (linkState === 'connected' ? 'online' : '')}/>
            <span>{mode === 'simulation' ? '仿真运行' : linkState === 'connected' ? '串口已打开' : '未连接'}</span>
            {mode === 'hardware' && (linkState === 'connected'
              ? <Button size="small" onClick={disconnectDevice}>断开</Button>
              : <Button type="primary" size="small" icon={<Usb size={15}/>} onClick={connectDevice} disabled={!serialSupported}>连接设备</Button>)}
          </div>
        </header>
        {!serialSupported && mode === 'hardware' && <Alert type="warning" showIcon message="当前浏览器环境不提供 Web Serial" description="请在桌面 Chrome/Edge 的 localhost 或 HTTPS 页面打开上位机。iOS Safari 可查看移动界面，但不能直接连接 USART。"/>}
        {mode === 'hardware' && hardware.error && <Alert type="error" showIcon closable message="串口或设备错误" description={hardware.error}/>} 
        {mode === 'hardware' && linkState === 'connected' && hardware.latest && Date.now() - hardware.latest.receivedAt > 3000 && <Alert type="warning" showIcon message="设备数据已陈旧" description="保留最后一次已知值并标记为陈旧，重新读取主机状态或检查串口连接。"/>}
        <div className="platform-grid">
          <div className="tool-card simulator-slot">
            <SimulatorPanel state={boardState} mode={mode} noDrop={noDrop}/>
          </div>
          <div className="tool-card manager-slot">
            {mode === 'simulation'
              ? <DeviceManagerPanel values={hookValues} onChange={changeHook} onReset={resetHooks} tripped={simSafetyActive} tripReason={simSimulation.tripReason} onClearTrip={clearSimulationTrip}/>
              : <HardwareManager hardware={hardware} linkState={linkState} lastSeen={lastSeen} onClearFault={clearHardwareFault} onRunMeasurement={runHardwareMeasurement} onCancelMeasurement={cancelHardwareMeasurement} noDrop={noDrop}/>}
          </div>
        </div>
        <EventLog mode={mode} events={events} protocolLog={protocolLog} canFetch={linkState === 'connected'} onFetchDeviceLog={fetchDeviceLog} deviceLog={deviceLog} deviceLogHasMore={deviceLogHasMore} deviceLogHasRequested={deviceLogHasRequested}/>
        <footer className="platform-footer"><span>测量算法与阈值仍处于原型验证阶段</span><span>实体保护由主机固件仲裁</span></footer>
      </section>
    </main>
  </ConfigProvider>
}

createRoot(document.getElementById('root')).render(<App/>)

