import { useEffect, useState } from 'react'
import { Alert, Button, InputNumber, Switch, Tag } from 'antd'
import { CalendarClock, Clock3, Save, Thermometer, Zap } from 'lucide-react'

const days = [
  ['一', 1], ['二', 2], ['三', 4], ['四', 8], ['五', 16], ['六', 32], ['日', 64],
]

function minuteText(minute) {
  const value = Number.isInteger(minute) ? minute : 720
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

function Field({ icon: Icon, title, note, children }) {
  return <label className="setting-field">
    <span className="setting-label"><Icon size={17}/><span>{title}<small>{note}</small></span></span>
    {children}
  </label>
}

export function SettingsPanel({ config, onSave, onSyncTime, pending = false, saved = true, mode = 'simulation' }) {
  const [draft, setDraft] = useState(config)
  const [error, setError] = useState('')
  useEffect(() => { setDraft(config) }, [config])
  const edit = changes => {
    setDraft(value => ({ ...value, ...changes }))
    setError('')
  }
  const toggleDay = bit => edit({
    checkDays: (draft.checkDays ?? 127) & bit ? (draft.checkDays ?? 127) & ~bit : (draft.checkDays ?? 127) | bit,
  })
  const save = () => {
    if (draft.alarmPowerW >= draft.cutPowerW) return setError('报警功率必须低于断电功率。')
    if (draft.alarmTempC >= draft.cutTempC) return setError('报警温度必须低于断电温度。')
    onSave?.(draft)
  }
  return <section className="settings-panel" aria-label="设备设置">
    <header className="settings-heading">
      <div><h2>安全与计划</h2><p>设置由主机确认后生效</p></div>
      <Tag color={saved ? 'green' : 'gold'}>{pending ? '等待主机确认' : saved ? '已同步' : '有未保存更改'}</Tag>
    </header>
    <Alert type="warning" showIcon message="当前为原型参考阈值" description="功率和温度门槛需依据成品额定值、探头位置与热响应完成台架标定。实机断电由主机固件执行。" />
    <div className="settings-section">
      <h3><CalendarClock size={17}/>健康检查计划</h3>
      <div className="setting-row"><span>启用定时检查</span><Switch checked={draft.checkEnabled} onChange={checkEnabled => edit({ checkEnabled })}/></div>
      <Field icon={Clock3} title="检查频率" note="主机按设定周期运行一次测量">
        <div className="setting-inline-value"><InputNumber min={1} max={10080} value={draft.checkPeriodMin} onChange={checkPeriodMin => edit({ checkPeriodMin })}/><span>分钟</span></div>
      </Field>
      <Field icon={Clock3} title="本地开始时间" note="用电脑时间校准主机日历">
        <input className="setting-time" type="time" value={minuteText(draft.checkMinute)} onChange={event => {
          const [hour, min] = event.target.value.split(':').map(Number)
          edit({ checkMinute: hour * 60 + min })
        }}/>
      </Field>
      <div className="setting-field"><span className="setting-label"><CalendarClock size={17}/><span>运行日期<small>至少选择一天</small></span></span>
        <div className="day-picker">{days.map(([name, bit]) => <button type="button" key={bit}
          className={(draft.checkDays & bit) ? 'selected' : ''} aria-pressed={Boolean(draft.checkDays & bit)} onClick={() => toggleDay(bit)}>{name}</button>)}</div>
      </div>
      <Button icon={<Clock3 size={16}/>} onClick={onSyncTime}>按电脑系统时间校准主机</Button>
      {mode === 'hardware' && <p className="setting-note">网页断开后，主机使用单调运行时间继续计周期。主机断电重启后需要重新校准日历时间。</p>}
    </div>
    <div className="settings-section">
      <h3><Zap size={17}/>功率限制</h3>
      <Field icon={Zap} title="功率报警" note="达到后提示用户检查负载">
        <div className="setting-inline-value"><InputNumber min={100} max={3680} step={50} value={draft.alarmPowerW} onChange={alarmPowerW => edit({ alarmPowerW })}/><span>W</span></div>
      </Field>
      <Field icon={Zap} title="断电功率" note="保护动作由主机执行">
        <div className="setting-inline-value"><InputNumber min={100} max={3680} step={50} value={draft.cutPowerW} onChange={cutPowerW => edit({ cutPowerW })}/><span>W</span></div>
      </Field>
    </div>
    <div className="settings-section">
      <h3><Thermometer size={17}/>温度限制</h3>
      <Field icon={Thermometer} title="温度报警" note="与负载电流和阻抗趋势共同解释">
        <div className="setting-inline-value"><InputNumber min={30} max={90} step={1} value={draft.alarmTempC} onChange={alarmTempC => edit({ alarmTempC })}/><span>°C</span></div>
      </Field>
      <Field icon={Thermometer} title="断电温度" note="达到后请求主机保护仲裁">
        <div className="setting-inline-value"><InputNumber min={35} max={100} step={1} value={draft.cutTempC} onChange={cutTempC => edit({ cutTempC })}/><span>°C</span></div>
      </Field>
    </div>
    {error && <Alert type="error" showIcon message={error}/>} 
    <Button className="settings-save" type="primary" icon={<Save size={16}/>} loading={pending} onClick={save}>保存并同步到主机</Button>
  </section>
}

