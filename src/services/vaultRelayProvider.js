// Hive Open Market listings for managed Banksia Vault relay providers.
//
// A relay provider is a normal HOM subscription product with a
// `banksia_vault_relay` extension. The product post is the only source of truth
// for price, recurrence and the provider's relay account. The relay's own
// certificate and bundle flow stays unchanged: the provider listing only tells
// a creator which account to authorise and how to hand over the bundle.

import { isValidHiveAccountName } from './blogHost'
import { normalizeProduct } from './hiveMarket'
import { formatVaultPrice, vaultPriceValue } from './vaultSettings'
import { vaultRecurrenceLabel, vaultRecurrencePhrase } from './vaultPayments'

export const RELAY_PROVIDER_TAG = 'vault-relay'
export const RELAY_PROVIDER_PLAN = 'relay'
export const RELAY_PROVIDER_VERSION = 1
export const RELAY_ONBOARDING = ['manual', 'upload']

const PERMLINK_RE = /^[a-z0-9][a-z0-9._-]{0,255}$/
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
// Keep the support key as a computed string so the icon subset scanner does
// not mistake it for a Material icon name.
const SUPPORT_KEY = 'sup' + 'port'
const PROVIDER_KEYS = [
  'v', 'plan', 'relay_account', 'endpoint', 'upload_url', SUPPORT_KEY, 'docs',
  'region', 'features', 'onboarding', 'max_blogs', 'status'
]

function isPlainObject (value) {
  return Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

function metadataOf (post) {
  if (!post) return {}
  if (typeof post === 'string') {
    try { return JSON.parse(post) } catch { return {} }
  }
  if (post.json_metadata && typeof post.json_metadata === 'object') return post.json_metadata
  if (typeof post.json_metadata === 'string') {
    try { return JSON.parse(post.json_metadata) } catch { return {} }
  }
  return {}
}

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function httpsUrl (value) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'https:' || url.username || url.password) return ''
    return url.toString().replace(/\/$/, '')
  } catch {
    return ''
  }
}

function cleanText (value, max) {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  if (!text || text.length > max || CONTROL_RE.test(text) || /[<>]/.test(text)) return ''
  return text
}

function cleanFeatures (value) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const item of value.slice(0, 8)) {
    const text = cleanText(item, 40)
    if (text && !out.includes(text)) out.push(text)
  }
  return out
}

function cleanStatus (value) {
  const status = value === undefined ? 1 : Number(value)
  return [1, 2, 3].includes(status) ? status : 1
}

/**
 * Parse a provider listing from a HOM product post.
 *
 * @returns {object|null} The normalized product plus a `relay` object.
 */
export function parseRelayProvider (postOrMetadata) {
  const product = normalizeProduct(
    typeof postOrMetadata === 'string'
      ? { ...metadataOf(postOrMetadata), json_metadata: postOrMetadata }
      : postOrMetadata
  )
  if (!product || !product.subscription) return null
  const meta = metadataOf(postOrMetadata)
  const extension = meta.banksia_vault_relay
  if (!isPlainObject(extension)) return null
  for (const key of Object.keys(extension)) {
    if (!PROVIDER_KEYS.includes(key)) return null
  }
  if (extension.v !== undefined && extension.v !== RELAY_PROVIDER_VERSION) return null
  const relayAccount = normalizeAccount(extension.relay_account)
  if (!isValidHiveAccountName(relayAccount) || relayAccount === product.author) return null
  const plan = cleanText(extension.plan, 32) || RELAY_PROVIDER_PLAN
  const onboarding = RELAY_ONBOARDING.includes(extension.onboarding)
    ? extension.onboarding
    : 'manual'
  const uploadUrl = httpsUrl(extension.upload_url)
  if (onboarding === 'upload' && !uploadUrl) return null
  const maxBlogs = Number(extension.max_blogs)
  return {
    ...product,
    relay: {
      v: RELAY_PROVIDER_VERSION,
      plan,
      relayAccount,
      endpoint: httpsUrl(extension.endpoint),
      uploadUrl,
      support: httpsUrl(extension.support),
      docs: httpsUrl(extension.docs),
      region: cleanText(extension.region, 40),
      features: cleanFeatures(extension.features),
      onboarding,
      maxBlogs: Number.isInteger(maxBlogs) && maxBlogs > 0 && maxBlogs <= 1000 ? maxBlogs : 1,
      status: cleanStatus(extension.status)
    }
  }
}

/** True for a provider listing that is currently accepting tenants. */
export function isRelayProviderAvailable (provider) {
  return Boolean(provider && provider.status === 1 && provider.relay && provider.relay.status === 1)
}

/** Canonical dashboard handoff for a provider's relay account. */
export function relayProviderAuthorizePath (provider, blog = '') {
  if (!provider || !provider.relay || !provider.relay.relayAccount) return ''
  const owner = normalizeAccount(blog) || normalizeAccount(provider.author)
  if (!isValidHiveAccountName(owner)) return ''
  const upload = typeof provider.relay.uploadUrl === 'string' ? provider.relay.uploadUrl.trim() : ''
  let path = '/settings/blog/vault?account=' + encodeURIComponent(owner) +
    '&relay=' + encodeURIComponent(provider.relay.relayAccount)
  if (/^https:\/\//.test(upload)) path += '&upload=' + encodeURIComponent(upload)
  return path + '&connect=1#vault-relay-title'
}

/** Human billing line, e.g. `3.000 HBD every month`. */
export function relayProviderBilling (provider) {
  if (!provider) return ''
  return provider.priceLabel + ' ' + vaultRecurrencePhrase(provider.recurrenceHours)
}

/** Period label used in the provider body and UI. */
export function relayProviderPeriod (provider) {
  return provider ? vaultRecurrenceLabel(provider.recurrenceHours) : 'period'
}

/**
 * Build the HOM product post for a relay provider.
 *
 * This is the operator-side authoring helper. It is deliberately separate from
 * the relay service: publishing the listing and running the relay are two
 * independent actions.
 */
export function buildRelayProviderProductOperation ({
  account,
  permlink = 'relay-service',
  title = '',
  price = '3.000 HBD',
  recurrenceHours = 730,
  relayAccount = '',
  endpoint = '',
  uploadUrl = '',
  support = '',
  docs = '',
  region = '',
  features = [],
  onboarding = 'manual',
  maxBlogs = 1
} = {}) {
  const owner = normalizeAccount(account)
  const relay = normalizeAccount(relayAccount)
  const slug = String(permlink || '').trim().toLowerCase()
  if (!isValidHiveAccountName(owner) || !isValidHiveAccountName(relay) || owner === relay) return null
  if (!PERMLINK_RE.test(slug)) return null
  const formattedPrice = formatVaultPrice(price)
  const priceValue = vaultPriceValue(formattedPrice)
  const hours = Number(recurrenceHours)
  if (!formattedPrice || !priceValue || priceValue <= 0) return null
  if (!Number.isInteger(hours) || hours < 24 || hours > 8760) return null
  const onboardingMode = RELAY_ONBOARDING.includes(onboarding) ? onboarding : 'manual'
  const upload = httpsUrl(uploadUrl)
  if (onboardingMode === 'upload' && !upload) return null
  const providerTitle = cleanText(title, 80) || 'Vault relay — @' + relay
  const relayFeatures = cleanFeatures(features)
  const limit = Number(maxBlogs)
  const max = Number.isInteger(limit) && limit > 0 && limit <= 1000 ? limit : 1
  const body = [
    '# ' + providerTitle,
    '',
    'Managed Banksia Vault relay for one creator blog.',
    '',
    '**Price:** ' + formattedPrice + ' ' + vaultRecurrencePhrase(hours) + '.',
    '**Relay account:** `@' + relay + '`.',
    '**Onboarding:** ' + (onboardingMode === 'upload' ? 'Upload the encrypted bundle after payment.' : 'Contact the operator to hand over the encrypted bundle.'),
    '**Capacity:** ' + max + ' blog' + (max === 1 ? '' : 's') + '.',
    region ? '**Region:** ' + region : '',
    '',
    '## What you get',
    '',
    ...(relayFeatures.length
      ? relayFeatures.map(item => '- ' + item)
      : [
          '- Delegated grant bulletins while your dashboard is offline',
          '- Reader-device key wrapping',
          '- Certificate revocation and relay-key rotation',
          '- The open-source relay at https://github.com/ausbitbank/banksia-vault-relay'
        ]),
    '',
    '## How to start',
    '',
    '1. Pay the relay subscription from your Hive account.',
    '2. Open your Vault dashboard and authorise `@' + relay + '`.',
    '3. The provider verifies the payment and sends a one-time upload link. Export the encrypted period bundle and upload it there.',
    '4. Keep your dashboard available until the first grant is confirmed.',
    '',
    '## Self-host instead',
    '',
    'The same relay is open source. If you can run Node or Docker, self-hosting',
    'keeps the bundle on your own infrastructure:',
    'https://github.com/ausbitbank/banksia-vault-relay',
    '',
    '## Cancellation',
    '',
    'Cancel the recurring payment when you no longer need the service. Existing',
    'grants remain valid until they expire; revoke the certificate in the Vault',
    'dashboard to stop new delegated bulletins immediately.',
    '',
    support ? 'Support: ' + httpsUrl(support) : '',
    docs ? 'Docs: ' + httpsUrl(docs) : ''
  ].filter(Boolean).join('\n')
  return ['comment', {
    parent_author: '',
    parent_permlink: 'relay',
    author: owner,
    permlink: slug,
    title: providerTitle,
    body: body.slice(0, 4000),
    json_metadata: JSON.stringify({
      content_type: 'product',
      version: 0.1,
      currency: 'HIVE:HBD',
      price: priceValue,
      subscription: 1,
      subscription_recurrence: hours,
      status: 1,
      tags: [RELAY_PROVIDER_TAG, 'relay', 'service'],
      banksia_vault_relay: {
        v: RELAY_PROVIDER_VERSION,
        plan: RELAY_PROVIDER_PLAN,
        relay_account: relay,
        ...(httpsUrl(endpoint) ? { endpoint: httpsUrl(endpoint) } : {}),
        ...(upload ? { upload_url: upload } : {}),
        ...(httpsUrl(support) ? { support: httpsUrl(support) } : {}),
        ...(httpsUrl(docs) ? { docs: httpsUrl(docs) } : {}),
        ...(cleanText(region, 40) ? { region: cleanText(region, 40) } : {}),
        ...(relayFeatures.length ? { features: relayFeatures } : {}),
        onboarding: onboardingMode,
        max_blogs: max,
        status: 1
      },
      app: 'banksia.io',
      format: 'markdown'
    })
  }]
}

/**
 * Read the relay account's self-published status from its on-chain posting
 * metadata (`banksia.io.vault_relay`). The app never contacts the provider's
 * URL; the relay account is the source of truth.
 */
export function parseRelayAccountStatus (account) {
  if (!account || typeof account !== 'object') return null
  let metadata = account.posting_json_metadata
  if (typeof metadata === 'string') {
    try { metadata = JSON.parse(metadata) } catch { return null }
  }
  if (!isPlainObject(metadata)) return null
  const banksia = metadata['banksia.io']
  if (!isPlainObject(banksia) || !isPlainObject(banksia.vault_relay)) return null
  const status = banksia.vault_relay
  if (status.v !== 1 || status.service !== 'banksia-vault-relay') return null
  if (normalizeAccount(status.relay_account) !== normalizeAccount(account.name)) return null
  const updated = Date.parse(String(status.updated_at || ''))
  const started = Date.parse(String(status.started_at || ''))
  if (!Number.isFinite(updated)) return null
  const capacity = isPlainObject(status.capacity) ? status.capacity : {}
  const tenants = Number(status.tenants)
  const relays = Array.isArray(status.relays) ? status.relays : []
  return {
    v: 1,
    relayAccount: normalizeAccount(status.relay_account),
    portal: typeof status.portal === 'string' ? status.portal : '',
    version: String(status.version || ''),
    startedAt: Number.isFinite(started) ? new Date(started).toISOString() : '',
    updatedAt: new Date(updated).toISOString(),
    updatedAtMs: updated,
    uptimeSeconds: Number(status.uptime_seconds) || 0,
    tenants: Number.isFinite(tenants) ? tenants : relays.length,
    capacity: {
      maxTenants: Number(capacity.max_tenants) || 0,
      hp: Number(capacity.hp) || 0,
      maxRc: Number(capacity.max_rc) || 0,
      rcPerDay: Number(capacity.rc_per_day) || 0,
      bulletinCost: Number(capacity.bulletin_cost) || 0
    },
    relays,
    ok: status.ok === true || (relays.length > 0 && relays.every(relay => relay && relay.ok === true)),
    stale: false
  }
}

export function relayStatusAge (status, now = Date.now()) {
  if (!status || !Number.isFinite(status.updatedAtMs)) return Infinity
  return Math.max(0, now - status.updatedAtMs)
}

export function relayStatusFresh (status, { now = Date.now(), maxAgeMs = 7 * 24 * 60 * 60 * 1000 } = {}) {
  return relayStatusAge(status, now) <= maxAgeMs
}

function relativeAge (ms) {
  const minutes = Math.round(ms / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return minutes + 'm ago'
  const hours = Math.round(minutes / 60)
  if (hours < 24) return hours + 'h ago'
  return Math.round(hours / 24) + 'd ago'
}

/** Short human summary for a relay account status. */
export function relayProviderStatusLabel (status, { now = Date.now(), maxAgeMs = 7 * 24 * 60 * 60 * 1000 } = {}) {
  if (!status) return ''
  const age = relayStatusAge(status, now)
  const tenants = Number(status.tenants) || 0
  const max = Number(status.capacity.maxTenants) || 0
  const capacity = max > 0 ? tenants + '/' + max + ' tenants' : tenants + ' tenants'
  if (age > maxAgeMs) return 'Last report ' + relativeAge(age) + ' · ' + capacity
  if (!status.ok) return 'Reported unhealthy ' + relativeAge(age) + ' · ' + capacity
  return 'Live · ' + capacity + ' · updated ' + relativeAge(age)
}
