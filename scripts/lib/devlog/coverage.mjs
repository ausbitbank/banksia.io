import { exists, readJson, readText, writeJson, writeText } from './util.mjs'
import { WORK_DIR } from './config.mjs'

// Scopes that never need reader-facing prose on their own.
const INTERNAL_SCOPES = new Set([
  'ci',
  'chore',
  'deps',
  'deploy',
  'devlog',
  'docs',
  'lint',
  'release',
  'test',
  'tests',
  'tooling'
])

// Types that can ship something a reader sees. A docs/test-only commit is
// filtered by its files even if it uses one of these types.
const USER_VISIBLE_TYPES = new Set(['feat', 'fix', 'perf', 'revert', 'security'])
const NON_PRODUCT_PATH = /^(docs\/|tests\/|e2e\/|\.github\/|\.devlog\/|scripts\/devlog|scripts\/publish-devlog)/

// Deliberate vocabulary per feature cluster. Matching is word-boundary based,
// never a bare substring: "post" must not match "poster".
const SYNONYMS = {
  a11y: ['keyboard', 'accessibility', 'accessible', 'screen reader', 'contrast', 'aria'],
  about: ['about', 'build panel', 'recent changes', 'deploy freshness'],
  accounts: ['saved account', 'account switcher', 'saved-account', 'multiple accounts'],
  analytics: ['analytics', 'consent', 'event pipeline', 'operator view'],
  blog: ['blog', 'blogs', 'portfolio', 'card image', 'custom css', 'social card'],
  build: ['build panel', 'deploy freshness', 'running build'],
  communities: ['community', 'communities'],
  compose: ['composer', 'visual mode', 'dictation', 'grammar'],
  composer: ['composer', 'visual mode', 'wysiwyg'],
  dashboard: ['dashboard', 'needs attention', 'getting started', 'content browser'],
  dictation: ['dictation', 'transcribe', 'microphone', 'harness', 'moonshine'],
  entitlements: ['entitlement', 'billing', 'analytics plan', 'domain shadow'],
  governance: ['witness', 'witnesses', 'proposal', 'proposals', 'dhf'],
  home: ['home', 'dashboard', 'first screen'],
  i18n: ['locale', 'locales', 'language', 'languages', 'translation', 'hreflang'],
  images: ['image', 'images', 'photo', 'picture'],
  launch: ['newcomer', 'onboarding', 'settings hub', 'wallet hub', 'launch ux'],
  lightning: ['lightning', 'zap', 'zaps', 'invoice', 'point of sale'],
  magi: ['magi'],
  market: ['market', 'markets', 'trading', 'order', 'chart', 'depth', 'grid'],
  moderation: ['moderation', 'phishing', 'downvote', 'downvotes', 'blocked', 'impersonation', 'safety floor'],
  nodes: ['node', 'nodes', 'rpc', 'failover'],
  platform: ['platform', 'performance', 'reliability', 'seo'],
  post: ['post', 'posts', 'reader', 'reading', 'highlight', 'quote'],
  proposals: ['proposal', 'proposals', 'dhf'],
  pwa: ['pwa', 'install', 'service worker', 'security.txt', 'offline'],
  reader: ['listen', 'voice', 'tts', 'reading', 'follow along'],
  recovery: ['recovery', 'recover', 'owner key', 'trustee', 'key safety'],
  relay: ['relay', 'operator console'],
  search: ['search', 'hivesense'],
  seo: ['sitemap', 'metadata', 'structured data', 'hreflang', 'seo', 'canonical'],
  share: ['wrapped', 'vibe', 'share card', 'profile card'],
  shop: ['shop', 'checkout', 'cart', 'membership recovery'],
  smartlock: ['smartlock', 'webcrypto', 'unlock'],
  theme: ['theme', 'themes', 'skin', 'skins', 'backdrop', 'backdrops'],
  themes: ['theme', 'themes', 'skin', 'skins', 'backdrop', 'backdrops'],
  tips: ['tip', 'tips', 'zap', 'lightning'],
  tts: ['listen', 'voice', 'tts', 'speech', 'follow along'],
  ux: ['newcomer', 'search', 'retry', 'sign-in', 'clearer'],
  vault: ['vault', 'membership', 'member', 'relay'],
  vote: ['vote', 'votes', 'unvote', 'voting'],
  votes: ['vote', 'votes', 'unvote', 'voting'],
  downvote: ['downvote', 'downvotes'],
  downvotes: ['downvote', 'downvotes'],
  wallet: ['wallet', 'delegation', 'balance'],
  witness: ['witness', 'witnesses'],
  wrapped: ['wrapped', 'most-discussed'],
  queue: ['queue', 'signing queue'],
  notifications: ['notification', 'notifications'],
  settings: ['settings', 'preferences']
}

const QUESTION_WORDS = new Set([
  'about', 'after', 'again', 'against', 'allow', 'allows', 'also', 'always', 'apply', 'around',
  'avoid', 'because', 'before', 'being', 'better', 'between', 'build', 'built', 'change', 'changes',
  'check', 'checks', 'clean', 'clear', 'clearer', 'close', 'common', 'correct', 'could', 'cover',
  'current', 'default', 'defaults', 'direct', 'does', 'doing', 'done', 'each', 'earlier', 'empty',
  'ensure', 'enter', 'every', 'exact', 'fail', 'fails', 'fallback', 'first', 'fixed', 'fixes',
  'from', 'full', 'give', 'gives', 'handle', 'handles', 'have', 'here', 'higher', 'instead',
  'into', 'keep', 'keeps', 'known', 'large', 'later', 'less', 'live', 'load', 'local', 'longer',
  'make', 'makes', 'more', 'most', 'move', 'moved', 'much', 'must', 'name', 'near', 'need',
  'needs', 'never', 'next', 'none', 'only', 'open', 'opens', 'other', 'over', 'page', 'pages',
  'part', 'pass', 'passes', 'path', 'place', 'plain', 'please', 'prefer', 'prevent', 'proper',
  'provide', 'read', 'ready', 'real', 'remove', 'render', 'replace', 'report', 'reports', 'reset',
  'right', 'route', 'routes', 'same', 'save', 'saves', 'screen', 'second', 'section', 'sections',
  'see', 'send', 'separate', 'service', 'setting', 'settings', 'show', 'shows', 'simple', 'since',
  'single', 'small', 'some', 'state', 'still', 'stop', 'store', 'store', 'support', 'sure', 'take',
  'than', 'that', 'their', 'them', 'then', 'there', 'these', 'they', 'thing', 'this', 'those',
  'through', 'time', 'title', 'today', 'tool', 'tools', 'true', 'turn', 'under', 'update',
  'updates', 'used', 'user', 'users', 'using', 'value', 'values', 'view', 'visible', 'wait',
  'want', 'warn', 'warning', 'warnings', 'when', 'where', 'which', 'while', 'with', 'without',
  'work', 'works', 'write', 'writes', 'your', 'zero'
])

function escapeRegex (value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function wordRegex (word) {
  const escaped = escapeRegex(word.toLowerCase())
  if (/^[a-z0-9-]+$/.test(word) && word.length >= 4) {
    return new RegExp(`\\b${escaped}(?:s|es|ed|ing)?\\b`, 'i')
  }
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i')
}

function matches (text, word) {
  if (!word) return false
  return wordRegex(String(word)).test(text)
}

function wordsForScope (scope) {
  return SYNONYMS[scope] || (scope && scope !== 'other' ? [scope] : [])
}

function keywordsFor (commit) {
  const words = []
  const description = String(commit.description || commit.subject || '')
  for (const token of description.toLowerCase().split(/[^a-z0-9]+/)) {
    if (token.length < 4) continue
    if (QUESTION_WORDS.has(token)) continue
    if (!words.includes(token)) words.push(token)
  }
  if (!words.length) {
    for (const token of String(commit.subject || '').toLowerCase().split(/[^a-z0-9]+/)) {
      if (token.length >= 4 && !QUESTION_WORDS.has(token) && !words.includes(token)) words.push(token)
    }
  }
  return words
}

function isProductCommit (commit) {
  if (INTERNAL_SCOPES.has(commit.scope)) return false
  if (!USER_VISIBLE_TYPES.has(commit.type)) return false
  const files = Array.isArray(commit.files) ? commit.files : []
  if (files.length && files.every(file => NON_PRODUCT_PATH.test(file))) return false
  return true
}

function refEvidence (commit, post) {
  const refs = []
  if (commit.short && post.includes(commit.short)) refs.push(commit.short)
  const hash = commit.hash || ''
  if (hash && post.toLowerCase().includes(hash.toLowerCase())) refs.push(hash.slice(0, 12))
  for (const issue of commit.issues || []) {
    const regex = new RegExp(`#${issue}\\b`)
    if (regex.test(post)) refs.push(`#${issue}`)
  }
  for (const doc of commit.docs || []) {
    if (new RegExp(`\\b${escapeRegex(doc)}\\b`, 'i').test(post)) refs.push(doc)
  }
  return refs
}

function evidenceFor (commit, post, paragraphs) {
  const refs = refEvidence(commit, post)
  if (refs.length) return { covered: true, evidence: `references ${refs.slice(0, 3).join(', ')}` }

  const scopeWords = wordsForScope(commit.scope)
  const keywords = keywordsFor(commit)
  const scopeMatches = scopeWords.filter(word => matches(post, word))
  const keywordMatches = keywords.filter(word => matches(post, word))

  if (commit.scope && commit.scope !== 'other' && scopeWords.length) {
    // Every commit must contribute at least one word of its own description;
    // a scope mention alone does not validate every commit inside the scope.
    if (scopeMatches.length && keywordMatches.length) {
      return { covered: true, evidence: `mentions ${scopeMatches[0]} + ${keywordMatches.slice(0, 2).join(', ')}` }
    }
    // A description with no distinctive keywords (e.g. "fix typo") only needs
    // the scope word somewhere in a paragraph near a generic change verb.
    if (!keywords.length && scopeMatches.length) {
      return { covered: true, evidence: `mentions ${scopeMatches[0]}` }
    }
  } else {
    const needed = Math.min(2, keywords.length)
    if (needed && keywordMatches.length >= needed) {
      return { covered: true, evidence: `mentions ${keywordMatches.slice(0, 3).join(', ')}` }
    }
  }

  // A sentence-level match can still prove a small fix was acknowledged in
  // Also shipped even if the scope vocabulary is missing.
  if (keywords.length) {
    const wanted = Math.min(2, keywords.length)
    for (const paragraph of paragraphs) {
      const hits = keywords.filter(word => matches(paragraph, word))
      if (hits.length >= wanted) return { covered: true, evidence: `paragraph mentions ${hits.slice(0, 3).join(', ')}` }
    }
  }
  return { covered: false, evidence: '' }
}

function loadSkips (slug, skipList, explicitFile) {
  const skip = new Map()
  const filePath = explicitFile || `${WORK_DIR}/${slug}/coverage-skip.json`
  const stored = readJson(filePath, null)
  if (Array.isArray(stored)) {
    for (const item of stored) {
      if (item && item.key && item.reason) skip.set(String(item.key), String(item.reason).trim())
    }
  } else if (stored && typeof stored === 'object') {
    for (const [key, reason] of Object.entries(stored)) {
      if (typeof reason === 'string' && reason.trim()) skip.set(String(key), reason.trim())
    }
  }
  for (const raw of skipList || []) {
    const entry = String(raw || '').trim()
    if (!entry) continue
    const split = entry.indexOf('=')
    if (split !== -1) {
      const key = entry.slice(0, split).trim()
      const reason = entry.slice(split + 1).trim()
      if (!key || !reason) throw new Error(`Skip "${entry}" needs a reason: --skip <scope|hash|#pr>=<why>`)
      skip.set(key, reason)
    } else if (skip.has(entry)) {
      // Reason already recorded in coverage-skip.json.
    } else {
      throw new Error(`Skip "${entry}" has no reason. Add it to ${filePath} as {"${entry}":"why..."} or pass --skip "${entry}=why..."`)
    }
  }
  return { skip, filePath }
}

function skipReasonFor (commit, skip) {
  const keys = [commit.scope && commit.scope !== 'other' ? commit.scope : '', commit.short || '', commit.hash || '']
  if (commit.scope && commit.scope !== 'other') keys.push(`scope:${commit.scope}`)
  for (const issue of commit.issues || []) keys.push(`#${issue}`)
  for (const key of keys) {
    if (key && skip.has(key)) return skip.get(key)
  }
  return ''
}

export function auditCoverage ({ slug, postPath, contextPath, strict = false, skip = [], skipFile, write = true, quiet = false } = {}) {
  const resolvedSlug = slug || ''
  const postFile = postPath || `docs/blog/${resolvedSlug}.md`
  const contextFile = contextPath || `${WORK_DIR}/${resolvedSlug}/context.json`
  if (!resolvedSlug) throw new Error('Pass --slug <slug>')
  if (!exists(postFile)) throw new Error(`No such post: ${postFile}`)
  if (!exists(contextFile)) throw new Error(`No such context: ${contextFile}`)

  const post = readText(postFile)
  const context = readJson(contextFile, {})
  const { skip: skipMap, filePath: skipFilePath } = loadSkips(resolvedSlug, skip, skipFile)
  const commits = Array.isArray(context.commits) ? context.commits : []
  const paragraphs = post.split(/\n\s*\n/).map(paragraph => paragraph.trim()).filter(Boolean)

  const units = []
  const seen = new Set()
  for (const commit of commits) {
    if (!isProductCommit(commit)) continue
    const key = commit.hash || commit.short || commit.subject
    if (seen.has(key)) continue
    seen.add(key)
    const reason = skipReasonFor(commit, skipMap)
    const evidence = reason ? { covered: true, evidence: `skipped: ${reason}` } : evidenceFor(commit, post, paragraphs)
    units.push({
      key: commit.short || commit.hash || commit.subject,
      hash: commit.hash || '',
      short: commit.short || String(commit.hash || '').slice(0, 7),
      type: commit.type || 'other',
      scope: commit.scope || 'other',
      subject: commit.subject || '',
      issues: commit.issues || [],
      skipped: Boolean(reason),
      skipReason: reason,
      covered: evidence.covered,
      evidence: evidence.evidence,
      keywords: keywordsFor(commit)
    })
  }

  const coveredUnits = units.filter(unit => unit.covered)
  const gaps = units.filter(unit => !unit.covered)
  const byScope = new Map()
  for (const unit of units) {
    if (!byScope.has(unit.scope)) byScope.set(unit.scope, { scope: unit.scope, total: 0, covered: 0, gaps: [] })
    const row = byScope.get(unit.scope)
    row.total += 1
    if (unit.covered) row.covered += 1
    else row.gaps.push(unit)
  }
  const rows = [...byScope.values()].sort((a, b) => a.scope.localeCompare(b.scope))

  if (!quiet) {
    console.log(`Coverage audit — ${resolvedSlug}`)
    console.log(`  post     ${postFile}`)
    console.log(`  context  ${contextFile}`)
    console.log('')
    for (const row of rows) {
      const mark = row.gaps.length ? '✗' : '✓'
      console.log(`  ${mark} ${row.scope.padEnd(14)} ${String(row.covered).padStart(2)}/${String(row.total).padStart(2)} changes covered`)
      for (const gap of row.gaps.slice(0, 5)) console.log(`      ${gap.short} ${gap.type}: ${gap.subject}`)
      if (row.gaps.length > 5) console.log(`      … ${row.gaps.length - 5} more`)
    }
    console.log('')
    console.log(`  ${coveredUnits.length}/${units.length} user-visible changes covered; ${gaps.length} gap${gaps.length === 1 ? '' : 's'}.`)
    if (skipMap.size) console.log(`  skipped  ${[...skipMap.entries()].map(([key, reason]) => `${key} (${reason})`).join('; ')}`)
  }

  const checklist = [
    `# Coverage checklist — ${resolvedSlug}`,
    '',
    `Post: \`${postFile}\``,
    `Context: \`${contextFile}\``,
    '',
    ...rows.flatMap(row => [
      `## ${row.scope} — ${row.covered}/${row.total} covered`,
      '',
      ...units.filter(unit => unit.scope === row.scope).flatMap(unit => [
        `- [${unit.covered ? 'x' : ' '}] \`${unit.short}\` ${unit.subject}`,
        `  - type:${unit.type}${unit.evidence ? ` · ${unit.evidence}` : ''}`,
        ...(unit.keywords.length ? [`  - keywords: ${unit.keywords.join(', ')}`] : [])
      ]),
      ''
    ])
  ]
  const checklistPath = `${WORK_DIR}/${resolvedSlug}/coverage.md`
  const jsonPath = `${WORK_DIR}/${resolvedSlug}/coverage.json`
  if (write) {
    writeText(checklistPath, checklist.join('\n'))
    writeJson(jsonPath, {
      slug: resolvedSlug,
      generatedAt: new Date().toISOString(),
      post: postFile,
      total: units.length,
      covered: coveredUnits.length,
      gaps: gaps.length,
      units,
      rows
    })
  }
  if (write && !quiet) {
    console.log(`  checklist ${checklistPath}`)
    console.log(`  data      ${jsonPath}`)
  }
  if (write && skipMap.size && !exists(skipFilePath)) {
    // Nothing to write; skip reasons may have come from inline --skip key=why.
  }

  if (gaps.length && strict) {
    const names = gaps.slice(0, 8).map(unit => `${unit.short} ${unit.subject}`).join('; ')
    const more = gaps.length > 8 ? ` (+${gaps.length - 8} more)` : ''
    throw new Error(`Coverage gaps: ${names}${more}. Add each change to a section or Also shipped, or skip it with a written reason.`)
  }
  return { units, rows, gaps, checklistPath, jsonPath, covered: coveredUnits.length, total: units.length }
}
