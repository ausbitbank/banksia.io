// Community avatar and cover resolution.
//
// Kept separate from `communitySettings` so read models that only need to
// parse/merge settings (dashboard widgets, insights) do not pull in image
// preview and avatar helpers.

import { safeExternalUrl } from '../../utils/safeUrl'
import { previewImageUrl } from '../../utils/postPreview'
import { hiveAvatarUrl } from '../../utils/avatar'
import { parseCommunitySettings, settingsFor } from './communitySettings'

export function safeCommunityAsset (value, width = 0) {
  const safe = safeExternalUrl(value)
  if (!safe || safe.length >= 1024) return ''
  return width > 0 ? previewImageUrl(safe, width) : safe
}

function settingsOf (recordOrSettings) {
  return recordOrSettings && recordOrSettings.settings !== undefined
    ? settingsFor(recordOrSettings)
    : parseCommunitySettings(recordOrSettings)
}

export function communityAvatarUrl (name, recordOrSettings = null) {
  const custom = safeCommunityAsset(settingsOf(recordOrSettings).avatar_url, 128)
  return custom || hiveAvatarUrl(name)
}

export function communityCoverUrl (recordOrSettings = null) {
  return safeCommunityAsset(settingsOf(recordOrSettings).cover_url, 1280)
}
