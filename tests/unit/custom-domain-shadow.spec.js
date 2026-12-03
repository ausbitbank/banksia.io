import { describe, expect, it } from 'vitest'
import {
  compareDomainEntitlement,
  compareDomainStores
} from '../../deploy/custom-domains/shadow.mjs'
import {
  createEntitlementsClient,
  EntitlementsClientError
} from '../../deploy/custom-domains/entitlements.mjs'

const HOST = 'blog.alice.example'
const AT = Date.parse('2026-11-01T00:00:00Z')
const HOUR = 60 * 60 * 1000

function iso (value) {
  return new Date(value).toISOString()
}

function claim (overrides = {}) {
  return {
    host: HOST,
    account: 'alice',
    product: 'banksia-io/custom-domain',
    price: 3,
    paidThrough: iso(AT + 730 * HOUR),
    createdAt: AT,
    updatedAt: AT,
    ...overrides
  }
}

function entitlement (overrides = {}) {
  return {
    kind: 'custom_domain',
    subject: HOST,
    account: 'alice',
    paidThrough: iso(AT + 730 * HOUR),
    price: 3,
    status: 'active',
    gate: 'pending',
    ...overrides
  }
}

describe('domain entitlement comparison', () => {
  it('matches paid-through and lifecycle while ignoring the gate', () => {
    const result = compareDomainEntitlement(claim(), entitlement(), { now: AT })
    expect(result).toMatchObject({
      ok: true,
      differences: [],
      expected: { subject: HOST, account: 'alice', status: 'active' }
    })
    expect(result.actual.gate).toBe('pending')
  })

  it('reports a paid-through mismatch', () => {
    const result = compareDomainEntitlement(
      claim(),
      entitlement({ paidThrough: iso(AT + 100 * HOUR) }),
      { now: AT }
    )
    expect(result.ok).toBe(false)
    expect(result.differences).toEqual(['paidThrough'])
  })

  it('reports a missing entitlement for a paid claim', () => {
    const result = compareDomainEntitlement(claim(), null, { now: AT })
    expect(result).toMatchObject({ ok: false, reason: 'missing', actual: null })
  })

  it('skips unpaid and released claims', () => {
    expect(compareDomainEntitlement(claim({ paidThrough: '' }), null, { now: AT }))
      .toMatchObject({ ok: true, skipped: true, reason: 'unpaid' })
    expect(compareDomainEntitlement(claim({ releasedAt: AT }), null, { now: AT }))
      .toMatchObject({ ok: true, skipped: true, reason: 'released' })
  })

  it('compares whole stores and bounds the result list', () => {
    const domainStore = {
      claims: {
        [HOST]: claim(),
        'blog.bob.example': claim({ host: 'blog.bob.example', account: 'bob' })
      }
    }
    const entitlementStore = {
      entitlements: { ['custom_domain:' + HOST]: entitlement() }
    }
    const report = compareDomainStores(domainStore, entitlementStore, { now: AT })
    expect(report).toMatchObject({
      checked: 2,
      matched: 1,
      mismatched: 1,
      missing: 1,
      ok: false
    })
    expect(report.results[0].subject).toBe('blog.bob.example')
  })

  it('skips claims touched inside the grace window', () => {
    const domainStore = { claims: { [HOST]: claim({ updatedAt: AT }) } }
    const report = compareDomainStores(domainStore, { entitlements: {} }, {
      now: AT + 60_000,
      graceMs: 600_000
    })
    expect(report).toMatchObject({ checked: 0, skipped: 1, mismatched: 0, ok: true })
  })
})

describe('entitlements client', () => {
  it('calls the status route and returns the entitlement', async () => {
    const calls = []
    const fetchImpl = async (url, options) => {
      calls.push({ url, options })
      return new Response(JSON.stringify({ ok: true, entitlement: entitlement() }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    }
    const client = createEntitlementsClient({ baseUrl: 'http://ent.test/', fetchImpl })
    const result = await client.status({ kind: 'custom_domain', subject: HOST })

    expect(result.entitlement.subject).toBe(HOST)
    expect(calls[0].url).toBe(
      'http://ent.test/api/entitlements/status?kind=custom_domain&subject=blog.alice.example'
    )
    expect(calls[0].options.method).toBe('GET')
  })

  it('sends the admin bearer token on grant and activate', async () => {
    const calls = []
    const fetchImpl = async (url, options) => {
      calls.push({ url, options })
      return new Response(JSON.stringify({ ok: true, entitlement: entitlement() }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    }
    const client = createEntitlementsClient({ baseUrl: 'http://ent.test', token: 'secret', fetchImpl })
    await client.grant({ kind: 'custom_domain', subject: HOST, account: 'alice' })
    await client.activate({ kind: 'custom_domain', subject: HOST })

    expect(calls.map(call => call.url)).toEqual([
      'http://ent.test/api/entitlements/grant',
      'http://ent.test/api/entitlements/activate'
    ])
    expect(calls[0].options.headers.authorization).toBe('Bearer secret')
  })

  it('maps a missing entitlement to a typed error', async () => {
    const fetchImpl = async () => new Response(JSON.stringify({
      ok: false,
      code: 'not_found',
      error: 'That entitlement has not been claimed.'
    }), { status: 404, headers: { 'content-type': 'application/json' } })
    const client = createEntitlementsClient({ baseUrl: 'http://ent.test', fetchImpl })
    await expect(client.status({ kind: 'custom_domain', subject: HOST }))
      .rejects.toMatchObject({ code: 'not_found', status: 404 })
  })

  it('refuses an admin call without a token', async () => {
    const client = createEntitlementsClient({
      baseUrl: 'http://ent.test',
      fetchImpl: async () => { throw new Error('should not fetch') }
    })
    await expect(client.grant({ kind: 'custom_domain', subject: HOST, account: 'alice' }))
      .rejects.toBeInstanceOf(EntitlementsClientError)
  })
})
