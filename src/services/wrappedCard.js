// Canvas renderer for the Hive Wrapped share card.
//
// The page owns the data; this module only turns the Wrapped summary into a
// 1200x630 PNG. Keeping the model pure means the card can be previewed,
// tested and rendered without a network read.

import { wrapTextLines } from './blog/blogSocialCard'

export const WRAPPED_CARD_WIDTH = 1200
export const WRAPPED_CARD_HEIGHT = 630
export const WRAPPED_STORY_WIDTH = 1080
export const WRAPPED_STORY_HEIGHT = 1920

function compactNumber (value, digits = 0) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  return number.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })
}

function signedHp (value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const sign = number > 0 ? '+' : ''
  return sign + compactNumber(number, number >= 100 ? 0 : 1) + ' HP'
}

export function buildWrappedCardModel ({
  account = null,
  summary = null
} = {}) {
  const author = String(summary?.author || account?.name || '').trim().toLowerCase()
  const year = String(summary?.year || new Date().getUTCFullYear())
  const tags = Array.isArray(summary?.tags) ? summary.tags : []
  const replies = summary?.replies || {}
  const discussed = summary?.discussed || null
  const hp = summary?.hp || {}
  const words = summary?.words || {}
  const rhythm = summary?.rhythm || {}
  const months = (Array.isArray(rhythm.monthly) ? rhythm.monthly : []).map(row => ({
    label: row.label || '',
    posts: Number(row.posts) || 0,
    comments: Number(row.comments) || 0,
    votes: Number(row.votes) || 0
  }))
  const archetype = summary?.archetype || null
  const communities = Array.isArray(summary?.communities) ? summary.communities : []
  const community = communities[0] || null
  const supporter = Array.isArray(summary?.supporters?.top) ? summary.supporters.top[0] : null
  const firstPost = summary?.posts?.first || null
  const lastPost = summary?.posts?.last || null
  const controversial = summary?.controversial || null
  const postCount = Number(summary?.posts?.count) || 0
  const displayName = author ? '@' + author : 'A Hive account'
  const tagLabel = tags.length
    ? tags.slice(0, 3).map(tag => '#' + tag.tag).join('  ')
    : 'No tags yet'
  const replyLabel = replies.top?.account ? '@' + replies.top.account : 'No replies yet'
  const replyDetail = replies.top?.count ? replies.top.count + ' replies' : ''
  const discussedLabel = discussed?.comments
    ? discussed.comments + (discussed.comments === 1 ? ' reply' : ' replies')
    : 'No replies yet'
  const discussedDetail = discussed?.title || 'Start a conversation'
  const hpLabel = hp.grown ? signedHp(hp.grown) : 'No HP change'
  const postLine = firstPost || lastPost
    ? postCount + ' posts · ' + (firstPost ? firstPost.title : lastPost.title)
    : 'No posts this year'
  const communityLabel = community
    ? (community.title || community.id)
    : 'No community'
  const communityDetail = community
    ? (community.id + ' · ' + community.count + (community.count === 1 ? ' post' : ' posts'))
    : 'Post inside a community to claim one'
  const supporterLabel = supporter?.account ? '@' + supporter.account : 'No votes yet'
  const supporterDetail = supporter?.account
    ? compactNumber(supporter.votes) + ' votes · ' + compactNumber(supporter.estimatedHbd, 2) + ' HBD est.'
    : ''
  const leadLine = postCount || words.total || rhythm.activeDays
    ? [
        postCount + (postCount === 1 ? ' post' : ' posts'),
        words.total ? compactNumber(words.total) + ' words' : '',
        rhythm.activeDays ? rhythm.activeDays + ' active days' : ''
      ].filter(Boolean).join(' · ')
    : 'A quiet year on Hive'

  return {
    width: WRAPPED_CARD_WIDTH,
    height: WRAPPED_CARD_HEIGHT,
    author,
    year,
    name: displayName,
    archetypeTitle: archetype?.title || '',
    archetypeTagline: archetype?.tagline || '',
    leadLine,
    tagLabel,
    replyLabel,
    replyDetail,
    discussedLabel,
    discussedDetail,
    hpLabel,
    postLine,
    controversial,
    months,
    stats: [
      { label: 'POSTS', value: String(postCount), detail: words.total ? compactNumber(words.total) + ' words' : '' },
      { label: 'REPLIES', value: String(Number(replies.count) || 0), detail: replies.received ? compactNumber(replies.received) + ' received' : '' },
      { label: 'MOST DISCUSSED', value: discussedLabel, detail: discussedDetail },
      { label: 'TOP COMMUNITY', value: communityLabel, detail: communityDetail },
      { label: 'TOP BOOSTER', value: supporterLabel, detail: supporterDetail },
      { label: 'HP GROWN', value: hpLabel, detail: hp.rewards ? compactNumber(hp.rewards, 1) + ' HP from rewards' : '' }
    ],
    footer: author ? 'banksia.io/@' + author + '/wrapped/' + year : 'banksia.io/wrapped',
    accent: '#e31337',
    highlight: '#ffb74d',
    background: '#080d11',
    surface: '#141a1e',
    text: '#e4eaed',
    muted: '#90a4ae',
    border: '#2a3942',
    fonts: {
      label: '700 20px Roboto, "Helvetica Neue", Arial, sans-serif',
      name: '700 56px Roboto, "Helvetica Neue", Arial, sans-serif',
      year: '800 120px Roboto, "Helvetica Neue", Arial, sans-serif',
      badge: '700 22px Roboto, "Helvetica Neue", Arial, sans-serif',
      lead: '500 24px Roboto, "Helvetica Neue", Arial, sans-serif',
      stat: '700 26px Roboto, "Helvetica Neue", Arial, sans-serif',
      statLabel: '700 14px Roboto, "Helvetica Neue", Arial, sans-serif',
      detail: '16px Roboto, "Helvetica Neue", Arial, sans-serif',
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

/** Draw the Wrapped card onto a 2D canvas context. */
export function drawWrappedCard (ctx, model) {
  const { width, height } = model
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = model.background
  ctx.fillRect(0, 0, width, height)

  // Subtle dot grid and accent top bar.
  ctx.save()
  ctx.globalAlpha = 0.28
  ctx.fillStyle = model.border
  for (let y = 40; y < height; y += 40) {
    for (let x = 40; x < width; x += 40) ctx.fillRect(x, y, 1.5, 1.5)
  }
  ctx.restore()
  const topBar = ctx.createLinearGradient(0, 0, width, 0)
  topBar.addColorStop(0, model.accent)
  topBar.addColorStop(0.55, model.highlight)
  topBar.addColorStop(1, model.accent)
  ctx.fillStyle = topBar
  ctx.fillRect(0, 0, width, 8)

  // Seasonal glow.
  ctx.save()
  ctx.globalAlpha = 0.2
  ctx.fillStyle = model.accent
  ctx.beginPath()
  ctx.arc(1040, 90, 210, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 0.09
  ctx.fillStyle = model.highlight
  ctx.beginPath()
  ctx.arc(1140, 560, 260, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.textBaseline = 'alphabetic'

  ctx.font = model.fonts.label
  ctx.fillStyle = model.highlight
  if ('letterSpacing' in ctx) ctx.letterSpacing = '4px'
  ctx.fillText('HIVE WRAPPED', 72, 66)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'

  ctx.font = model.fonts.year
  ctx.fillStyle = model.accent
  const yearWidth = ctx.measureText(model.year).width
  ctx.fillText(model.year, width - 72 - yearWidth, 150)

  ctx.font = model.fonts.name
  ctx.fillStyle = model.text
  ctx.fillText(ellipsize(ctx, model.name, 690), 72, 138)

  if (model.archetypeTitle) {
    ctx.font = model.fonts.badge
    const badgeWidth = Math.min(660, ctx.measureText(model.archetypeTitle).width + 44)
    roundRect(ctx, 72, 162, badgeWidth, 44, 22)
    ctx.fillStyle = model.surface
    ctx.fill()
    ctx.strokeStyle = model.accent
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = model.highlight
    ctx.fillText(ellipsize(ctx, model.archetypeTitle, badgeWidth - 44), 94, 192)
  }

  ctx.font = model.fonts.lead
  ctx.fillStyle = model.muted
  ctx.fillText(ellipsize(ctx, model.leadLine, 1000), 72, 240)

  // Six stat blocks in a 3x2 grid.
  const columns = [72, 430, 788]
  const rows = [258, 368]
  const cardWidth = 340
  const cardHeight = 96
  model.stats.slice(0, 6).forEach((stat, index) => {
    const x = columns[index % 3]
    const y = rows[Math.floor(index / 3)]
    ctx.fillStyle = model.surface
    roundRect(ctx, x, y, cardWidth, cardHeight, 12)
    ctx.fill()
    ctx.strokeStyle = model.border
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.font = model.fonts.statLabel
    ctx.fillStyle = model.highlight
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px'
    ctx.fillText(stat.label, x + 18, y + 26)
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'

    ctx.font = model.fonts.stat
    ctx.fillStyle = model.text
    ctx.fillText(ellipsize(ctx, stat.value, cardWidth - 36), x + 18, y + 59)

    if (stat.detail) {
      ctx.font = model.fonts.detail
      ctx.fillStyle = model.muted
      ctx.fillText(ellipsize(ctx, stat.detail, cardWidth - 36), x + 18, y + 81)
    }
  })

  if (model.controversial) {
    const label = 'Most controversial: ' + model.controversial.title
    ctx.font = model.fonts.detail
    ctx.fillStyle = model.muted
    ctx.fillText(ellipsize(ctx, label, 1000), 72, 506)
  }

  ctx.fillStyle = model.border
  ctx.fillRect(72, 530, width - 144, 1)
  ctx.font = model.fonts.footer
  ctx.fillStyle = model.highlight
  ctx.fillText(model.footer, 72, 580)
}

/** Draw a 9:16 story version of the Wrapped card for Instagram, Warpcast or Stories. */
export function drawWrappedStoryCard (ctx, model) {
  const width = WRAPPED_STORY_WIDTH
  const height = WRAPPED_STORY_HEIGHT

  ctx.clearRect(0, 0, width, height)
  const background = ctx.createLinearGradient(0, 0, 0, height)
  background.addColorStop(0, model.background)
  background.addColorStop(0.6, model.surface)
  background.addColorStop(1, model.background)
  ctx.fillStyle = background
  ctx.fillRect(0, 0, width, height)

  // Dot grid.
  ctx.save()
  ctx.globalAlpha = 0.28
  ctx.fillStyle = model.border
  for (let y = 48; y < height; y += 48) {
    for (let x = 48; x < width; x += 48) ctx.fillRect(x, y, 1.8, 1.8)
  }
  ctx.restore()

  // Corner glows.
  ctx.save()
  const topGlow = ctx.createRadialGradient(930, 150, 0, 930, 150, 520)
  topGlow.addColorStop(0, model.accent)
  topGlow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.globalAlpha = 0.42
  ctx.fillStyle = topGlow
  ctx.fillRect(0, 0, width, height)
  const bottomGlow = ctx.createRadialGradient(120, 1700, 0, 120, 1700, 520)
  bottomGlow.addColorStop(0, model.highlight)
  bottomGlow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.globalAlpha = 0.16
  ctx.fillStyle = bottomGlow
  ctx.fillRect(0, 0, width, height)
  ctx.restore()

  const accentBar = ctx.createLinearGradient(0, 0, width, 0)
  accentBar.addColorStop(0, model.accent)
  accentBar.addColorStop(0.55, model.highlight)
  accentBar.addColorStop(1, model.accent)
  ctx.fillStyle = accentBar
  ctx.fillRect(0, 0, width, 12)

  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  ctx.font = '700 26px Roboto, "Helvetica Neue", Arial, sans-serif'
  ctx.fillStyle = model.highlight
  if ('letterSpacing' in ctx) ctx.letterSpacing = '6px'
  ctx.fillText('HIVE WRAPPED', 72, 128)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'

  ctx.font = '800 150px Roboto, "Helvetica Neue", Arial, sans-serif'
  ctx.fillStyle = model.accent
  const yearWidth = ctx.measureText(model.year).width
  ctx.fillText(model.year, width - 72 - yearWidth, 214)

  ctx.font = '700 78px Roboto, "Helvetica Neue", Arial, sans-serif'
  ctx.fillStyle = model.text
  ctx.fillText(ellipsize(ctx, model.name, 900), 72, 304)

  if (model.archetypeTitle) {
    ctx.font = '700 42px Roboto, "Helvetica Neue", Arial, sans-serif'
    const badgeWidth = Math.min(900, ctx.measureText(model.archetypeTitle).width + 64)
    roundRect(ctx, 72, 340, badgeWidth, 76, 38)
    ctx.fillStyle = model.surface
    ctx.fill()
    ctx.strokeStyle = model.accent
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.fillStyle = model.highlight
    ctx.fillText(ellipsize(ctx, model.archetypeTitle, badgeWidth - 64), 104, 393)
  }

  if (model.archetypeTagline) {
    ctx.font = '400 28px Roboto, "Helvetica Neue", Arial, sans-serif'
    ctx.fillStyle = model.muted
    const lines = wrapTextLines(model.archetypeTagline, width - 144, 2, text => ctx.measureText(text).width)
    lines.forEach((line, index) => ctx.fillText(line, 72, 466 + index * 38))
  }

  ctx.font = '500 30px Roboto, "Helvetica Neue", Arial, sans-serif'
  ctx.fillStyle = model.text
  ctx.fillText(ellipsize(ctx, model.leadLine, width - 144), 72, 570)

  // Six stat blocks in a 2x3 grid.
  const columns = [72, 556]
  const rows = [620, 812, 1004]
  const cardWidth = 452
  const cardHeight = 160
  model.stats.slice(0, 6).forEach((stat, index) => {
    const x = columns[index % 2]
    const y = rows[Math.floor(index / 2)]
    ctx.fillStyle = model.surface
    roundRect(ctx, x, y, cardWidth, cardHeight, 20)
    ctx.fill()
    ctx.strokeStyle = model.border
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.font = '700 20px Roboto, "Helvetica Neue", Arial, sans-serif'
    ctx.fillStyle = model.highlight
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2px'
    ctx.fillText(stat.label, x + 28, y + 42)
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'

    ctx.font = '700 42px Roboto, "Helvetica Neue", Arial, sans-serif'
    ctx.fillStyle = model.text
    ctx.fillText(ellipsize(ctx, stat.value, cardWidth - 56), x + 28, y + 96)

    if (stat.detail) {
      ctx.font = '22px Roboto, "Helvetica Neue", Arial, sans-serif'
      ctx.fillStyle = model.muted
      ctx.fillText(ellipsize(ctx, stat.detail, cardWidth - 56), x + 28, y + 131)
    }
  })

  // Monthly rhythm panel.
  const panelX = 72
  const panelY = 1196
  const panelWidth = width - 144
  const panelHeight = 330
  ctx.fillStyle = model.surface
  roundRect(ctx, panelX, panelY, panelWidth, panelHeight, 20)
  ctx.fill()
  ctx.strokeStyle = model.border
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.font = '700 20px Roboto, "Helvetica Neue", Arial, sans-serif'
  ctx.fillStyle = model.highlight
  if ('letterSpacing' in ctx) ctx.letterSpacing = '2px'
  ctx.fillText('MONTHLY RHYTHM', panelX + 28, panelY + 42)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'

  const chartX = panelX + 32
  const chartWidth = panelWidth - 64
  const baseline = panelY + 262
  const maxHeight = 150
  ctx.fillStyle = model.border
  ctx.fillRect(chartX, baseline, chartWidth, 1)

  if (model.months.length) {
    const values = model.months.map(month => Math.max(month.posts + month.comments, month.votes))
    const maxValue = Math.max(1, ...values)
    const slot = chartWidth / 12
    model.months.slice(0, 12).forEach((month, index) => {
      const center = chartX + slot * index + slot / 2
      const writing = month.posts + month.comments
      const writingHeight = Math.round((writing / maxValue) * maxHeight)
      const votesHeight = Math.round((month.votes / maxValue) * maxHeight)
      if (writingHeight > 0) {
        ctx.fillStyle = model.accent
        roundRect(ctx, center - 22, baseline - writingHeight, 18, writingHeight, 6)
        ctx.fill()
      }
      if (votesHeight > 0) {
        ctx.fillStyle = model.highlight
        roundRect(ctx, center + 4, baseline - votesHeight, 14, votesHeight, 5)
        ctx.fill()
      }
      ctx.font = '600 18px Roboto, "Helvetica Neue", Arial, sans-serif'
      ctx.fillStyle = model.muted
      ctx.textAlign = 'center'
      ctx.fillText(month.label, center, baseline + 30)
      ctx.textAlign = 'left'
    })
  } else {
    ctx.font = '24px Roboto, "Helvetica Neue", Arial, sans-serif'
    ctx.fillStyle = model.muted
    ctx.fillText('No monthly activity recorded.', panelX + 32, panelY + 150)
  }

  if (model.controversial) {
    ctx.font = '24px Roboto, "Helvetica Neue", Arial, sans-serif'
    ctx.fillStyle = model.muted
    ctx.fillText(ellipsize(ctx, 'Most controversial: ' + model.controversial.title, width - 144), 72, 1600)
  }

  ctx.fillStyle = model.border
  ctx.fillRect(72, 1650, width - 144, 2)
  ctx.font = '700 32px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillStyle = model.highlight
  ctx.fillText(ellipsize(ctx, model.footer, width - 144), 72, 1718)
  ctx.font = '24px Roboto, "Helvetica Neue", Arial, sans-serif'
  ctx.fillStyle = model.muted
  ctx.fillText('Computed locally from public Hive data — no backend, no keys.', 72, 1770)
}

function canvasBlob (model, draw, width, height) {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('The Wrapped card can only be generated in a browser.'))
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      reject(new Error('This browser cannot render the Wrapped card.'))
      return
    }
    draw(ctx, model)
    canvas.toBlob(blob => {
      if (!blob) reject(new Error('Could not encode the Wrapped card.'))
      else resolve(blob)
    }, 'image/png')
  })
}

/** Render a prepared model to a PNG Blob. */
export function renderWrappedCardBlob (model) {
  return canvasBlob(model, drawWrappedCard, model.width, model.height)
}

/** Render the 9:16 story variant of a prepared model to a PNG Blob. */
export function renderWrappedStoryBlob (model) {
  return canvasBlob(model, drawWrappedStoryCard, WRAPPED_STORY_WIDTH, WRAPPED_STORY_HEIGHT)
}

/** Build and render a Wrapped card from raw inputs. */
export function createWrappedCardBlob (input) {
  return renderWrappedCardBlob(buildWrappedCardModel(input))
}

// Kept for callers that want measured wrapping in future card variants.
export { wrapTextLines }
