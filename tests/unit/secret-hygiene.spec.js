import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const UNIT_DIR = dirname(fileURLToPath(import.meta.url))

// Hive legacy WIF: a version byte of 0x80 encodes to a base58 value starting
// with `5`; compressed WIFs start with `K` or `L`. This mirrors the format
// check used by the relay worker before it accepts a posting key.
const WIF_RE = /\b(?:5[HJK][1-9A-HJ-NP-Za-km-z]{49}|[KL][1-9A-HJ-NP-Za-km-z]{50,51})\b/g
// Hive wallet passwords are 52-character base58 values starting with `P5`.
// They derive every account key, so treat them as secret material too.
const HIVE_PASSWORD_RE = /\bP5[1-9A-HJ-NP-Za-km-z]{50}\b/g

// Only unmistakable, documented dummies belong here. The hive-tx fixture is
// generated at runtime from a non-secret seed, so this list is intentionally
// empty.
const ALLOWLIST = new Set()

const RULES = [
  ['hive-wif-private-key', WIF_RE],
  ['hive-wallet-password', HIVE_PASSWORD_RE]
]

function scanText (text) {
  const findings = []
  const lines = text.split('\n')
  for (const [rule, pattern] of RULES) {
    lines.forEach((line, index) => {
      for (const match of line.matchAll(pattern)) {
        if (!ALLOWLIST.has(match[0])) findings.push({ line: index + 1, rule })
      }
    })
  }
  return findings
}

async function scanUnitFixtures () {
  const findings = []
  for (const entry of await readdir(UNIT_DIR, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:js|mjs|cjs)$/.test(entry.name)) continue
    const text = await readFile(join(UNIT_DIR, entry.name), 'utf8')
    for (const finding of scanText(text)) {
      findings.push({ file: entry.name, ...finding })
    }
  }
  return findings
}

describe('test fixture secret hygiene', () => {
  it('contains no Hive private key or wallet password literals', async () => {
    // Positive controls built at runtime, not committed as literals, so a
    // broken scanner cannot pass this test silently.
    expect(scanText('5H' + '1'.repeat(49))).toEqual([{ line: 1, rule: 'hive-wif-private-key' }])
    expect(scanText('P5' + '1'.repeat(50))).toEqual([{ line: 1, rule: 'hive-wallet-password' }])

    // Report only file, line and rule; never the matched value.
    expect(await scanUnitFixtures()).toEqual([])
  })
})
