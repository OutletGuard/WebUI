import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeFrame, decodeFrame, crc16CcittFalse, FrameParser } from '../src/serialProtocol.js'
import { SerialTransport, SERIAL_OPTIONS } from '../src/serialTransport.js'

class FakeReadable {
  constructor() {
    this.chunks = []
    this.waiters = []
    this.closed = false
  }

  getReader() {
    const owner = this
    return {
      read() {
        if (owner.chunks.length) return Promise.resolve({ value: owner.chunks.shift(), done: false })
        if (owner.closed) return Promise.resolve({ value: undefined, done: true })
        return new Promise(resolve => owner.waiters.push(resolve))
      },
      cancel() {
        owner.closed = true
        for (const resolve of owner.waiters.splice(0)) resolve({ value: undefined, done: true })
        return Promise.resolve()
      },
      releaseLock() {},
    }
  }

  push(chunk) {
    const bytes = chunk instanceof Uint8Array ? chunk : new TextEncoder().encode(chunk)
    const waiter = this.waiters.shift()
    if (waiter) waiter({ value: bytes, done: false })
    else this.chunks.push(bytes)
  }
}

class FakePort extends EventTarget {
  constructor() {
    super()
    this.readableSource = new FakeReadable()
    this.readable = { getReader: () => this.readableSource.getReader() }
    this.written = []
    this.writable = {
      getWriter: () => ({
        write: async bytes => {
          this.written.push(bytes)
          this.onWrite?.(bytes)
        },
        releaseLock() {},
      }),
    }
    this.isOpen = false
    this.openOptions = null
  }

  async open(options) {
    this.isOpen = true
    this.openOptions = options
  }

  async close() {
    this.isOpen = false
    this.readableSource.closed = true
    for (const resolve of this.readableSource.waiters.splice(0)) resolve({ value: undefined, done: true })
  }

  getInfo() {
    return { usbVendorId: 0x1a86, usbProductId: 0x7523 }
  }
}

test('CRC-16/CCITT-FALSE matches the standard check vector', () => {
  assert.equal(crc16CcittFalse('123456789'), 0x29b1)
})

test('frame encoder and decoder round-trip escaped ASCII field values', () => {
  const line = encodeFrame({
    seq: 0x01af,
    type: 'SET_CONFIG',
    fields: { KEY: 'HEALTH_AT', VALUE: 'a,b=c*d\r\n雪' },
  })
  assert.match(line, /^@OG1,01AF,SET_CONFIG,KEY=HEALTH_AT,VALUE=.*\*[0-9A-F]{4}\r\n$/)
  assert.deepEqual(decodeFrame(line), {
    version: 'OG1',
    seq: 0x01af,
    type: 'SET_CONFIG',
    fields: Object.assign(Object.create(null), { KEY: 'HEALTH_AT', VALUE: 'a,b=c*d\r\n雪' }),
    raw: line.slice(0, -2),
  })
})

test('stream parser handles fragments, multiple frames and malformed CRCs', () => {
  const first = encodeFrame({ seq: 4, type: 'STATUS', fields: { K2: 0 } })
  const second = encodeFrame({ seq: 5, type: 'TELEMETRY', fields: { P_W: '123.4' } })
  const parser = new FrameParser()
  const a = parser.push(first.slice(0, 7))
  const b = parser.push(new TextEncoder().encode(first.slice(7) + second))
  assert.deepEqual(a.frames, [])
  assert.equal(b.frames.length, 2)
  assert.equal(b.frames[0].type, 'STATUS')
  assert.equal(b.frames[1].fields.P_W, '123.4')

  const corrupted = second.replace(/\*([0-9A-F]{4})/, '*0000')
  const invalid = parser.push(corrupted)
  assert.equal(invalid.frames.length, 0)
  assert.equal(invalid.errors[0].code, 'CRC_MISMATCH')
})

test('stream parser drops an oversized line and resumes on the next frame', () => {
  const parser = new FrameParser({ maxFrameBytes: 40 })
  const valid = encodeFrame({ seq: 9, type: 'ACK', fields: { RESULT: 'OK' } })
  const output = parser.push('@'.padEnd(50, 'x') + '\r\n' + valid)
  assert.equal(output.errors[0].code, 'FRAME_TOO_LONG')
  assert.equal(output.frames.length, 1)
  assert.equal(output.frames[0].seq, 9)
})

test('serial adapter opens at 115200 8N1, writes a command, receives its ACK and closes', async () => {
  const port = new FakePort()
  let chooserCalls = 0
  const transport = new SerialTransport({
    serial: {
      requestPort() {
        chooserCalls += 1
        return Promise.resolve(port)
      },
    },
  })
  const receivedLogs = []
  transport.on('serial-log', event => receivedLogs.push(event))

  await transport.connect()
  assert.equal(chooserCalls, 1)
  assert.deepEqual(port.openOptions, SERIAL_OPTIONS)
  assert.equal(transport.connected, true)

  port.onWrite = bytes => {
    const request = decodeFrame(new TextDecoder().decode(bytes))
    port.readableSource.push(encodeFrame({ seq: request.seq, type: 'ACK', fields: { RESULT: 'OK' } }))
  }
  const acknowledgement = await transport.sendCommand('PING', { NONCE: 'test' })
  assert.equal(acknowledgement.type, 'ACK')
  assert.equal(acknowledgement.fields.RESULT, 'OK')
  assert.equal(decodeFrame(new TextDecoder().decode(port.written[0])).type, 'PING')

  await transport.disconnect()
  assert.equal(transport.state, 'disconnected')
  assert.equal(port.isOpen, false)
  assert.ok(receivedLogs.some(event => event.direction === 'tx'))
  assert.ok(receivedLogs.some(event => event.direction === 'rx'))
})

test('serial adapter rejects commands when disconnected and reports unsupported Web Serial', async () => {
  const transport = new SerialTransport({ serial: null })
  assert.equal(transport.supported, false)
  await assert.rejects(transport.connect(), error => error.name === 'SerialNotSupportedError')
  await assert.rejects(transport.sendFrame('PING'), error => error.name === 'SerialNotConnectedError')
})

test('unexpected USB disconnect rejects pending commands and closes the adapter', async () => {
  const port = new FakePort()
  const transport = new SerialTransport({ serial: { requestPort: () => Promise.resolve(port) } })
  await transport.connect()

  const pending = transport.sendCommand('GET_STATUS', {}, { timeoutMs: 1000 })
  await new Promise(resolve => setImmediate(resolve))
  const disconnected = new Promise(resolve => transport.on('disconnect', resolve))
  port.dispatchEvent(new Event('disconnect'))

  await assert.rejects(pending, error => error.name === 'SerialNotConnectedError')
  const result = await disconnected
  assert.equal(result.reason, 'device-disconnected')
  assert.equal(transport.state, 'disconnected')
  assert.equal(port.isOpen, false)
})

test('same-sequence NACK rejects a pending command immediately with the response frame', async () => {
  const port = new FakePort()
  const transport = new SerialTransport({ serial: { requestPort: () => Promise.resolve(port) } })
  await transport.connect()
  port.onWrite = bytes => {
    const request = decodeFrame(new TextDecoder().decode(bytes))
    port.readableSource.push(encodeFrame({
      seq: request.seq,
      type: 'NACK',
      fields: { CODE: 'UNSAFE', REASON: 'K1 is locked' },
    }))
  }

  await assert.rejects(
    transport.sendCommand('SET_OUTPUT', { OUTPUT: 'K1', STATE: 1 }, { timeoutMs: 1000 }),
    error => {
      assert.equal(error.name, 'SerialCommandRejectedError')
      assert.equal(error.frame.type, 'NACK')
      assert.equal(error.frame.fields.CODE, 'UNSAFE')
      assert.equal(error.frame.fields.REASON, 'K1 is locked')
      return true
    },
  )
  await transport.disconnect()
})
