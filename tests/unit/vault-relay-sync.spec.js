import { describe, expect, it } from 'vitest'
import {
  claimRelayUpload,
  clearRelayState,
  normalizePortalUrl,
  readRelayState,
  relayCertificateRenewalDue,
  relayNeedsBundle,
  relayPaymentSummary,
  relayServiceStatus,
  syncRelayBundle,
  uploadRelayBundle,
  writeRelayState
} from '../../src/services/vault/vaultRelaySync'
import { openEncryptedRelayBundle, openRelayBundle } from '../../src/services/vault/vaultRelay'
import { base64UrlEncode, randomBytes } from '../../src/services/vault/vaultCrypto'

const BLOG = 'alice'
const RELAY = 'alice-relay'
const PORTAL = 'https://relay.example'

function memoryStorage () {
  const values = new Map()
  return {
    getItem: key => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  }
}

function response (status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  }
}

function vault (period = '2026-12') {
  return {
    account: BLOG,
    kid: period,
    ringKid: period,
    ringKey: base64UrlEncode(randomBytes(32)),
    ringId: base64UrlEncode(randomBytes(32)),
    keyring: { [period]: base64UrlEncode(randomBytes(32)) },
    tierKeys: {
      patron: {
        kid: period,
        ringKid: period,
        ringKey: base64UrlEncode(randomBytes(32)),
        ringId: base64UrlEncode(randomBytes(32)),
        keyring: { [period]: base64UrlEncode(randomBytes(32)) }
      }
    }
  }
}

describe('relay sync state', () => {
  it('starts empty and merges updates without persisting secrets', () => {
    const storage = memoryStorage()
    expect(readRelayState(BLOG, storage)).toMatchObject({ relayAccount: '', uploadedPeriod: '' })

    writeRelayState(BLOG, {
      relayAccount: 'alice-relay',
      portalUrl: PORTAL + '/',
      uploadedPeriod: '2026-12',
      uploadedAt: '2026-12-02T10:00:00.000Z',
      provider: 'relayco/managed',
      passphrase: 'never-store-me'
    }, storage)

    const state = readRelayState(BLOG, storage)
    expect(state).toMatchObject({
      relayAccount: RELAY,
      portalUrl: PORTAL,
      uploadedPeriod: '2026-12',
      uploadedAt: '2026-12-02T10:00:00.000Z',
      provider: 'relayco/managed'
    })
    expect(state).not.toHaveProperty('passphrase')
    expect(storage.getItem('banksia_vault_relay:' + BLOG)).not.toContain('never-store-me')
  })

  it('clears a connection when the relay is turned off', () => {
    const storage = memoryStorage()
    writeRelayState(BLOG, { relayAccount: RELAY }, storage)
    clearRelayState(BLOG, storage)
    expect(readRelayState(BLOG, storage).relayAccount).toBe('')
  })

  it('only accepts HTTPS portal origins', () => {
    expect(normalizePortalUrl('https://relay.example/')).toBe(PORTAL)
    expect(normalizePortalUrl('http://relay.example')).toBe('')
    expect(normalizePortalUrl('https://user:pass@relay.example')).toBe('')
    expect(normalizePortalUrl('not a url')).toBe('')
  })
})

describe('relay status', () => {
  const valid = { state: 'valid', expiresAt: '2027-12-01T00:00:00.000Z' }
  const now = Date.parse('2026-12-01T00:00:00.000Z')

  it('reports off when no relay is configured', () => {
    expect(relayServiceStatus({ configured: false }).state).toBe('off')
  })

  it('asks for a fix when the certificate is expired', () => {
    const status = relayServiceStatus({
      configured: true,
      certStatus: { state: 'expired', expiresAt: '2026-11-01T00:00:00.000Z' },
      now
    })
    expect(status).toMatchObject({ state: 'fix', tone: 'negative' })
  })

  it('reports payment trouble before bundle staleness', () => {
    const status = relayServiceStatus({
      configured: true,
      certStatus: valid,
      state: { lastClaim: 'unpaid', uploadedPeriod: '2026-11', pendingUpload: true },
      vault: vault('2026-12'),
      now
    })
    expect(status.state).toBe('payment')
  })

  it('reports a short relay payment instead of calling it missing', () => {
    const status = relayServiceStatus({
      configured: true,
      certStatus: valid,
      state: { lastClaim: 'unpaid', uploadedPeriod: '2026-11' },
      vault: vault('2026-12'),
      payment: {
        found: true,
        amountLabel: '0.001 HBD',
        amountShort: true,
        expectedLabel: '5.000 HBD',
        overdue: false
      },
      now
    })
    expect(status.state).toBe('payment')
    expect(status.detail).toContain('0.001 HBD')
    expect(status.detail).toContain('5.000 HBD')
  })

  it('does not report payment trouble when a sufficient payment covers the plan', () => {
    const status = relayServiceStatus({
      configured: true,
      certStatus: valid,
      state: { lastClaim: 'unpaid', uploadedPeriod: '2026-12', uploadedAt: '2026-12-01T09:00:00.000Z' },
      vault: vault('2026-12'),
      payment: {
        found: true,
        amountLabel: '5.000 HBD',
        amountShort: false,
        overdue: false
      },
      now
    })
    expect(status.state).toBe('on')
  })

  it('reports a pending or stale bundle as a refresh', () => {
    expect(relayServiceStatus({
      configured: true,
      certStatus: valid,
      state: { uploadedPeriod: '2026-11', uploadedAt: '2026-11-01T00:00:00.000Z' },
      vault: vault('2026-12'),
      now
    }).state).toBe('refresh')

    expect(relayServiceStatus({
      configured: true,
      certStatus: valid,
      state: { uploadedPeriod: '2026-12', pendingUpload: true },
      vault: vault('2026-12'),
      now
    }).state).toBe('refresh')
  })

  it('reports a self-hosted relay without tracking remote bundle uploads', () => {
    const status = relayServiceStatus({
      configured: true,
      certStatus: valid,
      state: { uploadedPeriod: '2026-11', selfHosted: true },
      vault: vault('2026-12'),
      selfHosted: true,
      now
    })
    expect(status).toMatchObject({ state: 'self', label: 'Self-hosted' })
  })

  it('is on when the certificate is valid and the bundle matches the vault', () => {
    const status = relayServiceStatus({
      configured: true,
      certStatus: valid,
      state: { uploadedPeriod: '2026-12', uploadedAt: '2026-12-01T09:00:00.000Z' },
      vault: vault('2026-12'),
      now
    })
    expect(status).toMatchObject({ state: 'on', tone: 'positive' })
    expect(status.detail).toContain('2026-12-01')
  })

  it('needs no bundle when the vault is locked', () => {
    expect(relayNeedsBundle({ state: { uploadedPeriod: '2026-11' }, vault: null })).toBe(false)
  })

  it('renews a certificate inside the window, not a healthy distant one', () => {
    expect(relayCertificateRenewalDue(valid, { now: Date.parse('2027-11-20T00:00:00.000Z') })).toBe(true)
    expect(relayCertificateRenewalDue(valid, { now })).toBe(false)
    expect(relayCertificateRenewalDue({ state: 'expired', expiresAt: valid.expiresAt }, { now })).toBe(false)
  })
})

describe('relay upload', () => {
  it('claims a token and uploads the current period bundle', async () => {
    const calls = []
    let uploaded = null
    const fetchImpl = async (url, init) => {
      calls.push({ url, init })
      if (url === PORTAL + '/api/claim') return response(200, { ok: true, token: 'tok-1' })
      if (url === PORTAL + '/api/upload') {
        uploaded = JSON.parse(init.body)
        return response(200, { ok: true })
      }
      return response(404, {})
    }

    const result = await syncRelayBundle({
      blog: BLOG,
      relayAccount: RELAY,
      vault: vault('2026-12'),
      portalUrl: PORTAL,
      fetchImpl,
      now: new Date('2026-12-02T10:00:00.000Z')
    })

    expect(result).toMatchObject({
      ok: true,
      period: '2026-12',
      relayAccount: RELAY,
      portalUrl: PORTAL,
      uploadedAt: '2026-12-02T10:00:00.000Z'
    })
    expect(calls.map(call => call.url)).toEqual([PORTAL + '/api/claim', PORTAL + '/api/upload'])
    expect(uploaded.token).toBe('tok-1')
    expect(uploaded.passphrase.length).toBeGreaterThanOrEqual(12)

    const opened = await openRelayBundle({
      bundle: uploaded.bundle,
      passphrase: uploaded.passphrase,
      blog: BLOG,
      relayAccount: RELAY
    })
    expect(opened.period).toBe('2026-12')
    expect(Object.keys(opened.keyring)).toEqual(['2026-12'])
    expect(Object.keys(opened.tierKeys || {})).toEqual(['patron'])
  })

  it('uploads a v2 public-key bundle with preissued periods and no passphrase', async () => {
    const keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
    const publicKey = await crypto.subtle.exportKey('jwk', keys.publicKey)
    const privateKey = await crypto.subtle.exportKey('jwk', keys.privateKey)
    const base = vault('2026-12')
    const nextRing = { ringKey: base64UrlEncode(randomBytes(32)), ringId: base64UrlEncode(randomBytes(32)) }
    const nextTierRing = { ringKey: base64UrlEncode(randomBytes(32)), ringId: base64UrlEncode(randomBytes(32)) }
    const withNext = {
      ...base,
      periodRings: {
        '2026-12': { ringKey: base.ringKey, ringId: base.ringId },
        '2027-01': nextRing
      },
      keyring: { ...base.keyring, '2027-01': base64UrlEncode(randomBytes(32)) },
      tierKeys: {
        patron: {
          ...base.tierKeys.patron,
          periodRings: {
            '2026-12': { ringKey: base.tierKeys.patron.ringKey, ringId: base.tierKeys.patron.ringId },
            '2027-01': nextTierRing
          },
          keyring: { ...base.tierKeys.patron.keyring, '2027-01': base64UrlEncode(randomBytes(32)) }
        }
      }
    }
    let uploaded = null
    const fetchImpl = async (url, init) => {
      if (url === PORTAL + '/api/claim') return response(200, { ok: true, token: 'tok-v2' })
      if (url === PORTAL + '/api/upload') {
        uploaded = JSON.parse(init.body)
        return response(200, { ok: true })
      }
      return response(404, {})
    }

    const result = await syncRelayBundle({
      blog: BLOG,
      relayAccount: RELAY,
      vault: withNext,
      portalUrl: PORTAL,
      relayPublicKey: publicKey,
      fetchImpl,
      now: new Date('2026-12-02T10:00:00.000Z')
    })

    expect(result).toMatchObject({
      ok: true,
      period: '2026-12',
      encryption: 'public-key',
      preissuedPeriod: '2027-01'
    })
    expect(uploaded).not.toHaveProperty('passphrase')
    expect(uploaded.bundle).toMatchObject({
      v: 2,
      type: 'banksia.vault.relay@2',
      blog: BLOG,
      relay_account: RELAY
    })
    expect(JSON.stringify(uploaded.bundle)).not.toContain(withNext.keyring['2026-12'])

    const opened = await openEncryptedRelayBundle({
      bundle: uploaded.bundle,
      privateKey,
      blog: BLOG,
      relayAccount: RELAY
    })
    expect(opened.period).toBe('2026-12')
    expect(Object.keys(opened.keyring).sort()).toEqual(['2026-12', '2027-01'])
    expect(Object.keys(opened.periodRings).sort()).toEqual(['2026-12', '2027-01'])
    expect(opened.periodRings['2027-01']).toEqual(nextRing)
    expect(opened.tierKeys.patron.periodRings['2027-01']).toEqual(nextTierRing)
  })

  it('does not upload when the portal has no current payment', async () => {
    const urls = []
    const fetchImpl = async url => {
      urls.push(url)
      return response(404, { error: 'No relay payment found yet.' })
    }
    const result = await syncRelayBundle({
      blog: BLOG,
      relayAccount: RELAY,
      vault: vault('2026-12'),
      portalUrl: PORTAL,
      fetchImpl
    })
    expect(result).toMatchObject({ ok: false, reason: 'payment', status: 404 })
    expect(urls).toEqual([PORTAL + '/api/claim'])
  })

  it('surfaces a rejected upload without leaking the claim token', async () => {
    const fetchImpl = async url => url.endsWith('/api/claim')
      ? response(200, { ok: true, token: 'tok-2' })
      : response(500, { error: 'Disk full' })
    const result = await uploadRelayBundle({
      portalUrl: PORTAL,
      token: 'tok-2',
      bundle: { v: 1 },
      passphrase: 'a-long-enough-passphrase',
      fetchImpl
    })
    expect(result).toMatchObject({ ok: false, reason: 'upload', message: 'Disk full' })
  })

  it('reports a network failure instead of throwing', async () => {
    const fetchImpl = async () => { throw new Error('offline') }
    const result = await claimRelayUpload({ portalUrl: PORTAL, blog: BLOG, fetchImpl })
    expect(result).toMatchObject({ ok: false, reason: 'network' })
  })

  it('refuses insecure portals before touching the network', async () => {
    let called = false
    const fetchImpl = async () => { called = true }
    const result = await claimRelayUpload({ portalUrl: 'http://relay.example', blog: BLOG, fetchImpl })
    expect(result.ok).toBe(false)
    expect(called).toBe(false)
  })
})

describe('relay billing summary', () => {
  const now = Date.parse('2026-12-15T00:00:00.000Z')
  const row = (name, body, timestamp) => [1, {
    op: [name, body],
    timestamp,
    trx_id: name + '-tx'
  }]

  it('uses the newest provider payment and its recurrence', () => {
    const rows = [
      row('recurrent_transfer', {
        from: BLOG,
        to: 'relayco',
        amount: '3.000 HBD',
        recurrence: 730,
        memo: JSON.stringify({ product: 'relayco/managed', quantity: 1 })
      }, '2026-11-01T00:00:00'),
      row('fill_recurrent_transfer', {
        from: BLOG,
        to: 'relayco',
        amount: '3.000 HBD',
        memo: JSON.stringify({ product: 'relayco/managed', quantity: 1 })
      }, '2026-12-01T00:00:00')
    ]
    const summary = relayPaymentSummary(rows, {
      blog: BLOG,
      provider: 'relayco',
      product: 'relayco/managed',
      recurrenceHours: 730,
      now
    })
    expect(summary.timestamp).toBe('2026-12-01T00:00:00.000Z')
    expect(summary.paidUntil).toBe(Date.parse('2026-12-01T00:00:00.000Z') + 730 * 3600000)
    expect(summary.overdue).toBe(false)
  })

  it('flags an overdue plan and ignores other products', () => {
    const rows = [
      row('transfer', {
        from: BLOG,
        to: 'relayco',
        amount: '3.000 HBD',
        memo: JSON.stringify({ product: 'relayco/other' })
      }, '2026-12-10T00:00:00'),
      row('transfer', {
        from: BLOG,
        to: 'relayco',
        amount: '3.000 HBD',
        memo: JSON.stringify({ product: 'relayco/managed' })
      }, '2026-08-01T00:00:00')
    ]
    const summary = relayPaymentSummary(rows, {
      blog: BLOG,
      provider: 'relayco',
      product: 'relayco/managed',
      recurrenceHours: 730,
      now
    })
    expect(summary.overdue).toBe(true)
  })

  it('marks a payment below the provider plan amount as short', () => {
    const summary = relayPaymentSummary([
      row('transfer', {
        from: BLOG,
        to: 'relayco',
        amount: '0.001 HBD',
        memo: JSON.stringify({ product: 'relayco/managed' })
      }, '2026-11-29T08:12:06')
    ], {
      blog: BLOG,
      provider: 'relayco',
      product: 'relayco/managed',
      recurrenceHours: 730,
      expectedAmount: '5.000 HBD',
      now
    })
    expect(summary.amountShort).toBe(true)
    expect(summary.amountLabel).toBe('0.001 HBD')
    expect(summary.expectedLabel).toBe('5.000 HBD')
  })
})
