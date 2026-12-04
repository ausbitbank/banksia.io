// Dictation insertion helpers.
//
// A textarea reports selectionStart 0 before it has ever been focused, which
// used to make a first dictation segment land at the top of the post. Callers
// pass whether the writer has touched the editor so an untouched composer
// appends instead.

export function resolveDictationAnchor (body, caret, editorTouched) {
  const text = String(body || '')
  if (!editorTouched) return text.length
  const value = Number(caret)
  if (!Number.isFinite(value)) return text.length
  return Math.max(0, Math.min(Math.floor(value), text.length))
}

export function insertDictationSegment (body, anchor, segment) {
  const source = String(body || '')
  const clean = String(segment || '').trim()
  const start = Math.max(0, Math.min(Number(anchor) || 0, source.length))
  if (!clean) return { text: source, start, end: start, inserted: '' }
  const before = source.slice(0, start)
  const after = source.slice(start)
  const lead = before && !/\s$/.test(before) ? ' ' : ''
  const trail = !after || !/^\s/.test(after) ? ' ' : ''
  const inserted = lead + clean + trail
  const next = start + inserted.length
  return {
    text: before + inserted + after,
    start: next,
    end: next,
    inserted
  }
}
