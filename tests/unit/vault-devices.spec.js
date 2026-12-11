import { describe, expect, it } from 'vitest'
import {
  VAULT_DEVICE_MAX_KEYS,
  VAULT_REVOKED_MAX_KEYS,
  buildReaderDeviceOperation,
  hasReaderDevice,
  mergeReaderDevice,
  readReaderDevices,
  readRevokedReaderDevices,
  removeReaderDevice,
  requestReaderDevice,
  requestReaderDeviceRemoval
} from '../../src/services/vault/vaultDevices'

const BLOG = 'ausbit.vsc'
const ACCOUNT = 'ausbitclank'
const KEY_A = 'p256:' + 'A'.repeat(86)
const KEY_B = 'p256:' + 'B'.repeat(86)

function metadata (extra = {}) {
  return {
    profile: { name: 'Clank' },
    'banksia.io': {
      blog: { title: 'Existing blog', vault: { enabled: false } },
      ...extra
    }
  }
}

describe('vault reader device registry', () => {
  it('adds a device without clobbering the profile or blog settings', () => {
    const merged = mergeReaderDevice({
      account: ACCOUNT,
      metadata: metadata(),
      blog: BLOG,
      readerKey: KEY_A
    })

    expect(merged.ok).toBe(true)
    expect(merged.changed).toBe(true)
    expect(merged.metadata.profile.name).toBe('Clank')
    expect(merged.metadata['banksia.io'].blog.title).toBe('Existing blog')
    expect(readReaderDevices(merged.metadata, BLOG)).toEqual([KEY_A])
    expect(hasReaderDevice(merged.metadata, BLOG, KEY_A)).toBe(true)
    expect(merged.operation[0]).toBe('account_update2')
    expect(merged.operation[1].json_metadata).toBe('')
    expect(merged.operation[1].posting_json_metadata).toContain(KEY_A)
  })

  it('is idempotent and caps the number of devices per blog', () => {
    const first = mergeReaderDevice({ account: ACCOUNT, metadata: metadata(), blog: BLOG, readerKey: KEY_A })
    const again = mergeReaderDevice({ account: ACCOUNT, metadata: first.metadata, blog: BLOG, readerKey: KEY_A })
    expect(again.changed).toBe(false)
    expect(again.operation).toBeNull()

    let current = first
    for (let index = 0; index < VAULT_DEVICE_MAX_KEYS; index++) {
      const key = 'p256:' + String.fromCharCode(65 + index).repeat(86)
      current = mergeReaderDevice({ account: ACCOUNT, metadata: current.metadata, blog: BLOG, readerKey: key })
      expect(current.ok).toBe(true)
    }
    const tooMany = mergeReaderDevice({
      account: ACCOUNT,
      metadata: current.metadata,
      blog: BLOG,
      readerKey: 'p256:' + 'Z'.repeat(86)
    })
    expect(tooMany.ok).toBe(false)
    expect(tooMany.error).toMatch(/maximum/i)
  })

  it('removes a device, records the revocation and cleans up empty devices', () => {
    const first = mergeReaderDevice({ account: ACCOUNT, metadata: metadata(), blog: BLOG, readerKey: KEY_A })
    const second = mergeReaderDevice({ account: ACCOUNT, metadata: first.metadata, blog: BLOG, readerKey: KEY_B })
    expect(readReaderDevices(second.metadata, BLOG)).toEqual([KEY_A, KEY_B])

    const removed = removeReaderDevice({ account: ACCOUNT, metadata: second.metadata, blog: BLOG, readerKey: KEY_A })
    expect(removed.ok).toBe(true)
    expect(removed.changed).toBe(true)
    expect(readReaderDevices(removed.metadata, BLOG)).toEqual([KEY_B])
    expect(readRevokedReaderDevices(removed.metadata, BLOG)).toEqual([KEY_A])

    const last = removeReaderDevice({ account: ACCOUNT, metadata: removed.metadata, blog: BLOG, readerKey: KEY_B })
    expect(last.ok).toBe(true)
    expect(readReaderDevices(last.metadata, BLOG)).toEqual([])
    expect(readRevokedReaderDevices(last.metadata, BLOG)).toEqual([KEY_A, KEY_B])
    expect(last.metadata['banksia.io'].blog.title).toBe('Existing blog')
  })

  it('un-revokes a key when it is added back', () => {
    const first = mergeReaderDevice({ account: ACCOUNT, metadata: metadata(), blog: BLOG, readerKey: KEY_A })
    const removed = removeReaderDevice({ account: ACCOUNT, metadata: first.metadata, blog: BLOG, readerKey: KEY_A })
    expect(readRevokedReaderDevices(removed.metadata, BLOG)).toEqual([KEY_A])

    const added = mergeReaderDevice({ account: ACCOUNT, metadata: removed.metadata, blog: BLOG, readerKey: KEY_A })
    expect(added.changed).toBe(true)
    expect(readReaderDevices(added.metadata, BLOG)).toEqual([KEY_A])
    expect(readRevokedReaderDevices(added.metadata, BLOG)).toEqual([])
  })

  it('revokes a payment memo key that was never registered as a device', () => {
    const removed = removeReaderDevice({ account: ACCOUNT, metadata: metadata(), blog: BLOG, readerKey: KEY_A })
    expect(removed.ok).toBe(true)
    expect(removed.changed).toBe(true)
    expect(readReaderDevices(removed.metadata, BLOG)).toEqual([])
    expect(readRevokedReaderDevices(removed.metadata, BLOG)).toEqual([KEY_A])
    expect(removed.metadata['banksia.io'].reader.v).toBe(1)
    expect(removed.metadata['banksia.io'].blog.title).toBe('Existing blog')
  })

  it('caps the revoked list at the newest keys', () => {
    let current = metadata()
    let firstKey = ''
    let lastKey = ''
    for (let index = 0; index < VAULT_REVOKED_MAX_KEYS + 2; index++) {
      const key = 'p256:' + ('k' + index).padEnd(86, 'A')
      if (!firstKey) firstKey = key
      lastKey = key
      const result = removeReaderDevice({ account: ACCOUNT, metadata: current, blog: BLOG, readerKey: key })
      current = result.metadata
    }
    const revoked = readRevokedReaderDevices(current, BLOG)
    expect(revoked).toHaveLength(VAULT_REVOKED_MAX_KEYS)
    expect(revoked).toContain(lastKey)
    expect(revoked).not.toContain(firstKey)
  })

  it('accepts the object form and ignores malformed keys', () => {
    const value = {
      'banksia.io': {
        reader: {
          v: 1,
          devices: {
            [BLOG]: [KEY_A, 'not-a-key', KEY_A]
          }
        }
      }
    }
    expect(readReaderDevices(value, BLOG)).toEqual([KEY_A])
    expect(readReaderDevices('{"banksia.io":{"reader":{"devices":{"' + BLOG + '":["' + KEY_A + '"]}}}}', BLOG)).toEqual([KEY_A])
    expect(readReaderDevices('not json', BLOG)).toEqual([])
  })

  it('builds an account_update2 operation and rejects invalid input', () => {
    const value = metadata()
    const operation = buildReaderDeviceOperation(ACCOUNT, value)
    expect(operation[0]).toBe('account_update2')
    expect(operation[1].account).toBe(ACCOUNT)
    expect(buildReaderDeviceOperation('bad name', value)).toBeNull()

    expect(mergeReaderDevice({ account: ACCOUNT, metadata: {}, blog: BLOG, readerKey: 'nope' }).ok).toBe(false)
    expect(mergeReaderDevice({ account: ACCOUNT, metadata: {}, blog: 'bad blog', readerKey: KEY_A }).ok).toBe(false)
  })

  it('fetches the latest account and adds a device key', async () => {
    const account = { name: ACCOUNT, posting_json_metadata: JSON.stringify(metadata()) }
    const result = await requestReaderDevice({
      account: ACCOUNT,
      blog: BLOG,
      readerKey: KEY_A,
      fetchAccount: async () => account
    })

    expect(result.ok).toBe(true)
    expect(result.changed).toBe(true)
    expect(result.account).toBe(account)
    expect(readReaderDevices(result.metadata, BLOG)).toEqual([KEY_A])
    expect(result.operation[0]).toBe('account_update2')
  })

  it('fetches the latest account and removes a device key', async () => {
    const first = mergeReaderDevice({ account: ACCOUNT, metadata: metadata(), blog: BLOG, readerKey: KEY_A })
    const second = mergeReaderDevice({ account: ACCOUNT, metadata: first.metadata, blog: BLOG, readerKey: KEY_B })
    const account = { name: ACCOUNT, posting_json_metadata: JSON.stringify(second.metadata) }
    const fetched = []
    const result = await requestReaderDeviceRemoval({
      account: ACCOUNT,
      blog: BLOG,
      readerKey: KEY_A,
      fetchAccount: async (name, options) => {
        fetched.push({ name, options })
        return account
      }
    })

    expect(fetched).toEqual([{ name: ACCOUNT, options: { force: true } }])
    expect(result.ok).toBe(true)
    expect(result.changed).toBe(true)
    expect(result.account).toBe(account)
    expect(readReaderDevices(result.metadata, BLOG)).toEqual([KEY_B])
    expect(readRevokedReaderDevices(result.metadata, BLOG)).toEqual([KEY_A])
    expect(result.operation[0]).toBe('account_update2')
  })

  it('reports a missing account when a removal cannot be prepared', async () => {
    const result = await requestReaderDeviceRemoval({
      account: ACCOUNT,
      blog: BLOG,
      readerKey: KEY_A,
      fetchAccount: async () => null
    })
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/could not be loaded/i)
  })
})
