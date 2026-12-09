import { describe, expect, it } from 'vitest'
import {
  buildClaimPatch,
  claimPreviewUrl,
  claimProfile,
  defaultClaimDescription,
  defaultClaimTheme,
  defaultClaimTitle,
  normalizeClaimUsername,
  themeSwatches
} from '../../src/services/claimWizard'
import { BLOG_THEMES } from '../../src/themes/blogThemes'

function account (metadata = {}) {
  return {
    name: 'alice',
    posting_json_metadata: JSON.stringify(metadata),
    json_metadata: ''
  }
}

describe('claim wizard helpers', () => {
  it('normalizes a valid account and strips one or more @ signs', () => {
    expect(normalizeClaimUsername('Alice')).toBe('alice')
    expect(normalizeClaimUsername('  @alice  ')).toBe('alice')
    expect(normalizeClaimUsername('@@alice')).toBe('alice')
  })

  it('rejects invalid and reserved blog labels', () => {
    expect(normalizeClaimUsername('')).toBe('')
    expect(normalizeClaimUsername('a')).toBe('')
    expect(normalizeClaimUsername('has space')).toBe('')
    expect(normalizeClaimUsername('files')).toBe('')
    expect(normalizeClaimUsername('admin')).toBe('')
  })

  it('accepts Hive names with dots and returns the encoded preview host', () => {
    const name = normalizeClaimUsername('hive.fund')
    expect(name).toBe('hive.fund')
    expect(claimPreviewUrl(name)).toBe('https://hive--fund.banksia.io')
  })

  it('builds a hidden-field-free patch and clamps the copy', () => {
    const patch = buildClaimPatch({
      title: '  ' + 'x'.repeat(120),
      description: ' y '.repeat(200),
      theme: 'terminal'
    })
    expect(patch.title).toHaveLength(80)
    expect(patch.description.length).toBeLessThanOrEqual(240)
    expect(patch.theme).toBe('terminal')
  })

  it('uses the profile skin by default and keeps explicit choices', () => {
    expect(buildClaimPatch({ theme: 'not-a-theme' }).theme).toBe('auto')
    expect(buildClaimPatch({ theme: 'auto' }).theme).toBe('auto')
    expect(buildClaimPatch({ theme: 'terminal' }).theme).toBe('terminal')
    expect(defaultClaimTheme({ theme: 'studio' })).toBe('studio')
    expect(defaultClaimTheme({ theme: 'auto' })).toBe('auto')
    expect(defaultClaimTheme(null)).toBe('auto')
    expect(BLOG_THEMES.length).toBeGreaterThan(0)
  })

  it('reads the profile and prefers posting metadata over legacy data', () => {
    const value = account({
      profile: { name: 'Legacy Alice', about: 'Old bio' }
    })
    value.json_metadata = JSON.stringify({
      profile: { name: 'Legacy Alice', about: 'Old bio' }
    })
    value.posting_json_metadata = JSON.stringify({
      profile: { name: 'Alice', about: 'Writer and photographer.' }
    })

    expect(claimProfile(value)).toMatchObject({ name: 'Alice', about: 'Writer and photographer.' })
    expect(defaultClaimTitle(value)).toBe('Alice')
    expect(defaultClaimDescription(value)).toBe('Writer and photographer.')
  })

  it('falls back to the account name when the profile is empty', () => {
    const value = account({})
    expect(defaultClaimTitle(value)).toBe('alice')
    expect(defaultClaimDescription(value)).toBe('Posts by @alice on Hive.')
  })

  it('returns four swatch colours for a built-in theme', () => {
    expect(themeSwatches(BLOG_THEMES[0])).toHaveLength(4)
  })
})
