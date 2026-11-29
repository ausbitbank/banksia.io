// Shared gzip helpers for on-chain and at-rest payloads.
//
// Ciphertext cannot be compressed by HTTP/CDN transport, so anything that ends
// up encrypted must be compressed first. These helpers use the platform
// `CompressionStream`/`DecompressionStream` only; callers fall back to
// uncompressed output when the API is missing.
//
// Every decompression is bounded. A hostile writer can publish a small gzip
// payload that expands to gigabytes, so `gunzipBytes` cancels the stream as soon
// as the configured limit is crossed.

export const COMPRESSION_GZIP = 'gzip'
export const DEFAULT_DECOMPRESSED_LIMIT = 1024 * 1024

/** A compression failure with a stable code for callers and tests. */
export class CompressionError extends Error {
  constructor (code, message, options = {}) {
    super(message || code)
    this.name = 'CompressionError'
    this.code = code
    if (options && options.cause !== undefined) this.cause = options.cause
  }
}

export function compressionAvailable () {
  return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function'
}

function byteStream (bytes) {
  return new ReadableStream({
    start (controller) {
      controller.enqueue(bytes)
      controller.close()
    }
  })
}

async function collect (stream, limit) {
  const reader = stream.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value)
      total += chunk.length
      if (total > limit) {
        await reader.cancel()
        throw new CompressionError('COMPRESSION_LIMIT', 'The compressed payload expands beyond the allowed size.')
      }
      chunks.push(chunk)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}

/** Gzip bytes. Throws `COMPRESSION_UNAVAILABLE` when the platform lacks the API. */
export async function gzipBytes (bytes) {
  if (!compressionAvailable()) {
    throw new CompressionError('COMPRESSION_UNAVAILABLE', 'This browser cannot compress data.')
  }
  const source = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  try {
    const stream = byteStream(source).pipeThrough(new CompressionStream(COMPRESSION_GZIP))
    return await collect(stream, source.length + 65536)
  } catch (error) {
    if (error instanceof CompressionError) throw error
    throw new CompressionError('COMPRESSION_INVALID', 'The data could not be compressed.', { cause: error })
  }
}

/**
 * Gzip only when the result is strictly smaller.
 *
 * Returns `{ bytes, comp }` where `comp` is `null` for the original bytes. On a
 * platform without compression, or for incompressible/tiny input, the original
 * bytes are returned unchanged so callers can always use the result.
 */
export async function maybeGzipBytes (bytes) {
  const source = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (!compressionAvailable() || source.length === 0) return { bytes: source, comp: null }
  try {
    const compressed = await gzipBytes(source)
    return compressed.length < source.length
      ? { bytes: compressed, comp: COMPRESSION_GZIP }
      : { bytes: source, comp: null }
  } catch {
    return { bytes: source, comp: null }
  }
}

/**
 * Decompress gzip bytes with a hard output cap.
 *
 * Throws `COMPRESSION_UNAVAILABLE`, `COMPRESSION_LIMIT` or `COMPRESSION_INVALID`.
 */
export async function gunzipBytes (bytes, { limit = DEFAULT_DECOMPRESSED_LIMIT } = {}) {
  if (!compressionAvailable()) {
    throw new CompressionError('COMPRESSION_UNAVAILABLE', 'This browser cannot read compressed data.')
  }
  const source = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const max = Number(limit)
  const bounded = Number.isFinite(max) && max > 0 ? Math.trunc(max) : DEFAULT_DECOMPRESSED_LIMIT
  try {
    const stream = byteStream(source).pipeThrough(new DecompressionStream(COMPRESSION_GZIP))
    return await collect(stream, bounded)
  } catch (error) {
    if (error instanceof CompressionError) throw error
    throw new CompressionError('COMPRESSION_INVALID', 'The compressed payload is not valid gzip.', { cause: error })
  }
}
