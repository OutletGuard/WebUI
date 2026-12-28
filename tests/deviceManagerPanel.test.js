import test from 'node:test'
import assert from 'node:assert/strict'
import React, { Children } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('latched trip explains its cause and requires the explicit manual acknowledgement action', async () => {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  })
  try {
    const { DeviceManagerPanel } = await server.ssrLoadModule('/DeviceManagerPanel.jsx')
    let clearCount = 0
    let resetCount = 0
    const props = {
      values: {},
      tripped: true,
      tripReason: '接触阻抗增量达到断电阈值',
      onClearTrip: () => { clearCount += 1 },
      onReset: () => { resetCount += 1 },
    }
    const markup = renderToStaticMarkup(React.createElement(DeviceManagerPanel, props))
    assert.ok(markup.includes('保护已锁存'))
    assert.ok(markup.includes('接触阻抗增量达到断电阈值'))
    assert.ok(markup.includes('人工确认故障已处理'))
    assert.ok(markup.includes('K1 和 K2 已锁定'))

    const controls = []
    function collect(element) {
      if (!element?.props) return
      if (element.type === 'button' || element.type === 'input') controls.push(element)
      Children.forEach(element.props.children, collect)
    }
    collect(DeviceManagerPanel(props))
    const clearButton = controls.find(control => control.type === 'button' && control.props.children === '人工确认故障已处理')
    const resetButton = controls.find(control => control.type === 'button' && control.props.children === '恢复默认')
    const k1Button = controls.find(control => control.type === 'button' && String(control.props.children).includes('800 ms'))

    assert.ok(clearButton)
    clearButton.props.onClick()
    assert.equal(clearCount, 1)
    assert.ok(resetButton)
    assert.equal(resetButton.props.disabled, false)
    resetButton.props.onClick()
    assert.equal(resetCount, 1)
    assert.equal(k1Button.props.disabled, true)
    const checkboxes = [...markup.matchAll(/<input type="checkbox"[^>]*>/g)].map(match => match[0])
    assert.ok(checkboxes[0].includes('disabled=""'), 'K2 toggle must be locked while tripped')
    const physicalInputs = [...markup.matchAll(/<input type="number"[^>]*>/g)].map(match => match[0])
    assert.ok(physicalInputs.length > 0)
    assert.ok(physicalInputs.every(input => !input.includes('disabled=""')), 'physical hooks remain editable while tripped')
  } finally {
    await server.close()
  }
})
