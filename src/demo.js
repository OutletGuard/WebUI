// 仅用于界面演示，每秒一个模拟功率值，单位 W。
const watts = [
  280, 284, 274, 292, 289, 284, 298, 295, 306, 298,
  291, 275, 281, 278, 290, 371, 407, 413, 399, 406,
  414, 405, 407, 433, 423, 426, 435, 462, 447, 428,
  419, 412, 419, 389, 395, 363, 365, 316, 307, 322,
  302, 314, 305, 311, 309, 319, 327, 315, 352, 397,
  402, 416, 425, 412, 415, 424, 435, 429.7, 423.1, 424.5,
  426.8,
]

function sample(second, load, probe, now) {
  const time = new Date(now).toTimeString().slice(0, 8)
  const base = load ? watts[second % watts.length] : 0.8
  const ripple = 0.18 * Math.sin((second - 60) * 0.63)
  const v = Number((231.8 + (426.8 - base) * 0.003 + ripple - (probe ? 0.04 : 0)).toFixed(2))
  const p = Number((base + (probe ? v ** 2 / 1000 : 0)).toFixed(1))
  const pf = load ? 0.99 : probe ? 1 : 0.2
  const i = Number((p / (v * pf)).toFixed(3))
  const t = Number((31.6 + 0.65 * Math.sin((second - 60) / 43)).toFixed(1))
  return { time, second, v, i, p, pf, t, probe, load }
}

export function initialState() {
  const now = Date.now()
  const rows = watts.map((_, i) => sample(i, true, false, now - (60 - i) * 1000))
  return {
    connected: true, paused: false, rows,
    events: [rows.at(-1).time + '  ·  模拟设备已连接'],
  }
}

// Both views read the same one-second buffer. A control change updates the current
// sample immediately, even while paused. Previous samples retain their switch states.
export function updateDemo(state, action) {
  const { rows, connected, paused, events } = state
  const current = rows.at(-1)
  const time = new Date(action.now).toTimeString().slice(0, 8)
  const record = text => [time + '  ·  ' + text, ...events.slice(0, 9)]
  if (action.type === 'connection') {
    return { ...state, connected: !connected, paused: false,
      events: record(connected ? '模拟连接断开' : '模拟设备已连接') }
  }
  if (!connected) return state
  if (action.type === 'pause') {
    return { ...state, paused: !paused, events: record(paused ? '继续更新' : '已暂停更新') }
  }
  if (action.type === 'tick') {
    if (paused) return state
    const next = sample(current.second + 1, current.load, current.probe, action.now)
    return { ...state, rows: [...rows.slice(-60), next] }
  }
  const load = action.type === 'off' ? false : action.load ?? current.load
  const probe = action.type === 'off' ? false : action.probe ?? current.probe
  const next = sample(current.second, load, probe, action.now)
  const message = action.type === 'off' ? '模拟支路全部关闭'
    : action.type === 'load' ? (load ? '模拟负载接通' : '模拟负载关闭')
    : (probe ? '模拟探测开始' : '模拟探测停止')
  return { ...state, rows: [...rows.slice(0, -1), next], events: record(message) }
}
