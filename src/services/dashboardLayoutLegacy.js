// Detection of the built-in and legacy default layouts.

import { defaultSettingsFor } from './dashboardLayoutOps'
import { DEFAULT_LAYOUT, LOGGED_IN_STARTER_LAYOUT } from './dashboardPresets'

function stableSettings (value) {
  if (Array.isArray(value)) return value.map(stableSettings)
  if (!value || typeof value !== 'object') return value
  return Object.keys(value).sort().reduce((result, key) => {
    result[key] = stableSettings(value[key])
    return result
  }, {})
}

/**
 * Default layouts shipped by earlier releases. They are recognised only so a
 * stored dashboard that was never customised can follow the current default
 * after an update.
 */
const LEGACY_DEFAULT_LAYOUTS = [
  [
    { type: 'block', width: 'half', settings: {} },
    { type: 'market', width: 'half', settings: {} },
    { type: 'posts', width: 'full', settings: { source: 'trending' } },
    { type: 'witnesses', width: 'full', settings: { limit: 6 } },
    { type: 'posts', width: 'full', settings: { account: 'ausbitbank', feedSort: 'blog', limit: 4 } }
  ],
  // The first public default after the 2026-12 dashboard pass, before trending
  // tags were removed.
  [
    { type: 'network', width: 'full', settings: {} },
    { type: 'block', width: 'half', settings: { compact: true } },
    { type: 'market', width: 'half', settings: { compact: true } },
    { type: 'posts', width: 'half', settings: { source: 'trending', limit: 4, view: 'list', showBody: false } },
    { type: 'newsDigest', width: 'half', settings: { limit: 4 } },
    { type: 'communitySpotlight', width: 'third', settings: {} },
    { type: 'trendingTags', width: 'third', settings: { limit: 6 } },
    { type: 'hbd', width: 'third', settings: { showProjection: false } },
    { type: 'witnesses', width: 'full', settings: { limit: 5 } }
  ],
  // The first signed-in starter, before trending tags were removed.
  [
    { type: 'pulse', width: 'full', settings: {} },
    { type: 'vitals', width: 'half', settings: {} },
    { type: 'wallet', width: 'half', settings: {} },
    { type: 'posts', width: 'half', settings: { source: 'trending', limit: 5, view: 'list', showBody: false } },
    { type: 'newsDigest', width: 'half', settings: { limit: 4 } },
    { type: 'notifications', width: 'third', settings: {} },
    { type: 'communitySpotlight', width: 'third', settings: {} },
    { type: 'trendingTags', width: 'third', settings: { limit: 6 } }
  ]
]

function matchesPreset (layout, preset) {
  if (!Array.isArray(layout) || layout.length !== preset.length) return false
  return layout.every((widget, index) => {
    const expected = preset[index]
    if (widget.type !== expected.type || widget.width !== expected.width) return false
    // Merge registry defaults so a widget that simply omitted a setting still
    // matches; a changed setting is a real customisation.
    const actual = { ...defaultSettingsFor(widget.type), ...widget.settings }
    const target = { ...defaultSettingsFor(expected.type), ...expected.settings }
    return JSON.stringify(stableSettings(actual)) === JSON.stringify(stableSettings(target))
  })
}

/** True when the stored layout is a built-in default (nothing customised). */
export function isDefaultLayout (layout) {
  return matchesPreset(layout, DEFAULT_LAYOUT) ||
    matchesPreset(layout, LOGGED_IN_STARTER_LAYOUT)
}

/** True when the layout is an untouched default from an earlier release. */
export function isLegacyDefaultLayout (layout) {
  return LEGACY_DEFAULT_LAYOUTS.some(preset => matchesPreset(layout, preset))
}

// -- Portable layouts --------------------------------------------------------
