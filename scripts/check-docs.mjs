#!/usr/bin/env node
// Fail CI when the documentation drifts from the repository.
//
// The roadmap, route atlas and workstream index are navigation surfaces, so a
// stale entry is not cosmetic: it sends a reader to a file that does not exist,
// hides a delivered workstream, or documents a command nobody can run. This
// check keeps those four invariants cheap to verify:
//
//   1. every docs/workstreams/W*.md file is linked from the index, and every
//      index link points at a file that exists;
//   2. every `bun run <script>` in README.md and docs/**/*.md exists in
//      package.json;
//   3. every relative Markdown link resolves on disk;
//   4. docs/ROUTES.md carries no stale "not deployed" dagger markers.
//
// It ignores fenced/inline code for link checks and placeholder targets such as
// `<url>` or `...`, so the DEVLOG template still passes.

import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', 'test-results'])
const PLACEHOLDER = /<[^>]+>|\{\{[^}]+\}\}|\.\.\./

/** Every Markdown file the repository treats as documentation. */
export async function findDocs (root) {
  const files = []
  const readme = join(root, 'README.md')
  if (existsSync(readme)) files.push(readme)

  async function walk (dir) {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) await walk(join(dir, entry.name))
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        files.push(join(dir, entry.name))
      }
    }
  }

  await walk(join(root, 'docs'))
  return files
}

/** Remove fenced code blocks and inline code so example links are not checked. */
export function stripCode (text) {
  return text
    .replace(/^(```|~~~)[\s\S]*?^\1/gm, '')
    .replace(/`[^`\n]*`/g, '')
}

export function relativeLinkTargets (markdown) {
  const text = stripCode(markdown)
  const targets = []
  const inline = /!?\[[^\]]*\]\(([^)]+)\)/g
  const reference = /^\[[^\]]+\]:\s*(\S+)/gm
  for (const regex of [inline, reference]) {
    for (const match of text.matchAll(regex)) {
      const raw = String(match[1] || '').trim()
      if (!raw || PLACEHOLDER.test(raw)) continue
      const target = raw.replace(/^<|>$/g, '').split(/\s+/)[0]
      if (!target || target.startsWith('#') || PLACEHOLDER.test(target)) continue
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/)/i.test(target)) continue
      targets.push(target.split(/[?#]/)[0])
    }
  }
  return targets
}

export async function checkWorkstreamIndex (root) {
  const dir = join(root, 'docs', 'workstreams')
  const index = join(dir, 'README.md')
  if (!existsSync(index)) return []
  const entries = await readdir(dir)
  const files = entries.filter(name => /^W.*\.md$/.test(name))
  const text = await readFile(index, 'utf8')
  const linked = new Set([...text.matchAll(/\]\((W[^)]+\.md)\)/g)].map(match => match[1]))
  const failures = []
  for (const file of files.filter(name => !linked.has(name)).sort()) {
    failures.push(`docs/workstreams/README.md is missing an index row for ${file}`)
  }
  for (const link of [...linked].sort()) {
    if (!files.includes(link)) {
      failures.push(`docs/workstreams/README.md links to a missing record: ${link}`)
    }
  }
  return failures
}

export async function checkDocumentedScripts (root, docs) {
  const pkgPath = join(root, 'package.json')
  if (!existsSync(pkgPath)) return []
  const pkg = JSON.parse(await readFile(pkgPath, 'utf8'))
  const scripts = new Set(Object.keys(pkg.scripts || {}))
  const used = new Map()
  for (const file of docs) {
    const text = await readFile(file, 'utf8')
    for (const match of text.matchAll(/\bbun run ([a-zA-Z0-9:_-]+)/g)) {
      const name = match[1]
      if (!used.has(name)) used.set(name, new Set())
      used.get(name).add(file.replace(root + '/', ''))
    }
  }
  const failures = []
  for (const [name, files] of [...used.entries()].sort()) {
    if (scripts.has(name)) continue
    failures.push(`documented script "bun run ${name}" is not in package.json (${[...files].sort().join(', ')})`)
  }
  return failures
}

export async function checkRelativeLinks (root, docs) {
  const failures = []
  for (const file of docs) {
    const text = await readFile(file, 'utf8')
    for (const target of relativeLinkTargets(text)) {
      const resolved = resolve(dirname(file), decodeURI(target))
      if (!existsSync(resolved)) {
        failures.push(`${file.replace(root + '/', '')}: relative link does not exist: ${target}`)
      }
    }
  }
  return failures
}

export async function checkRouteDaggers (root) {
  const routes = join(root, 'docs', 'ROUTES.md')
  if (!existsSync(routes)) return []
  const text = await readFile(routes, 'utf8')
  const failures = []
  if (text.includes('†')) {
    failures.push('docs/ROUTES.md still contains a "not deployed" dagger; remove it or update the legend')
  }
  return failures
}

/** Run every documentation check. Returns human-readable failure messages. */
export async function checkDocs (root) {
  const docs = await findDocs(root)
  return [
    ...await checkWorkstreamIndex(root),
    ...await checkDocumentedScripts(root, docs),
    ...await checkRelativeLinks(root, docs),
    ...await checkRouteDaggers(root)
  ]
}

export async function main (root = resolve(dirname(fileURLToPath(import.meta.url)), '..')) {
  const failures = await checkDocs(root)
  if (failures.length) {
    console.error('Documentation check failed:')
    for (const failure of failures) console.error('  - ' + failure)
    process.exitCode = 1
    return failures
  }
  console.log('Documentation check: clean')
  return failures
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  main().catch((error) => {
    console.error('Documentation check error:', error)
    process.exitCode = 1
  })
}
