// App-owned site theme backdrop artwork.
//
// A theme selects a closed backdrop id, never a URL or CSS string. The SVG
// scenes ship with the app, so a theme cannot load third-party pixels or break
// offline rendering. Profile skins keep using their own <img> atmosphere path.

import { t } from '../i18n/index.js'

export const SITE_BACKDROPS = Object.freeze({
  'pine-forest': Object.freeze({
    id: 'pine-forest',
    get label () { return t('backdrop.pineForest.label') },
    url: '/statics/backdrops/pine-forest.svg'
  }),
  'candle-lights': Object.freeze({
    id: 'candle-lights',
    get label () { return t('backdrop.candleLights.label') },
    url: '/statics/backdrops/candle-lights.svg'
  }),
  'harvest-table': Object.freeze({
    id: 'harvest-table',
    get label () { return t('backdrop.harvestTable.label') },
    url: '/statics/backdrops/harvest-table.svg'
  }),
  'ember-solstice': Object.freeze({
    id: 'ember-solstice',
    get label () { return t('backdrop.emberSolstice.label') },
    url: '/statics/backdrops/ember-solstice.svg'
  }),
  'midnight-fireworks': Object.freeze({
    id: 'midnight-fireworks',
    get label () { return t('backdrop.midnightFireworks.label') },
    url: '/statics/backdrops/midnight-fireworks.svg'
  })
})

export const SITE_BACKDROP_IDS = Object.freeze(Object.keys(SITE_BACKDROPS))

/**
 * Resolve the app-owned backdrop for a theme. High-contrast mode disables
 * decorative artwork so text stays on flat theme surfaces.
 */
export function backdropForTheme (theme, { highContrast = false } = {}) {
  if (highContrast) return null
  const id = theme?.effects?.backdrop
  return typeof id === 'string' && SITE_BACKDROPS[id] ? SITE_BACKDROPS[id] : null
}

export function backdropUrlForTheme (theme) {
  return backdropForTheme(theme)?.url || ''
}

/** True only for ids in the shipped artwork set. */
export function isKnownBackdrop (id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(SITE_BACKDROPS, id)
}
