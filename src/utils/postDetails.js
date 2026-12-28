// @ecency/render-helper sanitises post HTML with an allow-list that predates
// <details>/<summary>. Without special handling a spoiler block collapses into
// a flat paragraph, so the tagged-user walls common on Hive spill into the
// article. Lift those blocks out before rendering, render their contents with
// the same markdown pipeline, and put the semantic markup back afterwards.

const MAX_DEPTH = 4
const SUMMARY_RE = /<summary\b(?=[\s>])[^>]*>([\s\S]*?)<\/summary>/i
const DETAILS_OPEN_RE = /<details(?=[\s>])([^>]*)>/gi
const DETAILS_TAG_RE = /<(\/?)details(?=[\s>])[^>]*>/gi
const FENCED_CODE_RE = /(^|\n)([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\r?\n[ \t]*\3[ \t]*(?=\r?\n|$)|$)/g
const INLINE_CODE_RE = /(`+)([\s\S]*?)\1/g
const QUOTE_LINE_RE = /^ {0,3}>[ \t]?(.*)$/
const SPOILER_TITLE_RE = /^![ \t]?\[([^\]\r\n]*)\][ \t]?(.*)$/
const IMAGE_START_RE = /^!\[[^\]]*\](?:\(|\[)/
const BLOCK_START_RE = /^ {0,3}(?:#{1,6}(?:[ \t]|$)|>|`{3,}|~{3,}|(?:[-*_][ \t]*){3,}$|(?:[-+*]|\d{1,9}[.)])[ \t]+|<)/
const DEFAULT_SPOILER_SUMMARY = 'Reveal spoiler'

let tokenCounter = 0

/**
 * Ranges occupied by fenced and inline code. Markdown code is literal, so a
 * <details> example inside it must stay code instead of becoming a spoiler.
 */
function codeRanges (text) {
  const ranges = []
  let match
  FENCED_CODE_RE.lastIndex = 0
  while ((match = FENCED_CODE_RE.exec(text))) {
    ranges.push([match.index, match.index + match[0].length])
  }

  INLINE_CODE_RE.lastIndex = 0
  while ((match = INLINE_CODE_RE.exec(text))) {
    const start = match.index
    const end = start + match[0].length
    // Skip spans that pair with a backtick inside a fenced block.
    if (ranges.some(([from, to]) => start < to && end > from)) continue
    ranges.push([start, end])
  }
  return ranges
}

function inCode (index, ranges) {
  return ranges.some(([from, to]) => index >= from && index < to)
}

function nextDetailsOpen (text, from, ranges) {
  DETAILS_OPEN_RE.lastIndex = from
  let match
  while ((match = DETAILS_OPEN_RE.exec(text))) {
    if (!inCode(match.index, ranges)) return match
  }
  return null
}

function nextToken () {
  tokenCounter += 1
  return 'BANKSIADETAILS' + tokenCounter + 'X'
}

function spoilerOpener (content) {
  const text = content.replace(/^[ \t]+/, '')
  if (!text.startsWith('!') || IMAGE_START_RE.test(text)) return null
  const match = SPOILER_TITLE_RE.exec(text)
  if (match) {
    return {
      summary: match[1].trim() || DEFAULT_SPOILER_SUMMARY,
      rest: match[2]
    }
  }
  return {
    summary: DEFAULT_SPOILER_SUMMARY,
    rest: text.slice(1).replace(/^[ \t]/, '')
  }
}

/**
 * Convert PeakD-style spoiler blockquotes into the <details> markup the
 * renderer already preserves. PeakD treats a blockquote whose first line
 * starts with `!` as a spoiler; `>! [Summary] body` and `> ! [Summary] body`
 * are the forms writers use.
 */
function expandSpoilerBlockquotes (source) {
  if (!source.includes('!') || !source.includes('>')) return source
  const text = source.replace(/\r\n?/g, '\n')
  const ranges = codeRanges(text)
  const lines = text.split('\n')
  const offsets = []
  let offset = 0
  for (const line of lines) {
    offsets.push(offset)
    offset += line.length + 1
  }

  const out = []
  let changed = false
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (!inCode(offsets[index], ranges)) {
      const quoted = QUOTE_LINE_RE.exec(line)
      const opener = quoted ? spoilerOpener(quoted[1]) : null
      if (opener) {
        const body = []
        if (opener.rest.trim()) body.push(opener.rest)
        let next = index + 1
        let canLazy = true
        while (next < lines.length) {
          const candidate = lines[next]
          const inner = QUOTE_LINE_RE.exec(candidate)
          if (inner) {
            body.push(inner[1])
            canLazy = inner[1].trim() !== ''
            next += 1
            continue
          }
          if (!candidate.trim()) break
          if (canLazy && !BLOCK_START_RE.test(candidate)) {
            body.push(candidate)
            next += 1
            continue
          }
          break
        }
        out.push(
          '<details><summary>' + opener.summary.replace(/</g, '&lt;') + '</summary>\n\n' +
          body.join('\n') +
          '\n\n</details>'
        )
        changed = true
        index = next
        continue
      }
    }
    out.push(line)
    index += 1
  }
  return changed ? out.join('\n') : source
}

/**
 * Split a markdown/HTML source into a tokenised source plus the extracted
 * <details> blocks. Nested blocks stay inside their parent's `inner`; the
 * renderer recurses into them.
 */
export function extractDetailsBlocks (source) {
  const text = typeof source === 'string' ? source : ''
  const ranges = codeRanges(text)
  const blocks = []
  let output = ''
  let cursor = 0

  while (cursor < text.length) {
    const open = nextDetailsOpen(text, cursor, ranges)
    if (!open) {
      output += text.slice(cursor)
      break
    }

    const openStart = open.index
    const innerStart = openStart + open[0].length
    const afterOpen = text.slice(innerStart)
    DETAILS_TAG_RE.lastIndex = 0
    let depth = 1
    let innerEnd = -1
    let closeEnd = -1
    let tag
    while ((tag = DETAILS_TAG_RE.exec(afterOpen))) {
      if (inCode(innerStart + tag.index, ranges)) continue
      if (tag[1] === '/') {
        depth -= 1
        if (depth === 0) {
          innerEnd = innerStart + tag.index
          closeEnd = innerEnd + tag[0].length
          break
        }
      } else {
        depth += 1
      }
    }

    // An unclosed <details> is left as authored; the render helper's own
    // sanitizer will decide what to do with it.
    if (innerEnd === -1) {
      output += text.slice(cursor)
      break
    }

    const token = nextToken()
    output += text.slice(cursor, openStart) + token
    blocks.push({
      token,
      attrs: open[1] || '',
      inner: text.slice(innerStart, innerEnd)
    })
    cursor = closeEnd
  }

  return { source: output, blocks }
}

function hasOpenAttribute (attrs) {
  return /(?:^|\s)open(?:\s|=|$)/i.test(attrs)
}

/**
 * Render a summary with the normal pipeline, then drop the single paragraph
 * wrapper because <summary> expects phrasing content.
 */
function renderSummary (summary, renderBody) {
  const source = String(summary || '').trim()
  if (!source) return ''
  const html = renderBody(source).trim()
  const singleParagraph = /^<p(?:\s[^>]*)?>([\s\S]*)<\/p>$/i.exec(html)
  return singleParagraph ? singleParagraph[1] : html
}

function renderDetailsBlock (block, renderBody, depth) {
  const summaryMatch = SUMMARY_RE.exec(block.inner)
  const summarySource = summaryMatch ? summaryMatch[1] : ''
  const bodySource = summaryMatch
    ? block.inner.replace(summaryMatch[0], '')
    : block.inner
  const summary = renderSummary(summarySource, renderBody) || 'Details'
  const body = depth < MAX_DEPTH
    ? renderDetailsAware(bodySource, renderBody, depth + 1)
    : renderBody(bodySource)

  return '<details class="post-details"' + (hasOpenAttribute(block.attrs) ? ' open' : '') + '>' +
    '<summary class="post-details__summary">' + summary + '</summary>' +
    (body.trim()
      ? '<div class="post-details__body">' + body + '</div>'
      : '') +
    '</details>'
}

function replaceToken (html, token, detailsHtml) {
  // render-helper wraps a standalone token in its own paragraph.
  const paragraph = new RegExp('<p(?:\\s[^>]*)?>\\s*' + token + '\\s*</p>', 'i')
  if (paragraph.test(html)) return html.replace(paragraph, detailsHtml)
  return html.split(token).join(detailsHtml)
}

/**
 * Render a post body while preserving author-supplied <details> spoilers.
 * `renderBody` is the synchronous markdown renderer (renderPostBody).
 */
export function renderDetailsAware (input, renderBody, depth = 0) {
  if (typeof input !== 'string' || !input) return renderBody(input)

  const { source, blocks } = extractDetailsBlocks(expandSpoilerBlockquotes(input))
  let html = renderBody(source)
  if (!blocks.length) return html

  for (const block of blocks) {
    html = replaceToken(html, block.token, renderDetailsBlock(block, renderBody, depth))
  }
  return html
}
