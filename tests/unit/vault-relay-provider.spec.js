import { describe, expect, it } from 'vitest'
import {
  buildRelayProviderProductOperation,
  isRelayProviderAvailable,
  parseRelayProvider,
  parseRelayAccountStatus,
  relayProviderAuthorizePath,
  relayProviderBilling,
  relayProviderStatusLabel
} from '../../src/services/vaultRelayProvider'

function providerPost () {
  const [name, operation] = buildRelayProviderProductOperation({
    account: 'relayco',
    relayAccount: 'relayco-node',
    price: '3.000 HBD',
    recurrenceHours: 730,
    title: 'Managed Vault relay',
    region: 'EU',
    features: ['Sharded bulletins', 'Device keys'],
    support: 'https://relay.example/support',
    docs: 'https://relay.example/docs',
    onboarding: 'manual'
  })
  expect(name).toBe('comment')
  return {
    author: operation.author,
    permlink: operation.permlink,
    title: operation.title,
    body: operation.body,
    created: '2026-11-20T10:00:00',
    json_metadata: operation.json_metadata
  }
}

function mutate (post, change) {
  const meta = JSON.parse(post.json_metadata)
  change(meta)
  return { ...post, json_metadata: JSON.stringify(meta) }
}

describe('relay provider listings', () => {
  it('parses a HOM subscription product with a relay extension', () => {
    const provider = parseRelayProvider(providerPost())
    expect(provider).toMatchObject({
      author: 'relayco',
      priceLabel: '3.000 HBD',
      recurrenceHours: 730,
      subscription: true,
      relay: {
        relayAccount: 'relayco-node',
        region: 'EU',
        onboarding: 'manual',
        maxBlogs: 1,
        status: 1,
        features: ['Sharded bulletins', 'Device keys']
      }
    })
    expect(relayProviderBilling(provider)).toBe('3.000 HBD every month')
  })

  it('requires a separate valid relay account', () => {
    expect(parseRelayProvider(mutate(providerPost(), meta => {
      meta.banksia_vault_relay.relay_account = 'relayco'
    }))).toBeNull()
    expect(parseRelayProvider(mutate(providerPost(), meta => {
      meta.banksia_vault_relay.relay_account = 'Not A Name'
    }))).toBeNull()
  })

  it('requires an HTTPS upload URL for upload onboarding', () => {
    expect(parseRelayProvider(mutate(providerPost(), meta => {
      meta.banksia_vault_relay.onboarding = 'upload'
    }))).toBeNull()
    const provider = parseRelayProvider(mutate(providerPost(), meta => {
      meta.banksia_vault_relay.onboarding = 'upload'
      meta.banksia_vault_relay.upload_url = 'https://relay.example/upload'
    }))
    expect(provider.relay.uploadUrl).toBe('https://relay.example/upload')
  })

  it('rejects unknown extension fields and non-subscription products', () => {
    const post = providerPost()
    const meta = JSON.parse(post.json_metadata)
    meta.banksia_vault_relay.unknown = true
    expect(parseRelayProvider({ ...post, json_metadata: JSON.stringify(meta) })).toBeNull()

    const oneTime = JSON.parse(post.json_metadata)
    oneTime.subscription = 0
    expect(parseRelayProvider({ ...post, json_metadata: JSON.stringify(oneTime) })).toBeNull()
  })

  it('filters unavailable providers and builds the dashboard handoff', () => {
    const provider = parseRelayProvider(providerPost())
    expect(isRelayProviderAvailable(provider)).toBe(true)
    const paused = parseRelayProvider(mutate(providerPost(), meta => {
      meta.status = 2
      meta.banksia_vault_relay.status = 2
    }))
    expect(isRelayProviderAvailable(paused)).toBe(false)
    expect(relayProviderAuthorizePath(provider, 'alice')).toBe(
      '/settings/blog/vault?account=alice&relay=relayco-node&connect=1#vault-relay-title'
    )
  })

  it('reads the relay status from the relay account metadata', () => {
    const status = parseRelayAccountStatus({
      name: 'ausbit-relay',
      posting_json_metadata: JSON.stringify({
        'banksia.io': {
          vault_relay: {
            v: 1,
            service: 'banksia-vault-relay',
            relay_account: 'ausbit-relay',
            portal: 'https://relay.ausbit.dev',
            version: '0.2.0-rc.6',
            started_at: '2026-11-29T00:00:00.000Z',
            updated_at: '2026-11-29T06:00:00.000Z',
            uptime_seconds: 21600,
            tenants: 3,
            capacity: { max_tenants: 7, hp: 52.4, max_rc: 85000000000 },
            relays: [{ blog: 'alice', ok: true }]
          }
        }
      })
    })
    expect(status).toMatchObject({
      relayAccount: 'ausbit-relay',
      portal: 'https://relay.ausbit.dev',
      tenants: 3,
      ok: true,
      capacity: { maxTenants: 7, hp: 52.4 }
    })
    expect(relayProviderStatusLabel(status, { now: Date.parse('2026-11-29T06:05:00.000Z') }))
      .toBe('Live · 3/7 tenants · updated 5m ago')
    expect(relayProviderStatusLabel(status, { now: Date.parse('2026-11-30T06:05:00.000Z') }))
      .toBe('Live · 3/7 tenants · updated 1d ago')
    expect(relayProviderStatusLabel(status, { now: Date.parse('2026-12-08T06:05:00.000Z') }))
      .toBe('Last report 9d ago · 3/7 tenants')
    expect(parseRelayAccountStatus({ name: 'other-relay', posting_json_metadata: '{}' })).toBeNull()
  })

  it('carries the provider upload URL into the creator handoff', () => {
    const [, operation] = buildRelayProviderProductOperation({
      account: 'relayco',
      relayAccount: 'relayco-node',
      price: '3.000 HBD',
      onboarding: 'upload',
      uploadUrl: 'https://relay.ausbit.dev'
    })
    const provider = parseRelayProvider({
      author: operation.author,
      permlink: operation.permlink,
      title: operation.title,
      body: operation.body,
      created: '2026-11-20T10:00:00',
      json_metadata: operation.json_metadata
    })
    expect(relayProviderAuthorizePath(provider, 'alice')).toBe(
      '/settings/blog/vault?account=alice&relay=relayco-node' +
      '&upload=https%3A%2F%2Frelay.ausbit.dev&connect=1#vault-relay-title'
    )
  })
})
