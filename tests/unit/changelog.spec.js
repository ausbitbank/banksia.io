import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  CHANGELOG_FILE,
  cleanSummary,
  makeChangelog,
  parseCommitSubject,
  writeChangelog
} from '../../scripts/changelog.mjs'

let dir

afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = undefined
})

describe('recent changes changelog', () => {
  it('maps user-facing conventional commits to changelog entries', () => {
    expect(parseCommitSubject('feat(reader): multi-provider on-device text-to-speech (#136)'))
      .toEqual({ kind: 'new', area: 'reader', summary: 'Multi-provider on-device text-to-speech' })
    expect(parseCommitSubject('fix(tts): smooth playback and add Pocket 100M best preset (#138)'))
      .toEqual({ kind: 'fixed', area: 'tts', summary: 'Smooth playback and add Pocket 100M best preset' })
    expect(parseCommitSubject('perf(market): share one in-flight price request'))
      .toEqual({ kind: 'faster', area: 'market', summary: 'Share one in-flight price request' })
  })

  it('drops docs, tests, chores and infrastructure-only work', () => {
    const ignored = [
      'docs: add bounty and gamification proposals (#125)',
      'chore(deploy): add entitlement and analytics container images',
      'test: cover the menu',
      'fix(ci): align E2E fixtures with current dates',
      'fix(e2e): align community specs with tabbed layout',
      'refactor(community): improve community page layout',
      'perf: update compose budget after analytics merge',
      'Remove banksia.io cutover instructions'
    ]
    for (const subject of ignored) {
      expect(parseCommitSubject(subject), subject).toBeNull()
    }
  })

  it('cleans the summary for public display', () => {
    expect(cleanSummary('keep the menu open (#12).')).toBe('Keep the menu open')
    expect(cleanSummary('  tighten   the copy  ')).toBe('Tighten the copy')
    expect(cleanSummary('')).toBe('')
  })

  it('writes the generated changelog next to the build', async () => {
    dir = await mkdtemp(join(tmpdir(), 'hive-changelog-'))
    const changelog = makeChangelog({
      generatedAt: '2026-12-04T00:00:00.000Z',
      commit: 'abc123',
      entries: [
        { kind: 'new', area: 'reader', summary: 'Listen to posts', hash: '1234567890ab', date: '2026-12-01T00:00:00.000Z' }
      ]
    })

    await writeChangelog(dir, changelog)

    expect(JSON.parse(await readFile(join(dir, CHANGELOG_FILE), 'utf8'))).toEqual(changelog)
  })
})
