import { describe, expect, it } from 'vitest'
import {
  buildRelayProviderProductOperation,
  isRelayProviderAvailable,
  parseRelayProvider,
  fetchRelayProviderStatus,
  relayProviderAuthorizePath,
  relayProviderBilling,
  relayProviderStatusLabel,
  relayProviderStatusUrl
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

  it('derives and fetches a provider status endpoint', async () => {
    const provider = {
      author: 'relayco',
      relay: { uploadUrl: 'https://relay.example.com' }
    }
    expect(relayProviderStatusUrl(provider)).toBe('https://relay.example.com/api/status')
    const status = await fetchRelayProviderStatus(provider, {
      fetchImpl: async url => ({
        ok: true,
        json: async () => ({
          ok: true,
          relay: { ok: true, version: '0.2.0' },
          tenants: { active: 3, overdue: 0, suspended: 0 },
          capacity: { max: 25, used: 3 }
        })
      })
    })
    expect(relayProviderStatusLabel(status)).toBe('Live · relay healthy · 3/25 tenants')
    expect(await fetchRelayProviderStatus(provider, {
      fetchImpl: async () => ({ ok: false })
    })).toBeNull()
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
