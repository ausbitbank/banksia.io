// Minimal SentencePiece Unigram reader used by the Pocket TTS worker.
//
// The model ships a 59 KB tokenizer.model (a protobuf) and no tokenizer.json.
// Parsing the pieces at runtime avoids a multi-megabyte WASM tokenizer bundle
// and keeps the model download self-contained. Only the Unigram model type is
// supported, which is what Pocket TTS uses.

const PIECE_NORMAL = 1
const PIECE_UNKNOWN = 2
const PIECE_CONTROL = 3
const PIECE_BYTE = 6

function readVarint (bytes, offset) {
  let value = 0
  let shift = 0
  while (offset < bytes.length) {
    const byte = bytes[offset++]
    value += (byte & 0x7f) * Math.pow(2, shift)
    if ((byte & 0x80) === 0) return { value, offset }
    shift += 7
  }
  throw new Error('Truncated SentencePiece protobuf')
}

function readFields (bytes, start = 0, end = bytes.length) {
  const fields = []
  let offset = start
  while (offset < end) {
    const key = readVarint(bytes, offset)
    offset = key.offset
    const field = Math.floor(key.value / 8)
    const wire = key.value % 8
    if (wire === 0) {
      const result = readVarint(bytes, offset)
      fields.push({ field, wire, value: result.value })
      offset = result.offset
    } else if (wire === 1) {
      fields.push({ field, wire, value: bytes.subarray(offset, offset + 8) })
      offset += 8
    } else if (wire === 2) {
      const length = readVarint(bytes, offset)
      offset = length.offset
      fields.push({ field, wire, value: bytes.subarray(offset, offset + length.value) })
      offset += length.value
    } else if (wire === 5) {
      fields.push({ field, wire, value: bytes.subarray(offset, offset + 4) })
      offset += 4
    } else {
      throw new Error('Unsupported SentencePiece protobuf wire type ' + wire)
    }
  }
  return fields
}

function readFloat32LE (bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getFloat32(0, true)
}

function parseModel (bytes) {
  const pieces = []
  let addDummyPrefix = true
  let removeExtraWhitespaces = true
  let escapeWhitespaces = true
  let byteFallback = false

  for (const field of readFields(bytes)) {
    if (field.field === 1 && field.wire === 2) {
      const piece = { piece: '', score: 0, type: PIECE_NORMAL }
      for (const sub of readFields(field.value)) {
        if (sub.field === 1 && sub.wire === 2) piece.piece = new TextDecoder().decode(sub.value)
        else if (sub.field === 2 && sub.wire === 5) piece.score = readFloat32LE(sub.value)
        else if (sub.field === 3 && sub.wire === 0) piece.type = sub.value
      }
      pieces.push(piece)
    } else if (field.field === 2 && field.wire === 2) {
      // TrainerSpec: byte_fallback is field 35.
      for (const sub of readFields(field.value)) {
        if (sub.field === 35 && sub.wire === 0) byteFallback = Boolean(sub.value)
      }
    } else if (field.field === 3 && field.wire === 2) {
      for (const sub of readFields(field.value)) {
        if (sub.field === 3 && sub.wire === 0) addDummyPrefix = Boolean(sub.value)
        else if (sub.field === 4 && sub.wire === 0) removeExtraWhitespaces = Boolean(sub.value)
        else if (sub.field === 5 && sub.wire === 0) escapeWhitespaces = Boolean(sub.value)
      }
    }
  }

  return { pieces, addDummyPrefix, removeExtraWhitespaces, escapeWhitespaces, byteFallback }
}

function normalize (text, model) {
  let value = String(text ?? '')
  if (model.removeExtraWhitespaces) {
    value = value.replace(/[ \t]+/g, ' ').trim()
  }
  if (!value) return ''
  if (model.addDummyPrefix && !value.startsWith(' ')) value = ' ' + value
  if (model.escapeWhitespaces) value = value.replace(/ /g, '\u2581')
  return value
}

export class SentencePieceUnigram {
  constructor (buffer) {
    const model = parseModel(new Uint8Array(buffer))
    this.pieces = model.pieces
    this.addDummyPrefix = model.addDummyPrefix
    this.removeExtraWhitespaces = model.removeExtraWhitespaces
    this.escapeWhitespaces = model.escapeWhitespaces
    this.byteFallback = model.byteFallback
    this.pieceToId = new Map()
    this.unknownId = 0
    this.minScore = 0
    for (let id = 0; id < this.pieces.length; id++) {
      const entry = this.pieces[id]
      if (!this.pieceToId.has(entry.piece)) this.pieceToId.set(entry.piece, id)
      if (entry.type === PIECE_UNKNOWN) this.unknownId = id
      if (entry.score < this.minScore) this.minScore = entry.score
    }
    this.maxPieceLength = this.pieces.reduce((max, entry) => Math.max(max, Array.from(entry.piece).length), 1)
  }

  encodeIds (text) {
    const normalized = normalize(text, this)
    if (!normalized) return []
    const chars = Array.from(normalized)
    const length = chars.length
    const scores = new Float64Array(length + 1).fill(-Infinity)
    const previous = new Int32Array(length + 1).fill(-1)
    const chosen = new Int32Array(length + 1).fill(-1)
    scores[0] = 0
    const unknownPenalty = this.minScore - 10

    for (let start = 0; start < length; start++) {
      if (!Number.isFinite(scores[start])) continue
      let found = false
      const limit = Math.min(length, start + this.maxPieceLength)
      for (let end = start + 1; end <= limit; end++) {
        const candidate = chars.slice(start, end).join('')
        const id = this.pieceToId.get(candidate)
        if (id === undefined) continue
        const entry = this.pieces[id]
        if (entry.type === PIECE_CONTROL) continue
        const score = scores[start] + entry.score
        if (score > scores[end]) {
          scores[end] = score
          previous[end] = start
          chosen[end] = id
        }
        found = true
      }
      if (!found && scores[start + 1] < unknownPenalty) {
        scores[start + 1] = unknownPenalty
        previous[start + 1] = start
        chosen[start + 1] = this.unknownId
      }
    }

    if (!Number.isFinite(scores[length])) {
      return chars.map(() => this.unknownId)
    }

    const ids = []
    let cursor = length
    while (cursor > 0) {
      ids.push(chosen[cursor])
      cursor = previous[cursor]
    }
    return ids.reverse()
  }

  decodeIds (ids) {
    let out = ''
    for (const id of ids) {
      const entry = this.pieces[id]
      if (!entry || entry.type === PIECE_CONTROL) continue
      if (entry.type === PIECE_UNKNOWN) continue
      if (entry.type === PIECE_BYTE && /^<0x[0-9A-Fa-f]{2}>$/.test(entry.piece)) {
        out += String.fromCharCode(parseInt(entry.piece.slice(3, 5), 16))
        continue
      }
      out += entry.piece
    }
    return out.replace(/\u2581/g, ' ').trim()
  }
}

export function createSentencePiece (buffer) {
  return new SentencePieceUnigram(buffer)
}
