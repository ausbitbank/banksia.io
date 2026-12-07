// Portable image galleries.
//
// A gallery is ordinary Markdown image syntax preceded by an HTML comment.
// Other Hive frontends ignore the comment and show the images sequentially;
// Banksia upgrades the comment plus the following images into a responsive
// grid. Keeping the body as Markdown means galleries survive edits in clients
// that know nothing about this app.

import { markdownImage, normalizeImageUrl } from './media'

export const GALLERY_MARKER = '<!--banksia:gallery-->'

// Matches one Markdown image at the very start of a string. URL handling is
// deliberately the same shape as the body-image parser so balanced parentheses
// in Hive image names keep working.
const IMAGE_AT_START = /^!\[([^\]]*)\]\(\s*(<[^>\n]+>|(?:[^()\s\\]|\\.|\([^()\s]*\))+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/

/** A unique plain-text token used while the renderer parses a gallery block. */
export function galleryToken (index = 0) {
  return 'BANKSIA-GALLERY-TOKEN-' + Number(index) + '-END'
}

/**
 * Build a portable gallery block. Two or more unique images are required;
 * a single image is just an image and should use the normal image action.
 */
export function galleryMarkdown (images = []) {
  const seen = new Set()
  const list = []
  for (const image of Array.isArray(images) ? images : []) {
    if (!image || !image.url) continue
    const url = normalizeImageUrl(image.url)
    if (!url || seen.has(url)) continue
    seen.add(url)
    list.push({ url, alt: image.alt || '' })
  }
  if (list.length < 2) return ''
  return GALLERY_MARKER + '\n\n' + list.map(image => markdownImage(image)).join('\n\n')
}

/**
 * Find gallery blocks in a Markdown body.
 *
 * Each block starts at the marker and ends at the last image that immediately
 * follows it. Whitespace between images is allowed; the first non-image
 * content ends the block. Offsets point at the original source so the renderer
 * can replace only the display copy and leave the published body untouched.
 */
export function extractGalleryBlocks (source) {
  const text = String(source || '')
  const blocks = []
  let cursor = 0

  while (cursor < text.length) {
    const marker = text.indexOf(GALLERY_MARKER, cursor)
    if (marker === -1) break
    let position = marker + GALLERY_MARKER.length
    let lastImageEnd = -1
    const images = []

    while (position < text.length) {
      const rest = text.slice(position)
      const whitespace = rest.match(/^\s+/)
      const skip = whitespace ? whitespace[0].length : 0
      position += skip
      const match = IMAGE_AT_START.exec(text.slice(position))
      if (!match) break
      const url = normalizeImageUrl(match[2])
      if (url) images.push({ url, alt: String(match[1] || '').trim() })
      position += match[0].length
      lastImageEnd = position
    }

    if (images.length) {
      blocks.push({ start: marker, end: lastImageEnd, images })
      cursor = lastImageEnd
    } else {
      cursor = marker + GALLERY_MARKER.length
    }
  }

  return blocks
}

/**
 * Replace only the marker with a unique text token for the renderer. The
 * images stay in place so the renderer can reuse its normal image proxy, alt
 * text and responsive sources before grouping them into a grid.
 */
export function replaceGalleriesWithTokens (source, { startIndex = 0 } = {}) {
  const text = String(source || '')
  const blocks = extractGalleryBlocks(text)
  if (!blocks.length) return { source: text, galleries: [] }
  let next = text
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index]
    const token = galleryToken(startIndex + index)
    next = next.slice(0, block.start) + token +
      next.slice(block.start + GALLERY_MARKER.length)
  }
  return { source: next, galleries: blocks.map(block => ({ images: block.images })) }
}
