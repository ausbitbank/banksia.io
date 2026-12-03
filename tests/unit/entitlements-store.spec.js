import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createEntitlementResolver,
  createStore,
  emptyStore,
  readStore
} from '../../deploy/entitlements/store.mjs'

let directory = ''

async function tempFile (name = 'entitlements.json') {
  directory = await mkdtemp(join(tmpdir(), 'banksia-entitlements-'))
  return join(directory, name)
}

afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true })
  directory = ''
})

describe('entitlement store', () => {
  it('writes atomically and reads the same document', async () => {
    const file = await tempFile()
    const store = createStore({ file, initial: emptyStore() })
    await store.mutate(state => {
      state.entitlements['vault_relay:alice'] = {
        id: 'vault_relay:alice',
        kind: 'vault_relay',
        subject: 'alice',
        account: 'alice',
        paidThrough: new Date(Date.now() + 86_400_000).toISOString()
      }
    })

    const value = await readStore(file)
    expect(value.entitlements['vault_relay:alice'].account).toBe('alice')
    const text = await readFile(file, 'utf8')
    expect(text).toContain('"version": 1')
  })

  it('migrates a legacy custom-domain store', async () => {
    const file = await tempFile('domains.json')
    await writeFile(file, JSON.stringify({
      version: 1,
      claims: {
        'blog.alice.example': {
          host: 'blog.alice.example',
          account: 'alice',
          product: 'banksia-io/custom-domain',
          price: 3,
          paidThrough: '2026-12-01T00:00:00.000Z',
          dnsOk: true,
          createdAt: 1,
          updatedAt: 2
        }
      },
      payments: {},
      events: []
    }))

    const value = await readStore(file)
    const migrated = value.entitlements['custom_domain:blog.alice.example']
    expect(migrated).toMatchObject({
      kind: 'custom_domain',
      subject: 'blog.alice.example',
      account: 'alice',
      gate: 'open',
      source: 'migration',
      price: 3
    })
  })

  it('resolves live access and fails closed for an unknown subject', async () => {
    const file = await tempFile()
    const store = createStore({ file, initial: emptyStore() })
    const now = Date.parse('2026-11-01T00:00:00Z')
    await store.mutate(state => {
      state.entitlements['vault_relay:alice'] = {
        id: 'vault_relay:alice',
        kind: 'vault_relay',
        subject: 'alice',
        account: 'alice',
        gate: 'open',
        paidThrough: new Date(now + 2 * 60 * 60 * 1000).toISOString()
      }
    })

    const resolver = createEntitlementResolver({ file, ttlMs: 0, now: () => now })
    expect(await resolver.allow('vault_relay', 'alice')).toBe(true)
    expect(await resolver.resolve('vault_relay', 'alice')).toMatchObject({
      status: 'active',
      access: { enabled: true }
    })
    expect(await resolver.resolve('vault_relay', 'unknown')).toBeNull()
    expect(await resolver.allow('vault_relay', 'unknown')).toBe(false)

    const later = createEntitlementResolver({ file, ttlMs: 0, now: () => now + 48 * 60 * 60 * 1000 })
    expect(await later.resolve('vault_relay', 'alice')).toMatchObject({ status: 'degraded' })
    expect(await later.allow('vault_relay', 'alice')).toBe(true)

    const after = createEntitlementResolver({ file, ttlMs: 0, now: () => now + 10 * 24 * 60 * 60 * 1000 })
    expect(await after.allow('vault_relay', 'alice')).toBe(false)
  })

  it('returns no resolver result when the file is missing', async () => {
    const file = await tempFile()
    const resolver = createEntitlementResolver({ file, ttlMs: 0 })
    expect(await resolver.resolve('vault_relay', 'alice')).toBeNull()
    expect(await resolver.list('alice')).toEqual([])
  })
})
