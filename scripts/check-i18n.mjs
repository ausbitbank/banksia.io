// Fail CI when the interface locales drift apart or source code references a
// translation key that does not exist.
//
// The unit suite checks the catalogs at runtime; this script runs in the fast
// lint lane and also catches structural drift in the locale registry:
//   - every catalog has the same keys, order, value types and placeholders;
//   - a key is declared once per catalog;
//   - SUPPORTED_LOCALES, LOCALE_LOADERS, message files and Quasar language
//     packs stay in sync;
//   - literal t('key') / $t('key') calls point at a real key.

import { readdir, readFile, access } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SRC = join(ROOT, 'src')
const MESSAGES = join(SRC, 'i18n', 'messages')

const problems = []
const fail = (message) => problems.push(message)

const placeholders = (value) => [...String(value).matchAll(/\{(\w+)\}/g)]
  .map(([, name]) => name)
  .sort()
  .join(',')

function declaredKeys (text, file) {
  const keys = []
  const seen = new Set()
  for (const line of text.split('\n')) {
    const match = line.match(/^\s*'([^']+)'\s*:/)
    if (!match) continue
    if (seen.has(match[1])) fail(`${file}: duplicate key '${match[1]}'`)
    seen.add(match[1])
    keys.push(match[1])
  }
  return keys
}

function blockKeys (text, marker, file) {
  const start = text.indexOf(marker)
  if (start < 0) {
    fail(`${file}: could not find ${marker}`)
    return []
  }
  const open = text.indexOf('{', start)
  const close = text.indexOf('\n}', open)
  if (open < 0 || close < 0) {
    fail(`${file}: could not parse ${marker}`)
    return []
  }
  return [...text.slice(open + 1, close).matchAll(/^\s*([a-z]+)\s*:/gm)].map((m) => m[1])
}

const enModule = await import('../src/i18n/messages/en.js')
const en = enModule.default
const enKeys = Object.keys(en)
const enPlaceholderByKey = new Map()
for (const key of enKeys) {
  const values = typeof en[key] === 'string' ? [en[key]] : Object.values(en[key])
  if (typeof en[key] !== 'string' && (typeof en[key] !== 'object' || en[key] === null)) {
    fail(`en.js: '${key}' must be a string or plural object`)
    continue
  }
  if (values.some((value) => typeof value !== 'string' || value === '')) {
    fail(`en.js: '${key}' has an empty or non-string value`)
    continue
  }
  const expected = placeholders(values[0])
  if (values.some((value) => placeholders(value) !== expected)) {
    fail(`en.js: '${key}' plural forms do not share placeholders`)
  }
  if (typeof en[key] === 'object' && !('other' in en[key])) {
    fail(`en.js: '${key}' plural object has no "other" form`)
  }
  enPlaceholderByKey.set(key, expected)
}

const catalogFiles = (await readdir(MESSAGES)).filter((name) => name.endsWith('.js')).sort()
const catalogCodes = catalogFiles.map((name) => name.replace(/\.js$/, ''))

for (const file of catalogFiles) {
  const path = join(MESSAGES, file)
  const rel = relative(ROOT, path)
  const text = await readFile(path, 'utf8')
  const declared = declaredKeys(text, rel)
  if (declared.length !== enKeys.length) {
    fail(`${rel}: declares ${declared.length} keys, en.js has ${enKeys.length}`)
  }
  const dictionary = (await import(path)).default
  const keys = Object.keys(dictionary)
  if (keys.length !== enKeys.length) {
    fail(`${rel}: exports ${keys.length} keys, en.js has ${enKeys.length}`)
  }
  if (keys.some((key, index) => key !== enKeys[index])) {
    fail(`${rel}: key order differs from en.js`)
  }
  for (const key of enKeys) {
    const value = dictionary[key]
    if (value === undefined) {
      fail(`${rel}: missing '${key}'`)
      continue
    }
    if (typeof value !== typeof en[key]) {
      fail(`${rel}: '${key}' is ${typeof value}, en.js has ${typeof en[key]}`)
      continue
    }
    const values = typeof value === 'string' ? [value] : Object.values(value)
    if (values.some((item) => typeof item !== 'string' || item === '')) {
      fail(`${rel}: '${key}' has an empty or non-string value`)
      continue
    }
    if (typeof value === 'object' && !('other' in value)) {
      fail(`${rel}: '${key}' plural object has no "other" form`)
    }
    const expected = enPlaceholderByKey.get(key)
    for (const item of values) {
      if (placeholders(item) !== expected) {
        fail(`${rel}: '${key}' placeholders differ from en.js`)
        break
      }
    }
  }
}

// Keep the locale registry, lazy loaders and Quasar packs aligned.
const indexText = await readFile(join(SRC, 'i18n', 'index.js'), 'utf8')
const supportedStart = indexText.indexOf('export const SUPPORTED_LOCALES = [')
const supportedEnd = indexText.indexOf('\n]', supportedStart)
const supported = [...indexText.slice(supportedStart, supportedEnd)
  .matchAll(/value:\s*'([a-z]+)'/g)].map((m) => m[1])
const loaderCodes = blockKeys(indexText, 'const LOCALE_LOADERS =', 'src/i18n/index.js')
const quasarText = await readFile(join(SRC, 'i18n', 'quasar.js'), 'utf8')
const quasarCodes = blockKeys(quasarText, 'const QUASAR_LANG_LOADERS =', 'src/i18n/quasar.js')
const quasarPacks = [...quasarText.matchAll(/import\('quasar\/lang\/([A-Za-z-]+)\.js'\)/g)]
  .map((m) => m[1])

const expected = [...catalogCodes].sort().join(',')
for (const [label, list, allowStaticEnglish] of [
  ['SUPPORTED_LOCALES', supported, false],
  ['LOCALE_LOADERS', loaderCodes, true],
  ['QUASAR_LANG_LOADERS', quasarCodes, false]
]) {
  const actual = [...list, ...(allowStaticEnglish ? ['en'] : [])].sort().join(',')
  if (actual !== expected) {
    fail(`${label} locales (${actual}) do not match message catalogs (${expected})`)
  }
}
for (const pack of quasarPacks) {
  try {
    await access(join(ROOT, 'node_modules', 'quasar', 'lang', pack + '.js'))
  } catch {
    fail(`quasar language pack not found: quasar/lang/${pack}.js`)
  }
}

// Every literal t('key') / this.t('key') in application code must exist.
const SKIP = new Set(['src/i18n/messages'])
async function walk (dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
      files.push(...await walk(join(dir, entry.name)))
    } else if (/\.(vue|js|mjs)$/.test(entry.name)) {
      files.push(join(dir, entry.name))
    }
  }
  return files
}

const referenced = new Set()
const missing = new Map()
for (const path of await walk(SRC)) {
  const rel = relative(ROOT, path)
  if ([...SKIP].some((prefix) => rel.startsWith(prefix))) continue
  const text = await readFile(path, 'utf8')
  const callPattern = /(?:(?<![A-Za-z0-9_$.])t|(?<![A-Za-z0-9_$])this\.\$?t|(?<![A-Za-z0-9_$])\$t)\(\s*(['"])([^'"\n]+)\1\s*[,)]/g
  for (const match of text.matchAll(callPattern)) {
    const key = match[2]
    if (key.endsWith('.')) continue
    referenced.add(key)
    if (!(key in en)) {
      const line = text.slice(0, match.index).split('\n').length
      missing.set(`${rel}:${line}: '${key}'`, true)
    }
  }
}
for (const item of missing.keys()) fail(`unknown translation key: ${item}`)

if (problems.length) {
  console.error('i18n check failed:')
  for (const problem of problems.slice(0, 100)) console.error(`  ${problem}`)
  if (problems.length > 100) console.error(`  … and ${problems.length - 100} more`)
  process.exit(1)
}

console.log(`i18n check: clean (${catalogCodes.length} locales, ${enKeys.length} keys, ` +
  `${referenced.size} static references)`)
