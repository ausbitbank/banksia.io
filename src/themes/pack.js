// Portable theme packs.
//
// A pack is the shipping format for a complete Banksia look: the strict profile
// manifest, optional blog settings and the decoded blog stylesheet. It is a
// JSON container, never executable code. Every field is validated before the
// Studio is allowed to preview or publish it.

import { BLOG_MAX_CSS_DECODED } from '../config/blog'
import { isSafeImageUrl, validateTheme } from './schema'

export const THEME_PACK_SCHEMA = 'banksia.io/theme-pack@1'
export const MAX_THEME_PACK_BYTES = 120000
export const MAX_PACK_ASSETS = 12
export const MAX_PACK_PREVIEWS = 8

const MAX_DEPTH = 6
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
const BIDI_RE = /[\u202a-\u202e\u2066-\u2069]/

function isPlainObject (value) {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

function depthOf (value, depth = 0) {
  if (value === null || typeof value !== 'object') return depth
  if (depth > MAX_DEPTH) return depth
  const values = Array.isArray(value) ? value : Object.values(value)
  return values.reduce((max, item) => Math.max(max, depthOf(item, depth + 1)), depth)
}

function checkKeys (value, allowed, path, errors) {
  if (!isPlainObject(value)) {
    errors.push(`${path} must be an object`)
    return false
  }
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) errors.push(`${path}.${key} is not a recognised theme-pack field`)
  }
  return true
}

function text (value, path, errors, { max = 80, min = 0 } = {}) {
  if (typeof value !== 'string') {
    errors.push(`${path} must be a string`)
    return ''
  }
  const result = value.trim()
  if (result.length < min) errors.push(`${path} is too short`)
  if (result.length > max) errors.push(`${path} must be ${max} characters or fewer`)
  if (CONTROL_RE.test(result)) errors.push(`${path} contains control characters`)
  if (BIDI_RE.test(result)) errors.push(`${path} contains bidirectional control characters`)
  return result
}

function mediaList (input, path, errors, max) {
  if (input === undefined || input === null) return []
  if (!Array.isArray(input)) {
    errors.push(`${path} must be an array`)
    return []
  }
  if (input.length > max) errors.push(`${path} supports at most ${max} entries`)
  const out = []
  for (const item of input.slice(0, max)) {
    if (typeof item === 'string') {
      if (!isSafeImageUrl(item)) errors.push(`${path}[] must be an https image URL on a known host`)
      else out.push({ url: item, label: '' })
      continue
    }
    if (!checkKeys(item, ['url', 'label'], `${path}[]`, errors)) continue
    const url = text(item.url, `${path}[].url`, errors, { max: 500, min: 1 })
    const label = text(item.label || '', `${path}[].label`, errors, { max: 60 })
    if (!isSafeImageUrl(url)) errors.push(`${path}[].url must be an https image URL on a known host`)
    else out.push({ url, label })
  }
  return out
}

/**
 * Validate an untrusted theme pack.
 *
 * `blog.settings` is intentionally not normalised here: the publishing service
 * merges it with the account's current blog settings so a pack cannot silently
 * drop content the author already configured.
 */
export function validateThemePack (input) {
  const errors = []
  const warnings = []
  if (!isPlainObject(input)) {
    return { ok: false, pack: null, theme: null, errors: ['Theme pack must be a JSON object'], warnings }
  }
  if (depthOf(input) > MAX_DEPTH) {
    return { ok: false, pack: null, theme: null, errors: ['Theme pack is nested too deeply'], warnings }
  }
  let serialised
  try {
    serialised = JSON.stringify(input)
  } catch {
    return { ok: false, pack: null, theme: null, errors: ['Theme pack is not serialisable'], warnings }
  }
  if (serialised.length > MAX_THEME_PACK_BYTES) {
    errors.push(`Theme pack must be ${MAX_THEME_PACK_BYTES} bytes or fewer`)
  }
  checkKeys(input, [
    'schema', 'name', 'description', 'author', 'designer', 'version', 'license',
    'theme', 'blog', 'assets', 'previews', 'createdAt', 'changelog'
  ], 'pack', errors)
  if (input.schema !== THEME_PACK_SCHEMA) errors.push(`schema must be "${THEME_PACK_SCHEMA}"`)

  const name = input.name === undefined ? '' : text(input.name, 'name', errors, { max: 80 })
  const description = input.description === undefined ? '' : text(input.description, 'description', errors, { max: 240 })
  const author = input.author === undefined ? '' : text(input.author, 'author', errors, { max: 32 })
  const designer = input.designer === undefined ? '' : text(input.designer, 'designer', errors, { max: 32 })
  const version = input.version === undefined ? '' : text(input.version, 'version', errors, { max: 20 })
  const license = input.license === undefined ? '' : text(input.license, 'license', errors, { max: 40 })
  const createdAt = input.createdAt === undefined ? '' : text(input.createdAt, 'createdAt', errors, { max: 40 })
  const changelog = input.changelog === undefined ? '' : text(input.changelog, 'changelog', errors, { max: 2000 })

  let theme = null
  if (input.theme !== undefined && input.theme !== null) {
    const result = validateTheme(input.theme, { requireProfile: true })
    errors.push(...result.errors.map(error => 'theme: ' + error))
    warnings.push(...result.warnings.map(warning => 'theme: ' + warning))
    theme = result.theme
  }

  let blog = null
  if (input.blog !== undefined && input.blog !== null) {
    if (checkKeys(input.blog, ['settings', 'css'], 'blog', errors)) {
      const settings = input.blog.settings === undefined || input.blog.settings === null
        ? {}
        : input.blog.settings
      if (!isPlainObject(settings)) errors.push('blog.settings must be an object')
      const css = input.blog.css === undefined || input.blog.css === null
        ? ''
        : text(input.blog.css, 'blog.css', errors, { max: BLOG_MAX_CSS_DECODED + 100 })
      if (css.length > BLOG_MAX_CSS_DECODED) {
        errors.push(`blog.css must be ${BLOG_MAX_CSS_DECODED} characters or fewer`)
      }
      blog = { settings: isPlainObject(settings) ? settings : {}, css }
    }
  }

  if (!theme && !blog) errors.push('A pack must include a theme, a blog, or both')

  const assets = mediaList(input.assets, 'assets', errors, MAX_PACK_ASSETS)
  const previews = mediaList(input.previews, 'previews', errors, MAX_PACK_PREVIEWS)

  if (errors.length) {
    return { ok: false, pack: null, theme, errors: [...new Set(errors)], warnings: [...new Set(warnings)] }
  }

  const pack = {
    schema: THEME_PACK_SCHEMA,
    name,
    description,
    author,
    designer,
    version,
    license,
    createdAt,
    changelog,
    theme,
    blog,
    assets,
    previews
  }
  return { ok: true, pack, theme, errors: [], warnings: [...new Set(warnings)] }
}

export function parseThemePack (value) {
  if (typeof value !== 'string') {
    return { ok: false, pack: null, theme: null, errors: ['Theme pack must be a JSON string'], warnings: [] }
  }
  if (value.length > MAX_THEME_PACK_BYTES) {
    return { ok: false, pack: null, theme: null, errors: ['Theme pack is too large'], warnings: [] }
  }
  let parsed
  try {
    parsed = JSON.parse(value)
  } catch {
    return { ok: false, pack: null, theme: null, errors: ['Theme pack is not valid JSON'], warnings: [] }
  }
  return validateThemePack(parsed)
}

export function buildThemePack ({ theme = null, blog = null, name = '', description = '', author = '', designer = '', version = '', license = '', createdAt = '', changelog = '', assets = [], previews = [] } = {}) {
  return validateThemePack({
    schema: THEME_PACK_SCHEMA,
    name,
    description,
    author,
    designer,
    version,
    license,
    createdAt,
    changelog,
    theme,
    blog,
    assets,
    previews
  })
}

export function themePackBytes (pack) {
  try {
    return JSON.stringify(pack).length
  } catch {
    return 0
  }
}
