import { useLayoutEffect, useRef } from 'react'
import { init, use, graphic } from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, MarkPointComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'

use([LineChart, GridComponent, TooltipComponent, MarkPointComponent, SVGRenderer])

export const series = {
  p: { title: '功率', unit: 'W', min: 200, max: 500, interval: 100, digits: 1 },
  v: { title: '电压', unit: 'V', min: 231, max: 233, interval: 0.5, digits: 2 },
  i: { title: '电流', unit: 'A', min: 1, max: 2.2, interval: 0.4, digits: 3 },
  t: { title: '温度', unit: '°C', min: 30.8, max: 31.7, interval: 0.3, digits: 1 },
}

// Preserve the usual scale while the load is steady. When a relay switches,
// keep the whole step in view without forcing the temperature axis down to zero.
function axisRange(field, values) {
  const { min, max, interval } = series[field]
  const low = Math.min(min, ...values)
  const high = Math.max(max, ...values)
  if (low === min && high === max) return { min, max, interval }

  const step = { p: low < min ? 200 : 100, i: 0.6, t: 1, v: 1 }[field]
  return {
    min: Number((Math.floor(low / step) * step).toFixed(2)),
    max: Number((Math.ceil(high / step) * step).toFixed(2)),
    interval: step,
  }
}

export function Trend({ rows, field='p', compact=false }) {
  const ref = useRef(null)
  const chart = useRef(null)
  const { title, unit, digits } = series[field]
  useLayoutEffect(() => {
    const graph = init(ref.current, null, {renderer: 'svg'})
    chart.current = graph
    const observer = new ResizeObserver(() => graph.resize())
    observer.observe(ref.current)
    return () => {
      observer.disconnect()
      graph.dispose()
      chart.current = null
    }
  }, [])

  useLayoutEffect(() => {
    const values = rows.map(r => r[field])
    const color = '#1677ed'
    const fontFamily = '"Segoe UI", "Noto Sans SC", "Microsoft YaHei", sans-serif'
    chart.current.setOption({
      animation: false,
      textStyle: {fontFamily},
      grid: compact
        ? {top: 8, bottom: 23, left: 7, right: 8}
        : {top: 13, bottom: 30, left: 53, right: 13},
      tooltip: {
        trigger: 'axis', confine: true, renderMode: 'richText',
        formatter: ([item]) => item.name + '   ' + item.value.toFixed(digits) + ' ' + unit,
      },
      xAxis: {
        type: 'category', data: rows.map(r => r.time), boundaryGap: false,
        axisLine: {show: false}, axisTick: {show: false},
        axisLabel: {
          showMaxLabel: true, showMinLabel: true, hideOverlap: true,
          color: '#66788f', margin: compact ? 8 : 12, fontSize: compact ? 11.5 : 13,
          interval: Math.max(0, compact ? rows.length - 2 : Math.ceil((rows.length - 1) / 6) - 1),
          alignMinLabel: 'left', alignMaxLabel: 'right',
        },
      },
      yAxis: {
        type: 'value', ...axisRange(field, values),
        axisLabel: { show: !compact, color: '#62748d', margin: 12, fontSize: 13, formatter: '{value} ' + unit },
        splitLine: { show: !compact, lineStyle: {color: '#dfe8f1', type: 'dashed'} },
      },
      series: [{
        id: 'readings', type: 'line', name: title, data: values,
        smooth: 0.34, smoothMonotone: 'x', showSymbol: false,
        itemStyle: {color}, lineStyle: {color, width: compact ? 2.3 : 2.7},
        areaStyle: {color: new graphic.LinearGradient(0,0,0,1,[
          {offset: 0, color: 'rgba(40,138,255,0.30)'}, {offset: 1, color: 'rgba(40,138,255,0.015)'}
        ])},
        markPoint: {
          symbol: 'circle', symbolSize: compact ? 9 : 12, label: {show: false},
          itemStyle: {color, borderColor: '#fff', borderWidth: 2},
          data: values.length ? [{coord:[values.length-1, values.at(-1)]}] : [],
        },
      }]
    })
  }, [rows, field, compact, digits, unit, title])
  const latest = rows.at(-1)?.[field]
  const detail = Number.isFinite(latest) ? '，最新值 ' + latest.toFixed(digits) + unit : '，暂无数据'
  return <div className="plot" ref={ref} role="img" aria-label={title + '变化曲线' + detail} />
}
