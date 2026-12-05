// Markdown/HTML bridge for the visual composer.
//
// Tiptap 3 ships a Markdown parser/serializer, but raw HTML inside Markdown is
// only preserved as escaped literal text. Banksia posts often contain raw HTML
// (`<center>`, iframes, 3Speak embeds, inline spans). This module keeps that
// HTML byte-for-byte by turning it into atomic editor nodes:
//
// - block HTML becomes `rawHtml`
// - inline HTML becomes `rawHtmlInline`
//
// The nodes are not executed inside the editor. They render as a small,
// non-editable card and serialize back to the original markup. The preview and
// the published post still go through the normal sanitisation path.

import { Node } from '@tiptap/core'

export const RAW_BLOCK_ATTR = 'data-banksia-raw-html'
export const RAW_INLINE_ATTR = 'data-banksia-raw-inline'
const SPACER_MARKER = '<!--banksia:nbsp-->'

const SENTINEL_PREFIX = '\uE000'
const SENTINEL_SUFFIX = '\uE001'
const SENTINEL_SPLIT_RE = /(\uE000RAW[IB]\d+\uE001)/
const SINGLE_BLOCK_RE = /^\uE000RAWB(\d+)\uE001$/

// Tags Tiptap/Markdown understands as real formatting. Inline HTML using these
// tags is left for the Markdown manager so the result stays editable.
const PASSTHROUGH_INLINE_TAGS = new Set([
  'a', 'b', 'br', 'code', 'del', 'em', 'i', 'img', 's', 'strong', 'u'
])

// Standard Markdown/HTML block and inline tags that Tiptap can parse.
const KNOWN_TAGS = new Set([
  'a', 'b', 'blockquote', 'br', 'code', 'del', 'em', 'h1', 'h2', 'h3', 'h4',
  'h5', 'h6', 'hr', 'i', 'img', 'li', 'ol', 'p', 'pre', 's', 'strong',
  'table', 'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul'
])

const INLINE_TAGS = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'del', 'dfn',
  'em', 'i', 'img', 'ins', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span',
  'strong', 'sub', 'sup', 'time', 'u', 'var'
])

const BLOCK_PARENTS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'td', 'th', 'blockquote'])

function encodeHtml (value) {
  const text = String(value || '')
  if (typeof TextEncoder === 'undefined' || typeof btoa === 'undefined') return text
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function decodeHtml (value) {
  const text = String(value || '')
  if (!text || typeof atob === 'undefined') return text
  try {
    const binary = atob(text)
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0))
    return new TextDecoder().decode(bytes)
  } catch {
    return text
  }
}

function tagName (html) {
  const match = String(html || '').match(/^<\s*\/?\s*([a-z][\w-]*)/i)
  return match ? match[1].toLowerCase() : ''
}

function isPassthroughInline (html) {
  const tag = tagName(html)
  return Boolean(tag) && PASSTHROUGH_INLINE_TAGS.has(tag)
}

function sentinel (kind, index) {
  return SENTINEL_PREFIX + 'RAW' + kind + index + SENTINEL_SUFFIX
}

function rawLabel (html) {
  const tag = tagName(html)
  return tag ? 'HTML · ' + tag : 'HTML'
}

function truncate (value, max = 180) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > max ? text.slice(0, max - 1) + '…' : text
}

function createRawNodeView (inline) {
  return ({ node }) => {
    const html = String((node && node.attrs && node.attrs.html) || '')
    const host = document.createElement(inline ? 'span' : 'div')
    host.className = inline ? 'banksia-visual-raw-inline' : 'banksia-visual-raw'
    host.contentEditable = 'false'
    host.setAttribute('data-banksia-raw-node', inline ? 'inline' : 'block')
    host.setAttribute('title', truncate(html, 400))
    const label = document.createElement('span')
    label.className = 'banksia-visual-raw__label'
    label.textContent = inline ? rawLabel(html) : rawLabel(html)
    const code = document.createElement('code')
    code.className = 'banksia-visual-raw__code'
    code.textContent = truncate(html)
    if (inline) {
      host.append(label)
    } else {
      host.append(label, code)
    }
    return { dom: host }
  }
}

/** Atomic block node for raw HTML that occupies its own block. */
export const RawHtml = Node.create({
  name: 'rawHtml',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes () {
    return {
      html: {
        default: '',
        parseHTML: element => decodeHtml(element.getAttribute(RAW_BLOCK_ATTR) || ''),
        renderHTML: attributes => ({ [RAW_BLOCK_ATTR]: encodeHtml(attributes.html || '') })
      }
    }
  },

  parseHTML () {
    return [{ tag: `div[${RAW_BLOCK_ATTR}]` }]
  },

  renderHTML ({ HTMLAttributes }) {
    return ['div', HTMLAttributes]
  },

  addNodeView () {
    return createRawNodeView(false)
  },

  markdownTokenName: 'html',

  parseMarkdown (token) {
    if (!token || !token.block) return null
    // Marked appends the blank lines that follow a block HTML token to its
    // `text`/`raw`. Storing those newlines makes every serialize/parse cycle
    // grow the document, so keep only the markup itself.
    const html = String(token.text || token.raw || '').replace(/\s+$/, '')
    if (html === SPACER_MARKER) return { type: 'spacer' }
    return html ? { type: 'rawHtml', attrs: { html } } : null
  },

  renderMarkdown (node) {
    return String((node && node.attrs && node.attrs.html) || '')
  }
})

/** Atomic inline node for raw HTML inside a paragraph. */
export const RawHtmlInline = Node.create({
  name: 'rawHtmlInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes () {
    return {
      html: {
        default: '',
        parseHTML: element => decodeHtml(element.getAttribute(RAW_INLINE_ATTR) || ''),
        renderHTML: attributes => ({ [RAW_INLINE_ATTR]: encodeHtml(attributes.html || '') })
      }
    }
  },

  parseHTML () {
    return [{ tag: `span[${RAW_INLINE_ATTR}]` }]
  },

  renderHTML ({ HTMLAttributes }) {
    return ['span', HTMLAttributes]
  },

  addNodeView () {
    return createRawNodeView(true)
  },

  renderMarkdown (node) {
    return String((node && node.attrs && node.attrs.html) || '')
  }
})

/**
 * A deliberate `&nbsp;` spacer line. Tiptap otherwise parses it as an empty
 * paragraph and either drops it or rewrites it as extra blank lines. Keeping it
 * as an atomic node preserves the author's Hive Markdown spacing exactly.
 */
export const Spacer = Node.create({
  name: 'spacer',
  group: 'block',
  atom: true,
  selectable: true,

  parseHTML () {
    return [{ tag: 'p[data-banksia-spacer]' }]
  },

  renderHTML () {
    return ['p', { 'data-banksia-spacer': 'true' }, '\u00A0']
  },

  addNodeView () {
    return () => {
      const dom = document.createElement('div')
      dom.className = 'banksia-visual-spacer'
      dom.contentEditable = 'false'
      dom.setAttribute('data-banksia-spacer', 'true')
      dom.setAttribute('aria-hidden', 'true')
      return { dom }
    }
  },

  renderMarkdown () {
    return '&nbsp;'
  }
})

/** Collect inline HTML token raws in document order. */
function collectInlineHtml (tokens, out = []) {
  for (const token of Array.isArray(tokens) ? tokens : []) {
    if (!token) continue
    if (token.type === 'html') {
      if (token.block) continue
      const raw = String(token.raw || token.text || '')
      if (raw && !isPassthroughInline(raw)) out.push(raw)
      continue
    }
    if (Array.isArray(token.tokens)) collectInlineHtml(token.tokens, out)
    if (Array.isArray(token.items)) {
      for (const item of token.items) collectInlineHtml(item.tokens || [], out)
    }
  }
  return out
}

/**
 * Replace inline raw HTML with private-use sentinels before Tiptap parses the
 * Markdown. The caller restores the sentinels into `rawHtmlInline` nodes.
 */
function protectNbspLines (markdown) {
  let fence = ''
  return String(markdown || '').split('\n').map(line => {
    const trimmed = line.trim()
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/)
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1][0]
      else if (fence === fenceMatch[1][0]) fence = ''
      return line
    }
    if (!fence && /^&nbsp;\s*$/.test(line)) return SPACER_MARKER
    return line
  }).join('\n')
}

export function prepareMarkdownForVisual (markdown, lexer) {
  const source = protectNbspLines(markdown)
  if (!source) return { markdown: '', raws: [] }
  if (typeof lexer !== 'function') return { markdown: source, raws: [] }

  let tokens
  try {
    tokens = lexer(source)
  } catch {
    return { markdown: source, raws: [] }
  }

  const inline = collectInlineHtml(tokens)
  if (!inline.length) return { markdown: source, raws: [] }

  const raws = []
  let next = source
  let cursor = 0
  for (const html of inline) {
    const at = next.indexOf(html, cursor)
    if (at === -1) continue
    const index = raws.length
    const token = sentinel('I', index)
    raws.push({ kind: 'inline', html })
    next = next.slice(0, at) + token + next.slice(at + html.length)
    cursor = at + token.length
  }
  return { markdown: next, raws }
}

function splitText (node, raws, parentType) {
  const text = String(node.text || '')
  if (!text.includes(SENTINEL_PREFIX)) return [node]
  const parts = text.split(SENTINEL_SPLIT_RE)
  const out = []
  for (const part of parts) {
    if (!part) continue
    const match = part.match(/^\uE000RAW([IB])(\d+)\uE001$/)
    if (!match) {
      out.push({ ...node, text: part })
      continue
    }
    const raw = raws[Number(match[2])]
    if (!raw || !raw.html) continue
    if (match[1] === 'B' && parentType === 'doc') {
      out.push({ type: 'rawHtml', attrs: { html: raw.html } })
    } else {
      out.push({ type: 'rawHtmlInline', attrs: { html: raw.html } })
    }
  }
  return out.length ? out : [{ ...node, text: '' }]
}

/**
 * Replace sentinels in a Tiptap JSON document with raw HTML nodes.
 * A paragraph that contains only a block sentinel becomes a block raw node.
 */
export function restoreVisualRawsInJson (doc, raws) {
  if (!doc || typeof doc !== 'object') return doc
  const list = Array.isArray(raws) ? raws : []
  if (!list.length) return doc

  function visit (node, parentType) {
    if (!node || typeof node !== 'object') return node
    if (node.type === 'text' && String(node.text || '').includes(SENTINEL_PREFIX)) {
      return splitText(node, list, parentType)
    }
    if (!Array.isArray(node.content)) return node
    const content = []
    for (const child of node.content) {
      if (node.type === 'paragraph' && child && child.type === 'text') {
        const only = String(child.text || '').match(SINGLE_BLOCK_RE)
        if (only) {
          const raw = list[Number(only[1])]
          if (raw && raw.html) {
            content.push({ type: 'rawHtml', attrs: { html: raw.html } })
            continue
          }
        }
      }
      const next = visit(child, node.type)
      if (Array.isArray(next)) content.push(...next)
      else content.push(next)
    }
    if (node.type === 'paragraph' && content.length === 1 && content[0] && content[0].type === 'rawHtml') {
      return content[0]
    }
    node.content = content
    return node
  }

  return visit(doc, 'doc')
}

function isTaskList (element) {
  if (!element || element.tagName !== 'UL') return false
  return Array.from(element.children).some(child =>
    child.tagName === 'LI' && child.querySelector('input[type="checkbox"]')
  )
}

function normaliseTaskLists (root) {
  for (const list of root.querySelectorAll('ul')) {
    if (!isTaskList(list)) continue
    list.setAttribute('data-type', 'taskList')
    for (const item of list.children) {
      if (item.tagName !== 'LI') continue
      const input = item.querySelector('input[type="checkbox"]')
      if (!input) continue
      item.setAttribute('data-type', 'taskItem')
      item.setAttribute('data-checked', input.checked ? 'true' : 'false')
      input.remove()
    }
  }
}

function shouldKeepElement (element) {
  const tag = element.tagName.toLowerCase()
  if (!KNOWN_TAGS.has(tag)) return false
  // Preserve styled wrappers as raw HTML rather than silently dropping the
  // style. Code and task-list classes are structural and safe to keep.
  if (tag === 'code' || tag === 'pre' || tag === 'ul' || tag === 'li') return true
  if (element.hasAttribute('style') || element.hasAttribute('class')) return false
  return true
}

/**
 * Convert arbitrary HTML source into HTML Tiptap can parse, replacing unknown
 * or styled elements with sentinels that become raw HTML nodes.
 */
export function prepareHtmlForVisual (html) {
  const source = String(html || '')
  if (!source || typeof DOMParser === 'undefined') return { html: source, raws: [] }

  const parsed = new DOMParser().parseFromString(source, 'text/html')
  const raws = []
  normaliseTaskLists(parsed.body)

  function replace (element, block) {
    const index = raws.length
    raws.push({ kind: block ? 'block' : 'inline', html: element.outerHTML })
    const text = parsed.createTextNode(sentinel(block ? 'B' : 'I', index))
    if (block) {
      const paragraph = parsed.createElement('p')
      paragraph.append(text)
      element.replaceWith(paragraph)
    } else {
      element.replaceWith(text)
    }
  }

  function walk (parent) {
    for (const child of Array.from(parent.children)) {
      if (!shouldKeepElement(child)) {
        const parentTag = parent.tagName.toLowerCase()
        const block = !INLINE_TAGS.has(child.tagName.toLowerCase()) && !BLOCK_PARENTS.has(parentTag)
        replace(child, block)
        continue
      }
      walk(child)
    }
  }

  walk(parsed.body)
  return { html: parsed.body.innerHTML, raws }
}

/** Restore encoded raw nodes in serialised HTML (for HTML source mode). */
export function restoreRawHtmlInDocumentHtml (html) {
  const source = String(html || '')
  if (!source || typeof DOMParser === 'undefined') return source
  const parsed = new DOMParser().parseFromString(source, 'text/html')
  const nodes = Array.from(parsed.body.querySelectorAll(`[${RAW_BLOCK_ATTR}], [${RAW_INLINE_ATTR}]`))
  for (const node of nodes) {
    const block = node.hasAttribute(RAW_BLOCK_ATTR)
    const raw = decodeHtml(node.getAttribute(block ? RAW_BLOCK_ATTR : RAW_INLINE_ATTR) || '')
    if (!raw) {
      node.remove()
      continue
    }
    const fragment = new DOMParser().parseFromString(raw, 'text/html')
    node.replaceWith(...Array.from(block ? fragment.body.childNodes : fragment.body.childNodes))
  }
  return parsed.body.innerHTML
}

export { rawLabel }
