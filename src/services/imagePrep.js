// Client-side preparation of composer images for web upload.
//
// The image host accepts the original bytes, but phone photos are often
// huge, rotated with EXIF metadata and carry location data. This helper draws
// the image into a canvas (which applies orientation and strips EXIF), scales
// it down and re-encodes it. Unsupported formats, animated images and any
// failure keep the original file untouched so an upload never becomes
// impossible because optimization was unavailable.

export const OPTIMIZE_MAX_DIMENSION = 2048
export const OPTIMIZE_JPEG_QUALITY = 0.86
export const OPTIMIZE_WEBP_QUALITY = 0.86

const OPTIMIZABLE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/bmp'])
const MIME_BY_EXTENSION = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  bmp: 'image/bmp',
  avif: 'image/avif'
}

function fileType (file) {
  const type = String(file?.type || '').toLowerCase()
  if (type) return type
  const ext = String(file?.name || '').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]
  return MIME_BY_EXTENSION[ext] || ''
}

function hasAscii (bytes, text) {
  const needle = Array.from(text, char => char.charCodeAt(0))
  const limit = Math.min(bytes.length - needle.length, 64 * 1024)
  for (let index = 0; index <= limit; index += 1) {
    let match = true
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (bytes[index + offset] !== needle[offset]) {
        match = false
        break
      }
    }
    if (match) return true
  }
  return false
}

/** Detect formats that may carry animation so their original bytes are kept. */
export function isAnimatedImageBytes (input) {
  if (!input) return false
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (bytes.length < 6) return false
  const head = String.fromCharCode(...bytes.slice(0, 6))
  if (head === 'GIF87a' || head === 'GIF89a') return true
  if (hasAscii(bytes, 'acTL')) return true // APNG
  if (hasAscii(bytes, 'ANIM') || hasAscii(bytes, 'ANMF')) return true // animated WebP
  return false
}

/** Formats the browser canvas can safely re-encode. */
export function canOptimizeImage (file) {
  if (!file || !(Number(file.size) > 0)) return false
  const type = fileType(file)
  if (type === 'image/gif' || type === 'image/svg+xml') return false
  return OPTIMIZABLE_TYPES.has(type)
}

/** Scale down to fit `maxDimension` on the longest side; never upscale. */
export function chooseTargetDimensions (width, height, { maxDimension = OPTIMIZE_MAX_DIMENSION } = {}) {
  const w = Math.max(1, Math.round(Number(width) || 0))
  const h = Math.max(1, Math.round(Number(height) || 0))
  const limit = Math.max(1, Math.round(Number(maxDimension) || OPTIMIZE_MAX_DIMENSION))
  const longest = Math.max(w, h)
  if (longest <= limit) return { width: w, height: h, scale: 1 }
  const scale = limit / longest
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    scale
  }
}

export function outputMimeType (file) {
  const type = fileType(file)
  if (type === 'image/png') return 'image/png'
  if (type === 'image/webp') return 'image/webp'
  return 'image/jpeg'
}

export function extensionForMime (mime) {
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  return 'jpg'
}

export function preparedImageName (name, mime) {
  const base = String(name || 'image').replace(/\.[^.]+$/, '') || 'image'
  return base + '.' + extensionForMime(mime)
}

function keptOriginal (file, reason, extra = {}) {
  const size = Number(file?.size) || 0
  return {
    file,
    original: file,
    optimized: false,
    reason,
    originalSize: size,
    size,
    ...extra
  }
}

async function readBytes (file, supplied) {
  if (supplied) return supplied instanceof Uint8Array ? supplied : new Uint8Array(supplied)
  if (typeof file?.arrayBuffer === 'function') return new Uint8Array(await file.arrayBuffer())
  return null
}

async function browserDecode (file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => { try { bitmap.close?.() } catch { /* already closed */ } }
      }
    } catch {
      try {
        const bitmap = await createImageBitmap(file)
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          close: () => { try { bitmap.close?.() } catch { /* already closed */ } }
        }
      } catch {
        // Fall through to the HTMLImageElement decoder.
      }
    }
  }
  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('This browser cannot decode images for optimization.')
  }
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.decoding = 'async'
    await new Promise((resolve, reject) => {
      image.onload = resolve
      image.onerror = () => reject(new Error('The image could not be decoded.'))
      image.src = url
    })
    return {
      source: image,
      width: image.naturalWidth || image.width,
      height: image.naturalHeight || image.height,
      close: () => { try { URL.revokeObjectURL(url) } catch { /* already revoked */ } }
    }
  } catch (error) {
    try { URL.revokeObjectURL(url) } catch { /* already revoked */ }
    throw error
  }
}

function browserRender (source, width, height, mime) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is unavailable in this browser.')
  context.imageSmoothingEnabled = true
  if ('imageSmoothingQuality' in context) context.imageSmoothingQuality = 'high'
  if (mime === 'image/jpeg') {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
  }
  context.drawImage(source, 0, 0, width, height)
  return canvas
}

function browserEncode (canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== 'function') {
      reject(new Error('Canvas encoding is unavailable in this browser.'))
      return
    }
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('The browser could not encode the image.'))
    }, mime, quality)
  })
}

/**
 * Optimize one image for web upload. Never throws: unsupported images,
 * animated images, or a larger re-encode keep the original file.
 *
 * `decode`, `render` and `encode` are injectable for deterministic tests.
 */
export async function optimizeImageFile (file, {
  maxDimension = OPTIMIZE_MAX_DIMENSION,
  quality = null,
  bytes = null,
  decode = browserDecode,
  render = browserRender,
  encode = browserEncode
} = {}) {
  if (!canOptimizeImage(file)) {
    return keptOriginal(file, file ? 'unsupported' : 'missing')
  }
  let decoded = null
  try {
    const raw = await readBytes(file, bytes)
    if (raw && isAnimatedImageBytes(raw)) {
      return keptOriginal(file, 'animated', { originalSize: Number(file.size) || raw.length })
    }
    const mime = outputMimeType(file)
    decoded = await decode(file)
    const source = decoded?.source
    const originalWidth = Math.max(1, Math.round(Number(decoded?.width) || 0))
    const originalHeight = Math.max(1, Math.round(Number(decoded?.height) || 0))
    if (!source || !originalWidth || !originalHeight) throw new Error('The image dimensions could not be read.')
    const dims = chooseTargetDimensions(originalWidth, originalHeight, { maxDimension })
    const canvas = await render(source, dims.width, dims.height, mime)
    if (!canvas) throw new Error('The browser could not prepare the image.')
    const encodeQuality = quality == null
      ? (mime === 'image/webp' ? OPTIMIZE_WEBP_QUALITY : OPTIMIZE_JPEG_QUALITY)
      : quality
    const blob = await encode(canvas, mime, encodeQuality)
    const blobSize = Number(blob?.size) || 0
    if (!blob || blobSize <= 0) {
      return keptOriginal(file, 'encode-failed', { originalWidth, originalHeight })
    }
    const outputMime = blob.type && String(blob.type).startsWith('image/') ? blob.type : mime
    const originalSize = Number(file.size) || blobSize
    if (blobSize >= originalSize) {
      return keptOriginal(file, 'original-smaller', {
        originalWidth,
        originalHeight,
        candidateSize: blobSize
      })
    }
    const outputFile = typeof File === 'function'
      ? new File([blob], preparedImageName(file.name, outputMime), {
          type: outputMime,
          lastModified: Date.now()
        })
      : blob
    return {
      file: outputFile,
      original: file,
      optimized: true,
      reason: 'optimized',
      mime: outputMime,
      originalSize,
      size: blobSize,
      originalWidth,
      originalHeight,
      width: dims.width,
      height: dims.height
    }
  } catch (error) {
    return keptOriginal(file, 'error', { error: String(error?.message || error) })
  } finally {
    try { decoded?.close?.() } catch { /* already closed */ }
  }
}

/** Apply the composer opt-in and keep the original when optimization does not apply. */
export async function prepareImageForUpload (file, { optimize = true, ...options } = {}) {
  if (!optimize) return keptOriginal(file, 'disabled')
  return optimizeImageFile(file, options)
}
