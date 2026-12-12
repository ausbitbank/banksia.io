// Loading and publishing complete theme packs.
//
// `themes/pack.js` owns the untrusted JSON contract. This service owns the
// network fetch, the merge with the account's current blog settings and the
// single posting-authority operation that writes both halves.

import { parseThemePack, buildThemePack, themePackBytes } from '../themes/pack'
import { validateTheme } from '../themes/schema'
import { buildThemeOperation, mergeThemeMetadata, MAX_POSTING_METADATA_BYTES } from '../themes/account'
import { mergeBlogMetadata, normalizeBlogSettings, readBlogSettings } from './blog/blogSettings'
import { encodeBlogCss, isEncodedBlogCss } from './blog/blogCss'
import { BLOG_MAX_CSS } from '../config/blog'

const MAX_FETCH_BYTES = 120000
const FETCH_TIMEOUT_MS = 12000

function parseBody (text) {
  const trimmed = String(text || '').trim()
  if (!trimmed) return { ok: false, error: 'The theme pack is empty.' }
  let parsed
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { ok: false, error: 'The theme pack is not valid JSON.' }
  }
  if (parsed && parsed.schema === 'banksia.io/theme-pack@1') {
    const result = parseThemePack(trimmed)
    return result.ok ? { ok: true, pack: result.pack } : { ok: false, error: result.errors[0] || 'The theme pack is not valid.' }
  }
  if (parsed && parsed.schema) {
    const theme = validateTheme(parsed, { requireProfile: true })
    if (!theme.ok) return { ok: false, error: theme.errors[0] || 'The theme is not valid.' }
    const pack = buildThemePack({ theme: theme.theme, name: theme.theme.name, description: theme.theme.description, author: theme.theme.author })
    return pack.ok ? { ok: true, pack: pack.pack } : { ok: false, error: pack.errors[0] || 'The theme is not valid.' }
  }
  return { ok: false, error: 'That file is not a Banksia theme or theme pack.' }
}

/** Fetch a pack (or a plain theme JSON) from an HTTPS URL. */
export async function fetchThemePack (url, { signal } = {}) {
  const value = String(url || '').trim()
  if (!/^https:\/\//i.test(value)) return { ok: false, error: 'Theme packs must use an https URL.' }
  let parsed
  try {
    parsed = new URL(value)
  } catch {
    return { ok: false, error: 'That theme-pack URL is not valid.' }
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    return { ok: false, error: 'That theme-pack URL is not valid.' }
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null
  const abort = () => controller?.abort()
  if (signal) signal.addEventListener('abort', abort, { once: true })
  try {
    const response = await fetch(parsed.toString(), {
      headers: { Accept: 'application/json' },
      signal: controller?.signal
    })
    if (!response.ok) return { ok: false, error: `The theme pack could not be loaded (${response.status}).` }
    const length = Number(response.headers.get('content-length') || 0)
    if (length > MAX_FETCH_BYTES) return { ok: false, error: 'The theme pack is too large.' }
    const body = await response.text()
    if (body.length > MAX_FETCH_BYTES) return { ok: false, error: 'The theme pack is too large.' }
    return parseBody(body)
  } catch (error) {
    if (error?.name === 'AbortError') return { ok: false, error: 'Loading the theme pack timed out.' }
    return { ok: false, error: 'The theme pack could not be loaded. Check CORS and the URL.' }
  } finally {
    if (timer) clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', abort)
  }
}

async function compressCss (css) {
  if (!css) return ''
  if (isEncodedBlogCss(css)) return css.length <= BLOG_MAX_CSS ? css : ''
  const encoded = await encodeBlogCss(css).catch(() => '')
  if (encoded && encoded.length <= BLOG_MAX_CSS) return encoded
  return css.length <= BLOG_MAX_CSS ? css : ''
}

/** Merge a pack into the account's current metadata and build one operation. */
export async function buildThemePackOperation (account, pack) {
  if (!account || !account.name) {
    return { ok: false, operation: null, text: '', settings: null, size: 0, error: 'A Hive account is required.' }
  }
  if (!pack || pack.schema !== 'banksia.io/theme-pack@1') {
    return { ok: false, operation: null, text: '', settings: null, size: 0, error: 'The theme pack is not valid.' }
  }
  let text = account.posting_json_metadata || '{}'
  if (pack.theme) {
    const merged = mergeThemeMetadata(text, pack.theme)
    if (!merged.ok) return { ok: false, operation: null, text: '', settings: null, size: 0, error: merged.error }
    text = merged.text
  }
  let settings = null
  if (pack.blog) {
    const read = readBlogSettings({ ...account, posting_json_metadata: text })
    if (read.error) return { ok: false, operation: null, text: '', settings: null, size: 0, error: read.error }
    const suppliedCss = pack.blog.css !== undefined && pack.blog.css !== ''
      ? await compressCss(pack.blog.css)
      : ''
    if (pack.blog.css && !suppliedCss) {
      return { ok: false, operation: null, text: '', settings: null, size: 0, error: 'The blog CSS is too large and this browser cannot compress it.' }
    }
    const candidate = {
      ...(read.settings || {}),
      ...(pack.blog.settings || {}),
      css: suppliedCss || (read.settings?.css || '')
    }
    const normalized = normalizeBlogSettings(candidate, { account })
    if (!normalized.ok) {
      return { ok: false, operation: null, text: '', settings: null, size: 0, error: normalized.errors[0] || 'The blog settings are not valid.' }
    }
    settings = normalized.settings
    const merged = mergeBlogMetadata(text, settings)
    if (!merged.ok) return { ok: false, operation: null, text: '', settings: null, size: 0, error: merged.error }
    text = merged.text
  }
  if (text.length > MAX_POSTING_METADATA_BYTES) {
    return {
      ok: false,
      operation: null,
      text: '',
      settings,
      size: text.length,
      error: `The merged metadata would be ${text.length} bytes; the safe limit is ${MAX_POSTING_METADATA_BYTES}.`
    }
  }
  return {
    ok: true,
    operation: buildThemeOperation(account, text),
    text,
    settings,
    size: text.length,
    error: ''
  }
}

/** Merge a generated or supplied blog CSS into the current blog settings. */
export async function buildBlogSkinOperation (account, { css = '', settings: patch = {} } = {}) {
  if (!account || !account.name) {
    return { ok: false, operation: null, text: '', settings: null, size: 0, error: 'A Hive account is required.' }
  }
  const read = readBlogSettings(account)
  if (read.error) return { ok: false, operation: null, text: '', settings: null, size: 0, error: read.error }
  const storedCss = css ? await compressCss(css) : (read.settings?.css || '')
  if (css && !storedCss) {
    return { ok: false, operation: null, text: '', settings: null, size: 0, error: 'The blog CSS is too large and this browser cannot compress it.' }
  }
  const candidate = {
    ...(read.settings || {}),
    ...patch,
    css: storedCss
  }
  const normalized = normalizeBlogSettings(candidate, { account })
  if (!normalized.ok) {
    return { ok: false, operation: null, text: '', settings: null, size: 0, error: normalized.errors[0] || 'The blog settings are not valid.' }
  }
  const merged = mergeBlogMetadata(account.posting_json_metadata, normalized.settings)
  if (!merged.ok) return { ok: false, operation: null, text: '', settings: null, size: 0, error: merged.error }
  if (merged.text.length > MAX_POSTING_METADATA_BYTES) {
    return {
      ok: false,
      operation: null,
      text: '',
      settings: normalized.settings,
      size: merged.text.length,
      error: `The merged metadata would be ${merged.text.length} bytes; the safe limit is ${MAX_POSTING_METADATA_BYTES}.`
    }
  }
  return {
    ok: true,
    operation: buildThemeOperation(account, merged.text),
    text: merged.text,
    settings: normalized.settings,
    size: merged.text.length,
    error: ''
  }
}

export function packSize (pack) {
  return themePackBytes(pack)
}
