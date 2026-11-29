import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webcrypto } from 'node:crypto'
import {
  findRelayPayment,
  mergeRelayConfig,
  tenantRecord,
  validateBundleEnvelope,
  writeFileAtomic
} from '../../deploy/relay-portal/lib.mjs'
import { processRequest } from '../../deploy/relay-portal/worker.mjs'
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
    expect(config.relays[0]).toMatchObject({ blog: 'alice', secretFile: 'data/secrets/alice.env' })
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
      fetchAccount: async () => ({
        name: 'alice',
        posting_json_metadata: JSON.stringify({
          'banksia.io': {
            blog: {
              vault: { v: 1, enabled: true, product: 'alice/membership', container: 'banksia-vault' }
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

  it('accepts one upload for a valid token and writes it to the inbox', async () => {
    const root = await tempDir()
    await ensurePortalDirs(root)
    await writeFileAtomic(join(root, 'tokens', TOKEN + '.json'), JSON.stringify({
      token: TOKEN,
      blog: 'alice',
      product: 'alice/membership',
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
      expect(inbox.filter(name => name.endsWith('.json'))).toHaveLength(1)
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })
})
