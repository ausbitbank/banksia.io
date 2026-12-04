import { describe, expect, it } from 'vitest'
import {
  BUILD_CHECK_INTERVAL_MS,
  DEV_BUILD_COMMIT,
  buildStatusFor,
  normalizeChangelog,
  parseBuildCommit,
  shouldRefreshBuildInfo
} from '../../src/services/buildInfo'

describe('build identity', () => {
  it('extracts the short commit from a stamped build id', () => {
    expect(parseBuildCommit('20261202T134710Z-df56b3853676')).toBe('df56b3853676')
    expect(parseBuildCommit('df56b38')).toBe('df56b38')
    expect(parseBuildCommit('')).toBe('')
  })

  it('reports current, stale and development builds', () => {
    expect(buildStatusFor({ running: 'abc123', deployed: 'abc123' })).toBe('current')
    expect(buildStatusFor({ running: 'abc123', deployed: 'def456' })).toBe('stale')
    expect(buildStatusFor({ running: DEV_BUILD_COMMIT, deployed: 'def456' })).toBe(DEV_BUILD_COMMIT)
    expect(buildStatusFor({ running: '', deployed: 'def456' })).toBe(DEV_BUILD_COMMIT)
    expect(buildStatusFor({ running: 'abc123', deployed: '' })).toBe('unknown')
  })

  it('throttles deployed-build checks', () => {
    const now = 10_000_000
    expect(shouldRefreshBuildInfo(now, 0)).toBe(true)
    expect(shouldRefreshBuildInfo(now, now - 1000)).toBe(false)
    expect(shouldRefreshBuildInfo(now, now - BUILD_CHECK_INTERVAL_MS - 1)).toBe(true)
  })

  it('keeps only displayable recent changes', () => {
    const entries = normalizeChangelog([
      { kind: 'new', summary: ' Add a thing ', area: 'reader', hash: 'abc123', date: '2026-12-01T00:00:00.000Z' },
      { kind: 'fixed', summary: 'Fix a thing' },
      { kind: 'nope', summary: 'Unknown kind' },
      { kind: 'faster', summary: '   ' },
      null
    ])

    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({
      kind: 'new',
      summary: 'Add a thing',
      area: 'reader',
      hash: 'abc123',
      date: Date.parse('2026-12-01T00:00:00.000Z')
    })
    expect(entries[1]).toMatchObject({ kind: 'fixed', summary: 'Fix a thing', area: '', hash: '' })
  })
})
