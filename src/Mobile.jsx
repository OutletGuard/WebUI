import { useRef, useState } from 'react'
import LiquidGlass from 'liquid-glass-react'
import 'devices.css/dist/devices.css'
import 'antd-mobile/es/global'
import TabBar from 'antd-mobile/es/components/tab-bar'
import Card from 'antd-mobile/es/components/card'
import MobileSwitch from 'antd-mobile/es/components/switch'
import { Activity, Cable, ChartNoAxesCombined, ChevronRight, CircleHelp, House, History,
  Plug2, Power, Settings2, ShieldAlert, ShieldCheck, Thermometer, Unplug, Zap } from 'lucide-react'
import { Trend } from './Trend'
import { SettingsPanel } from './SettingsPanel'

function Lens({ children, className = '', radius, container }) {
  return <div className={'lens ' + className}>
    <LiquidGlass mode="standard" mouseContainer={container}
      displacementScale={30} blurAmount={0.08} saturation={110}
      aberrationIntensity={0.45} elasticity={0.08} cornerRadius={radius}
      padding="0px" style={{ position: 'absolute', top: '50%', left: '50%' }}>
      {children}
    </LiquidGlass>
  </div>
}

function StatusBar({ time, connected, mode }) {
  return <div className="statusbar flex">
    <strong>{time?.slice(0, 5) || '--:--'}</strong>
    <span className="mobile-device-state"><span className={'state-dot' + (!connected ? ' gray' : '')}/>{mode === 'simulation' ? '模拟设备' : connected ? '串口在线' : '等待连接'}</span>
  </div>
}

function ConnectionGuide({ supported, mode, boot, onConnect }) {
  return <div className="connection-guide">
    <div className="connection-guide-icon"><Cable size={34}/></div>
    <h2>{mode === 'simulation' ? '仿真设备就绪' : supported ? '连接你的触安设备' : '此浏览器不支持串口'}</h2>
    <p>{mode === 'simulation'
      ? '当前数据来自模拟 hook。可在右侧管理传感器输入、继电器状态和通信故障。'
      : supported
        ? '请将主机通过 USB 转串口连接到电脑，然后选择设备端口。'
        : '请使用支持 Web Serial 的桌面 Chrome 或 Edge。此视图仍可用于客户端预览。'}</p>
    {boot && <div className="boot-card">
      <div className="boot-card-head"><span>{boot.label || '主机启动检查'}</span><b>{Math.max(0, Math.min(100, boot.progress ?? 0))}%</b></div>
      <div className="boot-track"><i style={{ width: `${Math.max(0, Math.min(100, boot.progress ?? 0))}%` }}/></div>
      <small>{boot.detail || '等待主机状态'}</small>
    </div>}
    {mode === 'hardware' && supported && <button className="connect-primary" onClick={onConnect}>选择串口并连接</button>}
    <div className="guide-steps"><div><b>1</b><span>连接 USB 转串口</span></div><div><b>2</b><span>选择端口并授权</span></div><div><b>3</b><span>读取主机自检结果</span></div></div>
  </div>
}

function Overview({ current, connected, load, setLoad, rows, goTrend, probe, health, operating, impedanceOhm, noDrop }) {
  const Badge = !connected ? Unplug : probe ? Activity : health === 'critical' || operating === 'thermal_risk' ? ShieldAlert : load ? ShieldCheck : ShieldAlert
  const text = !connected ? '设备未连接' : probe ? '正在检测' : health === 'critical' ? '风险较高' : operating === 'thermal_risk' ? '温升异常' : health === 'degraded' ? '建议检查' : health === 'watch' ? '持续观察' : health === 'unknown' ? '数据待确认' : operating === 'high_load' ? '大负载运行' : load ? '运行正常' : '供电已关闭'
  const detail = !connected ? '连接设备后查看实时状态'
    : operating === 'high_load' ? '大功率负载运行中'
      : operating === 'thermal_risk' ? '温升与负载关系异常'
        : current.time ? '最近更新  ' + current.time : '等待设备数据'
  const healthClass = health === 'critical' || operating === 'thermal_risk' ? 'risk' : health === 'degraded' ? 'warning' : health === 'watch' ? 'watch' : ''
  return <div className="overview">
    <div className={'health ' + healthClass + (health === 'healthy' && load && !probe ? '' : ' standby')}>
      <Badge size={58} strokeWidth={1.8}/>
      <h2>{text}</h2>
      <div>{detail}</div>
      {noDrop ? <small className="mobile-impedance">接触阻抗参考 0.000 Ω · 未检出压降</small>
        : Number.isFinite(impedanceOhm) && <small className="mobile-impedance">接触阻抗参考 {impedanceOhm.toFixed(3)} Ω</small>}
    </div>
    <Card className="readings">
      <div className="flex two">
        <div><div className="flex"><Activity size={18}/>阻抗增量</div><b>{Number.isFinite(current.deltaR) ? current.deltaR.toFixed(3) : '—'}</b> <small>Ω</small></div>
        <div><div className="flex"><Thermometer size={18}/>插座温度</div><b>{Number.isFinite(current.t) ? current.t.toFixed(1) : '—'}</b> <small>°C</small></div>
      </div>
    </Card>
    <Card className="wattage">
      <button className="flex mobile-link" onClick={goTrend}>
        <span className="flex"><Zap size={17}/>{connected ? '实时功率' : '上次功率'}</span>
        <span className="flex">近 1 分钟<ChevronRight size={15}/></span>
      </button>
      <div className="power-value"><b>{Number.isFinite(current.p) ? current.p.toFixed(1) : '—'}</b> <small>W</small></div>
      <Trend compact rows={rows}/>
      <div className="mobile-electrical"><span>{Number.isFinite(current.v) ? current.v.toFixed(1) : '—'} V</span><span>{Number.isFinite(current.i) ? current.i.toFixed(3) : '—'} A</span><span>PF {Number.isFinite(current.pf) ? current.pf.toFixed(2) : '—'}</span></div>
    </Card>
    <Card className="supply">
      <div className="between flex"><span className="flex"><Power size={20}/>插座供电</span>
        <MobileSwitch checked={connected && load} disabled={!connected} onChange={setLoad} aria-label="插座供电" />
      </div>
      <small className="supply-note">{connected ? '开关结果以主机确认状态为准' : '连接或切换到仿真模式后可操作'}</small>
    </Card>
  </div>
}

export function Phone({ current, rows, connected, paused, load, setLoad, probe, onSettings, events,
  mode = 'simulation', supported = false, onConnect, health = 'unknown', operating = 'unknown', impedanceOhm, noDrop,
  config, onSaveConfig, onSyncTime, settingsPending = false, settingsSaved = true, boot }) {
  const container = useRef(null)
  const [page, setPage] = useState('home')
  const openSettings = () => { setPage('settings'); onSettings?.() }
  return <div className="device device-iphone-14-pro device-black">
    <div className="device-frame">
      <section className="device-screen" aria-label="触安移动客户端预览" ref={container}>
        <StatusBar time={current.time} connected={connected} mode={mode}/>
        <div className="mobile-heading flex between">
          <div><h1>{page === 'home' ? '客厅插座' : page === 'trend' ? '用电趋势' : page === 'settings' ? '设备设置' : '操作记录'}</h1>
            <div className="subline flex"><span className={'state-dot' + (connected && !paused ? '' : ' gray')}/>{!connected ? '离线' : paused ? '已暂停' : '在线'}<span>·</span>{mode === 'simulation' ? '模拟模式' : '实机模式'}</div>
          </div>
          <Lens container={container} radius={24} className="more">
            <button className="more-button" onClick={openSettings} aria-label="设备设置"><Settings2 size={21} strokeWidth={2.3}/></button>
          </Lens>
        </div>
        {page === 'home' ? connected
          ? <Overview {...{ current, connected, load, setLoad, probe, rows, health, operating, impedanceOhm, noDrop }} goTrend={() => setPage('trend')}/>
          : <ConnectionGuide {...{ supported, mode, boot, onConnect }}/>
          : page === 'trend'
            ? <div className="trend-page">
              <Card title="功率 · 近 1 分钟"><Trend compact rows={rows}/></Card>
              <Card title="温度 · 近 1 分钟"><Trend compact field="t" rows={rows}/></Card>
              <Card title="电压 · 近 1 分钟"><Trend compact field="v" rows={rows}/></Card>
            </div>
            : page === 'settings'
              ? <div className="settings-mobile-scroll"><SettingsPanel {...{ config, onSave: onSaveConfig, onSyncTime, pending: settingsPending, saved: settingsSaved, mode }}/></div>
              : <Card title="设备操作记录" className="event-page">
                {events.slice(0, 10).map((entry, index) => <div className="event-row flex" key={index}><Plug2 size={17}/><span>{entry}</span></div>)}
                {!events.length && <div className="empty-events"><CircleHelp size={19}/>连接后显示设备事件</div>}
              </Card>}
        <Lens radius={36} container={container} className="dock">
          <TabBar activeKey={page} onChange={setPage}>
            <TabBar.Item key="home" icon={<House size={22}/>} title="概览"/>
            <TabBar.Item key="trend" icon={<ChartNoAxesCombined size={22}/>} title="趋势"/>
            <TabBar.Item key="log" icon={<History size={22}/>} title="记录"/>
            <TabBar.Item key="settings" icon={<Settings2 size={21}/>} title="设置"/>
          </TabBar>
        </Lens>
      </section>
    </div>
    <div className="device-stripe"/><div className="device-header"/>
    <div className="device-sensors"/><div className="device-btns"/>
    <div className="device-power"/><div className="device-home"/>
  </div>
}

