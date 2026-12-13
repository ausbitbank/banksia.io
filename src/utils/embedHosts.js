// Iframe embed allowlist. This intentionally mirrors the authoritative list
// in `@ecency/render-helper` (`src/consts/embed-hosts.const.ts`): same hosts,
// same path shapes, same Dapplr suffix rule. Keeping parity means a post that
// renders in Ecency still renders here, while the sanitizer still rejects
// arbitrary pages on an otherwise-trusted host.
//
// IPFS gateways are deliberately absent from frames: `/ipfs/<cid>` can serve
// arbitrary HTML, so a framed gateway page could imitate a wallet or login
// page. IPFS images and direct `<video src>` files still work through
// `img-src`/`media-src`; only the iframe path is blocked.
export const EMBED_HOSTS = [
  // YouTube
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
  // Vimeo
  'player.vimeo.com',
  // Twitch
  'player.twitch.tv',
  // DTube
  'emb.d.tube',
  // 3Speak (video + audio)
  'play.3speak.tv',
  '3speak.tv',
  'audio.3speak.tv',
  // Loom
  'www.loom.com',
  // Spotify
  'open.spotify.com',
  // SoundCloud
  'w.soundcloud.com',
  // BitChute
  'www.bitchute.com',
  'bitchute.com',
  // Rumble
  'www.rumble.com',
  'rumble.com',
  // Brighteon
  'www.brighteon.com',
  'brighteon.com',
  // VIMM
  'www.vimm.tv',
  // BrandNewTube
  'brandnewtube.com',
  // LBRY / Odysee
  'lbry.tv',
  'odysee.com',
  // Skatehype
  'www.skatehype.com',
  'skatehype.com',
  // archive.org
  'archive.org',
  // Truvvl
  'embed.truvvl.com',
  // Aureal
  'aureal-embed.web.app',
  'www.aureal-embed.web.app'
]

// Dapplr embeds come from arbitrary `<region>.dapplr.in` subdomains, so they
// need a suffix rule rather than an exact hostname entry.
const EMBED_HOST_SUFFIXES = ['.dapplr.in']
const DAPPLR_TRANSFORM = /^(https?:)?\/\/(?:[a-z\d-]+\.)+dapplr\.in\/file\/dapplr-videos\/.*/i

const EMBED_HOST_LABELS = {
  'www.youtube.com': 'YouTube',
  'youtube.com': 'YouTube',
  'www.youtube-nocookie.com': 'YouTube',
  'youtube-nocookie.com': 'YouTube',
  'player.vimeo.com': 'Vimeo',
  'player.twitch.tv': 'Twitch',
  'emb.d.tube': 'DTube',
  'play.3speak.tv': '3Speak',
  '3speak.tv': '3Speak',
  'audio.3speak.tv': '3Speak',
  'www.loom.com': 'Loom',
  'open.spotify.com': 'Spotify',
  'w.soundcloud.com': 'SoundCloud',
  'www.bitchute.com': 'BitChute',
  'bitchute.com': 'BitChute',
  'www.rumble.com': 'Rumble',
  'rumble.com': 'Rumble',
  'www.brighteon.com': 'Brighteon',
  'brighteon.com': 'Brighteon',
  'www.vimm.tv': 'Vimm.tv',
  'brandnewtube.com': 'BrandNewTube',
  'lbry.tv': 'LBRY',
  'odysee.com': 'Odysee',
  'www.skatehype.com': 'Skatehype',
  'skatehype.com': 'Skatehype',
  'archive.org': 'archive.org',
  'embed.truvvl.com': 'Truvvl',
  'aureal-embed.web.app': 'Aureal',
  'www.aureal-embed.web.app': 'Aureal'
}

/** Provider label for a URL whose host is on the embed allowlist, else ''. */
export function embedHostProviderLabel (value) {
  if (typeof value !== 'string' || !value) return ''
  let url
  try {
    url = new URL(value)
  } catch {
    return ''
  }
  const host = url.hostname.toLowerCase()
  if (EMBED_HOST_SUFFIXES.some(item =>
    host.endsWith(item) && host.length > item.length && !host.startsWith('.')
  )) return 'Dapplr'
  return EMBED_HOST_LABELS[host] || ''
}

// Per-host embed path requirement. Host allowlisting alone still lets a hostile
// post point an allowed host at a non-embed route (an open redirect, a profile
// page, or arbitrary user content). Every pattern matches a URL shape the
// renderer itself emits.
const EMBED_HOST_PATH_PATTERNS = {
  'www.youtube.com': /^\/embed\//,
  'youtube.com': /^\/embed\//,
  'www.youtube-nocookie.com': /^\/embed\//,
  'youtube-nocookie.com': /^\/embed\//,
  'player.vimeo.com': /^\/video\//,
  'player.twitch.tv': /^\/$/,
  'emb.d.tube': /^\/$/,
  'play.3speak.tv': /^\/(watch|embed)/,
  'open.spotify.com': /^\/embed(?:-podcast)?\//,
  'www.loom.com': /^\/embed\//,
  'www.bitchute.com': /^\/embed\//,
  'bitchute.com': /^\/embed\//,
  'www.rumble.com': /^\/embed\//,
  'rumble.com': /^\/embed\//,
  'www.brighteon.com': /^\/embed\//,
  'brighteon.com': /^\/embed\//,
  'odysee.com': /^\/(?:\$|%24)\/embed\//,
  'lbry.tv': /^\/(?:\$|%24)\/embed\//,
  '3speak.tv': /^\/(watch|embed)$/,
  'audio.3speak.tv': /^\/play$/,
  'w.soundcloud.com': /^\/player\/$/,
  'archive.org': /^\/embed\/[^/]+$/,
  'www.vimm.tv': /^\/[A-Za-z0-9_-]+(?:\/embed)?\/?$/,
  'brandnewtube.com': /^\/embed\/[a-z0-9]+$/i,
  'www.skatehype.com': /^\/ifplay\.php$/,
  'skatehype.com': /^\/ifplay\.php$/,
  'embed.truvvl.com': /^\/@[\w.\d-]+\//,
  'aureal-embed.web.app': /^\/\d+$/,
  'www.aureal-embed.web.app': /^\/\d+$/
}

const EMBED_SUFFIX_PATH_PATTERNS = {
  '.dapplr.in': /^\/file\/dapplr-videos\//
}

// Cross-origin frames get the smallest sandbox that still lets the player run.
// `allow-same-origin` keeps the provider's own origin/cookies; it is not a
// same-origin escape hatch because every allowed host is cross-origin.
export const IFRAME_SANDBOX = [
  'allow-scripts',
  'allow-same-origin',
  'allow-presentation',
  'allow-popups'
].join(' ')

// Only C0 controls and space are trimmed. NUL is not trimmed: the HTML parser
// turns it into U+FFFD before the URL parser sees it, which could turn a value
// into a relative URL. It is rejected below instead.
function trimC0AndSpace (value) {
  let start = 0
  let end = value.length
  const trimmable = code => code >= 0x01 && code <= 0x20
  while (start < end && trimmable(value.charCodeAt(start))) start++
  while (end > start && trimmable(value.charCodeAt(end - 1))) end--
  return value.slice(start, end)
}

function hasUnsafeAuthority (url) {
  return Boolean(url.username || url.password || url.port)
}

/**
 * Parse an embed URL and return it only when it is a literal https URL whose
 * hostname and path match the render-helper allowlist. `null` means the URL
 * must not be rendered inside a frame.
 */
export function allowedEmbedUrl (value) {
  if (typeof value !== 'string' || !value) return null
  const trimmed = trimC0AndSpace(value)
  if (!/^https:\/\//i.test(trimmed) || trimmed.includes('\u0000')) return null

  let url
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || hasUnsafeAuthority(url)) return null

  const host = url.hostname.toLowerCase()
  if (EMBED_HOSTS.includes(host)) {
    const pathPattern = EMBED_HOST_PATH_PATTERNS[host]
    return !pathPattern || pathPattern.test(url.pathname) ? url : null
  }

  const suffix = EMBED_HOST_SUFFIXES.find(item =>
    host.endsWith(item) && host.length > item.length && !host.startsWith('.')
  )
  if (!suffix) return null

  const pathPattern = EMBED_SUFFIX_PATH_PATTERNS[suffix]
  if (pathPattern && !pathPattern.test(url.pathname)) return null
  // The src as written must be the exact Dapplr video shape; reject empty
  // labels, credentials and backslash paths the URL parser would normalise.
  if (suffix === '.dapplr.in' && !DAPPLR_TRANSFORM.test(trimmed)) return null
  return url
}

export function isAllowedEmbedUrl (value) {
  return Boolean(allowedEmbedUrl(value))
}

/**
 * Direct video files (`<video src>`) do not execute markup, so they only need
 * a safe scheme and a valid absolute URL. They are not held to the player-path
 * rules — a provider may host a direct `.mp4` outside its iframe route.
 */
export function isAllowedVideoUrl (value) {
  if (typeof value !== 'string' || !value) return false
  const trimmed = trimC0AndSpace(value)
  if (!/^https:\/\//i.test(trimmed) || trimmed.includes('\u0000')) return false
  try {
    const url = new URL(trimmed)
    return url.protocol === 'https:' && !hasUnsafeAuthority(url)
  } catch {
    return false
  }
}

// Only decorate links that point at an actual video file. `isAllowedVideoUrl`
// is a transport check, not a media check, so using it alone would turn every
// ordinary https link into a player.
const DIRECT_VIDEO_PATH = /\.(mp4|m4v|webm|ogv|ogg|mov)$/i

/** Canonical https URL when `value` ends in a video extension, else ''. */
export function directVideoHref (value) {
  if (!isAllowedVideoUrl(value)) return ''
  try {
    const url = new URL(trimC0AndSpace(value))
    if (!DIRECT_VIDEO_PATH.test(url.pathname)) return ''
    return url.href
  } catch {
    return ''
  }
}
