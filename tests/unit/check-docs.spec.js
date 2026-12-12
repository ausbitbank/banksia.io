import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { checkDocs, relativeLinkTargets } from '../../scripts/check-docs.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const tempDirs = []

async function fixture () {
  const root = await mkdtemp(join(tmpdir(), 'banksia-docs-'))
  tempDirs.push(root)
  await mkdir(join(root, 'docs', 'workstreams'), { recursive: true })
  await writeFile(join(root, 'package.json'), JSON.stringify({ scripts: { test: 'vitest' } }))
  await writeFile(join(root, 'docs', 'workstreams', 'W1-alpha.md'), '# W1\n')
  await writeFile(join(root, 'docs', 'workstreams', 'README.md'), '# Index\n\n| [W9-missing](W9-missing.md) |\n')
  await writeFile(join(root, 'README.md'), 'Run `bun run nope` and read [notes](./docs/notes.md). See `src/services/missing.js`.\n')
  await writeFile(join(root, 'docs', 'ROUTES.md'), '# Routes\n\n| /claim† |\n')
  return root
}

afterAll(async () => {
  await Promise.all(tempDirs.map(dir => rm(dir, { recursive: true, force: true })))
})

describe('documentation checks', () => {
  it('passes on the repository', async () => {
    expect(await checkDocs(ROOT)).toEqual([])
  })

  it('reports every kind of documentation drift', async () => {
    const failures = await checkDocs(await fixture())
    const joined = failures.join('\n')
    expect(joined).toContain('missing an index row for W1-alpha.md')
    expect(joined).toContain('links to a missing record: W9-missing.md')
    expect(joined).toContain('documented script "bun run nope" is not in package.json')
    expect(joined).toContain('relative link does not exist: ./docs/notes.md')
    expect(joined).toContain('README.md: documented path does not exist: src/services/missing.js')
    expect(joined).toContain('still contains a "not deployed" dagger')
  })

  it('ignores code spans, placeholders and external links', () => {
    const markdown = [
      '`[inline](./ignored.md)`',
      '```md',
      '[fenced](./ignored-too.md)',
      '```',
      '[placeholder](<url>)',
      '[ellipsis](...)',
      '[external](https://example.com)',
      '[anchor](#section)',
      '[real](./real.md#section)'
    ].join('\n')
    expect(relativeLinkTargets(markdown)).toEqual(['./real.md'])
  })
})
