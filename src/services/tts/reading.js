// Follow-along tracking for the post reader.
//
// The spoken text is built from the rendered article instead of the raw markdown
// so a word boundary reported by the speech engine maps directly back to the DOM.
// `mark` elements are used for the highlight because the CSS Custom Highlight API
// is not available in every supported browser. The DOM is re-indexed on every
// update because wrapping a range splits text nodes.

import { ignoreError } from 'src/utils/bestEffort'

const MAX_SPEECH_LENGTH = 300_000
const WHITESPACE = /\s/

// Elements whose text must never be read aloud. Code is skipped for the same
// reason `postSummary` drops it: punctuation and identifiers make poor speech.
const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'SVG', 'CANVAS',
  'VIDEO', 'AUDIO', 'OBJECT', 'EMBED', 'TEXTAREA', 'SELECT', 'OPTION',
  'BUTTON', 'PRE', 'CODE', 'KBD', 'SAMP'
])

// Block boundaries need a space between them; inline boundaries do not.
const BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIV', 'DL',
  'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3',
  'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'SECTION',
  'SUMMARY', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL'
])

function isReadable (element) {
  if (!element || element.nodeType !== 1) return true
  if (SKIP_TAGS.has(element.tagName)) return false
  if (element.hidden) return false
  if (element.getAttribute?.('aria-hidden') === 'true') return false
  if (element.classList?.contains('postbody-loading')) return false
  return true
}

/**
 * Build the normalized reading text for a rendered article and the runs that
 * map character offsets back to text nodes. Runs cover non-whitespace text only;
 * one normalized space is inserted where the source had whitespace or a block
 * boundary.
 */
export function buildSpeechDocument (root, { maxLength = MAX_SPEECH_LENGTH } = {}) {
  const runs = []
  let text = ''
  let pendingSpace = false
  const limit = Math.max(0, Number(maxLength) || 0)

  const appendSpace = () => {
    if (!text || text.endsWith(' ') || text.length >= limit) return
    text += ' '
  }

  const addText = node => {
    if (pendingSpace) appendSpace()
    pendingSpace = false
    const data = node.data
    let index = 0
    while (index < data.length && text.length < limit) {
      if (WHITESPACE.test(data[index])) {
        appendSpace()
        index += 1
        continue
      }
      let end = index
      while (end < data.length && !WHITESPACE.test(data[end])) end += 1
      let take = end
      if (text.length + (take - index) > limit) take = index + (limit - text.length)
      if (take <= index) break
      runs.push({ node, start: index, end: take, offset: text.length })
      text += data.slice(index, take)
      index = take
      if (index < end) break
    }
  }

  const visit = element => {
    for (const child of element.childNodes) {
      if (text.length >= limit) return
      if (child.nodeType === 3) {
        addText(child)
        continue
      }
      if (child.nodeType !== 1 || !isReadable(child)) continue
      if (child.tagName === 'BR') {
        pendingSpace = true
        continue
      }
      const block = BLOCK_TAGS.has(child.tagName)
      if (block) pendingSpace = true
      visit(child)
      if (block) pendingSpace = true
    }
  }

  if (root && root.nodeType === 1) visit(root)
  text = text.trimEnd()

  return { root: root || null, text, runs }
}

function findRun (runs, offset) {
  let low = 0
  let high = runs.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const run = runs[middle]
    if (offset < run.offset) {
      high = middle - 1
    } else if (offset >= run.offset + (run.end - run.start)) {
      low = middle + 1
    } else {
      return run
    }
  }
  return null
}

function pointAt (doc, offset) {
  const run = findRun(doc.runs, offset)
  if (!run) return null
  return { node: run.node, offset: run.start + (offset - run.offset) }
}

function pointsForRange (doc, start, end) {
  if (!doc || !doc.runs.length) return null
  if (start < 0 || end > doc.text.length || end <= start) return null

  // Speech engines normally report a word start, but a sentence boundary can
  // point at whitespace. Snap forward to the next readable character.
  let fromOffset = start
  let from = pointAt(doc, fromOffset)
  while (!from && fromOffset < end) {
    fromOffset += 1
    from = pointAt(doc, fromOffset)
  }
  if (!from) return null

  let toOffset = end
  if (toOffset <= fromOffset) {
    // A boundary that starts on whitespace carries no usable word length; use
    // the rest of the word at the snapped position.
    toOffset = fromOffset
    while (toOffset < doc.text.length && findRun(doc.runs, toOffset)) toOffset += 1
  }

  let to = pointAt(doc, toOffset)
  if (!to) {
    for (let offset = toOffset - 1; offset >= fromOffset; offset -= 1) {
      const last = pointAt(doc, offset)
      if (!last) continue
      to = { node: last.node, offset: last.offset + 1 }
      break
    }
  }
  if (!to) return null
  return { from, to }
}

function unwrapMarks (marks) {
  for (const mark of marks) {
    const parent = mark.parentNode
    if (!parent) continue
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark)
    parent.removeChild(mark)
    // Deliberately no normalize(): merging adjacent nodes would invalidate the
    // offsets cached for the rest of the article. The reader re-indexes anyway.
  }
}

function wrapPoints (root, points, className) {
  const doc = root.ownerDocument
  const range = doc.createRange()
  try {
    range.setStart(points.from.node, points.from.offset)
    range.setEnd(points.to.node, points.to.offset)
  } catch {
    return []
  }

  const walker = doc.createTreeWalker(root, 4) // NodeFilter.SHOW_TEXT
  const pieces = []
  let node
  while ((node = walker.nextNode())) {
    if (!range.intersectsNode(node)) continue
    const from = node === points.from.node ? points.from.offset : 0
    const to = node === points.to.node ? points.to.offset : node.data.length
    if (to <= from) continue
    pieces.push({ node, from, to })
  }

  const marks = []
  for (const piece of pieces) {
    try {
      const pieceRange = doc.createRange()
      pieceRange.setStart(piece.node, piece.from)
      pieceRange.setEnd(piece.node, piece.to)
      const mark = doc.createElement('mark')
      mark.className = className
      pieceRange.surroundContents(mark)
      marks.push(mark)
    } catch {
      // A browser can refuse a boundary inside an unusual inline element.
      ignoreError()
    }
  }
  return marks
}

export class SpeechReader {
  constructor ({ window: win = typeof window !== 'undefined' ? window : null } = {}) {
    this.window = win
    this.root = null
    this.doc = null
    this.text = ''
    this.marks = []
    this._lastScrollAt = 0
    this._autoScrollUntil = 0
  }

  setRoot (root) {
    this.clear()
    this.root = root && root.nodeType === 1 ? root : null
    this.doc = this.root ? buildSpeechDocument(this.root) : null
    this.text = this.doc?.text || ''
    return this.text
  }

  clear () {
    unwrapMarks(this.marks)
    this.marks = []
  }

  reset () {
    this.clear()
    this.root = null
    this.doc = null
    this.text = ''
    this._lastScrollAt = 0
    this._autoScrollUntil = 0
  }

  /**
   * Highlight the global `[start, end)` range and, when `follow` is true, move
   * the viewport only when the word has left the comfortable reading band.
   */
  show (start, end, { follow = true } = {}) {
    if (!this.root || !this.doc) return 0
    this.clear()
    // Highlights or a re-render can replace text nodes; rebuild before mapping.
    this.doc = buildSpeechDocument(this.root)
    this.text = this.doc.text
    const points = pointsForRange(this.doc, Number(start), Number(end))
    if (!points) return 0
    this.marks = wrapPoints(this.root, points, 'reader-speech-word')
    if (follow && this.marks.length) this.reveal(this.marks[0])
    return this.marks.length
  }

  reveal (mark) {
    const win = this.window
    if (!win || typeof mark?.getBoundingClientRect !== 'function') return
    const rect = mark.getBoundingClientRect()
    const viewport = win.innerHeight || 0
    if (!viewport || !rect?.height) return
    const topLimit = Math.min(120, viewport * 0.18)
    const bottomLimit = viewport * 0.72
    if (rect.top >= topLimit && rect.bottom <= bottomLimit) return
    const now = Date.now()
    if (now - this._lastScrollAt < 450) return
    this._lastScrollAt = now
    const reduced = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
    const top = Math.max(0, (win.scrollY || 0) + rect.top - viewport * 0.38)
    this._autoScrollUntil = now + 1100
    win.scrollTo?.({ top, behavior: reduced ? 'auto' : 'smooth' })
  }

  isAutoScrolling () {
    return Date.now() < this._autoScrollUntil
  }
}

export const speechReader = new SpeechReader()
