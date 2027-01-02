// Owner-authority templates for the recovery handoff.
//
// A template is only a starting point. Every template is validated with the
// same rules as a hand-written authority: a real threshold, no duplicate
// members, at most 40 members and enough total weight to satisfy the
// threshold. Multisig increases theft resistance but also increases the chance
// that a lost key or an unavailable guardian locks the account forever.

import { validateAuthority, MAX_AUTHORITY_MEMBERS } from './recovery/recoveryOperations'
import { normalisePublicKeyList } from './keyTools'
import { t } from '../i18n'

export const OWNER_TEMPLATES = [
  {
    id: 'single',
    get label () { return t('ownerTemplates.single.label') },
    threshold: 1,
    keyCount: 1,
    guardian: false,
    get summary () { return t('ownerTemplates.single.summary') },
    get tradeoff () { return t('ownerTemplates.single.tradeoff') },
    risk: 'high'
  },
  {
    id: '2-of-2',
    get label () { return t('ownerTemplates.twoOfTwo.label') },
    threshold: 2,
    keyCount: 2,
    guardian: false,
    get summary () { return t('ownerTemplates.twoOfTwo.summary') },
    get tradeoff () { return t('ownerTemplates.twoOfTwo.tradeoff') },
    risk: 'medium'
  },
  {
    id: '2-of-3',
    get label () { return t('ownerTemplates.twoOfThree.label') },
    threshold: 2,
    keyCount: 3,
    guardian: false,
    get summary () { return t('ownerTemplates.twoOfThree.summary') },
    get tradeoff () { return t('ownerTemplates.twoOfThree.tradeoff') },
    risk: 'low'
  },
  {
    id: 'guardian',
    get label () { return t('ownerTemplates.guardian.label') },
    threshold: 2,
    keyCount: 1,
    guardian: true,
    get summary () { return t('ownerTemplates.guardian.summary') },
    get tradeoff () { return t('ownerTemplates.guardian.tradeoff') },
    risk: 'low'
  }
]

export function ownerTemplateById (id) {
  return OWNER_TEMPLATES.find(template => template.id === id) || null
}

function accountName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

/**
 * Build a validated owner authority from a template.
 *
 * `keys` may be an array or newline/comma separated text. Keys beyond what the
 * template needs are rejected rather than silently dropped.
 */
export function buildOwnerTemplate (id, { keys = [], guardian = '', account = '' } = {}) {
  const template = ownerTemplateById(id)
  if (!template) throw new Error(t('ownerTemplates.error.templateRequired'))
  const publicKeys = normalisePublicKeyList(keys)
  if (publicKeys.length !== template.keyCount) {
    throw new Error(t('ownerTemplates.error.keyCount', { label: template.label, count: template.keyCount }))
  }
  const owner = accountName(account)
  const ownerLabel = owner ? owner : t('accountAuthorities.thisAccount')

  const keyAuths = publicKeys.map(key => [key, 1])
  const accountAuths = []
  if (template.guardian) {
    const guardianName = accountName(guardian)
    if (!guardianName) throw new Error(t('ownerTemplates.error.guardianRequired'))
    if (owner && guardianName === owner) {
      throw new Error(t('ownerTemplates.error.guardianSelf', { owner: ownerLabel }))
    }
    accountAuths.push([guardianName, 1])
  }

  const authority = {
    weight_threshold: template.threshold,
    key_auths: keyAuths,
    account_auths: accountAuths
  }
  if (authority.key_auths.length + authority.account_auths.length > MAX_AUTHORITY_MEMBERS) {
    throw new Error(t('ownerTemplates.error.membersLimit', { max: MAX_AUTHORITY_MEMBERS }))
  }
  return validateAuthority(authority, {
    label: t('ownerTemplates.authorityLabel', { label: template.label }),
    accountName: owner
  })
}

/**
 * A short, non-authoritative explanation of what the template means for the
 * current account. It never claims an account authority is a key you hold.
 */
export function ownerTemplateGuidance (id) {
  const template = ownerTemplateById(id)
  if (!template) return null
  return {
    ...template,
    signerLabel: template.guardian
      ? t('ownerTemplates.guidance.signerGuardian')
      : t('ownerTemplates.guidance.signerThreshold', { threshold: template.threshold, count: template.keyCount }),
    lockoutWarning: template.threshold > 1
      ? t('ownerTemplates.guidance.lockoutWarning')
      : t('ownerTemplates.guidance.stolenKeyWarning'),
    theftResistance: template.threshold > 1 ? t('ownerTemplates.guidance.theftResistanceHigh') : t('rc.low')
  }
}
