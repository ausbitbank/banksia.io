import { describe, expect, it } from 'vitest'
import { buildThemePack, parseThemePack, validateThemePack, THEME_PACK_SCHEMA } from '../../src/themes/pack'
import { buildThemePackOperation, buildBlogSkinOperation } from '../../src/services/themePack'
import { generateBlogSkinCss, generatedBlogSettings } from '../../src/themes/blogSkin'
import { getTheme } from '../../src/themes/registry'
import { normalizeBlogSettings, sanitizeBlogCss } from '../../src/services/blog/blogSettings'
import { THEME_SCHEMA } from '../../src/themes/schema'

function profileTheme () {
  const base = getTheme('neon-tide')
  return {
    schema: THEME_SCHEMA,
    scope: 'profile',
    id: 'pack-skin',
    name: 'Pack skin',
    mood: 'A pack',
    description: 'A portable skin.',
    author: 'alice',
    designer: 'banksia-io',
    version: '1.0.0',
    license: 'CC BY 4.0',
    remixedFrom: null,
    tags: ['dark', 'pack'],
    mode: 'dark',
    tokens: { ...base.tokens },
    type: { ...base.type },
    shape: { ...base.shape },
    effects: { texture: 'damask', motion: 'subtle', ambient: 'drift' },
    profile: {
      background: 'topography',
      avatarFrame: 'orbit',
      nameplate: 'gradient',
      card: 'glass',
      status: { text: 'A pack', icon: 'spark' },
      circle: [],
      post: 'both',
      atmosphere: { source: 'none', treatment: 'none', intensity: 'medium', focus: 'top right' },
      visual: { link: 'glow', button: 'pill', chip: 'stamp', divider: 'wave', image: 'polaroid', gradient: 'diagonal' },
      links: [{ label: 'Website', href: 'https://example.com', icon: 'public' }],
      banner: null
    }
  }
}

function account () {
  return {
    name: 'alice',
    posting_json_metadata: JSON.stringify({
      profile: { name: 'Alice', about: 'Writer.' },
      'banksia.io': {
        blog: { version: 1, claimed: true, title: 'Alice', description: 'Old', theme: 'paper', mode: 'light', width: 'narrow', hero: 'minimal' }
      }
    }),
    json_metadata: ''
  }
}

describe('theme packs', () => {
  it('validates a complete theme + blog pack', () => {
    const css = generateBlogSkinCss(profileTheme())
    const result = buildThemePack({
      theme: profileTheme(),
      blog: { settings: { version: 1, claimed: true, title: 'Alice', theme: 'auto' }, css },
      name: 'Pack skin',
      author: 'alice',
      designer: 'banksia-io',
      version: '1.0.0'
    })
    expect(result.ok).toBe(true)
    expect(result.pack.schema).toBe(THEME_PACK_SCHEMA)
    expect(result.pack.theme.profile.post).toBe('both')
    expect(result.pack.blog.css.trim()).toBe(css.trim())
  })

  it('rejects unknown pack fields and a pack with no theme or blog', () => {
    expect(validateThemePack({ schema: THEME_PACK_SCHEMA, theme: profileTheme(), surprise: true }).ok).toBe(false)
    expect(validateThemePack({ schema: THEME_PACK_SCHEMA }).ok).toBe(false)
    expect(parseThemePack('{').ok).toBe(false)
  })

  it('merges a pack into one posting-authority operation and preserves unrelated metadata', async () => {
    const pack = buildThemePack({
      theme: profileTheme(),
      blog: {
        settings: { version: 1, claimed: true, title: 'Alice writes', theme: 'auto', mode: 'dark', width: 'wide', hero: 'cover', heroFocus: 'top' },
        css: '.blog-shell{background:#111}'
      },
      name: 'Pack skin',
      author: 'alice'
    }).pack
    const result = await buildThemePackOperation(account(), pack)
    expect(result.ok).toBe(true)
    expect(result.operation[0]).toBe('account_update2')
    expect(result.operation[1].json_metadata).toBe('')
    expect(result.operation[1].posting_json_metadata).not.toContain('"posts"')
    const value = JSON.parse(result.operation[1].posting_json_metadata)
    expect(value.profile).toMatchObject({ name: 'Alice', about: 'Writer.' })
    expect(value['banksia.io'].theme.id).toBe('pack-skin')
    expect(value['banksia.io'].blog.title).toBe('Alice writes')
    expect(value['banksia.io'].blog.css.startsWith('gz:')).toBe(true)
  })

  it('publishes a blog-only pack without inventing a profile theme', async () => {
    const pack = buildThemePack({
      blog: {
        settings: { version: 1, claimed: true, title: 'Blog only', theme: 'auto', mode: 'light', width: 'wide', hero: 'cover' },
        css: '.blog-shell{background:#fafafa}'
      },
      name: 'Blog only',
      author: 'alice'
    }).pack
    const result = await buildThemePackOperation(account(), pack)
    expect(result.ok).toBe(true)
    const value = JSON.parse(result.operation[1].posting_json_metadata)
    expect(value['banksia.io'].theme).toBeUndefined()
    expect(value['banksia.io'].blog.title).toBe('Blog only')
    expect(value['banksia.io'].blog.css.startsWith('gz:')).toBe(true)
  })

  it('generates a valid, bounded blog stylesheet from the same theme', () => {
    const css = generateBlogSkinCss(profileTheme())
    expect(css).toContain('--skin-radius-card')
    expect(css).toContain('var(--c-primary)')
    expect(css).not.toContain('@import')
    expect(css.length).toBeLessThan(48000)
    expect(sanitizeBlogCss(css, { max: 48000 })).toBe(css)
    const settings = generatedBlogSettings(profileTheme(), { width: 'narrow' }, { hero: 'minimal' })
    expect(settings).toMatchObject({ theme: 'auto', mode: 'dark', width: 'narrow', hero: 'minimal', heroFocus: 'center' })
    const normalized = normalizeBlogSettings({ version: 1, claimed: true, title: 'x', ...settings }, { account: account() })
    expect(normalized.ok).toBe(true)
  })

  it('keeps the existing blog settings when only a generated skin is applied', async () => {
    const result = await buildBlogSkinOperation(account(), {
      settings: { theme: 'auto', mode: 'dark', width: 'wide', hero: 'cover' },
      css: '.blog-shell{background:#111}'
    })
    expect(result.ok).toBe(true)
    const value = JSON.parse(result.text)
    expect(value['banksia.io'].blog.title).toBe('Alice')
    expect(value['banksia.io'].blog.mode).toBe('dark')
    expect(value['banksia.io'].blog.css.startsWith('gz:')).toBe(true)
  })
})
