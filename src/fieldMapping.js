/** Read a numeric protocol field, optionally assigning different scales to aliases. */
export function fieldNumber(fields, keys, scale = 1) {
  for (const key of keys) {
    if (fields[key] === undefined || fields[key] === '') continue
    const number = Number(fields[key])
    if (Number.isFinite(number)) {
      const divisor = typeof scale === 'number' ? scale : (scale[key] ?? 1)
      return number / divisor
    }
  }
  return undefined
}

export function fieldBoolean(fields, keys) {
  for (const key of keys) {
    if (fields[key] === undefined) continue
    return ['1', 'true', 'on', 'yes'].includes(String(fields[key]).toLowerCase())
  }
  return undefined
}

export function telemetryTemperatureC(fields) {
  if (fieldBoolean(fields, ['TEMP_VALID', 'TEMP_OK']) === false) return undefined
  const tenths = fieldNumber(fields, ['T_X10', 'TEMP_X10'])
  // The host sends INT16_MIN when the temperature probe has no reading.
  if (tenths !== undefined) return tenths === -32768 ? undefined : tenths / 10
  return fieldNumber(fields, ['TEMP', 'TEMPERATURE_C'])
}

export function fieldText(fields, keys, fallback) {
  for (const key of keys) if (fields[key] !== undefined) return String(fields[key])
  return fallback
}

export function meterStatus(online, error, boot) {
  if (online === undefined) return '状态未知'
  if (online) return error === 'P_WAIT' ? '等待新功率' : '在线'
  if (error === 'P_STALE' && (boot === 'SELF_TEST' || boot === 'WAIT_METER')) return '等待首次功率'
  return ({
    P_STALE: '功率更新超时', NO_FRAME: '通信超时', CAL_INVALID: '校准异常',
    V_INVALID: '电压无效', P_INVALID: '功率无效', P_UNCERTAIN: '功率待确认',
  })[error] ?? '计量异常'
}

// Mobile display only. Midpoints go to the higher of the 0/5/10/15 Ω levels.
function mobileImpedanceLevel(ohms) {
  if (!Number.isFinite(ohms) || ohms < 0) return undefined
  return Math.min(15, Math.round(ohms / 5) * 5)
}

export function mobileImpedanceLabel(ohms) {
  const level = mobileImpedanceLevel(ohms)
  return level === undefined ? '—' : `≈ ${level}`
}

export function mobileHealthGrade({ health, operating, impedanceOhm, sensorsReady, fault }) {
  if (fault) return 'critical'
  if (health === 'watch' && sensorsReady && mobileImpedanceLevel(impedanceOhm) === 0 &&
      (operating === 'normal_load' || operating === 'idle')) return 'healthy'
  return health
}

export function isNoDropResult(fields) {
  return fields.RESULT === 'NO_DROP' && fields.R_MOHM === '0' && fields.VALID === '0'
}

export function measurementFailure(fields) {
  const code = fieldText(fields, ['NAME', 'ERROR', 'REASON', 'CODE'], '测量结果无效')
  const message = ({
    BASELINE_TIMEOUT: '基线采集超时，K1 未接通',
    BASELINE_LOAD_CHANGED: '基线采集期间负载变化，K1 未接通',
    MEASURE_TOTAL_TIMEOUT: '测量超时，未及时收齐有效样本（34）',
    MEASURE_BAD_STEP: '探测电流增量不足',
    MEASURE_UNSTABLE_DROP: '电压在基线两侧波动，压降不稳定',
    MEASURE_NO_VOLTAGE_DROP: '未分辨出压降，无法计算阻抗',
    MEASURE_VOLTAGE_RISE: '探测期间电压上升，无法计算阻抗',
    MEASURE_POWER_STEP_INVALID: '功率增量与 1 kΩ 探测支路不符',
    MEASURE_DROP_TIMEOUT: '5 秒内未取得连续 4 帧稳定压降，K1 已收到断开命令',
    MEASURE_STABILITY_TIMEOUT: '探测期间未取得 4 帧稳定样本',
    PROBE_TIMEOUT: '探测超时，K1 已收到断开命令',
    PROBE_POWER_INTERLOCK: '预计探测功率达到跳闸阈值',
    PROBE_COOLDOWN: '探测支路冷却中，K1 断开满 10 秒后可再次启动',
    MEASURE_CANCELLED_K1_OFF: '已取消测量',
    MEASURE_CANCELLED_K2_OFF: 'K2 断开，测量已取消',
  })[code] ?? code
  const v1 = fieldNumber(fields, ['V1_X100'], 100)
  const v2 = fieldNumber(fields, ['V2_X100'], 100)
  if (v1 > 0 && v2 > 0) return `${message}（${v1.toFixed(2)} → ${v2.toFixed(2)} V）`
  if (code === 'BASELINE_TIMEOUT' && fields.NP1 !== undefined) return `${message}（窗口内新功率 ${fields.NP1} 帧）`
  return message
}

export function healthGrade(value, fallback = 'unknown') {
  const normalized = String(value ?? '').toUpperCase()
  return ({ NORMAL: 'healthy', HEALTHY: 'healthy', WARNING: 'watch', WATCH: 'watch',
    DEGRADED: 'degraded', CRITICAL: 'critical', DANGER: 'critical', UNKNOWN: 'unknown' })[normalized] ?? fallback
}

export function operatingState(value, fallback = 'unknown') {
  const normalized = String(value ?? '').toUpperCase()
  return ({ IDLE: 'idle', LOAD_ON: 'normal_load', NORMAL_LOAD: 'normal_load',
    HIGH_LOAD: 'high_load', OVER_TEMP: 'thermal_risk', TEMP_RISE: 'thermal_risk',
    THERMAL_RISK: 'thermal_risk', MEASURING: 'normal_load', METER_FAULT: 'meter_fault',
    SENSOR_FAULT: 'sensor_fault', PROTECTED: 'thermal_risk', UNKNOWN: 'unknown' })[normalized] ?? fallback
}
