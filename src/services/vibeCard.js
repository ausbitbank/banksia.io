// Profile vibe cards: a shareable, auto-generated identity card.
//
// The card is built from public account data only: join date, follow counts,
// the author's best recent posts and the badges already resolved for their
// profile skin. The model and canvas drawing are pure; the async loader is a
// thin wrapper around the same chain reads the profile already uses.

import { formatBadgeValue, resolveProfileBadges } from './badges'
import { fetchAccount, fetchAccountPosts, fetchFollowCount } from './chainData'
import { postCommentCount, postDisplayTitle, postIsComment, postPayoutValue, postVotes } from './posts'
import { isHexColor } from '../themes/color'
import { readAccountTheme } from '../themes/account'

export const VIBE_CARD_WIDTH = 1200
export const VIBE_CARD_HEIGHT = 630
export const VIBE_POST_PAGE_SIZE = 20
export const VIBE_POST_MAX_PAGES = 5
export const VIBE_TOP_POSTS = 3
export const VIBE_BADGES = 4

const DAY_MS = 24 * 60 * 60 * 1000
const YEAR_MS = 365.2425 * DAY_MS
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@+/, '').toLowerCase()
}

function timestamp (value) {
  const text = String(value || '').trim()
  if (!text) return 0
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

function count (value) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? Math.trunc(number) : null
}

function round (value, digits = 2) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  const factor = Math.pow(10, digits)
  return Math.round(number * factor) / factor
}

/** Join year, age label and the "still here since…" line. */
export function vibeAccountAge (account, now = Date.now()) {
  const created = timestamp(account?.created)
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  if (!created || created > nowMs) {
    return {
      created: '',
      joinYear: null,
      years: null,
      label: 'Hive member',
      stillHere: 'On Hive'
    }
  }
  const date = new Date(created)
  const joinYear = date.getUTCFullYear()
  const years = Math.max(0, Math.floor((nowMs - created) / YEAR_MS))
  const label = years >= 1
    ? years + (years === 1 ? ' year on Hive' : ' years on Hive')
    : 'Joined ' + MONTHS[date.getUTCMonth()] + ' ' + joinYear
  return {
    created: account.created,
    joinYear,
    years,
    label,
    stillHere: joinYear >= new Date(nowMs).getUTCFullYear()
      ? 'Joined Hive in ' + joinYear
      : 'Still here since ' + joinYear
  }
}

/** Best recent posts by payout, with comments excluded. */
export function vibeTopPosts (posts, limit = VIBE_TOP_POSTS) {
  const rows = (Array.isArray(posts) ? posts : [])
    .filter(post => post && post.permlink && !postIsComment(post))
    .map(post => ({
      title: postDisplayTitle(post),
      author: String(post.author || ''),
      permlink: String(post.permlink || ''),
      created: post.created || '',
      payoutHbd: round(postPayoutValue(post), 2),
      votes: postVotes(post),
      comments: postCommentCount(post)
    }))
  rows.sort((a, b) => (
    b.payoutHbd - a.payoutHbd ||
    timestamp(b.created) - timestamp(a.created) ||
    a.title.localeCompare(b.title)
  ))
  return rows.slice(0, Math.max(0, Number(limit) || VIBE_TOP_POSTS))
}

function badgeLabels (badges) {
  return (Array.isArray(badges) ? badges : [])
    .map(badge => {
      const title = String(badge?.title || '').trim()
      if (!title) return ''
      // The shelf renders "Level 4" next to a "HiveBuzz" issuer line. The card
      // has no issuer column, so keep that context here. Counts are added for
      // the same reason: the image cannot carry a readable number.
      if (badge?.metric === 'level') return 'HiveBuzz ' + title
      const value = formatBadgeValue(badge, { compact: true })
      return value ? title + ' ' + value : title
    })
    .filter(Boolean)
    .slice(0, VIBE_BADGES)
}

/**
 * Build the card model.
 *
 * `theme` is the account's validated profile theme, when available. It only
 * contributes the accent colour and the selected badge list; the card still
 * renders when there is no skin.
 */
export function buildVibeCardModel ({
  account = null,
  theme = null,
  followCount = null,
  topPosts = [],
  badges = [],
  now = Date.now()
} = {}) {
  const name = normalizeAccount(account?.name)
  const age = vibeAccountAge(account, now)
  const posts = (Array.isArray(topPosts) ? topPosts : [])
    .filter(post => post && post.title)
    .slice(0, VIBE_TOP_POSTS)
  const followerCount = count(followCount?.follower_count)
  const followingCount = count(followCount?.following_count)
  const labels = badgeLabels(badges)
  const accent = theme?.tokens?.primary && isHexColor(theme.tokens.primary)
    ? String(theme.tokens.primary).toLowerCase()
    : '#3e92cc'

  return {
    width: VIBE_CARD_WIDTH,
    height: VIBE_CARD_HEIGHT,
    author: name,
    name: name ? '@' + name : 'A Hive account',
    joinYear: age.joinYear,
    age: age.label,
    stillHere: age.stillHere,
    followers: followerCount,
    following: followingCount,
    followersLabel: followerCount === null ? '—' : followerCount.toLocaleString('en-US'),
    followingLabel: followingCount === null ? '—' : followingCount.toLocaleString('en-US'),
    badges: labels,
    badgeOverflow: Math.max(0, (Array.isArray(badges) ? badges.length : 0) - labels.length),
    topPosts: posts,
    footer: name ? 'banksia.io/@' + name : 'banksia.io',
    accent,
    background: '#080d11',
    surface: '#141a1e',
    text: '#e4eaed',
    muted: '#90a4ae',
    border: '#2a3942',
    fonts: {
      label: '700 22px Roboto, "Helvetica Neue", Arial, sans-serif',
      name: '700 72px Roboto, "Helvetica Neue", Arial, sans-serif',
      age: '600 28px Roboto, "Helvetica Neue", Arial, sans-serif',
      stat: '700 34px Roboto, "Helvetica Neue", Arial, sans-serif',
      statLabel: '700 18px Roboto, "Helvetica Neue", Arial, sans-serif',
      body: '24px Roboto, "Helvetica Neue", Arial, sans-serif',
      small: '20px Roboto, "Helvetica Neue", Arial, sans-serif',
      footer: '22px ui-monospace, SFMono-Regular, Menlo, monospace'
    }
  }
}

function ellipsize (ctx, text, maxWidth) {
  const value = String(text || '')
  if (ctx.measureText(value).width <= maxWidth) return value
  let trimmed = value
  while (trimmed && ctx.measureText(trimmed + '…').width > maxWidth) trimmed = trimmed.slice(0, -1)
  return trimmed.trimEnd() + '…'
}

function roundRect (ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + r)
  ctx.lineTo(x + width, y + height - r)
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  ctx.lineTo(x + r, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

/** Draw the vibe card onto a 2D canvas context. */
export function drawVibeCard (ctx, model) {
  const { width, height } = model
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = model.background
  ctx.fillRect(0, 0, width, height)

  // Accent atmosphere.
  ctx.save()
  ctx.globalAlpha = 0.18
  ctx.fillStyle = model.accent
  ctx.beginPath()
  ctx.arc(1080, 80, 180, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 0.08
  ctx.beginPath()
  ctx.arc(950, 620, 260, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.textBaseline = 'alphabetic'

  ctx.font = model.fonts.label
  ctx.fillStyle = model.accent
  if ('letterSpacing' in ctx) ctx.letterSpacing = '4px'
  ctx.fillText('BANKSIA VIBE CARD', 72, 78)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'

  ctx.font = model.fonts.name
  ctx.fillStyle = model.text
  ctx.fillText(ellipsize(ctx, model.name, 780), 72, 172)

  ctx.font = model.fonts.age
  ctx.fillStyle = model.muted
  ctx.fillText(ellipsize(ctx, model.stillHere + ' · ' + model.age, 820), 72, 220)

  // Stats.
  const stats = [
    { label: 'FOLLOWERS', value: model.followersLabel },
    { label: 'FOLLOWING', value: model.followingLabel },
    { label: 'ON HIVE SINCE', value: model.joinYear ? String(model.joinYear) : '—' }
  ]
  stats.forEach((stat, index) => {
    const x = 72 + index * 220
    ctx.font = model.fonts.stat
    ctx.fillStyle = model.text
    ctx.fillText(stat.value, x, 306)
    ctx.font = model.fonts.statLabel
    ctx.fillStyle = model.muted
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2px'
    ctx.fillText(stat.label, x, 332)
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
  })

  // Top posts.
  ctx.font = model.fonts.label
  ctx.fillStyle = model.accent
  if ('letterSpacing' in ctx) ctx.letterSpacing = '3px'
  ctx.fillText('TOP POSTS', 72, 390)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'

  if (model.topPosts.length) {
    model.topPosts.forEach((post, index) => {
      const y = 430 + index * 46
      ctx.font = model.fonts.small
      ctx.fillStyle = model.muted
      ctx.fillText(String(index + 1), 72, y)
      ctx.font = model.fonts.body
      ctx.fillStyle = model.text
      ctx.fillText(ellipsize(ctx, post.title, 760), 108, y)
      ctx.font = model.fonts.small
      ctx.fillStyle = model.accent
      const payout = post.payoutHbd > 0 ? post.payoutHbd.toFixed(2) + ' HBD' : '—'
      const payoutWidth = ctx.measureText(payout).width
      ctx.fillText(payout, width - 72 - payoutWidth, y)
    })
  } else {
    ctx.font = model.fonts.body
    ctx.fillStyle = model.muted
    ctx.fillText('No published posts yet.', 72, 430)
  }

  // Badges.
  if (model.badges.length) {
    let x = 72
    const y = 566
    ctx.font = model.fonts.small
    model.badges.forEach(badge => {
      const text = ellipsize(ctx, badge, 190)
      const textWidth = ctx.measureText(text).width
      const chipWidth = textWidth + 26
      if (x + chipWidth > width - 300) return
      ctx.fillStyle = model.surface
      roundRect(ctx, x, y - 20, chipWidth, 30, 15)
      ctx.fill()
      ctx.strokeStyle = model.border
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.fillStyle = model.text
      ctx.fillText(text, x + 13, y)
      x += chipWidth + 10
    })
    if (model.badgeOverflow > 0) {
      ctx.fillStyle = model.muted
      ctx.fillText('+' + model.badgeOverflow + ' more', x, y)
    }
  }

  ctx.fillStyle = model.border
  ctx.fillRect(72, 586, width - 144, 1)
  ctx.font = model.fonts.footer
  ctx.fillStyle = model.accent
  ctx.fillText(model.footer, 72, 616)
}

function canvasBlob (model) {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('The vibe card can only be generated in a browser.'))
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = model.width
    canvas.height = model.height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      reject(new Error('This browser cannot render the vibe card.'))
      return
    }
    drawVibeCard(ctx, model)
    canvas.toBlob(blob => {
      if (!blob) reject(new Error('Could not encode the vibe card.'))
      else resolve(blob)
    }, 'image/png')
  })
}

/** Render a prepared model to a PNG Blob. */
export function renderVibeCardBlob (model) {
  return canvasBlob(model)
}

/** Build and render a vibe card from raw inputs. */
export function createVibeCardBlob (input) {
  return renderVibeCardBlob(buildVibeCardModel(input))
}

/** Fetch the card inputs. Missing optional reads degrade to empty values. */
export async function fetchVibeCardInputs (accountName, {
  theme = null,
  fetchAccountFn = fetchAccount,
  fetchFollowCountFn = fetchFollowCount,
  fetchPostsFn = fetchAccountPosts,
  resolveBadgesFn = resolveProfileBadges,
  force = false,
  pages = VIBE_POST_MAX_PAGES
} = {}) {
  const name = normalizeAccount(accountName)
  if (!name) throw new Error('A Hive account is required for a vibe card.')

  const [accountResult, followResult, postsResult] = await Promise.allSettled([
    fetchAccountFn(name, { force }),
    fetchFollowCountFn(name, { force }),
    fetchVibeTopPosts(name, { fetchPostsFn, force, pages })
  ])

  if (accountResult.status !== 'fulfilled' || !accountResult.value) {
    throw new Error('Could not load @' + name + ' from Hive.')
  }

  const account = accountResult.value
  const resolvedTheme = theme || readAccountTheme(account).theme
  const followCount = followResult.status === 'fulfilled' ? followResult.value : null
  const topPosts = postsResult.status === 'fulfilled' ? postsResult.value : []

  let badges
  try {
    badges = await resolveBadgesFn(resolvedTheme, name, { force })
  } catch {
    badges = []
  }

  return {
    account,
    theme: resolvedTheme,
    followCount,
    topPosts,
    badges
  }
}

/** Walk recent posts and return the best few by payout. */
export async function fetchVibeTopPosts (account, {
  fetchPostsFn = fetchAccountPosts,
  force = false,
  pages = VIBE_POST_MAX_PAGES
} = {}) {
  const name = normalizeAccount(account)
  if (!name) return []
  const limit = VIBE_POST_PAGE_SIZE
  const pageCount = Math.max(1, Math.min(20, Number(pages) || VIBE_POST_MAX_PAGES))
  const seen = new Set()
  const posts = []
  let cursor = null
  for (let page = 0; page < pageCount; page += 1) {
    const params = { sort: 'posts', account: name, limit }
    if (cursor) {
      params.start_author = cursor.author
      params.start_permlink = cursor.permlink
    }
    const rows = await fetchPostsFn(params, { force })
    const list = Array.isArray(rows) ? rows : []
    for (const post of list) {
      if (!post || !post.permlink) continue
      const key = String(post.author || name) + '/' + post.permlink
      if (seen.has(key)) continue
      seen.add(key)
      posts.push(post)
    }
    if (list.length < limit) break
    const last = list[list.length - 1]
    if (!last || !last.author || !last.permlink) break
    cursor = { author: last.author, permlink: last.permlink }
  }
  return vibeTopPosts(posts)
}

export default buildVibeCardModel
