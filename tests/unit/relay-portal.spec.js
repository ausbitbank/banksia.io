import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  mergeRelayConfig,
  tenantRecord,
  validateBundleEnvelope,
  writeFileAtomic
} from '../../deploy/relay-portal/lib.mjs'
import { processRequest } from '../../deploy/relay-portal/worker.mjs'
import { createPortalServer, ensurePortalDirs } from '../../deploy/relay-portal/server.mjs'

const WIF = '5H' + '1'.repeat(49)
const TOKEN = 'a'.repeat(43)
const BUNDLE = {
  v: 1,
  type: 'banksia.vault.relay@1',
  blog: 'alice',
  relay_account: 'ausbit-relay',
  kdf: { alg: 'PBKDF2-SHA256', iterations: 310000 }
}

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
        passphrase: 'correct horse battery'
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
      const upload = await fetch('http://127.0.0.1:' + port + '/api/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, bundle: BUNDLE, passphrase: 'correct horse battery' })
      })
      expect(upload.status).toBe(200)
      expect(await upload.json()).toMatchObject({ ok: true, blog: 'alice' })

      const second = await fetch('http://127.0.0.1:' + port + '/api/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, bundle: BUNDLE, passphrase: 'correct horse battery' })
      })
      expect(second.status).toBe(409)
      const inbox = await import('node:fs/promises').then(fs => fs.readdir(join(root, 'inbox')))
      expect(inbox.filter(name => name.endsWith('.json'))).toHaveLength(1)
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })
})
