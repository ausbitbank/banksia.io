import { describe, expect, it } from 'vitest'
import {
  buildRelayProviderProductOperation,
  isRelayProviderAvailable,
  parseRelayAccountStatus,
  parseRelayProvider,
  relayProviderAuthorizePath,
  relayProviderBilling,
  relayProviderStatusLabel,
  relayHealthSummary,
  withRelayStatus
} from '../../src/services/vault/vaultRelayProvider'

function providerPost () {
  const [name, operation] = buildRelayProviderProductOperation({
    account: 'relayco',
    relayAccount: 'relayco-node',
    price: '3.000 HBD',
    recurrenceHours: 730,
    title: 'Managed Vault relay'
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

const STATUS = {
  relayAccount: 'relayco-node',
  portal: 'https://relay.example',
  version: '0.2.0',
  uptimeSeconds: 60,
  tenants: 2,
  capacity: { maxTenants: 20, hp: 400, maxRc: 6.4e11 },
  relays: [],
  ok: true,
  updatedAt: new Date().toISOString(),
  updatedAtMs: Date.now()
}

describe('relay provider listings', () => {
  it('parses a minimal v2 listing that only names the relay account', () => {
    const provider = parseRelayProvider(providerPost())
    expect(provider).toMatchObject({
      author: 'relayco',
      priceLabel: '3.000 HBD',
      recurrenceHours: 730,
      subscription: true,
      relay: {
        v: 2,
        relayAccount: 'relayco-node',
        onboarding: 'upload',
        portalUrl: '',
        status: 1,
        features: []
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

  it('rejects unknown extension fields, legacy presentation fields and non-subscriptions', () => {
    expect(parseRelayProvider(mutate(providerPost(), meta => {
      meta.banksia_vault_relay.upload_url = 'https://relay.example'
    }))).toBeNull()
    expect(parseRelayProvider(mutate(providerPost(), meta => {
      meta.banksia_vault_relay.features = ['One']
    }))).toBeNull()

    const oneTime = JSON.parse(providerPost().json_metadata)
    oneTime.subscription = 0
    expect(parseRelayProvider({ ...providerPost(), json_metadata: JSON.stringify(oneTime) })).toBeNull()
  })

  it('reads a legacy v1 listing without inventing a portal', () => {
    const post = mutate(providerPost(), meta => {
      meta.banksia_vault_relay = {
        v: 1,
        relay_account: 'relayco-node',
        onboarding: 'manual',
        status: 1
      }
    })
    const provider = parseRelayProvider(post)
    expect(provider.relay).toMatchObject({ v: 1, onboarding: 'manual', portalUrl: '' })
    expect(relayProviderAuthorizePath(provider, 'alice')).toBe('')

    const legacyUpload = parseRelayProvider(mutate(providerPost(), meta => {
      meta.banksia_vault_relay = {
        v: 1,
        relay_account: 'relayco-node',
        onboarding: 'upload',
        upload_url: 'https://relay.example',
        status: 1
      }
    }))
    expect(legacyUpload.relay.portalUrl).toBe('https://relay.example')
  })

  it('filters unavailable providers and needs a published portal for the handoff', () => {
    const provider = parseRelayProvider(providerPost())
    expect(isRelayProviderAvailable(provider)).toBe(true)
    expect(relayProviderAuthorizePath(provider, 'alice')).toBe('')

    const withStatus = withRelayStatus(provider, STATUS)
    expect(withStatus.relay.capacity).toBe(20)
    expect(relayProviderAuthorizePath(withStatus, 'alice')).toBe(
      '/settings/blog/vault?account=alice&relay=relayco-node' +
      '&upload=https%3A%2F%2Frelay.example&provider=relayco%2Frelay-service' +
      '&hours=730&connect=1#vault-relay-title'
    )

    const paused = parseRelayProvider(mutate(providerPost(), meta => {
      meta.status = 2
      meta.banksia_vault_relay.status = 2
    }))
    expect(isRelayProviderAvailable(paused)).toBe(false)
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
})

describe('relayHealthSummary', () => {
  const now = Date.parse('2026-12-01T12:00:00.000Z')
  function status (patch = {}) {
    return {
      ok: true,
      updatedAtMs: now - 5 * 60 * 1000,
      tenants: 3,
      capacity: { maxTenants: 7 },
      ...patch
    }
  }

  it('does not claim health without a published status', () => {
    expect(relayHealthSummary(null, { now })).toMatchObject({
      tone: 'warning',
      label: 'No live status'
    })
  })

  it('reports an unhealthy relay and keeps a quiet healthy snapshot healthy', () => {
    expect(relayHealthSummary(status({ ok: false }), { now })).toMatchObject({
      tone: 'negative',
      label: 'Relay reports a problem'
    })
    const quiet = relayHealthSummary(status({ updatedAtMs: now - 8 * 24 * 60 * 60 * 1000 }), { now })
    expect(quiet).toMatchObject({
      tone: 'positive',
      label: 'Healthy'
    })
    expect(quiet.detail).toContain('3/7 tenants')
    expect(quiet.detail).toContain('Last report 8d ago')
  })

  it('reports a fresh, healthy relay with capacity', () => {
    const health = relayHealthSummary(status(), { now })
    expect(health.tone).toBe('positive')
    expect(health.label).toBe('Healthy')
    expect(health.detail).toContain('3/7 tenants')
  })
})
