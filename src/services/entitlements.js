// Runtime-neutral entitlement contracts.
//
// Shared by the SPA, the origin metadata service and the entitlement control
// plane. This module owns the memo schema, the HOM product schema and the
// billing lifecycle so those surfaces cannot drift.
//
// An entitlement is one paid (or granted) capability attached to one subject:
// a hostname, a Hive account or a named feature. A payment only counts when the
// memo names the same product, kind, subject and paying account, and the amount
// covers the product price.

import { formatHbdAmount } from './hiveAmounts.js'
import { isValidHiveAccountName } from './blogHost.js'

export const ENTITLEMENT_MEMO_VERSION = 1
export const ENTITLEMENT_MEMO_MAX_BYTES = 2048
export const ENTITLEMENT_RECURRENCE_MIN_HOURS = 24
export const ENTITLEMENT_RECURRENCE_MAX_HOURS = 8760
export const ENTITLEMENT_PRODUCT_STATUS = Object.freeze([1, 2, 3])

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

const PRODUCT_REF_RE = /^([a-z][a-z0-9.-]{2,15})\/([a-z0-9][a-z0-9._-]{0,255})$/
const KIND_RE = /^[a-z][a-z0-9_]{1,31}$/
const SUBJECT_RE = /^[a-z0-9][a-z0-9._:-]{0,199}$/

export const ENTITLEMENT_STATUS = Object.freeze({
  PENDING: 'pending',
  ACTIVE: 'active',
  GRACE: 'grace',
  DEGRADED: 'degraded',
  SUSPENDED: 'suspended',
  EXPIRED: 'expired',
  REVOKED: 'revoked'
})

export const ENTITLEMENT_GATE = Object.freeze({
  OPEN: 'open',
  PENDING: 'pending',
  BLOCKED: 'blocked'
})

export const ENTITLEMENT_STATUS_LABELS = Object.freeze({
  pending: 'Pending',
  active: 'Active',
  grace: 'Payment due',
  degraded: 'Degraded',
  suspended: 'Suspended',
  expired: 'Expired',
  revoked: 'Revoked'
})

function isPlainObject (value) {
  return Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

function normalizeAccountName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function byteLength (value) {
  try {
    const text = typeof value === 'string' ? value : JSON.stringify(value)
    if (typeof text !== 'string') return 0
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length
    return text.length
  } catch {
    return 0
  }
}

function timeMs (value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const text = String(value || '').trim()
  if (!text) return 0
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

function iso (value) {
  const time = timeMs(value)
  return time ? new Date(time).toISOString() : ''
}

function metadataOf (value) {
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return isPlainObject(parsed) ? parsed : null
    } catch {
      return null
    }
  }
  if (!isPlainObject(value)) return null
  if (isPlainObject(value.post) && value.post.json_metadata !== undefined) return metadataOf(value.post)
  if (value.json_metadata !== undefined) {
    const meta = value.json_metadata
    if (typeof meta === 'string') {
      try {
        const parsed = JSON.parse(meta)
        return isPlainObject(parsed) ? parsed : null
      } catch {
        return null
      }
    }
    return isPlainObject(meta) ? meta : null
  }
  return value
}

function postOf (value) {
  if (isPlainObject(value) && isPlainObject(value.post)) return value.post
  return isPlainObject(value) ? value : {}
}

function tagList (value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const tags = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const tag = item.trim()
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    tags.push(tag)
    if (tags.length >= 6) break
  }
  return tags
}

/** Lowercase a plan kind (`custom_domain`, `vault_relay`, …). */
export function normalizeEntitlementKind (value) {
  const text = String(value || '').trim().toLowerCase()
  return KIND_RE.test(text) ? text : ''
}

/**
 * Parse one `author/permlink` product reference.
 *
 * @returns {{ author: string, permlink: string, ref: string }|null}
 */
export function normalizeProductRef (value) {
  if (typeof value !== 'string') return null
  const text = value.trim().toLowerCase()
  const match = text.match(PRODUCT_REF_RE)
  if (!match) return null
  if (!isValidHiveAccountName(match[1])) return null
  return { author: match[1], permlink: match[2], ref: match[1] + '/' + match[2] }
}

/**
 * Normalize a subject without knowing its plan type.
 *
 * The plan's own normalizer (hostname or account name) applies the stricter
 * rule; this only keeps arbitrary subjects lowercase, bounded and unstyled.
 */
export function normalizeSubjectValue (value) {
  const text = String(value || '').trim().toLowerCase().replace(/^@/, '')
  if (!text || text.length > 200) return ''
  if (!SUBJECT_RE.test(text)) return ''
  if (/[._:-]$/.test(text)) return ''
  return text
}

/** Keep recurrence inside Hive's 24h..730-day recurrent transfer range. */
export function normalizeEntitlementRecurrenceHours (value) {
  const hours = Number(value)
  if (!Number.isInteger(hours)) return 0
  if (hours < ENTITLEMENT_RECURRENCE_MIN_HOURS || hours > ENTITLEMENT_RECURRENCE_MAX_HOURS) return 0
  return hours
}

/** Stable entitlement identity. */
export function entitlementId (kind, subject) {
  const cleanKind = normalizeEntitlementKind(kind)
  const cleanSubject = normalizeSubjectValue(subject)
  return cleanKind && cleanSubject ? cleanKind + ':' + cleanSubject : ''
}

/**
 * Build the HOM memo that binds a payment to one entitlement.
 *
 * `custom_domain` also emits the legacy `host`/`blog` fields so the deployed
 * custom-domain control plane keeps understanding new payments during a
 * migration. New plans only need a subject and an account.
 */
export function buildEntitlementMemo ({ product, kind, subject, account, plan } = {}) {
  const ref = normalizeProductRef(product)
  const owner = normalizeAccountName(account)
  const cleanKind = normalizeEntitlementKind(kind)
  const cleanSubject = normalizeSubjectValue(subject)
  if (!ref || !cleanKind || !cleanSubject) return null
  if (!isValidHiveAccountName(owner)) return null

  const extension = {
    v: ENTITLEMENT_MEMO_VERSION,
    kind: cleanKind,
    subject: cleanSubject,
    account: owner
  }
  if (cleanKind === 'custom_domain') {
    extension.host = cleanSubject
    extension.blog = owner
    if (plan) extension.plan = String(plan).trim().toLowerCase()
  }

  const memo = JSON.stringify({
    product: ref.ref,
    quantity: 1,
    banksia: extension
  })
  return byteLength(memo) <= ENTITLEMENT_MEMO_MAX_BYTES ? memo : null
}

/**
 * Parse a HOM purchase memo as an entitlement payment.
 *
 * Unknown sibling keys are ignored. The legacy custom-domain shape
 * (`banksia.host` + `banksia.blog`) is accepted so existing domains can migrate
 * without re-paying.
 *
 * @returns {object|null}
 */
export function parseEntitlementMemo (memo) {
  if (typeof memo !== 'string' || !memo.trim()) return null
  if (byteLength(memo) > ENTITLEMENT_MEMO_MAX_BYTES) return null
  let parsed
  try {
    parsed = JSON.parse(memo)
  } catch {
    return null
  }
  if (!isPlainObject(parsed)) return null
  const ref = normalizeProductRef(parsed.product)
  const extension = parsed.banksia
  if (!ref || !isPlainObject(extension)) return null
  if (Number(extension.v) !== ENTITLEMENT_MEMO_VERSION) return null
  if (Number(parsed.quantity) !== 1) return null

  const kind = normalizeEntitlementKind(extension.kind)
  if (!kind) return null
  let subject = extension.subject
  let account = extension.account
  if (kind === 'custom_domain' && extension.host !== undefined) {
    subject = extension.host
    account = extension.blog
  }
  const owner = normalizeAccountName(account)
  const name = normalizeSubjectValue(subject)
  if (!isValidHiveAccountName(owner) || !name) return null

  return {
    product: ref.ref,
    author: ref.author,
    permlink: ref.permlink,
    quantity: 1,
    kind,
    subject: name,
    account: owner,
    plan: typeof extension.plan === 'string' ? extension.plan.trim().toLowerCase() : ''
  }
}

/**
 * Parse a Hive Open Market product as an entitlement plan.
 *
 * Price and recurrence always come from the on-chain product, never from
 * client metadata. A product can use the generic `banksia_entitlement`
 * extension or the legacy `banksia_custom_domain` extension.
 *
 * @returns {object|null}
 */
export function parseEntitlementProduct (postOrMetadata, { kind = '' } = {}) {
  const meta = metadataOf(postOrMetadata)
  if (!meta) return null
  if (String(meta.content_type || '').toLowerCase() !== 'product') return null
  if (String(meta.currency || '').toUpperCase() !== 'HIVE:HBD') return null
  const price = Number(meta.price)
  const priceLabel = formatHbdAmount(price)
  if (!priceLabel) return null
  const status = meta.status === undefined ? 1 : Number(meta.status)
  if (!ENTITLEMENT_PRODUCT_STATUS.includes(status)) return null

  const generic = meta.banksia_entitlement
  const legacy = meta.banksia_custom_domain
  let extension = null
  let extensionKind = ''
  let extensionName = ''
  if (isPlainObject(generic) && Number(generic.v) === 1) {
    extension = generic
    extensionKind = normalizeEntitlementKind(generic.kind)
    extensionName = 'banksia_entitlement'
  } else if (isPlainObject(legacy) && Number(legacy.v) === 1) {
    extension = legacy
    extensionKind = 'custom_domain'
    extensionName = 'banksia_custom_domain'
  }
  if (!extension || !extensionKind) return null
  if (kind && extensionKind !== String(kind).trim().toLowerCase()) return null

  const oneTime = extension.one_time === true
  let recurrenceHours
  if (oneTime) {
    if (meta.subscription === 1 || meta.subscription === true || String(meta.subscription) === '1') return null
    recurrenceHours = normalizeEntitlementRecurrenceHours(
      extension.period_hours === undefined ? extension.recurrence : extension.period_hours
    )
  } else {
    if (meta.subscription !== 1 && meta.subscription !== true && String(meta.subscription) !== '1') return null
    recurrenceHours = normalizeEntitlementRecurrenceHours(meta.subscription_recurrence)
  }
  if (!recurrenceHours) return null

  const post = postOf(postOrMetadata)
  const author = normalizeAccountName(post.author)
  const permlink = typeof post.permlink === 'string' ? post.permlink.trim().toLowerCase() : ''
  if (!isValidHiveAccountName(author) || !permlink) return null

  return {
    author,
    permlink,
    product: author + '/' + permlink,
    kind: extensionKind,
    extension: extensionName,
    title: typeof post.title === 'string' && post.title.trim() ? post.title.trim() : 'Banksia entitlement',
    price: Number(priceLabel.split(' ')[0]),
    priceLabel,
    currency: 'HBD',
    amount: priceLabel,
    recurrenceHours,
    oneTime,
    status,
    tags: tagList(meta.tags)
  }
}

/** True when a post is an entitlement product for the requested kind. */
export function isEntitlementProduct (postOrMetadata, options) {
  return Boolean(parseEntitlementProduct(postOrMetadata, options))
}

/**
 * Standard HOM metadata for an entitlement product.
 *
 * The operator publishes this from the seller account; the app only reads it.
 * Price and recurrence still come from the published post at verification time.
 */
export function buildEntitlementProductMetadata ({
  kind,
  price,
  recurrenceHours = 730,
  oneTime = false,
  status = 1,
  tags = []
} = {}) {
  const cleanKind = normalizeEntitlementKind(kind)
  const priceLabel = formatHbdAmount(price)
  if (!cleanKind || !priceLabel) return null
  const hours = normalizeEntitlementRecurrenceHours(recurrenceHours) || 730
  const productStatus = ENTITLEMENT_PRODUCT_STATUS.includes(Number(status)) ? Number(status) : 1
  const metadata = {
    content_type: 'product',
    version: 0.1,
    currency: 'HIVE:HBD',
    price: Number(priceLabel.split(' ')[0]),
    subscription: oneTime ? 0 : 1,
    status: productStatus,
    tags: tagList(tags && tags.length
      ? tags
      : ['entitlement', cleanKind.replace(/_/g, '-'), oneTime ? 'one-time' : 'subscription']),
    banksia_entitlement: { v: ENTITLEMENT_MEMO_VERSION, kind: cleanKind }
  }
  if (oneTime) {
    metadata.banksia_entitlement.one_time = true
    metadata.banksia_entitlement.period_hours = hours
  } else {
    metadata.subscription_recurrence = hours
  }
  return metadata
}

/**
 * `comment` operation that publishes an entitlement product.
 *
 * The caller signs it; this module never touches a key.
 *
 * @returns {[string, object]|null}
 */
export function buildEntitlementProductOperation ({
  account = 'banksia-io',
  permlink,
  title = '',
  body = '',
  kind,
  price,
  recurrenceHours = 730,
  oneTime = false,
  status = 1,
  tags = [],
  image = []
} = {}) {
  const owner = normalizeAccountName(account)
  const slug = String(permlink || '').trim().toLowerCase()
  if (!isValidHiveAccountName(owner) || !normalizeProductRef(owner + '/' + slug)) return null
  const metadata = buildEntitlementProductMetadata({ kind, price, recurrenceHours, oneTime, status, tags })
  if (!metadata) return null
  if (Array.isArray(image) && image.length) {
    const images = image.filter(item => typeof item === 'string' && item.trim()).slice(0, 4)
    if (images.length) metadata.image = images
  }
  const label = metadata.banksia_entitlement.kind.replace(/_/g, ' ')
  const text = String(body || '').trim() || 'Subscription access for ' + label + '.'
  return ['comment', {
    parent_author: '',
    parent_permlink: metadata.banksia_entitlement.kind.replace(/_/g, '-'),
    author: owner,
    permlink: slug,
    title: String(title || label).slice(0, 120),
    body: text.slice(0, 4000),
    json_metadata: JSON.stringify({
      ...metadata,
      app: 'banksia.io',
      format: 'markdown',
      tags: [...metadata.tags]
    })
  }]
}

/**
 * Payment lifecycle for one entitlement.
 *
 * `paidThrough` is the end of the current paid period. The grace period is the
 * first `graceHours` after it, then the capability is degraded until
 * `cutoffDays`, then suspended for the retention window and finally expired.
 *
 * @returns {{ status: string, paidThrough: number, degradedAt: number, cutoffAt: number, retainUntil: number, revokedAt: number }}
 */
export function entitlementLifecycle (entitlement, now = Date.now(), {
  graceHours = 24,
  cutoffDays = 7,
  retainDays = 30
} = {}) {
  const revokedAt = timeMs(entitlement && entitlement.revokedAt)
  if (revokedAt) {
    return {
      status: ENTITLEMENT_STATUS.REVOKED,
      paidThrough: timeMs(entitlement && entitlement.paidThrough),
      degradedAt: 0,
      cutoffAt: 0,
      retainUntil: 0,
      revokedAt
    }
  }

  const paidThrough = timeMs(entitlement && entitlement.paidThrough)
  if (!paidThrough) {
    return {
      status: ENTITLEMENT_STATUS.PENDING,
      paidThrough: 0,
      degradedAt: 0,
      cutoffAt: 0,
      retainUntil: 0,
      revokedAt: 0
    }
  }

  const graceMs = Math.max(0, Number(graceHours) || 0) * HOUR_MS
  const cutoffMs = Math.max(0, Number(cutoffDays) || 0) * DAY_MS
  const retainMs = Math.max(0, Number(retainDays) || 0) * DAY_MS
  const degradedAt = paidThrough + graceMs
  const cutoffAt = paidThrough + cutoffMs
  const retainUntil = cutoffAt + retainMs

  let status = ENTITLEMENT_STATUS.ACTIVE
  if (now > cutoffAt) status = now > retainUntil ? ENTITLEMENT_STATUS.EXPIRED : ENTITLEMENT_STATUS.SUSPENDED
  else if (now > degradedAt) status = ENTITLEMENT_STATUS.DEGRADED
  else if (now > paidThrough) status = ENTITLEMENT_STATUS.GRACE

  return { status, paidThrough, degradedAt, cutoffAt, retainUntil, revokedAt: 0 }
}

/** Public lifecycle fields with ISO display values. */
export function entitlementLifecycleView (entitlement, now = Date.now(), options) {
  const lifecycle = entitlementLifecycle(entitlement, now, options)
  return {
    ...lifecycle,
    paidThroughIso: iso(lifecycle.paidThrough),
    degradedAtIso: iso(lifecycle.degradedAt),
    cutoffAtIso: iso(lifecycle.cutoffAt),
    retainUntilIso: iso(lifecycle.retainUntil)
  }
}

/**
 * What a consumer may do for one status and non-payment gate.
 *
 * `gate` models a separate prerequisite such as DNS verification or an
 * on-chain declaration. A paid entitlement behind a pending gate must not be
 * treated as usable.
 */
export function entitlementAccess (status, gate = ENTITLEMENT_GATE.OPEN) {
  const open = gate === ENTITLEMENT_GATE.OPEN
  switch (status) {
    case ENTITLEMENT_STATUS.ACTIVE:
    case ENTITLEMENT_STATUS.GRACE:
      return { enabled: open, full: open, limited: false, banner: false, retained: true }
    case ENTITLEMENT_STATUS.DEGRADED:
      return { enabled: open, full: false, limited: open, banner: true, retained: true }
    case ENTITLEMENT_STATUS.SUSPENDED:
      return { enabled: false, full: false, limited: false, banner: false, retained: true }
    default:
      return { enabled: false, full: false, limited: false, banner: false, retained: false }
  }
}

function normalizeGate (value) {
  if (value === ENTITLEMENT_GATE.BLOCKED) return ENTITLEMENT_GATE.BLOCKED
  if (value === ENTITLEMENT_GATE.PENDING) return ENTITLEMENT_GATE.PENDING
  return ENTITLEMENT_GATE.OPEN
}

/** Stable public view of an entitlement; never includes payment history. */
export function entitlementView (entitlement, now = Date.now(), options) {
  if (!entitlement || typeof entitlement !== 'object') return null
  const lifecycle = entitlementLifecycleView(entitlement, now, options)
  const gate = normalizeGate(entitlement.gate)
  return {
    id: entitlement.id || entitlementId(entitlement.kind, entitlement.subject),
    kind: entitlement.kind,
    subject: entitlement.subject,
    account: entitlement.account,
    status: lifecycle.status,
    statusLabel: ENTITLEMENT_STATUS_LABELS[lifecycle.status] || lifecycle.status,
    gate,
    gateReason: typeof entitlement.gateReason === 'string' ? entitlement.gateReason : '',
    source: typeof entitlement.source === 'string' ? entitlement.source : 'payment',
    product: typeof entitlement.product === 'string' ? entitlement.product : '',
    price: Number(entitlement.price) || 0,
    paidThrough: lifecycle.paidThroughIso,
    degradedAt: lifecycle.degradedAtIso,
    cutoffAt: lifecycle.cutoffAtIso,
    retainUntil: lifecycle.retainUntilIso,
    lastPaidAt: iso(entitlement.lastPaidAt),
    lastTxid: typeof entitlement.lastTxid === 'string' ? entitlement.lastTxid : '',
    createdAt: iso(entitlement.createdAt),
    updatedAt: iso(entitlement.updatedAt),
    revokedAt: iso(entitlement.revokedAt),
    revokeReason: typeof entitlement.revokeReason === 'string' ? entitlement.revokeReason : '',
    expiredAt: iso(entitlement.expiredAt),
    access: entitlementAccess(lifecycle.status, gate)
  }
}

export { HOUR_MS, DAY_MS }
