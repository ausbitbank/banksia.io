// Local heuristic suggestions for the composer: topics and copyable clips.
//
// This is a local heuristic, not an AI call. Explicit #hashtags win, then
// frequent meaningful words, then the rest of the title. The composer adds
// recent tags and community suggestions on top.

import { stripMarkdownImages, stripMarkdownLinks } from '../utils/media'
import { normalizeTag } from './drafts'
import { wordCount } from '../utils/markdownEditor'

const STOPWORDS = new Set([
  'about', 'after', 'again', 'against', 'also', 'another', 'because', 'been', 'before',
  'being', 'between', 'both', 'could', 'does', 'doing', 'down', 'during', 'each',
  'from', 'further', 'have', 'having', 'here', 'herself', 'himself', 'into', 'itself',
  'just', 'more', 'most', 'only', 'other', 'over', 'same', 'should', 'some', 'such',
  'than', 'that', 'their', 'them', 'themselves', 'then', 'there', 'these', 'they',
  'this', 'those', 'through', 'under', 'until', 'very', 'were', 'what', 'when',
  'where', 'which', 'while', 'with', 'would', 'your', 'yours', 'yourself', 'you',
  'will', 'been', 'were', 'was', 'are', 'our', 'out', 'not', 'but', 'for', 'and',
  'the', 'a', 'an', 'to', 'of', 'in', 'on', 'is', 'it', 'as', 'at', 'by', 'be',
  'or', 'if', 'we', 'us', 'my', 'me', 'he', 'she', 'his', 'her', 'they', 'them',
  'this', 'that', 'these', 'those', 'from', 'with', 'has', 'had', 'can', 'may'
])

const WORD_RE = /[a-z][a-z0-9-]{3,40}/gi

function cleanText (value) {
  return stripMarkdownLinks(stripMarkdownImages(String(value || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')))
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/[^\s)"'<>]+/gi, ' ')
    .replace(/[#*_~>|]/g, ' ')
}

/** Normalise a topic-like word. Multi-word phrases are not produced. */
function topic (value) {
  const tag = normalizeTag(value)
  if (!tag || tag.length < 4 || STOPWORDS.has(tag)) return ''
  return tag
}

/**
 * Rank candidate topics. Explicit #hashtags are kept first, then title words,
 * then frequent body words. Existing tags and the community are excluded.
 */
export function suggestTopics ({ title = '', body = '', tags = [], community = '', limit = 8 } = {}) {
  const existing = new Set([
    ...(Array.isArray(tags) ? tags : []).map(normalizeTag),
    normalizeTag(community)
  ].filter(Boolean))
  const out = []
  const seen = new Set()
  const push = value => {
    const tag = topic(value)
    if (!tag || existing.has(tag) || seen.has(tag)) return
    seen.add(tag)
    out.push(tag)
  }

  const text = String(title || '') + '\n' + String(body || '')
  for (const match of text.matchAll(/#([a-z0-9][a-z0-9.-]{1,40})/gi)) {
    push(match[1])
    if (out.length >= limit) return out
  }

  const scores = new Map()
  const firstSeen = new Map()
  const addWords = (value, weight) => {
    const matches = cleanText(value).match(WORD_RE) || []
    matches.forEach((word, index) => {
      const tag = topic(word)
      if (!tag) return
      scores.set(tag, (scores.get(tag) || 0) + weight)
      if (!firstSeen.has(tag)) firstSeen.set(tag, index)
    })
  }
  addWords(title, 3)
  addWords(body, 1)

  const ranked = [...scores.entries()]
    .sort((a, b) => b[1] - a[1] || (firstSeen.get(a[0]) || 0) - (firstSeen.get(b[0]) || 0))
    .map(([tag]) => tag)
  for (const tag of ranked) {
    push(tag)
    if (out.length >= limit) break
  }
  return out
}

const MAX_CLIPS = 20
const MAX_CLIPS_PER_KIND = 5
const CLIP_HEADING_RE = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/
const CLIP_QUOTE_RE = /^\s{0,3}>\s?(.*)$/
const CLIP_LIST_RE = /^(\s*)(?:[-*+]|\d+\.)\s+(.*)$/
const CLIP_FENCE_RE = /^\s{0,3}(`{3,}|~{3,})/
const CLIP_STAT_RE = /(?:[$€£¥]\s?\d|\b\d+(?:[.,]\d+)?\s*(?:%|percent|×|x\b|ms\b|s\b|sec(?:ond)?s?\b|min(?:ute)?s?\b|hours?\b|days?\b|weeks?\b|months?\b|years?\b|k\b|m\b|b\b|KB\b|MB\b|GB\b|HBD\b|HIVE\b|USD\b))/i
const CLIP_TAKEAWAY_RE = /\b(?:in short|in summary|the key|key takeaway|takeaway|remember|important|lesson|conclusion|bottom line|so what|the point)\b/i

function splitLinesWithOffsets (text) {
  const lines = []
  let offset = 0
  for (const raw of String(text ?? '').split('\n')) {
    lines.push({ raw, offset })
    offset += raw.length + 1
  }
  return lines
}

function cleanInlineMarkdown (value) {
  return String(value ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function splitSentenceSpans (text) {
  const spans = []
  let start = 0
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char !== '.' && char !== '!' && char !== '?') continue
    let end = index + 1
    while (end < text.length && /[.!?]/.test(text[end])) end += 1
    const next = text[end]
    if (next !== undefined && !/\s/.test(next)) continue
    if (char === '.') {
      const before = text.slice(start, index).trim().toLowerCase()
      const lastWord = before.split(/\s+/).pop()
      if (/^(?:mr|mrs|ms|dr|prof|sr|jr|vs|etc|e\.g|i\.e|approx|fig|no)$/.test(lastWord)) {
        index = end - 1
        continue
      }
    }
    spans.push({ start, end })
    start = end
    index = end - 1
  }
  if (start < text.length) spans.push({ start, end: text.length })
  return spans
}

function isMeaningfulSentence (sentence) {
  return /[\p{L}\p{N}]/u.test(sentence) && sentence.replace(/[^\p{L}\p{N}]+/gu, '').length >= 3
}

function pushUniqueClip (list, clip) {
  const key = `${clip.kind}:${clip.text.toLowerCase()}`
  if (!clip.text || list.some(item => item.key === key)) return
  list.push({ ...clip, key })
}

/**
 * Extract short, copyable clips with offsets into the original Markdown.
 * Kinds: heading, quote, stat and takeaway.
 */
export function suggestClipStudio (body) {
  const text = String(body ?? '')
  if (!text.trim()) return []
  const clips = []
  let fence = ''
  let quote = null

  function flushQuote () {
    if (!quote) return
    const value = cleanInlineMarkdown(quote.parts.join(' '))
    if (value) pushUniqueClip(clips, { kind: 'quote', text: value, offset: quote.offset })
    quote = null
  }

  function scanParagraph (content, contentOffset) {
    let first = true
    for (const span of splitSentenceSpans(content)) {
      const raw = content.slice(span.start, span.end)
      const trimmed = raw.trim()
      if (!trimmed) continue
      const textValue = cleanInlineMarkdown(trimmed)
      if (!textValue || !isMeaningfulSentence(textValue)) continue
      const leading = raw.length - raw.trimStart().length
      const offset = contentOffset + span.start + leading
      if (CLIP_STAT_RE.test(textValue)) {
        pushUniqueClip(clips, { kind: 'stat', text: textValue, offset })
      } else if (CLIP_TAKEAWAY_RE.test(textValue)) {
        pushUniqueClip(clips, { kind: 'takeaway', text: textValue, offset })
      } else if (first && wordCount(textValue) >= 4) {
        pushUniqueClip(clips, { kind: 'takeaway', text: textValue, offset })
      }
      first = false
    }
  }

  for (const { raw, offset } of splitLinesWithOffsets(text)) {
    const fenceMatch = raw.match(CLIP_FENCE_RE)
    if (fenceMatch) {
      flushQuote()
      const char = fenceMatch[1][0]
      if (!fence) fence = char
      else if (fence === char) fence = ''
      continue
    }
    if (fence) continue

    if (!raw.trim()) {
      flushQuote()
      continue
    }

    const headingMatch = raw.match(CLIP_HEADING_RE)
    if (headingMatch) {
      flushQuote()
      const headingText = cleanInlineMarkdown(headingMatch[2])
      if (headingText) {
        const markerIndex = raw.indexOf(headingMatch[2])
        pushUniqueClip(clips, {
          kind: 'heading',
          text: headingText,
          offset: offset + Math.max(0, markerIndex)
        })
      }
      continue
    }

    const quoteMatch = raw.match(CLIP_QUOTE_RE)
    if (quoteMatch) {
      if (!quote) quote = { offset, parts: [] }
      const content = quoteMatch[1].trim()
      if (content) {
        if (!quote.parts.length) {
          const contentIndex = raw.indexOf(content)
          quote.offset = offset + Math.max(0, contentIndex)
        }
        quote.parts.push(content)
      }
      continue
    }
    flushQuote()

    if (/^\s*(?:!\[[^\]]*\]\([^)]*\)|<img\b[^>]*>)\s*$/i.test(raw)) continue

    const listMatch = raw.match(CLIP_LIST_RE)
    if (listMatch) {
      const content = listMatch[2]
      const markerIndex = raw.indexOf(content)
      scanParagraph(content, offset + Math.max(0, markerIndex))
      continue
    }

    if (/^\s*<!--/.test(raw)) continue
    const leading = raw.length - raw.trimStart().length
    scanParagraph(raw, offset + leading)
  }
  flushQuote()

  const perKind = new Map()
  const limited = []
  for (const clip of clips) {
    const count = perKind.get(clip.kind) || 0
    if (count >= MAX_CLIPS_PER_KIND) continue
    perKind.set(clip.kind, count + 1)
    limited.push(clip)
    if (limited.length >= MAX_CLIPS) break
  }

  return limited
    .sort((left, right) => left.offset - right.offset)
    .slice(0, MAX_CLIPS)
    .map((clip, index) => ({
      id: `clip-${index + 1}`,
      kind: clip.kind,
      text: clip.text,
      offset: clip.offset
    }))
}
