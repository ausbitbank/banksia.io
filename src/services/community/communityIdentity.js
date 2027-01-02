// Shared Hive community identity helpers.
//
// Hivemind only registers accounts whose name matches
// `^hive-[123]\d{4,6}$`. Keeping the pattern in one place prevents search,
// creation and composer code from drifting into "looks like a community"
// checks that the indexer will never accept.

import { t } from '../../i18n'

export const COMMUNITY_NAME_RE = /^hive-[123]\d{4,6}$/
export const PARTIAL_COMMUNITY_NAME_RE = /^hive-(?:[123]\d{0,6})?$/

export const COMMUNITY_TYPES = [
  {
    value: 1,
    key: 'topic',
    get label () { return t('communityIdentity.topic.label') },
    get description () { return t('communityIdentity.topic.description') }
  },
  {
    value: 2,
    key: 'journal',
    get label () { return t('communityIdentity.journal.label') },
    get description () { return t('communityIdentity.journal.description') }
  },
  {
    value: 3,
    key: 'council',
    get label () { return t('communityIdentity.council.label') },
    get description () { return t('communityIdentity.council.description') }
  }
]

export function normalizeCommunityName (value) {
  return String(value || '').trim().toLowerCase()
}

export function isCommunityName (value) {
  return COMMUNITY_NAME_RE.test(normalizeCommunityName(value))
}

export function isPartialCommunityName (value) {
  return PARTIAL_COMMUNITY_NAME_RE.test(normalizeCommunityName(value))
}

export function communityTypeRecord (value) {
  const id = Number(value)
  return COMMUNITY_TYPES.find(type => type.value === id) || COMMUNITY_TYPES[0]
}

export function communityTypeKey (value) {
  return communityTypeRecord(value).key
}

export function communityTypeLabel (value) {
  return communityTypeRecord(value).label
}

export function communityTypeFromName (value) {
  const name = normalizeCommunityName(value)
  return isCommunityName(name) ? Number(name.charAt(5)) : 1
}
