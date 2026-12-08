// Profile service keys understood by components/userServices.vue. Shared so
// the account header can reserve the services row only when it will render.
export const PROFILE_SERVICE_KEYS = [
  'pinned', 'email', 'protonmail', 'ipfs', 'twitter', 'twitch', 'steam',
  'xbox', 'psn', 'github', 'discord', 'telegram', 'bitcoin', 'lightning',
  'litecoin', 'ethereum', 'dogecoin', 'tokens', 'flickr', 'facebook',
  'tumblr', 'linkedin', 'instagram', 'reddit', 'tiktok', 'soundcloud',
  'vimeo', 'spotify', 'youtube', 'bandcamp', 'medium', 'keybase', 'mastodon',
  'vimm', 'threespeak', 'gab', 'dbuzz', 'wordpress', 'nftshowroom', 'palnet',
  'leofinance', 'pgp'
]

export function hasProfileServices (profile) {
  if (!profile || typeof profile !== 'object') return false
  return PROFILE_SERVICE_KEYS.some(key => {
    const value = profile[key]
    if (key === 'pinned' && value === 'none') return false
    if (Array.isArray(value)) return value.length > 0
    if (value && typeof value === 'object') return Object.keys(value).length > 0
    return Boolean(value)
  })
}
