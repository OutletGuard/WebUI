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

export function fieldText(fields, keys, fallback) {
  for (const key of keys) if (fields[key] !== undefined) return String(fields[key])
  return fallback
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
