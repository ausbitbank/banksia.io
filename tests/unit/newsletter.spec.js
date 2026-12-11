import { describe, expect, it } from 'vitest'
import {
  defaultNewsletterSettings,
  newsletterActionUrl,
  normalizeNewsletterSettings
} from '../../src/services/newsletter'
import { normalizeBlogSettings } from '../../src/services/blog/blogSettings'

describe('newsletter settings', () => {
  it('defaults to off with sane copy', () => {
    const settings = defaultNewsletterSettings()
    expect(settings.enabled).toBe(false)
    expect(settings.provider).toBe('buttondown')
    expect(settings.heading).toContain('email')
    expect(newsletterActionUrl(settings)).toBe('')
  })

  it('builds a Buttondown embed action', () => {
    const { settings, errors } = normalizeNewsletterSettings({
      enabled: true,
      provider: 'buttondown',
      username: 'alice'
    })
    expect(errors).toEqual([])
    expect(newsletterActionUrl(settings)).toBe('https://buttondown.com/api/emails/embed-subscribe/alice')
  })

  it('requires a Buttondown username when enabled', () => {
    const { errors } = normalizeNewsletterSettings({ enabled: true, provider: 'buttondown' })
    expect(errors.join(' ')).toContain('username is required')
  })

  it('accepts an https custom action and rejects insecure ones', () => {
    const good = normalizeNewsletterSettings({
      enabled: true,
      provider: 'custom',
      actionUrl: 'https://example.com/subscribe'
    })
    expect(good.errors).toEqual([])
    expect(newsletterActionUrl(good.settings)).toBe('https://example.com/subscribe')

    const bad = normalizeNewsletterSettings({
      enabled: true,
      provider: 'custom',
      actionUrl: 'http://example.com/subscribe'
    })
    expect(bad.errors.join(' ')).toContain('https URL')
    expect(newsletterActionUrl(bad.settings)).toBe('')
  })

  it('round-trips through the blog settings schema', () => {
    const account = { name: 'alice', posting_json_metadata: '', json_metadata: '' }
    const result = normalizeBlogSettings({
      version: 1,
      claimed: true,
      newsletter: { enabled: true, provider: 'buttondown', username: 'alice' }
    }, { account })
    expect(result.ok).toBe(true)
    expect(result.settings.newsletter).toMatchObject({
      enabled: true,
      provider: 'buttondown',
      username: 'alice'
    })
  })

  it('clamps public copy and strips control characters', () => {
    const { settings } = normalizeNewsletterSettings({
      heading: ' '.repeat(10) + 'x'.repeat(200),
      note: 'y'.repeat(300),
      buttonLabel: 'z'.repeat(50)
    })
    expect(settings.heading).toHaveLength(80)
    expect(settings.note).toHaveLength(160)
    expect(settings.buttonLabel).toHaveLength(24)
  })
})
