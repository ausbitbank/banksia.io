// Fail CI when a template puts an accessible name on a generic element.
//
// ARIA only permits `aria-label` / `aria-labelledby` on elements whose role
// supports naming. A bare <div>, <span> or <p> has the generic role, so a
// screen reader ignores the label and axe reports `aria-prohibited-attr`. This
// is especially easy to introduce in a loading state, where a wrapper only
// exists for a few hundred milliseconds and a manual audit can miss it.
//
// Use `role="status"` for a loading region, `role="group"` for a named content
// group, or put the text in a visually hidden element instead.

import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const SRC = join(ROOT, 'src')

const GENERIC_TAGS = new Set(['div', 'span', 'p'])
const SKIP_DIRS = new Set(['statics', 'assets'])

function templateText (raw) {
  // Ignore script blocks: a string there is not rendered markup.
  return raw.replace(/<script\b[\s\S]*?<\/script>/gi, '')
}

function stripComments (text) {
  return text.replace(/<!--[\s\S]*?-->/g, comment => comment.replace(/[^\n]/g, ' '))
}

async function walk (dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      files.push(...await walk(join(dir, entry.name)))
    } else if (entry.isFile() && entry.name.endsWith('.vue')) {
      files.push(join(dir, entry.name))
    }
  }
  return files
}

const violations = []
for (const file of await walk(SRC)) {
  const rel = relative(ROOT, file)
  const text = stripComments(templateText(await readFile(file, 'utf8')))
  const tagPattern = /<([a-zA-Z][\w-]*)\b([^>]*)>/g
  for (const match of text.matchAll(tagPattern)) {
    const tag = match[1].toLowerCase()
    if (!GENERIC_TAGS.has(tag)) continue
    const attributes = match[2]
    if (!/\baria-label(?:ledby)?\s*=/.test(attributes)) continue
    if (/\brole\s*=/.test(attributes)) continue
    const line = text.slice(0, match.index).split('\n').length
    violations.push({ file: rel, line, tag })
  }
}

if (violations.length) {
  console.error('aria-label/labelledby on a generic element (no role):')
  for (const item of violations) {
    console.error(`  ${item.file}:${item.line}  <${item.tag}>`)
  }
  console.error('\nUse role="status" for loading regions or role="group" for named groups,')
  console.error('or move the label into a visually hidden child.')
  process.exit(1)
}

console.log('ARIA label check: clean')
