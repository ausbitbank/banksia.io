import { existsSync } from 'node:fs'
import { latestPublishedPost, publishedPostsNewestFirst } from './history.mjs'
import {
  BLOG_DIR,
  BLOB_BASE,
  DEFAULTS,
  DESCRIPTION_MAX,
  OWNER,
  POLL_SECTION_TITLE,
  REPO,
  SECTIONS,
  SHOT_RECIPES,
  SURFACES,
  TAG_DEFAULTS,
  WORK_DIR
} from './config.mjs'
import { makePoll } from './poll.mjs'
import {
  ensureDir,
  formatBytes,
  git,
  gitMaybe,
  hasCommand,
  listFiles,
  parseDayEnd,
  parseDayStart,
  readJson,
  readText,
  run,
  slugify,
  sortBy,
  truncate,
  unique,
  writeJson,
  writeText
} from './util.mjs'

const SCOPE_TO_SURFACE = {
  wrapped: 'wrapped',
  theme: 'theme',
  themes: 'theme',
  vote: 'moderation',
  votes: 'moderation',
  downvote: 'moderation',
  downvotes: 'moderation',
  dashboard: 'home',
  home: 'home',
  post: 'post',
  comments: 'post',
  media: 'post',
  compose: 'compose',
  drafts: 'compose',
  search: 'search',
  communities: 'communities',
  community: 'communities',
  account: 'account',
  wallet: 'wallet',
  connections: 'connections',
  delegations: 'delegations',
  witness: 'witnesses',
  witnesses: 'witnesses',
  proposals: 'proposals',
  governance: 'witnesses',
  nodes: 'nodes',
  health: 'nodes',
  magi: 'magi',
  market: 'markets',
  markets: 'markets',
  hbd: 'markets',
  lightning: 'lightning',
  block: 'blocks',
  blocks: 'blocks',
  tx: 'blocks',
  transactions: 'blocks',
  perf: 'platform',
  performance: 'platform',
  seo: 'platform',
  a11y: 'platform',
  runtime: 'platform',
  resilience: 'platform',
  deploy: 'platform',
  meta: 'platform',
  metadata: 'platform',
  pwa: 'platform',
  test: 'platform',
  tests: 'platform',
  hardening: 'platform',
  ui: 'platform',
  login: 'platform',
  queue: 'platform',
  notifications: 'platform',
  settings: 'platform'
}

export const SURFACE_TAGS = {
  wrapped: 'wrapped',
  home: 'dashboard',
  front: 'feeds',
  theme: 'themes',
  post: 'writing',
  compose: 'writing',
  search: 'search',
  communities: 'communities',
  account: 'account',
  join: 'onboarding',
  moderation: 'moderation',
  blog: 'blog',
  shop: 'shop',
  vault: 'vault',
  'relay-operator': 'vault',
  domains: 'domains',
  wallet: 'wallet',
  connections: 'social',
  delegations: 'delegations',
  witnesses: 'governance',
  proposals: 'dhf',
  nodes: 'nodes',
  magi: 'magi',
  markets: 'markets',
  lightning: 'lightning',
  blocks: 'explorer',
  platform: 'performance'
}

const BOT_RE = /(\[bot\]|(^|[-_])bot($|[-_])|dependabot|github-actions|github-advanced-security|renovate|codecov|sonarcloud|snyk)/i

function latestDevlogTag () {
  const tags = gitMaybe(['tag', '--list', 'devlog-*', '--sort=-creatordate'])
    .split('\n')
    .map(value => value.trim())
    .filter(Boolean)
  return tags[0] || ''
}

function isAncestor (ancestor, descendant) {
  if (!ancestor || !descendant) return false
  return run('git', ['merge-base', '--is-ancestor', ancestor, descendant], { allowFail: true }).status === 0
}

function publishedOverlaps (range) {
  const overlaps = []
  for (const post of publishedPostsNewestFirst()) {
    const priorHead = post.range?.head || post.commit || ''
    if (priorHead) {
      // A published head that is already an ancestor of the new base is
      // settled history. Anything else means this collection reaches back
      // into work a reader has already been told about.
      if (isAncestor(priorHead, range.base)) continue
      overlaps.push(`${post.slug} (${post.title || post.type}, ${post.publishedAt || 'published'}, head ${String(priorHead).slice(0, 8)})`)
      continue
    }
    if (post.publishedAt && post.publishedAt >= range.sinceDate && post.publishedAt <= range.untilDate) {
      overlaps.push(`${post.slug} (${post.title || post.type}, published ${post.publishedAt}; no commit recorded)`)
    }
  }
  return overlaps
}

function resolveRange (args) {
  const from = args.from
  const to = args.to
  const sinceArg = args.since || (args.last ? `${new Date(Date.now() - Number(args.last) * 86400000).toISOString().slice(0, 10)}` : '')
  const useDefaultTag = !from && !sinceArg && !args.last && !args.until
  const tag = useDefaultTag ? latestDevlogTag() : ''
  let rangeArgs
  let base
  let label

  if (from) {
    rangeArgs = [`${from}..${to || 'HEAD'}`]
    base = from
    label = `${from}..${to || 'HEAD'}`
  } else if (tag) {
    rangeArgs = [`${tag}..${to || 'HEAD'}`]
    base = tag
    label = `${tag}..${to || 'HEAD'}`
  } else {
    const since = parseDayStart(sinceArg) || parseDayStart(new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10))
    const until = parseDayEnd(args.until)
    rangeArgs = ['--since=' + since]
    if (until) rangeArgs.push('--until=' + until)
    label = `${sinceArg || 'last 3 days'}..${args.until || 'HEAD'}`
  }

  const commits = readCommits(rangeArgs)
  if (!commits.length) throw new Error(`No commits found for ${label}`)

  if (!base) {
    const first = commits[0].hash
    base = gitMaybe(['rev-parse', `${first}^`]) || first
  }

  const head = to || commits[commits.length - 1].hash
  const sinceDate = (from ? commits[0].date.slice(0, 10) : sinceArg || commits[0].date.slice(0, 10))
  const untilDate = args.until || commits[commits.length - 1].date.slice(0, 10)
  const start = new Date(`${sinceDate}T00:00:00`)
  const end = new Date(`${untilDate}T00:00:00`)
  const days = Math.max(1, Math.round((end - start) / 86400000) + 1)

  return { rangeArgs, base, head, commits, label, sinceDate, untilDate, days, tag }
}

function readCommits (rangeArgs) {
  const format = '%H%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%b%x1e'
  const raw = git(['log', '--reverse', `--format=${format}`, ...rangeArgs])
  return raw
    .split('\x1e')
    .map(block => block.trim())
    .filter(Boolean)
    .map(block => {
      const [hash, author, email, date, subject, body = ''] = block.split('\x1f')
      const parsed = parseSubject(subject)
      return {
        hash,
        author,
        email,
        date,
        subject,
        body,
        type: parsed.type,
        scope: parsed.scope,
        description: parsed.description,
        issues: [...new Set([...subject.matchAll(/#(\d+)/g)].map(match => Number(match[1])))],
        docs: [...new Set([...subject.matchAll(/\b(W\d+[a-z]?)\b/gi)].map(match => match[1].toUpperCase()))]
      }
    })
}

function parseSubject (subject) {
  const match = String(subject).match(/^(\w+)(?:\(([^)]+)\))?!?:\s*(.*)$/)
  if (!match) return { type: 'other', scope: '', description: subject }
  return { type: match[1].toLowerCase(), scope: (match[2] || '').toLowerCase(), description: match[3] }
}

function readCommitFiles (rangeArgs) {
  const raw = git(['log', '--reverse', '--format=__DEVLOG_COMMIT__%H', '--name-only', ...rangeArgs])
  const map = new Map()
  let current = ''
  for (const line of raw.split('\n')) {
    if (line.startsWith('__DEVLOG_COMMIT__')) {
      current = line.slice('__DEVLOG_COMMIT__'.length).trim()
      map.set(current, [])
    } else if (line.trim() && current) {
      map.get(current).push(line.trim())
    }
  }
  return map
}

function diffStats (base, head) {
  const short = gitMaybe(['diff', '--shortstat', `${base}..${head}`])
  const numstat = gitMaybe(['diff', '--numstat', `${base}..${head}`])
  const files = []
  let insertions = 0
  let deletions = 0
  for (const line of numstat.split('\n')) {
    const [add, del, path] = line.split('\t')
    if (!path) continue
    const additions = Number(add) || 0
    const removals = Number(del) || 0
    insertions += additions
    deletions += removals
    files.push({ path, additions, deletions: removals })
  }
  const fileCountMatch = short.match(/(\d+) files? changed/)
  const insertMatch = short.match(/(\d+) insertions?/)
  const deleteMatch = short.match(/(\d+) deletions?/)
  return {
    filesChanged: Number(fileCountMatch?.[1] || files.length),
    insertions: Number(insertMatch?.[1] || insertions),
    deletions: Number(deleteMatch?.[1] || deletions),
    files: sortBy(files, file => file.additions + file.deletions),
    short: short || 'No diff data'
  }
}

export function parseWorkstreams () {
  return listFiles('docs/workstreams', path => path.endsWith('.md')).map(path => {
    const text = readText(path)
    const rawId = (path.match(/\/(W\d+[a-z]?)/i) || [])[1] || ''
    const id = rawId ? rawId.replace(/^w/, 'W').replace(/[A-Z]$/, char => char.toLowerCase()) : ''
    const title = (text.match(/^#\s+(.+)$/m) || [])[1]?.trim() || path
    const date = (text.match(/^Date:\s*(.+)$/m) || [])[1]?.trim() || ''
    const status = (text.match(/^Status:\s*(.+)$/m) || [])[1]?.trim() || ''
    const headings = [...text.matchAll(/^#{2,3}\s+(.+)$/gm)].map(match => match[1].trim())
    const scope = extractSection(text, ['Scope', 'Goal', 'Overview', 'Why'])
    const verification = extractSection(text, ['Verification', 'Deploy', 'Deployment'], 1800)
    const tests = parseTests(text)
    return { id, path, title, date, status, headings, scope, verification, tests }
  })
}

function extractSection (text, names, limit = 1200) {
  for (const name of names) {
    const regex = new RegExp(`^##\\s+${name}\\s*$`, 'im')
    const match = regex.exec(text)
    if (!match) continue
    const start = match.index + match[0].length
    const rest = text.slice(start)
    const end = rest.search(/^##\s+/m)
    return truncate(rest.slice(0, end === -1 ? rest.length : end).trim(), limit)
  }
  return ''
}

function parseTests (text) {
  const tests = []
  for (const match of text.matchAll(/([\d,]+)\s+tests?\s+(?:passed|passing)/gi)) {
    tests.push(Number(match[1].replaceAll(',', '')))
  }
  const files = []
  for (const match of text.matchAll(/([\d,]+)\s+files?\s*(?:[\n,]|$)/gi)) {
    files.push(Number(match[1].replaceAll(',', '')))
  }
  return {
    tests: tests.length ? Math.max(...tests) : 0,
    files: files.length ? Math.max(...files) : 0
  }
}

function inDateRange (value, sinceDate, untilDate) {
  if (!value) return false
  const day = String(value).slice(0, 10)
  return day >= sinceDate && day <= untilDate
}

function ghJson (args, fallback = [], warnings = null, label = 'gh request') {
  if (!hasCommand('gh')) {
    if (warnings) warnings.push(`${label}: gh CLI not found; GitHub facts are empty.`)
    return fallback
  }
  const result = run('gh', args, { allowFail: true })
  if (result.status !== 0 || !result.stdout.trim()) {
    if (warnings) warnings.push(`${label} failed: ${truncate((result.stderr || result.stdout || `exit ${result.status}`).trim(), 160)}`)
    return fallback
  }
  try {
    return JSON.parse(result.stdout)
  } catch {
    if (warnings) warnings.push(`${label}: response was not valid JSON; GitHub facts are empty.`)
    return fallback
  }
}

function ghLines (args, warnings = null, label = 'gh request') {
  if (!hasCommand('gh')) {
    if (warnings) warnings.push(`${label}: gh CLI not found; GitHub facts are empty.`)
    return []
  }
  const result = run('gh', args, { allowFail: true })
  if (result.status !== 0) {
    if (warnings) warnings.push(`${label} failed: ${truncate((result.stderr || result.stdout || `exit ${result.status}`).trim(), 160)}`)
    return []
  }
  return result.stdout.split('\n').map(line => line.trim()).filter(Boolean)
}

function isOwner (person) {
  const value = `${person.login || ''} ${person.name || ''} ${person.email || ''}`.toLowerCase()
  return value.includes(OWNER.toLowerCase())
}

function isBot (login) {
  return BOT_RE.test(String(login || ''))
}

function loadGithub (range, args) {
  if (args['no-github']) return { issues: [], prs: [], comments: [], prNotes: [], warnings: [], available: hasCommand('gh') }
  const sinceDate = range.sinceDate
  const untilDate = range.untilDate
  const warnings = []
  const available = hasCommand('gh')
  if (!available) warnings.push('gh CLI not found; GitHub issues, PRs, comments and contributors are empty.')
  const rawIssues = ghJson([
    'issue', 'list', '--state', 'all', '--limit', '500',
    '--json', 'number,title,author,createdAt,closedAt,state,url,labels'
  ], [], warnings, 'GitHub issues')
  if (rawIssues.length >= 500) warnings.push('GitHub issues hit the 500-row CLI cap; older issues in this range may be missing.')
  const issues = rawIssues
    .filter(issue => inDateRange(issue.createdAt, sinceDate, untilDate) || inDateRange(issue.closedAt, sinceDate, untilDate))
    .map(issue => ({
      number: issue.number,
      title: issue.title,
      author: issue.author?.login || '',
      state: issue.state,
      url: issue.url,
      createdAt: issue.createdAt,
      closedAt: issue.closedAt,
      labels: (issue.labels || []).map(label => label.name)
    }))

  const rawPrs = ghJson([
    'pr', 'list', '--state', 'all', '--limit', '300',
    '--json', 'number,title,author,createdAt,mergedAt,state,url,reviews,body,comments'
  ], [], warnings, 'GitHub pull requests')
  if (rawPrs.length >= 300) warnings.push('GitHub pull requests hit the 300-row CLI cap; older PRs in this range may be missing.')
  const prs = rawPrs
    .filter(pr => inDateRange(pr.createdAt, sinceDate, untilDate) || inDateRange(pr.mergedAt, sinceDate, untilDate))
    .map(pr => {
      const reviews = (pr.reviews || []).map(review => ({
        user: review.author?.login || '',
        state: review.state || '',
        body: String(review.body || '').trim(),
        submittedAt: review.submittedAt || ''
      }))
      const comments = (Array.isArray(pr.comments) ? pr.comments : []).map(comment => ({
        user: comment.author?.login || '',
        body: String(comment.body || '').trim(),
        createdAt: comment.createdAt || ''
      }))
      return {
        number: pr.number,
        title: pr.title,
        author: pr.author?.login || '',
        state: pr.state,
        url: pr.url,
        createdAt: pr.createdAt,
        mergedAt: pr.mergedAt,
        body: String(pr.body || '').trim(),
        comments: comments.filter(comment => comment.body),
        reviews: reviews.map(review => review.user).filter(Boolean),
        reviewBodies: reviews.filter(review => review.body),
        reviewComments: [],
        reviewCount: reviews.length
      }
    })

  // Inline review comments are not part of `gh pr list`. Only a PR with a
  // formal review can carry them, so fetch one endpoint per reviewed PR.
  if (!args['no-pr-comments']) {
    for (const pr of prs) {
      if (!pr.reviewCount) continue
      const lines = ghLines(['api', `repos/${REPO}/pulls/${pr.number}/comments`, '--paginate', '--jq', '.[] | @json'], warnings, `PR #${pr.number} review comments`)
      pr.reviewComments = lines.map(line => {
        try {
          const comment = JSON.parse(line)
          return {
            user: comment.user?.login || '',
            path: comment.path || '',
            body: String(comment.body || '').trim(),
            createdAt: comment.createdAt || ''
          }
        } catch {
          return null
        }
      }).filter(comment => comment?.body)
    }
  }

  const prNotes = prs
    .map(pr => ({
      number: pr.number,
      title: pr.title,
      url: pr.url,
      state: pr.state,
      body: pr.body,
      notes: [
        ...pr.comments.map(comment => ({ ...comment, kind: 'comment' })),
        ...pr.reviewBodies.map(review => ({ ...review, kind: 'review' })),
        ...pr.reviewComments.map(comment => ({ ...comment, kind: 'review comment' }))
      ]
    }))
    .filter(pr => pr.body || pr.notes.length)

  const comments = []
  if (!args['no-comments']) {
    if (issues.length > 80) warnings.push(`Only the first 80 of ${issues.length} issues had comments fetched; later commenters may be missing.`)
    for (const issue of issues.slice(0, 80)) {
      const authors = ghLines(['api', `repos/${REPO}/issues/${issue.number}/comments`, '--jq', '.[].user.login'], warnings, `Issue #${issue.number} comments`)
      for (const login of authors) {
        if (login && !isOwner({ login }) && !isBot(login)) {
          comments.push({ number: issue.number, login })
        }
      }
    }
  }

  return { issues, prs, comments, prNotes, warnings, available }
}

function addContributor (map, key, base) {
  if (!map.has(key)) map.set(key, { key, score: 0, issues: [], prs: [], comments: [], reviews: [], commits: [], ...base })
  const item = map.get(key)
  for (const [field, values] of Object.entries(base)) {
    if (Array.isArray(values)) item[field] = unique([...(item[field] || []), ...values])
    else if (values) item[field] = values
  }
  return item
}

function buildContributors (commits, github) {
  const map = new Map()
  for (const commit of commits) {
    if (isOwner({ name: commit.author, email: commit.email })) continue
    const key = commit.author.toLowerCase()
    const item = addContributor(map, key, { name: commit.author, email: commit.email, kind: 'git' })
    item.commits.push(commit.hash)
  }

  for (const issue of github.issues) {
    if (!issue.author || isOwner({ login: issue.author }) || isBot(issue.author)) continue
    const item = addContributor(map, issue.author.toLowerCase(), {
      login: issue.author,
      url: `https://github.com/${issue.author}`,
      kind: 'github'
    })
    item.issues.push(issue.number)
  }

  for (const pr of github.prs) {
    if (pr.author && !isOwner({ login: pr.author }) && !isBot(pr.author)) {
      const item = addContributor(map, pr.author.toLowerCase(), {
        login: pr.author,
        url: `https://github.com/${pr.author}`,
        kind: 'github'
      })
      item.prs.push(pr.number)
    }
    for (const review of pr.reviews || []) {
      if (isOwner({ login: review }) || isBot(review)) continue
      const item = addContributor(map, review.toLowerCase(), {
        login: review,
        url: `https://github.com/${review}`,
        kind: 'github'
      })
      item.reviews.push(pr.number)
    }
  }

  for (const comment of github.comments) {
    if (!comment.login || isOwner({ login: comment.login }) || isBot(comment.login)) continue
    const item = addContributor(map, comment.login.toLowerCase(), {
      login: comment.login,
      url: `https://github.com/${comment.login}`,
      kind: 'github'
    })
    item.comments.push(comment.number)
  }

  for (const pr of github.prNotes || []) {
    for (const note of pr.notes) {
      if (!note.user || isOwner({ login: note.user }) || isBot(note.user)) continue
      const item = addContributor(map, note.user.toLowerCase(), {
        login: note.user,
        url: `https://github.com/${note.user}`,
        kind: 'github'
      })
      item.comments.push(pr.number)
    }
  }

  for (const item of map.values()) {
    item.issues = unique(item.issues).sort((a, b) => a - b)
    item.prs = unique(item.prs).sort((a, b) => a - b)
    item.comments = unique(item.comments).sort((a, b) => a - b)
    item.reviews = unique(item.reviews).sort((a, b) => a - b)
    item.commits = unique(item.commits)
    item.score = item.issues.length * 3 + item.prs.length * 4 + item.comments.length + item.reviews.length + item.commits.length
  }

  return sortBy([...map.values()], item => item.score)
}

function buildSurfaces (commits, files, workstreams, issues) {
  const surfaces = new Map(SURFACES.map(surface => [surface.key, {
    ...surface,
    score: 0,
    files: [],
    commits: [],
    issues: [],
    docs: [...surface.docs]
  }]))

  for (const file of files) {
    for (const surface of surfaces.values()) {
      if (surface.patterns.some(pattern => file.path.includes(pattern))) {
        surface.files.push(file.path)
        surface.score += 1
      }
    }
  }

  for (const commit of commits) {
    const keys = new Set()
    for (const file of commit.files || []) {
      for (const surface of surfaces.values()) {
        if (surface.patterns.some(pattern => file.includes(pattern))) keys.add(surface.key)
      }
    }
    if (SCOPE_TO_SURFACE[commit.scope]) keys.add(SCOPE_TO_SURFACE[commit.scope])
    for (const key of keys) {
      const surface = surfaces.get(key)
      if (!surface) continue
      surface.commits.push(commit.hash)
      surface.issues.push(...commit.issues)
      surface.docs.push(...commit.docs)
      surface.score += 2
    }
  }

  for (const issue of issues) {
    for (const commit of commits) {
      if (commit.issues.includes(issue.number)) {
        for (const surface of surfaces.values()) {
          if (surface.commits.includes(commit.hash)) surface.issues.push(issue.number)
        }
      }
    }
  }

  for (const doc of workstreams) {
    for (const surface of surfaces.values()) {
      if (surface.docs.includes(doc.id)) surface.docs.push(doc.id)
    }
  }

  for (const surface of surfaces.values()) {
    surface.files = unique(surface.files)
    surface.commits = unique(surface.commits)
    surface.issues = unique(surface.issues).sort((a, b) => a - b)
    surface.docs = unique(surface.docs)
  }

  return sortBy([...surfaces.values()].filter(surface => surface.score > 0), item => item.score)
}

function relevantWorkstreams (all, surfaces, range) {
  const referenced = new Set(surfaces.flatMap(surface => surface.docs))
  return all.filter(doc => referenced.has(doc.id) || inDateRange(doc.date, range.sinceDate, range.untilDate))
}

function buildMetrics (range, surfaces, workstreams, args) {
  const diff = diffStats(range.base, range.head)
  const messages = range.commits.map(commit => commit.subject)
  const conventional = range.commits.reduce((acc, commit) => {
    acc[commit.type] = (acc[commit.type] || 0) + 1
    return acc
  }, {})
  const testsFromDocs = workstreams
    .filter(doc => doc.tests.tests)
    .map(doc => ({ id: doc.id, path: doc.path, ...doc.tests }))
    .sort((a, b) => b.tests - a.tests)[0] || null
  const testsLive = args.tests ? runTests() : null
  const perf = readPerf()
  return {
    commits: range.commits.length,
    filesChanged: diff.filesChanged,
    insertions: diff.insertions,
    deletions: diff.deletions,
    short: diff.short,
    topFiles: diff.files.slice(0, 20),
    conventional,
    messages,
    tests: testsLive || testsFromDocs,
    perf,
    surfaces: surfaces.length,
    workstreams: workstreams.length
  }
}

function runTests () {
  const command = existsSync('bun.lock') ? 'bun' : 'npm'
  const result = run(command, ['run', 'test'], { allowFail: true, timeout: 240000 })
  const output = `${result.stdout || ''}\n${result.stderr || ''}`
  const testMatch = output.match(/Tests\s+([\d,]+)\s+passed/)
  const fileMatch = output.match(/Test Files\s+([\d,]+)\s+passed/)
  if (!testMatch) return null
  return {
    tests: Number(testMatch[1].replaceAll(',', '')),
    files: fileMatch ? Number(fileMatch[1].replaceAll(',', '')) : 0,
    source: 'live test run',
    path: ''
  }
}

function readPerf () {
  const latest = readJson('docs/performance/latest.json')
  const history = readTextSafe('docs/performance/history.jsonl')
  if (!latest) return null
  const entries = history
    .split('\n')
    .filter(Boolean)
    .map(line => {
      try { return JSON.parse(line) } catch { return null }
    })
    .filter(Boolean)
  const baseline = entries[0] || null
  const previous = entries.length > 1 ? entries[entries.length - 2] : baseline
  const routes = (latest.routes || []).map(route => {
    const before = baseline?.routes?.find(item => item.route === route.route)
    return {
      route: route.route,
      name: route.name,
      lcpMs: route.lcpMs,
      cls: route.cls,
      totalKb: route.totalKb,
      routeJsKb: route.routeJsKb,
      lcpDeltaPct: before?.lcpMs ? Math.round((1 - route.lcpMs / before.lcpMs) * 100) : null,
      clsBefore: before?.cls ?? null
    }
  })
  return {
    generatedAt: latest.generatedAt,
    label: latest.label,
    commit: latest.commit,
    baselineLabel: baseline?.label || '',
    previousLabel: previous?.label || '',
    routes,
    bundle: latest.bundle?.initial || null
  }
}

function readTextSafe (path) {
  try {
    return readText(path)
  } catch {
    return ''
  }
}

function numbersText (values) {
  const numbers = unique(values).sort((a, b) => a - b)
  const groups = []
  for (const number of numbers) {
    const last = groups[groups.length - 1]
    if (last && number === last[last.length - 1] + 1) last.push(number)
    else groups.push([number])
  }
  return groups.map(group => {
    if (group.length === 1) return `#${group[0]}`
    if (group.length === 2) return `#${group[0]}, #${group[1]}`
    return `#${group[0]}–#${group[group.length - 1]}`
  }).join(', ')
}

function praiseParagraph (contributors) {
  const people = contributors.filter(item => item.issues.length || item.prs.length || item.comments.length || item.reviews.length)
  if (!people.length) return ''
  const parts = people.slice(0, 6).map(person => {
    const bits = []
    if (person.issues.length) bits.push(`issues ${numbersText(person.issues)}`)
    if (person.prs.length) bits.push(`PRs ${numbersText(person.prs)}`)
    if (person.comments.length) bits.push(`comments on ${numbersText(person.comments)}`)
    if (person.reviews.length) bits.push(`reviews on ${numbersText(person.reviews)}`)
    return `@${person.login || person.name} (${bits.join(', ')})`
  })
  return `Thank you to ${parts.join(', ')} — these reports and contributions directly shaped this update.`
}

function daysLabel (days) {
  return `${days} ${days === 1 ? 'day' : 'days'}`
}

const SECTION_LABELS = {
  wrapped: 'Hive Wrapped',
  theme: 'themes',
  home: 'a home you can arrange',
  writing: 'writing',
  blog: 'blogs',
  shop: 'a blog shop',
  vault: 'Vault',
  discovery: 'search',
  account: 'your account',
  join: 'joining Hive',
  moderation: 'moderation',
  governance: 'governance',
  markets: 'markets',
  lightning: 'Lightning',
  explorer: 'the explorer',
  platform: 'a faster platform'
}

const SECTION_TAGS = {
  wrapped: 'wrapped',
  theme: 'themes',
  home: 'dashboard',
  writing: 'writing',
  blog: 'blog',
  shop: 'shop',
  vault: 'vault',
  discovery: 'search',
  account: 'account',
  join: 'onboarding',
  moderation: 'moderation',
  governance: 'governance',
  markets: 'markets',
  lightning: 'lightning',
  explorer: 'explorer',
  platform: 'performance'
}

function sectionScores (surfaces) {
  return SECTIONS
    .map(section => ({
      key: section.key,
      score: section.surfaces.reduce((total, key) => {
        const surface = surfaces.find(item => item.key === key)
        return total + (surface?.score || 0)
      }, 0)
    }))
    .filter(section => section.score > 0)
    .sort((a, b) => b.score - a.score)
}

function sectionLabels (surfaces, limit = 3) {
  return sectionScores(surfaces)
    .slice(0, limit)
    .map(section => SECTION_LABELS[section.key] || section.key)
}

function makeTitle (range, surfaces) {
  const labels = sectionLabels(surfaces, 2)
  if (!labels.length) return 'What\'s new on banksia.io'
  return `What's new on banksia.io: ${labels.join(' and ')}`
}

function makeTitleOptions (range, surfaces) {
  const labels = sectionLabels(surfaces, 4)
  return unique([
    `What's new on banksia.io: ${labels.slice(0, 2).join(' and ')}`,
    'What\'s new on banksia.io',
    `Building on banksia.io: ${labels.slice(0, 2).join(' and ')}`,
    `${range.commits.length} commits in ${daysLabel(range.days)}: ${labels.join(', ')}`
  ].filter(Boolean))
}

function makeDescription (range, surfaces) {
  const labels = sectionLabels(surfaces, 3)
  const base = `New on banksia.io: ${labels.join(', ') || 'a faster, smarter Hive explorer'}.`
  if (base.length <= DESCRIPTION_MAX) return base
  const short = `New on banksia.io: ${labels.slice(0, 2).join(' and ')}.`
  return short.length <= DESCRIPTION_MAX ? short : truncate(short, DESCRIPTION_MAX)
}

function makeDescriptionOptions (range, surfaces) {
  const labels = sectionLabels(surfaces, 4)
  const options = [
    `New on banksia.io: ${labels.join(', ')}.`,
    `What changed on banksia.io: ${labels.slice(0, 2).join(' and ')}.`,
    `${range.commits.length} commits in ${daysLabel(range.days)}. Here is what changed on banksia.io.`
  ]
  return unique(options.map(option => option.length <= DESCRIPTION_MAX ? option : truncate(option, DESCRIPTION_MAX)))
}

function makeTags (surfaces) {
  const tags = [...TAG_DEFAULTS]
  for (const section of sectionScores(surfaces)) {
    const tag = SECTION_TAGS[section.key]
    if (tag && !tags.includes(tag)) tags.push(tag)
    if (tags.length >= 5) break
  }
  return tags.slice(0, 5)
}

function makeShotPlan (slug, surfaces, range) {
  const selected = []
  const seen = new Set()
  for (const section of SECTIONS) {
    for (const surfaceKey of section.surfaces) {
      const surface = surfaces.find(item => item.key === surfaceKey)
      if (!surface) continue
      for (const recipe of surface.shots) {
        if (seen.has(recipe) || !SHOT_RECIPES[recipe]) continue
        seen.add(recipe)
        selected.push({
          recipe,
          surface: surfaceKey,
          enabled: true,
          alt: SHOT_RECIPES[recipe].alt,
          caption: SHOT_RECIPES[recipe].caption
        })
      }
    }
  }
  if (!selected.length) selected.push({ recipe: 'home', surface: 'home', enabled: true, alt: SHOT_RECIPES.home.alt, caption: SHOT_RECIPES.home.caption })
  return {
    slug,
    baseUrl: DEFAULTS.baseUrl,
    output: `docs/screenshots/devlog/${slug}`,
    vars: {
      account: DEFAULTS.account,
      post: DEFAULTS.post,
      block: DEFAULTS.block,
      search: DEFAULTS.search
    },
    range: { sinceDate: range.sinceDate, untilDate: range.untilDate, base: range.base, head: range.head },
    shots: selected
  }
}

export function renderPrNotes (slug, prNotes) {
  const lines = [
    `# PR notes — ${slug}`,
    '',
    'PR descriptions and review comments from this range. A `chore`, `refactor` or `fix` subject can still ship a user-visible change; this file is where the PR text names it.',
    ''
  ]
  for (const pr of prNotes) {
    lines.push(`## #${pr.number} ${pr.title}`)
    if (pr.url) lines.push(pr.url)
    lines.push('')
    lines.push(pr.body || '_No description._')
    lines.push('')
    for (const note of pr.notes) {
      const where = note.path ? ` on \`${note.path}\`` : ''
      lines.push(`### @${note.user || 'unknown'} (${note.kind}${where})`)
      lines.push('')
      lines.push(note.body)
      lines.push('')
    }
  }
  return lines.join('\n')
}

function writePrNotes (slug, prNotes) {
  if (!prNotes.length) return ''
  const path = `${WORK_DIR}/${slug}/pr-notes.md`
  writeText(path, renderPrNotes(slug, prNotes))
  return path
}

function suggestedPoll (surfaces) {
  const ranked = SECTIONS
    .map(section => ({
      ...section,
      score: section.surfaces.reduce((total, key) => total + (surfaces.find(surface => surface.key === key)?.score || 0), 0)
    }))
    .filter(section => section.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
  return makePoll(ranked)
}

function writeBrief ({ slug, range, stats, surfaces, workstreams, issues, prs, prNotes, contributors, metrics, meta, plan, githubWarnings = [] }) {
  const lines = []
  const docById = new Map(workstreams.map(doc => [doc.id, doc]))
  lines.push(`# Devlog brief — ${slug}`)
  lines.push('')
  lines.push(`Range: **${range.sinceDate} → ${range.untilDate}** (${daysLabel(range.days)}, ${range.commits.length} commits)`)
  lines.push('')
  const baseLabel = /^[0-9a-f]{7,40}$/i.test(range.base) ? range.base.slice(0, 8) : range.base
  lines.push(`Base \`${baseLabel}\` → head \`${range.head.slice(0, 8)}\``)
  if (meta.previousPost?.url) {
    lines.push('')
    lines.push(`Previous post: [${meta.previousPost.title || meta.previousPost.slug}](${meta.previousPost.url})`)
  }
  lines.push('')
  lines.push('## Suggested metadata')
  lines.push('')
  lines.push(`- **Title:** ${meta.title}`)
  lines.push(`- **Description:** ${meta.description} (${meta.description.length}/${DESCRIPTION_MAX})`)
  lines.push(`- **Tags:** ${meta.tags.join(', ')}`)
  if (meta.titleOptions?.length) {
    lines.push('- Title options:')
    for (const option of meta.titleOptions) lines.push(`  - ${option}`)
  }
  if (meta.descriptionOptions?.length) {
    lines.push('- Description options:')
    for (const option of meta.descriptionOptions) lines.push(`  - ${option} (${option.length}/${DESCRIPTION_MAX})`)
  }
  if (meta.pollSuggestion) {
    lines.push(`- **Poll:** ${meta.pollSuggestion.question} — ${meta.pollSuggestion.choices.join(' / ')}`)
  }
  lines.push(`- **Slug:** \`${slug}\``)
  lines.push('')
  lines.push('## Numbers')
  lines.push('')
  lines.push(`- ${stats.commits} commits, ${stats.filesChanged} files, +${stats.insertions.toLocaleString()} / −${stats.deletions.toLocaleString()}`)
  if (metrics.tests) lines.push(`- Tests: ${metrics.tests.tests ? `${metrics.tests.tests} passed` : '—'}${metrics.tests.files ? ` across ${metrics.tests.files} files` : ''}${metrics.tests.source ? ` (${metrics.tests.source})` : ''}`)
  if (metrics.perf) {
    lines.push(`- Perf baseline: ${metrics.perf.label || 'latest'}${metrics.perf.generatedAt ? ` (${metrics.perf.generatedAt.slice(0, 10)})` : ''}`)
    for (const route of metrics.perf.routes.slice(0, 6)) {
      lines.push(`  - ${route.name}: LCP ${route.lcpMs} ms${route.lcpDeltaPct != null ? ` (${route.lcpDeltaPct > 0 ? '−' : '+'}${Math.abs(route.lcpDeltaPct)}% vs baseline)` : ''}, CLS ${route.cls}`)
    }
  }
  lines.push('')
  lines.push('## Contributors to thank')
  lines.push('')
  const praise = praiseParagraph(contributors)
  if (praise) {
    lines.push(praise)
    lines.push('')
    for (const person of contributors) {
      const bits = []
      if (person.issues.length) bits.push(`issues ${numbersText(person.issues)}`)
      if (person.prs.length) bits.push(`PRs ${numbersText(person.prs)}`)
      if (person.comments.length) bits.push(`comments ${numbersText(person.comments)}`)
      if (person.reviews.length) bits.push(`reviews ${numbersText(person.reviews)}`)
      if (person.commits.length) bits.push(`${person.commits.length} commits`)
      lines.push(`- @${person.login || person.name} — ${bits.join(', ') || 'contribution'}`)
    }
  } else {
    lines.push('_No external contributors detected in this range._')
  }
  lines.push('')
  lines.push('## Sections')
  lines.push('')

  for (const section of SECTIONS) {
    const sectionSurfaces = section.surfaces
      .map(key => surfaces.find(surface => surface.key === key))
      .filter(Boolean)
    if (!sectionSurfaces.length) continue
    lines.push(`### ${section.title}`)
    lines.push('')
    lines.push(`_${section.promise}_`)
    lines.push('')
    for (const surface of sectionSurfaces) {
      lines.push(`**${surface.label}** — ${surface.commits.length} commits, ${surface.files.length} files, ${surface.issues.length} issues`)
      const docs = surface.docs.map(id => docById.get(id)).filter(Boolean)
      if (docs.length) {
        lines.push(`- Docs: ${docs.map(doc => `[${doc.id}](${BLOB_BASE}/${doc.path})`).join(', ')}`)
      }
      const commits = range.commits.filter(commit => surface.commits.includes(commit.hash)).slice(0, 7)
      if (commits.length) {
        lines.push('- Candidate facts:')
        for (const commit of commits) lines.push(`  - ${commit.subject} (\`${commit.hash.slice(0, 7)}\`)`)
      }
      if (surface.files.length) {
        lines.push(`- Touched: ${surface.files.slice(0, 8).map(file => `\`${file}\``).join(', ')}`)
      }
      lines.push('')
    }
  }

  lines.push('## Suggested screenshots')
  lines.push('')
  lines.push('| Recipe | Surface | Route | Crop |')
  lines.push('| --- | --- | --- | --- |')
  for (const shot of plan.shots) {
    const recipe = SHOT_RECIPES[shot.recipe]
    lines.push(`| ${shot.recipe} | ${shot.surface} | \`${recipe.route}\` | ${recipe.crop || recipe.element || 'viewport'} |`)
  }
  lines.push('')
  lines.push('## Issue and PR facts')
  lines.push('')
  if (issues.length) {
    for (const issue of issues.slice(0, 30)) lines.push(`- #${issue.number} ${issue.title} — @${issue.author || 'unknown'} (${issue.state})`)
  } else {
    lines.push('_No matching issues._')
  }
  if (prs.length) {
    lines.push('')
    lines.push('### Pull requests')
    lines.push('')
    for (const pr of prs.slice(0, 20)) lines.push(`- #${pr.number} ${pr.title} — @${pr.author || 'unknown'} (${pr.state})`)
  }
  if (prNotes?.length) {
    lines.push('')
    lines.push('### PR descriptions and comments')
    lines.push('')
    lines.push(`Full text: \`${WORK_DIR}/${slug}/pr-notes.md\`. Commit subjects hide user-visible changes; read this before deciding what shipped.`)
    for (const pr of prNotes.slice(0, 20)) {
      const comments = pr.notes.filter(note => note.kind !== 'review').length
      const reviews = pr.notes.length - comments
      const counts = [comments ? `${comments} comment${comments === 1 ? '' : 's'}` : '', reviews ? `${reviews} review note${reviews === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ')
      lines.push(`- #${pr.number} ${pr.title}${counts ? ` — ${counts}` : ''}`)
      if (pr.body) lines.push(`  - ${truncate(pr.body, 240)}`)
    }
  }
  lines.push('')
  lines.push('## Writing rules')
  lines.push('')
  lines.push('- Publish when there is a story a reader cares about, not on a calendar. No weekly filler when nothing notable shipped; wait and fold the quiet work into the next real story.')
  lines.push('- One story, told once. Do not re-explain a feature from a previous post; link it and write only what changed. check --strict fails repeated section headings or phrasing.')
  lines.push('- Open with the user-visible change, not the implementation. Put the commit count in the intro, not the title.')
  lines.push('- Keep 3–5 main sections. The rest go in **Also shipped** as one-line items.')
  lines.push(`- Every interesting user-visible change in \`${WORK_DIR}/${slug}/context.json\` must be named in a main section or **Also shipped**. Run \`node scripts/devlog.mjs coverage --slug ${slug} --strict\`; if a change is not worth prose, record a written reason in \`.devlog/${slug}/coverage-skip.json\` (for example {"scope":"internal-only reason"}). Uninteresting internal commits are ignored automatically.`)
  lines.push('- Every main section gets 2–3 short paragraphs, a **Try it** route, then one short **Under the hood** line with at most two links. A section that needs more than ~350 words, more than two screenshots, or a money/key/identity explanation is a feature tour. Split it out.')
  lines.push('- Keep the body under 65,535 bytes, but aim for 15–30 KB with images as URLs.')
  lines.push('- State the deployment status plainly: live, preview or not yet deployed.')
  lines.push('- Use the 120-character description from this brief.')
  lines.push('- Praise external issue reporters, PR authors, reviewers and commenters by handle.')
  lines.push('- Read the PR descriptions and comments before coverage. A `chore`, `refactor` or `fix` subject can still ship a user-visible change; the PR text is where it is named.')
  lines.push(`- Finish with \`## ${meta.pollSectionTitle || "What should we build next?"}\` and a question ending in "?". Attach the poll in \`.devlog/${slug}/poll.json\` when publishing.`)
  lines.push('- Screenshots should show the feature, not the whole browser. Prefer a crop that removes global chrome.')
  lines.push('- Do not commit the draft. Screenshots must be synced; committing them is optional.')
  lines.push('')
  if (githubWarnings.length) {
    lines.push('## Source warnings')
    lines.push('')
    for (const warning of githubWarnings) lines.push(`- ${warning}`)
    lines.push('')
  }
  lines.push('## Next commands')
  lines.push('')
  lines.push('```sh')
  lines.push(`node scripts/devlog.mjs shots --plan ${WORK_DIR}/${slug}/shots.json`)
  lines.push(`node scripts/devlog.mjs draft --slug ${slug}`)
  lines.push(`node scripts/devlog.mjs coverage --slug ${slug} --strict`)
  lines.push(`node scripts/devlog.mjs check ${BLOG_DIR}/${slug}.md --strict`)
  lines.push('```')
  lines.push('')
  writeText(`${WORK_DIR}/${slug}/brief.md`, lines.join('\n'))
}

export async function collect (args) {
  const slug = slugify(args.slug || `${new Date().toISOString().slice(0, 10)}-devlog`)
  const range = resolveRange(args)
  const overlaps = publishedOverlaps(range)
  if (overlaps.length) {
    const detail = overlaps.join('; ')
    if (args['allow-overlap']) {
      console.warn(`⚠ Commit range overlaps already published work: ${detail}`)
    } else {
      throw new Error(`Commit range overlaps already published work: ${detail}. Start after the previous post (--from ${range.base.slice(0, 8)} or the newest devlog-* tag), or pass --allow-overlap to publish a deliberate follow-up.`)
    }
  }
  ensureDir(`${WORK_DIR}/${slug}`)
  const commitFiles = readCommitFiles(range.rangeArgs)
  for (const commit of range.commits) commit.files = commitFiles.get(commit.hash) || []

  const allWorkstreams = parseWorkstreams()
  const github = loadGithub(range, args)
  const surfaces = buildSurfaces(range.commits, diffStats(range.base, range.head).files, allWorkstreams, github.issues)
  const workstreams = relevantWorkstreams(allWorkstreams, surfaces, range)
  const contributors = buildContributors(range.commits, github)
  const metrics = buildMetrics(range, surfaces, workstreams, args)
  const previousPost = latestPublishedPost()
  const poll = suggestedPoll(surfaces)
  const meta = {
    type: 'devlog',
    title: args.title || makeTitle(range, surfaces),
    titleOptions: makeTitleOptions(range, surfaces),
    description: args.description || makeDescription(range, surfaces),
    descriptionOptions: makeDescriptionOptions(range, surfaces),
    tags: args.tags ? String(args.tags).split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 5) : makeTags(surfaces),
    slug,
    previousPost,
    pollSuggestion: poll,
    pollSectionTitle: POLL_SECTION_TITLE,
    range: {
      sinceDate: range.sinceDate,
      untilDate: range.untilDate,
      base: range.base,
      head: range.head,
      days: range.days,
      commits: range.commits.length
    }
  }
  const plan = makeShotPlan(slug, surfaces, range)
  const context = {
    slug,
    generatedAt: new Date().toISOString(),
    githubStatus: {
      available: github.available !== false,
      warnings: github.warnings || []
    },
    range: {
      label: range.label,
      sinceDate: range.sinceDate,
      untilDate: range.untilDate,
      days: range.days,
      base: range.base,
      head: range.head,
      commits: range.commits.length
    },
    stats: metrics,
    meta,
    previousPost,
    commits: range.commits.map(commit => ({
      hash: commit.hash,
      short: commit.hash.slice(0, 7),
      author: commit.author,
      email: commit.email,
      date: commit.date,
      subject: commit.subject,
      type: commit.type,
      scope: commit.scope,
      issues: commit.issues,
      docs: commit.docs,
      files: commit.files
    })),
    surfaces: surfaces.map(surface => ({
      key: surface.key,
      label: surface.label,
      score: surface.score,
      files: surface.files,
      commits: surface.commits,
      issues: surface.issues,
      docs: surface.docs,
      routes: surface.routes,
      shots: surface.shots
    })),
    workstreams,
    issues: github.issues,
    prs: github.prs.map(pr => ({
      number: pr.number,
      title: pr.title,
      author: pr.author,
      state: pr.state,
      url: pr.url,
      createdAt: pr.createdAt,
      mergedAt: pr.mergedAt,
      notes: pr.comments.length + pr.reviewBodies.length + pr.reviewComments.length
    })),
    prNotes: github.prNotes.map(pr => ({
      number: pr.number,
      title: pr.title,
      url: pr.url,
      state: pr.state,
      body: truncate(pr.body, 1200),
      notes: pr.notes.map(note => ({ ...note, body: truncate(note.body, 800) }))
    })),
    contributors,
    suggested: {
      title: meta.title,
      description: meta.description,
      tags: meta.tags,
      sections: SECTIONS
        .map(section => ({
          ...section,
          score: section.surfaces.reduce((total, key) => {
            const surface = surfaces.find(item => item.key === key)
            return total + (surface?.score || 0)
          }, 0)
        }))
        .filter(section => section.surfaces.some(key => surfaces.some(surface => surface.key === key))),
      shots: plan.shots
    }
  }

  writeJson(`${WORK_DIR}/${slug}/context.json`, context)
  writeJson(`${WORK_DIR}/${slug}/shots.json`, plan)
  writeJson(`${WORK_DIR}/${slug}/meta.json`, meta)
  writeJson(`${WORK_DIR}/${slug}/poll.json`, poll)
  writeText(`${WORK_DIR}/${slug}/praise.md`, `${praiseParagraph(contributors)}\n`)
  const prNotesPath = writePrNotes(slug, github.prNotes)
  writeBrief({ slug, range, stats: metrics, surfaces, workstreams, issues: github.issues, prs: github.prs, prNotes: github.prNotes, contributors, metrics, meta, plan, githubWarnings: github.warnings || [] })

  console.log(`Collected ${range.commits.length} commits (${formatBytes(Buffer.byteLength(JSON.stringify(context)))} context)`)
  console.log(`  ${surfaces.slice(0, 6).map(surface => surface.label).join(', ')}`)
  console.log(`  ${workstreams.length} workstreams, ${github.issues.length} issues, ${contributors.length} contributors`)
  if (prNotesPath) console.log(`  ${prNotesPath} (${github.prNotes.length} PRs with notes)`)
  console.log(`  ${WORK_DIR}/${slug}/brief.md`)
  console.log(`  poll: ${poll.question} (${poll.choices.join(' / ')})`)
  console.log(`  ${WORK_DIR}/${slug}/shots.json`)
  for (const warning of github.warnings || []) console.warn(`  ⚠ ${warning}`)
  for (const overlap of overlaps) console.warn(`  ⚠ overlap allowed: ${overlap}`)
  return context
}
