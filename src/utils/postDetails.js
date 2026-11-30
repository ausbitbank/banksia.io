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

  const { source, blocks } = extractDetailsBlocks(input)
  let html = renderBody(source)
  if (!blocks.length) return html

  for (const block of blocks) {
    html = replaceToken(html, block.token, renderDetailsBlock(block, renderBody, depth))
  }
  return html
}
