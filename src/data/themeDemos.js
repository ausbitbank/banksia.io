// Curated example skins hosted on the first-party demo asset host.
//
// These are design studies, not on-chain recommendations. The Design library
// loads the pack in-app so a signed-in account can apply the look without
// leaving Banksia.

const BLOG_ONLY_DEMOS = new Set(['banksia-demo', 'banksia-io'])

const DEMO_META = [
  { account: 'holozing', concept: 'Holo Warden', mode: 'dark', tags: 'dark · game · holo · glass', description: 'Chrome creatures, cyan/violet holo light, orbital avatar and glass cards.', palette: ['#63e6ff', '#b388ff', '#ff8a5b', '#6ee7a8'] },
  { account: 'scrobble', concept: 'Afterglow', mode: 'dark', tags: 'dark · music · neon · glow', description: 'Late-night magenta and amber, equalizer rules and ticket-stub cards.', palette: ['#ff4fd8', '#ff8a3d', '#5ee7ff', '#7dffb2'] },
  { account: 'acidyo', concept: 'Cosmic Curator', mode: 'dark', tags: 'dark · space · cat · glass', description: 'Starfield glass, orbit avatar and violet nebula light.', palette: ['#9b7bff', '#6ee7ff', '#ff8ad8', '#7dffb2'] },
  { account: 'guiltyparties', concept: 'Red Sentinel', mode: 'dark', tags: 'dark · security · industrial · red', description: 'Brushed metal, red alert, hazard rules and stamped labels.', palette: ['#ff3b30', '#ff8a3d', '#9aa7b2', '#7dffb2'] },
  { account: 'themarkymark', concept: 'Neon Ledger', mode: 'dark', tags: 'dark · cyberpunk · terminal · markets', description: 'Neon city, mint and magenta signals, candlestick rules.', palette: ['#35f2c0', '#ff3d9a', '#7c5cff', '#ffd166'] },
  { account: 'magicmonk', concept: 'Court Geometry', mode: 'light', tags: 'light · sport · clean · court', description: 'Court-line grid, ball amber and rounded sports-editorial cards.', palette: ['#1f7a4d', '#1f6fb2', '#a35f00', '#f2f7ef'] },
  { account: 'krystle', concept: 'Illuminated Woods', mode: 'dark', tags: 'dark · fantasy · art · serif', description: 'Moonlit starfield, serif storybook type and gold leaf markers.', palette: ['#ff6ec7', '#8b5cf6', '#6ee7ff', '#ffd166'] },
  { account: 'gtg', concept: 'Grey Protocol', mode: 'dark', tags: 'dark · wizard · cyberpunk · terminal', description: 'Graphite wizard terminal, silver signal and red-alert accents.', palette: ['#c7d0da', '#ff3b30', '#7dd3fc', '#7dffb2'] },
  { account: 'blocktrades', concept: 'Exchange Blue', mode: 'dark', tags: 'dark · exchange · blue · network', description: 'Deep navy, electric blue, hex-network geometry and data panels.', palette: ['#2f8fff', '#7dd3fc', '#d9e6f2', '#6ee7a8'] },
  { account: 'threespeak', concept: 'Broadcast', mode: 'dark', tags: 'dark · video · broadcast · live', description: 'Navy broadcast shell, live-red and signal-cyan, filmstrip rules.', palette: ['#ff2d3f', '#5ed6e8', '#a5f3fc', '#ffd166'] },
  { account: 'meno', concept: 'Turquoise Cedar', mode: 'light', tags: 'light · coastal · craft · editorial', description: 'Warm sand paper, turquoise glass, coral and guitar-wood rules.', palette: ['#0f8a8a', '#d96c4a', '#a8763e', '#f6f1e7'] },
  { account: 'crimsonclad', concept: 'Crimson Static', mode: 'dark', tags: 'dark · editorial · music · crimson', description: 'Oxblood velvet, brass rules, silver light and metal-radio grain.', palette: ['#e63950', '#d9a441', '#b8c4d4', '#fbebee'] },
  { account: 'banksia-demo', concept: 'Wild Index', mode: 'dark', tags: 'published · editorial · botanical · serif', description: 'A botanical journal with a permanent index rail and full-bleed photography.', palette: ['#c9a55b', '#8a9a5b', '#e6dcc3', '#14140f'] },
  { account: 'banksia-io', concept: 'Banksia Studio', mode: 'light', tags: 'published · light · build log · product', description: 'The published Banksia build log with product screenshots and red/blue accents.', palette: ['#0b6fd6', '#d92d20', '#0c1116', '#f5f7f8'] },
  { account: 'ausbitbank', concept: 'Testes', mode: 'dark', tags: 'published · theme + blog · witness · red', description: 'A red/steel witness terminal with a blue/steel profile theme.', palette: ['#ff2d3f', '#9aa7b2', '#809fc6', '#95d0b6'] }
]

export const THEME_DEMOS = DEMO_META.map(demo => ({
  ...demo,
  profile: !BLOG_ONLY_DEMOS.has(demo.account),
  blog: true
}))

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
