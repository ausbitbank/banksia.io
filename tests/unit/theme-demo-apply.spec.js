import { describe, expect, it } from 'vitest'
import { buildDemoLookPack, DEMO_BLOG_STYLE_KEYS } from '../../src/services/themeDemoApply'
import { buildThemePackOperation } from '../../src/services/themePack'
import { buildThemePack } from '../../src/themes/pack'
import { getTheme } from '../../src/themes/registry'
import { THEME_SCHEMA } from '../../src/themes/schema'
import { demoPackUrl, THEME_DEMOS } from '../../src/data/themeDemos'

function demoTheme (author = 'holozing') {
  const base = getTheme('neon-tide')
  return {
    schema: THEME_SCHEMA,
    scope: 'profile',
    id: 'demo-skin',
    name: 'Demo skin',
    mood: 'A hosted demo',
    description: 'A complete demo look.',
    author,
    designer: 'banksia-io',
    version: '1.0.0',
    license: 'Demo',
    remixedFrom: null,
    tags: ['dark', 'demo'],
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
      status: { text: 'Demo status text', icon: 'spark' },
      circle: ['demo-account'],
      post: 'both',
      atmosphere: { source: 'none', treatment: 'none', intensity: 'medium', focus: 'top right' },
      visual: { link: 'glow', button: 'pill', chip: 'stamp', divider: 'wave', image: 'polaroid', gradient: 'diagonal' },
      links: [],
      banner: null
    }
  }
}

const DEMO_BLOG = {
  version: 1,
  claimed: true,
  title: 'HoloZing',
  description: 'A game blog owned by the demo account.',
  theme: 'auto',
  mode: 'dark',
  accent: '#63e6ff',
  layout: 'grid',
  width: 'wide',
  typography: 'serif',
  hero: 'cover',
  heroFocus: 'center',
  showTags: true,
  showReadingTime: false,
  nav: [{ label: 'Game', href: 'https://holozing.com/' }],
  blocks: [{ type: 'hero', visible: true }, { type: 'archive', visible: true }],
  logo: 'https://files.banksia.io/demos/holozing/assets/logo.png',
  heroImage: 'https://files.banksia.io/demos/holozing/assets/hero.png',
  favicon: 'https://files.banksia.io/demos/holozing/assets/favicon.png',
  pinned: ['demo-permlink'],
  shop: { enabled: true, title: 'Demo shop' },
  newsletter: { enabled: true },
  customDomain: 'holozing.banksia.io',
  directory: true,
  showPayout: true,
  showComments: false
}

function demoPack ({ theme = demoTheme(), blog = DEMO_BLOG } = {}) {
  return buildThemePack({
    theme,
    blog: blog ? { settings: blog, css: '.blog-shell{background:#111}' } : null,
    name: 'Holo Warden',
    author: 'holozing'
  }).pack
}

function account () {
  return {
    name: 'alice',
    posting_json_metadata: JSON.stringify({
      profile: { name: 'Alice', about: 'Writer.', profile_image: 'https://images.hive.blog/u/alice/avatar' },
      'banksia.io': {
        blog: {
          version: 1,
          claimed: false,
          title: 'Alice writes',
          description: 'Alice has a blog.',
          theme: 'paper',
          mode: 'light',
          width: 'narrow',
          nav: [{ label: 'Home', href: 'https://alice.blog/' }],
          logo: 'https://alice.blog/logo.png',
          heroImage: 'https://alice.blog/hero.png',
          pinned: ['alice-post'],
          customDomain: 'alice.blog',
          css: '.blog-shell{background:#fafafa}'
        }
      }
    }),
    json_metadata: ''
  }
}

describe('demo look application', () => {
  it('keeps only the visual blog fields and re-attributes the profile skin', () => {
    const result = buildDemoLookPack(demoPack(), { username: 'alice' })

    expect(result.ok).toBe(true)
    expect(result.theme).toMatchObject({
      author: 'alice',
      scope: 'profile',
      remixedFrom: 'holozing'
    })
    expect(Object.keys(result.blog.settings).sort()).toEqual([...DEMO_BLOG_STYLE_KEYS].sort())
    expect(result.blog.settings).toMatchObject({
      mode: 'dark',
      accent: '#63e6ff',
      layout: 'grid',
      width: 'wide',
      typography: 'serif',
      hero: 'cover',
      heroFocus: 'center',
      showTags: true,
      showReadingTime: false
    })
    expect(result.blog.css).toBe('.blog-shell{background:#111}')
    for (const key of ['title', 'description', 'nav', 'logo', 'heroImage', 'pinned', 'claimed', 'customDomain', 'showPayout']) {
      expect(result.blog.settings[key]).toBeUndefined()
    }
  })

  it('applies a blog-only demo without inventing a profile skin', () => {
    const pack = demoPack({ theme: null })
    const blogOnly = buildDemoLookPack(pack, { username: 'alice', applyProfile: false })
    expect(blogOnly.ok).toBe(true)
    expect(blogOnly.pack.theme).toBeNull()
    expect(blogOnly.blog.settings.theme).toBe('auto')

    const missingProfile = buildDemoLookPack(pack, { username: 'alice', applyProfile: true })
    expect(missingProfile.ok).toBe(false)
    expect(missingProfile.error).toContain('blog look')
  })

  it('can apply just the profile skin', () => {
    const result = buildDemoLookPack(demoPack(), { username: 'alice', applyBlog: false })
    expect(result.ok).toBe(true)
    expect(result.pack.blog).toBeNull()
    expect(result.pack.theme.author).toBe('alice')
  })

  it('requires a signed-in account and at least one target', () => {
    expect(buildDemoLookPack(demoPack(), { username: '' }).ok).toBe(false)
    expect(buildDemoLookPack(demoPack(), { username: 'alice', applyProfile: false, applyBlog: false }).ok).toBe(false)
    expect(buildDemoLookPack(null, { username: 'alice' }).ok).toBe(false)
  })

  it('merges the look into the account without copying the demo blog identity', async () => {
    const look = buildDemoLookPack(demoPack(), { username: 'alice' })
    const result = await buildThemePackOperation(account(), look.pack)

    expect(result.ok).toBe(true)
    const value = JSON.parse(result.operation[1].posting_json_metadata)
    expect(value.profile).toMatchObject({ name: 'Alice', about: 'Writer.' })
    expect(value['banksia.io'].theme).toMatchObject({ author: 'alice', remixedFrom: 'holozing', id: 'demo-skin' })
    expect(value['banksia.io'].blog).toMatchObject({
      claimed: false,
      title: 'Alice writes',
      description: 'Alice has a blog.',
      mode: 'dark',
      layout: 'grid',
      width: 'wide',
      typography: 'serif',
      hero: 'cover',
      heroFocus: 'center',
      showTags: true,
      showReadingTime: false,
      nav: [{ label: 'Home', href: 'https://alice.blog/' }],
      logo: 'https://alice.blog/logo.png',
      heroImage: 'https://alice.blog/hero.png',
      pinned: ['alice-post'],
      customDomain: 'alice.blog'
    })
    expect(value['banksia.io'].blog.css.startsWith('gz:')).toBe(true)
    expect(value['banksia.io'].blog.blocks).toMatchObject(DEMO_BLOG.blocks)
  })

  it('exposes an in-app pack URL and profile/blog availability for every demo', () => {
    expect(demoPackUrl('holozing')).toBe('https://files.banksia.io/demos/holozing/holozing.pack.json')
    const blogOnly = THEME_DEMOS.find(demo => demo.account === 'banksia-demo')
    expect(blogOnly).toMatchObject({ profile: false, blog: true })
    const full = THEME_DEMOS.find(demo => demo.account === 'holozing')
    expect(full).toMatchObject({ profile: true, blog: true })
  })
})
