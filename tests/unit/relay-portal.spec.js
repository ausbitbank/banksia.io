import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webcrypto } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import {
  estimateCapacity,
  findRelayPayment,
  latestRelayPayments,
  mergeRelayConfig,
  openEncryptedRelayBundle,
  openRelayBundle,
  paymentWindow,
  parseCompBlogs,
  removeRelayTenant,
  tenantRecord,
  toPublicBundleKey,
  validateBundleEnvelope,
  writeConfigFile,
  writeFileAtomic
} from '../../deploy/relay-portal/lib.mjs'
import { canonicalJson } from '../../src/services/vault/vaultCrypto'
import { createRelayBundle } from '../../src/services/vault/vaultRelay'
import { auditTenants, processInbox, processRequest } from '../../deploy/relay-portal/worker.mjs'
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

const RELAY_V2_KEY = await (async () => {
  const pair = await webcrypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )
  const jwk = await webcrypto.subtle.exportKey('jwk', pair.privateKey)
  return {
    privateKey: jwk.d,
    privateJwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d },
    publicJwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }
  }
})()

function defaultPayload (overrides = {}) {
  return {
    keyring: { '2026-11': b64(webcrypto.getRandomValues(new Uint8Array(32))) },
    ringKid: '2026-11',
    ringKey: b64(webcrypto.getRandomValues(new Uint8Array(32))),
    period: '2026-11',
    createdAt: '2026-11-29T00:00:00.000Z',
    ...overrides
  }
}

function tierSet (overrides = {}) {
  return {
    kid: '2026-11',
    ringKid: '2026-11',
    ringKey: b64(webcrypto.getRandomValues(new Uint8Array(32))),
    ringId: 'patron-ring',
    keyring: { '2026-11': b64(webcrypto.getRandomValues(new Uint8Array(32))) },
    ...overrides
  }
}

async function makeV2Bundle ({
  blog = 'alice',
  relayAccount = 'ausbit-relay',
  privateKey = RELAY_V2_KEY.privateKey,
  payload = defaultPayload(),
  comp = undefined
} = {}) {
  const relayPublic = toPublicBundleKey(privateKey)
  const ephemeral = await webcrypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )
  const epk = await webcrypto.subtle.exportKey('jwk', ephemeral.publicKey)
  const peerKey = await webcrypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: relayPublic.x, y: relayPublic.y },
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  )
  const shared = await webcrypto.subtle.deriveBits(
    { name: 'ECDH', public: peerKey },
    ephemeral.privateKey,
    256
  )
  const hkdfBase = await webcrypto.subtle.importKey(
    'raw',
    new Uint8Array(shared),
    'HKDF',
    false,
    ['deriveKey']
  )
  const key = await webcrypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('banksia.vault.relay.v2|' + blog + '|' + relayAccount),
      info: new TextEncoder().encode('banksia.vault.relay.v2|key')
    },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  )
  const iv = webcrypto.getRandomValues(new Uint8Array(12))
  const aad = new TextEncoder().encode(
    'banksia.vault.relay.v2|' + blog + '|' + relayAccount + '|' + epk.x + '|' + epk.y
  )
  let bytes = new TextEncoder().encode(canonicalJson(payload))
  let compression
  if (comp === 'gzip') {
    bytes = new Uint8Array(gzipSync(bytes))
    compression = 'gzip'
  }
  const ct = await webcrypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
    key,
    bytes
  )
  return {
    v: 2,
    type: 'banksia.vault.relay@2',
    blog,
    relay_account: relayAccount,
    alg: 'P256-HKDF-SHA256-A256GCM',
    epk: { kty: 'EC', crv: 'P-256', x: epk.x, y: epk.y },
    iv: b64(iv),
    ct: b64(new Uint8Array(ct)),
    ...(compression ? { comp: compression } : {})
  }
}

async function workerFixture () {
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
  return { root, dataDir, configPath, reloadPath }
}

async function uploadPortalFixture () {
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
  const url = 'http://127.0.0.1:' + server.address().port
  return {
    root,
    url,
    close: () => new Promise(resolve => server.close(resolve))
  }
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

describe('relay v2 public-key bundles', () => {
  it('validates v2 envelopes and rejects malformed fields', async () => {
    const bundle = await makeV2Bundle()
    const target = { blog: 'alice', relayAccount: 'ausbit-relay' }
    expect(validateBundleEnvelope(bundle, target)).toBe('')
    expect(validateBundleEnvelope(bundle, { blog: 'bob', relayAccount: 'ausbit-relay' })).toContain('different blog')
    expect(validateBundleEnvelope(bundle, { blog: 'alice', relayAccount: 'other-relay' })).toContain('different relay')
    expect(validateBundleEnvelope({ ...bundle, v: 3 }, target)).toContain('Unsupported relay bundle version')
    expect(validateBundleEnvelope({ ...bundle, type: 'banksia.vault.relay@1' }, target)).toContain('banksia.vault.relay@2')
    expect(validateBundleEnvelope({ ...bundle, alg: 'PBKDF2-SHA256-A256GCM' }, target)).toContain('algorithm')
    expect(validateBundleEnvelope({ ...bundle, comp: 'brotli' }, target)).toContain('compression')
    expect(validateBundleEnvelope({ ...bundle, epk: { ...bundle.epk, crv: 'P-384' } }, target)).toContain('ephemeral key')
    expect(validateBundleEnvelope({ ...bundle, epk: { ...bundle.epk, x: b64(new Uint8Array(31)) } }, target)).toContain('ephemeral key x')
    expect(validateBundleEnvelope({ ...bundle, epk: { ...bundle.epk, y: b64(new Uint8Array(33)) } }, target)).toContain('ephemeral key y')
    expect(validateBundleEnvelope({ ...bundle, epk: { ...bundle.epk, x: '+'.repeat(43) } }, target)).toContain('ephemeral key x')
    expect(validateBundleEnvelope({ ...bundle, iv: b64(new Uint8Array(11)) }, target)).toContain('IV')
    expect(validateBundleEnvelope({ ...bundle, ct: b64(new Uint8Array(15)) }, target)).toContain('ciphertext')
  })

  it('decrypts a gzip v2 bundle with a raw scalar or private JWK and validates preissued periods', async () => {
    const periodRings = {
      '2026-12': {
        ringKey: b64(webcrypto.getRandomValues(new Uint8Array(32))),
        ringId: 'top-ring'
      }
    }
    const tierKeys = {
      patron: tierSet({
        periodRings: {
          '2026-12': {
            ringKey: b64(webcrypto.getRandomValues(new Uint8Array(32))),
            ringId: 'patron-next-ring'
          }
        }
      })
    }
    const payload = defaultPayload({ ringId: 'base-ring', periodRings, tierKeys })
    const bundle = await makeV2Bundle({ payload, comp: 'gzip' })
    expect(bundle.comp).toBe('gzip')

    const scalarOpened = await openEncryptedRelayBundle(bundle, RELAY_V2_KEY.privateKey)
    expect(scalarOpened).toEqual(payload)
    const jwkOpened = await openEncryptedRelayBundle(bundle, RELAY_V2_KEY.privateJwk, {
      blog: 'alice',
      relayAccount: 'ausbit-relay'
    })
    expect(jwkOpened).toEqual(payload)
    expect(toPublicBundleKey(RELAY_V2_KEY.privateKey)).toEqual(RELAY_V2_KEY.publicJwk)
    expect(toPublicBundleKey(RELAY_V2_KEY.privateJwk)).toEqual(RELAY_V2_KEY.publicJwk)
  })

  it('rejects tampered, wrong-key, wrong-address and keyless v2 bundles', async () => {
    const bundle = await makeV2Bundle()
    const other = await webcrypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits']
    )
    const otherJwk = await webcrypto.subtle.exportKey('jwk', other.privateKey)
    await expect(openEncryptedRelayBundle(bundle, otherJwk.d)).rejects.toThrow(/does not open/)
    await expect(openEncryptedRelayBundle(bundle, RELAY_V2_KEY.privateKey, {
      blog: 'bob',
      relayAccount: 'ausbit-relay'
    })).rejects.toThrow(/different blog/)
    await expect(openEncryptedRelayBundle(bundle, RELAY_V2_KEY.privateKey, {
      blog: 'alice',
      relayAccount: 'other-relay'
    })).rejects.toThrow(/different relay/)
    const ct = bundle.ct.slice(0, -1) + (bundle.ct.endsWith('A') ? 'B' : 'A')
    await expect(openEncryptedRelayBundle({ ...bundle, ct }, RELAY_V2_KEY.privateKey))
      .rejects.toThrow(/does not open/)
    await expect(openEncryptedRelayBundle(bundle, '')).rejects.toThrow(/private key is missing/)
  })

  it('rejects malformed preissued periodRings inside a valid v2 envelope', async () => {
    const base = defaultPayload()
    const malformed = [
      { periodRings: { '2026-13': { ringKey: b64(new Uint8Array(32)), ringId: 'x' } } },
      { periodRings: { '2026-12': { ringKey: b64(new Uint8Array(31)), ringId: 'x' } } },
      { periodRings: { '2026-12': { ringKey: b64(new Uint8Array(32)), ringId: '' } } },
      { tierKeys: { patron: tierSet({ periodRings: { bad: { ringKey: b64(new Uint8Array(32)), ringId: 'x' } } }) } }
    ]
    for (const bad of malformed) {
      const bundle = await makeV2Bundle({ payload: { ...base, ...bad } })
      await expect(openEncryptedRelayBundle(bundle, RELAY_V2_KEY.privateKey))
        .rejects.toThrow(/periodRings|ringKey/)
    }
  })
})

describe('relay portal v2 uploads and worker', () => {
  it('accepts a v2 upload without a passphrase and writes no passphrase to the inbox', async () => {
    const portal = await uploadPortalFixture()
    try {
      const bundle = await makeV2Bundle()
      const response = await fetch(portal.url + '/api/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, bundle })
      })
      expect(response.status).toBe(200)
      expect(await response.json()).toMatchObject({ ok: true, blog: 'alice' })
      const files = (await readdir(join(portal.root, 'inbox'))).filter(name => name.endsWith('.json'))
      expect(files).toHaveLength(1)
      const request = JSON.parse(await readFile(join(portal.root, 'inbox', files[0]), 'utf8'))
      expect(request.bundle).toEqual(bundle)
      expect(request).not.toHaveProperty('passphrase')
      expect(request.container).toBe('members-area')
    } finally {
      await portal.close()
    }
  })

  it('rejects a v2 upload for another blog or relay without burning the token', async () => {
    const portal = await uploadPortalFixture()
    try {
      const wrongBlog = await makeV2Bundle({ blog: 'bob' })
      const blogResponse = await fetch(portal.url + '/api/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, bundle: wrongBlog })
      })
      expect(blogResponse.status).toBe(400)
      expect((await blogResponse.json()).error).toContain('different blog')

      const wrongRelay = await makeV2Bundle({ relayAccount: 'other-relay' })
      const relayResponse = await fetch(portal.url + '/api/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, bundle: wrongRelay })
      })
      expect(relayResponse.status).toBe(400)
      expect((await relayResponse.json()).error).toContain('different relay')

      const tokenRecord = JSON.parse(await readFile(join(portal.root, 'tokens', TOKEN + '.json'), 'utf8'))
      expect(tokenRecord.usedAt).toBeNull()
      expect((await readdir(join(portal.root, 'inbox'))).filter(name => name.endsWith('.json'))).toHaveLength(0)

      const valid = await fetch(portal.url + '/api/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, bundle: await makeV2Bundle() })
      })
      expect(valid.status).toBe(200)
    } finally {
      await portal.close()
    }
  })

  it('still requires a passphrase for a v1 upload', async () => {
    const portal = await uploadPortalFixture()
    try {
      const response = await fetch(portal.url + '/api/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, bundle: BUNDLE })
      })
      expect(response.status).toBe(400)
      expect((await response.json()).error).toMatch(/passphrase/i)
      expect((await readdir(join(portal.root, 'inbox'))).filter(name => name.endsWith('.json'))).toHaveLength(0)
    } finally {
      await portal.close()
    }
  })

  it('processes a v2 request using the private key, payload period and passphrase-free secret', async () => {
    const { dataDir, configPath, reloadPath } = await workerFixture()
    const payload = defaultPayload({
      ringId: 'base-ring',
      period: '2026-11',
      periodRings: {
        '2026-12': {
          ringKey: b64(webcrypto.getRandomValues(new Uint8Array(32))),
          ringId: 'dec-ring'
        }
      },
      tierKeys: {
        patron: tierSet({
          periodRings: {
            '2026-12': {
              ringKey: b64(webcrypto.getRandomValues(new Uint8Array(32))),
              ringId: 'patron-dec-ring'
            }
          }
        })
      }
    })
    const bundle = await makeV2Bundle({ payload })
    const result = await processRequest({
      request: {
        blog: 'alice',
        product: 'alice/membership',
        container: 'members-area',
        relayAccount: 'ausbit-relay',
        bundle
      },
      dataDir,
      configPath,
      wif: WIF,
      relayAccount: 'ausbit-relay',
      reloadPath,
      bundlePrivateKey: RELAY_V2_KEY.privateKey
    })
    expect(result).toEqual({ ok: true, blog: 'alice' })

    const secret = await readFile(join(dataDir, 'secrets', 'alice.env'), 'utf8')
    expect(secret).toContain('RELAY_POSTING_WIF=' + WIF)
    expect(secret).not.toContain('RELAY_BUNDLE_PASSPHRASE')
    expect(secret).not.toContain(RELAY_V2_KEY.privateKey)
    expect(JSON.parse(await readFile(join(dataDir, 'relays', 'alice', 'bundle.json'), 'utf8'))).toEqual(bundle)
    const state = JSON.parse(await readFile(join(dataDir, 'tenants', 'alice.json'), 'utf8'))
    expect(state).toMatchObject({
      status: 'active',
      period: '2026-11',
      ringKid: '2026-11',
      preissued: true
    })
    expect(state.preissuedPeriods).toEqual(['2026-12'])
    expect(JSON.parse(await readFile(join(dataDir, 'status', 'alice.json'), 'utf8'))).toMatchObject({
      ok: true,
      period: '2026-11',
      ringKid: '2026-11'
    })
    expect(JSON.parse(await readFile(configPath, 'utf8')).relays[0]).toMatchObject({
      blog: 'alice',
      container: 'members-area'
    })
  })

  it('fails closed for a v2 worker request when the bundle private key is missing', async () => {
    const { dataDir, configPath, reloadPath } = await workerFixture()
    const bundle = await makeV2Bundle()
    await expect(processRequest({
      request: {
        blog: 'alice',
        product: 'alice/membership',
        relayAccount: 'ausbit-relay',
        bundle
      },
      dataDir,
      configPath,
      wif: WIF,
      relayAccount: 'ausbit-relay',
      reloadPath
    })).rejects.toThrow(/RELAY_BUNDLE_PRIVATE_KEY/)
    expect(JSON.parse(await readFile(configPath, 'utf8')).relays).toEqual([])
    await expect(readFile(join(dataDir, 'secrets', 'alice.env'), 'utf8')).rejects.toThrow()
    await expect(readFile(reloadPath, 'utf8')).rejects.toThrow()
  })

  it('rejects a tampered v2 bundle during worker processing', async () => {
    const { dataDir, configPath, reloadPath } = await workerFixture()
    const bundle = await makeV2Bundle()
    const tampered = {
      ...bundle,
      ct: bundle.ct.slice(0, -1) + (bundle.ct.endsWith('A') ? 'B' : 'A')
    }
    await expect(processRequest({
      request: {
        blog: 'alice',
        product: 'alice/membership',
        relayAccount: 'ausbit-relay',
        bundle: tampered
      },
      dataDir,
      configPath,
      wif: WIF,
      relayAccount: 'ausbit-relay',
      reloadPath,
      bundlePrivateKey: RELAY_V2_KEY.privateKey
    })).rejects.toThrow(/does not open/)
    expect(JSON.parse(await readFile(configPath, 'utf8')).relays).toEqual([])
  })

  it('still requires a passphrase for a v1 worker request', async () => {
    const { dataDir, configPath, reloadPath } = await workerFixture()
    await expect(processRequest({
      request: {
        blog: 'alice',
        product: 'alice/membership',
        relayAccount: 'ausbit-relay',
        bundle: BUNDLE
      },
      dataDir,
      configPath,
      wif: WIF,
      relayAccount: 'ausbit-relay',
      reloadPath
    })).rejects.toThrow(/passphrase/)
  })

  it('wires the bundle private key through processInbox to v2 requests', async () => {
    const { dataDir, configPath, reloadPath } = await workerFixture()
    await mkdir(join(dataDir, 'inbox'), { recursive: true })
    const bundle = await makeV2Bundle({
      payload: defaultPayload({ period: '2026-12', ringKid: '2026-12' })
    })
    await writeFile(join(dataDir, 'inbox', 'request.json'), JSON.stringify({
      blog: 'alice',
      product: 'alice/membership',
      container: 'members-area',
      relayAccount: 'ausbit-relay',
      bundle,
      receivedAt: new Date().toISOString()
    }))
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const summary = await processInbox({
      dataDir,
      configPath,
      wif: WIF,
      relayAccount: 'ausbit-relay',
      reloadPath,
      bundlePrivateKey: RELAY_V2_KEY.privateKey,
      logger
    })
    expect(summary).toEqual({ processed: 1, failed: 0 })
    expect(logger.error).not.toHaveBeenCalled()
    expect(JSON.parse(await readFile(join(dataDir, 'tenants', 'alice.json'), 'utf8')).period).toBe('2026-12')
    await expect(readFile(join(dataDir, 'inbox', 'request.json'), 'utf8')).rejects.toThrow()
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
