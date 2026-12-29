// Prototype health classifier shared by the simulator and client preview.
// The host MCU is authoritative in hardware mode. Thresholds need bench validation.
export const DEFAULT_DEVICE_CONFIG = Object.freeze({
  healthWarnDeltaOhm: 0.25,
  healthHighDeltaOhm: 0.40,
  healthCriticalDeltaOhm: 10,
  cutResistanceOhm: 10,
  alarmPowerW: 1800,
  cutPowerW: 2200,
  alarmTempC: 65,
  cutTempC: 80,
  ratedCurrentA: 10,
  thermalRisePerAmpSquared: 0.70,
})

export function median3(values) {
  if (!Array.isArray(values) || values.length === 0) return undefined
  const sorted = values.slice(-3).filter(Number.isFinite).sort((a, b) => a - b)
  if (!sorted.length) return undefined
  return sorted[Math.floor(sorted.length / 2)]
}

export function assessDevice(sample, baseline, config = DEFAULT_DEVICE_CONFIG) {
  const faults = sample?.faults ?? {}
  const meterValid = sample?.meterValid !== false &&
    [sample?.voltageV, sample?.currentA, sample?.powerW].every(Number.isFinite)
  const temperatureValid = sample?.temperatureValid !== false && Number.isFinite(sample?.temperatureC)

  if (faults.meterOffline || faults.meterCalibration || !meterValid) {
    return {
      health: 'unknown', operating: 'meter_fault', tripRequested: false,
      reasons: ['计量数据无效，暂停健康判定'], deltaROhm: undefined,
      thermalRisePerAmpSquared: undefined,
    }
  }

  const recentImpedances = Array.isArray(sample?.impedanceSamples) ? sample.impedanceSamples : []
  const smoothedImpedance = recentImpedances.filter(Number.isFinite).length >= 3
    ? median3(recentImpedances)
    : sample?.impedanceOhm
  const deltaROhm = Number.isFinite(smoothedImpedance) && Number.isFinite(baseline?.impedanceOhm)
    ? smoothedImpedance - baseline.impedanceOhm
    : undefined
  const totalTrip = Number.isFinite(smoothedImpedance) && smoothedImpedance >= config.cutResistanceOhm
  const deltaTrip = deltaROhm !== undefined && deltaROhm >= config.healthCriticalDeltaOhm
  const safeCurrent = Math.max(Math.abs(sample.currentA), 0.35)
  const thermalRisePerAmpSquared = temperatureValid && Number.isFinite(baseline?.temperatureC)
    ? (sample.temperatureC - baseline.temperatureC) / (safeCurrent * safeCurrent)
    : undefined
  const lowPower = sample.powerW < config.alarmPowerW * 0.65
  const highLoad = sample.powerW >= config.alarmPowerW || Math.abs(sample.currentA) >= config.ratedCurrentA * 0.8
  const powerAlarm = sample.powerW >= config.alarmPowerW
  const thermalOutlier = Number.isFinite(thermalRisePerAmpSquared) &&
    thermalRisePerAmpSquared > config.thermalRisePerAmpSquared
  const hotAtLowLoad = temperatureValid && lowPower && sample.temperatureC >= config.alarmTempC
  const hotOverall = temperatureValid && sample.temperatureC >= config.alarmTempC

  let health = 'healthy'
  const reasons = []
  if (totalTrip || deltaTrip) {
    health = 'critical'
    reasons.push(totalTrip ? '总阻抗达到断电阈值' : '阻抗增量达到断电阈值')
  } else if (deltaROhm === undefined) {
    health = 'unknown'
    reasons.push('尚无足够有效阻抗样本，等待建立基线')
  } else if (deltaROhm >= config.healthHighDeltaOhm) {
    health = 'degraded'
    reasons.push('阻抗增量持续偏高')
  } else if (deltaROhm >= config.healthWarnDeltaOhm) {
    health = 'watch'
    reasons.push('阻抗增量超过预警参考值')
  }

  if (faults.temperatureOpen || faults.temperatureOffline || !temperatureValid) {
    if (health === 'healthy') health = 'unknown'
    reasons.push('温度模块无效，热风险证据不完整')
  } else if (thermalOutlier && deltaROhm >= config.healthWarnDeltaOhm) {
    if (health === 'watch') health = 'degraded'
    reasons.push('单位电流平方温升高于设备参考模型')
  } else if (hotAtLowLoad && deltaROhm !== undefined && deltaROhm >= config.healthWarnDeltaOhm) {
    if (health !== 'critical') health = 'degraded'
    reasons.push('低负载下高温与阻抗增量同时出现')
  }

  if (powerAlarm) reasons.push('功率达到报警参考值')

  const tripRequested = sample.powerW >= config.cutPowerW ||
    (temperatureValid && sample.temperatureC >= config.cutTempC) ||
    totalTrip || deltaTrip

  let operating = 'normal_load'
  if (faults.temperatureOpen || faults.temperatureOffline) operating = 'sensor_fault'
  else if (hotAtLowLoad || thermalOutlier && !highLoad) operating = 'thermal_risk'
  else if (highLoad && !thermalOutlier && (deltaROhm === undefined || deltaROhm < config.healthWarnDeltaOhm)) operating = 'high_load'
  else if (sample.powerW < 5 && Math.abs(sample.currentA) < 0.05) operating = 'idle'

  if (highLoad && hotOverall && operating === 'high_load') reasons.push('高温与高功率同时出现，阻抗趋势未见异常时更符合大负载工况')
  if (tripRequested) reasons.push('达到断电阈值，需由主机安全仲裁')
  if (!reasons.length) reasons.push('阻抗和温升均处于当前参考范围')

  return { health, operating, powerAlarm, tripRequested, reasons, deltaROhm, thermalRisePerAmpSquared }
}

