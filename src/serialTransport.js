import { encodeFrame, FrameParser } from './serialProtocol.js'

const SERIAL_OPTIONS = Object.freeze({
  baudRate: 115200,
  dataBits: 8,
  stopBits: 1,
  parity: 'none',
  flowControl: 'none',
})

function asciiText(bytes) {
  let text = ''
  const step = 8192
  for (let start = 0; start < bytes.length; start += step) {
    text += String.fromCharCode(...bytes.subarray(start, Math.min(start + step, bytes.length)))
  }
  return text
}

export class SerialNotSupportedError extends Error {
  constructor() {
    super('Web Serial is unavailable in this browser or page context')
    this.name = 'SerialNotSupportedError'
  }
}

export class SerialNotConnectedError extends Error {
  constructor() {
    super('No serial device is connected')
    this.name = 'SerialNotConnectedError'
  }
}

export class SerialCommandRejectedError extends Error {
  constructor(frame) {
    const reason = frame?.fields?.REASON ?? frame?.fields?.ERROR ?? frame?.fields?.CODE
    super(reason ? `Device rejected command: ${reason}` : 'Device rejected command')
    this.name = 'SerialCommandRejectedError'
    this.frame = frame
  }
}

/**
 * Browser Web Serial adapter for the OG1 ASCII framed protocol.
 * Call connect() directly from a user-gesture handler so requestPort() can open its chooser.
 */
export class SerialTransport {
  constructor({ serial = globalThis.navigator?.serial, parser = new FrameParser(), now = Date.now } = {}) {
    this.serial = serial
    this.parser = parser
    this.now = now
    this._listeners = new Map()
    this._state = 'disconnected'
    this._port = null
    this._reader = null
    this._readTask = null
    this._closing = false
    this._disconnectPromise = null
    this._sequence = 0
    this._pending = new Map()
    this._writeQueue = Promise.resolve()
    this._portDisconnectListener = null
  }

  get state() {
    return this._state
  }

  get connected() {
    return this._state === 'connected' && this._port !== null
  }

  get supported() {
    return Boolean(this.serial && typeof this.serial.requestPort === 'function')
  }

  on(eventName, listener) {
    if (typeof listener !== 'function') throw new TypeError('Listener must be a function')
    const listeners = this._listeners.get(eventName) ?? new Set()
    listeners.add(listener)
    this._listeners.set(eventName, listeners)
    return () => this.off(eventName, listener)
  }

  off(eventName, listener) {
    const listeners = this._listeners.get(eventName)
    if (!listeners) return
    listeners.delete(listener)
    if (listeners.size === 0) this._listeners.delete(eventName)
  }

  _emit(eventName, detail) {
    for (const listener of this._listeners.get(eventName) ?? []) {
      try {
        listener(detail)
      } catch (error) {
        for (const onError of this._listeners.get('listener-error') ?? []) {
          try { onError({ eventName, error }) } catch { /* Keep transport callbacks isolated. */ }
        }
      }
    }
  }

  _setState(state, detail = {}) {
    const previous = this._state
    this._state = state
    if (previous !== state) this._emit('state', { state, previous, ...detail })
  }

  _nextSequence() {
    for (let attempts = 0; attempts < 0x10000; attempts += 1) {
      this._sequence = (this._sequence + 1) & 0xffff
      if (!this._pending.has(this._sequence)) return this._sequence
    }
    throw new Error('No free protocol sequence numbers')
  }

  async connect({ filters } = {}) {
    if (!this.supported) throw new SerialNotSupportedError()
    if (this.connected || this._state === 'opening' || this._state === 'requesting') {
      throw new Error('Serial connection is already active')
    }
    this._setState('requesting')
    let port = null

    try {
      // This call is deliberately made before the first await to preserve transient user activation.
      const requestedPort = filters?.length
        ? this.serial.requestPort({ filters })
        : this.serial.requestPort()
      port = await requestedPort
      this._setState('opening')
      await port.open({ ...SERIAL_OPTIONS })

      if (!port.readable || !port.writable) throw new Error('Selected serial port is not readable and writable')
      this._port = port
      this._closing = false
      this.parser.reset()
      this._installDisconnectListener(port)
      this._setState('connected', { portInfo: port.getInfo?.() ?? {} })
      this._reader = port.readable.getReader()
      this._readTask = this._readLoop(this._reader, port)
      this._emit('connect', { portInfo: port.getInfo?.() ?? {}, options: SERIAL_OPTIONS })
      return port
    } catch (error) {
      if (port) {
        this._removeDisconnectListener(port)
        if (this._reader) {
          try { await this._reader.cancel() } catch { /* Opening may have failed before a reader existed. */ }
          try { this._reader.releaseLock?.() } catch { /* Ignore an already released reader. */ }
        }
        this._reader = null
        this._readTask = null
        this._port = null
        try { await port.close() } catch { /* A failed open can leave the port already closed. */ }
      }
      this._setState('disconnected', { error })
      this._emit('error', { phase: 'connect', error, cancelled: error?.name === 'NotFoundError' || error?.name === 'AbortError' })
      throw error
    }
  }

  _installDisconnectListener(port) {
    if (typeof port.addEventListener !== 'function') return
    this._portDisconnectListener = () => { void this._handleUnexpectedDisconnect(port, 'device-disconnected') }
    port.addEventListener('disconnect', this._portDisconnectListener)
  }

  _removeDisconnectListener(port) {
    if (this._portDisconnectListener && typeof port?.removeEventListener === 'function') {
      port.removeEventListener('disconnect', this._portDisconnectListener)
    }
    this._portDisconnectListener = null
  }

  async _readLoop(reader, port) {
    let failure = null
    try {
      while (!this._closing && this._port === port) {
        const { value, done } = await reader.read()
        if (done) break
        if (!value) continue

        const receivedAt = this.now()
        const bytes = value instanceof Uint8Array ? value : new Uint8Array(value)
        this._emit('serial-log', {
          direction: 'rx', at: receivedAt, bytes,
          text: asciiText(bytes),
        })
        const { frames, errors } = this.parser.push(bytes)
        for (const frame of frames) {
          this._emit('frame', { frame, receivedAt })
          this._emit('protocol-log', { direction: 'rx', at: receivedAt, frame, raw: frame.raw })
          if (frame.type === 'ACK' || frame.type === 'NACK') this._settleResponse(frame)
        }
        for (const protocolError of errors) {
          this._emit('protocol-error', { ...protocolError, at: receivedAt })
        }
      }
    } catch (error) {
      if (!this._closing) {
        failure = error
        this._emit('error', { phase: 'read', error })
      }
    } finally {
      try { reader.releaseLock?.() } catch { /* A disconnected port may already release the lock. */ }
      if (this._reader === reader) this._reader = null
      if (!this._closing && this._port === port) {
        await this._handleUnexpectedDisconnect(port, failure ? 'read-error' : 'device-disconnected', failure, true)
      }
    }
  }

  async _handleUnexpectedDisconnect(port, reason, error, fromReader = false) {
    if (this._port !== port || this._closing) return
    this._closing = true
    this._removeDisconnectListener(port)
    this._rejectPending(new SerialNotConnectedError())
    if (!fromReader) {
      try { await this._reader?.cancel() } catch { /* The OS may already have torn down the port. */ }
      try { await this._readTask } catch { /* The read loop handles its own errors. */ }
    }
    this._port = null
    try { await port.close() } catch (closeError) {
      this._emit('error', { phase: 'close-after-disconnect', error: closeError })
    }
    this._setState('disconnected', { reason, error })
    this._emit('disconnect', { reason, error })
    this._closing = false
  }

  async disconnect({ reason = 'user' } = {}) {
    if (this._disconnectPromise) return this._disconnectPromise
    this._disconnectPromise = this._disconnect(reason).finally(() => { this._disconnectPromise = null })
    return this._disconnectPromise
  }

  async _disconnect(reason) {
    const port = this._port
    if (!port) {
      this._rejectPending(new SerialNotConnectedError())
      this._setState('disconnected', { reason })
      return
    }

    this._closing = true
    this._setState('closing', { reason })
    this._rejectPending(new SerialNotConnectedError())
    this._removeDisconnectListener(port)

    try { await this._reader?.cancel() } catch (error) {
      this._emit('error', { phase: 'cancel-read', error })
    }
    try { await this._readTask } catch { /* _readLoop emits its own read errors. */ }
    try { await this._writeQueue } catch { /* A failed write is reported where it occurred. */ }
    this._reader = null
    this._readTask = null
    this._port = null
    try { await port.close() } catch (error) {
      this._emit('error', { phase: 'close', error })
    }

    this._setState('disconnected', { reason })
    this._emit('disconnect', { reason })
    this._closing = false
  }

  sendFrame(type, fields = {}, { seq } = {}) {
    if (!this.connected) return Promise.reject(new SerialNotConnectedError())
    const sequence = seq === undefined ? this._nextSequence() : seq
    let line
    try {
      line = encodeFrame({ seq: sequence, type, fields })
    } catch (error) {
      return Promise.reject(error)
    }
    const bytes = new TextEncoder().encode(line)
    const port = this._port
    const operation = this._writeQueue.then(async () => {
      if (!this.connected || this._port !== port) throw new SerialNotConnectedError()
      const writer = port.writable.getWriter()
      try {
        await writer.write(bytes)
      } finally {
        writer.releaseLock?.()
      }
      this._emit('serial-log', { direction: 'tx', at: this.now(), bytes, text: line })
      this._emit('protocol-log', { direction: 'tx', at: this.now(), raw: line, seq: sequence, type, fields })
      return { seq: sequence, line }
    })
    this._writeQueue = operation.catch(() => {})
    return operation
  }

  sendCommand(type, fields = {}, { timeoutMs = 2000 } = {}) {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      return Promise.reject(new RangeError('timeoutMs must be a positive number'))
    }
    if (!this.connected) return Promise.reject(new SerialNotConnectedError())
    const seq = this._nextSequence()

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(seq)
        const error = new Error(`Timed out waiting for ACK for sequence ${seq.toString(16).toUpperCase().padStart(4, '0')}`)
        error.name = 'SerialAckTimeoutError'
        reject(error)
      }, timeoutMs)
      this._pending.set(seq, { resolve, reject, timer, command: type })

      this.sendFrame(type, fields, { seq }).catch(error => {
        const pending = this._pending.get(seq)
        if (!pending) return
        clearTimeout(pending.timer)
        this._pending.delete(seq)
        reject(error)
      })
    })
  }

  _settleResponse(frame) {
    const pending = this._pending.get(frame.seq)
    if (!pending) return
    clearTimeout(pending.timer)
    this._pending.delete(frame.seq)
    if (frame.type === 'NACK') pending.reject(new SerialCommandRejectedError(frame))
    else pending.resolve(frame)
  }

  _rejectPending(error) {
    for (const [seq, pending] of this._pending) {
      clearTimeout(pending.timer)
      pending.reject(error)
      this._pending.delete(seq)
    }
  }
}

export { SERIAL_OPTIONS }
