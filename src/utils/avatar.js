// Hive avatar URLs.
//
// The image service serves 64px (`small`), 128px (`medium`) and 512px
// (`large`) variants. Most avatars in the app render at 16–46px, so the small
// variant cuts roughly 22 KB per avatar versus the default 128px image.

import { safeJsonParse } from './safeHtml'
import { safeExternalUrl } from './safeUrl'
// Settings-aware URL builder: the reader's proxy choice lives in the service.
import { resizeImageUrl } from '../services/imageProxy'

const AVATAR_ROOT = 'https://images.hive.blog/u/'

export const FALLBACK_AVATAR = '/statics/member.webp'

const AVATAR_PIXELS = { small: 64, medium: 128, large: 512 }

/**
 * @param {string} user Hive account or community name.
 * @param {'small'|'medium'|'large'|''} size Image variant; `small` by default.
 */
export function hiveAvatarUrl (user, size = 'small') {
  if (!user) return FALLBACK_AVATAR
  const name = encodeURIComponent(String(user))
  return AVATAR_ROOT + name + '/avatar' + (size ? '/' + size : '')
}

/** Parse the profile object out of an account's `posting_json_metadata`. */
export function accountProfile (account) {
  if (!account) return null
  const profile = safeJsonParse(account.posting_json_metadata).profile
  return profile && typeof profile === 'object' ? profile : null
}

/**
 * Avatar candidates in preference order.
 *
 * Some accounts carry a valid `profile.profile_image` that Hivemind has dropped
 * (metadata without a profile `version` and no legacy fallback). The Hive
 * avatar endpoint then serves the generic placeholder, so prefer the account's
 * own image when it is a safe URL. The raw image goes through the configured
 * image proxy first, which keeps avatars at 64/128/512px when the proxy can
 * fetch it and falls back to the source URL when it cannot.
 */
/** @param {{ profile_image?: string }|null} profile @param {string} user @param {'small'|'medium'|'large'} [size] */
export function avatarCandidates (profile, user, size = 'small') {
  const service = hiveAvatarUrl(user, size)
  const raw = safeExternalUrl(profile && profile.profile_image)
  const candidates = []

  if (raw) {
    const pixels = AVATAR_PIXELS[size] || AVATAR_PIXELS.small
    const resized = resizeImageUrl(raw, pixels, pixels)
    if (resized && resized !== raw) candidates.push(resized)
    candidates.push(raw)
  }

  candidates.push(service, FALLBACK_AVATAR)
  return [...new Set(candidates)]
}

/** The preferred avatar URL, without the error fallbacks. */
/** @param {{ profile_image?: string }|null} profile @param {string} user @param {'small'|'medium'|'large'} [size] */
export function profileAvatarUrl (profile, user, size = 'small') {
  return avatarCandidates(profile, user, size)[0]
}
