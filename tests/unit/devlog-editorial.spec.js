import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { selectSections } from '../../scripts/lib/devlog/draft.mjs'
import { check } from '../../scripts/lib/devlog/check.mjs'
import { auditCoverage } from '../../scripts/lib/devlog/coverage.mjs'
import { makePoll } from '../../scripts/lib/devlog/poll.mjs'
import { splitSections } from '../../scripts/lib/devlog/repeat.mjs'

function context (scores) {
  return {
    surfaces: Object.entries(scores).map(([key, score]) => ({ key, score })),
    suggested: {
      sections: [
        { key: 'theme', title: 'Themes', surfaces: ['theme'] },
        { key: 'home', title: 'Home', surfaces: ['home'] },
        { key: 'blog', title: 'Blog', surfaces: ['blog'] },
        { key: 'shop', title: 'Shop', surfaces: ['shop'] },
        { key: 'vault', title: 'Vault', surfaces: ['vault'] },
        { key: 'platform', title: 'Platform', surfaces: ['platform'] }
      ]
    }
  }
}

describe('devlog section selection', () => {
  it('selects the busiest sections and keeps the editorial order', () => {
    const result = selectSections(context({ theme: 1, home: 2, blog: 10, shop: 9, vault: 8, platform: 7 }), {})

    expect(result.primary.map(section => section.key)).toEqual(['home', 'blog', 'shop', 'vault', 'platform'])
    expect(result.secondary.map(section => section.key)).toEqual(['theme'])
  })

  it('uses the stored section score when one is present', () => {
    const base = context({ theme: 1, home: 1, blog: 1, shop: 1, vault: 1, platform: 1 })
    base.suggested.sections = base.suggested.sections.map(section => ({
      ...section,
      score: section.key === 'theme' ? 99 : 1
    }))

    const result = selectSections(base, {})
    expect(result.primary[0].key).toBe('theme')
    expect(result.primary).toHaveLength(5)
  })

  it('honours an explicit section limit and the all-sections escape hatch', () => {
    const scores = { theme: 1, home: 2, blog: 3, shop: 4, vault: 5, platform: 6 }
    expect(selectSections(context(scores), { 'max-sections': 2 }).primary).toHaveLength(2)
    expect(selectSections(context(scores), { 'all-sections': true }).primary).toHaveLength(6)
  })

  it('lets the editor name the main sections explicitly', () => {
    const scores = { theme: 1, home: 2, blog: 3, shop: 4, vault: 5, platform: 6 }
    const result = selectSections(context(scores), { sections: 'blog,vault' })

    expect(result.primary.map(section => section.key)).toEqual(['blog', 'vault'])
    expect(result.secondary.map(section => section.key)).toEqual(['theme', 'home', 'shop', 'platform'])
  })
})

const tempDirs = []

afterEach(() => {
  process.exitCode = 0
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function checkDraft (extra = '', {
  poll = true,
  discord = true,
  thanks = 'Thanks @someone for the report.',
  video = true,
  pollHeading = "This week's poll"
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'devlog-ai-usage-'))
  tempDirs.push(dir)
  const file = join(dir, '2026-12-07.md')
  writeFileSync(file, `# A better wallet

Build update for 1 December to 7 December.

${video ? '[![Recap video](https://files.banksia.io/docs/screenshots/devlog/2026-12-07/hero-poster.png)](https://files.banksia.io/docs/screenshots/devlog/2026-12-07/hero.mp4)\n\n' : ''}**Status:** Live.

**Try it:** [wallet](https://banksia.io/wallet).

![Wallet overview](https://files.banksia.io/docs/screenshots/devlog/2026-12-07/01-wallet.png)


## Thanks

${thanks}

## What's next

- Tune the wallet.

${poll ? `## ${pollHeading}\n\n**Which change matters most?** Vote below — one account, one vote.\n\n` : ''}${discord ? 'Questions, bug reports and feature arguments happen in the [Banksia Discord](https://discord.gg/wBVFKaGEuk). Come say hi.\n\n' : ''}${extra}
`)
  return check({ file, type: 'devlog', strict: true, description: 'A better wallet.' })
}

describe('devlog AI usage disclosure', () => {
  it('fails a strict check when the post does not declare AI usage', () => {
    const report = checkDraft()

    expect(report.errors.some(error => /AI usage/.test(error))).toBe(true)
  })

  it('passes when the post carries the AI usage line', () => {
    const report = checkDraft('**AI usage:** Drafted and edited with AI assistance.')

    expect(report.errors.some(error => /AI usage/.test(error))).toBe(false)
  })

  it('requires a hero video above the sections in strict mode', () => {
    const report = checkDraft('**AI usage:** Drafted and edited with AI assistance.', { video: false })

    expect(report.errors.some(error => /hero video/i.test(error))).toBe(true)
  })
})

describe('devlog repeat gate', () => {
  it('ignores recurring closing sections and the poll heading', () => {
    const { sections } = splitSections(`## Also shipped

- A small fix.

## Thanks

Thanks @someone.

## What should we build next?

**What next?** Vote below.
`)

    expect(sections.every(section => section.generic)).toBe(true)
  })
})

describe('devlog coverage audit', () => {
  function coverageFixture (post) {
    const dir = mkdtempSync(join(tmpdir(), 'devlog-coverage-'))
    tempDirs.push(dir)
    const postPath = join(dir, '2026-12-07.md')
    const contextPath = join(dir, 'context.json')
    writeFileSync(postPath, post)
    writeFileSync(contextPath, JSON.stringify({
      commits: [{
        hash: 'abc1234567890',
        short: 'abc1234',
        type: 'feat',
        scope: 'wallet',
        subject: 'show delegation fee',
        files: ['src/pages/wallet.vue']
      }]
    }))
    return { postPath, contextPath }
  }

  it('reports a product commit the post does not mention', () => {
    const { postPath, contextPath } = coverageFixture('# Better pages\n\nA summary of other work.\n')
    const report = auditCoverage({
      slug: 'coverage-test',
      postPath,
      contextPath,
      write: false,
      quiet: true
    })

    expect(report.total).toBe(1)
    expect(report.gaps).toHaveLength(1)
  })

  it('accepts coverage or an explicit skip reason', () => {
    const covered = coverageFixture('# Better wallet\n\nSee the wallet delegation fee display.\n')
    expect(auditCoverage({
      slug: 'coverage-test',
      postPath: covered.postPath,
      contextPath: covered.contextPath,
      write: false,
      quiet: true
    }).gaps).toHaveLength(0)

    const skipped = coverageFixture('# Better pages\n\nA summary of other work.\n')
    expect(auditCoverage({
      slug: 'coverage-test',
      postPath: skipped.postPath,
      contextPath: skipped.contextPath,
      skip: ['wallet=covered in the linked tour'],
      write: false,
      quiet: true
    }).gaps).toHaveLength(0)
  })
})

describe('devlog poll', () => {
  it('suggests short choices from the chosen sections', () => {
    const poll = makePoll([
      { key: 'writing', title: 'Reading, writing and owning your words' },
      { key: 'platform', title: 'Faster, sturdier, more shareable' }
    ])

    expect(poll.question).toMatch(/\?$/)
    expect(poll.choices).toEqual(['Writing and replies', 'Speed and reliability'])
    expect(poll.content_type).toBe('poll')
  })

  it('keeps an explicit question and choices', () => {
    const poll = makePoll([], { question: 'What should we build next?', choices: ['Polls', 'GIFs'] })

    expect(poll.question).toBe('What should we build next?')
    expect(poll.choices).toEqual(['Polls', 'GIFs'])
  })

  it('fails a strict check when the post does not finish with a poll', () => {
    const report = checkDraft('**AI usage:** Drafted and edited with AI assistance.', { poll: false })

    expect(report.errors.some(error => /poll/i.test(error))).toBe(true)
  })

  it('fails a strict check when the Discord invite is missing', () => {
    const report = checkDraft('**AI usage:** Drafted and edited with AI assistance.', { discord: false })

    expect(report.errors.some(error => /Discord invite/.test(error))).toBe(true)
  })

  it('rejects bot handles in the thanks section', () => {
    const report = checkDraft('**AI usage:** Drafted and edited with AI assistance.', {
      thanks: 'Thanks @github-advanced-security for the CodeQL review.'
    })

    expect(report.errors.some(error => /[Bb]ots/.test(error))).toBe(true)
  })
})
