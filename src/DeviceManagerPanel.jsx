import { useState } from 'react'
import { MAX_CONTACT_OHM, MAX_PROBE_OHM, PROBE_MAX_MS } from './simulationCore.js'
import { mergeDeviceHookValues, normalizeDeviceHookValues } from './deviceHooks'
import './simulator.css'

const presets = [
  ['电量计离线', { meter: { online: false } }],
  ['温度探头开路', { temperature: { probeOpen: true } }],
  ['低功率高温', {
    meter: { powerW: 38, override: false, online: true, frameError: false, calibrationFault: false, stale: false },
    temperature: { override: true, temperatureC: 78, online: true, probeOpen: false, timeout: false, crcError: false, stale: false },
  }],
  ['接触退化预警', {
    meter: { online: true, frameError: false, calibrationFault: false, stale: false },
    measurement: { impedanceOhm: 0.50, valid: true },
    temperature: { override: true, temperatureC: 66, online: true, probeOpen: false, timeout: false, crcError: false, stale: false },
    outputs: { k1: false, k2: true },
    faults: { serialError: false, k1Stuck: false, k1Refused: false, k2Stuck: false, k2Refused: false },
  }],
  ['严重阻值异常', {
    meter: { online: true, frameError: false, calibrationFault: false, stale: false },
    measurement: { impedanceOhm: 10, valid: true },
    temperature: { override: true, temperatureC: 69, online: true, probeOpen: false, timeout: false, crcError: false, stale: false },
    outputs: { k1: false, k2: true },
    faults: { serialError: false, k1Stuck: false, k1Refused: false, k2Stuck: false, k2Refused: false },
  }],
  ['K1 拒动', { faults: { k1Refused: true, k1Stuck: false } }],
]

function NumberField({ label, value, min, max, step, disabled, onChange }) {
  // Keep the field editable while typing an empty, negative or decimal value.
  const [draft, setDraft] = useState(null)
  return <label className="og-manager-field">{label}
    <input type="number" min={min} max={max} step={step} disabled={disabled}
      value={draft ?? value} onChange={event => {
        const { value: text, valueAsNumber: number } = event.target
        setDraft(text)
        if (Number.isFinite(number) && number >= min && number <= max) onChange(number)
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}/>
  </label>
}

function HookSwitch({ label, checked, onChange, disabled }) {
  return <label className="og-manager-switch">
    <input type="checkbox" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />
    <span>{label}</span>
  </label>
}

/** Controlled external inputs for the simulator. No transport is injected here. */
export function DeviceManagerPanel({
  values, onChange, onReset, onClearTrip,
  tripReason, tripReasons, disabled = false, tripped = false,
}) {
  const inputs = normalizeDeviceHookValues(values)
  const reasonList = (Array.isArray(tripReasons) ? tripReasons : Array.isArray(tripReason) ? tripReason : [tripReason])
    .filter(reason => typeof reason === 'string' && reason.trim())
  const reasonText = reasonList.length
    ? reasonList.join('；')
    : '主机检测到断电阈值或设备故障条件，K2 已锁定断开'
  const update = patch => {
    if (disabled) return
    if (tripped && (patch.outputs?.k1 !== undefined || patch.outputs?.k2 !== undefined)) return
    onChange?.(mergeDeviceHookValues(inputs, patch))
  }
  const field = (group, key, label, min, max, step) =>
    <NumberField key={key} {...{ label, min, max, step, disabled }} value={inputs[group][key]}
      onChange={value => update({ [group]: { [key]: value } })}/>
  const toggle = (group, key, label, locked = false) =>
    <HookSwitch key={key} label={label} checked={inputs[group][key]} disabled={disabled || locked}
      onChange={value => update({ [group]: { [key]: value } })}/>

  return <section className="og-panel og-manager-panel" aria-labelledby="og-manager-heading">
    <header className="og-panel-heading">
      <div>
        <p className="og-eyebrow">仿真参数与故障注入</p>
        <h2 id="og-manager-heading">设备管理</h2>
      </div>
      <div className="og-manager-header-actions">
        <span className="og-sim-badge"><span aria-hidden="true" />HOOK</span>
        <button type="button" className="og-manager-reset" disabled={disabled || !onReset}
          onClick={() => { if (!disabled) onReset?.() }}>恢复默认</button>
      </div>
    </header>
    {disabled
      ? <div className="og-sim-notice og-manager-locked" role="status">实机模式下 hook 不生效。</div>
      : tripped
        ? <div className="og-sim-notice og-manager-locked og-trip-notice" role="alert">
          <div className="og-trip-copy"><strong>保护已锁存</strong><span>{reasonText}</span><small>K1 和 K2 已锁定。确认现场状态和风险源后再人工解除。</small></div>
          <button type="button" className="og-manager-reset og-trip-clear" disabled={!onClearTrip}
            onClick={() => onClearTrip?.()}>人工确认故障已处理</button>
        </div>
        : <div className="og-sim-notice" role="status">仅作用于仿真。调整供电与负载会改变电路，手动读数只影响仪表报告。</div>}
    <div className={disabled ? 'og-manager-body og-manager-disabled' : 'og-manager-body'} aria-disabled={disabled}>
      <section className="og-manager-group" aria-labelledby="og-hook-physical-heading">
        <h3 id="og-hook-physical-heading"><span className="og-manager-icon">Ω</span>供电、负载与环境</h3>
        <div className="og-manager-fields">
          {field('meter', 'voltageV', '供电电压 · V', 0, 300, 0.1)}
          {field('meter', 'powerW', '额定功率（230 V）· W', 0, 7360, 0.1)}
          {field('meter', 'powerFactor', '负载功率因数', 0.05, 1, 0.01)}
          {field('measurement', 'impedanceOhm', '接触电阻 · Ω', 0, MAX_CONTACT_OHM, 0.01)}
          {field('environment', 'ambientC', '环境温度 · °C', -40, 120, 0.1)}
          {field('environment', 'probeResistanceOhm', '探测电阻 R1 · Ω', 1, MAX_PROBE_OHM, 0.1)}
        </div>
      </section>
      <section className="og-manager-group" aria-labelledby="og-hook-output-heading">
        <h3 id="og-hook-output-heading"><span className="og-manager-icon">IO</span>模拟板级输出</h3>
        <div className="og-manager-switches">
          <button type="button" className="og-manager-reset" disabled={disabled || tripped || inputs.outputs.k1}
            onClick={() => { if (!inputs.outputs.k1) update({ outputs: { k1: true } }) }}>
            {inputs.outputs.k1 && !tripped ? 'K1 探测中' : `K1 脉冲 · ${PROBE_MAX_MS / 1000} 秒`}
          </button>
          {toggle('outputs', 'k2', 'K2 主负载', tripped)}
          {toggle('outputs', 'ledGreen', '绿灯')}
          {toggle('outputs', 'ledYellow', '黄灯')}
          {toggle('outputs', 'ledRed', '红灯')}
          {toggle('outputs', 'buzzer', '蜂鸣器')}
        </div>
      </section>
      <section className="og-manager-group" aria-labelledby="og-hook-meter-heading">
        <h3 id="og-hook-meter-heading"><span className="og-manager-icon">W</span>HLW8032 电量计</h3>
        <div className="og-manager-switches">
          {toggle('meter', 'override', '手动电量读数')}
          {toggle('meter', 'online', '电量计在线')}
          {toggle('meter', 'frameError', '帧校验错误')}
          {toggle('meter', 'calibrationFault', '校准异常')}
          {toggle('meter', 'stale', '电量数据陈旧')}
          {toggle('measurement', 'valid', '阻抗测量有效')}
        </div>
        {inputs.meter.override && <>
          <div className="og-manager-divider" />
          <div className="og-manager-fields">
            {field('meter', 'readVoltageV', '上报电压 · V', 0, 300, 0.01)}
            {field('meter', 'readCurrentA', '上报电流 · A', 0, 32, 0.001)}
            {field('meter', 'readPowerW', '上报有功功率 · W', 0, 7360, 0.1)}
            {field('meter', 'readPowerFactor', '上报功率因数', 0, 1, 0.01)}
          </div>
        </>}
      </section>
      <section className="og-manager-group" aria-labelledby="og-hook-temp-heading">
        <h3 id="og-hook-temp-heading"><span className="og-manager-icon">°C</span>NTA8A01 温度探头</h3>
        <div className="og-manager-switches">
          {toggle('temperature', 'override', '手动温度读数')}
          {toggle('temperature', 'online', '温度模块在线')}
          {toggle('temperature', 'probeOpen', '探头开路')}
          {toggle('temperature', 'timeout', 'Modbus 超时')}
          {toggle('temperature', 'crcError', 'CRC 错误')}
          {toggle('temperature', 'stale', '温度数据陈旧')}
        </div>
        {inputs.temperature.override && <>
          <div className="og-manager-divider" />
          {field('temperature', 'temperatureC', '上报温度 · °C', -40, 200, 0.1)}
        </>}
      </section>
      <section className="og-manager-group" aria-labelledby="og-hook-fault-heading">
        <h3 id="og-hook-fault-heading"><span className="og-manager-icon">!</span>通信与继电器故障</h3>
        <div className="og-manager-switches">
          {toggle('faults', 'k1Stuck', 'K1 粘连')}
          {toggle('faults', 'k1Refused', 'K1 拒动')}
          {toggle('faults', 'k2Stuck', 'K2 粘连')}
          {toggle('faults', 'k2Refused', 'K2 拒动')}
          {toggle('faults', 'serialError', '串口异常')}
        </div>
      </section>
      <section className="og-manager-group og-manager-presets" aria-labelledby="og-hook-preset-heading">
        <h3 id="og-hook-preset-heading"><span className="og-manager-icon">SC</span>快速场景</h3>
        <div className="og-preset-buttons">
          {presets.map(([label, patch]) => <button key={label} type="button" disabled={disabled}
            onClick={() => update(patch)}>{label}</button>)}
        </div>
      </section>
    </div>
  </section>
}

export default DeviceManagerPanel
