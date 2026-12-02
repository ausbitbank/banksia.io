// Community settings and branding helpers.
//
// Hivemind stores community display settings as a JSON object. `updateProps`
// replaces the whole object, so callers must merge rather than rebuilding it
// from a short list of fields. These helpers are pure and defensive: old
// clients and some nodes may return a stringified object, and unknown keys must
// survive a save.

export const COMMUNITY_VIEWS = ['list', 'blog', 'grid']

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i

export function parseCommunitySettings (value) {
  if (!value) return {}
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch {
      return {}
    }
  }
  return typeof value === 'object' && !Array.isArray(value) ? { ...value } : {}
}

export function settingsFor (record) {
  if (!record) return {}
  if (record.settings !== undefined) return parseCommunitySettings(record.settings)
  return {}
}

export function communityView (recordOrSettings = null) {
  const settings = recordOrSettings && recordOrSettings.settings !== undefined
    ? settingsFor(recordOrSettings)
    : parseCommunitySettings(recordOrSettings)
  const view = String(settings.default_view || '').toLowerCase()
  return COMMUNITY_VIEWS.includes(view) ? view : 'list'
}

export function communityTheme (recordOrSettings = null) {
  const settings = recordOrSettings && recordOrSettings.settings !== undefined
    ? settingsFor(recordOrSettings)
    : parseCommunitySettings(recordOrSettings)
  const bg = HEX_COLOR_RE.test(String(settings.bg_color || '')) ? String(settings.bg_color) : ''
  const bg2 = HEX_COLOR_RE.test(String(settings.bg_color2 || '')) ? String(settings.bg_color2) : ''
  return { bgColor: bg, bgColor2: bg2 }
}

/** Keep every key a community already has, changing only the editor's fields. */
export function mergeCommunitySettings (existing, patch) {
  const current = parseCommunitySettings(existing)
  const next = patch && typeof patch === 'object' ? patch : {}
  return { ...current, ...next }
}
