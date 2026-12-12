// Import exported posts into local composer drafts.
//
// This is deliberately a client-side converter, not a server importer: the
// creator selects Substack/Medium HTML, WordPress XML, Markdown or a Banksia
// draft export, and the browser turns it into normal local drafts. Nothing is
// uploaded and no Hive key is involved.

import { unzipSync } from 'fflate'
import { parseDraftExport } from '../drafts'

const TITLE_MAX = 255
const DESCRIPTION_MAX = 160
const MAX_TAGS = 10

const BLOCK_TAGS = new Set([
  'address', 'article', 'aside', 'blockquote', 'div', 'dl', 'dt', 'dd',
  'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3',
  'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre',
  'section', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul'
])

const SKIP_TAGS = new Set([
  'script', 'style', 'noscript', 'template', 'svg', 'canvas', 'iframe',
  'form', 'button', 'input', 'select', 'textarea'
])

function cleanText (value, max = 100000) {
  return String(value || '').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').trim().slice(0, max)
}

function oneLine (value, max = DESCRIPTION_MAX) {
  return cleanText(value, max).replace(/\s+/g, ' ').trim().slice(0, max)
}

function escapeMarkdown (value, pattern) {
  return String(value || '').replace(/\\/g, '\\\\').replace(pattern, match => '\\' + match)
}

function escapeLinkText (value) {
  return escapeMarkdown(value, /[[\]]/g)
}

function safeHref (value) {
  const href = String(value || '').trim()
  return /^https?:\/\//i.test(href) ? href : ''
}

function safeImage (value) {
  const src = String(value || '').trim()
  return /^https:\/\//i.test(src) ? src : ''
}

/** Flatten inline markup into Markdown. */
function inlineMarkdown (node) {
  if (!node) return ''
  if (node.nodeType === 3) return node.nodeValue.replace(/\s+/g, ' ')
  if (node.nodeType !== 1) return ''

  const tag = node.tagName.toLowerCase()
  if (SKIP_TAGS.has(tag)) return ''

  const children = () => Array.from(node.childNodes).map(inlineMarkdown).join('')
  switch (tag) {
    case 'br':
      return '  \n'
    case 'strong':
    case 'b':
      return '**' + children().trim() + '**'
    case 'em':
    case 'i':
      return '*' + children().trim() + '*'
    case 'del':
    case 's':
    case 'strike':
      return '~~' + children().trim() + '~~'
    case 'code':
      return '`' + escapeMarkdown(node.textContent, /`/g) + '`'
    case 'a': {
      const label = children().trim() || node.textContent.trim()
      const href = safeHref(node.getAttribute('href'))
      return href ? '[' + escapeLinkText(label) + '](' + href + ')' : label
    }
    case 'img': {
      const src = safeImage(node.getAttribute('src'))
      if (!src) return ''
      const alt = String(node.getAttribute('alt') || '').trim()
      return '![' + escapeLinkText(alt) + '](' + src + ')'
    }
    case 'sup':
      return '<sup>' + children().trim() + '</sup>'
    case 'sub':
      return '<sub>' + children().trim() + '</sub>'
    default:
      return children()
  }
}

function tableMarkdown (node) {
  const rows = Array.from(node.querySelectorAll('tr'))
  if (!rows.length) return ''
  const cells = row => Array.from(row.children)
    .filter(cell => ['td', 'th'].includes(cell.tagName.toLowerCase()))
    .map(cell => escapeMarkdown(inlineMarkdown(cell).trim(), /\|/g))
  const head = cells(rows[0])
  if (!head.length) return ''
  const lines = [
    '| ' + head.join(' | ') + ' |',
    '| ' + head.map(() => '---').join(' | ') + ' |'
  ]
  for (const row of rows.slice(1)) {
    const values = cells(row)
    if (values.length) lines.push('| ' + values.join(' | ') + ' |')
  }
  return lines.join('\n') + '\n\n'
}

function listMarkdown (node, ordered, depth = 0) {
  const items = Array.from(node.children).filter(child => child.tagName && child.tagName.toLowerCase() === 'li')
  const indent = '  '.repeat(depth)
  const lines = []
  items.forEach((item, index) => {
    const marker = ordered ? String(index + 1) + '. ' : '- '
    const direct = Array.from(item.childNodes)
      .filter(child => !(child.nodeType === 1 && ['ul', 'ol'].includes(child.tagName.toLowerCase())))
      .map(inlineMarkdown)
      .join('')
      .trim()
    lines.push(indent + marker + direct)
    for (const child of Array.from(item.children)) {
      const tag = child.tagName.toLowerCase()
      if (tag === 'ul' || tag === 'ol') lines.push(listMarkdown(child, tag === 'ol', depth + 1).trimEnd())
    }
  })
  return lines.join('\n') + '\n\n'
}

/** Convert the useful parts of an HTML body to Markdown. */
export function htmlToMarkdown (html) {
  if (typeof html !== 'string' || !html.trim()) return ''
  if (typeof DOMParser === 'undefined') return cleanText(html)
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return blocksMarkdown(doc.body).trim()
}

function blocksMarkdown (node) {
  if (!node) return ''
  return Array.from(node.childNodes).map(blockMarkdown).join('').replace(/\n{3,}/g, '\n\n')
}

function blockMarkdown (node) {
  if (!node) return ''
  if (node.nodeType === 3) {
    const text = node.nodeValue.replace(/\s+/g, ' ')
    return text.trim() ? text : ''
  }
  if (node.nodeType !== 1) return ''

  const tag = node.tagName.toLowerCase()
  if (SKIP_TAGS.has(tag)) return ''

  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag.slice(1))
    return '#'.repeat(level) + ' ' + inlineMarkdown(node).trim() + '\n\n'
  }

  switch (tag) {
    case 'p':
      return inlineMarkdown(node).trim() + '\n\n'
    case 'br':
      return '\n'
    case 'hr':
      return '---\n\n'
    case 'blockquote': {
      const inner = blocksMarkdown(node).trim()
      if (!inner) return ''
      return inner.split('\n').map(line => '> ' + line).join('\n') + '\n\n'
    }
    case 'pre': {
      const code = node.querySelector('code')
      const raw = (code || node).textContent.replace(/\n$/, '')
      const className = (code && code.className) || node.className || ''
      const match = String(className).match(/language-([a-z0-9-]+)/i)
      return '```' + (match ? match[1] : '') + '\n' + raw + '\n```\n\n'
    }
    case 'ul':
      return listMarkdown(node, false)
    case 'ol':
      return listMarkdown(node, true)
    case 'table':
      return tableMarkdown(node)
    case 'figure': {
      const image = node.querySelector('img')
      const caption = node.querySelector('figcaption')
      const imageMd = image ? inlineMarkdown(image) : ''
      const captionMd = caption ? '*' + inlineMarkdown(caption).trim() + '*' : ''
      return [imageMd, captionMd].filter(Boolean).join('\n\n') + '\n\n'
    }
    case 'figcaption':
      return ''
    default:
      if (BLOCK_TAGS.has(tag)) return blocksMarkdown(node)
      return inlineMarkdown(node)
  }
}

/** First heading, `<title>` or the file name, whichever is useful. */
export function titleFromHtml (html, fileName = '') {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html || '', 'text/html')
    const heading = doc.querySelector('h1')
    const title = doc.querySelector('title')
    const value = cleanText(heading && heading.textContent, TITLE_MAX) ||
      cleanText(title && title.textContent, TITLE_MAX)
    if (value) return value
  }
  return titleFromFileName(fileName)
}

export function titleFromFileName (fileName = '') {
  const base = String(fileName || '').split(/[\\/]/).pop().replace(/\.[a-z0-9]+$/i, '')
  return cleanText(base.replace(/[-_]+/g, ' '), TITLE_MAX) || 'Imported post'
}

function metaContent (doc, selector) {
  const node = doc.querySelector(selector)
  return node ? String(node.getAttribute('content') || '').trim() : ''
}

function firstImage (doc) {
  for (const image of Array.from(doc.querySelectorAll('img'))) {
    const src = safeImage(image.getAttribute('src'))
    if (src) return src
  }
  return ''
}

function htmlTitleNode (doc, title) {
  const heading = doc.querySelector('h1')
  if (!heading) return
  if (cleanText(heading.textContent, TITLE_MAX).toLowerCase() === String(title || '').toLowerCase()) {
    heading.remove()
  }
}

/** Turn a Substack/Medium-style HTML export into one draft shape. */
export function parseHtmlPost (html, fileName = '') {
  if (typeof DOMParser === 'undefined') {
    return {
      title: titleFromFileName(fileName),
      body: cleanText(html),
      description: oneLine(html)
    }
  }
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html')
  const title = titleFromHtml(html, fileName)
  const article = doc.querySelector('article') ||
    doc.querySelector('[class*="available-content"]') ||
    doc.querySelector('[class*="post-content"]') ||
    doc.querySelector('main') ||
    doc.body
  for (const node of Array.from(article.querySelectorAll(SKIP_TAGS_TO_SELECTOR))) node.remove()
  htmlTitleNode(article, title)
  const body = htmlToMarkdown(article.innerHTML)
  const description = oneLine(metaContent(doc, 'meta[name="description"]') || metaContent(doc, 'meta[property="og:description"]') || body)
  const coverImage = safeImage(metaContent(doc, 'meta[property="og:image"]')) || firstImage(article)
  const keywords = metaContent(doc, 'meta[name="keywords"]')
  const tags = keywords ? keywords.split(',').map(tag => tag.trim()).filter(Boolean).slice(0, MAX_TAGS) : []
  return { title, body, description, coverImage, tags }
}

/** Parse a WordPress WXR export into one draft per published post. */
export function parseWordPressXml (xml) {
  if (typeof DOMParser === 'undefined') return []
  const doc = new DOMParser().parseFromString(String(xml || ''), 'application/xml')
  if (doc.querySelector('parsererror')) return []
  const drafts = []
  for (const item of Array.from(doc.querySelectorAll('item'))) {
    const byLocal = local => Array.from(item.getElementsByTagName('*')).find(node => node.localName === local)
    const status = byLocal('status')
    const type = byLocal('post_type')
    if (status && String(status.textContent).trim() !== 'publish') continue
    if (type && String(type.textContent).trim() !== 'post') continue
    const title = cleanText((byLocal('title') || {}).textContent, TITLE_MAX) || titleFromFileName('')
    const content = (byLocal('encoded') || {}).textContent || ''
    const body = htmlToMarkdown(content) || cleanText((byLocal('description') || {}).textContent)
    if (!body) continue
    const description = oneLine((byLocal('excerpt') || {}).textContent || body)
    const tags = Array.from(item.querySelectorAll('category'))
      .map(node => cleanText(node.textContent, 40))
      .filter(Boolean)
      .slice(0, MAX_TAGS)
    drafts.push({ title, body, description, tags })
  }
  return drafts
}

/** Parse Markdown, including a small YAML frontmatter subset. */
export function parseMarkdownPost (text, fileName = '') {
  let source = String(text || '').replace(/^\uFEFF/, '')
  let title = ''
  let description = ''
  let tags = []
  const frontmatter = source.match(/^---\n([\s\S]*?)\n---\n?/)
  if (frontmatter) {
    source = source.slice(frontmatter[0].length)
    for (const line of frontmatter[1].split(/\r?\n/)) {
      const match = line.match(/^([a-z_]+):\s*(.*)$/i)
      if (!match) continue
      const key = match[1].toLowerCase()
      const value = match[2].trim().replace(/^['"]|['"]$/g, '')
      if (key === 'title') title = value
      if (key === 'description' || key === 'summary') description = value
      if (key === 'tags') tags = value.split(',').map(tag => tag.trim()).filter(Boolean)
    }
  }
  const heading = source.match(/^\s*#\s+(.+)$/m)
  if (!title && heading) title = heading[1].trim()
  if (heading) source = source.replace(heading[0], '')
  const body = source.trim()
  return {
    title: cleanText(title, TITLE_MAX) || titleFromFileName(fileName),
    body,
    description: oneLine(description || body),
    tags: tags.slice(0, MAX_TAGS)
  }
}

const SKIP_TAGS_TO_SELECTOR = 'script,style,noscript,template,iframe,form,button,input,select,textarea'

const ZIP_TEXT_FILE_RE = /\.(html?|htm|md|markdown|txt|xml|json)$/i

/**
 * Read a Substack/Medium-style ZIP in the browser and hand its text files to
 * the same importer. Images and other binary assets are skipped; the creator
 * reviews the public image URLs after the draft is created.
 */
export function importPostZip (bytes, { maxEntries = 300, maxFileBytes = 2_000_000 } = {}) {
  let files
  try {
    files = unzipSync(bytes, {
      filter: file =>
        Boolean(file && file.name) &&
        !file.name.startsWith('__MACOSX/') &&
        !file.name.endsWith('/') &&
        file.originalSize <= maxFileBytes &&
        ZIP_TEXT_FILE_RE.test(file.name)
    })
  } catch {
    return { drafts: [], skipped: 0, errors: ['The ZIP could not be read.'] }
  }
  const decoder = new TextDecoder()
  const sources = Object.entries(files)
    .slice(0, maxEntries)
    .map(([name, data]) => ({ name, text: decoder.decode(data) }))
  return importPostFiles(sources)
}

/**
 * Turn selected files into normalized draft candidates.
 *
 * @param {Array<{name: string, text: string}>} files
 * @returns {{ drafts: Array, skipped: number, errors: string[] }}
 */
export function importPostFiles (files) {
  const drafts = []
  const errors = []
  let skipped = 0
  for (const file of Array.isArray(files) ? files : []) {
    const name = String(file && file.name || '').toLowerCase()
    const text = String(file && file.text || '')
    if (!text.trim()) {
      skipped++
      continue
    }
    try {
      if (name.endsWith('.json')) {
        const parsed = parseDraftExport(text)
        if (parsed.error) {
          errors.push(file.name + ': ' + parsed.error)
          skipped++
        } else {
          drafts.push(...parsed.drafts)
          skipped += parsed.skipped
        }
        continue
      }
      if (name.endsWith('.xml')) {
        const posts = parseWordPressXml(text)
        if (!posts.length) {
          errors.push(file.name + ': no published WordPress posts were found.')
          skipped++
        } else {
          drafts.push(...posts)
        }
        continue
      }
      if (/\.(html?|htm)$/i.test(name)) {
        drafts.push(parseHtmlPost(text, file.name))
        continue
      }
      drafts.push(parseMarkdownPost(text, file.name))
    } catch (error) {
      errors.push(file.name + ': ' + (error && error.message ? error.message : 'could not be parsed.'))
      skipped++
    }
  }
  return { drafts: drafts.filter(draft => draft && (draft.title || draft.body)), skipped, errors }
}
