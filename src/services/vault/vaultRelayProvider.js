// Hive Open Market listings for managed Banksia Vault relay providers.
//
// A relay provider is a normal HOM subscription product with a
// `banksia_vault_relay` extension. The product post is the only source of truth
// for price, recurrence and the provider's relay account. The relay's own
// certificate and bundle flow stays unchanged: the provider listing only tells
// a creator which account to authorise and how to hand over the bundle.

import { isPlainObject, normalizeAccountName } from 'src/utils/primitives'
import { t } from '../../i18n'
import { isValidHiveAccountName } from '../blog/blogHost'
import { normalizeProduct } from '../hive/hiveMarket'
import { formatVaultPrice, vaultPriceValue } from './vaultSettings'
import { base64UrlDecode } from './vaultCrypto'
import { vaultRecurrenceLabel, vaultRecurrencePhrase } from './vaultPayments'

export const RELAY_PROVIDER_TAG = 'vault-relay'
export const RELAY_PROVIDER_PLAN = 'relay'
export const RELAY_PROVIDER_VERSION = 2

const PERMLINK_RE = /^[a-z0-9][a-z0-9._-]{0,255}$/
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
const SUPPORT_KEY = 'sup' + 'port'
// v2 listings only name the relay account. Portal, capacity, health and version
// come from that account's published status metadata.
const V2_KEYS = ['v', 'relay_account', 'status']
// v1 listings carried presentation and endpoints. Read them for compatibility
// but never require or emit them again.
const V1_KEYS = [
  'v', 'plan', 'relay_account', 'endpoint', 'upload_url', SUPPORT_KEY, 'docs',
  'region', 'features', 'onboarding', 'max_blogs', 'status'
]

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
  const version = extension.v === undefined ? 1 : Number(extension.v)
  if (version !== 1 && version !== 2) return null
  const allowed = version === 2 ? V2_KEYS : V1_KEYS
  for (const key of Object.keys(extension)) {
    if (!allowed.includes(key)) return null
  }
  const relayAccount = normalizeAccountName(extension.relay_account)
  if (!isValidHiveAccountName(relayAccount) || relayAccount === product.author) return null
  const legacyPortal = version === 1 ? httpsUrl(extension.upload_url) : ''
  const onboarding = version === 1
    ? (extension.onboarding === 'upload' && legacyPortal ? 'upload' : 'manual')
    : 'upload'
  return {
    ...product,
    relay: {
      v: version,
      plan: RELAY_PROVIDER_PLAN,
      relayAccount,
      // v2 reads the portal from the relay account's status once it is loaded.
      portalUrl: legacyPortal,
      onboarding,
      status: cleanStatus(extension.status),
      support: version === 1 ? httpsUrl(extension.support) : '',
      docs: version === 1 ? httpsUrl(extension.docs) : '',
      region: version === 1 ? cleanText(extension.region, 40) : '',
      features: version === 1 ? cleanFeatures(extension.features) : [],
      maxBlogs: 0
    }
  }
}

/** True for a provider listing that is currently accepting tenants. */
export function isRelayProviderAvailable (provider) {
  return Boolean(provider && provider.status === 1 && provider.relay && provider.relay.status === 1)
}

/** Merge a relay account status into a listing for display and onboarding. */
export function withRelayStatus (provider, status) {
  if (!provider || !status) return provider
  return {
    ...provider,
    relay: {
      ...provider.relay,
      portalUrl: httpsUrl(status.portal),
      capacity: Number(status.capacity && status.capacity.maxTenants) || 0,
      version: status.version,
      healthy: status.ok === true,
      updatedAt: status.updatedAt
    }
  }
}

/** Portal URL for a listing, only when the relay published a valid one. */
export function relayProviderPortal (provider) {
  return httpsUrl(provider && provider.relay && provider.relay.portalUrl)
}

/** Canonical dashboard handoff for a provider's relay account. */
export function relayProviderAuthorizePath (provider, blog = '') {
  if (!provider || !provider.relay || !provider.relay.relayAccount) return ''
  const portal = relayProviderPortal(provider)
  if (!portal) return ''
  const owner = normalizeAccountName(blog) || normalizeAccountName(provider.author)
  if (!isValidHiveAccountName(owner)) return ''
  const reference = provider.author + '/' + provider.permlink
  return '/settings/blog/vault?account=' + encodeURIComponent(owner) +
    '&relay=' + encodeURIComponent(provider.relay.relayAccount) +
    '&upload=' + encodeURIComponent(portal) +
    '&provider=' + encodeURIComponent(reference) +
    '&hours=' + encodeURIComponent(String(provider.recurrenceHours || '')) +
    '&connect=1#vault-relay-title'
}

/** Human billing line, e.g. `5.000 HBD every month`. */
export function relayProviderBilling (provider) {
  if (!provider) return ''
  return provider.priceLabel + ' ' + vaultRecurrencePhrase(provider.recurrenceHours)
}

/** Period label used in the provider body and UI. */
export function relayProviderPeriod (provider) {
  return provider ? vaultRecurrenceLabel(provider.recurrenceHours) : t('subscribePage.recurrencePeriod')
}

/**
 * Build the HOM product post for a relay provider.
 *
 * The listing names the relay account, price and recurrence. Everything else —
 * the upload portal, live capacity and health — is read from that account's
 * published status metadata.
 */
export function buildRelayProviderProductOperation ({
  account,
  permlink = 'relay-service',
  title = '',
  price = '5.000 HBD',
  recurrenceHours = 730,
  relayAccount = '',
  status = 1
} = {}) {
  const owner = normalizeAccountName(account)
  const relay = normalizeAccountName(relayAccount)
  const slug = String(permlink || '').trim().toLowerCase()
  if (!isValidHiveAccountName(owner) || !isValidHiveAccountName(relay) || owner === relay) return null
  if (!PERMLINK_RE.test(slug)) return null
  const formattedPrice = formatVaultPrice(price)
  const priceValue = vaultPriceValue(formattedPrice)
  const hours = Number(recurrenceHours)
  if (!formattedPrice || !priceValue || priceValue <= 0) return null
  if (!Number.isInteger(hours) || hours < 24 || hours > 8760) return null
  const providerTitle = cleanText(title, 80) || 'Vault relay — @' + relay
  const providerStatus = cleanStatus(status)
  const body = [
    '# ' + providerTitle,
    '',
    'Managed Banksia Vault relay for one creator blog.',
    '',
    '**Price:** ' + formattedPrice + ' ' + vaultRecurrencePhrase(hours) + '.',
    '**Relay account:** `@' + relay + '`.',
    '',
    'The portal, live capacity and health are published by the relay account',
    'itself. This listing only names the account; the app reads the rest from',
    'chain.',
    '',
    '## How to start',
    '',
    '1. Pay the subscription from your Hive account.',
    '2. Open the listing and click **Connect @' + relay + '**.',
    '3. Create the relay certificate and send the encrypted bundle from the Vault',
    '   dashboard.',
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
    'dashboard to stop new delegated bulletins immediately.'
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
        relay_account: relay,
        status: providerStatus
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
function parseRelayBundleKey (value) {
  if (!isPlainObject(value) || value.kty !== 'EC' || value.crv !== 'P-256' ||
    typeof value.x !== 'string' || typeof value.y !== 'string') {
    return null
  }
  try {
    if (base64UrlDecode(value.x).length !== 32 || base64UrlDecode(value.y).length !== 32) return null
  } catch {
    return null
  }
  return { kty: 'EC', crv: 'P-256', x: value.x, y: value.y }
}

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
  if (normalizeAccountName(status.relay_account) !== normalizeAccountName(account.name)) return null
  const updated = Date.parse(String(status.updated_at || ''))
  const started = Date.parse(String(status.started_at || ''))
  if (!Number.isFinite(updated)) return null
  const capacity = isPlainObject(status.capacity) ? status.capacity : {}
  const tenants = Number(status.tenants)
  const relays = Array.isArray(status.relays) ? status.relays : []
  return {
    v: 1,
    relayAccount: normalizeAccountName(status.relay_account),
    portal: typeof status.portal === 'string' ? status.portal : '',
    bundleKey: parseRelayBundleKey(status.bundle_key),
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

/**
 * A dashboard health line built from the relay's published status.
 *
 * The relay rewrites its snapshot only when the meaningful state changes, so
 * `updatedAt` is the age of the last change, not a heartbeat. A healthy but
 * quiet relay can go days without a write; do not report that as unhealthy.
 */
export function relayHealthSummary (status, { now = Date.now() } = {}) {
  if (!status) {
    return {
      tone: 'warning',
      label: t('vaultRelayProvider.noLiveStatus'),
      detail: t('vaultRelayProvider.noLiveStatusDetail')
    }
  }
  const detail = relayProviderStatusLabel(status, { now })
  if (!status.ok) {
    return { tone: 'negative', label: t('vaultRelayProvider.reportsProblem'), detail }
  }
  return { tone: 'positive', label: t('widgetWitnessHealth.healthy'), detail }
}

function relativeAge (ms) {
  const minutes = Math.round(ms / 60000)
  if (minutes < 1) return t('time.justNow')
  if (minutes < 60) return t('vaultRelayProvider.age.minutes', { count: minutes })
  const hours = Math.round(minutes / 60)
  if (hours < 24) return t('vaultRelayProvider.age.hours', { count: hours })
  return t('vaultRelayProvider.age.days', { count: Math.round(hours / 24) })
}

/** Short human summary for a relay account status. */
export function relayProviderStatusLabel (status, { now = Date.now(), maxAgeMs = 7 * 24 * 60 * 60 * 1000 } = {}) {
  if (!status) return ''
  const age = relayStatusAge(status, now)
  const tenants = Number(status.tenants) || 0
  const max = Number(status.capacity.maxTenants) || 0
  const capacity = max > 0
    ? t('vaultRelayProvider.capacityOfMax', { tenants, max })
    : t('vaultRelayProvider.capacity', { tenants })
  const relative = relativeAge(age)
  if (age > maxAgeMs) return t('vaultRelayProvider.lastReport', { age: relative, capacity })
  if (!status.ok) return t('vaultRelayProvider.reportedUnhealthy', { age: relative, capacity })
  return t('vaultRelayProvider.live', { age: relative, capacity })
}
