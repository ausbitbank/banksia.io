// Split composer text into plain and highlighted spans for the inline grammar
// overlay. Harper ranges are already UTF-16 offsets, so they can slice the
// textarea value directly.

function clampRange (lint, length) {
  const start = Math.max(0, Math.min(Number(lint?.start) || 0, length))
  const end = Math.max(start, Math.min(Number(lint?.end) || start, length))
  return { lint, start, end }
}

/**
 * @param {string} text The exact textarea value that was linted.
 * @param {Array<{start:number,end:number}>} lints Harper lints in render order.
 * @returns {Array<{text:string,lint:object|null}>} Contiguous spans covering
 *   the whole string. Overlapping lints keep the first range and drop the rest.
 */
export function buildHighlightSegments (text, lints) {
  const source = String(text || '')
  if (!source) return []
  const ranges = (Array.isArray(lints) ? lints : [])
    .map(lint => clampRange(lint, source.length))
    .filter(range => range.end > range.start)
    .sort((left, right) => left.start - right.start || right.end - left.end)

  const segments = []
  let cursor = 0
  for (const range of ranges) {
    if (range.start < cursor) continue
    if (range.start > cursor) segments.push({ text: source.slice(cursor, range.start), lint: null })
    segments.push({ text: source.slice(range.start, range.end), lint: range.lint })
    cursor = range.end
  }
  if (cursor < source.length) segments.push({ text: source.slice(cursor), lint: null })
  return segments
}

/** Spelling problems read as errors; everything else as advisory. */
export function highlightKind (lint) {
  return /spell/i.test(String(lint?.kind || '')) ? 'spelling' : 'grammar'
}
