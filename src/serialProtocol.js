const FRAME_PREFIX = '@OG1,'
const MAX_FRAME_BYTES = 512
const encoder = new TextEncoder()

/** CRC-16/CCITT-FALSE, covering the ASCII bytes passed to this function. */
export function crc16CcittFalse(value) {
  const bytes = typeof value === 'string' ? encoder.encode(value) : value
  let crc = 0xffff
  for (const byte of bytes) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc
}

function encodeValue(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, character =>
    '%' + character.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))
}

function decodeValue(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new Error('BAD_ESCAPE')
  }
}

function normalizeSequence(sequence) {
  if (!Number.isInteger(sequence) || sequence < 0 || sequence > 0xffff) {
    throw new RangeError('Sequence must be an integer from 0 to 65535')
  }
  return sequence.toString(16).toUpperCase().padStart(4, '0')
}

/**
 * Encode one OG1 frame and append the required CRLF terminator.
 * Values use percent encoding so commas, equals signs and asterisks stay unambiguous.
 */
export function encodeFrame({ seq, type, fields = {} }) {
  const sequence = normalizeSequence(seq)
  if (typeof type !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(type)) {
    throw new TypeError('Frame type must contain uppercase ASCII letters, digits or underscores')
  }

  const entries = Object.entries(fields).map(([key, value]) => {
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) {
      throw new TypeError('Field keys must contain uppercase ASCII letters, digits or underscores')
    }
    return key + '=' + encodeValue(value)
  })
  const body = `OG1,${sequence},${type}${entries.length ? ',' + entries.join(',') : ''}`
  const crc = crc16CcittFalse(body).toString(16).toUpperCase().padStart(4, '0')
  return `${FRAME_PREFIX}${sequence},${type}${entries.length ? ',' + entries.join(',') : ''}*${crc}\r\n`
}

/** Decode a complete frame line, with or without its trailing CRLF. */
export function decodeFrame(line) {
  if (typeof line !== 'string') throw new TypeError('Frame line must be a string')
  const normalized = line.replace(/\r?\n$/, '')
  if (normalized.includes('\r') || normalized.includes('\n')) throw new Error('BAD_TERMINATOR')
  if (!normalized.startsWith(FRAME_PREFIX)) throw new Error('BAD_PREFIX')

  const star = normalized.lastIndexOf('*')
  if (star < 0 || star !== normalized.length - 5) throw new Error('BAD_CRC_FIELD')
  const body = normalized.slice(1, star)
  const crcText = normalized.slice(star + 1)
  if (!/^[0-9A-Fa-f]{4}$/.test(crcText)) throw new Error('BAD_CRC_FIELD')
  const expected = Number.parseInt(crcText, 16)
  const actual = crc16CcittFalse(body)
  if (actual !== expected) throw new Error('CRC_MISMATCH')

  const parts = body.split(',')
  if (parts.length < 3 || parts[0] !== 'OG1') throw new Error('BAD_PREFIX')
  if (!/^[0-9A-Fa-f]{4}$/.test(parts[1])) throw new Error('BAD_SEQUENCE')
  if (!/^[A-Z][A-Z0-9_]*$/.test(parts[2])) throw new Error('BAD_TYPE')

  const fields = Object.create(null)
  for (const entry of parts.slice(3)) {
    const equals = entry.indexOf('=')
    if (equals <= 0) throw new Error('BAD_FIELD')
    const key = entry.slice(0, equals)
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw new Error('BAD_FIELD_KEY')
    if (Object.hasOwn(fields, key)) throw new Error('DUPLICATE_FIELD')
    fields[key] = decodeValue(entry.slice(equals + 1))
  }

  return {
    version: 'OG1',
    seq: Number.parseInt(parts[1], 16),
    type: parts[2],
    fields,
    raw: normalized,
  }
}

/** Incremental LF-delimited frame parser for arbitrarily split serial reads. */
export class FrameParser {
  constructor({ maxFrameBytes = MAX_FRAME_BYTES } = {}) {
    if (!Number.isInteger(maxFrameBytes) || maxFrameBytes < 16) {
      throw new RangeError('maxFrameBytes must be an integer of at least 16')
    }
    this.maxFrameBytes = maxFrameBytes
    this._line = []
    this._discarding = false
  }

  reset() {
    this._line = []
    this._discarding = false
  }

  push(chunk) {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk
    if (!(bytes instanceof Uint8Array)) throw new TypeError('Parser input must be a string or Uint8Array')

    const frames = []
    const errors = []
    for (const byte of bytes) {
      if (byte === 0x0a) {
        if (this._discarding) {
          errors.push({ code: 'FRAME_TOO_LONG' })
        } else if (this._line.length > 0) {
          const lineBytes = this._line
          if (lineBytes.at(-1) === 0x0d) lineBytes.pop()
          if (lineBytes.some(value => value < 0x20 || value > 0x7e)) {
            errors.push({ code: 'NON_ASCII_FRAME' })
          } else {
            const raw = String.fromCharCode(...lineBytes)
            if (raw.startsWith('@')) {
              try {
                frames.push(decodeFrame(raw))
              } catch (error) {
                errors.push({ code: error.message || 'BAD_FRAME', raw })
              }
            }
          }
        }
        this._line = []
        this._discarding = false
        continue
      }

      if (this._discarding) continue
      this._line.push(byte)
      if (this._line.length > this.maxFrameBytes) {
        this._line = []
        this._discarding = true
      }
    }
    return { frames, errors }
  }
}

export const protocolLimits = Object.freeze({ maxFrameBytes: MAX_FRAME_BYTES })
