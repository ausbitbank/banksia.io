// Curated example skins hosted on the first-party demo asset host.
//
// These are design studies, not on-chain recommendations. The Design library
// loads the pack in-app so a signed-in account can apply the look without
// leaving Banksia.

import { t } from '../i18n/index.js'

const BLOG_ONLY_DEMOS = new Set(['banksia-demo', 'banksia-io'])

const DEMO_META = [
  {
    account: 'holozing',
    get concept () { return t('themeDemo.holozing.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.holozing.tags') },
    get description () { return t('themeDemo.holozing.description') },
    palette: ['#63e6ff', '#b388ff', '#ff8a5b', '#6ee7a8']
  },
  {
    account: 'scrobble',
    get concept () { return t('themeDemo.scrobble.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.scrobble.tags') },
    get description () { return t('themeDemo.scrobble.description') },
    palette: ['#ff4fd8', '#ff8a3d', '#5ee7ff', '#7dffb2']
  },
  {
    account: 'acidyo',
    get concept () { return t('themeDemo.acidyo.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.acidyo.tags') },
    get description () { return t('themeDemo.acidyo.description') },
    palette: ['#9b7bff', '#6ee7ff', '#ff8ad8', '#7dffb2']
  },
  {
    account: 'guiltyparties',
    get concept () { return t('themeDemo.guiltyparties.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.guiltyparties.tags') },
    get description () { return t('themeDemo.guiltyparties.description') },
    palette: ['#ff3b30', '#ff8a3d', '#9aa7b2', '#7dffb2']
  },
  {
    account: 'themarkymark',
    get concept () { return t('themeDemo.themarkymark.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.themarkymark.tags') },
    get description () { return t('themeDemo.themarkymark.description') },
    palette: ['#35f2c0', '#ff3d9a', '#7c5cff', '#ffd166']
  },
  {
    account: 'magicmonk',
    get concept () { return t('themeDemo.magicmonk.concept') },
    mode: 'light',
    get tags () { return t('themeDemo.magicmonk.tags') },
    get description () { return t('themeDemo.magicmonk.description') },
    palette: ['#1f7a4d', '#1f6fb2', '#a35f00', '#f2f7ef']
  },
  {
    account: 'krystle',
    get concept () { return t('themeDemo.krystle.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.krystle.tags') },
    get description () { return t('themeDemo.krystle.description') },
    palette: ['#ff6ec7', '#8b5cf6', '#6ee7ff', '#ffd166']
  },
  {
    account: 'gtg',
    get concept () { return t('themeDemo.gtg.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.gtg.tags') },
    get description () { return t('themeDemo.gtg.description') },
    palette: ['#c7d0da', '#ff3b30', '#7dd3fc', '#7dffb2']
  },
  {
    account: 'blocktrades',
    get concept () { return t('themeDemo.blocktrades.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.blocktrades.tags') },
    get description () { return t('themeDemo.blocktrades.description') },
    palette: ['#2f8fff', '#7dd3fc', '#d9e6f2', '#6ee7a8']
  },
  {
    account: 'threespeak',
    get concept () { return t('themeDemo.threespeak.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.threespeak.tags') },
    get description () { return t('themeDemo.threespeak.description') },
    palette: ['#ff2d3f', '#5ed6e8', '#a5f3fc', '#ffd166']
  },
  {
    account: 'meno',
    get concept () { return t('themeDemo.meno.concept') },
    mode: 'light',
    get tags () { return t('themeDemo.meno.tags') },
    get description () { return t('themeDemo.meno.description') },
    palette: ['#0f8a8a', '#d96c4a', '#a8763e', '#f6f1e7']
  },
  {
    account: 'crimsonclad',
    get concept () { return t('themeDemo.crimsonclad.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.crimsonclad.tags') },
    get description () { return t('themeDemo.crimsonclad.description') },
    palette: ['#e63950', '#d9a441', '#b8c4d4', '#fbebee']
  },
  {
    account: 'banksia-demo',
    get concept () { return t('themeDemo.banksiaDemo.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.banksiaDemo.tags') },
    get description () { return t('themeDemo.banksiaDemo.description') },
    palette: ['#c9a55b', '#8a9a5b', '#e6dcc3', '#14140f']
  },
  {
    account: 'banksia-io',
    get concept () { return t('themeDemo.banksiaIo.concept') },
    mode: 'light',
    get tags () { return t('themeDemo.banksiaIo.tags') },
    get description () { return t('themeDemo.banksiaIo.description') },
    palette: ['#0b6fd6', '#d92d20', '#0c1116', '#f5f7f8']
  },
  {
    account: 'ausbitbank',
    get concept () { return t('themeDemo.ausbitbank.concept') },
    mode: 'dark',
    get tags () { return t('themeDemo.ausbitbank.tags') },
    get description () { return t('themeDemo.ausbitbank.description') },
    palette: ['#ff2d3f', '#9aa7b2', '#809fc6', '#95d0b6']
  }
]

export const THEME_DEMOS = DEMO_META.map(demo => Object.defineProperties({
  profile: !BLOG_ONLY_DEMOS.has(demo.account),
  blog: true
}, Object.getOwnPropertyDescriptors(demo)))

export const DEMO_INDEX_URL = 'https://files.banksia.io/demos/index.html?v=5'

export function demoPackUrl (account) {
  const name = encodeURIComponent(account)
  return `https://files.banksia.io/demos/${name}/${name}.pack.json`
}

export function demoGalleryUrl (account) {
  return `https://files.banksia.io/demos/${encodeURIComponent(account)}/index.html`
}

export function demoAvatarUrl (account) {
  return `https://files.banksia.io/demos/${encodeURIComponent(account)}/assets/avatar.png`
}
