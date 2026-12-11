// Onboarding metadata shared by account creation and the post-signup prompt.
//
// `json_metadata` is the only metadata field available in the account creation
// operation. We keep it small and truthful: app + onboarding attribution. The
// canonical profile lives in `posting_json_metadata` and is set later by the
// account owner with their posting key.

import { isValidAccountName } from '../hive/hiveNames'
import { parseAccountMetadata, profileFromMetadata } from './accountMetadata'

export const ONBOARDING_METADATA_VERSION = 1
export const DEFAULT_SPONSOR_BENEFICIARY_WEIGHT = 500 // 5%

export function buildAccountCreationMetadata ({ sponsor, via, nonce } = {}) {
  const metadata = {
    app: 'banksia.io',
    onboarding: {
      version: ONBOARDING_METADATA_VERSION
    }
  }
  if (via) metadata.via = String(via)
  if (nonce) metadata.nonce = String(nonce)
  const sponsorName = String(sponsor || '').trim().toLowerCase()
  if (sponsorName && isValidAccountName(sponsorName)) {
    metadata.onboarding.sponsor = sponsorName
  }
  return JSON.stringify(metadata)
}

/** Read the sponsor from either metadata field, tolerating old shapes. */
export function onboardingSponsor (jsonMetadata, postingJsonMetadata) {
  for (const raw of [postingJsonMetadata, jsonMetadata]) {
    const metadata = parseAccountMetadata(raw).value
    const fromObject = String(metadata?.onboarding?.sponsor || '').trim().toLowerCase()
    if (isValidAccountName(fromObject)) return fromObject
    const legacy = String(metadata?.sponsor || '').trim().toLowerCase()
    if (isValidAccountName(legacy)) return legacy
  }
  return ''
}

/** Map a profile deep-link query to the metadata editor that should open. */
export function metadataEditMode (query) {
  const edit = String(query?.edit || '').trim().toLowerCase()
  if (['posting', 'profile', 'posting-metadata'].includes(edit)) return 'posting'
  if (['legacy', 'json', 'json-metadata'].includes(edit)) return 'legacy'
  return ''
}

export function hasProfileMetadata (raw) {
  return Object.keys(profileFromMetadata(raw)).length > 0
}

/** Account is considered new for onboarding prompts for 30 days. */
export function isNewAccount (created, now = Date.now(), days = 30) {
  const value = String(created || '').trim()
  if (!value) return false
  const date = new Date(value.endsWith('Z') ? value : value + 'Z')
  if (Number.isNaN(date.getTime())) return false
  return now - date.getTime() <= days * 86400000
}
