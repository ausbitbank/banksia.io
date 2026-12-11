// Local text highlights for a single post.
//
// Highlights are device-local annotations keyed by `author/permlink`. They are
// stored as character offsets into the rendered post body's text content, with
// the selected text kept as a verification/fallback anchor.

import { reactive } from 'vue'
import { ignoreError } from 'src/utils/bestEffort'

const STORAGE_PREFIX = 'banksia.highlights.v1:'
const MAX_HIGHLIGHTS = 200
const MAX_TEXT = 2000
const SHOW_TEXT = 4

export const highlightState = reactive({
  scope: '',
  items: []
})

export function highlightScope (postKey) {
  return String(postKey || '').trim().replace(/^@/, '').toLowerCase()
}

function storageKey (scope) {
  return STORAGE_PREFIX + scope
}

function cleanItems (value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const id = String(entry.id || '').trim()
    const text = String(entry.text || '')
    const start = Number(entry.start)
    const end = Number(entry.end)
    if (!id || seen.has(id) || !text.trim()) continue
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) continue
    seen.add(id)
    out.push({
      id,
      text,
      start,
      end,
      createdAt: Number(entry.createdAt) || 0
    })
  }
  return out.sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_HIGHLIGHTS)
}

function readScope (scope) {
  if (typeof localStorage === 'undefined') return []
  try {
    return cleanItems(JSON.parse(localStorage.getItem(storageKey(scope)) || '[]'))
  } catch {
    return []
  }
}

function writeScope (scope, items) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(storageKey(scope), JSON.stringify(items.slice(0, MAX_HIGHLIGHTS)))
  } catch {
    // Keep the in-memory highlights usable when storage is full or blocked.
    ignoreError()
  }
}

export function setHighlightScope (postKey) {
  const scope = highlightScope(postKey)
  if (highlightState.scope === scope) return highlightState.items
  const items = readScope(scope)
  highlightState.scope = scope
  highlightState.items = items
  return items
}

export function highlightsFor (postKey) {
  setHighlightScope(postKey)
  return highlightState.items
}

function newId () {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

export function addHighlight (postKey, { text, start, end } = {}) {
  const scope = highlightScope(postKey)
  if (!scope) return null
  const clean = String(text || '')
  const from = Number(start)
  const to = Number(end)
  if (!clean.trim() || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from) return null
  const clipped = clean.length > MAX_TEXT ? clean.slice(0, MAX_TEXT) : clean
  const record = {
    id: newId(),
    text: clipped,
    start: from,
    end: from + clipped.length,
    createdAt: Date.now()
  }
  const items = setHighlightScope(postKey)
  const next = [record, ...items].slice(0, MAX_HIGHLIGHTS)
  highlightState.items = next
  writeScope(scope, next)
  return record
}

export function removeHighlight (postKey, id) {
  const scope = highlightScope(postKey)
  if (!scope || !id) return false
  const items = setHighlightScope(postKey)
  const next = items.filter(item => item.id !== id)
  if (next.length === items.length) return false
  highlightState.items = next
  writeScope(scope, next)
  return true
}

export function clearHighlights (postKey) {
  const scope = highlightScope(postKey)
  if (!scope) return
  setHighlightScope(postKey)
  highlightState.items = []
  writeScope(scope, [])
}

/* --- DOM anchoring -------------------------------------------------------- */

function textWalker (root) {
  if (typeof document === 'undefined' || !root) return null
  return document.createTreeWalker(root, SHOW_TEXT)
}

/** Character offset of a text-node boundary within `root.textContent`. */
export function textOffset (root, node, offset) {
  if (!root || !node || node.nodeType !== 3) return 0
  const walker = textWalker(root)
  if (!walker) return 0
  let total = 0
  let current
  while ((current = walker.nextNode())) {
    if (current === node) return total + Math.min(Math.max(0, Number(offset) || 0), current.data.length)
    total += current.data.length
  }
  return total
}

/** Resolve a selection to character offsets inside `root`, or null. */
export function selectionOffsets (root, selection) {
  if (!root || !selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) return null
  if (range.startContainer.nodeType !== 3 || range.endContainer.nodeType !== 3) return null
  const start = textOffset(root, range.startContainer, range.startOffset)
  const end = textOffset(root, range.endContainer, range.endOffset)
  const text = selection.toString()
  if (!text.trim() || end <= start) return null
  return { start, end, text }
}

/** Wrap the selected character range in one or more `<mark>` elements. */
export function wrapRange (root, start, end, id) {
  if (!root || !id) return 0
  const from = Number(start)
  const to = Number(end)
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from) return 0
  const walker = textWalker(root)
  if (!walker) return 0
  const nodes = []
  let cursor = 0
  let node
  while ((node = walker.nextNode())) {
    const nodeStart = cursor
    const nodeEnd = cursor + node.data.length
    cursor = nodeEnd
    if (nodeEnd <= from || nodeStart >= to) continue
    nodes.push({
      node,
      nodeStart,
      from: Math.max(0, from - nodeStart),
      to: Math.min(node.data.length, to - nodeStart)
    })
  }
  let wrapped = 0
  for (const entry of nodes) {
    if (entry.to <= entry.from) continue
    const range = document.createRange()
    try {
      range.setStart(entry.node, entry.from)
      range.setEnd(entry.node, entry.to)
      const mark = document.createElement('mark')
      mark.className = 'reader-highlight'
      mark.dataset.highlightId = id
      range.surroundContents(mark)
      wrapped += 1
    } catch {
      // A browser may refuse a boundary inside an unusual inline element.
      ignoreError()
    }
  }
  return wrapped
}

export function clearRenderedHighlights (root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0
  const marks = [...root.querySelectorAll('mark.reader-highlight[data-highlight-id]')]
  for (const mark of marks) {
    const parent = mark.parentNode
    if (!parent) continue
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark)
    parent.removeChild(mark)
    parent.normalize()
  }
  return marks.length
}

export function findRenderedHighlight (root, id) {
  if (!root || !id || typeof root.querySelectorAll !== 'function') return null
  const target = String(id)
  for (const mark of root.querySelectorAll('mark.reader-highlight')) {
    if (mark.getAttribute('data-highlight-id') === target) return mark
  }
  return null
}

/**
 * Re-apply stored highlights to a freshly rendered body. Offsets are verified
 * against the current text; if the post was edited the selected text is looked
 * up once, and skipped when it no longer exists.
 */
export function applyHighlights (root, items = []) {
  if (!root) return 0
  clearRenderedHighlights(root)
  const text = root.textContent || ''
  let applied = 0
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || !item.id || !item.text) continue
    let start = Number(item.start)
    let end = Number(item.end)
    if (text.slice(start, end) !== item.text) {
      start = text.indexOf(item.text)
      if (start === -1) continue
      end = start + item.text.length
    }
    applied += wrapRange(root, start, end, item.id) > 0 ? 1 : 0
  }
  return applied
}
