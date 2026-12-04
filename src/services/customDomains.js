// Custom blog domain contracts.
//
// This module is deliberately runtime-neutral: the SPA, the origin metadata
// service and the custom-domain control plane all import it. It owns the host
// validation, product/memo schemas, lifecycle state machine and DNS matching,
// so those three surfaces cannot drift.
//
// A claim is only valid when three independent things agree:
//   1. the blog owner declares the hostname in on-chain blog metadata;
//   2. the hostname resolves to the Banksia custom-domain ingress; and
//   3. a payment from the blog account names the same hostname in its HOM memo.

import {
  CUSTOM_DOMAIN_ANNUAL_PRICE,
  CUSTOM_DOMAIN_CNAME_TARGET,
  CUSTOM_DOMAIN_CUTOFF_DAYS,
  CUSTOM_DOMAIN_DEFAULT_PRICE,
  CUSTOM_DOMAIN_EXECUTIONS,
  CUSTOM_DOMAIN_GRACE_HOURS,
  CUSTOM_DOMAIN_PLAN,
  CUSTOM_DOMAIN_PRODUCT_PERMLINK,
  CUSTOM_DOMAIN_PRODUCT_REF,
  CUSTOM_DOMAIN_RECURRENCE_HOURS,
  CUSTOM_DOMAIN_RETAIN_DAYS,
  CUSTOM_DOMAIN_SELLER,
  CUSTOM_DOMAIN_STATUS
} from '../config/customDomains.js'
import { isHostname, isValidHiveAccountName, normalizeHostname } from './blogHost.js'
import { subscriptionFromRecurrent } from './shopOrders.js'

const PRODUCT_REF_RE = /^([a-z][a-z0-9.-]{2,15})\/([a-z0-9][a-z0-9._-]{0,255})$/
const PLAN_RE = /^[a-z][a-z0-9_-]{0,31}$/
const AMOUNT_RE = /^(\d+\.\d{3}) (HBD|HIVE)$/
const MEMO_MAX_BYTES = 2048
const RECURRENCE_MIN = 24
const RECURRENCE_MAX = 8760
const EXECUTIONS_MIN = 2
const EXECUTIONS_MAX = 120
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

function isPlainObject (value) {
  return Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

function normalizeAccount (value) {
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

function cleanPlan (value) {
  if (typeof value !== 'string') return CUSTOM_DOMAIN_PLAN
  const plan = value.trim().toLowerCase()
  return PLAN_RE.test(plan) ? plan : CUSTOM_DOMAIN_PLAN
}

/** Maximum monthly payments a recurrence can schedule inside Hive's 730-day cap. */
export function maxCustomDomainExecutions (recurrenceHours = CUSTOM_DOMAIN_RECURRENCE_HOURS) {
  const hours = Number(recurrenceHours)
  if (!Number.isFinite(hours) || hours < RECURRENCE_MIN) return EXECUTIONS_MIN
  return Math.max(EXECUTIONS_MIN, Math.min(EXECUTIONS_MAX, Math.floor((730 * 24) / hours)))
}

function cleanRecurrence (value) {
  const hours = Number(value)
  if (!Number.isInteger(hours) || hours < RECURRENCE_MIN || hours > RECURRENCE_MAX) return 0
  return hours
}

function cleanExecutions (value, recurrenceHours) {
  const max = maxCustomDomainExecutions(recurrenceHours)
  const count = Number(value)
  if (!Number.isInteger(count)) return Math.min(CUSTOM_DOMAIN_EXECUTIONS, max)
  return Math.max(EXECUTIONS_MIN, Math.min(max, count))
}

/** Format a number or `5.000 HBD` string as an exact Hive HBD amount. */
export function formatHbdAmount (value) {
  const text = typeof value === 'string' ? value.trim() : value
  if (typeof text === 'string') {
    const match = text.match(AMOUNT_RE)
    if (match && match[2].toUpperCase() === 'HBD') return match[1] + ' HBD'
  }
  const number = Number(text)
  if (!Number.isFinite(number) || number <= 0) return ''
  const milli = Math.round(number * 1000)
  if (Math.abs(number * 1000 - milli) > 1e-6) return ''
  return (milli / 1000).toFixed(3) + ' HBD'
}

/** Parse a chain HBD amount without changing its value. */
export function parseHbdAmount (value) {
  if (typeof value !== 'string') return null
  const match = value.trim().match(AMOUNT_RE)
  if (!match) return null
  const currency = match[2].toUpperCase()
  if (currency !== 'HBD') return null
  return {
    value: Number(match[1]),
    label: match[1] + ' HBD',
    currency: 'HBD'
  }
}

/**
 * Validate a customer hostname.
 *
 * Free `*.banksia.io` hosts, IP literals, wildcards and internal names are
 * rejected. Dots are allowed so `blog.example.co.uk` and an apex work.
 *
 * @returns {string} the normalized host, or '' when invalid.
 */
export function normalizeCustomHost (value) {
  const host = normalizeHostname(value)
  if (!host || host.length > 253) return ''
  if (host.includes('*') || host.startsWith('-') || host.endsWith('-')) return ''
  if (!isHostname(host)) return ''
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return ''
  if (host === 'localhost' || /\.(?:localhost|local|internal|home\.arpa|invalid)$/.test(host)) return ''
  if (host === 'banksia.io' || host.endsWith('.banksia.io')) return ''
  if (host === 'hive.ausbit.dev') return ''
  return host
}

/** Parse one `author/permlink` product reference. */
export function parseCustomDomainProductRef (value) {
  if (typeof value !== 'string') return null
  const match = value.trim().toLowerCase().match(PRODUCT_REF_RE)
  if (!match) return null
  if (!isValidHiveAccountName(match[1])) return null
  return { author: match[1], permlink: match[2] }
}

function productRefOf (value) {
  if (value && typeof value === 'object') {
    return parseCustomDomainProductRef(String(value.product || '') ||
      String(value.author || '') + '/' + String(value.permlink || ''))
  }
  return parseCustomDomainProductRef(value)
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

/**
 * Parse a Hive Open Market product as a Banksia custom-domain plan.
 *
 * The product post is the only source of truth for price, recurrence and the
 * scheduled payment count. `blog.customDomain` and this module never carry a
 * price that could be used to build a payment.
 *
 * @returns {object|null}
 */
export function parseCustomDomainProduct (postOrMetadata) {
  const meta = metadataOf(postOrMetadata)
  if (!meta) return null
  if (String(meta.content_type || '').toLowerCase() !== 'product') return null
  if (String(meta.currency || '').toUpperCase() !== 'HIVE:HBD') return null
  const price = Number(meta.price)
  const priceLabel = formatHbdAmount(price)
  if (!priceLabel) return null
  const status = meta.status === undefined ? 1 : Number(meta.status)
  if (![1, 2, 3].includes(status)) return null
  const extension = meta.banksia_custom_domain
  if (!isPlainObject(extension) || extension.v !== 1) return null

  const oneTime = extension.one_time === true
  let recurrenceHours
  let executions
  if (oneTime) {
    if (meta.subscription === 1 || meta.subscription === true || String(meta.subscription) === '1') return null
    recurrenceHours = cleanRecurrence(extension.period_hours === undefined ? extension.recurrence : extension.period_hours)
    if (!recurrenceHours) return null
    executions = 1
  } else {
    if (meta.subscription !== 1 && meta.subscription !== true && String(meta.subscription) !== '1') return null
    recurrenceHours = cleanRecurrence(meta.subscription_recurrence)
    if (!recurrenceHours) return null
    executions = cleanExecutions(extension.executions, recurrenceHours)
  }

  const post = postOf(postOrMetadata)
  const author = normalizeAccount(post.author)
  const permlink = typeof post.permlink === 'string' ? post.permlink.trim() : ''
  if (!isValidHiveAccountName(author) || !permlink) return null

  const title = typeof post.title === 'string' && post.title.trim()
    ? post.title.trim()
    : 'Custom domain'

  return {
    author,
    permlink,
    product: author + '/' + permlink,
    title,
    price,
    priceLabel,
    currency: 'HBD',
    amount: priceLabel,
    recurrenceHours,
    executions,
    oneTime,
    plan: cleanPlan(extension.plan),
    status,
    tags: tagList(meta.tags)
  }
}

/** True when a post is a Banksia custom-domain product. */
export function isCustomDomainProduct (postOrMetadata) {
  return Boolean(parseCustomDomainProduct(postOrMetadata))
}

function coercePrice (value) {
  const label = formatHbdAmount(value) || formatHbdAmount(CUSTOM_DOMAIN_DEFAULT_PRICE)
  return label
}

/**
 * Standard HOM metadata for the custom-domain product.
 *
 * The operator publishes this from `@banksia-io`; the app only reads it.
 */
export function buildCustomDomainProductMetadata ({
  price = undefined,
  recurrenceHours = CUSTOM_DOMAIN_RECURRENCE_HOURS,
  executions = CUSTOM_DOMAIN_EXECUTIONS,
  plan = CUSTOM_DOMAIN_PLAN,
  oneTime = false,
  status = 1
} = {}) {
  const priceLabel = coercePrice(price === undefined ? (oneTime ? CUSTOM_DOMAIN_ANNUAL_PRICE : CUSTOM_DOMAIN_DEFAULT_PRICE) : price)
  const hours = cleanRecurrence(recurrenceHours) || CUSTOM_DOMAIN_RECURRENCE_HOURS
  const total = oneTime ? 1 : cleanExecutions(executions, hours)
  const productStatus = [1, 2, 3].includes(Number(status)) ? Number(status) : 1
  const metadata = {
    content_type: 'product',
    version: 0.1,
    currency: 'HIVE:HBD',
    price: Number(priceLabel.split(' ')[0]),
    subscription: oneTime ? 0 : 1,
    status: productStatus,
    tags: ['custom-domain', 'hosting', oneTime ? 'annual' : 'service'],
    image: [CUSTOM_DOMAIN_PRODUCT_IMAGE],
    banksia_custom_domain: {
      v: 1,
      plan: cleanPlan(plan),
      recurrence: hours,
      executions: total
    }
  }
  if (oneTime) {
    metadata.banksia_custom_domain.period_hours = hours
    metadata.banksia_custom_domain.one_time = true
  } else {
    metadata.subscription_recurrence = hours
  }
  return metadata
}

export const CUSTOM_DOMAIN_PRODUCT_IMAGE = 'https://images.hive.blog/DQmauT4FcA9gqigAagRJVQeC8axCyKz4jDaYWoq4QsxcXjL/banksia-mark-512.png'

/** Human-readable product body for the operator's product post. */
export function buildCustomDomainProductBody ({
  price = undefined,
  recurrenceHours = CUSTOM_DOMAIN_RECURRENCE_HOURS,
  executions = CUSTOM_DOMAIN_EXECUTIONS,
  oneTime = false,
  status = 1,
  cnameTarget = CUSTOM_DOMAIN_CNAME_TARGET
} = {}) {
  const priceLabel = coercePrice(price === undefined ? (oneTime ? CUSTOM_DOMAIN_ANNUAL_PRICE : CUSTOM_DOMAIN_DEFAULT_PRICE) : price)
  const hours = cleanRecurrence(recurrenceHours) || CUSTOM_DOMAIN_RECURRENCE_HOURS
  const total = oneTime ? 1 : cleanExecutions(executions, hours)
  const scheduled = oneTime ? 0 : Math.max(2, total - 1)
  const totalPayments = oneTime ? 1 : 1 + scheduled
  const period = hours === 730 ? 'month' : hours === 8760 ? 'year' : hours % 24 === 0 ? (hours / 24) + ' days' : hours + ' hours'
  const launch = Number(status) === 1
    ? '**Availability:** Open for new custom domains.'
    : '> **Launch status:** Opening soon. Payments are disabled while the first live domains complete testing.'
  const billing = oneTime
    ? '**Billing:** one prepaid 12-month payment; no recurring transfer. Renew manually.'
    : '**Billing:** first ' + period + ' now, then ' + scheduled + ' scheduled monthly payments (' + totalPayments + ' in total).'
  const billingBullets = oneTime
    ? [
        '- One ' + priceLabel + ' transfer covers the full ' + period + '. No recurring HBD transfer is created.',
        '- Renew manually from [banksia.io/domains](https://banksia.io/domains) before the paid year ends.',
        '- After the paid period: 24 hours of normal service, 7 days of degraded reading with an overdue notice, then suspension.'
      ]
    : [
        '- The first ' + period + ' is an immediate transfer; the remaining payments are a Hive recurring transfer.',
        '- The recurring plan stops after the scheduled payments. Renew manually from [banksia.io/domains](https://banksia.io/domains).',
        '- Cancel the recurring HBD payment in your Hive wallet. The current period remains active.',
        '- After the paid period: 24 hours of normal service, 7 days of degraded reading with an overdue notice, then suspension.'
      ]
  const planNote = oneTime
    ? 'This is the **prepaid annual plan**: one 30 HBD payment covers 12 months. The monthly plan is also available.'
    : 'Annual billing at 30 HBD per year — two months free — is also available.'
  return [
    '![Banksia custom domains](' + CUSTOM_DOMAIN_PRODUCT_IMAGE + ')',
    '',
    'Put a domain you already own on your Banksia blog — with automatic HTTPS,',
    'the same themes, posts, RSS and sitemap.',
    '',
    launch,
    '',
    '**Price:** ' + priceLabel + ' per ' + period + '.',
    billing,
    '**Grace:** 24 hours before an overdue notice; 7 days before the domain is suspended.',
    '',
    '## What you get',
    '',
    '- One hostname: a subdomain such as `blog.example.com` or an apex such as `example.com`.',
    '- Automatic TLS through the Banksia custom-domain edge.',
    '- Your existing blog content, themes, portfolio, shop, RSS, sitemap and robots.',
    '- A status page at [banksia.io/domains](https://banksia.io/domains) for DNS, billing and lifecycle.',
    '- Direct support at [ops@banksia.io](mailto:ops@banksia.io).',
    '',
    '## What this is not',
    '',
    '- It is **not a domain registration or transfer**. You keep your registrar, DNS, renewals and ownership.',
    '- It is **not a second Hive account**, a signing surface or a wallet. Votes, comments, tips and premium unlocks stay on [banksia.io](https://banksia.io).',
    '- It is **not an email host or arbitrary application host.** It serves the Banksia blog reading surface only.',
    '',
    '## How it works',
    '',
    '1. Sign in with the Hive account that owns your blog and open [banksia.io/domains](https://banksia.io/domains).',
    '2. Declare the hostname in your blog settings. This is a posting-key `account_update2`; no active key is needed.',
    '3. Add the DNS records shown on the page.',
    '4. Verify DNS, then pay the ' + (oneTime ? 'annual plan' : 'first month and queue the renewal plan') + '.',
    '5. The first visit to your domain triggers certificate issuance. The blog is live.',
    '',
    '## DNS',
    '',
    'Subdomain: create a `CNAME` from the host to `' + cnameTarget + '`.',
    '',
    'Apex: create `A` / `AAAA` records using the ingress address shown at',
    '[banksia.io/domains](https://banksia.io/domains). Apex support does not require',
    'CNAME flattening.',
    '',
    'Also create this TXT proof:',
    '',
    '```text',
    '_banksia.<your-host>  TXT  "banksia-verify=<your-hive-account>"',
    '```',
    '',
    'The TXT record binds the hostname to your Hive account; DNS alone cannot tell',
    'two accounts apart. Keep the records DNS-only while the certificate is issued.',
    '',
    '## Billing and cancellation',
    '',
    'Payment is a direct HBD transfer to `@banksia-io`. There is no escrow and',
    'Banksia takes no custody of the funds.',
    '',
    ...billingBullets,
    '- A suspended domain serves a Banksia notice page, not the blog. The hostname is retained for 30 days for re-activation.',
    '- Price changes apply to new subscriptions; existing plans keep their amount.',
    '',
    '## Limits and fair use',
    '',
    '- One hostname per subscription. `example.com` and `www.example.com` are separate.',
    '- You must control both the Hive blog account and the domain DNS.',
    '- The blog is public and read-only on the custom domain. No keys or wallets load there.',
    '- Hosting is subject to fair-use and anti-abuse review. Banksia may suspend phishing, impersonation or unlawful content.',
    '',
    '## Privacy',
    '',
    'Banksia stores the hostname, owning Hive account, product reference and payment',
    'tx references needed to operate and audit the subscription. No Hive keys or',
    'reader keys are stored on the custom-domain edge.',
    '',
    '## Plans',
    '',
    planNote,
    '',
    'Questions before you buy? Email [ops@banksia.io](mailto:ops@banksia.io).'
  ].join('\n')
}

/**
 * `comment` operation that publishes the custom-domain product.
 *
 * The caller signs it; this module never touches a key.
 *
 * @returns {[string, object]|null}
 */
export function buildCustomDomainProductOperation ({
  account = CUSTOM_DOMAIN_SELLER,
  permlink = CUSTOM_DOMAIN_PRODUCT_PERMLINK,
  title = '',
  price = undefined,
  recurrenceHours = CUSTOM_DOMAIN_RECURRENCE_HOURS,
  executions = CUSTOM_DOMAIN_EXECUTIONS,
  plan = CUSTOM_DOMAIN_PLAN,
  oneTime = false,
  status = 1,
  cnameTarget = CUSTOM_DOMAIN_CNAME_TARGET
} = {}) {
  const owner = normalizeAccount(account)
  const slug = String(permlink || '').trim().toLowerCase()
  if (!isValidHiveAccountName(owner)) return null
  if (!parseCustomDomainProductRef(owner + '/' + slug)) return null
  const metadata = buildCustomDomainProductMetadata({ price, recurrenceHours, executions, plan, oneTime, status })
  const body = buildCustomDomainProductBody({ price, recurrenceHours, executions, oneTime, status, cnameTarget })
  const defaultTitle = oneTime ? 'Custom domains — annual plan' : 'Custom domains for your Banksia blog'
  return ['comment', {
    parent_author: '',
    parent_permlink: 'custom-domain',
    author: owner,
    permlink: slug,
    title: String(title || defaultTitle).slice(0, 120),
    body: body.slice(0, 4000),
    json_metadata: JSON.stringify({
      ...metadata,
      app: 'banksia.io',
      format: 'markdown',
      tags: [...metadata.tags]
    })
  }]
}

/**
 * Build the HOM memo extension that binds a payment to one blog and host.
 *
 * The generic HOM fields remain in place so an indexer can see the product and
 * quantity. `banksia` is additive and namespaced.
 */
export function buildCustomDomainMemo ({ product, blog, host, plan = CUSTOM_DOMAIN_PLAN } = {}) {
  const ref = productRefOf(product)
  const account = normalizeAccount(blog)
  const name = normalizeCustomHost(host)
  if (!ref || !isValidHiveAccountName(account) || !name) return null
  const memo = JSON.stringify({
    product: ref.author + '/' + ref.permlink,
    quantity: 1,
    banksia: {
      v: 1,
      kind: 'custom_domain',
      plan: cleanPlan(plan),
      blog: account,
      host: name
    }
  })
  return byteLength(memo) <= MEMO_MAX_BYTES ? memo : null
}

/** Parse a custom-domain purchase memo. Unknown sibling keys are ignored. */
export function parseCustomDomainMemo (memo) {
  if (typeof memo !== 'string' || !memo.trim() || byteLength(memo) > MEMO_MAX_BYTES) return null
  let parsed
  try {
    parsed = JSON.parse(memo)
  } catch {
    return null
  }
  if (!isPlainObject(parsed)) return null
  const ref = productRefOf(parsed.product)
  const extension = parsed.banksia
  if (!ref || !isPlainObject(extension)) return null
  if (extension.v !== 1 || extension.kind !== 'custom_domain') return null
  const blog = normalizeAccount(extension.blog)
  const host = normalizeCustomHost(extension.host)
  if (!isValidHiveAccountName(blog) || !host) return null
  if (normalizeHostname(extension.host) !== host) return null
  if (Number(parsed.quantity) !== 1) return null
  return {
    product: ref.author + '/' + ref.permlink,
    author: ref.author,
    permlink: ref.permlink,
    quantity: 1,
    plan: cleanPlan(extension.plan),
    blog,
    host
  }
}

/** Find the open recurring plan for one custom-domain claim. */
export function customDomainRecurringPlan (rows, { seller, account, host } = {}) {
  const sellerName = normalizeAccount(seller)
  const accountName = normalizeAccount(account)
  const hostName = normalizeCustomHost(host)
  if (!sellerName || !accountName || !hostName || !Array.isArray(rows)) return null
  for (const row of rows) {
    const subscription = subscriptionFromRecurrent(row)
    if (!subscription) continue
    if (subscription.from !== accountName || subscription.to !== sellerName) continue
    if (subscription.remainingExecutions !== null && subscription.remainingExecutions <= 0) continue
    const memo = parseCustomDomainMemo(subscription.memo)
    if (!memo || memo.blog !== accountName || memo.host !== hostName) continue
    return {
      ...subscription,
      host: hostName,
      plan: memo.plan
    }
  }
  return null
}

/** One manual renewal transfer (monthly or annual), without a recurring plan. */
export function buildCustomDomainManualPayment ({
  product,
  buyer,
  blog,
  host,
  seller = CUSTOM_DOMAIN_SELLER
} = {}) {
  const operations = buildCustomDomainPaymentOperations({ product, buyer, blog, host, seller })
  return operations[0] || null
}

/**
 * The recurring Hive plan for an active monthly claim, with the immediate
 * initial transfer omitted. Returns null for one-time annual products.
 */
export function buildCustomDomainRecurringOperation ({
  product,
  buyer,
  blog,
  host,
  seller = CUSTOM_DOMAIN_SELLER
} = {}) {
  const plan = asCustomDomainPlan(product)
  if (!plan || plan.oneTime) return null
  const operations = buildCustomDomainPaymentOperations({ product: plan, buyer, blog, host, seller })
  return operations[1] || null
}

/**
 * Build the first payment and the recurring plan.
 *
 * Hive does not charge when a `recurrent_transfer` is created; the first fill
 * happens at the next recurrence boundary. A monthly custom domain therefore
 * needs an immediate `transfer` for the first period plus a `recurrent_transfer`
 * for the remaining periods.
 *
 * @returns {Array<[string, object]>} empty when the input is invalid.
 */
function asCustomDomainPlan (value) {
  if (value && typeof value === 'object' && value.priceLabel && value.recurrenceHours && value.author) {
    return value
  }
  return parseCustomDomainProduct(value)
}

export function buildCustomDomainPaymentOperations ({
  product,
  buyer,
  blog,
  host,
  executions,
  seller = CUSTOM_DOMAIN_SELLER
} = {}) {
  const plan = asCustomDomainPlan(product)
  if (!plan || plan.status !== 1) return []
  const from = normalizeAccount(buyer)
  const account = normalizeAccount(blog)
  const name = normalizeCustomHost(host)
  if (!isValidHiveAccountName(from) || from !== account || !name) return []
  if (plan.author !== normalizeAccount(seller)) return []

  const memo = buildCustomDomainMemo({
    product: plan.product,
    blog: account,
    host: name,
    plan: plan.plan
  })
  if (!memo) return []

  const common = {
    to: plan.author,
    from,
    amount: plan.priceLabel,
    memo
  }

  if (plan.oneTime) {
    return [['transfer', { ...common }]]
  }

  const total = cleanExecutions(executions === undefined ? plan.executions : executions, plan.recurrenceHours)
  // The immediate transfer is payment one; the plan schedules the rest. Hive
  // needs at least two executions to create a recurrent transfer.
  const scheduled = Math.max(2, total - 1)

  return [
    ['transfer', { ...common }],
    ['recurrent_transfer', {
      ...common,
      recurrence: plan.recurrenceHours,
      executions: scheduled,
      extensions: []
    }]
  ]
}

/** Short summary for the payment review. */
export function customDomainPaymentSummary (product) {
  const plan = asCustomDomainPlan(product)
  if (!plan) return null
  const total = plan.oneTime ? 1 : cleanExecutions(plan.executions, plan.recurrenceHours)
  const scheduled = plan.oneTime ? 0 : Math.max(2, total - 1)
  return {
    priceLabel: plan.priceLabel,
    recurrenceHours: plan.recurrenceHours,
    totalPayments: plan.oneTime ? 1 : 1 + scheduled,
    scheduledPayments: scheduled,
    firstPaymentNow: true,
    oneTime: plan.oneTime === true,
    autoRenew: plan.oneTime !== true,
    periodLabel: plan.recurrenceHours === 730
      ? 'month'
      : plan.recurrenceHours === 8760
          ? 'year'
          : plan.recurrenceHours % 24 === 0
              ? (plan.recurrenceHours / 24) + ' days'
              : plan.recurrenceHours + ' hours'
  }
}

/**
 * Paid-through date after a manual renewal of `periods` periods.
 *
 * Mirrors the control-plane rule: time is added to the end of the current paid
 * period while that period is still in the future, so unused days are kept.
 * Once the period has ended, the extension starts from `now`.
 *
 * @returns {number|null} epoch milliseconds, or null for invalid input
 */
export function projectCustomDomainPaidThrough (claim, {
  recurrenceHours = CUSTOM_DOMAIN_RECURRENCE_HOURS,
  periods = 1,
  now = Date.now()
} = {}) {
  const end = timeMs(claim && claim.paidThrough)
  const hours = Number(recurrenceHours)
  const count = Math.floor(Number(periods))
  if (!end || !Number.isFinite(hours) || hours <= 0) return null
  if (!Number.isFinite(count) || count < 1) return null
  return Math.max(end, now) + count * hours * HOUR_MS
}

/**
 * Payment lifecycle for one claim.
 *
 * `paidThrough` is the end of the current paid period. The grace period is the
 * first 24 hours after that, then the blog is degraded for the rest of the
 * 7-day window, then suspended for the retention window.
 *
 * @returns {{ status: string, paidThrough: number, degradedAt: number, cutoffAt: number, retainUntil: number }}
 */
export function customDomainLifecycle (claim, now = Date.now(), {
  graceHours = CUSTOM_DOMAIN_GRACE_HOURS,
  cutoffDays = CUSTOM_DOMAIN_CUTOFF_DAYS,
  retainDays = CUSTOM_DOMAIN_RETAIN_DAYS
} = {}) {
  const releasedAt = timeMs(claim && claim.releasedAt)
  if (releasedAt) {
    return {
      status: CUSTOM_DOMAIN_STATUS.RELEASED,
      paidThrough: timeMs(claim && claim.paidThrough),
      degradedAt: 0,
      cutoffAt: 0,
      retainUntil: 0,
      releasedAt
    }
  }

  const paidThrough = timeMs(claim && claim.paidThrough)
  if (!paidThrough) {
    return {
      status: CUSTOM_DOMAIN_STATUS.PENDING,
      paidThrough: 0,
      degradedAt: 0,
      cutoffAt: 0,
      retainUntil: 0,
      releasedAt: 0
    }
  }

  const graceMs = Math.max(0, Number(graceHours) || 0) * HOUR_MS
  const cutoffMs = Math.max(0, Number(cutoffDays) || 0) * DAY_MS
  const retainMs = Math.max(0, Number(retainDays) || 0) * DAY_MS
  const degradedAt = paidThrough + graceMs
  const cutoffAt = paidThrough + cutoffMs
  const retainUntil = cutoffAt + retainMs

  let status = CUSTOM_DOMAIN_STATUS.ACTIVE
  if (now > cutoffAt) status = now > retainUntil ? CUSTOM_DOMAIN_STATUS.RELEASED : CUSTOM_DOMAIN_STATUS.SUSPENDED
  else if (now > degradedAt) status = CUSTOM_DOMAIN_STATUS.DEGRADED
  else if (now > paidThrough) status = CUSTOM_DOMAIN_STATUS.GRACE

  return {
    status,
    paidThrough,
    degradedAt,
    cutoffAt,
    retainUntil,
    releasedAt: 0
  }
}

/** Public display fields shared by the API and the UI. */
export function customDomainLifecycleView (claim, now = Date.now(), options) {
  const lifecycle = customDomainLifecycle(claim, now, options)
  return {
    ...lifecycle,
    paidThroughIso: iso(lifecycle.paidThrough),
    degradedAtIso: iso(lifecycle.degradedAt),
    cutoffAtIso: iso(lifecycle.cutoffAt),
    retainUntilIso: iso(lifecycle.retainUntil)
  }
}

/**
 * What the edge and the metadata service may do for a lifecycle state.
 *
 * `tls` is true for suspended domains inside the retention window so the
 * suspended page can still be served over HTTPS. `serveBlog` is false there.
 */
export function customDomainAccess (status) {
  switch (status) {
    case CUSTOM_DOMAIN_STATUS.ACTIVE:
    case CUSTOM_DOMAIN_STATUS.GRACE:
      return { serveBlog: true, tls: true, banner: false }
    case CUSTOM_DOMAIN_STATUS.DEGRADED:
      return { serveBlog: true, tls: true, banner: true }
    case CUSTOM_DOMAIN_STATUS.SUSPENDED:
      return { serveBlog: false, tls: true, banner: false }
    default:
      return { serveBlog: false, tls: false, banner: false }
  }
}

/** DNS records the owner should create. */
export function customDomainDnsInstructions (host, {
  account = '',
  cnameTarget = CUSTOM_DOMAIN_CNAME_TARGET,
  ingressIpv4 = [],
  ingressIpv6 = []
} = {}) {
  const name = normalizeCustomHost(host)
  if (!name) return null
  const owner = normalizeAccount(account)
  const target = normalizeHostname(cnameTarget)
  const ipv4 = Array.isArray(ingressIpv4) ? ingressIpv4.filter(Boolean) : []
  const ipv6 = Array.isArray(ingressIpv6) ? ingressIpv6.filter(Boolean) : []
  return {
    host: name,
    cname: target ? { type: 'CNAME', name, value: target } : null,
    addresses: [
      ...ipv4.map(value => ({ type: 'A', name, value })),
      ...ipv6.map(value => ({ type: 'AAAA', name, value }))
    ],
    txt: owner && isValidHiveAccountName(owner)
      ? {
          type: 'TXT',
          name: '_banksia.' + name,
          value: 'banksia-verify=' + owner
        }
      : null,
    note: 'Use the CNAME for a subdomain or the A/AAAA records for an apex. The TXT record proves which Hive account owns the hostname; both the TXT and the routing record are required.'
  }
}

function normalizeIp (value) {
  return String(value || '').trim().toLowerCase().replace(/^\[|\]$/g, '')
}

/**
 * Does the observed DNS answer point at the Banksia ingress?
 *
 * A CNAME to the service target or an A/AAAA record matching the configured
 * ingress is accepted. CNAME chains are already resolved by the caller when it
 * reads A/AAAA records; this function only compares the answers it is given.
 */
export function customDomainDnsMatches ({
  cname = [],
  ipv4 = [],
  ipv6 = [],
  txt = []
} = {}, {
  account = '',
  cnameTarget = CUSTOM_DOMAIN_CNAME_TARGET,
  ingressIpv4 = [],
  ingressIpv6 = []
} = {}) {
  const target = normalizeHostname(cnameTarget)
  const owner = normalizeAccount(account)
  const expectedV4 = new Set((Array.isArray(ingressIpv4) ? ingressIpv4 : []).map(normalizeIp).filter(Boolean))
  const expectedV6 = new Set((Array.isArray(ingressIpv6) ? ingressIpv6 : []).map(normalizeIp).filter(Boolean))
  const cnameOk = Boolean(target) && (Array.isArray(cname) ? cname : [])
    .map(normalizeHostname)
    .some(value => value === target)
  const ipv4Ok = (Array.isArray(ipv4) ? ipv4 : []).some(value => expectedV4.has(normalizeIp(value)))
  const ipv6Ok = (Array.isArray(ipv6) ? ipv6 : []).some(value => expectedV6.has(normalizeIp(value)))
  const routeOk = cnameOk || ipv4Ok || ipv6Ok
  const expectedTxt = owner && isValidHiveAccountName(owner) ? 'banksia-verify=' + owner : ''
  const txtOk = Boolean(expectedTxt) && (Array.isArray(txt) ? txt : [])
    .map(value => String(value || '').trim().toLowerCase())
    .some(value => value === expectedTxt)
  return {
    // A TXT proof is mandatory when an account is supplied. The route record is
    // always mandatory. Without an account this remains a pure route test for
    // callers that only need the CNAME/A/AAAA comparison.
    ok: expectedTxt ? txtOk && routeOk : routeOk,
    routeOk,
    txtOk,
    cnameOk,
    ipv4Ok,
    ipv6Ok
  }
}

/** Stable public view of a claim; never includes payment history. */
export function customDomainClaimView (claim, now = Date.now(), options) {
  if (!claim || typeof claim !== 'object') return null
  const lifecycle = customDomainLifecycleView(claim, now, options)
  return {
    host: claim.host,
    account: claim.account,
    status: lifecycle.status,
    paidThrough: lifecycle.paidThroughIso,
    degradedAt: lifecycle.degradedAtIso,
    cutoffAt: lifecycle.cutoffAtIso,
    retainUntil: lifecycle.retainUntilIso,
    dnsOk: claim.dnsOk === true,
    dnsCheckedAt: iso(claim.dnsCheckedAt),
    dnsError: typeof claim.dnsError === 'string' ? claim.dnsError : '',
    product: claim.product || CUSTOM_DOMAIN_PRODUCT_REF,
    price: Number(claim.price) || 0,
    lastPaidAt: iso(claim.lastPaidAt),
    createdAt: iso(claim.createdAt),
    updatedAt: iso(claim.updatedAt),
    releasedAt: iso(claim.releasedAt),
    releaseReason: typeof claim.releaseReason === 'string' ? claim.releaseReason : ''
  }
}
