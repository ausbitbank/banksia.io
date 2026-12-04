// Shared Pocket TTS voice-bundle parser.
//
// Every Pocket ONNX bundle stores its predefined voice states in the same
// `PTVB1` container: a name, the state tensors keyed by module path, and their
// shapes. Both the 18M and 100M workers read it.

export function parseVoiceBin (buffer) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 0
  const magic = new TextDecoder().decode(bytes.subarray(0, 5))
  offset += 5
  if (magic !== 'PTVB1') throw new Error('Unsupported Pocket TTS voice bundle')
  const count = view.getUint32(offset, true)
  offset += 4
  const voices = {}

  for (let voiceIndex = 0; voiceIndex < count; voiceIndex++) {
    const nameLength = view.getUint16(offset, true)
    offset += 2
    const name = new TextDecoder().decode(bytes.subarray(offset, offset + nameLength))
    offset += nameLength
    const tensorCount = view.getUint16(offset, true)
    offset += 2
    const tensors = {}

    for (let tensorIndex = 0; tensorIndex < tensorCount; tensorIndex++) {
      const keyLength = view.getUint16(offset, true)
      offset += 2
      const key = new TextDecoder().decode(bytes.subarray(offset, offset + keyLength))
      offset += keyLength
      const dtypeCode = view.getUint8(offset)
      offset += 1
      const rank = view.getUint8(offset)
      offset += 1
      const shape = []
      for (let dim = 0; dim < rank; dim++) {
        shape.push(view.getUint32(offset, true))
        offset += 4
      }
      const byteLength = view.getUint32(offset, true)
      offset += 4
      let data
      if (dtypeCode === 0) data = new Float32Array(bytes.buffer.slice(bytes.byteOffset + offset, bytes.byteOffset + offset + byteLength))
      else if (dtypeCode === 1) data = new BigInt64Array(bytes.buffer.slice(bytes.byteOffset + offset, bytes.byteOffset + offset + byteLength))
      else if (dtypeCode === 2) data = new Uint8Array(bytes.buffer.slice(bytes.byteOffset + offset, bytes.byteOffset + offset + byteLength))
      else throw new Error('Unsupported Pocket TTS voice tensor dtype ' + dtypeCode)
      offset += byteLength
      tensors[key] = { data, shape, dtype: dtypeCode === 0 ? 'float32' : dtypeCode === 1 ? 'int64' : 'bool' }
    }
    voices[name] = tensors
  }
  return voices
}
