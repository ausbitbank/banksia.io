// Image alt-text helpers shared by the composer and publish checklist.
//
// Alt text lives inside the Markdown/HTML image syntax in the post body, so
// edits here update the body directly and flow through autosave, drafts and
// preview like any other body change.

import { extractBodyImages, normalizeImageUrl } from '../utils/media'

const HTML_SRC = /\bsrc\s*=\s*["']([^"']+)["']/i
const HTML_ALT = /\balt\s*=\s*(?:"[^"]*"|'[^']*')/i

/** True when an image has no useful description. */
export function isMissingAlt (value) {
  const text = String(value || '').trim()
  return !text || /^image$/i.test(text)
}

/** Body images that would open the publish checklist warning. */
export function missingAltImages (body) {
  return extractBodyImages(body).filter(image => isMissingAlt(image.alt))
}

export function sanitizeAltText (value, max = 200) {
  return String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function escapeHtmlAttr (value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function replaceInSegment (segment, url, alt) {
  const token = /```[\s\S]*?```|`[^`]*`|!\[([^\]]*)\]\(\s*(<[^>\n]+>|(?:[^()\s\\]|\\.|\([^()\s]*\))+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)|<img\b[^>]*>/gi
  let match
  while ((match = token.exec(segment))) {
    const raw = match[0]
    if (raw.startsWith('`')) continue
    if (raw.startsWith('![')) {
      if (normalizeImageUrl(match[2]) !== url) continue
      const start = match.index + 2
      return segment.slice(0, start) + alt + segment.slice(start + String(match[1] || '').length)
    }
    const src = raw.match(HTML_SRC)
    if (!src || normalizeImageUrl(src[1]) !== url) continue
    const nextTag = HTML_ALT.test(raw)
      ? raw.replace(HTML_ALT, 'alt="' + escapeHtmlAttr(alt) + '"')
      : raw.replace(/\s*\/?>$/, matchEnd => ' alt="' + escapeHtmlAttr(alt) + '"' + matchEnd)
    return segment.slice(0, match.index) + nextTag + segment.slice(match.index + raw.length)
  }
  return segment
}

/**
 * Replace the alt text for the first Markdown or HTML image matching `url`.
 * When the image cannot be found the body is returned unchanged.
 */
export function updateImageAlt (body, url, alt) {
  const text = String(body || '')
  const target = normalizeImageUrl(url)
  if (!target) return text
  const safeAlt = sanitizeAltText(alt)
  // Split around fenced code so an example image in a code block is not edited.
  const fence = /```[\s\S]*?```/g
  let last = 0
  let match
  while ((match = fence.exec(text))) {
    const replaced = replaceInSegment(text.slice(last, match.index), target, safeAlt)
    if (replaced !== text.slice(last, match.index)) {
      return text.slice(0, last) + replaced + text.slice(match.index)
    }
    last = match.index + match[0].length
  }
  const tail = replaceInSegment(text.slice(last), target, safeAlt)
  return text.slice(0, last) + tail
}

/** Update all images sharing a URL in one pass. */
export function updateImageAltEverywhere (body, url, alt) {
  let text = String(body || '')
  const target = normalizeImageUrl(url)
  if (!target) return text
  // Repeat until no occurrence remains; each rewrite replaces the alt text so
  // the following comparison detects an unchanged body.
  for (let guard = 0; guard < 20; guard += 1) {
    const next = replaceAllInBody(text, target, sanitizeAltText(alt))
    if (next === text) break
    text = next
  }
  return text
}

function replaceAllInBody (text, target, safeAlt) {
  // Extend updateImageAlt-style replacement to all matching images by walking
  // segments and collecting every replacement rather than returning early.
  const token = /```[\s\S]*?```|`[^`]*`|!\[([^\]]*)\]\(\s*(<[^>\n]+>|(?:[^()\s\\]|\\.|\([^()\s]*\))+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)|<img\b[^>]*>/gi
  let out = ''
  let last = 0
  let match
  while ((match = token.exec(text))) {
    const raw = match[0]
    if (raw.startsWith('`')) continue
    let replacement = raw
    if (raw.startsWith('![')) {
      if (normalizeImageUrl(match[2]) === target) {
        replacement = '![' + safeAlt + raw.slice(2 + String(match[1] || '').length)
      }
    } else {
      const src = raw.match(HTML_SRC)
      if (src && normalizeImageUrl(src[1]) === target) {
        replacement = HTML_ALT.test(raw)
          ? raw.replace(HTML_ALT, 'alt="' + escapeHtmlAttr(safeAlt) + '"')
          : raw.replace(/\s*\/?>$/, matchEnd => ' alt="' + escapeHtmlAttr(safeAlt) + '"' + matchEnd)
      }
    }
    if (replacement !== raw) {
      out += text.slice(last, match.index) + replacement
      last = match.index + raw.length
    }
  }
  return out + text.slice(last)
}
