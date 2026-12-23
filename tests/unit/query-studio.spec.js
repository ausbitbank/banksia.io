import http from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_HAFBE_ORIGIN,
  DEFAULT_QUERY_ORIGIN,
  QueryExecutionError,
  QueryValidationError,
  QUERY_MAX_LIMIT,
  buildQueryShareParams,
  createQueryCache,
  executeQuery,
  normalizeQuery,
  parseQueryShareParams,
  parseQuerySyntax,
  stringifyQuery,
  toCsv,
  toJson,
  validateQuery
} from '../../src/services/query/queryStudio.js'
import {
  createGatewayHandler,
  startQueryGateway
} from '../../deploy/query-gateway/server.mjs'

const servers = []

afterEach(async () => {
  while (servers.length) {
    const server = servers.pop()
    await new Promise(resolve => server.close(resolve))
  }
})

function listen (handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler)
    servers.push(server)
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolve(`http://127.0.0.1:${address.port}`)
    })
  })
}

function jsonResponse (value, { status = 200, etag } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: name => (name.toLowerCase() === 'etag' ? (etag ?? null) : null)
    },
    json: async () => value
  }
}

function rpcFetch (routes) {
  return vi.fn(async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null
    const route = routes[body?.method]
    if (route === undefined) {
      return jsonResponse({ jsonrpc: '2.0', id: 1, error: { message: `Unexpected RPC method ${body?.method}` } })
    }
    return jsonResponse({ jsonrpc: '2.0', id: 1, result: typeof route === 'function' ? route(body) : route })
  })
}

const POST = {
  author: 'Alice',
  permlink: 'Hello-World',
  title: 'Hello',
  category: 'hive-123456',
  tags: ['Hive', 'tag2'],
  created: '2026-01-01T00:00:00',
  payout: 12.5,
  net_votes: 7,
  children: 3
}

const ACCOUNT = {
  name: 'Alice',
  created: '2020-01-01T00:00:00',
  reputation: '1234567890',
  post_count: 12,
  balance: { amount: '1000', precision: 3, nai: '@@000000013' },
  hbd_balance: { amount: '1500', precision: 3, nai: '@@000000021' },
  vesting_shares: { amount: '5000000', precision: 6, nai: '' },
  witness_votes: ['Bob', 'carol']
}

const COMMUNITY = {
  name: 'Hive-123456',
  title: 'Hive',
  about: 'About Hive',
  subscribers: 10,
  created_at: '2020-01-01T00:00:00'
}

const PROPOSAL = {
  id: '7',
  creator: 'Alice',
  receiver: 'Bob',
  subject: 'Fund',
  permlink: 'fund',
  daily_pay: { amount: '1000', precision: 3, nai: '@@000000021' },
  total_votes: '12.5',
  status: 'Active',
  start_date: '2026-01-01T00:00:00',
  end_date: '2026-02-01T00:00:00'
}

const WITNESS = {
  owner: 'Alice',
  created: '2020-01-01T00:00:00',
  votes: '100.5',
  total_missed: 3,
  last_hbd_exchange_update: '2026-01-01T00:00:00',
  url: 'https://witness.example'
}

const NETWORK = {
  head_block_number: 100,
  head_block_id: 'abc',
  time: '2026-01-01T00:00:00',
  current_witness: 'Alice',
  last_irreversible_block_num: 90,
  total_vesting_fund_hive: { amount: '1000', precision: 3, nai: '@@000000013' },
  total_vesting_shares: { amount: '2000', precision: 3, nai: '' },
  virtual_supply: { amount: '3000', precision: 3, nai: '@@000000013' },
  current_supply: { amount: '4000', precision: 3, nai: '@@000000013' },
  current_hbd_supply: { amount: '500', precision: 3, nai: '@@000000021' }
}

const BLOCK = {
  number: 12345,
  previous: 'prev',
  timestamp: '2026-01-01T00:00:00',
  witness: 'Alice',
  transaction_merkle_root: 'root'
}

describe('query syntax, validation and sharing', () => {
  it('parses, normalises and stringifies compact syntax', () => {
    const parsed = parseQuerySyntax('from posts where author=ausbitbank sort=blog desc limit 20')
    expect(parsed).toEqual({
      entity: 'posts',
      filters: { author: 'ausbitbank', sort: 'blog' },
      cursor: null,
      limit: 20
    })
    expect(stringifyQuery(parsed)).toBe('from posts where author=ausbitbank sort=blog desc limit 20')
    expect(validateQuery(parsed)).toEqual({ ok: true, query: parsed, errors: [] })
    expect(parseQuerySyntax('from network')).toEqual({ entity: 'network', filters: {}, cursor: null, limit: 1 })
    expect(stringifyQuery({ entity: 'network' })).toBe('from network limit 1')

    const quoted = parseQuerySyntax('from communities where query="hive two" sort=subs desc limit 3')
    expect(quoted).toEqual({
      entity: 'communities',
      filters: { query: 'hive two', sort: 'subs' },
      cursor: null,
      limit: 3
    })
    expect(stringifyQuery(quoted)).toBe('from communities where query="hive two" sort=subs desc limit 3')
  })

  it('rejects unknown entities, fields, operators, invalid limits and writes', () => {
    const invalidSyntax = [
      'from unknown',
      'from posts where author=ausbitbank where tag=hive',
      'from posts where raw_method=condenser_api.get_content',
      'from posts where author=ausbitbank limit 51',
      'from posts where author=ausbitbank limit 0',
      'from posts where permlink=hello',
      'from posts where tag=hive community=hive-123456',
      'from posts order=created',
      'from posts sort=created asc limit 5',
      'from account where name="Bad Name"',
      'from posts cursor=!!!',
      'from posts where author="unterminated'
    ]
    for (const source of invalidSyntax) {
      expect(() => parseQuerySyntax(source), source).toThrow(QueryValidationError)
    }
    expect(validateQuery('from unknown')).toMatchObject({ ok: false, query: null })
    expect(() => normalizeQuery({ entity: 'posts', filters: {}, method: 'condenser_api.broadcast_transaction' }))
      .toThrow(QueryValidationError)
    expect(() => normalizeQuery({ entity: 'posts', filters: { rpc: 'get_dynamic_global_properties' } }))
      .toThrow(QueryValidationError)
    expect(() => normalizeQuery({ entity: 'posts', filters: {}, limit: QUERY_MAX_LIMIT + 1 }))
      .toThrow(QueryValidationError)
    expect(() => normalizeQuery({ entity: 'posts', filters: {}, limit: 1.5 }))
      .toThrow(QueryValidationError)
  })

  it('round-trips compact and encoded share parameters', () => {
    const query = { entity: 'posts', filters: { tag: 'hive', sort: 'trending' }, limit: 5 }
    const compact = buildQueryShareParams(query)
    expect(compact).toEqual({ entity: 'posts', limit: '5', tag: 'hive', sort: 'trending' })
    expect(parseQueryShareParams(`?${new URLSearchParams(compact).toString()}`)).toEqual({
      entity: 'posts',
      filters: { tag: 'hive', sort: 'trending' },
      cursor: null,
      limit: 5
    })

    const encoded = buildQueryShareParams(query, { encoded: true })
    expect(Object.keys(encoded)).toEqual(['q'])
    expect(encoded.q).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(parseQueryShareParams(new URL(`https://example.test/developers/query?${new URLSearchParams(encoded)}`)))
      .toEqual(normalizeQuery(query))
    expect(() => parseQueryShareParams(`?q=${encoded.q}&entity=posts`)).toThrow(QueryValidationError)
    expect(() => parseQueryShareParams('?limit=5')).toThrow(QueryValidationError)
    expect(() => parseQueryShareParams({ entity: 'posts', limit: '0' })).toThrow(QueryValidationError)

    const cursor = Buffer.from(JSON.stringify({
      v: 1,
      entity: 'posts',
      author: 'alice',
      permlink: 'hello'
    })).toString('base64url')
    const withCursor = buildQueryShareParams({
      entity: 'posts',
      filters: { author: 'alice' },
      cursor,
      limit: 5
    })
    expect(withCursor.cursor).toBe(cursor)
    expect(parseQueryShareParams(withCursor)).toEqual({
      entity: 'posts',
      filters: { author: 'alice', sort: 'blog' },
      cursor,
      limit: 5
    })
  })
})

describe('executeQuery', () => {
  it('executes every allowlisted entity with fixed RPC methods and normalised rows', async () => {
    const routes = {
      'condenser_api.get_content': POST,
      'bridge.get_account_posts': [POST],
      'bridge.get_ranked_posts': [POST],
      'condenser_api.get_accounts': [ACCOUNT],
      'condenser_api.lookup_accounts': ['Ausbitbank', 'aus'],
      'bridge.list_communities': [COMMUNITY],
      'bridge.get_community': COMMUNITY,
      'database_api.list_proposals': { proposals: [PROPOSAL] },
      'condenser_api.get_witnesses_by_vote': [WITNESS],
      'condenser_api.get_dynamic_global_properties': NETWORK,
      'condenser_api.get_block_header': BLOCK
    }
    const fetchImpl = rpcFetch(routes)
    const cases = [
      {
        query: { entity: 'posts', filters: { author: 'alice', permlink: 'hello-world' } },
        method: 'condenser_api.get_content',
        params: ['alice', 'hello-world'],
        expected: {
          author: 'alice',
          permlink: 'hello-world',
          title: 'Hello',
          community: 'hive-123456',
          tags: ['hive', 'tag2', 'hive-123456'],
          payout: 12.5,
          votes: 7,
          children: 3
        }
      },
      {
        query: { entity: 'posts', filters: { author: 'alice' }, limit: 2 },
        method: 'bridge.get_account_posts',
        params: { sort: 'blog', account: 'alice', limit: 2 },
        expected: { author: 'alice', permlink: 'hello-world' }
      },
      {
        query: { entity: 'posts', filters: { tag: 'hive', sort: 'trending' }, limit: 2 },
        method: 'bridge.get_ranked_posts',
        params: { sort: 'trending', limit: 2, tag: 'hive' },
        expected: { author: 'alice', permlink: 'hello-world' }
      },
      {
        query: { entity: 'account', filters: { name: 'ausbitbank' } },
        method: 'condenser_api.get_accounts',
        params: [['ausbitbank']],
        expected: {
          name: 'alice',
          balance: '1.000 HIVE',
          hbdBalance: '1.500 HBD',
          vestingShares: '5.000000',
          witnessVotes: ['bob', 'carol']
        }
      },
      {
        query: { entity: 'accounts', filters: { query: 'aus' }, limit: 2 },
        method: 'condenser_api.lookup_accounts',
        params: ['aus', 2],
        expected: { name: 'ausbitbank' }
      },
      {
        query: { entity: 'communities', filters: { query: 'hive', sort: 'subs' }, limit: 2 },
        method: 'bridge.list_communities',
        params: { last: '', limit: 2, query: 'hive', sort: 'subs' },
        expected: { name: 'hive-123456', title: 'Hive', subscribers: 10 }
      },
      {
        query: { entity: 'community', filters: { name: 'hive-123456' } },
        method: 'bridge.get_community',
        params: { name: 'hive-123456', observer: null },
        expected: { name: 'hive-123456', title: 'Hive' }
      },
      {
        query: { entity: 'proposals', filters: { status: 'active', sort: 'total_votes' }, limit: 1 },
        method: 'database_api.list_proposals',
        params: {
          start: ['-1'],
          limit: 1,
          order: 'by_total_votes',
          order_direction: 'descending',
          status: 'active'
        },
        expected: {
          id: 7,
          creator: 'alice',
          receiver: 'bob',
          permlink: 'fund',
          dailyPay: '1.000 HBD',
          totalVotes: 12.5,
          status: 'active'
        }
      },
      {
        query: { entity: 'witnesses', limit: 2 },
        method: 'condenser_api.get_witnesses_by_vote',
        params: ['', 2],
        expected: { owner: 'alice', rank: 1, votes: 100.5, totalMissed: 3 }
      },
      {
        query: { entity: 'network' },
        method: 'condenser_api.get_dynamic_global_properties',
        params: [],
        expected: {
          headBlock: 100,
          headBlockId: 'abc',
          currentWitness: 'alice',
          lastIrreversibleBlock: 90,
          totalVestingFundHive: '1.000 HIVE',
          totalVestingShares: '2.000',
          virtualSupply: '3.000 HIVE',
          currentSupply: '4.000 HIVE',
          currentHbdSupply: '0.500 HBD'
        }
      },
      {
        query: { entity: 'block', filters: { number: 12345 } },
        method: 'condenser_api.get_block_header',
        params: [12345],
        expected: { number: 12345, previous: 'prev', witness: 'alice', transactionMerkleRoot: 'root' }
      }
    ]

    for (const item of cases) {
      const result = await executeQuery(item.query, { fetchImpl, cache: null })
      expect(result.source, item.method).toBe('network')
      expect(result.degraded, item.method).toBeUndefined()
      expect(result.rows[0], item.method).toMatchObject(item.expected)
      const call = fetchImpl.mock.calls.at(-1)
      expect(call[0], item.method).toBe(DEFAULT_QUERY_ORIGIN)
      expect(call[1].method, item.method).toBe('POST')
      expect(call[1].headers['content-type'], item.method).toBe('application/json')
      const body = JSON.parse(call[1].body)
      expect(body.jsonrpc, item.method).toBe('2.0')
      expect(body.method, item.method).toBe(item.method)
      expect(body.params, item.method).toEqual(item.params)
    }
  })

  it('sends order-specific proposal start bounds for every sort while preserving the page limit', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ jsonrpc: '2.0', id: 1, result: { proposals: [] } }))
    const cases = [
      ['total_votes', 'by_total_votes', ['-1']],
      ['start_date', 'by_start_date', ['']],
      ['end_date', 'by_end_date', ['']],
      ['creator', 'by_creator', ['zzzzzzzzzzzzzzzz']]
    ]
    for (const [sort, order, start] of cases) {
      const result = await executeQuery(
        { entity: 'proposals', filters: { status: 'active', sort }, limit: 3 },
        { fetchImpl, cache: null }
      )
      expect(result.rows).toEqual([])
      const call = fetchImpl.mock.calls.at(-1)
      expect(call[0], sort).toBe(DEFAULT_QUERY_ORIGIN)
      expect(JSON.parse(call[1].body).params, sort).toEqual({
        start,
        limit: 3,
        order,
        order_direction: 'descending',
        status: 'active'
      })
    }
  })

  it('derives witness rank from response order and never fabricates running status', async () => {
    const fetchImpl = rpcFetch({
      'condenser_api.get_witnesses_by_vote': [
        { owner: 'Bob', votes: '90', total_missed: 1 },
        { owner: 'Carol', votes: '80', total_missed: 2, running: true },
        { owner: 'Alice', votes: '70', total_missed: 3, running: 1 }
      ]
    })
    const result = await executeQuery({ entity: 'witnesses', limit: 3 }, { fetchImpl, cache: null })
    expect(result.rows.map(row => [row.owner, row.rank])).toEqual([
      ['bob', 1],
      ['carol', 2],
      ['alice', 3]
    ])
    expect(result.rows[0]).not.toHaveProperty('running')
    expect(result.rows[1].running).toBe(true)
    expect(result.rows[2]).not.toHaveProperty('running')
  })

  it('does not fabricate community post counts or block signing keys', async () => {
    const fetchImpl = rpcFetch({
      'bridge.list_communities': [COMMUNITY],
      'condenser_api.get_block_header': BLOCK
    })
    const communities = await executeQuery(
      { entity: 'communities', filters: { query: 'hive' } },
      { fetchImpl, cache: null }
    )
    expect(communities.rows[0]).not.toHaveProperty('posts')
    const block = await executeQuery(
      { entity: 'block', filters: { number: 12345 } },
      { fetchImpl, cache: null }
    )
    expect(block.rows[0]).not.toHaveProperty('signingKey')
  })

  it('encodes and validates cursors and sends the cursor position on the next page', async () => {
    const postA = { ...POST, author: 'alice', permlink: 'post-a' }
    const postB = { ...POST, author: 'bob', permlink: 'post-b' }
    let page = 0
    const fetchImpl = vi.fn(async () => jsonResponse({
      jsonrpc: '2.0',
      id: 1,
      result: page++ === 0 ? [postA, postB] : []
    }))
    const query = { entity: 'posts', filters: { tag: 'hive' }, limit: 2 }
    const first = await executeQuery(query, { fetchImpl, cache: null })
    expect(first.rows).toHaveLength(2)
    expect(typeof first.cursor).toBe('string')

    const nextQuery = normalizeQuery({ ...query, cursor: first.cursor })
    const next = await executeQuery(nextQuery, { fetchImpl, cache: null })
    expect(next.rows).toEqual([])
    expect(next.cursor).toBeNull()
    const secondBody = JSON.parse(fetchImpl.mock.calls[1][1].body)
    expect(secondBody.method).toBe('bridge.get_ranked_posts')
    expect(secondBody.params.start_author).toBe('bob')
    expect(secondBody.params.start_permlink).toBe('post-b')

    const tampered = Buffer.from(JSON.stringify({
      v: 1,
      entity: 'posts',
      author: 'alice',
      permlink: 'hello',
      extra: 'ignored'
    })).toString('base64url')
    expect(() => normalizeQuery({ entity: 'posts', filters: { tag: 'hive' }, cursor: tampered }))
      .toThrow(QueryValidationError)
    expect(() => normalizeQuery({ entity: 'posts', filters: { tag: 'hive' }, cursor: 'not-a-cursor' }))
      .toThrow(QueryValidationError)
  })

  it('uses the HAFBE comment endpoint for a single post fallback only after primary failure', async () => {
    const fetchImpl = vi.fn(async (url, init) => {
      if (url === DEFAULT_QUERY_ORIGIN) {
        expect(init.method).toBe('POST')
        return jsonResponse({ jsonrpc: '2.0', id: 1, error: { message: 'primary down' } })
      }
      return jsonResponse({
        operations_result: [{
          op: {
            type: 'comment_operation',
            value: {
              author: 'alice',
              permlink: 'hello-world',
              title: 'Fallback post',
              category: 'hive-123456',
              tags: ['hive'],
              created: '2026-01-01T00:00:00',
              payout: 2,
              net_votes: 4,
              children: 1
            }
          },
          timestamp: '2026-01-01T00:00:00'
        }, {
          op: {
            type: 'comment_operation',
            value: {
              author: 'alice',
              permlink: 'hello-world',
              title: 'Older fallback post',
              category: 'hive-123456',
              tags: ['hive'],
              created: '2025-01-01T00:00:00',
              payout: 1,
              net_votes: 1,
              children: 0
            }
          },
          timestamp: '2025-01-01T00:00:00'
        }]
      })
    })
    const result = await executeQuery(
      { entity: 'posts', filters: { author: 'alice', permlink: 'hello-world' } },
      { fetchImpl, cache: null }
    )
    expect(result.source).toBe('fallback')
    expect(result.degraded).toBe(true)
    expect(result.warning).toMatch(/fallback/i)
    expect(result.rows[0]).toMatchObject({
      author: 'alice',
      permlink: 'hello-world',
      title: 'Fallback post',
      tags: ['hive', 'hive-123456']
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    const fallbackCall = fetchImpl.mock.calls[1]
    expect(fallbackCall[0]).toBe(
      `${DEFAULT_HAFBE_ORIGIN}/accounts/alice/operations/comments/hello-world` +
      '?operation-types=1&direction=desc&page=1&page-size=1'
    )
    expect(fallbackCall[1].method).toBe('GET')
    expect(fallbackCall[1].body).toBeUndefined()
  })

  it('uses the same allowlisted RPC against the fallback host for other entities and reports total failure', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (url === DEFAULT_QUERY_ORIGIN) {
        return jsonResponse({}, { status: 503 })
      }
      if (url === 'https://api.syncad.com') {
        return jsonResponse({ jsonrpc: '2.0', id: 1, result: { proposals: [PROPOSAL] } })
      }
      throw new Error(`Unexpected URL ${url}`)
    })
    const result = await executeQuery(
      { entity: 'proposals', filters: { status: 'active' }, limit: 2 },
      { fetchImpl, hafbeOrigin: DEFAULT_HAFBE_ORIGIN, cache: null }
    )
    expect(result.source).toBe('fallback')
    expect(result.degraded).toBe(true)
    expect(result.rows[0].id).toBe(7)
    expect(fetchImpl.mock.calls.map(call => call[0])).toEqual([
      DEFAULT_QUERY_ORIGIN,
      'https://api.syncad.com'
    ])
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body).method).toBe('database_api.list_proposals')

    const failing = vi.fn(async () => jsonResponse({
      jsonrpc: '2.0',
      id: 1,
      error: { message: 'down' }
    }))
    await expect(executeQuery({ entity: 'witnesses', limit: 1 }, { fetchImpl: failing, cache: null }))
      .rejects.toMatchObject({ name: 'QueryExecutionError', code: 'upstream' })
    expect(failing).toHaveBeenCalledTimes(2)
  })

  it('does not call the network for invalid queries', async () => {
    const fetchImpl = vi.fn()
    await expect(executeQuery(
      { entity: 'posts', filters: { unknown: 'x' } },
      { fetchImpl, cache: null }
    )).rejects.toBeInstanceOf(QueryValidationError)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('serves cache-first, revalidates with ETag and handles 304 without refetching', async () => {
    let now = 1000
    const cache = createQueryCache({ ttlMs: 1000, maxEntries: 2, now: () => now })
    const fetchImpl = vi.fn()
    fetchImpl.mockResolvedValueOnce(jsonResponse(
      { jsonrpc: '2.0', id: 1, result: NETWORK },
      { etag: '"v1"' }
    ))
    const query = { entity: 'network' }
    const first = await executeQuery(query, { fetchImpl, cache })
    expect(first.source).toBe('network')
    expect(first.etag).toBe('"v1"')
    expect(first.rows[0].headBlock).toBe(100)

    const second = await executeQuery(query, { fetchImpl, cache })
    expect(second.source).toBe('cache')
    expect(second.rows).toEqual(first.rows)
    expect(second.etag).toBe('"v1"')
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    now += 1001
    fetchImpl.mockResolvedValueOnce(jsonResponse(null, { status: 304, etag: '"v1"' }))
    const third = await executeQuery(query, { fetchImpl, cache })
    expect(third.source).toBe('cache')
    expect(third.rows).toEqual(first.rows)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(fetchImpl.mock.calls[1][1].headers['If-None-Match']).toBe('"v1"')

    const fourth = await executeQuery(query, { fetchImpl, cache })
    expect(fourth.source).toBe('cache')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('evicts least-recently-used cache entries and expires stale values', () => {
    let now = 0
    const cache = createQueryCache({ ttlMs: 100, maxEntries: 2, now: () => now })
    cache.set('a', { rows: [1] })
    cache.set('b', { rows: [2] })
    expect(cache.get('a').fresh).toBe(true)
    cache.set('c', { rows: [3] })
    expect(cache.get('b')).toBeNull()
    expect(cache.get('a')).not.toBeNull()
    now = 101
    expect(cache.get('a').fresh).toBe(false)
    expect(cache.keys()).toHaveLength(2)
  })

  it('times out stalled primary and fallback requests and aborts both', async () => {
    let aborts = 0
    const fetchImpl = vi.fn((url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        aborts += 1
        reject(new Error('aborted'))
      }, { once: true })
    }))
    await expect(executeQuery(
      { entity: 'posts', filters: { tag: 'hive' }, limit: 1 },
      { fetchImpl, cache: null, timeoutMs: 15 }
    )).rejects.toMatchObject({ name: 'QueryExecutionError', code: 'upstream' })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(aborts).toBe(2)
  })
})

describe('export helpers', () => {
  it('quotes CSV safely, guards formulas and exports JSON rows', () => {
    const result = {
      rows: [{
        name: 'Alice, "A"',
        note: 'line1\nline2',
        formula: '=1+1',
        dash: '-2+3',
        safe: '-42',
        empty: null
      }]
    }
    const csv = toCsv(result)
    const expectedRow = '"Alice, ""A""","line1\nline2",\'=1+1,\'-2+3,-42,'
    expect(csv).toBe(['name,note,formula,dash,safe,empty', expectedRow].join('\n'))
    expect(toCsv([])).toBe('')
    expect(toCsv({ rows: [] })).toBe('')
    expect(toJson(result)).toBe(JSON.stringify(result.rows, null, 2))
    expect(toJson(result.rows)).toBe(JSON.stringify(result.rows, null, 2))
  })
})

describe('Query Gateway HTTP handler', () => {
  it('serves health, CORS preflight, HEAD and validated query routes', async () => {
    const executeQuery = vi.fn(async query => ({
      rows: [{ entity: query.entity }],
      cursor: null,
      source: 'network',
      etag: '"etag-1"',
      fetchedAt: '2026-01-01T00:00:00.000Z'
    }))
    const base = await listen(createGatewayHandler({
      executeQuery,
      cache: null,
      rateLimit: false,
      logger: null
    }))

    const health = await fetch(`${base}/api/v1/health`)
    expect(health.status).toBe(200)
    expect(health.headers.get('access-control-allow-origin')).toBe('*')
    expect(health.headers.get('cache-control')).toBe('no-store')
    expect(health.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await health.json()).toEqual({
      ok: true,
      service: 'banksia-query-gateway',
      readOnly: true,
      check: 'liveness',
      upstream: 'not_checked'
    })

    const healthHead = await fetch(`${base}/api/v1/health`, { method: 'HEAD' })
    expect(healthHead.status).toBe(200)
    expect(await healthHead.text()).toBe('')
    expect(Number(healthHead.headers.get('content-length'))).toBeGreaterThan(0)
    expect(executeQuery).not.toHaveBeenCalled()

    const preflight = await fetch(`${base}/api/v1/posts`, { method: 'OPTIONS' })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*')
    expect(preflight.headers.get('access-control-allow-methods')).toBe('GET, HEAD, OPTIONS')
    expect(preflight.headers.get('access-control-allow-headers')).toBe('If-None-Match, Accept')
    expect(preflight.headers.get('access-control-max-age')).toBe('600')
    expect(await preflight.text()).toBe('')

    const posts = await fetch(`${base}/api/v1/posts?tag=HIVE&limit=5`)
    expect(posts.status).toBe(200)
    expect(posts.headers.get('etag')).toBe('"etag-1"')
    expect(posts.headers.get('cache-control')).toContain('max-age=30')
    expect(posts.headers.get('x-query-source')).toBe('network')
    expect(posts.headers.get('access-control-allow-origin')).toBe('*')
    expect(await posts.json()).toMatchObject({
      entity: 'posts',
      count: 1,
      rows: [{ entity: 'posts' }],
      cursor: null,
      source: 'network',
      degraded: false,
      etag: '"etag-1"',
      fetchedAt: '2026-01-01T00:00:00.000Z'
    })
    expect(executeQuery).toHaveBeenLastCalledWith(
      { entity: 'posts', filters: { tag: 'hive', sort: 'created' }, cursor: null, limit: 5 },
      expect.objectContaining({
        cache: null,
        origin: DEFAULT_QUERY_ORIGIN,
        hafbeOrigin: DEFAULT_HAFBE_ORIGIN,
        timeoutMs: 8000
      })
    )

    const headQuery = await fetch(`${base}/api/v1/posts?tag=hive`, { method: 'HEAD' })
    expect(headQuery.status).toBe(200)
    expect(headQuery.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(headQuery.headers.get('etag')).toBe('"etag-1"')
    expect(await headQuery.text()).toBe('')

    executeQuery.mockClear()
    const routeCases = [
      ['/api/v1/query?entity=proposals&status=active&sort=total_votes&limit=3',
        { entity: 'proposals', filters: { status: 'active', sort: 'total_votes' }, cursor: null, limit: 3 }],
      ['/api/v1/accounts/ausbitbank',
        { entity: 'account', filters: { name: 'ausbitbank' }, cursor: null, limit: 1 }],
      ['/api/v1/accounts?query=aus&limit=2',
        { entity: 'accounts', filters: { query: 'aus' }, cursor: null, limit: 2 }],
      ['/api/v1/communities/hive-123456',
        { entity: 'community', filters: { name: 'hive-123456' }, cursor: null, limit: 1 }],
      ['/api/v1/block/12345',
        { entity: 'block', filters: { number: 12345 }, cursor: null, limit: 1 }],
      ['/api/v1/blocks/67890',
        { entity: 'block', filters: { number: 67890 }, cursor: null, limit: 1 }],
      ['/api/v1/witnesses?limit=2',
        { entity: 'witnesses', filters: { sort: 'votes' }, cursor: null, limit: 2 }],
      ['/api/v1/network',
        { entity: 'network', filters: {}, cursor: null, limit: 1 }]
    ]
    for (const [path, expectedQuery] of routeCases) {
      const response = await fetch(`${base}${path}`)
      expect(response.status, path).toBe(200)
      expect(executeQuery, path).toHaveBeenLastCalledWith(expectedQuery, expect.anything())
    }
  })

  it('returns 304 for matching ETags and 200 for mismatches', async () => {
    const executeQuery = vi.fn(async query => ({
      rows: [{ entity: query.entity }],
      cursor: null,
      source: 'network',
      etag: '"etag-9"',
      fetchedAt: '2026-01-01T00:00:00.000Z'
    }))
    const base = await listen(createGatewayHandler({
      executeQuery,
      cache: null,
      rateLimit: false,
      logger: null
    }))

    const first = await fetch(`${base}/api/v1/posts?author=alice&limit=2`)
    expect(first.status).toBe(200)
    expect(first.headers.get('etag')).toBe('"etag-9"')

    const notModified = await fetch(`${base}/api/v1/posts?author=alice&limit=2`, {
      headers: { 'if-none-match': 'W/"etag-9"' }
    })
    expect(notModified.status).toBe(304)
    expect(notModified.headers.get('etag')).toBe('"etag-9"')
    expect(notModified.headers.get('cache-control')).toContain('max-age=30')
    expect(notModified.headers.get('access-control-allow-origin')).toBe('*')
    expect(await notModified.text()).toBe('')

    const wildcard = await fetch(`${base}/api/v1/posts?author=alice&limit=2`, {
      headers: { 'if-none-match': '*' }
    })
    expect(wildcard.status).toBe(304)

    const mismatch = await fetch(`${base}/api/v1/posts?author=alice&limit=2`, {
      headers: { 'if-none-match': '"other"' }
    })
    expect(mismatch.status).toBe(200)
  })

  it('rejects invalid queries, unknown routes and non-read methods with honest JSON', async () => {
    const executeQuery = vi.fn()
    const base = await listen(createGatewayHandler({
      executeQuery,
      cache: null,
      rateLimit: false,
      logger: null
    }))
    const invalidPaths = [
      '/api/v1/posts?method=condenser_api.get_content',
      '/api/v1/posts?tag=hive&tag=leofinance',
      '/api/v1/posts?limit=51',
      '/api/v1/posts?limit=0',
      '/api/v1/posts?url=https%3A%2F%2Fevil.example',
      '/api/v1/query?entity=unknown',
      '/api/v1/network?author=alice',
      '/api/v1/health?limit=1',
      '/api/v1/accounts/ausbitbank?name=other',
      '/api/v1/posts?cursor=!!!'
    ]
    for (const path of invalidPaths) {
      const response = await fetch(`${base}${path}`)
      expect(response.status, path).toBe(400)
      expect(response.headers.get('access-control-allow-origin'), path).toBe('*')
      expect(response.headers.get('cache-control'), path).toBe('no-store')
      expect((await response.json()).error.code, path).toBe('invalid_query')
    }
    expect(executeQuery).not.toHaveBeenCalled()

    const missing = await fetch(`${base}/api/v1/does-not-exist`)
    expect(missing.status).toBe(404)
    expect(missing.headers.get('access-control-allow-origin')).toBe('*')
    expect((await missing.json()).error.code).toBe('not_found')

    const post = await fetch(`${base}/api/v1/posts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ entity: 'posts' })
    })
    expect(post.status).toBe(405)
    expect(post.headers.get('allow')).toBe('GET, HEAD, OPTIONS')
    expect(post.headers.get('access-control-allow-origin')).toBe('*')
    expect((await post.json()).error.code).toBe('method_not_allowed')
    expect(executeQuery).not.toHaveBeenCalled()
  })

  it('rate limits per IP with bounded buckets, Retry-After and CORS', async () => {
    let current = 1000
    const executeQuery = vi.fn(async () => ({
      rows: [],
      cursor: null,
      source: 'network',
      etag: null,
      fetchedAt: '2026-01-01T00:00:00.000Z'
    }))
    const base = await listen(createGatewayHandler({
      executeQuery,
      cache: null,
      rateLimit: { windowMs: 60000, max: 2 },
      now: () => current,
      logger: null
    }))
    for (let index = 0; index < 2; index++) {
      const response = await fetch(`${base}/api/v1/health`)
      expect(response.status).toBe(200)
    }
    const limited = await fetch(`${base}/api/v1/health`)
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('60')
    expect(limited.headers.get('cache-control')).toBe('no-store')
    expect(limited.headers.get('access-control-allow-origin')).toBe('*')
    expect((await limited.json()).error.code).toBe('rate_limited')

    const spoofed = await fetch(`${base}/api/v1/health`, {
      headers: { 'x-real-ip': '203.0.113.5' }
    })
    expect(spoofed.status).toBe(429)

    current += 60001
    const afterWindow = await fetch(`${base}/api/v1/health`)
    expect(afterWindow.status).toBe(200)
  })

  it('trusts x-real-ip only from a configured proxy allowlist and parses it safely', async () => {
    const executeQuery = vi.fn(async () => ({
      rows: [],
      cursor: null,
      source: 'network',
      etag: null,
      fetchedAt: '2026-01-01T00:00:00.000Z'
    }))
    expect(() => createGatewayHandler({
      executeQuery,
      trustProxy: '127.0.0.1, not-an-ip'
    })).toThrow(RangeError)

    const base = await listen(createGatewayHandler({
      executeQuery,
      cache: null,
      rateLimit: { windowMs: 60000, max: 1 },
      trustProxy: ['127.0.0.1'],
      logger: null
    }))
    const forwarded = await fetch(`${base}/api/v1/health`, {
      headers: { 'x-real-ip': '203.0.113.10' }
    })
    expect(forwarded.status).toBe(200)
    const forwardedRepeat = await fetch(`${base}/api/v1/health`, {
      headers: { 'x-real-ip': '203.0.113.10' }
    })
    expect(forwardedRepeat.status).toBe(429)
    const otherForwarded = await fetch(`${base}/api/v1/health`, {
      headers: { 'x-real-ip': '198.51.100.10' }
    })
    expect(otherForwarded.status).toBe(200)
    const malformed = await fetch(`${base}/api/v1/health`, {
      headers: { 'x-real-ip': '203.0.113.10, 198.51.100.10' }
    })
    expect(malformed.status).toBe(200)
    const malformedRepeat = await fetch(`${base}/api/v1/health`, {
      headers: { 'x-real-ip': 'not-an-ip' }
    })
    expect(malformedRepeat.status).toBe(429)

    const untrustedBase = await listen(createGatewayHandler({
      executeQuery,
      cache: null,
      rateLimit: { windowMs: 60000, max: 1 },
      trustProxy: ['198.51.100.99'],
      logger: null
    }))
    const first = await fetch(`${untrustedBase}/api/v1/health`, {
      headers: { 'x-real-ip': '203.0.113.20' }
    })
    expect(first.status).toBe(200)
    const second = await fetch(`${untrustedBase}/api/v1/health`, {
      headers: { 'x-real-ip': '203.0.113.21' }
    })
    expect(second.status).toBe(429)
  })

  it('reads the trusted proxy allowlist from QUERY_GATEWAY_TRUST_PROXY', async () => {
    const previous = process.env.QUERY_GATEWAY_TRUST_PROXY
    process.env.QUERY_GATEWAY_TRUST_PROXY = '127.0.0.1, ::1'
    try {
      const server = await startQueryGateway({
        port: 0,
        host: '127.0.0.1',
        executeQuery: vi.fn(),
        cache: null,
        rateLimit: { windowMs: 60000, max: 1 },
        logger: null
      })
      servers.push(server)
      const base = `http://127.0.0.1:${server.address().port}`
      const first = await fetch(`${base}/api/v1/health`, {
        headers: { 'x-real-ip': '203.0.113.30' }
      })
      expect(first.status).toBe(200)
      const repeat = await fetch(`${base}/api/v1/health`, {
        headers: { 'x-real-ip': '203.0.113.30' }
      })
      expect(repeat.status).toBe(429)
      const other = await fetch(`${base}/api/v1/health`, {
        headers: { 'x-real-ip': '203.0.113.31' }
      })
      expect(other.status).toBe(200)
    } finally {
      if (previous === undefined) delete process.env.QUERY_GATEWAY_TRUST_PROXY
      else process.env.QUERY_GATEWAY_TRUST_PROXY = previous
    }
  })

  it('returns 502 for upstream failure, timeout and malformed results', async () => {
    const warn = vi.fn()
    const failBase = await listen(createGatewayHandler({
      executeQuery: vi.fn().mockRejectedValue(new QueryExecutionError('network', 'down')),
      cache: null,
      rateLimit: false,
      logger: { warn, error: vi.fn() }
    }))
    const failed = await fetch(`${failBase}/api/v1/network`)
    expect(failed.status).toBe(502)
    expect(failed.headers.get('access-control-allow-origin')).toBe('*')
    expect(failed.headers.get('cache-control')).toBe('no-store')
    expect(await failed.json()).toEqual({
      error: { code: 'upstream_error', message: 'Query source unavailable.' }
    })
    expect(warn).toHaveBeenCalled()

    const slowBase = await listen(createGatewayHandler({
      executeQuery: vi.fn(() => new Promise(() => {})),
      cache: null,
      rateLimit: false,
      timeoutMs: 1,
      logger: null
    }))
    const timedOut = await fetch(`${slowBase}/api/v1/network`)
    expect(timedOut.status).toBe(502)
    expect((await timedOut.json()).error.code).toBe('upstream_error')

    const malformedBase = await listen(createGatewayHandler({
      executeQuery: vi.fn().mockResolvedValue({ rows: 'not-an-array' }),
      cache: null,
      rateLimit: false,
      logger: null
    }))
    const malformed = await fetch(`${malformedBase}/api/v1/network`)
    expect(malformed.status).toBe(502)
    expect((await malformed.json()).error.code).toBe('upstream_error')
  })

  it('is cache-first through the handler and reuses ETag 304 without another upstream fetch', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(
      { jsonrpc: '2.0', id: 1, result: NETWORK },
      { etag: '"gw-42"' }
    ))
    const cache = createQueryCache({ ttlMs: 1000, maxEntries: 5, now: () => 0 })
    const execute = (query, options) => executeQuery(query, { ...options, fetchImpl })
    const base = await listen(createGatewayHandler({
      executeQuery: execute,
      cache,
      rateLimit: false,
      logger: null
    }))

    const first = await fetch(`${base}/api/v1/network`)
    expect(first.status).toBe(200)
    expect(first.headers.get('x-query-source')).toBe('network')
    expect((await first.json()).rows[0].headBlock).toBe(100)
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    const second = await fetch(`${base}/api/v1/network`)
    expect(second.status).toBe(200)
    expect(second.headers.get('x-query-source')).toBe('cache')
    expect((await second.json()).rows[0].headBlock).toBe(100)
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    const third = await fetch(`${base}/api/v1/network`, {
      headers: { 'if-none-match': '"gw-42"' }
    })
    expect(third.status).toBe(304)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('starts through the exported startQueryGateway entrypoint', async () => {
    const server = await startQueryGateway({
      port: 0,
      host: '127.0.0.1',
      executeQuery: vi.fn(),
      cache: null,
      rateLimit: false,
      logger: null
    })
    servers.push(server)
    const address = server.address()
    const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/health`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      ok: true,
      service: 'banksia-query-gateway',
      readOnly: true,
      check: 'liveness',
      upstream: 'not_checked'
    })
  })
})
