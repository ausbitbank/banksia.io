// Deterministic, offline preflight assistant for Hive posts.
//
// Everything here is pure: no network calls, no storage writes and no
// publishing side effects. The composer page decides what (if anything) to
// save locally; this module only evaluates and suggests.

import {
  DESCRIPTION_MAX,
  MAX_BENEFICIARIES,
  MAX_BODY_BYTES,
  MAX_TITLE_CHARS,
  hasAiTools,
  normalizeDescription,
  normalizeTags
} from '../drafts'
import { isMissingAlt } from '../altText'
import { extractBodyImages, normalizeImageUrl } from '../../utils/media'
import { isValidTag, sanitizeTag } from '../../utils/hiveTag'
import { byteLength, readingMinutes, wordCount } from '../../utils/markdownEditor'

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const TAG_LIMIT = 5
const MAX_PAYOUT_HBD = 100000
const MAX_CLIPS = 20
const MAX_CLIPS_PER_KIND = 5

const STOPWORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'also', 'am', 'an',
  'and', 'any', 'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being',
  'below', 'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do', 'does',
  'doing', 'during', 'each', 'few', 'for', 'from', 'further', 'get', 'got',
  'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'herself', 'him',
  'himself', 'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself',
  'just', 'know', 'let', 'like', 'look', 'lot', 'lots', 'made', 'make', 'makes',
  'many', 'may', 'me', 'might', 'more', 'most', 'much', 'must', 'my', 'myself',
  'need', 'new', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'one',
  'only', 'or', 'other', 'our', 'ours', 'ourselves', 'out', 'over', 'own',
  'post', 'posts', 'read', 'reading', 'really', 'said', 'same', 'say', 'says',
  'see', 'shall', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the',
  'their', 'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they',
  'thing', 'things', 'think', 'this', 'those', 'through', 'to', 'today', 'too',
  'two', 'under', 'until', 'up', 'use', 'used', 'using', 'very', 'want', 'was',
  'way', 'ways', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who',
  'whom', 'why', 'will', 'with', 'would', 'write', 'writing', 'you', 'your',
  'yours', 'yourself', 'yourselves', 'draft'
])

const UNSAFE_SCHEME_RE = /^(?:javascript|data|vbscript):/i
const HASHTAG_RE = /(^|[\s(])#([a-z0-9_][a-z0-9_-]{1,49})\b/gi
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/
const QUOTE_RE = /^\s{0,3}>\s?(.*)$/
const LIST_RE = /^(\s*)(?:[-*+]|\d+\.)\s+(.*)$/
const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})/
const STAT_RE = /(?:[$€£¥]\s?\d|\b\d+(?:[.,]\d+)?\s*(?:%|percent|×|x\b|ms\b|s\b|sec(?:ond)?s?\b|min(?:ute)?s?\b|hours?\b|days?\b|weeks?\b|months?\b|years?\b|k\b|m\b|b\b|KB\b|MB\b|GB\b|HBD\b|HIVE\b|USD\b))/i
const TAKEAWAY_RE = /\b(?:in short|in summary|the key|key takeaway|takeaway|remember|important|lesson|conclusion|bottom line|so what|the point)\b/i

function asString (value) {
  if (value == null) return ''
  return typeof value === 'string' ? value : String(value)
}

function asObject (value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function normalizeInput (input) {
  return input && typeof input === 'object' && !Array.isArray(input) ? input : {}
}

function splitLinesWithOffsets (text) {
  const lines = []
  let offset = 0
  for (const raw of asString(text).split('\n')) {
    lines.push({ raw, offset })
    offset += raw.length + 1
  }
  return lines
}

function stripFencedCode (text) {
  let fence = ''
  return splitLinesWithOffsets(text).map(({ raw }) => {
    const match = raw.match(FENCE_RE)
    if (match) {
      const char = match[1][0]
      if (!fence) fence = char
      else if (fence === char) fence = ''
      return ''
    }
    return fence ? '' : raw
  }).join('\n')
}

function stripCode (text) {
  return stripFencedCode(text).replace(/`[^`]*`/g, ' ')
}

function cleanInlineMarkdown (value) {
  return asString(value)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function markdownToPlainText (body) {
  return stripCode(body)
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s{0,3}(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function decodeBasicEntities (value) {
  return asString(value)
    .replace(/&colon;|&#58;|&#x3a;/gi, ':')
    .replace(/&amp;/gi, '&')
}

function hasUnsafeScheme (value) {
  const cleaned = Array.from(decodeBasicEntities(value))
    .filter(char => char.charCodeAt(0) > 0x20)
    .join('')
  return UNSAFE_SCHEME_RE.test(cleaned)
}

function extractHeadings (body) {
  const headings = []
  let fence = ''
  for (const { raw, offset } of splitLinesWithOffsets(body)) {
    const fenceMatch = raw.match(FENCE_RE)
    if (fenceMatch) {
      const char = fenceMatch[1][0]
      if (!fence) fence = char
      else if (fence === char) fence = ''
      continue
    }
    if (fence) continue
    const match = raw.match(HEADING_RE)
    if (!match) continue
    const text = cleanInlineMarkdown(match[2])
    if (text) headings.push({ level: match[1].length, text, offset })
  }
  return headings
}

function countQuoteLines (body) {
  let count = 0
  let fence = ''
  for (const { raw } of splitLinesWithOffsets(body)) {
    const fenceMatch = raw.match(FENCE_RE)
    if (fenceMatch) {
      const char = fenceMatch[1][0]
      if (!fence) fence = char
      else if (fence === char) fence = ''
      continue
    }
    if (fence) continue
    if (QUOTE_RE.test(raw)) count += 1
  }
  return count
}

function extractHashtags (body) {
  const text = stripCode(body)
  const seen = new Set()
  const tags = []
  HASHTAG_RE.lastIndex = 0
  let match
  while ((match = HASHTAG_RE.exec(text))) {
    const tag = normalizeSuggestedTag(match[2])
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    tags.push(tag)
  }
  return tags
}

function trimUrl (value) {
  return asString(value).trim().replace(/[.,;:!?]+$/, '')
}

function collectLinks (body) {
  const text = stripCode(body)
  const found = []
  const spans = []
  let match

  const markdownRe = /(!?)\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g
  while ((match = markdownRe.exec(text))) {
    const isImage = match[1] === '!'
    const url = trimUrl(match[3])
    spans.push([match.index, markdownRe.lastIndex])
    found.push({ url, image: isImage })
  }

  const htmlRe = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi
  while ((match = htmlRe.exec(text))) {
    spans.push([match.index, htmlRe.lastIndex])
    found.push({ url: trimUrl(match[1]), image: false })
  }

  const refRe = /^\s{0,3}\[[^\]]+\]:\s*(\S+)/gm
  while ((match = refRe.exec(text))) {
    spans.push([match.index, refRe.lastIndex])
    found.push({ url: trimUrl(match[1]), image: false })
  }

  const bareRe = /\b(?:https?:\/\/|www\.)[^\s<>()"']+/gi
  while ((match = bareRe.exec(text))) {
    const start = match.index
    if (spans.some(([from, to]) => start >= from && start < to)) continue
    found.push({ url: trimUrl(match[0]), image: false })
  }

  const protocolRelativeRe = /(^|[\s(])(\/\/[^\s<>()"']+)/g
  while ((match = protocolRelativeRe.exec(text))) {
    const start = match.index + match[1].length
    if (spans.some(([from, to]) => start >= from && start < to)) continue
    const url = trimUrl(match[2])
    if (found.some(item => item.url === url)) continue
    found.push({ url, image: false })
  }

  const bareSchemeRe = /(^|[\s(])((?:javascript|data|vbscript):[^\s<>()"']+)/gi
  while ((match = bareSchemeRe.exec(text))) {
    const start = match.index + match[1].length
    if (spans.some(([from, to]) => start >= from && start < to)) continue
    const url = trimUrl(match[2])
    if (found.some(item => item.url === url)) continue
    found.push({ url, image: false })
  }

  return found
}

function readExcerpt (input, metadata) {
  const meta = asObject(metadata)
  const raw = input.description ?? input.excerpt ?? meta.description ?? meta.excerpt ?? meta.metaDescription ?? ''
  return asString(raw).trim()
}

function readPayout (input, metadata) {
  const rewards = asObject(input.rewards)
  const meta = asObject(metadata)
  const raw = input.payout ?? rewards.maxAcceptedPayout ?? meta.maxAcceptedPayout ?? meta.payout ?? ''
  if (raw && typeof raw === 'object') return asString(raw.maxAcceptedPayout ?? '').trim()
  return asString(raw).trim()
}

function readCoverImage (input, metadata) {
  const meta = asObject(metadata)
  return asString(input.coverImage ?? meta.coverImage ?? meta.cover_image ?? '').trim()
}

function readCommunity (input, metadata) {
  const meta = asObject(metadata)
  return asString(input.community ?? meta.community ?? '').trim()
}

function readBeneficiaries (input) {
  return Array.isArray(input.beneficiaries) ? input.beneficiaries : []
}

function readTags (tags) {
  if (Array.isArray(tags)) return tags.map(tag => asString(tag).trim()).filter(Boolean)
  return asString(tags).split(/[,\s]+/).map(tag => tag.trim()).filter(Boolean)
}

function payoutStatus (payout) {
  if (!payout) return { status: 'pass', message: 'Using the default maximum accepted payout.' }
  if (!/^\d+(?:\.\d{1,3})?\s*(?:HBD|HIVE)?$/i.test(payout)) {
    return {
      status: 'warn',
      message: `Payout "${payout}" is not a valid HBD amount.`,
      fix: 'Enter a positive amount like 100.000 HBD, or 0 HBD to decline rewards.'
    }
  }
  const amount = Number(payout.replace(/\s*(?:HBD|HIVE)$/i, ''))
  if (!Number.isFinite(amount) || amount < 0) {
    return {
      status: 'warn',
      message: 'Payout must be zero or a positive number.',
      fix: 'Enter a positive amount like 100.000 HBD, or 0 HBD to decline rewards.'
    }
  }
  if (amount > MAX_PAYOUT_HBD) {
    return {
      status: 'warn',
      message: `Payout cap ${payout} is above ${MAX_PAYOUT_HBD} HBD.`,
      fix: `Use ${MAX_PAYOUT_HBD}.000 HBD or less.`
    }
  }
  if (amount === 0) return { status: 'pass', message: 'Rewards are set to decline (0 HBD).' }
  return { status: 'pass', message: `Maximum accepted payout is ${payout}.` }
}

function beneficiaryStatus (beneficiaries, beneficiariesSum) {
  const list = Array.isArray(beneficiaries) ? beneficiaries : []
  if (!list.length) return { status: 'pass', message: 'No beneficiaries; you receive all post rewards.' }

  const issues = []
  const seen = new Set()
  let computedWeight = 0
  let invalidCount = 0

  for (const raw of list) {
    const item = asObject(raw)
    const account = asString(item.account).trim().toLowerCase()
    const weight = Number(item.weight)
    if (Number.isFinite(weight)) computedWeight += weight
    if (!ACCOUNT_RE.test(account)) {
      invalidCount += 1
      continue
    }
    if (seen.has(account)) {
      invalidCount += 1
      continue
    }
    seen.add(account)
    if (!Number.isFinite(weight) || weight <= 0 || weight > 10000) invalidCount += 1
  }

  if (list.length > MAX_BENEFICIARIES) {
    issues.push(`More than ${MAX_BENEFICIARIES} beneficiaries; Hive posts keep the first ${MAX_BENEFICIARIES}.`)
  }
  if (invalidCount > 0) {
    issues.push(`${invalidCount} beneficiar${invalidCount === 1 ? 'y has' : 'ies have'} an invalid account or share (use 0.01–100%).`)
  }

  const rawSum = typeof beneficiariesSum === 'string' && beneficiariesSum.trim().endsWith('%')
    ? Number(beneficiariesSum.replace('%', '').trim()) * 100
    : Number(beneficiariesSum)
  const sumWeight = beneficiariesSum !== undefined && beneficiariesSum !== null && Number.isFinite(rawSum)
    ? (rawSum > 0 && rawSum <= 100 ? rawSum * 100 : rawSum)
    : computedWeight

  if (sumWeight > 10000) {
    const percent = Math.round((sumWeight / 100) * 100) / 100
    issues.push(`Beneficiary shares total ${percent}%, above 100%.`)
  }

  if (issues.length) {
    return {
      status: 'warn',
      message: issues.join(' '),
      fix: 'Review beneficiary accounts and keep the combined share at or below 100%.'
    }
  }

  const percent = Math.round((sumWeight / 100) * 100) / 100
  return {
    status: 'pass',
    message: `Beneficiaries share ${percent}%; you keep ${Math.max(0, Math.round((100 - percent) * 100) / 100)}%.`
  }
}

function aiStatus (input, metadata) {
  const meta = asObject(metadata)
  const tools = meta.ai_tools ?? meta.aiTools ?? input.aiTools ?? null
  const disclosure = meta.ai_disclosure ?? meta.aiDisclosure ?? input.aiDisclosure ?? ''
  const generated = meta.ai_generated === true ||
    meta.aiGenerated === true ||
    meta.generatedByAI === true ||
    disclosure === 'ai' ||
    tools === true ||
    hasAiTools(tools)

  if (!generated) return { status: 'pass', message: 'No AI use is flagged in metadata.' }
  if (hasAiTools(tools) || tools === true || disclosure === 'ai') {
    return { status: 'pass', message: 'AI use is disclosed.' }
  }
  return {
    status: 'warn',
    message: 'Content is flagged as AI-generated but no AI disclosure is set.',
    fix: 'Set the AI disclosure in the compose form so readers know how AI was used.'
  }
}

function communityStatus (community, crossPost) {
  const value = asString(community).trim()
  if (!value) {
    if (crossPost) {
      return {
        status: 'warn',
        message: 'Cross-posting is enabled but no community is set.',
        fix: 'Choose a community such as hive-123456, or turn off cross-post.'
      }
    }
    return { status: 'pass', message: 'No community selected; posting to your own blog.' }
  }
  if (!/^hive-\d+$/i.test(value)) {
    return {
      status: 'warn',
      message: `Community "${value}" does not look like a Hive community ID.`,
      fix: 'Use a community ID like hive-123456.'
    }
  }
  return { status: 'pass', message: `Community ${value} is set.` }
}

function buildChecks ({ title, body, excerpt, rawTags, coverImage, links, headings, images, missingAlt, ai, beneficiaries, beneficiariesSum, payout, community, crossPost }) {
  const checks = []
  const titleLength = title.length
  const bodyWords = wordCount(body)

  if (!title) {
    checks.push({
      id: 'title',
      label: 'Title',
      status: 'fail',
      message: 'Add a title before publishing.',
      fix: 'Write a clear title between 20 and 100 characters.'
    })
  } else if (titleLength > MAX_TITLE_CHARS) {
    checks.push({
      id: 'title',
      label: 'Title',
      status: 'fail',
      message: `Title is ${titleLength} characters; Hive allows at most ${MAX_TITLE_CHARS}.`,
      fix: `Shorten the title to ${MAX_TITLE_CHARS} characters or fewer.`
    })
  } else if (titleLength < 20 || titleLength > 100) {
    checks.push({
      id: 'title',
      label: 'Title',
      status: 'warn',
      message: `Title is ${titleLength} characters; 20–100 reads best.`,
      fix: 'Tighten or expand the title to 20–100 characters.'
    })
  } else {
    checks.push({
      id: 'title',
      label: 'Title',
      status: 'pass',
      message: `Title length looks good (${titleLength} characters).`
    })
  }

  if (!body.trim()) {
    checks.push({
      id: 'body',
      label: 'Body',
      status: 'fail',
      message: 'Body is empty.',
      fix: 'Write your post before publishing.'
    })
  } else if (byteLength(body) > MAX_BODY_BYTES) {
    checks.push({
      id: 'body',
      label: 'Body',
      status: 'fail',
      message: `Body is ${byteLength(body)} bytes; Hive allows ${MAX_BODY_BYTES} bytes.`,
      fix: 'Trim the post to fit Hive’s 65,535-byte body limit.'
    })
  } else if (bodyWords < 50) {
    checks.push({
      id: 'body',
      label: 'Body',
      status: 'warn',
      message: `Body is ${bodyWords} words; short posts can feel thin.`,
      fix: 'Add context or details if the post needs more substance.'
    })
  } else {
    checks.push({
      id: 'body',
      label: 'Body',
      status: 'pass',
      message: `Body has ${bodyWords} words (~${readingMinutes(body)} min read).`
    })
  }

  if (!excerpt) {
    checks.push({
      id: 'excerpt',
      label: 'Excerpt / meta description',
      status: 'warn',
      message: 'No excerpt or meta description yet; link previews will use the start of the body.',
      fix: `Use the suggested excerpt or write one under ${DESCRIPTION_MAX} characters.`
    })
  } else if (excerpt.length > DESCRIPTION_MAX) {
    checks.push({
      id: 'excerpt',
      label: 'Excerpt / meta description',
      status: 'warn',
      message: `Excerpt is ${excerpt.length} characters; link previews truncate after ${DESCRIPTION_MAX}.`,
      fix: `Shorten the excerpt to ${DESCRIPTION_MAX} characters or fewer.`
    })
  } else {
    checks.push({
      id: 'excerpt',
      label: 'Excerpt / meta description',
      status: 'pass',
      message: `Excerpt is ${excerpt.length} characters.`
    })
  }

  const invalidTags = rawTags.filter(tag => !isValidTag(tag) || tag !== tag.toLowerCase())
  if (!rawTags.length) {
    checks.push({
      id: 'tags',
      label: 'Tags',
      status: 'warn',
      message: 'No tags yet; add 1–5 tags so readers can find this post.',
      fix: 'Use the suggested tags or add your own lowercase Hive tags.'
    })
  } else if (invalidTags.length) {
    checks.push({
      id: 'tags',
      label: 'Tags',
      status: 'fail',
      message: `${invalidTags.length} tag${invalidTags.length === 1 ? '' : 's'} not valid lowercase Hive tag${invalidTags.length === 1 ? '' : 's'}: ${invalidTags.slice(0, 3).join(', ')}.`,
      fix: 'Use lowercase letters, numbers, hyphens or underscores, starting with a letter or number.'
    })
  } else if (rawTags.length > TAG_LIMIT) {
    checks.push({
      id: 'tags',
      label: 'Tags',
      status: 'warn',
      message: `${rawTags.length} tags; 1–5 is recommended for Hive posts.`,
      fix: 'Trim to five tags so the post stays focused.'
    })
  } else {
    checks.push({
      id: 'tags',
      label: 'Tags',
      status: 'pass',
      message: `Tags are valid and focused (${rawTags.length}).`
    })
  }

  if (!coverImage) {
    checks.push({
      id: 'coverImage',
      label: 'Cover image',
      status: 'pass',
      message: 'No cover image set.'
    })
  } else if (hasUnsafeScheme(coverImage)) {
    checks.push({
      id: 'coverImage',
      label: 'Cover image',
      status: 'fail',
      message: 'Cover image URL uses an unsafe scheme.',
      fix: 'Use an https:// image URL.'
    })
  } else if (!/^https:\/\//i.test(coverImage)) {
    checks.push({
      id: 'coverImage',
      label: 'Cover image',
      status: 'warn',
      message: 'Cover image URL is not https.',
      fix: 'Use an https:// image URL.'
    })
  } else {
    const normalizedCover = normalizeImageUrl(coverImage)
    const matches = images.filter(image => normalizeImageUrl(image.url) === normalizedCover)
    if (!matches.length) {
      checks.push({
        id: 'coverImage',
        label: 'Cover image',
        status: 'warn',
        message: 'Cover image URL is not in the body; compose uses the first body image as the cover.',
        fix: 'Insert the cover image in the body with descriptive alt text.'
      })
    } else if (matches.every(image => isMissingAlt(image.alt))) {
      checks.push({
        id: 'coverImage',
        label: 'Cover image',
        status: 'warn',
        message: 'Cover image in the body is missing alt text.',
        fix: 'Add alt text to the image in the body.'
      })
    } else {
      checks.push({
        id: 'coverImage',
        label: 'Cover image',
        status: 'pass',
        message: 'Cover image is in the body with alt text.'
      })
    }
  }

  const unsafeLinks = links.filter(link => hasUnsafeScheme(link.url))
  const nonHttpsLinks = links.filter(link => !hasUnsafeScheme(link.url) && !/^https:\/\//i.test(link.url))
  if (unsafeLinks.length) {
    checks.push({
      id: 'links',
      label: 'Links',
      status: 'fail',
      message: `Found ${unsafeLinks.length} unsafe link${unsafeLinks.length === 1 ? '' : 's'} using javascript:, data: or vbscript:.`,
      fix: 'Replace unsafe links with https:// URLs.'
    })
  } else if (nonHttpsLinks.length) {
    checks.push({
      id: 'links',
      label: 'Links',
      status: 'warn',
      message: `${nonHttpsLinks.length} link${nonHttpsLinks.length === 1 ? '' : 's'} not using https://.`,
      fix: 'Use https:// URLs for external links.'
    })
  } else if (links.length) {
    checks.push({
      id: 'links',
      label: 'Links',
      status: 'pass',
      message: `All ${links.length} link${links.length === 1 ? '' : 's'} use https://.`
    })
  } else {
    checks.push({
      id: 'links',
      label: 'Links',
      status: 'pass',
      message: 'No links to check.'
    })
  }

  const h1Count = headings.filter(heading => heading.level === 1).length
  if (h1Count > 0) {
    checks.push({
      id: 'headings',
      label: 'Heading structure',
      status: 'warn',
      message: `Body contains ${h1Count} H1 heading${h1Count === 1 ? '' : 's'}; the post title already provides the main heading.`,
      fix: 'Use ## or ### for sections inside the post.'
    })
  } else if (bodyWords >= 150 && headings.length === 0) {
    checks.push({
      id: 'headings',
      label: 'Heading structure',
      status: 'warn',
      message: 'Long post has no section headings.',
      fix: 'Add ## headings to make the post scannable.'
    })
  } else {
    checks.push({
      id: 'headings',
      label: 'Heading structure',
      status: 'pass',
      message: headings.length ? `Found ${headings.length} section heading${headings.length === 1 ? '' : 's'}.` : 'No heading issues found.'
    })
  }

  if (!images.length) {
    checks.push({
      id: 'images',
      label: 'Image alt text',
      status: 'pass',
      message: 'No images in the body.'
    })
  } else if (missingAlt.length) {
    checks.push({
      id: 'images',
      label: 'Image alt text',
      status: 'warn',
      message: `${missingAlt.length} image${missingAlt.length === 1 ? '' : 's'} missing descriptive alt text.`,
      fix: 'Add alt text in Markdown: ![description](url).'
    })
  } else {
    checks.push({
      id: 'images',
      label: 'Image alt text',
      status: 'pass',
      message: `All ${images.length} image${images.length === 1 ? '' : 's'} have alt text.`
    })
  }

  checks.push({
    id: 'aiDisclosure',
    label: 'AI disclosure',
    status: ai.status,
    message: ai.message,
    ...(ai.fix ? { fix: ai.fix } : {})
  })

  const beneficiariesCheck = beneficiaryStatus(beneficiaries, beneficiariesSum)
  checks.push({
    id: 'beneficiaries',
    label: 'Beneficiaries',
    status: beneficiariesCheck.status,
    message: beneficiariesCheck.message,
    ...(beneficiariesCheck.fix ? { fix: beneficiariesCheck.fix } : {})
  })

  const payoutCheck = payoutStatus(payout)
  checks.push({
    id: 'payout',
    label: 'Payout',
    status: payoutCheck.status,
    message: payoutCheck.message,
    ...(payoutCheck.fix ? { fix: payoutCheck.fix } : {})
  })

  const communityCheck = communityStatus(community, crossPost)
  checks.push({
    id: 'community',
    label: 'Community',
    status: communityCheck.status,
    message: communityCheck.message,
    ...(communityCheck.fix ? { fix: communityCheck.fix } : {})
  })

  return checks
}

const CHECK_WEIGHTS = {
  title: 20,
  body: 30,
  excerpt: 10,
  tags: 10,
  coverImage: 5,
  links: 5,
  headings: 5,
  images: 5,
  aiDisclosure: 3,
  beneficiaries: 3,
  payout: 2,
  community: 2
}

function scoreChecks (checks) {
  let earned = 0
  let total = 0
  for (const check of checks) {
    const weight = CHECK_WEIGHTS[check.id] ?? 1
    total += weight
    if (check.status === 'pass') earned += weight
    else if (check.status === 'warn') earned += weight * 0.5
  }
  return total ? Math.round((earned / total) * 100) : 0
}

/**
 * Evaluate a draft and return a non-blocking preflight report.
 *
 * `now` is accepted for callers that want deterministic timestamps; the
 * evaluation itself never depends on the clock.
 */
export function evaluateDraft (rawInput = {}) {
  const input = normalizeInput(rawInput)
  const metadata = asObject(input.metadata)
  const title = asString(input.title).trim()
  const body = asString(input.body)
  const excerpt = readExcerpt(input, metadata)
  const rawTags = readTags(input.tags)
  const coverImage = readCoverImage(input, metadata)
  const community = readCommunity(input, metadata)
  const beneficiaries = readBeneficiaries(input)
  const payout = readPayout(input, metadata)
  const crossPost = input.crossPost === true || metadata.crossPost === true || metadata.cross_post === true

  const images = extractBodyImages(body)
  const missingAlt = images.filter(image => isMissingAlt(image.alt))
  const headings = extractHeadings(body)
  const links = collectLinks(body)
  const hashtags = extractHashtags(body)
  const ai = aiStatus(input, metadata)

  const checks = buildChecks({
    title,
    body,
    excerpt,
    rawTags,
    coverImage,
    links,
    headings,
    images,
    missingAlt,
    ai,
    beneficiaries,
    beneficiariesSum: input.beneficiariesSum,
    payout,
    community,
    crossPost
  })

  const metrics = {
    wordCount: wordCount(body),
    readingMinutes: readingMinutes(body),
    characterCount: Array.from(body).length,
    linkCount: links.filter(link => !link.image).length,
    imageCount: images.length,
    headingCount: headings.length,
    quoteCount: countQuoteLines(body),
    hashtags,
    titleLength: title.length,
    excerptLength: excerpt.length
  }

  const suggestions = []
  const excerptSuggestion = suggestExcerpt(body)
  if (excerptSuggestion) {
    suggestions.push({
      id: 'excerpt',
      label: 'Suggested excerpt',
      value: excerptSuggestion,
      applyPath: 'description'
    })
  }

  const existingTags = normalizeTags(input.tags)
  const suggestedTags = suggestTags(body, title, existingTags)
  if (suggestedTags.length && existingTags.length < TAG_LIMIT) {
    suggestions.push({
      id: 'tags',
      label: 'Suggested tags',
      value: suggestedTags,
      applyPath: 'tags'
    })
  }

  return {
    score: scoreChecks(checks),
    checks,
    metrics,
    suggestions,
    clips: suggestClipStudio(body)
  }
}

function truncateAtWordBoundary (text, maxLength) {
  const value = asString(text).trim()
  const limit = Math.max(1, Math.floor(Number(maxLength) || DESCRIPTION_MAX))
  if (value.length <= limit) return value
  if (limit === 1) return '…'
  const room = limit - 1
  let cut = value.slice(0, room)
  if (/\s/.test(value[room] || '')) return cut.trimEnd() + '…'
  const lastSpace = cut.lastIndexOf(' ')
  if (lastSpace > 0) cut = cut.slice(0, lastSpace)
  cut = cut.replace(/[\s,;:.-]+$/, '')
  return (cut || value.slice(0, room)) + '…'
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

/**
 * Suggest a link-preview excerpt from the first meaningful sentences,
 * respecting the character limit at a word boundary.
 */
export function suggestExcerpt (body, maxLength = DESCRIPTION_MAX) {
  const limit = Math.max(1, Math.floor(Number(maxLength) || DESCRIPTION_MAX))
  const text = markdownToPlainText(body)
  if (!text) return ''
  const sentences = splitSentenceSpans(text)
    .map(span => text.slice(span.start, span.end).trim())
    .filter(sentence => sentence && isMeaningfulSentence(sentence))
  if (!sentences.length) return truncateAtWordBoundary(text, limit)

  let excerpt = ''
  for (const sentence of sentences) {
    const next = excerpt ? `${excerpt} ${sentence}` : sentence
    if (next.length <= limit) {
      excerpt = next
      continue
    }
    if (!excerpt) excerpt = truncateAtWordBoundary(sentence, limit)
    break
  }
  return excerpt.trim()
}

/** Normalize a free-text keyword into a valid lowercase Hive tag. */
export function normalizeSuggestedTag (value) {
  return sanitizeTag(asString(value))
}

function tokenizeForTags (value) {
  return asString(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .match(/[a-z0-9]+/g) || []
}

function tagTokens (value) {
  const tokens = []
  for (const token of tokenizeForTags(value)) {
    if (token.length < 2 || STOPWORDS.has(token)) continue
    const tag = normalizeSuggestedTag(token)
    if (!tag || !isValidTag(tag)) continue
    tokens.push(tag)
  }
  return tokens
}

function bodyKeywordCandidates (body) {
  const text = stripCode(body)
  const tokens = tokenizeForTags(text)
  const stats = new Map()
  tokens.forEach((token, index) => {
    if (token.length < 4 || STOPWORDS.has(token)) return
    const current = stats.get(token)
    if (current) current.count += 1
    else stats.set(token, { token, count: 1, first: index })
  })
  return [...stats.values()]
    .sort((left, right) => right.count - left.count || left.first - right.first)
    .map(item => normalizeSuggestedTag(item.token))
    .filter(Boolean)
}

/**
 * Suggest up to five deterministic lowercase Hive tags from hashtags,
 * headings, title keywords and body frequency, skipping existing tags.
 */
export function suggestTags (body, title = '', existing = []) {
  const existingTags = new Set(normalizeTags(existing))
  const seen = new Set(existingTags)
  const result = []

  function add (candidate) {
    if (!candidate || seen.has(candidate) || result.length >= TAG_LIMIT) return
    if (!isValidTag(candidate)) return
    seen.add(candidate)
    result.push(candidate)
  }

  for (const tag of extractHashtags(body)) add(tag)
  for (const heading of extractHeadings(body)) {
    for (const tag of tagTokens(heading.text)) add(tag)
  }
  for (const tag of tagTokens(title)) add(tag)
  if (result.length < TAG_LIMIT) {
    for (const tag of bodyKeywordCandidates(body)) add(tag)
  }
  return result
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
  const text = asString(body)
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
      if (STAT_RE.test(textValue)) {
        pushUniqueClip(clips, { kind: 'stat', text: textValue, offset })
      } else if (TAKEAWAY_RE.test(textValue)) {
        pushUniqueClip(clips, { kind: 'takeaway', text: textValue, offset })
      } else if (first && wordCount(textValue) >= 4) {
        pushUniqueClip(clips, { kind: 'takeaway', text: textValue, offset })
      }
      first = false
    }
  }

  for (const { raw, offset } of splitLinesWithOffsets(text)) {
    const fenceMatch = raw.match(FENCE_RE)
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

    const headingMatch = raw.match(HEADING_RE)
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

    const quoteMatch = raw.match(QUOTE_RE)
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

    const listMatch = raw.match(LIST_RE)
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

function cloneDraft (draft) {
  const source = asObject(draft)
  const next = { ...source }
  if (Array.isArray(source.tags)) next.tags = [...source.tags]
  if (Array.isArray(source.beneficiaries)) {
    next.beneficiaries = source.beneficiaries.map(item => ({ ...asObject(item) }))
  }
  if (source.rewards && typeof source.rewards === 'object') next.rewards = { ...source.rewards }
  if (source.aiTools && typeof source.aiTools === 'object') next.aiTools = { ...source.aiTools }
  if (source.metadata && typeof source.metadata === 'object') next.metadata = { ...source.metadata }
  return next
}

/**
 * Apply one suggestion to a draft and return a new draft. Never mutates the
 * input draft or its nested arrays/objects.
 */
export function applySuggestion (draft, suggestion) {
  const next = cloneDraft(draft)
  const hint = asObject(suggestion)
  const path = asString(hint.applyPath || hint.id).trim()
  if (!path) return next

  if (path === 'description' || path === 'excerpt') {
    const value = normalizeDescription(hint.value)
    next.description = value
    if (next.metadata && typeof next.metadata === 'object') next.metadata.description = value
    return next
  }

  if (path === 'tags') {
    const existing = normalizeTags(next.tags)
    const additions = normalizeTags(hint.value)
    const merged = []
    const limit = Math.max(existing.length, TAG_LIMIT)
    for (const tag of [...existing, ...additions]) {
      if (merged.includes(tag)) continue
      if (merged.length >= limit) break
      merged.push(tag)
    }
    next.tags = merged
    return next
  }

  if (path === 'title') {
    next.title = asString(hint.value).trim().slice(0, MAX_TITLE_CHARS)
    return next
  }

  if (path === 'body') {
    next.body = asString(hint.value)
    return next
  }

  if (path === 'community') {
    next.community = asString(hint.value).trim()
    return next
  }

  if (path === 'coverImage') {
    next.coverImage = asString(hint.value).trim()
    return next
  }

  if (path === 'payout') {
    next.rewards = { ...(next.rewards && typeof next.rewards === 'object' ? next.rewards : {}), maxAcceptedPayout: asString(hint.value).trim() }
    return next
  }

  return next
}

/**
 * Summarize a draft's preflight state for a page header. This is advisory:
 * a fail status never blocks publishing.
 */
export function buildPublishReadiness ({ draft = {}, now } = {}) {
  const source = asObject(draft)
  const rewards = asObject(source.rewards)
  const evaluation = evaluateDraft({
    title: source.title,
    body: source.body,
    description: source.description,
    excerpt: source.excerpt,
    tags: source.tags,
    community: source.community,
    beneficiaries: source.beneficiaries,
    metadata: source.metadata,
    coverImage: source.coverImage,
    payout: source.payout ?? rewards.maxAcceptedPayout,
    beneficiariesSum: source.beneficiariesSum,
    aiTools: source.aiTools,
    aiDisclosure: source.aiDisclosure,
    crossPost: source.crossPost,
    now
  })

  const counts = { pass: 0, warn: 0, fail: 0 }
  for (const check of evaluation.checks) counts[check.status] = (counts[check.status] || 0) + 1
  const status = counts.fail > 0 ? 'fail' : counts.warn > 0 ? 'warn' : 'pass'

  return {
    ...evaluation,
    status,
    counts
  }
}
