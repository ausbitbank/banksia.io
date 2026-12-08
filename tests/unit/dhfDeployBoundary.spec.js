import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')

function read (path) {
  return readFileSync(resolve(root, path), 'utf8')
}

function executableLines (shell) {
  return shell
    .split('\n')
    .filter(line => !/^\s*#/.test(line))
    .join('\n')
}

describe('DHF deploy boundary', () => {
  it('does not run the HafSQL ledger generator from build or deploy', () => {
    const pkg = JSON.parse(read('package.json'))
    expect(pkg.scripts.build).not.toMatch(/generate-dhf-ledger|ledger:dhf/)
    expect(pkg.scripts.lint).not.toMatch(/generate-dhf-ledger|ledger:dhf/)
    expect(pkg.scripts['ledger:dhf']).toContain('generate-dhf-ledger.mjs')
    expect(pkg.scripts['ledger:dhf:full']).toContain('--full')

    const deploy = executableLines(read('scripts/deploy.sh'))
    expect(deploy).not.toMatch(/generate-dhf-ledger/)
    expect(deploy).not.toContain('ledger:dhf')
    expect(deploy).toContain('Preserving live DHF ledger')
    expect(deploy).toContain("--exclude '/data/dhf-ledger.json'")
  })

  it('keeps the prerender path on the local committed ledger', () => {
    const prerender = read('scripts/prerender.mjs')
    expect(prerender).not.toMatch(/hafsql-sql|generate-dhf-ledger|ledger:dhf/)
  })
})
