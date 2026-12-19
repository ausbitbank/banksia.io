import { listFiles, readText, truncate } from './util.mjs'
import { readPublishedPosts } from './history.mjs'

// Headings that recur by design and must never count as a repeated feature.
const GENERIC_HEADINGS = new Set([
  'also shipped',
  'thanks',
  'the long tail',
  'what\'s next',
  'whats next',
  'this week\'s poll',
  'this weeks poll',
  'what should we build next',
  'whats next',
  'how to get there',
  'the short version',
  'limits and status',
  'why it works this way',
  'what it does',
  'walkthrough',
  'under the hood',
  'try it and tell us'
])

const STOP_WORDS = new Set([
  'about', 'after', 'again', 'against', 'also', 'among', 'another', 'around', 'because', 'before',
  'being', 'below', 'between', 'both', 'build', 'built', 'could', 'does', 'doing', 'done', 'down',
  'during', 'each', 'either', 'every', 'from', 'further', 'have', 'having', 'here', 'herself',
  'himself', 'into', 'itself', 'just', 'know', 'less', 'like', 'made', 'make', 'many', 'might',
  'more', 'most', 'much', 'must', 'myself', 'need', 'neither', 'never', 'next', 'none', 'now',
  'off', 'once', 'only', 'other', 'others', 'ourselves', 'over', 'same', 'shall', 'should',
  'since', 'some', 'still', 'such', 'than', 'that', 'their', 'theirs', 'them', 'themselves',
  'then', 'there', 'these', 'they', 'thing', 'things', 'this', 'those', 'through', 'under',
  'until', 'very', 'want', 'were', 'what', 'when', 'where', 'which', 'while', 'with', 'within',
  'without', 'would', 'your', 'yours', 'yourself', 'yourselves', 'you', 'use', 'using', 'used',
  'new', 'now', 'one', 'two', 'three', 'youre', 'youll', 'well', 'get', 'gets', 'got', 'keep',
  'keeps', 'see', 'show', 'shows', 'open', 'page', 'pages', 'work', 'works', 'working', 'way',
  'ways', 'first', 'last', 'part', 'per', 'via', 'can', 'could', 'may', 'will', 'yes', 'not',
  'all', 'any', 'are', 'but', 'for', 'had', 'has', 'her', 'him', 'his', 'how', 'its', 'let',
  'our', 'out', 'own', 'put', 'run', 'say', 'she', 'too', 'who', 'why', 'yet', 'hive', 'banksia'
])

const SHINGLE_SIZE = 5
const MIN_SHARED = 10
const DEFAULT_THRESHOLD = 0.32

function tokens (text) {
  return String(text || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' $1 ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, ' $1 ')
    .replace(/[^a-z0-9']+/g, ' ')
    .split(/\s+/)
    .map(word => word.replace(/^'+|'+$/g, ''))
    .filter(word => word.length >= 3 && !STOP_WORDS.has(word))
}

export function shingles (text) {
  const words = tokens(text)
  const set = new Set()
  for (let i = 0; i <= words.length - SHINGLE_SIZE; i++) {
    set.add(words.slice(i, i + SHINGLE_SIZE).join(' '))
  }
  return set
}

export function overlapScore (a, b) {
  if (!a.size || !b.size) return { score: 0, shared: 0 }
  let shared = 0
  const [small, large] = a.size <= b.size ? [a, b] : [b, a]
  for (const item of small) if (large.has(item)) shared += 1
  return { score: shared / small.size, shared }
}

function normalizeHeading (value) {
  return String(value || '')
    .replace(/[*_`]/g, '')
    .replace(/[^\w\s']/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function splitSections (text) {
  const source = String(text || '').replace(/\r\n/g, '\n')
  const lines = source.split('\n')
  const title = []
  const sections = []
  let current = { heading: '', generic: true, lines: [] }

  for (const line of lines) {
    const h2 = /^##\s+(.+?)\s*#*\s*$/.exec(line)
    if (h2) {
      if (current.lines.some(item => item.trim())) sections.push(current)
      const heading = h2[1].trim()
      current = {
        heading,
        normalized: normalizeHeading(heading),
        generic: GENERIC_HEADINGS.has(normalizeHeading(heading)),
        lines: []
      }
    } else {
      current.lines.push(line)
      if (!sections.length && !current.heading) title.push(line)
    }
  }
  if (current.lines.some(item => item.trim())) sections.push(current)
  return {
    title: title.join('\n'),
    sections: sections.map(section => ({
      heading: section.heading || '',
      normalized: section.normalized || normalizeHeading(section.heading),
      generic: Boolean(section.generic),
      body: section.lines.join('\n')
    }))
  }
}

function dateFromSlug (slug) {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(slug || ''))
  return match ? match[1] : ''
}

function priorPosts (slug) {
  const ledger = new Map(readPublishedPosts().map(post => [post.slug, post]))
  return listFiles('docs/blog', item => item.endsWith('.md'))
    .map(path => {
      const priorSlug = path.split('/').pop().replace(/\.md$/, '')
      if (priorSlug === slug) return null
      const text = readText(path)
      // Unfinished drafts left in docs/blog are not published posts.
      if (!text || /<!--\s*DEVLOG:/.test(text)) return null
      const heading = ((text.match(/^#\s+(.+)$/m) || [])[1] || '').trim()
      const entry = ledger.get(priorSlug)
      return {
        path,
        post: {
          slug: priorSlug,
          title: entry?.title || heading || priorSlug,
          publishedAt: entry?.publishedAt || dateFromSlug(priorSlug),
          type: entry?.type || (priorSlug.startsWith('tour-') ? 'tour' : 'devlog'),
          range: entry?.range || null
        }
      }
    })
    .filter(Boolean)
}

function normalizeVisual (value) {
  return String(value || '')
    .replace(/[*_`]/g, '')
    .replace(/[^\w\s']/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function extractVisuals (text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n')
  const visuals = []
  for (let i = 0; i < lines.length; i++) {
    const match = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\s*$/.exec(lines[i].trim())
    if (!match) continue
    let caption = ''
    for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
      const line = lines[j].trim()
      if (!line) continue
      const captionMatch = /^(?:\*([^*]+)\*|_([^_]+)_)$/.exec(line)
      if (captionMatch) caption = (captionMatch[1] || captionMatch[2] || '').trim()
      break
    }
    visuals.push({ alt: match[1].trim(), caption, url: match[2].trim() })
  }
  return visuals
}

function visualMatch (a, b) {
  if (!a || !b) return { score: 0, shared: 0 }
  if (a === b) return { score: 1, shared: 0 }
  return overlapScore(shingles(a), shingles(b))
}

function alsoShippedEntries (text) {
  const match = /\*\*Also shipped\*\*\s*\n([\s\S]*?)(?=\n(?:---|\*\*Thanks\*\*|##\s)|$)/i.exec(String(text || ''))
  if (!match) return []
  return match[1]
    .split('\n')
    .map(line => /^\s*[-*]\s+\*\*([^*]+)\*\*/.exec(line))
    .filter(Boolean)
    .map(item => item[1].trim())
}

export function findRepeats ({ slug, text, context, threshold = DEFAULT_THRESHOLD, minShared = MIN_SHARED } = {}) {
  const findings = []
  if (!text) return findings
  const current = splitSections(text)
  const currentTitle = normalizeHeading((text.match(/^#\s+(.+)$/m) || [])[1] || '')
  const titleTokens = shingles(current.title || text.slice(0, 400))
  const prior = priorPosts(slug)
  const currentVisuals = extractVisuals(text)
  const currentAlsoShipped = alsoShippedEntries(text)

  for (const { post, path } of prior) {
    const priorText = readText(path)
    if (!priorText) continue
    const published = splitSections(priorText)
    const priorHeading = normalizeHeading((priorText.match(/^#\s+(.+)$/m) || [])[1] || '')
    if (currentTitle && priorHeading && currentTitle === priorHeading) {
      findings.push({
        kind: 'title',
        score: 1,
        previousSlug: post.slug,
        previousTitle: post.title || priorHeading,
        message: `Title matches the published post "${post.title || post.slug}" (${post.publishedAt || 'published'})`
      })
    }
    if (titleTokens.size) {
      const priorTitleTokens = shingles(published.title || priorText.slice(0, 400))
      const titleOverlap = overlapScore(titleTokens, priorTitleTokens)
      if (titleOverlap.score >= 0.55 && titleOverlap.shared >= 4) {
        findings.push({
          kind: 'title-overlap',
          score: titleOverlap.score,
          previousSlug: post.slug,
          previousTitle: post.title || post.slug,
          message: `Title wording overlaps "${post.title || post.slug}" (${Math.round(titleOverlap.score * 100)}% of title phrases)`
        })
      }
    }

    const priorHeadings = new Set(published.sections.filter(section => !section.generic).map(section => section.normalized))
    const priorFeatureNames = [priorHeading, ...priorHeadings].filter(name => name && !GENERIC_HEADINGS.has(name) && name.length >= 12)
    const priorShingles = published.sections
      .filter(section => !section.generic)
      .map(section => ({ ...section, shingles: shingles(section.body) }))
    const priorVisuals = extractVisuals(priorText)

    for (const entry of currentAlsoShipped) {
      const normalized = normalizeHeading(entry)
      const match = priorFeatureNames.find(name => normalized === name || (name.length >= 15 && normalized.includes(name)))
      if (match) {
        findings.push({
          kind: 'also-shipped',
          section: 'Also shipped',
          score: 1,
          previousSlug: post.slug,
          previousTitle: post.title || post.slug,
          message: `Also shipped entry "${entry}" repeats a feature already published in "${post.title || post.slug}" (${post.publishedAt || 'published'}) — link the earlier post or state only what is new`
        })
      }
    }

    for (const visual of currentVisuals) {
      let best = null
      for (const priorVisual of priorVisuals) {
        for (const field of ['alt', 'caption']) {
          const currentValue = normalizeVisual(visual[field])
          if (currentValue.length < 20) continue
          const priorValue = normalizeVisual(priorVisual[field])
          if (!priorValue) continue
          const match = visualMatch(currentValue, priorValue)
          if ((match.score === 1 || (match.shared >= 5 && match.score >= 0.72)) && (!best || match.score > best.score)) {
            best = { ...match, field, value: visual[field] }
          }
        }
      }
      if (best) {
        findings.push({
          kind: 'visual',
          score: best.score,
          previousSlug: post.slug,
          previousTitle: post.title || post.slug,
          message: `Screenshot ${best.field === 'alt' ? 'alt text' : 'caption'} repeats wording from "${post.title || post.slug}" (${post.publishedAt || 'published'}): "${truncate(best.value, 80)}" — link the earlier post and show only the new delta`
        })
      }
    }

    for (const section of current.sections) {
      if (section.generic || !section.heading) continue
      if (priorHeadings.has(section.normalized)) {
        findings.push({
          kind: 'heading',
          section: section.heading,
          score: 1,
          previousSlug: post.slug,
          previousTitle: post.title || post.slug,
          message: `Section "${section.heading}" repeats a section title already published in "${post.title || post.slug}" (${post.publishedAt || 'published'})`
        })
      } else if (priorHeading && !GENERIC_HEADINGS.has(priorHeading) && section.normalized === priorHeading) {
        findings.push({
          kind: 'heading',
          section: section.heading,
          score: 1,
          previousSlug: post.slug,
          previousTitle: post.title || post.slug,
          message: `Section "${section.heading}" repeats the published post title of "${post.title || post.slug}" (${post.publishedAt || 'published'})`
        })
      }
      const sectionShingles = shingles(section.body)
      if (sectionShingles.size < minShared) continue
      let best = null
      for (const priorSection of priorShingles) {
        if (priorSection.shingles.size < minShared) continue
        const match = overlapScore(sectionShingles, priorSection.shingles)
        if (match.shared >= minShared && match.score >= threshold && (!best || match.score > best.score)) {
          best = { ...match, heading: priorSection.heading }
        }
      }
      if (best) {
        findings.push({
          kind: 'section',
          section: section.heading,
          score: best.score,
          shared: best.shared,
          previousSlug: post.slug,
          previousTitle: post.title || post.slug,
          message: `Section "${section.heading}" reuses ${Math.round(best.score * 100)}% of the phrasing from "${best.heading}" in "${post.title || post.slug}" (${post.publishedAt || 'published'}) — link the earlier post and write only the new delta`
        })
      }
    }
  }

  if (context?.range) {
    const start = context.range.sinceDate
    const end = context.range.untilDate
    if (start && end) {
      for (const { post } of prior) {
        const previousStart = post.range?.sinceDate
        const previousEnd = post.range?.untilDate || post.publishedAt
        if (!previousStart && !previousEnd) continue
        if (previousStart && start <= previousStart && end >= previousStart) {
          findings.push({
            kind: 'range-overlap',
            score: 1,
            previousSlug: post.slug,
            previousTitle: post.title || post.slug,
            message: `Commit range ${start}..${end} overlaps "${post.title || post.slug}" (${previousStart || '?'}..${previousEnd || '?'}). Do not re-publish the same window.`
          })
        } else if (!previousStart && previousEnd && start <= previousEnd && post.range?.head) {
          findings.push({
            kind: 'range-overlap',
            score: 1,
            previousSlug: post.slug,
            previousTitle: post.title || post.slug,
            message: `Commit range starts ${start}, on or before the published post "${post.title || post.slug}" (${previousEnd}). Use the last devlog-* tag or --from to avoid repeating work.`
          })
        }
      }
    }
  }

  const seen = new Set()
  return findings
    .filter(finding => {
      const key = [finding.kind, finding.section || '', finding.previousSlug || ''].join('|')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => (b.score || 0) - (a.score || 0))
}

export function repeatErrors (findings) {
  return findings.map(finding => finding.message)
}
