import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createHostResolver,
  createStore,
  emptyStore,
  readStore
} from '../../deploy/custom-domains/store.mjs'

let directory = ''

async function tempFile () {
  directory = await mkdtemp(join(tmpdir(), 'banksia-custom-domain-'))
  return join(directory, 'domains.json')
}

afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true })
  directory = ''
})

describe('custom-domain store', () => {
  it('writes atomically and reads the same document', async () => {
    const file = await tempFile()
    const store = createStore({ file, initial: emptyStore() })
    await store.mutate(state => {
      state.claims['blog.alice.example'] = {
        host: 'blog.alice.example',
        account: 'alice',
        paidThrough: new Date(Date.now() + 86_400_000).toISOString()
      }
      return true
    })

    const value = await readStore(file)
    expect(value.claims['blog.alice.example'].account).toBe('alice')
    const text = await readFile(file, 'utf8')
    expect(text).toContain('"version": 1')
  })

  it('adds a payment cursor to a store written before the incremental scanner', async () => {
    const file = await tempFile()
    await writeFile(file, JSON.stringify({ version: 1, claims: {}, payments: {}, events: [] }))
    const value = await readStore(file)
    expect(value.history).toEqual({ account: '', cursor: -1 })
  })

  it('resolves the live lifecycle for the metadata service', async () => {
    const file = await tempFile()
    const store = createStore({ file, initial: emptyStore() })
    const now = Date.parse('2026-11-01T00:00:00Z')
    await store.mutate(state => {
      state.claims['blog.alice.example'] = {
        host: 'blog.alice.example',
        account: 'alice',
        paidThrough: new Date(now + 2 * 60 * 60 * 1000).toISOString()
      }
    })

    const resolver = createHostResolver({ file, ttlMs: 0, now: () => now + 48 * 60 * 60 * 1000 })
    const claim = await resolver.resolve('blog.alice.example')
    expect(claim).toMatchObject({
      account: 'alice',
      status: 'degraded'
    })
    expect(await resolver.resolve('unknown.example')).toBeNull()
  })

  it('returns no resolver result when the file is missing', async () => {
    const file = await tempFile()
    const resolver = createHostResolver({ file, ttlMs: 0 })
    expect(await resolver.resolve('blog.alice.example')).toBeNull()
  })
})
