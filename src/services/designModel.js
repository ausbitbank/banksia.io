// Shared vocabulary for the three design targets.
//
// A site theme is local to this device, a profile skin is public on the account
// and post pages, and a blog look is public on the account's blog subdomain.
// Keeping the scope labels in one place stops every page from inventing its own
// wording for the same idea.

import { DEFAULT_BLOG_THEME_ID, getBlogTheme, resolveBlogTheme } from 'src/themes/blogThemes'

export const DESIGN_SCOPES = Object.freeze({
  site: {
    label: 'This device',
    short: 'Site',
    detail: 'Changes Banksia for you only. Other visitors keep their own site theme.'
  },
  profile: {
    label: 'Public profile',
    short: 'Profile',
    detail: 'Published as Hive profile metadata. Applies to your account and post pages.'
  },
  blog: {
    label: 'Public blog',
    short: 'Blog',
    detail: 'Applies only to your account blog at name.banksia.io.'
  }
})

export function designScope (target) {
  return DESIGN_SCOPES[target] || DESIGN_SCOPES.site
}

/**
 * Explain which layer is controlling a blog. `auto` uses the profile skin;
 * generated CSS is stored separately, so it can coexist with (or override) a
 * selected built-in theme.
 */
export function blogLookSource (settings, accountTheme = null) {
  const themeId = String(settings?.theme || 'auto')
  const hasCustomCss = Boolean(settings?.css)
  const theme = resolveBlogTheme(settings || {}, accountTheme)
  if (themeId === 'auto') {
    const profileSkin = Boolean(accountTheme)
    const label = !profileSkin
      ? getBlogTheme(DEFAULT_BLOG_THEME_ID)?.name || 'Paper'
      : hasCustomCss
        ? 'Profile skin + custom blog CSS'
        : 'Profile skin palette and type'
    return {
      target: 'blog',
      kind: hasCustomCss ? 'profile-skin-css' : profileSkin ? 'profile-skin' : 'fallback',
      theme,
      label,
      detail: !profileSkin
        ? 'No published profile skin was found, so the blog falls back to Paper.'
        : hasCustomCss
          ? 'Your profile skin plus custom blog CSS, normally generated in Skin Studio.'
          : 'Colours, type and shape come from your profile skin. Generate the blog skin in Skin Studio for the full visual match.',
      warning: ''
    }
  }

  const builtin = getBlogTheme(themeId)
  return {
    target: 'blog',
    kind: hasCustomCss ? 'builtin-css' : 'builtin',
    theme,
    label: builtin?.name || themeId,
    detail: hasCustomCss
      ? 'A built-in blog theme with custom CSS on top.'
      : 'A built-in blog reading theme.',
    warning: hasCustomCss
      ? 'Custom CSS is active and can override the selected blog theme.'
      : ''
  }
}

/** True when the profile skin is the base blog theme. */
export function blogUsesProfileSkin (settings) {
  return String(settings?.theme || 'auto') === 'auto'
}
