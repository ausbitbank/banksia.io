// Turns accepted portal uploads into relay tenants.
//
// This process is the only part of the portal with access to the relay posting
// WIF. It writes per-tenant bundle/secret files, updates the v2 relay config and
// touches a reload flag that a host path unit uses to restart the relay.

import { readFile, readdir, rename, unlink } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  isPlainObject,
  isV2BundleEnvelope,
  latestRelayPayments,
  mergeRelayConfig,
  normalizeAccount,
  openEncryptedRelayBundle,
  openRelayBundle,
  parseCompBlogs,
  parseEnvFile,
  paymentWindow,
  readTenantStates,
  removeRelayTenant,
  tenantRecord,
  validateBundleEnvelope,
  writeConfigFile,
  writeFileAtomic
} from './lib.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
const WIF_RE = /^(?:5[HJK][1-9A-HJ-NP-Za-km-z]{49}|[KL][1-9A-HJ-NP-Za-km-z]{50,51})$/

function log (message, fields = {}) {
  console.log('[relay-worker]', message, fields)
}

async function readJson (path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

async function writeStatus (dataDir, blog, payload) {
  await writeFileAtomic(join(dataDir, 'status', blog + '.json'), JSON.stringify({
    blog,
    at: new Date().toISOString(),
    ...payload
  }), 0o600)
}

async function readTenantState (dataDir, blog) {
  try {
    const state = JSON.parse(await readFile(join(dataDir, 'tenants', blog + '.json'), 'utf8'))
    return isPlainObject(state) ? state : null
  } catch {
    return null
  }
}

async function writeTenantState (dataDir, state) {
  const blog = normalizeAccount(state.blog)
  if (!blog) throw new Error('A tenant state needs a blog.')
  await writeFileAtomic(join(dataDir, 'tenants', blog + '.json'), JSON.stringify({
    ...state,
    blog,
    updatedAt: new Date().toISOString()
  }, null, 2), 0o600)
}

async function defaultFetchHistory (node, account, limit = 1000, start = -1) {
  const response = await fetch(node, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'condenser_api.get_account_history',
      params: [account, start, limit]
    }),
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error('Hive history returned HTTP ' + response.status)
  const body = await response.json()
  if (body?.error) throw new Error(body.error.message || 'Hive history failed')
  return Array.isArray(body?.result) ? body.result : []
}

async function providerPayments ({ hiveNode, providerAccount, product, minAmount, pages, fetchHistory }) {
  const rows = []
  let start = -1
  for (let page = 0; page < pages; page++) {
    const batch = await fetchHistory(hiveNode, providerAccount, 1000, start)
    if (!Array.isArray(batch) || !batch.length) break
    rows.push(...batch)
    const first = Array.isArray(batch[0]) ? batch[0][0] : null
    if (!Number.isInteger(first) || first <= 0) break
    start = first - 1
  }
  return latestRelayPayments(rows, { provider: providerAccount, product, minAmount })
}

/**
 * Process one accepted upload request.
 *
 * @returns {{ ok: boolean, blog: string, error?: string }}
 */
function preissuedPeriods (payload) {
  const periods = new Set(Object.keys(payload?.periodRings || {}))
  for (const set of Object.values(payload?.tierKeys || {})) {
    if (isPlainObject(set)) {
      for (const period of Object.keys(set.periodRings || {})) periods.add(period)
    }
  }
  return [...periods].sort()
}

export async function processRequest ({
  request,
  dataDir,
  configPath,
  wif,
  relayAccount,
  reloadPath,
  bundlePrivateKey = ''
}) {
  if (!isPlainObject(request)) throw new Error('The upload request is invalid.')
  const blog = normalizeAccount(request.blog)
  const tenant = tenantRecord({
    blog,
    product: request.product,
    relayAccount: request.relayAccount,
    container: request.container
  })
  if (!tenant) throw new Error('The upload request has an invalid blog, product or relay account.')
  if (normalizeAccount(relayAccount) !== tenant.relayAccount) {
    throw new Error('The upload request is for a different relay account.')
  }
  const problem = validateBundleEnvelope(request.bundle, {
    blog: tenant.blog,
    relayAccount: tenant.relayAccount
  })
  if (problem) throw new Error(problem)
  const v2 = isV2BundleEnvelope(request.bundle)
  const passphrase = v2 ? '' : String(request.passphrase || '')
  if (v2) {
    if (!bundlePrivateKey) {
      throw new Error('The relay bundle private key is missing. Set RELAY_BUNDLE_PRIVATE_KEY.')
    }
  } else if (passphrase.length < 12 || passphrase.length > 1024 || /[\r\n]/.test(passphrase)) {
    throw new Error('The bundle passphrase is invalid.')
  }
  if (!WIF_RE.test(String(wif || ''))) throw new Error('The relay posting WIF is missing or invalid.')
  const payload = v2
    ? await openEncryptedRelayBundle(request.bundle, bundlePrivateKey, {
        blog: tenant.blog,
        relayAccount: tenant.relayAccount
      })
    : await openRelayBundle(request.bundle, passphrase)

  const bundlePath = join(dataDir, 'relays', tenant.id, 'bundle.json')
  const secretPath = join(dataDir, 'secrets', tenant.id + '.env')
  await writeFileAtomic(bundlePath, JSON.stringify(request.bundle, null, 2), 0o600)
  await writeFileAtomic(secretPath, [
    '# Relay tenant ' + tenant.id + '. Mode 0600. Never commit this file.',
    'RELAY_POSTING_WIF=' + wif,
    ...(v2 ? [] : ['RELAY_BUNDLE_PASSPHRASE=' + passphrase]),
    ''
  ].join('\n'), 0o600)

  const config = await readJson(configPath)
  const next = mergeRelayConfig(config, tenant)
  await writeConfigFile(configPath, JSON.stringify(next, null, 2) + '\n', 0o600)
  await writeFileAtomic(reloadPath, String(Date.now()), 0o600)
  const previous = await readTenantState(dataDir, tenant.blog)
  const preissued = preissuedPeriods(payload)
  await writeTenantState(dataDir, {
    blog: tenant.blog,
    product: tenant.product,
    relayAccount: tenant.relayAccount,
    container: tenant.container,
    status: 'active',
    addedAt: previous?.addedAt || new Date().toISOString(),
    period: payload.period,
    ringKid: payload.ringKid,
    preissued: preissued.length > 0,
    preissuedPeriods: preissued,
    lastPaymentAt: previous?.lastPaymentAt || null,
    paidThrough: previous?.paidThrough || null
  })
  await writeStatus(dataDir, tenant.blog, {
    ok: true,
    product: tenant.product,
    relayAccount: tenant.relayAccount,
    period: payload.period,
    ringKid: payload.ringKid
  })
  return { ok: true, blog: tenant.blog }
}

/**
 * Reconcile tenants with the provider's relay payments.
 *
 * Active tenants whose paid period and grace have elapsed are removed from the
 * relay config; suspended tenants with a fresh payment are added back from the
 * bundle the worker already stores. The creator does not have to re-upload.
 */
export async function auditTenants ({
  dataDir,
  configPath,
  reloadPath,
  providerAccount,
  product,
  minAmount = 0,
  compBlogs = [],
  recurrenceHours = 730,
  graceHours = 72,
  historyPages = 5,
  hiveNode = 'https://api.hive.blog',
  fetchHistory = defaultFetchHistory,
  now = Date.now(),
  logger = console
}) {
  const states = await readTenantStates(dataDir)
  if (!states.length) return { checked: 0, suspended: 0, restored: 0, overdue: 0 }

  const payments = await providerPayments({
    hiveNode,
    providerAccount,
    product,
    minAmount,
    pages: Math.max(1, Number(historyPages) || 5),
    fetchHistory
  })

  let config = await readJson(configPath)
  let changed = false
  let suspended = 0
  let restored = 0
  let overdue = 0

  for (const state of states) {
    const blog = normalizeAccount(state.blog)
    const comped = Array.isArray(compBlogs) && compBlogs.includes(blog)
    const payment = comped ? null : payments.get(blog)
    const window = comped
      ? { paidAt: null, paidThrough: null, overdue: false, suspend: false }
      : paymentWindow({
          lastPaymentAt: payment?.timestamp,
          recurrenceHours,
          graceHours,
          now
        })
    const wasSuspended = state.status === 'suspended'
    let status = 'active'
    if (!comped && payment && window.overdue) status = window.suspend ? 'suspended' : 'overdue'
    else if (!comped && !payment && wasSuspended) status = 'suspended'
    if (status === 'overdue') overdue++

    const inConfig = (Array.isArray(config.relays) ? config.relays : []).some(entry =>
      normalizeAccount(entry.blog) === blog
    )

    if (status === 'suspended' && inConfig) {
      config = removeRelayTenant(config, blog).config
      changed = true
      suspended++
      logger.warn?.('tenant suspended for unpaid relay fee', { blog })
    } else if (status !== 'suspended' && !inConfig) {
      const tenant = tenantRecord(state)
      if (!tenant) continue
      config = mergeRelayConfig(config, tenant)
      changed = true
      restored++
      logger.info?.('tenant restored after payment', { blog })
    }

    await writeTenantState(dataDir, {
      ...state,
      status,
      comped,
      lastPaymentAt: comped ? null : (payment?.timestamp || state.lastPaymentAt || null),
      lastTxid: comped ? null : (payment?.txid || state.lastTxid || null),
      paidThrough: comped
        ? null
        : (window.paidThrough ? new Date(window.paidThrough).toISOString() : state.paidThrough || null),
      lastCheckedAt: new Date(now).toISOString()
    })
  }

  if (changed) {
    await writeConfigFile(configPath, JSON.stringify(config, null, 2) + '\n', 0o600)
    await writeFileAtomic(reloadPath, String(Date.now()), 0o600)
  }
  return { checked: states.length, suspended, restored, overdue }
}

export async function processInbox ({
  dataDir,
  configPath,
  wif,
  relayAccount,
  reloadPath,
  bundlePrivateKey = '',
  logger = console
}) {
  const inbox = join(dataDir, 'inbox')
  let names
  try {
    names = (await readdir(inbox)).filter(name => name.endsWith('.json')).sort()
  } catch {
    return { processed: 0, failed: 0 }
  }
  let processed = 0
  let failed = 0
  for (const name of names) {
    const path = join(inbox, name)
    try {
      const request = await readJson(path)
      const result = await processRequest({
        request,
        dataDir,
        configPath,
        wif,
        relayAccount,
        reloadPath,
        bundlePrivateKey
      })
      await unlink(path)
      processed++
      logger.info?.('tenant ready', { blog: result.blog })
    } catch (error) {
      failed++
      const message = error?.message || 'The upload could not be processed.'
      try {
        const request = await readJson(path)
        if (request?.blog) {
          await writeStatus(dataDir, normalizeAccount(request.blog), { ok: false, error: message })
        }
      } catch {
        // A malformed request still needs to be quarantined below.
      }
      try {
        await rename(path, join(inbox, 'failed', name))
      } catch {
        // Keep the original if the move fails; the next cycle retries.
      }
      logger.error?.('tenant upload failed', { file: name, message })
    }
  }
  return { processed, failed }
}

async function loadSecretValues (secretFile, env) {
  const values = parseEnvFile(await readFile(secretFile, 'utf8').catch(() => ''))
  const envWif = String(env.RELAY_POSTING_WIF || '').trim()
  const envBundleKey = String(env.RELAY_BUNDLE_PRIVATE_KEY || '').trim()
  return {
    wif: envWif || String(values.RELAY_POSTING_WIF || '').trim(),
    bundlePrivateKey: envBundleKey || String(values.RELAY_BUNDLE_PRIVATE_KEY || '').trim()
  }
}

async function main () {
  const dataDir = resolve(process.env.PORTAL_DATA_DIR || join(ROOT, 'data'))
  const configPath = resolve(process.env.RELAY_CONFIG_PATH || join(ROOT, 'relay.config.json'))
  const secretFile = resolve(process.env.RELAY_SECRET_FILE || join(dataDir, 'secrets.env'))
  const reloadPath = resolve(process.env.RELAY_RELOAD_FILE || join(dataDir, 'reload'))
  const relayAccount = normalizeAccount(process.env.PORTAL_ACCOUNT || 'ausbit-relay')
  const providerAccount = normalizeAccount(process.env.PORTAL_PROVIDER || 'ausbitbank')
  const product = String(process.env.PORTAL_PRODUCT || 'ausbitbank/relay-service').trim().toLowerCase()
  const minAmount = Number(process.env.PORTAL_MIN_AMOUNT) || 0
  const compBlogs = parseCompBlogs(process.env.PORTAL_COMP_BLOGS)
  const recurrenceHours = Number(process.env.PORTAL_RECURRENCE_HOURS) || 730
  const graceHours = Number(process.env.PORTAL_GRACE_HOURS) || 72
  const historyPages = Number(process.env.PORTAL_HISTORY_PAGES) || 5
  const hiveNode = process.env.PORTAL_HIVE_NODE || 'https://api.hive.blog'
  const auditEvery = Math.max(60_000, Number(process.env.AUDIT_MS) || 6 * 60 * 60 * 1000)
  const { wif, bundlePrivateKey } = await loadSecretValues(secretFile, process.env)
  const once = process.argv.includes('--once')
  const interval = Math.max(1000, Number(process.env.POLL_MS) || 2000)

  if (!WIF_RE.test(wif)) {
    console.error('[relay-worker] RELAY_POSTING_WIF is missing from the relay secret file.')
    process.exit(2)
  }

  let lastAudit = 0
  const audit = async () => {
    const result = await auditTenants({
      dataDir,
      configPath,
      reloadPath,
      providerAccount,
      product,
      minAmount,
      compBlogs,
      recurrenceHours,
      graceHours,
      historyPages,
      hiveNode
    })
    lastAudit = Date.now()
    if (result.checked || result.suspended || result.restored) log('audit complete', result)
    return result
  }

  const run = async () => {
    const result = await processInbox({
      dataDir,
      configPath,
      wif,
      relayAccount,
      reloadPath,
      bundlePrivateKey
    })
    if (result.processed || result.failed) log('cycle complete', result)
    if (Date.now() - lastAudit >= auditEvery) {
      await audit().catch(error => log('audit failed', { message: error?.message || 'audit-failed' }))
    }
    return result
  }

  if (once) {
    await run()
    return
  }

  log('watching for portal uploads', { dataDir, configPath, relayAccount })
  let timer = null
  const stop = () => {
    if (timer) clearTimeout(timer)
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  const tick = async () => {
    await run().catch(error => log('cycle failed', { message: error?.message || 'worker-failed' }))
    timer = setTimeout(tick, interval)
  }
  await tick()
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error('[relay-worker] fatal:', error?.message || error)
    process.exit(1)
  })
}
