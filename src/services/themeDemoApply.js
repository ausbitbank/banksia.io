// Applying a hosted demo look to the signed-in account.
//
// A demo pack is a complete published design, including the demo author's
// blog identity and profile content. Applying it must copy the look only:
// the profile skin is re-attributed to the signed-in account and the blog
// half keeps just the visual settings and stylesheet.

import { buildThemePack } from '../themes/pack'

const THEME_PACK_SCHEMA = 'banksia.io/theme-pack@1'

// Blog fields a demo is allowed to contribute. Everything else (title,
// description, nav, logo, hero image, pinned posts, shop, membership, custom
// domain and so on) stays exactly as the signed-in account had it.
export const DEMO_BLOG_STYLE_KEYS = [
  'theme',
  'mode',
  'accent',
  'layout',
  'width',
  'typography',
  'hero',
  'heroFocus',
  'showTags',
  'showReadingTime',
  'blocks'
]

function clone (value) {
  if (value === undefined || value === null) return value
  return JSON.parse(JSON.stringify(value))
}

function demoAuthor (pack) {
  return pack?.theme?.author || pack?.author || ''
}

/**
 * Build a style-only pack from a validated demo pack.
 *
 * @param {object} pack Validated `banksia.io/theme-pack@1` object.
 * @param {object} options
 * @param {string} options.username Signed-in Hive account applying the look.
 * @param {boolean} [options.applyProfile=true]
 * @param {boolean} [options.applyBlog=true]
 */
export function buildDemoLookPack (pack, { username = '', applyProfile = true, applyBlog = true } = {}) {
  if (!pack || pack.schema !== THEME_PACK_SCHEMA) {
    return { ok: false, pack: null, theme: null, blog: null, error: 'That demo is not a valid Banksia theme pack.' }
  }
  if (!username) {
    return { ok: false, pack: null, theme: null, blog: null, error: 'Sign in before applying a demo look.' }
  }
  if (!applyProfile && !applyBlog) {
    return { ok: false, pack: null, theme: null, blog: null, error: 'Choose your profile, your blog, or both.' }
  }

  const originalAuthor = demoAuthor(pack)

  let theme = null
  if (applyProfile) {
    if (!pack.theme) {
      return { ok: false, pack: null, theme: null, blog: null, error: 'This demo only includes a blog look.' }
    }
    theme = clone(pack.theme)
    theme.author = username
    theme.scope = 'profile'
    theme.remixedFrom = originalAuthor && originalAuthor !== username
      ? originalAuthor
      : (theme.remixedFrom || null)
  }

  let blog = null
  if (applyBlog) {
    if (!pack.blog) {
      return { ok: false, pack: null, theme: null, blog: null, error: 'This demo only includes a profile skin.' }
    }
    const source = pack.blog.settings || {}
    const settings = {}
    for (const key of DEMO_BLOG_STYLE_KEYS) {
      if (source[key] !== undefined) settings[key] = clone(source[key])
    }
    blog = { settings, css: pack.blog.css || '' }
  }

  const built = buildThemePack({
    theme,
    blog,
    name: pack.name,
    description: pack.description,
    author: pack.author,
    designer: pack.designer,
    version: pack.version,
    license: pack.license,
    createdAt: pack.createdAt,
    changelog: pack.changelog,
    assets: pack.assets,
    previews: pack.previews
  })
  if (!built.ok) {
    return {
      ok: false,
      pack: null,
      theme: null,
      blog: null,
      error: built.errors[0] || 'The demo look could not be prepared.'
    }
  }
  return { ok: true, pack: built.pack, theme, blog, error: '' }
}
