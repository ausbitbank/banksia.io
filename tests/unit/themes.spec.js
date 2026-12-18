import { describe, expect, it } from 'vitest'
import { contrast, ensureContrast, hslToHex, mix, parseHex } from '../../src/themes/color'
import { THEMES, getTheme, DEFAULT_THEME_ID } from '../../src/themes/registry'
import { highContrastTokens, shapeVarsFor, tokensFor } from '../../src/themes/tokens'
import { backdropForTheme, backdropUrlForTheme, isKnownBackdrop } from '../../src/themes/backdrops'
import {
  MAX_THEME_BYTES,
  THEME_SCHEMA,
  isHttpsImageUrl,
  isSafeImageUrl,
  parseTheme,
  validateTheme
} from '../../src/themes/schema'
import {
  THEME_NAMESPACE,
  buildThemeOperation,
  mergeThemeMetadata,
  readAccountTheme,
  removeThemeMetadata,
  themeFromPostingMetadata
} from '../../src/themes/account'
import { PROFILE_METADATA_VERSION } from '../../src/services/account/accountMetadata'

function profileTheme (overrides = {}) {
  const base = getTheme('neon-tide')
  return {
    schema: THEME_SCHEMA,
    scope: 'profile',
    id: 'alice-skin',
    name: 'Alice skin',
    mood: 'A test skin',
    description: 'A theme used by the unit tests.',
    author: 'alice',
    remixedFrom: null,
    tags: ['dark', 'test'],
    mode: 'dark',
    tokens: { ...base.tokens },
    type: { ...base.type },
    shape: { ...base.shape },
    effects: { ...base.effects },
    profile: {
      background: 'mesh',
      avatarFrame: 'ring',
      nameplate: 'gradient',
      card: 'glass',
      ticker: 'Hello Hive',
      stickers: ['hex', 'star'],
      banner: null
    },
    ...overrides
  }
}

describe('theme colour maths', () => {
  it('parses hex and mixes colours', () => {
    expect(parseHex('#fff')).toEqual({ r: 255, g: 255, b: 255 })
    expect(parseHex('#123456')).toEqual({ r: 18, g: 52, b: 86 })
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
  })

  it('measures contrast and can repair a failing pair', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 0)
    expect(contrast('#777777', '#777777')).toBe(1)
    expect(contrast(ensureContrast('#777777', '#777777', 4.5), '#777777')).toBeGreaterThanOrEqual(4.5)
  })

  it('generates deterministic HSL hex values', () => {
    expect(hslToHex(0, 100, 50)).toBe('#ff0000')
    expect(hslToHex(120, 100, 50)).toBe('#00ff00')
  })
})

describe('built-in themes', () => {
  it('ships Hive Dark as the default', () => {
    expect(DEFAULT_THEME_ID).toBe('hive-dark')
    expect(getTheme('not-a-theme').id).toBe('hive-dark')
  })

  it('ships seasonal site themes for Christmas and other year-end celebrations', () => {
    const seasonal = [
      ['evergreen-noel', 'christmas', 'dark', 'pine-forest'],
      ['festival-of-lights', 'hanukkah', 'dark', 'candle-lights'],
      ['kinara-harvest', 'kwanzaa', 'light', 'harvest-table'],
      ['winter-solstice', 'solstice', 'dark', 'ember-solstice'],
      ['midnight-countdown', 'new-year', 'dark', 'midnight-fireworks']
    ]
    for (const [id, celebration, mode, backdrop] of seasonal) {
      const theme = getTheme(id)
      expect(theme.id, id).toBe(id)
      expect(theme.scope, id).toBe('site')
      expect(theme.mode, id).toBe(mode)
      expect(theme.tags, id).toEqual(expect.arrayContaining(['seasonal', celebration]))
      expect(theme.description, id).toBeTruthy()
      expect(theme.tokens.primary, id).toMatch(/^#[0-9a-f]{6}$/i)
      expect(theme.effects.backdrop, id).toBe(backdrop)
      expect(isKnownBackdrop(backdrop), id).toBe(true)
      expect(backdropForTheme(theme), id).toMatchObject({
        id: backdrop,
        url: `/statics/backdrops/${backdrop}.svg`
      })
      expect(backdropUrlForTheme(theme), id).toBe(`/statics/backdrops/${backdrop}.svg`)
      expect(backdropForTheme(theme, { highContrast: true }), id).toBeNull()
    }
  })

  it('keeps body and muted text at AA contrast in every theme', () => {
    for (const theme of THEMES) {
      expect(contrast(theme.tokens.text, theme.tokens.surface), theme.id).toBeGreaterThanOrEqual(4.5)
      expect(contrast(theme.tokens.muted, theme.tokens.surface), theme.id).toBeGreaterThanOrEqual(4.5)
      const tokens = tokensFor(theme)
      expect(tokens['--c-bg'], theme.id).toBeTruthy()
      expect(tokens['--c-text'], theme.id).toBeTruthy()
      expect(tokens['--c-link'], theme.id).toBeTruthy()
      expect(tokens['--c-border-subtle'], theme.id).toBeTruthy()
    }
  })

  it('keeps the soft status colours legible when used as text', () => {
    for (const theme of THEMES) {
      const tokens = tokensFor(theme)
      for (const key of ['--c-positive-soft', '--c-negative-soft', '--c-warning-soft']) {
        expect(contrast(tokens[key], tokens['--c-surface']), theme.id + ' ' + key)
          .toBeGreaterThanOrEqual(4.5)
        expect(contrast(tokens[key], tokens['--c-surface-3']), theme.id + ' ' + key + ' on card')
          .toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('keeps derived subtle and faint text at AA contrast against the surface', () => {
    for (const theme of THEMES) {
      const tokens = tokensFor(theme)
      expect(contrast(tokens['--c-text-subtle'], tokens['--c-surface']), theme.id + ' subtle')
        .toBeGreaterThanOrEqual(4.5)
      expect(contrast(tokens['--c-text-faint'], tokens['--c-surface']), theme.id + ' faint')
        .toBeGreaterThanOrEqual(4.5)
    }
  })

  it('applies a high-contrast override without mutating the theme', () => {
    const theme = getTheme('honeycomb')
    const normal = tokensFor(theme)
    const high = tokensFor(theme, { highContrast: true })
    expect(high['--c-bg']).not.toBe(normal['--c-bg'])
    expect(high['--c-text']).toBe('#ffffff')
    expect(highContrastTokens('light')['--c-bg']).toBe('#ffffff')
  })

  it('turns shape enums into scoped geometry tokens', () => {
    expect(shapeVarsFor({ shape: { radius: 'sharp', border: 'none', shadow: 'none' } })).toMatchObject({
      '--skin-radius-card': '0px',
      '--skin-border-width': '0px',
      '--skin-card-shadow': 'none'
    })
    expect(shapeVarsFor({ shape: { radius: 'pill', border: 'double', shadow: 'glow' } })).toMatchObject({
      '--skin-radius-card': '999px',
      '--skin-border-width': '3px',
      '--skin-border-style': 'double'
    })
    expect(shapeVarsFor({ shape: { radius: 'pill', border: 'double', shadow: 'glow' } })['--skin-card-shadow']).toContain('var(--skin-primary')
  })
})

describe('theme schema', () => {
  it('accepts a valid profile theme and migrates the legacy ticker', () => {
    const result = validateTheme(profileTheme(), { requireProfile: true })
    expect(result.ok).toBe(true)
    expect(result.theme.profile.ticker).toBeUndefined()
    expect(result.theme.profile.status).toEqual({ text: 'Hello Hive', icon: 'none' })
    expect(result.legacy.ticker).toBe(true)
  })

  it('accepts a static status line with a closed icon enum', () => {
    const input = profileTheme()
    input.profile.status = { text: 'Building a Hive dashboard', icon: 'hammer' }
    const result = validateTheme(input)
    expect(result.ok).toBe(true)
    expect(result.theme.profile.status).toEqual({ text: 'Building a Hive dashboard', icon: 'hammer' })

    const badIcon = profileTheme()
    badIcon.profile.status = { text: 'Hi', icon: 'rocket' }
    expect(validateTheme(badIcon).ok).toBe(false)
  })

  it('rejects HTML, URLs and overlong status text', () => {
    for (const text of ['<b>Hello</b>', 'Visit https://example.com', 'x'.repeat(81)]) {
      const input = profileTheme()
      input.profile.status = { text, icon: 'none' }
      expect(validateTheme(input).ok, text).toBe(false)
    }
  })

  it('accepts legacy stickers but never returns or renders them', () => {
    const input = profileTheme()
    input.profile.stickers = ['hex', 'star']
    const result = validateTheme(input)
    expect(result.ok).toBe(true)
    expect(result.theme.profile.stickers).toBeUndefined()
    expect(result.legacy.stickers).toBe(true)
    expect(result.warnings.join(' ')).toContain('Legacy stickers')
  })

  it('validates and dedupes the Hive Circle', () => {
    const input = profileTheme()
    input.profile.circle = ['alice', 'bob', 'alice', 'carol', 'dave', 'erin', 'frank', 'grace']
    expect(validateTheme(input).ok).toBe(false)

    const valid = profileTheme()
    valid.profile.circle = ['alice', 'bob', 'alice', 'carol']
    const result = validateTheme(valid)
    expect(result.ok).toBe(true)
    expect(result.theme.profile.circle).toEqual(['alice', 'bob', 'carol'])

    const invalid = profileTheme()
    invalid.profile.circle = ['A', 'not a name', 'alice']
    expect(validateTheme(invalid).ok).toBe(false)
  })

  it('validates unique badge selections and the level switch', () => {
    const input = profileTheme()
    input.profile.badges = {
      showLevel: true,
      selected: [
        { source: 'peakd', id: 'badge-069069' },
        { source: 'hivebuzz', id: 'first-post' },
        { source: 'peakd', id: 'badge-069069' }
      ]
    }
    const result = validateTheme(input)
    expect(result.ok).toBe(true)
    expect(result.theme.profile.badges.selected).toEqual([
      { source: 'peakd', id: 'badge-069069' },
      { source: 'hivebuzz', id: 'first-post' }
    ])
    expect(result.theme.profile.badges.showLevel).toBe(true)

    const tooMany = profileTheme()
    tooMany.profile.badges = {
      selected: Array.from({ length: 7 }, (_, index) => ({ source: 'peakd', id: 'badge-00000' + index }))
    }
    expect(validateTheme(tooMany).ok).toBe(false)

    const badSource = profileTheme()
    badSource.profile.badges = { selected: [{ source: 'self', id: 'verified' }] }
    expect(validateTheme(badSource).ok).toBe(false)
  })

  it('restricts banner images to known HTTPS image hosts', () => {
    expect(isSafeImageUrl('https://images.hive.blog/0x0/https://example.com/a.png')).toBe(true)
    expect(isSafeImageUrl('https://files.peakd.com/file/a.png')).toBe(true)
    expect(isSafeImageUrl('https://evil.example/a.png')).toBe(false)
    expect(isSafeImageUrl('http://images.hive.blog/a.png')).toBe(false)

    const input = profileTheme()
    input.profile.banner = { layout: 'mosaic', images: ['https://evil.example/a.png'] }
    expect(validateTheme(input).ok).toBe(false)

    expect(isSafeImageUrl('https://files.banksia.io/demos/a/hero.jpg')).toBe(true)
    expect(isSafeImageUrl('https://steemitimages.com/DQm/cover.png')).toBe(true)
    expect(isHttpsImageUrl('https://files.banksia.io/demos/a/hero.jpg')).toBe(true)
    expect(isHttpsImageUrl('https://example.com/own-cover.png')).toBe(true)
    expect(isHttpsImageUrl('http://example.com/own-cover.png')).toBe(false)
    expect(isHttpsImageUrl('https://user:pass@example.com/a.png')).toBe(false)
  })

  it('validates atmosphere and visual enums', () => {
    const input = profileTheme()
    input.profile.atmosphere = { source: 'collage', treatment: 'duotone', intensity: 'strong' }
    input.profile.visual = { link: 'glow', button: 'pill', chip: 'stamp', divider: 'hex', image: 'rounded', gradient: 'diagonal' }
    input.profile.banner = { layout: 'mosaic', images: ['https://images.hive.blog/0x0/a.png'] }
    const result = validateTheme(input)
    expect(result.ok).toBe(true)
    expect(result.theme.profile.atmosphere).toEqual({ source: 'collage', treatment: 'duotone', intensity: 'strong', focus: 'center' })
    expect(result.theme.profile.visual.link).toBe('glow')

    const bad = profileTheme()
    bad.profile.visual = { link: 'javascript' }
    expect(validateTheme(bad).ok).toBe(false)
    const badAtmosphere = profileTheme()
    badAtmosphere.profile.atmosphere = { source: 'video', treatment: 'css', intensity: 'wild' }
    expect(validateTheme(badAtmosphere).ok).toBe(false)
  })

  it('validates light and dark variants independently', () => {
    const input = profileTheme()
    const light = Object.fromEntries(Object.entries(getTheme('hive-light').tokens))
    const dark = Object.fromEntries(Object.entries(getTheme('hive-dark').tokens))
    input.variants = { light: { tokens: light }, dark: { tokens: dark } }
    const result = validateTheme(input)
    expect(result.ok).toBe(true)
    expect(result.theme.variants.light.tokens.surface).toBe(light.surface)

    const broken = profileTheme()
    broken.variants = { light: { tokens: { ...light, text: light.surface } } }
    expect(validateTheme(broken).ok).toBe(false)
    expect(validateTheme(broken).errors.join(' ')).toContain('variants.light.tokens.text')
  })

  it('resolves a variant by viewer mode and falls back to the base palette', () => {
    const input = profileTheme()
    const light = { ...getTheme('hive-light').tokens }
    input.variants = { light: { tokens: light } }
    const result = validateTheme(input)
    expect(tokensFor(result.theme, { mode: 'light' })['--c-bg']).toBe(light.bg)
    expect(tokensFor(result.theme, { mode: 'dark' })['--c-bg']).toBe(result.theme.tokens.bg)
    expect(tokensFor(result.theme)['--c-bg']).toBe(result.theme.tokens.bg)
  })

  it('validates the latest, pinned or combined post module', () => {
    for (const value of ['latest', 'pinned', 'both', 'none']) {
      const input = profileTheme()
      input.profile.post = value
      expect(validateTheme(input).theme.profile.post).toBe(value)
    }
    const input = profileTheme()
    input.profile.post = 'random'
    expect(validateTheme(input).ok).toBe(false)
  })

  it('validates a bounded set of https profile links', () => {
    const input = profileTheme()
    input.profile.links = [
      { label: 'Website', href: 'https://example.com', icon: 'public' },
      { label: 'Code', href: 'https://github.com/alice', icon: 'code' },
      { label: 'Website duplicate', href: 'https://example.com', icon: 'link' }
    ]
    const result = validateTheme(input)
    expect(result.ok).toBe(true)
    expect(result.theme.profile.links).toEqual([
      { label: 'Website', href: 'https://example.com', icon: 'public' },
      { label: 'Code', href: 'https://github.com/alice', icon: 'code' }
    ])

    const insecure = profileTheme()
    insecure.profile.links = [{ label: 'Bad', href: 'http://example.com', icon: 'link' }]
    expect(validateTheme(insecure).ok).toBe(false)

    const tooMany = profileTheme()
    tooMany.profile.links = Array.from({ length: 6 }, (_, index) => ({ label: 'Link ' + index, href: 'https://example.com/' + index, icon: 'link' }))
    expect(validateTheme(tooMany).ok).toBe(false)
  })

  it('accepts designer credit, version and license without changing old themes', () => {
    const input = profileTheme({ designer: 'banksia-io', version: '1.0.0', license: 'CC BY 4.0' })
    const result = validateTheme(input)
    expect(result.ok).toBe(true)
    expect(result.theme.designer).toBe('banksia-io')
    expect(result.theme.version).toBe('1.0.0')
    expect(result.theme.license).toBe('CC BY 4.0')

    const old = validateTheme(profileTheme())
    expect(old.ok).toBe(true)
    expect(old.theme.designer).toBe('')
    expect(old.theme.version).toBe('')
    expect(old.theme.license).toBe('')
  })

  it('accepts the curated font and texture values', () => {
    const input = profileTheme()
    input.type.body = 'editorial'
    input.type.display = 'clean'
    input.effects.texture = 'damask'
    input.effects.backdrop = 'pine-forest'
    input.profile.background = 'topography'
    const result = validateTheme(input)
    expect(result.ok).toBe(true)
    expect(result.theme.type.body).toBe('editorial')
    expect(result.theme.type.display).toBe('clean')
    expect(result.theme.effects.texture).toBe('damask')
    expect(result.theme.effects.backdrop).toBe('pine-forest')
    expect(result.theme.profile.background).toBe('topography')

    const bad = profileTheme()
    bad.effects.backdrop = 'https://example.com/tracker.svg'
    expect(validateTheme(bad).ok).toBe(false)
  })

  it('normalises and preserves the atmosphere focal point', () => {
    const input = profileTheme()
    input.profile.atmosphere = { source: 'cover', treatment: 'gradient', intensity: 'medium', focus: 'top right' }
    const result = validateTheme(input)
    expect(result.ok).toBe(true)
    expect(result.theme.profile.atmosphere.focus).toBe('top right')

    const bad = profileTheme()
    bad.profile.atmosphere = { focus: 'diagonal' }
    expect(validateTheme(bad).ok).toBe(false)
  })

  it('rejects a site-scoped theme as an account skin', () => {
    const input = profileTheme({ scope: 'site' })
    const result = validateTheme(input, { requireProfile: true })
    expect(result.ok).toBe(false)
    expect(result.errors.join(' ')).toContain('scope must be "profile"')
  })

  it('rejects unknown keys instead of silently dropping them', () => {
    const input = profileTheme()
    input.tokens.backgroundImage = 'url(https://evil.example/pixel)'
    const result = validateTheme(input)
    expect(result.ok).toBe(false)
    expect(result.errors.join(' ')).toContain('not a recognised theme field')
  })

  it('rejects CSS injection values and non-hex colours', () => {
    for (const value of [
      '#fff; background:url(https://evil.example/pixel)',
      'url(javascript:alert(1))',
      'var(--q-primary)',
      'red',
      'rgb(1,2,3)',
      '#12345'
    ]) {
      const input = profileTheme()
      input.tokens.primary = value
      expect(validateTheme(input).ok, value).toBe(false)
    }
  })

  it('rejects prototype keys and oversized or deeply nested input', () => {
    const proto = profileTheme()
    Object.defineProperty(proto, '__proto__', { value: { polluted: true }, enumerable: true })
    expect(validateTheme(proto).ok).toBe(false)

    const huge = profileTheme({ description: 'x'.repeat(MAX_THEME_BYTES) })
    expect(validateTheme(huge).ok).toBe(false)

    const deep = profileTheme()
    deep.profile.banner = { layout: 'mosaic', images: [], extra: { a: { b: { c: { d: 1 } } } } }
    expect(validateTheme(deep).ok).toBe(false)
  })

  it('rejects low-contrast text and unsafe media', () => {
    const low = profileTheme()
    low.tokens.text = low.tokens.surface
    expect(validateTheme(low).ok).toBe(false)

    const media = profileTheme()
    media.profile.banner = { layout: 'mosaic', images: ['http://evil.example/a.png'] }
    expect(validateTheme(media).ok).toBe(false)

    const stickers = profileTheme()
    stickers.profile.stickers = ['hex', 'hex', 'hex', 'hex', 'hex', 'hex', 'hex']
    expect(validateTheme(stickers).ok).toBe(false)
  })

  it('rejects HTML in the ticker and bidi control characters in display strings', () => {
    const ticker = profileTheme()
    ticker.profile.ticker = '<script>alert(1)</script>'
    const result = validateTheme(ticker)
    expect(result.ok).toBe(false)

    const bidi = profileTheme({ name: 'safe\u202eevil' })
    expect(validateTheme(bidi).ok).toBe(false)
  })

  it('parses valid JSON without throwing on malformed input', () => {
    expect(parseTheme('{').ok).toBe(false)
    expect(parseTheme(JSON.stringify(profileTheme())).ok).toBe(true)
  })
})

describe('account theme metadata', () => {
  it('reads a theme from the namespaced top-level key', () => {
    const raw = JSON.stringify({
      profile: { name: 'Alice' },
      [THEME_NAMESPACE]: { theme: profileTheme() }
    })
    const result = themeFromPostingMetadata(raw)
    expect(result.theme.name).toBe('Alice skin')
  })

  it('ignores malformed metadata and invalid themes', () => {
    expect(themeFromPostingMetadata('{').theme).toBeNull()
    expect(themeFromPostingMetadata(JSON.stringify({ profile: {} })).theme).toBeNull()
    expect(themeFromPostingMetadata(JSON.stringify({ [THEME_NAMESPACE]: { theme: { schema: 'nope' } } })).theme).toBeNull()
  })

  it('preserves unrelated profile metadata when merging', () => {
    const raw = JSON.stringify({
      profile: { name: 'Alice', about: 'Hello' },
      custom: { keep: true }
    })
    const merged = mergeThemeMetadata(raw, profileTheme())
    expect(merged.ok).toBe(true)
    const value = JSON.parse(merged.text)
    expect(value.profile).toEqual({ name: 'Alice', about: 'Hello' })
    expect(value.custom).toEqual({ keep: true })
    expect(value[THEME_NAMESPACE].theme.name).toBe('Alice skin')
  })

  it('removes only the theme key when unpublishing', () => {
    const raw = JSON.stringify({
      profile: { name: 'Alice' },
      [THEME_NAMESPACE]: { theme: profileTheme(), other: true }
    })
    const removed = removeThemeMetadata(raw)
    const value = JSON.parse(removed.text)
    expect(value[THEME_NAMESPACE]).toEqual({ other: true })
    expect(value.profile.name).toBe('Alice')
  })

  it('refuses to merge over malformed metadata', () => {
    expect(mergeThemeMetadata('{', profileTheme()).ok).toBe(false)
  })

  it('builds a posting-only account_update2 with empty legacy metadata', () => {
    const account = { name: 'alice', json_metadata: '{"legacy":true}' }
    const operation = buildThemeOperation(account, '{"profile":{}}')
    expect(operation[0]).toBe('account_update2')
    expect(operation[1]).toMatchObject({
      account: 'alice',
      // Empty means "leave unchanged"; sending the old value back would
      // escalate the operation to active authority.
      json_metadata: '',
      posting_json_metadata: '{"profile":{}}'
    })
    expect(operation[1].extensions).toEqual([])
    expect(operation[1].owner).toBeUndefined()
    expect(operation[1].active).toBeUndefined()
    expect(operation[1].posting).toBeUndefined()
    expect(operation[1].memo_key).toBeUndefined()
  })

  it('adds the profile version when publishing metadata with profile fields', () => {
    const operation = buildThemeOperation({ name: 'alice' }, '{"profile":{"name":"Alice"}}')
    expect(JSON.parse(operation[1].posting_json_metadata).profile).toEqual({
      name: 'Alice',
      version: PROFILE_METADATA_VERSION
    })
  })

  it('returns a safe empty result for a missing account', () => {
    expect(readAccountTheme(null).theme).toBeNull()
  })
})
