import { describe, expect, it } from 'vitest'
import { createHiveClient } from '../../deploy/custom-domains/hive.mjs'

describe('custom-domain Hive history paging', () => {
  it('never asks for an invalid start=0 page', async () => {
    const starts = []
    const fetchImpl = async (url, options) => {
      const body = JSON.parse(options.body)
      const start = body.params[1]
      starts.push(start)
      const rows = start === -1
        ? [[1, { op: ['transfer', {}] }], [2, { op: ['transfer', {}] }]]
        : [[0, { op: ['transfer', {}] }]]
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: rows }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    }

    const client = createHiveClient({
      rpcs: ['https://example.invalid'],
      fetchImpl
    })
    const rows = await client.fetchAccountHistory('alice', { pages: 2, limit: 1000 })

    expect(starts).toEqual([-1, 999])
    expect(starts).not.toContain(0)
    expect(rows.map(row => row[0])).toEqual([2, 1, 0])
  })
})

describe('custom-domain Hive payment filter', () => {
  it('asks the node for only transfers and recurrent fills', async () => {
    const calls = []
    const fetchImpl = async (url, options) => {
      calls.push(JSON.parse(options.body))
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    }

    const client = createHiveClient({ rpcs: ['https://example.invalid'], fetchImpl })
    await client.fetchAccountHistory('alice', {
      pages: 1,
      limit: 50,
      from: 1234,
      filterOperations: true
    })

    expect(calls).toHaveLength(1)
    expect(calls[0].method).toBe('condenser_api.get_account_history')
    expect(calls[0].params).toEqual(['alice', 1234, 50, 4, 2 ** 19])
  })

  it('reads the head block for confirmation checks', async () => {
    const fetchImpl = async () => new Response(JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      result: { head_block_number: 112114790 }
    }), { status: 200, headers: { 'content-type': 'application/json' } })

    const client = createHiveClient({ rpcs: ['https://example.invalid'], fetchImpl })
    expect(await client.fetchHeadBlock()).toBe(112114790)
  })
})
