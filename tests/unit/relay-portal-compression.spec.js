import { describe, expect, it } from 'vitest'
import { createRelayBundle } from '../../src/services/vault/vaultRelay'
import { base64UrlEncode, randomBytes } from '../../src/services/vault/vaultCrypto'
import { sealPassphraseEnvelope } from '../../src/services/vault/vaultEnvelope'
import { openRelayBundle, validateBundleEnvelope } from '../../deploy/relay-portal/lib.mjs'

const BLOG = 'alice'
const RELAY = 'alice-relay'
const PERIOD = '2026-11'
const PASS = 'a-long-bundle-passphrase'

function repetitiveKeyring () {
  const contentKey = base64UrlEncode(randomBytes(32))
  const keyring = {}
  for (const year of [2026, 2027]) {
    for (let month = 1; month <= 12; month += 1) {
      keyring[`${year}-${String(month).padStart(2, '0')}`] = contentKey
    }
  }
  return keyring
}

async function bundleFixture () {
  const keyring = repetitiveKeyring()
  const bundle = await createRelayBundle({
    blog: BLOG,
    relayAccount: RELAY,
    keyring,
    ringKid: PERIOD,
    ringKey: base64UrlEncode(randomBytes(32)),
    period: PERIOD,
    passphrase: PASS,
    iterations: 10000
  })
  return { bundle, keyring }
}

describe('managed relay portal bundle compression', () => {
  it('opens a compressed bundle written by the website', async () => {
    const { bundle, keyring } = await bundleFixture()
    expect(bundle.comp).toBe('gzip')
    expect(validateBundleEnvelope(bundle, { blog: BLOG, relayAccount: RELAY })).toBe('')

    const opened = await openRelayBundle(bundle, PASS)
    expect(opened.keyring).toEqual(keyring)
    expect(opened.ringKid).toBe(PERIOD)
    expect(opened.period).toBe(PERIOD)
  })

  it('rejects an unknown compression marker', async () => {
    const { bundle } = await bundleFixture()
    expect(validateBundleEnvelope({ ...bundle, comp: 'brotli' }, { blog: BLOG, relayAccount: RELAY }))
      .toMatch(/compression/)
    await expect(openRelayBundle({ ...bundle, comp: 'brotli' }, PASS)).rejects.toThrow(/compression/)
  })

  it('accepts tier keys and rejects a malformed tier set before the relay restarts', async () => {
    const ringKey = base64UrlEncode(randomBytes(32))
    const tierKeys = {
      patron: {
        kid: PERIOD,
        ringKid: PERIOD,
        ringKey: base64UrlEncode(randomBytes(32)),
        ringId: 'patron-ring',
        keyring: { [PERIOD]: base64UrlEncode(randomBytes(32)) }
      }
    }
    const bundle = await createRelayBundle({
      blog: BLOG,
      relayAccount: RELAY,
      keyring: { [PERIOD]: base64UrlEncode(randomBytes(32)) },
      ringKid: PERIOD,
      ringKey,
      period: PERIOD,
      tierKeys,
      passphrase: PASS,
      iterations: 10000
    })
    const opened = await openRelayBundle(bundle, PASS)
    expect(opened.tierKeys).toEqual(tierKeys)

    const payload = {
      keyring: { [PERIOD]: base64UrlEncode(randomBytes(32)) },
      ringKid: PERIOD,
      ringKey,
      period: PERIOD,
      createdAt: new Date().toISOString(),
      tierKeys: { member: tierKeys.patron }
    }
    const sealed = await sealPassphraseEnvelope(
      payload,
      PASS,
      `banksia.vault.relay@1|${BLOG}|${RELAY}`,
      { iterations: 10000 }
    )
    const malformed = {
      v: 1,
      type: 'banksia.vault.relay@1',
      blog: BLOG,
      relay_account: RELAY,
      alg: sealed.alg,
      ...(sealed.comp ? { comp: sealed.comp } : {}),
      kdf: sealed.kdf,
      iv: sealed.iv,
      ct: sealed.ct
    }
    await expect(openRelayBundle(malformed, PASS)).rejects.toThrow(/tier/i)
  })
})
