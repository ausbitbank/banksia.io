import { describe, expect, it } from 'vitest'
import {
  acknowledgeWatchlistAuthority,
  compareAuthoritySnapshots,
  forgetWatchlistAuthority,
  loadWatchlistSnapshot,
  recordWatchlistSnapshots,
  snapshotAuthorityState,
  summariseWatchlistAuthority
} from '../../src/services/watchlistAuthority'

function memoryStorage () {
  const values = new Map()
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  }
}

function account (name = 'alice', owner = 'STMowner1111111111111111111111111111111111') {
  return {
    name,
    owner: { weight_threshold: 1, key_auths: [[owner, 1]], account_auths: [] },
    active: { weight_threshold: 1, key_auths: [['STMactive111111111111111111111111111111111', 1]], account_auths: [] },
    posting: { weight_threshold: 1, key_auths: [['STMposting11111111111111111111111111111111', 1]], account_auths: [] },
    memo_key: 'STMmemo11111111111111111111111111111111111'
  }
}

describe('watchlist authority snapshots', () => {
  it('records a baseline and later reports only the changed permission', () => {
    const storage = memoryStorage()
    recordWatchlistSnapshots([account()], storage, { now: 1000 })
    expect(loadWatchlistSnapshot('@Alice', storage)).toMatchObject({ account: 'alice' })

    const changed = { ...account(), owner: { weight_threshold: 1, key_auths: [['STMattacker1111111111111111111111111111111', 1]], account_auths: [] } }
    const summary = summariseWatchlistAuthority({ records: [changed], storage, now: 2000 })
    expect(summary.hasChanges).toBe(true)
    expect(summary.rows[0]).toMatchObject({ account: 'alice', changed: ['owner'], labels: ['Owner'] })
  })

  it('does not report a change for an account with no snapshot yet', () => {
    const storage = memoryStorage()
    const summary = summariseWatchlistAuthority({ records: [account('bob')], storage })
    expect(summary.hasChanges).toBe(false)
    expect(summary.missing.map(row => row.account)).toEqual(['bob'])
  })

  it('tracks the memo key separately', () => {
    const storage = memoryStorage()
    recordWatchlistSnapshots([account()], storage)
    const summary = summariseWatchlistAuthority({
      records: [{ ...account(), memo_key: 'STMnewmemo111111111111111111111111111111111' }],
      storage
    })
    expect(summary.rows[0].changed).toEqual(['memo'])
    expect(summary.rows[0].labels).toEqual(['Memo key'])
  })

  it('acknowledging one account clears its alert without touching another', () => {
    const storage = memoryStorage()
    recordWatchlistSnapshots([account('alice'), account('bob')], storage)
    const aliceOwner = 'STMchanged111111111111111111111111111111111'
    const alice = account('alice', aliceOwner)
    const bobOwner = 'STMchanged222222222222222222222222222222222'
    const bob = account('bob', bobOwner)

    expect(summariseWatchlistAuthority({ records: [alice, bob], storage }).rows).toHaveLength(2)
    acknowledgeWatchlistAuthority('alice', alice, storage)
    const after = summariseWatchlistAuthority({ records: [alice, bob], storage })
    expect(after.rows.map(row => row.account)).toEqual(['bob'])

    forgetWatchlistAuthority('bob', storage)
    expect(loadWatchlistSnapshot('bob', storage)).toBeNull()
  })

  it('compares snapshots directly and ignores unchanged state', () => {
    const previous = snapshotAuthorityState(account(), 1000)
    const current = snapshotAuthorityState(account(), 2000)
    expect(compareAuthoritySnapshots(previous, current)).toEqual([])
    expect(snapshotAuthorityState(account()).account).toBe('alice')
    expect(() => snapshotAuthorityState({})).toThrow(/needs an account/)
  })
})
