import { exists, readJson, readText, writeText } from './util.mjs'

// Feature scopes that are internal to the build and should not force prose.
const INTERNAL_SCOPES = new Set([
  'ci',
  'chore',
  'deploy',
  'devlog',
  'docs',
  'release',
  'test'
])

// The point of this check is not perfect NLP. It is a deliberate list of the
// words a reader-facing post is expected to use for each feature cluster. If a
// new scope appears and is not in this map, the scope itself is used.
const SYNONYMS = {
  a11y: ['keyboard', 'accessib', 'screen reader', 'contrast', 'aria'],
  about: ['about', 'build panel', 'recent changes', 'deploy freshness'],
  accounts: ['saved account', 'account switcher', 'saved-account', 'multiple accounts'],
  analytics: ['analytics', 'consent', 'event pipeline', 'operator view'],
  blog: ['blog', 'portfolio', 'card image', 'custom css', 'social card'],
  build: ['build panel', 'deploy freshness', 'running build'],
  communities: ['communit'],
  compose: ['composer', 'visual mode', 'dictation', 'grammar'],
  composer: ['composer', 'visual mode', 'wysiwyg'],
  dashboard: ['dashboard', 'needs attention', 'getting started', 'content browser'],
  dictation: ['dictation', 'transcribe', 'microphone', 'harness', 'moonshine'],
  entitlements: ['entitlement', 'billing', 'analytics plan', 'domain shadow'],
  governance: ['witness', 'proposal', 'dhf'],
  home: ['home', 'dashboard', 'first screen'],
  i18n: ['locale', 'language', 'translation', 'i18n', 'hreflang'],
  images: ['image', 'photo', 'picture'],
  launch: ['newcomer', 'onboarding', 'settings hub', 'wallet hub', 'launch ux'],
  lightning: ['lightning', 'zap', 'invoice', 'point of sale'],
  magi: ['magi'],
  market: ['market', 'trading', 'order', 'chart', 'depth', 'grid'],
  moderation: ['moderation', 'phishing', 'downvote', 'blocked', 'impersonation'],
  nodes: ['node', 'rpc', 'failover'],
  platform: ['platform', 'performance', 'reliability', 'seo'],
  post: ['post', 'reader', 'reading', 'highlight', 'quote'],
  proposals: ['proposal', 'dhf'],
  pwa: ['pwa', 'install', 'service worker', 'security.txt', 'offline'],
  reader: ['listen', 'voice', 'tts', 'reading', 'follow along'],
  recovery: ['recovery', 'recover', 'owner key', 'trustee', 'key safety'],
  relay: ['relay', 'operator console'],
  search: ['search', 'hivesense'],
  seo: ['sitemap', 'metadata', 'structured data', 'hreflang', 'seo', 'canonical'],
  share: ['wrapped', 'vibe', 'share card', 'profile card'],
  shop: ['shop', 'checkout', 'cart', 'membership recovery'],
  smartlock: ['smartlock', 'webcrypto', 'unlock'],
  theme: ['theme', 'skin'],
  tips: ['tip', 'zap', 'lightning'],
  tts: ['listen', 'voice', 'tts', 'speech', 'follow along'],
  ux: ['newcomer', 'search', 'retry', 'sign-in', 'clearer'],
  vault: ['vault', 'membership', 'member', 'relay'],
  wallet: ['wallet', 'delegation', 'balance'],
  witness: ['witness'],
  wrapped: ['wrapped', 'most-discussed']
}

function wordsFor (scope, subject) {
  if (SYNONYMS[scope]) return SYNONYMS[scope]
  const cleaned = String(subject || '')
    .replace(/^feat(?:\([^)]*\))?:\s*/i, '')
    .split(/[^a-z0-9]+/i)
    .map(word => word.toLowerCase())
    .filter(word => word.length >= 5 && !['added', 'build', 'support', 'using'].includes(word))
  return cleaned.length ? cleaned : [scope]
}

function mentions (text, words) {
  const haystack = String(text || '').toLowerCase()
  return words.some(word => haystack.includes(String(word).toLowerCase()))
}

export function auditCoverage ({ slug, postPath, contextPath, strict = false, skip = [] } = {}) {
  const resolvedSlug = slug || ''
  const postFile = postPath || `docs/blog/${resolvedSlug}.md`
  const contextFile = contextPath || `.devlog/${resolvedSlug}/context.json`
  if (!resolvedSlug) throw new Error('Pass --slug <slug>')
  if (!exists(postFile)) throw new Error(`No such post: ${postFile}`)
  if (!exists(contextFile)) throw new Error(`No such context: ${contextFile}`)

  const post = readText(postFile)
  const context = readJson(contextFile, {})
  const skipSet = new Set(skip.map(scope => String(scope).trim()).filter(Boolean))
  const commits = Array.isArray(context.commits) ? context.commits : []
  const groups = new Map()
  const seen = new Set()

  for (const commit of commits) {
    if (commit.type !== 'feat' && !/^feat(?:\(|:)/i.test(commit.subject || '')) continue
    const scope = String(commit.scope || '').trim() || 'other'
    if (INTERNAL_SCOPES.has(scope) || skipSet.has(scope)) continue
    const key = commit.hash || commit.short || commit.subject
    if (seen.has(key)) continue
    seen.add(key)
    if (!groups.has(scope)) groups.set(scope, { scope, commits: [] })
    groups.get(scope).commits.push(commit)
  }

  const rows = [...groups.values()]
    .sort((a, b) => a.scope.localeCompare(b.scope))
    .map(group => ({
      ...group,
      covered: group.commits.some(commit => mentions(post, wordsFor(group.scope, commit.subject)))
    }))
  const gaps = rows.filter(row => !row.covered)

  console.log(`Coverage audit — ${resolvedSlug}`)
  console.log(`  post     ${postFile}`)
  console.log(`  context  ${contextFile}`)
  console.log('')
  for (const row of rows) {
    const mark = row.covered ? '✓' : '✗'
    console.log(`  ${mark} ${row.scope.padEnd(14)} ${String(row.commits.length).padStart(2)} commit${row.commits.length === 1 ? '' : 's'}`)
    if (!row.covered) {
      for (const commit of row.commits.slice(0, 4)) console.log(`      ${commit.short || ''} ${commit.subject}`)
      if (row.commits.length > 4) console.log(`      … ${row.commits.length - 4} more`)
    }
  }
  console.log('')
  console.log(`  ${rows.length - gaps.length}/${rows.length} feature scopes covered; ${gaps.length} gap${gaps.length === 1 ? '' : 's'}.`)
  if (skipSet.size) console.log(`  skipped  ${[...skipSet].join(', ')}`)

  const checklist = [
    `# Coverage checklist — ${resolvedSlug}`,
    '',
    `Post: \`${postFile}\``,
    `Context: \`${contextFile}\``,
    ...(skipSet.size ? ['', `Skipped by request: ${[...skipSet].join(', ')}`] : []),
    '',
    ...rows.flatMap(row => [
      `- [${row.covered ? 'x' : ' '}] **${row.scope}** — ${row.commits.length} feat commit${row.commits.length === 1 ? '' : 's'}`,
      ...row.commits.map(commit => `  - \`${commit.short || ''}\` ${commit.subject}`)
    ]),
    ''
  ]
  const checklistPath = `.devlog/${resolvedSlug}/coverage.md`
  writeText(checklistPath, checklist.join('\n'))
  console.log(`  checklist ${checklistPath}`)

  if (gaps.length && strict) {
    throw new Error(`Coverage gaps: ${gaps.map(row => row.scope).join(', ')}. Add them to a section or Also shipped, or pass --skip for an intentional omission.`)
  }
  return { rows, gaps, checklistPath }
}
