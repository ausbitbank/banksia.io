// Compact on-chain storage for custom blog CSS.
//
// Hive account metadata shares one 16 KB budget between the profile, the theme
// and the blog. Custom CSS is the largest part of a blog, so it is stored as
// gzip + base64 inside the existing `css` field with a small prefix. Readers
// decode it in the browser and sanitise it again before injecting it, which
// keeps the write-side sanitiser from being the only line of defence.
//
// The format is deliberately boring and self-describing:
//
//   gz:<base64(gzip(utf-8 css))>
//
// A plain CSS string without the prefix remains valid, so blogs written by an
// older client keep rendering.

import { BLOG_MAX_CSS, BLOG_MAX_CSS_DECODED } from '../config/blog'

export const BLOG_CSS_PREFIX = 'gz:'

const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/
const COMPRESSION = 'gzip'

function hasCompression () {
  return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function'
}

export function isEncodedBlogCss (value) {
  return typeof value === 'string' && value.startsWith(BLOG_CSS_PREFIX)
}

export function isValidEncodedBlogCss (value) {
  if (!isEncodedBlogCss(value)) return false
  if (value.length > BLOG_MAX_CSS) return false
  const payload = value.slice(BLOG_CSS_PREFIX.length)
  return payload.length > 0 && payload.length % 4 === 0 && BASE64_RE.test(payload)
}

function bytesToBase64 (bytes) {
  const chunk = 0x8000
  let binary = ''
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

function base64ToBytes (text) {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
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
        throw new Error('The compressed stylesheet expands beyond the allowed CSS size.')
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

/**
 * Encode CSS for `posting_json_metadata`.
 *
 * @throws when the browser does not expose CompressionStream. Callers can fall
 * back to the plain string when it fits the legacy 8 KB cap.
 */
export async function encodeBlogCss (value) {
  const text = typeof value === 'string' ? value : ''
  if (!text) return ''
  if (!hasCompression()) throw new Error('This browser cannot compress custom CSS.')
  const source = new TextEncoder().encode(text)
  const stream = new Blob([source]).stream().pipeThrough(new CompressionStream(COMPRESSION))
  const gzipped = await collect(stream, text.length + 1024)
  return BLOG_CSS_PREFIX + bytesToBase64(gzipped)
}

/**
 * Decode a stored CSS field. Plain CSS is returned unchanged so this helper is
 * safe to call for every blog. Encoded output is capped before it is decoded
 * into a string, which bounds a compressed payload from a hostile writer.
 */
export async function decodeBlogCss (value) {
  const text = typeof value === 'string' ? value : ''
  if (!isEncodedBlogCss(text)) return text
  if (!isValidEncodedBlogCss(text)) throw new Error('The compressed stylesheet is not valid.')
  if (!hasCompression()) throw new Error('This browser cannot read compressed custom CSS.')
  const payload = text.slice(BLOG_CSS_PREFIX.length)
  const stream = new Blob([base64ToBytes(payload)]).stream()
    .pipeThrough(new DecompressionStream(COMPRESSION))
  const decoded = await collect(stream, BLOG_MAX_CSS_DECODED)
  return new TextDecoder().decode(decoded)
}
