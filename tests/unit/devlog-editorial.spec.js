import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { selectSections } from '../../scripts/lib/devlog/draft.mjs'
import { check } from '../../scripts/lib/devlog/check.mjs'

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

function checkDraft (extra = '') {
  const dir = mkdtempSync(join(tmpdir(), 'devlog-ai-usage-'))
  tempDirs.push(dir)
  const file = join(dir, '2026-12-07.md')
  writeFileSync(file, `# A better wallet

Build update for 1 December to 7 December.

**Status:** Live.

**Try it:** [wallet](https://banksia.io/wallet).

![Wallet overview](https://files.banksia.io/docs/screenshots/devlog/2026-12-07/01-wallet.png)

## Thanks

Thanks @someone for the report.

## What's next

- Tune the wallet.

${extra}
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
})
