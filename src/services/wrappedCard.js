// Canvas renderer for the Hive Wrapped share card.
//
// The page owns the data; this module only turns the Wrapped summary into a
// 1200x630 PNG. Keeping the model pure means the card can be previewed,
// tested and rendered without a network read.

import { wrapTextLines } from './blogSocialCard'

export const WRAPPED_CARD_WIDTH = 1200
export const WRAPPED_CARD_HEIGHT = 630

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
  const firstPost = summary?.posts?.first || null
  const lastPost = summary?.posts?.last || null
  const controversial = summary?.controversial || null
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
    ? (summary?.posts?.count || 0) + ' posts · ' + (firstPost ? firstPost.title : lastPost.title)
    : 'No posts this year'

  return {
    width: WRAPPED_CARD_WIDTH,
    height: WRAPPED_CARD_HEIGHT,
    author,
    year,
    name: displayName,
    tagLabel,
    replyLabel,
    replyDetail,
    discussedLabel,
    discussedDetail,
    hpLabel,
    postLine,
    controversial,
    stats: [
      { label: 'TOP TAGS', value: tagLabel, detail: tags.length ? '' : 'Start posting to fill this in' },
      { label: 'REPLIED MOST', value: replyLabel, detail: replyDetail },
      { label: 'MOST DISCUSSED', value: discussedLabel, detail: discussedDetail },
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
      label: '700 22px Roboto, "Helvetica Neue", Arial, sans-serif',
      name: '700 60px Roboto, "Helvetica Neue", Arial, sans-serif',
      year: '800 132px Roboto, "Helvetica Neue", Arial, sans-serif',
      lead: '500 26px Roboto, "Helvetica Neue", Arial, sans-serif',
      stat: '700 32px Roboto, "Helvetica Neue", Arial, sans-serif',
      statLabel: '700 17px Roboto, "Helvetica Neue", Arial, sans-serif',
      detail: '19px Roboto, "Helvetica Neue", Arial, sans-serif',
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
  ctx.fillText('HIVE WRAPPED', 72, 76)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'

  ctx.font = model.fonts.year
  ctx.fillStyle = model.accent
  const yearWidth = ctx.measureText(model.year).width
  ctx.fillText(model.year, width - 72 - yearWidth, 164)

  ctx.font = model.fonts.name
  ctx.fillStyle = model.text
  ctx.fillText(ellipsize(ctx, model.name, 690), 72, 158)

  ctx.font = model.fonts.lead
  ctx.fillStyle = model.muted
  ctx.fillText(ellipsize(ctx, model.postLine, 1000), 72, 210)

  // Four stat blocks.
  const columns = [72, 582]
  const rows = [286, 404]
  model.stats.forEach((stat, index) => {
    const x = columns[index % 2]
    const y = rows[Math.floor(index / 2)]
    ctx.fillStyle = model.surface
    roundRect(ctx, x, y - 34, 546, 92, 12)
    ctx.fill()
    ctx.strokeStyle = model.border
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.font = model.fonts.statLabel
    ctx.fillStyle = model.highlight
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2px'
    ctx.fillText(stat.label, x + 22, y - 8)
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'

    ctx.font = model.fonts.stat
    ctx.fillStyle = model.text
    ctx.fillText(ellipsize(ctx, stat.value, 500), x + 22, y + 30)

    if (stat.detail) {
      ctx.font = model.fonts.detail
      ctx.fillStyle = model.muted
      ctx.fillText(ellipsize(ctx, stat.detail, 500), x + 22, y + 52)
    }
  })

  if (model.controversial) {
    const label = 'Most controversial: ' + model.controversial.title
    ctx.font = model.fonts.detail
    ctx.fillStyle = model.muted
    ctx.fillText(ellipsize(ctx, label, 1000), 72, 540)
  }

  ctx.fillStyle = model.border
  ctx.fillRect(72, 568, width - 144, 1)
  ctx.font = model.fonts.footer
  ctx.fillStyle = model.highlight
  ctx.fillText(model.footer, 72, 606)
}

function canvasBlob (model) {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('The Wrapped card can only be generated in a browser.'))
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = model.width
    canvas.height = model.height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      reject(new Error('This browser cannot render the Wrapped card.'))
      return
    }
    drawWrappedCard(ctx, model)
    canvas.toBlob(blob => {
      if (!blob) reject(new Error('Could not encode the Wrapped card.'))
      else resolve(blob)
    }, 'image/png')
  })
}

/** Render a prepared model to a PNG Blob. */
export function renderWrappedCardBlob (model) {
  return canvasBlob(model)
}

/** Build and render a Wrapped card from raw inputs. */
export function createWrappedCardBlob (input) {
  return renderWrappedCardBlob(buildWrappedCardModel(input))
}

// Kept for callers that want measured wrapping in future card variants.
export { wrapTextLines }

export default buildWrappedCardModel
