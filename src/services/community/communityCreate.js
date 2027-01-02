// Pure helpers for the community creation wizard.
//
// A Hive community is an ordinary account whose name matches
// `hive-[123]\d{4,6}`. There is no separate "create community" operation:
// Hivemind registers the match when the account is created. The wizard then
// bootstraps the record with `updateProps` and `setRole`, both signed by the
// new community account with its posting key.

import { t } from '../../i18n'
import {
  communityTypeKey,
  isCommunityName,
  normalizeCommunityName
} from './communityIdentity'
import {
  setCommunityRoleOperation,
  subscribeCommunityOperation,
  updateCommunityPropsOperation,
  validateCommunityProps
} from './communityOps'

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/

/**
 * Generate a free-looking community name from a type and a random source.
 * The caller must still check the account name on chain before creating it.
 * 5 extra digits keeps the name short and within Hivemind's 4–6 digit range.
 */
export function generateCommunityName (typeId = 1, random = Math.random) {
  const type = [1, 2, 3].includes(Number(typeId)) ? Number(typeId) : 1
  const draw = typeof random === 'function' ? Number(random()) : Number(random)
  const safe = Number.isFinite(draw) ? Math.min(0.999999, Math.max(0, draw)) : Math.random()
  const suffix = 10000 + Math.floor(safe * 90000)
  return 'hive-' + type + suffix
}

/**
 * Validate the creation form before anything is signed.
 * Returns every problem at once so the form can show all counters/errors.
 */
export function validateCommunityCreationDraft (input = {}) {
  const draft = input && typeof input === 'object' ? input : {}
  const errors = []
  const community = normalizeCommunityName(draft.community)
  const creator = normalizeCommunityName(draft.creator)

  if (!isCommunityName(community)) {
    errors.push(t('communityCreate.invalidName'))
  }
  if (!ACCOUNT_RE.test(creator)) {
    errors.push(t('communityCreate.invalidCreator'))
  }
  if (draft.typeId !== undefined && ![1, 2, 3].includes(Number(draft.typeId))) {
    errors.push(t('communityCreate.invalidType'))
  }

  const rawProps = {
    type_id: [1, 2, 3].includes(Number(draft.typeId)) ? Number(draft.typeId) : 1,
    title: draft.title,
    about: draft.about,
    lang: draft.lang || 'en',
    description: draft.description,
    flag_text: draft.flagText,
    is_nsfw: Boolean(draft.nsfw),
    ...(draft.settings ? { settings: draft.settings } : {})
  }
  if (!String(rawProps.title || '').trim()) errors.push(t('communityCreate.titleRequired'))
  const { props, errors: propErrors } = validateCommunityProps(rawProps)
  errors.push(...propErrors)

  return {
    community,
    creator,
    type: communityTypeKey(Number(draft.typeId) || 1),
    typeId: Number(draft.typeId) || 1,
    props,
    errors,
    valid: errors.length === 0
  }
}

/**
 * Build the two operations the new community account must sign.
 * They are raw `custom_json` operations, not queue items: the queue refuses to
 * sign as an account other than the signed-in user, and the community account
 * is a different identity.
 */
export function buildCommunityBootstrapOperations ({
  community,
  creator,
  props
} = {}) {
  const name = normalizeCommunityName(community)
  const admin = normalizeCommunityName(creator)
  if (!isCommunityName(name)) throw new Error(t('communityCreate.invalidName'))
  if (!ACCOUNT_RE.test(admin)) throw new Error(t('communityCreate.invalidCreator'))
  return [
    updateCommunityPropsOperation(name, name, props),
    setCommunityRoleOperation(name, name, admin, 'admin')
  ]
}

/** The creator's own subscribe operation, safe to put through the normal queue. */
export function buildCommunityCreatorSubscribe (community, creator) {
  return subscribeCommunityOperation(creator, community)
}

/** A human-readable checklist for the success screen. */
export function communityCreationChecklist ({ community, creator } = {}) {
  return [
    { id: 'account', label: t('createCommunity.progressAccountCreated'), detail: community },
    { id: 'bootstrap', label: t('createCommunity.progressSettingsPublished'), detail: t('communityCreate.signedBy', { community }) },
    { id: 'admin', label: t('createCommunity.progressCreatorIsAdmin'), detail: '@' + creator },
    { id: 'subscribe', label: t('communityCreate.creatorSubscriptionQueued'), detail: '@' + creator }
  ]
}
