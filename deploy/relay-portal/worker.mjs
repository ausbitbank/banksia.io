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
  mergeRelayConfig,
  normalizeAccount,
  openRelayBundle,
  parseEnvFile,
  tenantRecord,
  validateBundleEnvelope,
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

/**
 * Process one accepted upload request.
 *
 * @returns {{ ok: boolean, blog: string, error?: string }}
 */
export async function processRequest ({
  request,
  dataDir,
  configPath,
  wif,
  relayAccount,
  reloadPath
}) {
  if (!isPlainObject(request)) throw new Error('The upload request is invalid.')
  const blog = normalizeAccount(request.blog)
  const tenant = tenantRecord({
    blog,
    product: request.product,
    relayAccount: request.relayAccount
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
  const passphrase = String(request.passphrase || '')
  if (passphrase.length < 12 || passphrase.length > 1024 || /[\r\n]/.test(passphrase)) throw new Error('The bundle passphrase is invalid.')
  if (!WIF_RE.test(String(wif || ''))) throw new Error('The relay posting WIF is missing or invalid.')
  await openRelayBundle(request.bundle, passphrase)

  const bundlePath = join(dataDir, 'relays', tenant.id, 'bundle.json')
  const secretPath = join(dataDir, 'secrets', tenant.id + '.env')
  await writeFileAtomic(bundlePath, JSON.stringify(request.bundle, null, 2), 0o600)
  await writeFileAtomic(secretPath, [
    '# Relay tenant ' + tenant.id + '. Mode 0600. Never commit this file.',
    'RELAY_POSTING_WIF=' + wif,
    'RELAY_BUNDLE_PASSPHRASE=' + passphrase,
    ''
  ].join('\n'), 0o600)

  const config = await readJson(configPath)
  const next = mergeRelayConfig(config, tenant)
  await writeFileAtomic(configPath, JSON.stringify(next, null, 2) + '\n', 0o600)
  await writeFileAtomic(reloadPath, String(Date.now()), 0o600)
  await writeStatus(dataDir, tenant.blog, {
    ok: true,
    product: tenant.product,
    relayAccount: tenant.relayAccount,
    period: request.bundle?.period || ''
  })
  return { ok: true, blog: tenant.blog }
}

export async function processInbox ({
  dataDir,
  configPath,
  wif,
  relayAccount,
  reloadPath,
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
        reloadPath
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

async function loadWif (secretFile, env) {
  if (env.RELAY_POSTING_WIF) return env.RELAY_POSTING_WIF.trim()
  const values = parseEnvFile(await readFile(secretFile, 'utf8').catch(() => ''))
  return String(values.RELAY_POSTING_WIF || '').trim()
}

async function main () {
  const dataDir = resolve(process.env.PORTAL_DATA_DIR || join(ROOT, 'data'))
  const configPath = resolve(process.env.RELAY_CONFIG_PATH || join(ROOT, 'relay.config.json'))
  const secretFile = resolve(process.env.RELAY_SECRET_FILE || join(dataDir, 'secrets.env'))
  const reloadPath = resolve(process.env.RELAY_RELOAD_FILE || join(dataDir, 'reload'))
  const relayAccount = normalizeAccount(process.env.PORTAL_ACCOUNT || 'ausbit-relay')
  const wif = await loadWif(secretFile, process.env)
  const once = process.argv.includes('--once')
  const interval = Math.max(1000, Number(process.env.POLL_MS) || 2000)

  if (!WIF_RE.test(wif)) {
    console.error('[relay-worker] RELAY_POSTING_WIF is missing from the relay secret file.')
    process.exit(2)
  }

  const run = async () => {
    const result = await processInbox({
      dataDir,
      configPath,
      wif,
      relayAccount,
      reloadPath
    })
    if (result.processed || result.failed) log('cycle complete', result)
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
