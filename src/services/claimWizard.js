// Pure helpers for the claim wizard.
//
// The wizard is deliberately thin: it collects a username, a title, a
// description and a theme, then hands the patch to the existing blog settings
// service. Keeping these helpers pure makes the edge cases (reserved labels,
// long copy, unknown themes) testable without mounting the page.

import { blogBaseUrl, encodeBlogLabel, isReservedBlogLabel, isValidHiveAccountName } from './blog/blogHost'
import { BLOG_THEMES } from '../themes/blogThemes'
import { parseAccountMetadata, profileFromMetadata } from './account/accountMetadata'

export const CLAIM_STEPS = Object.freeze([
  { id: 'find', label: 'Find your account' },
  { id: 'style', label: 'Make it yours' },
  { id: 'review', label: 'Claim' },
  { id: 'done', label: 'Share' }
])

/** Lowercase, strip a leading @ and reject invalid or reserved blog names. */
export function normalizeClaimUsername (value) {
  const name = String(value || '').trim().toLowerCase().replace(/^@+/, '')
  if (!isValidHiveAccountName(name)) return ''
  const label = encodeBlogLabel(name)
  if (!label || isReservedBlogLabel(label)) return ''
  return name
}

/** The public preview URL for an account, or '' when the name is invalid. */
export function claimPreviewUrl (name) {
  return blogBaseUrl(name)
}

/** The account's Hive profile, with posting metadata winning over legacy data. */
export function claimProfile (account) {
  if (!account) return {}
  const legacy = parseAccountMetadata(account.json_metadata).value
  const posting = parseAccountMetadata(account.posting_json_metadata).value
  return {
    ...profileFromMetadata(legacy),
    ...profileFromMetadata(posting)
  }
}

export function defaultClaimTitle (account) {
  const profile = claimProfile(account)
  const name = String(profile.name || '').trim()
  if (name) return name.slice(0, 80)
  return account && account.name ? account.name : ''
}

export function defaultClaimDescription (account) {
  const profile = claimProfile(account)
  const about = String(profile.about || '').trim()
  if (about) return about.slice(0, 240)
  return account && account.name ? 'Posts by @' + account.name + ' on Hive.' : ''
}

export function defaultClaimTheme (settings) {
  const stored = settings && settings.theme
  if (stored === 'auto') return 'auto'
  if (stored && BLOG_THEMES.some(theme => theme.id === stored)) return stored
  return 'auto'
}

/**
 * Build the patch passed to claimBlog/updateBlog. The settings service does the
 * real validation; this keeps the wizard from sending obviously bad values.
 */
export function buildClaimPatch ({ title, description, theme } = {}) {
  const chosen = theme === 'auto' || BLOG_THEMES.some(entry => entry.id === theme)
    ? theme
    : 'auto'
  return {
    title: String(title || '').trim().slice(0, 80),
    description: String(description || '').trim().slice(0, 240),
    theme: chosen
  }
}

/** Colour chips for the theme picker and preview. */
export function themeSwatches (theme) {
  const tokens = (theme && theme.tokens) || {}
  return [tokens.bg, tokens.primary, tokens.accent, tokens.text].filter(Boolean)
}
