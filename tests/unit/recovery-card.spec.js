import { describe, expect, it } from 'vitest'
import {
  buildRecoveryCard,
  recoveryCardFilename,
  recoveryCardQrPayload,
  recoveryCardTrusteeLink,
  renderRecoveryCardHtml,
  renderRecoveryCardQr
} from '../../src/services/recovery/recoveryCard'

const ACCOUNT = {
  name: 'alice',
  recovery_account: 'trusted',
  last_owner_update: '2026-11-20T00:00:00',
  owner: { weight_threshold: 1, key_auths: [['STMowner1111111111111111111111111111111111', 1]], account_auths: [] },
  active: { weight_threshold: 2, key_auths: [['STMactive111111111111111111111111111111111', 2]], account_auths: [] },
  posting: { weight_threshold: 1, key_auths: [['STMposting11111111111111111111111111111111', 1]], account_auths: [] },
  memo_key: 'STMmemo11111111111111111111111111111111111'
}

function card (overrides = {}) {
  return buildRecoveryCard({
    account: ACCOUNT,
    fingerprint: { hash: 'ab'.repeat(32), short: 'abababababababab' },
    origin: 'https://banksia.io',
    generatedAt: 1700000000000,
    ...overrides
  })
}

describe('recovery card model', () => {
  it('includes public authorities and no private key material', () => {
    const model = card()
    expect(model.account).toBe('alice')
    expect(model.recoveryAccount).toBe('trusted')
    expect(model.permissions.map(row => row.permission)).toEqual(['owner', 'active', 'posting', 'memo'])
    expect(JSON.stringify(model)).not.toMatch(/5[HJKL][1-9A-HJ-NP-Za-km-z]{40,}/)
  })

  it('prefers the generated trustee request link for the QR payload', () => {
    expect(recoveryCardQrPayload(card({ trusteeRequestLink: 'https://banksia.io/recovery/request#recovery=abc' })))
      .toBe('https://banksia.io/recovery/request#recovery=abc')
    expect(recoveryCardQrPayload(card())).toBe('https://banksia.io/recovery/@alice')
  })

  it('rejects a card without a fingerprint or with a bad account', () => {
    expect(() => buildRecoveryCard({ account: 'alice', fingerprint: null })).toThrow(/fingerprint/)
    expect(() => buildRecoveryCard({ account: 'not a name', fingerprint: { hash: 'ab' } })).toThrow()
  })

  it('builds a safe recovery link', () => {
    expect(recoveryCardTrusteeLink('@Alice', 'https://banksia.io/')).toBe('https://banksia.io/recovery/@alice')
    expect(recoveryCardFilename(card())).toBe('alice-recovery-card.html')
  })
})

describe('recovery card rendering', () => {
  it('renders escaped printable HTML with the fingerprint and trustee', () => {
    const html = renderRecoveryCardHtml(card({ fingerprint: { hash: '<script>alert(1)</script>', short: 'short' } }))
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('@trusted')
    expect(html).toContain('@media print')
    expect(html.toLowerCase()).not.toContain('private key: 5')
  })

  it('embeds a locally rendered QR SVG when supplied', () => {
    const html = renderRecoveryCardHtml(card(), { qrSvg: '<svg data-test="qr"></svg>' })
    expect(html).toContain('<svg data-test="qr"></svg>')
    expect(html).toContain('Scan to open the recovery console')
  })

  it('renders a QR with the local library and never needs a network call', async () => {
    const svg = await renderRecoveryCardQr('https://banksia.io/recovery/@alice')
    expect(svg).toContain('<svg')
  })

  it('returns an empty QR when rendering is unavailable', async () => {
    expect(await renderRecoveryCardQr('', {})).toBe('')
    expect(await renderRecoveryCardQr('https://banksia.io', { render: () => { throw new Error('no') } })).toBe('')
  })
})
