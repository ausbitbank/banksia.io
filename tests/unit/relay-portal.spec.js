import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webcrypto } from 'node:crypto'
import {
  estimateCapacity,
  findRelayPayment,
  latestRelayPayments,
  mergeRelayConfig,
  openRelayBundle,
  paymentWindow,
  parseCompBlogs,
  removeRelayTenant,
  tenantRecord,
  validateBundleEnvelope,
  writeConfigFile,
  writeFileAtomic
} from '../../deploy/relay-portal/lib.mjs'
import { createRelayBundle } from '../../src/services/vault/vaultRelay'
import { auditTenants, processRequest } from '../../deploy/relay-portal/worker.mjs'
import { createPortalServer, ensurePortalDirs } from '../../deploy/relay-portal/server.mjs'

const WIF = '5H' + '1'.repeat(49)
const TOKEN = 'a'.repeat(43)
const PASSPHRASE = 'correct horse battery'

function b64 (bytes) {
  return Buffer.from(bytes).toString('base64url')
}

async function makeBundle ({
  blog = 'alice',
  relayAccount = 'ausbit-relay',
  passphrase = PASSPHRASE
} = {}) {
  const keyringKey = webcrypto.getRandomValues(new Uint8Array(32))
  const ringKey = webcrypto.getRandomValues(new Uint8Array(32))
  const salt = webcrypto.getRandomValues(new Uint8Array(16))
  const iv = webcrypto.getRandomValues(new Uint8Array(12))
  const plaintext = {
    keyring: { '2026-11': b64(keyringKey) },
    ringKid: '2026-11',
    ringKey: b64(ringKey),
    period: '2026-11',
    createdAt: '2026-11-29T00:00:00.000Z'
  }
  const aad = new TextEncoder().encode('banksia.vault.relay@1|' + blog + '|' + relayAccount)
  const base = await webcrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  const key = await webcrypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 10000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  )
  const ct = await webcrypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad },
    key,
    new TextEncoder().encode(JSON.stringify(plaintext))
  )
  return {
    v: 1,
    type: 'banksia.vault.relay@1',
    blog,
    relay_account: relayAccount,
    alg: 'PBKDF2-SHA256-A256GCM',
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 10000, salt: b64(salt) },
    iv: b64(iv),
    ct: b64(new Uint8Array(ct))
  }
}

const BUNDLE = await makeBundle()

const dirs = []
async function tempDir () {
  const dir = await mkdtemp(join(tmpdir(), 'relay-portal-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

describe('relay portal config', () => {
  it('converts a v1 relay config to v2 and adds a tenant without dropping settings', () => {
    const tenant = tenantRecord({
      blog: 'alice',
      product: 'alice/membership',
      relayAccount: 'ausbit-relay'
    })
    const next = mergeRelayConfig({
      v: 1,
      blog: 'first-blog',
      product: 'first-blog/membership',
      relayAccount: 'ausbit-relay',
      dataDir: 'data',
      secretFile: 'data/secrets.env',
      hive: { nodes: ['https://api.hive.blog'] },
      admin: { host: '0.0.0.0', port: 8789, enabled: true }
    }, tenant)

    expect(next.v).toBe(2)
    expect(next.relays).toHaveLength(2)
    expect(next.relays[0]).toMatchObject({ blog: 'first-blog', secretFile: 'data/secrets.env' })
    expect(next.relays[1]).toMatchObject({
      id: 'alice',
      blog: 'alice',
      product: 'alice/membership',
      relayAccount: 'ausbit-relay',
      bundleFile: 'data/relays/alice/bundle.json',
      secretFile: 'data/secrets/alice.env'
    })
    expect(next.admin).toEqual({ host: '0.0.0.0', port: 8789, enabled: true })
  })

  it('carries a custom vault container into the relay config', () => {
    const tenant = tenantRecord({
      blog: 'alice',
      product: 'alice/membership',
      relayAccount: 'ausbit-relay',
      container: 'members-area'
    })
    expect(tenant.container).toBe('members-area')
    const next = mergeRelayConfig({ v: 2, dataDir: 'data', relays: [] }, tenant)
    expect(next.relays[0].container).toBe('members-area')
    expect(tenantRecord({
      blog: 'alice',
      product: 'alice/membership',
      relayAccount: 'ausbit-relay',
      container: 'Not A Permlink'
    })).toBeNull()
  })

  it('adds the first tenant to a bootstrapped empty suite', () => {
    const tenant = tenantRecord({ blog: 'alice', product: 'alice/membership', relayAccount: 'ausbit-relay' })
    const next = mergeRelayConfig({
      v: 2,
      dataDir: 'data',
      secretFile: 'data/secrets.env',
      hive: { nodes: ['https://api.hive.blog'] },
      admin: { host: '0.0.0.0', port: 8789, enabled: true },
      relays: []
    }, tenant)
    expect(next.relays).toHaveLength(1)
    expect(next.relays[0]).toMatchObject({ blog: 'alice', relayAccount: 'ausbit-relay' })
    expect(next.secretFile).toBe('data/secrets.env')
  })

  it('updates an existing tenant in place', () => {
    const tenant = tenantRecord({ blog: 'alice', product: 'alice/new', relayAccount: 'ausbit-relay' })
    const next = mergeRelayConfig({
      v: 2,
      dataDir: 'data',
      secretFile: 'data/secrets.env',
      relays: [{
        id: 'alice',
        blog: 'alice',
        product: 'alice/old',
        relayAccount: 'ausbit-relay',
        bundleFile: 'data/relays/alice/bundle.json',
        secretFile: 'data/secrets/alice.env'
      }]
    }, tenant)
    expect(next.relays).toHaveLength(1)
    expect(next.relays[0].product).toBe('alice/new')
  })

  it('rejects a bundle for another blog or relay', () => {
    expect(validateBundleEnvelope(BUNDLE, { blog: 'alice', relayAccount: 'ausbit-relay' })).toBe('')
    expect(validateBundleEnvelope(BUNDLE, { blog: 'bob', relayAccount: 'ausbit-relay' })).toContain('different blog')
    expect(validateBundleEnvelope(BUNDLE, { blog: 'alice', relayAccount: 'other-relay' })).toContain('different relay')
  })

  it('opens a bundle sealed by the app for the portal worker', async () => {
    const keyring = { '2026-11': b64(webcrypto.getRandomValues(new Uint8Array(32))) }
    const bundle = await createRelayBundle({
      blog: 'alice',
      relayAccount: 'ausbit-relay',
      keyring,
      ringKid: '2026-11',
      ringKey: b64(webcrypto.getRandomValues(new Uint8Array(32))),
      period: '2026-11',
      ringId: 'ring-id-from-app',
      passphrase: PASSPHRASE,
      iterations: 10000
    })
    const opened = await openRelayBundle(bundle, PASSPHRASE)
    expect(opened.keyring).toEqual(keyring)
    expect(opened.period).toBe('2026-11')
    expect(opened.ringId).toBe('ring-id-from-app')
  })
})

describe('relay payment claims', () => {
  const row = {
    trx_id: 'tx-claim-1',
    timestamp: '2026-11-29T05:00:00',
    op: ['transfer', {
      from: 'alice',
      to: 'ausbitbank',
      amount: '3.000 HBD',
      memo: JSON.stringify({ product: 'ausbitbank/relay-service', quantity: 1 })
    }]
  }

  it('matches the provider product, payer and minimum amount', () => {
    const match = findRelayPayment([[1, row]], {
      provider: 'ausbitbank',
      blog: 'alice',
      product: 'ausbitbank/relay-service',
      minAmount: 3
    })
    expect(match).toMatchObject({ txid: 'tx-claim-1', amount: 3 })
    expect(findRelayPayment([[1, row]], {
      provider: 'ausbitbank',
      blog: 'alice',
      product: 'ausbitbank/relay-service',
      minAmount: 4
    })).toBeNull()
    expect(findRelayPayment([[1, row]], {
      provider: 'ausbitbank',
      blog: 'bob',
      product: 'ausbitbank/relay-service'
    })).toBeNull()
  })
})

describe('relay config writes', () => {
  it('writes the config and leaves readable JSON', async () => {
    const dir = await tempDir()
    const path = join(dir, 'relay.config.json')
    await writeConfigFile(path, JSON.stringify({ v: 2, relays: [] }) + '\n')
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ v: 2, relays: [] })
  })
})

describe('relay portal worker', () => {
  it('writes the tenant bundle, secret, config, status and reload flag', async () => {
    const root = await tempDir()
    const dataDir = join(root, 'data')
    const configPath = join(root, 'relay.config.json')
    const reloadPath = join(dataDir, 'reload')
    await mkdir(dataDir, { recursive: true })
    await writeFile(configPath, JSON.stringify({
      v: 2,
      dataDir: 'data',
      secretFile: 'data/secrets.env',
      relays: []
    }))

    const result = await processRequest({
      request: {
        blog: 'alice',
        product: 'alice/membership',
        container: 'members-area',
        relayAccount: 'ausbit-relay',
        bundle: BUNDLE,
        passphrase: PASSPHRASE
      },
      dataDir,
      configPath,
      wif: WIF,
      relayAccount: 'ausbit-relay',
      reloadPath
    })

    expect(result).toEqual({ ok: true, blog: 'alice' })
    const config = JSON.parse(await readFile(configPath, 'utf8'))
    expect(config.relays[0]).toMatchObject({
      blog: 'alice',
      container: 'members-area',
      secretFile: 'data/secrets/alice.env'
    })
    const secret = await readFile(join(dataDir, 'secrets', 'alice.env'), 'utf8')
    expect(secret).toContain('RELAY_POSTING_WIF=' + WIF)
    expect(secret).toContain('RELAY_BUNDLE_PASSPHRASE=correct horse battery')
    expect(JSON.parse(await readFile(join(dataDir, 'relays', 'alice', 'bundle.json'), 'utf8'))).toEqual(BUNDLE)
    expect((await readFile(reloadPath, 'utf8')).length).toBeGreaterThan(0)
    expect(JSON.parse(await readFile(join(dataDir, 'status', 'alice.json'), 'utf8'))).toMatchObject({
      ok: true,
      blog: 'alice'
    })
  })
})

describe('relay account capacity', () => {
  it('raises capacity with staked or delegated RC', () => {
    const small = estimateCapacity({ maxRc: 85_000_000_000, commentCost: 1_150_000_000 })
    const large = estimateCapacity({ maxRc: 850_000_000_000, commentCost: 1_150_000_000 })
    expect(small.maxTenants).toBeGreaterThan(0)
    expect(large.maxTenants).toBeGreaterThan(small.maxTenants)
    expect(small.rcPerDay).toBe(17_000_000_000)
  })
})

describe('relay portal server', () => {
  it('claims a paid provider subscription and issues one upload token', async () => {
    const root = await tempDir()
    await ensurePortalDirs(root)
    const server = createPortalServer({
      dataDir: root,
      relayAccount: 'ausbit-relay',
      providerAccount: 'ausbitbank',
      product: 'ausbitbank/relay-service',
      minAmount: 3,
      origin: 'https://relay.ausbit.dev',
      logger: { info: vi.fn(), error: vi.fn() },
      fetchCapacity: async () => ({ maxTenants: 10, hp: 100, maxRc: 160000000000, rcPerDay: 32000000000, bulletinCost: 1600000000 }),
      fetchAccount: async () => ({
        name: 'alice',
        posting_json_metadata: JSON.stringify({
          'banksia.io': {
            blog: {
              vault: { v: 1, enabled: true, product: 'alice/membership', container: 'members-area' }
            }
          }
        })
      }),
      fetchHistory: async () => [[1, {
        trx_id: 'tx-claim-2',
        timestamp: '2026-11-29T05:00:00',
        op: ['transfer', {
          from: 'alice',
          to: 'ausbitbank',
          amount: '3.000 HBD',
          memo: JSON.stringify({ product: 'ausbitbank/relay-service', quantity: 1 })
        }]
      }]]
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    try {
      const first = await fetch('http://127.0.0.1:' + port + '/api/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ blog: 'alice' })
      })
      expect(first.status).toBe(200)
      const claimed = await first.json()
      expect(claimed).toMatchObject({ ok: true, blog: 'alice' })
      expect(claimed.uploadUrl).toMatch(/^https:\/\/relay\.ausbit\.dev\/u\//)
      const tokenRecord = JSON.parse(await readFile(join(root, 'tokens', claimed.token + '.json'), 'utf8'))
      expect(tokenRecord.container).toBe('members-area')

      const second = await fetch('http://127.0.0.1:' + port + '/api/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://banksia.io' },
        body: JSON.stringify({ blog: 'alice' })
      })
      expect(second.status).toBe(200)
      expect(second.headers.get('access-control-allow-origin')).toBe('https://banksia.io')
      const again = await second.json()
      expect(again.token).toBe(claimed.token)
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })

  it('keys rate limits on X-Real-IP, not a spoofable CF-Connecting-IP', async () => {
    const root = await tempDir()
    await ensurePortalDirs(root)
    const server = createPortalServer({
      dataDir: root,
      logger: { info: vi.fn(), error: vi.fn() }
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    const url = 'http://127.0.0.1:' + port + '/api/health'
    try {
      let last = null
      for (let index = 0; index < 31; index += 1) {
        last = await fetch(url, {
          headers: { 'cf-connecting-ip': '203.0.113.' + index }
        })
      }
      // The header is ignored, so all requests share the loopback socket key
      // and the 31st is limited. With the old behaviour every request would be
      // 200 because the attacker rotated the header.
      expect(last.status).toBe(429)

      const trusted = await fetch(url, {
        headers: { 'x-real-ip': '198.51.100.7' }
      })
      expect(trusted.status).toBe(200)
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })

  it('pages back through provider history to find an older payment', async () => {
    const root = await tempDir()
    await ensurePortalDirs(root)
    const starts = []
    const server = createPortalServer({
      dataDir: root,
      relayAccount: 'ausbit-relay',
      providerAccount: 'ausbitbank',
      product: 'ausbitbank/relay-service',
      minAmount: 3,
      historyPages: 3,
      origin: 'https://relay.ausbit.dev',
      logger: { info: vi.fn(), error: vi.fn() },
      fetchCapacity: async () => ({ maxTenants: 10, hp: 100, maxRc: 160000000000, rcPerDay: 32000000000, bulletinCost: 1600000000 }),
      fetchAccount: async () => ({
        name: 'alice',
        posting_json_metadata: JSON.stringify({
          'banksia.io': { blog: { vault: { v: 1, enabled: true, product: 'alice/membership' } } }
        })
      }),
      fetchHistory: async (_node, _account, _limit, start) => {
        starts.push(start)
        if (starts.length === 1) {
          return [[900, { trx_id: 'older', op: ['vote', { author: 'alice' }] }]]
        }
        return [[10, {
          trx_id: 'tx-claim-old',
          timestamp: '2026-11-20T05:00:00',
          op: ['transfer', {
            from: 'alice',
            to: 'ausbitbank',
            amount: '3.000 HBD',
            memo: JSON.stringify({ product: 'ausbitbank/relay-service' })
          }]
        }]]
      }
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/api/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ blog: 'alice' })
      })
      expect(response.status).toBe(200)
      expect(starts).toEqual([-1, 899])
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })

  it('reports uptime, tenant counts and relay health', async () => {
    const root = await tempDir()
    await ensurePortalDirs(root)
    await mkdir(join(root, 'tenants'), { recursive: true })
    await writeFile(join(root, 'tenants', 'alice.json'), JSON.stringify({ blog: 'alice', status: 'active' }))
    await writeFile(join(root, 'tenants', 'bob.json'), JSON.stringify({ blog: 'bob', status: 'overdue' }))
    await writeFile(join(root, 'tenants', 'carol.json'), JSON.stringify({ blog: 'carol', status: 'suspended' }))
    const server = createPortalServer({
      dataDir: root,
      relayAccount: 'ausbit-relay',
      providerAccount: 'ausbitbank',
      product: 'ausbitbank/relay-service',
      minAmount: 5,
      maxTenants: 25,
      origin: 'https://relay.ausbit.dev',
      logger: { info: vi.fn(), error: vi.fn() },
      fetchCapacity: async () => ({ maxTenants: 10, hp: 100, maxRc: 160000000000, rcPerDay: 32000000000, bulletinCost: 1600000000 }),
      fetchRelayHealth: async () => ({ ok: true, version: '0.2.0', uptimeSeconds: 120, relays: 2, warnings: [] })
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/api/status')
      expect(response.status).toBe(200)
      const body = await response.json()
      expect(body).toMatchObject({
        ok: true,
        relayAccount: 'ausbit-relay',
        tenants: { total: 3, active: 2, overdue: 1, suspended: 1 },
        capacity: { max: 10, used: 2 },
        price: '5.000 HBD',
        relay: { ok: true, relays: 2 }
      })
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })

  it('refuses a new tenant when the relay is at capacity', async () => {
    const root = await tempDir()
    await ensurePortalDirs(root)
    await mkdir(join(root, 'tenants'), { recursive: true })
    await writeFile(join(root, 'tenants', 'bob.json'), JSON.stringify({ blog: 'bob', status: 'active' }))
    const server = createPortalServer({
      dataDir: root,
      relayAccount: 'ausbit-relay',
      providerAccount: 'ausbitbank',
      product: 'ausbitbank/relay-service',
      minAmount: 3,
      origin: 'https://relay.ausbit.dev',
      logger: { info: vi.fn(), error: vi.fn() },
      fetchCapacity: async () => ({ maxTenants: 1, hp: 50, maxRc: 85000000000, rcPerDay: 17000000000, bulletinCost: 1600000000 }),
      fetchAccount: async () => ({
        name: 'alice',
        posting_json_metadata: JSON.stringify({
          'banksia.io': { blog: { vault: { v: 1, enabled: true, product: 'alice/membership' } } }
        })
      }),
      fetchHistory: async () => [[1, {
        trx_id: 'tx-cap',
        timestamp: '2026-11-29T05:00:00',
        op: ['transfer', {
          from: 'alice',
          to: 'ausbitbank',
          amount: '3.000 HBD',
          memo: JSON.stringify({ product: 'ausbitbank/relay-service' })
        }]
      }]]
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/api/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ blog: 'alice' })
      })
      expect(response.status).toBe(409)
      expect((await response.json()).error).toMatch(/at capacity/)
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })

  it('accepts one upload for a valid token and writes it to the inbox', async () => {
    const root = await tempDir()
    await ensurePortalDirs(root)
    await writeFileAtomic(join(root, 'tokens', TOKEN + '.json'), JSON.stringify({
      token: TOKEN,
      blog: 'alice',
      product: 'alice/membership',
      container: 'members-area',
      relayAccount: 'ausbit-relay',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      usedAt: null
    }))
    const server = createPortalServer({
      dataDir: root,
      relayAccount: 'ausbit-relay',
      origin: 'https://relay.banksia.io',
      logger: { info: vi.fn(), error: vi.fn() }
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    try {
      const wrong = await fetch('http://127.0.0.1:' + port + '/api/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, bundle: BUNDLE, passphrase: 'wrong passphrase value' })
      })
      expect(wrong.status).toBe(400)

      const upload = await fetch('http://127.0.0.1:' + port + '/api/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, bundle: BUNDLE, passphrase: PASSPHRASE })
      })
      expect(upload.status).toBe(200)
      expect(await upload.json()).toMatchObject({ ok: true, blog: 'alice' })

      const second = await fetch('http://127.0.0.1:' + port + '/api/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, bundle: BUNDLE, passphrase: PASSPHRASE })
      })
      expect(second.status).toBe(409)
      const inbox = await import('node:fs/promises').then(fs => fs.readdir(join(root, 'inbox')))
      const files = inbox.filter(name => name.endsWith('.json'))
      expect(files).toHaveLength(1)
      const request = JSON.parse(await readFile(join(root, 'inbox', files[0]), 'utf8'))
      expect(request.container).toBe('members-area')
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })
})

describe('relay subscription lifecycle', () => {
  it('uses the newest matching payment and resolves the paid window', () => {
    const rows = [
      [1, {
        trx_id: 'old',
        timestamp: '2026-09-01T00:00:00',
        op: ['transfer', { from: 'alice', to: 'ausbitbank', amount: '5.000 HBD', memo: '{"product":"ausbitbank/relay-service"}' }]
      }],
      [2, {
        trx_id: 'new',
        timestamp: '2026-11-01T00:00:00',
        op: ['transfer', { from: 'alice', to: 'ausbitbank', amount: '5.000 HBD', memo: '{"product":"ausbitbank/relay-service"}' }]
      }]
    ]
    const payments = latestRelayPayments(rows, { provider: 'ausbitbank', product: 'ausbitbank/relay-service', minAmount: 5 })
    expect(payments.get('alice').txid).toBe('new')

    const current = paymentWindow({ lastPaymentAt: '2026-11-01T00:00:00', recurrenceHours: 730, graceHours: 72, now: Date.parse('2026-11-20T00:00:00') })
    expect(current.overdue).toBe(false)
    const overdue = paymentWindow({ lastPaymentAt: '2026-11-01T00:00:00', recurrenceHours: 730, graceHours: 72, now: Date.parse('2026-12-02T00:00:00') })
    expect(overdue).toMatchObject({ overdue: true, suspend: false })
    const suspended = paymentWindow({ lastPaymentAt: '2026-11-01T00:00:00', recurrenceHours: 730, graceHours: 72, now: Date.parse('2026-12-06T00:00:00') })
    expect(suspended.suspend).toBe(true)
  })

  it('removes a tenant from v1 and v2 configs', () => {
    const v1 = removeRelayTenant({
      v: 1,
      blog: 'alice',
      product: 'alice/membership',
      relayAccount: 'ausbit-relay',
      dataDir: 'data',
      secretFile: 'data/secrets.env'
    }, 'alice')
    expect(v1.changed).toBe(true)
    expect(v1.config).toMatchObject({ v: 2, relays: [] })

    const v2 = removeRelayTenant({
      v: 2,
      relays: [{ id: 'alice', blog: 'alice' }, { id: 'bob', blog: 'bob' }]
    }, 'alice')
    expect(v2.config.relays).toHaveLength(1)
    expect(v2.config.relays[0].blog).toBe('bob')
  })

  it('suspends an unpaid tenant and restores it after a payment', async () => {
    const root = await tempDir()
    const configPath = join(root, 'relay.config.json')
    const reloadPath = join(root, 'reload')
    await writeFile(configPath, JSON.stringify({
      v: 2,
      dataDir: 'data',
      secretFile: 'data/secrets.env',
      relays: [{ id: 'alice', blog: 'alice', product: 'alice/membership', relayAccount: 'ausbit-relay' }]
    }))
    await mkdir(join(root, 'tenants'), { recursive: true })
    await writeFile(join(root, 'tenants', 'alice.json'), JSON.stringify({
      blog: 'alice',
      product: 'alice/membership',
      relayAccount: 'ausbit-relay',
      status: 'active',
      addedAt: '2026-09-01T00:00:00'
    }))
    const history = timestamp => [[1, {
      trx_id: 'tx-' + timestamp,
      timestamp,
      op: ['transfer', { from: 'alice', to: 'ausbitbank', amount: '5.000 HBD', memo: '{"product":"ausbitbank/relay-service"}' }]
    }]]

    const suspended = await auditTenants({
      dataDir: root,
      configPath,
      reloadPath,
      providerAccount: 'ausbitbank',
      product: 'ausbitbank/relay-service',
      minAmount: 5,
      recurrenceHours: 730,
      graceHours: 72,
      now: Date.parse('2026-12-10T00:00:00'),
      fetchHistory: async () => history('2026-09-01T00:00:00'),
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    })
    expect(suspended).toMatchObject({ checked: 1, suspended: 1 })
    const afterSuspend = JSON.parse(await readFile(configPath, 'utf8'))
    expect(afterSuspend.relays).toHaveLength(0)
    expect(JSON.parse(await readFile(join(root, 'tenants', 'alice.json'), 'utf8')).status).toBe('suspended')

    const restored = await auditTenants({
      dataDir: root,
      configPath,
      reloadPath,
      providerAccount: 'ausbitbank',
      product: 'ausbitbank/relay-service',
      minAmount: 5,
      recurrenceHours: 730,
      graceHours: 72,
      now: Date.parse('2026-12-11T00:00:00'),
      fetchHistory: async () => history('2026-12-10T00:00:00'),
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    })
    expect(restored).toMatchObject({ checked: 1, restored: 1 })
    const afterRestore = JSON.parse(await readFile(configPath, 'utf8'))
    expect(afterRestore.relays).toHaveLength(1)
    expect(afterRestore.relays[0].blog).toBe('alice')
  })

  it('keeps an operator-comped tenant active without a payment', async () => {
    const root = await tempDir()
    const configPath = join(root, 'relay.config.json')
    const reloadPath = join(root, 'reload')
    await writeFile(configPath, JSON.stringify({ v: 2, relays: [] }))
    await mkdir(join(root, 'tenants'), { recursive: true })
    await writeFile(join(root, 'tenants', 'alice.json'), JSON.stringify({
      blog: 'alice',
      product: 'alice/membership',
      relayAccount: 'ausbit-relay',
      status: 'suspended',
      addedAt: '2026-09-01T00:00:00'
    }))

    const result = await auditTenants({
      dataDir: root,
      configPath,
      reloadPath,
      providerAccount: 'ausbitbank',
      product: 'ausbitbank/relay-service',
      minAmount: 5,
      compBlogs: ['alice'],
      recurrenceHours: 730,
      graceHours: 72,
      now: Date.parse('2026-12-10T00:00:00'),
      fetchHistory: async () => [],
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    })

    expect(result).toMatchObject({ checked: 1, restored: 1, suspended: 0 })
    const config = JSON.parse(await readFile(configPath, 'utf8'))
    expect(config.relays).toHaveLength(1)
    expect(JSON.parse(await readFile(join(root, 'tenants', 'alice.json'), 'utf8')))
      .toMatchObject({ status: 'active', comped: true })
  })

  it('parses the operator comp allowlist', () => {
    expect(parseCompBlogs('@ausbit.vsc, alice, not a name, ausbit.vsc')).toEqual(['ausbit.vsc', 'alice'])
    expect(parseCompBlogs('')).toEqual([])
  })
})
