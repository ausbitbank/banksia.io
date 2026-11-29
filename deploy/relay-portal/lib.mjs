// Shared helpers for the managed relay upload portal and its worker.

import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export const RELAY_BUNDLE_TYPE = 'banksia.vault.relay@1'
export const TOKEN_RE = /^[A-Za-z0-9_-]{40,64}$/
export const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
export const PRODUCT_RE = /^[a-z][a-z0-9.-]{2,15}\/[a-z0-9][a-z0-9._-]{0,255}$/
export const PERIOD_RE = /^\d{4}-(?:0[1-9]|1[0-2])$/

export function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

export function isAccount (value) {
  return ACCOUNT_RE.test(normalizeAccount(value))
}

export function isProduct (value) {
  return PRODUCT_RE.test(String(value || '').trim().toLowerCase())
}

export function isToken (value) {
  return TOKEN_RE.test(String(value || ''))
}

export function isPlainObject (value) {
  return Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

export function tenantRecord ({ blog, product, relayAccount, container = 'banksia-vault' }) {
  const owner = normalizeAccount(blog)
  const relay = normalizeAccount(relayAccount)
  const ref = String(product || '').trim().toLowerCase()
  if (!isAccount(owner) || !isAccount(relay) || !isProduct(ref)) return null
  if (!ref.startsWith(owner + '/')) return null
  const id = owner
  return {
    id,
    blog: owner,
    product: ref,
    container,
    relayAccount: relay,
    bundleFile: 'data/relays/' + id + '/bundle.json',
    secretFile: 'data/secrets/' + id + '.env'
  }
}

function rawTenant (value) {
  if (!isPlainObject(value)) return null
  return tenantRecord({
    blog: value.blog,
    product: value.product,
    relayAccount: value.relayAccount || value.relay_account,
    container: value.container || 'banksia-vault'
  })
}

/**
 * Upsert a tenant into a v1 or v2 relay config.
 *
 * The relay reads v2 suites; a v1 config is converted without dropping any of
 * its existing settings.
 */
export function mergeRelayConfig (config, tenant) {
  if (!isPlainObject(config)) throw new Error('The relay config must be an object.')
  const record = rawTenant(tenant)
  if (!record) throw new Error('The relay tenant is invalid.')
  let base
  if (config.v === 1) {
    const existing = rawTenant({
      ...config,
      relayAccount: config.relayAccount || config.relay_account
    })
    if (existing) {
      // Preserve the v1 single-relay file paths; a portal-managed tenant uses
      // the standard per-tenant paths, but the first relay may point at the
      // suite secret/env files.
      existing.bundleFile = config.bundleFile || existing.bundleFile
      existing.secretFile = config.secretFile || existing.secretFile
    }
    base = {
      v: 2,
      dataDir: config.dataDir || 'data',
      secretFile: config.secretFile || 'data/secrets.env',
      hive: config.hive,
      bulletin: config.bulletin,
      admin: config.admin,
      dryRun: Boolean(config.dryRun),
      relays: existing ? [{
        id: existing.id,
        blog: existing.blog,
        product: existing.product,
        container: existing.container,
        relayAccount: existing.relayAccount,
        bundleFile: existing.bundleFile,
        secretFile: existing.secretFile
      }] : []
    }
  } else if (config.v === 2) {
    if (!Array.isArray(config.relays)) throw new Error('The relay config relays list is missing.')
    base = { ...config, relays: config.relays.map(entry => ({ ...entry })) }
  } else {
    throw new Error('Unsupported relay config version.')
  }
  const index = base.relays.findIndex(entry =>
    String(entry.blog || '').toLowerCase() === record.blog ||
    String(entry.id || '').toLowerCase() === record.id
  )
  const entry = {
    id: record.id,
    blog: record.blog,
    product: record.product,
    container: record.container,
    relayAccount: record.relayAccount,
    bundleFile: record.bundleFile,
    secretFile: record.secretFile
  }
  if (index >= 0) base.relays[index] = { ...base.relays[index], ...entry }
  else base.relays.push(entry)
  return base
}

export function validateBundleEnvelope (bundle, { blog, relayAccount }) {
  if (!isPlainObject(bundle)) return 'The bundle must be a JSON object.'
  if (bundle.v !== 1) return 'Unsupported relay bundle version.'
  if (bundle.type !== RELAY_BUNDLE_TYPE) return 'This is not a banksia.vault.relay@1 bundle.'
  if (normalizeAccount(bundle.blog) !== normalizeAccount(blog)) return 'The bundle belongs to a different blog.'
  if (normalizeAccount(bundle.relay_account) !== normalizeAccount(relayAccount)) {
    return 'The bundle belongs to a different relay account.'
  }
  if (!isPlainObject(bundle.kdf)) return 'The bundle KDF is missing.'
  return ''
}

export async function writeFileAtomic (path, data, mode = 0o600) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temp = path + '.tmp-' + process.pid + '-' + Date.now()
  await writeFile(temp, data, { encoding: 'utf8', mode })
  await rename(temp, path)
}

export function parseEnvFile (text) {
  const out = {}
  for (const line of String(text || '').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq < 1) continue
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1)
  }
  return out
}
