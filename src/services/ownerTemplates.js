// Owner-authority templates for the recovery handoff.
//
// A template is only a starting point. Every template is validated with the
// same rules as a hand-written authority: a real threshold, no duplicate
// members, at most 40 members and enough total weight to satisfy the
// threshold. Multisig increases theft resistance but also increases the chance
// that a lost key or an unavailable guardian locks the account forever.

import { validateAuthority, MAX_AUTHORITY_MEMBERS } from './recovery/recoveryOperations'
import { normalisePublicKeyList } from './keyTools'

export const OWNER_TEMPLATES = [
  {
    id: 'single',
    label: 'Single owner key',
    threshold: 1,
    keyCount: 1,
    guardian: false,
    summary: 'One key can change the owner, active, posting and memo authority.',
    tradeoff: 'Simplest to use and recover, but one stolen or phished key loses the account. Keep this key offline and never use it as a posting key.',
    risk: 'high'
  },
  {
    id: '2-of-2',
    label: '2-of-2 keys',
    threshold: 2,
    keyCount: 2,
    guardian: false,
    summary: 'Both owner keys must sign every owner operation.',
    tradeoff: 'Strong theft resistance: one stolen key cannot take the account. Losing either key makes owner changes impossible forever, so both backups must survive.',
    risk: 'medium'
  },
  {
    id: '2-of-3',
    label: '2-of-3 keys',
    threshold: 2,
    keyCount: 3,
    guardian: false,
    summary: 'Any two of three owner keys can sign; one key may be lost.',
    tradeoff: 'Balanced: one stolen key alone cannot take over, and one lost key does not lock the account. Two lost keys still lock it permanently.',
    risk: 'low'
  },
  {
    id: 'guardian',
    label: 'Key + guardian account',
    threshold: 2,
    keyCount: 1,
    guardian: true,
    summary: 'Your owner key and a guardian account must both approve owner changes.',
    tradeoff: 'A second person or cold account must co-sign, so a stolen key is not enough. If the guardian disappears or refuses, you cannot change the owner until they cooperate.',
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
  if (!template) throw new Error('Choose an owner template.')
  const publicKeys = normalisePublicKeyList(keys)
  if (publicKeys.length !== template.keyCount) {
    throw new Error(template.label + ' needs exactly ' + template.keyCount + ' public key' + (template.keyCount === 1 ? '' : 's') + '.')
  }
  const owner = accountName(account)
  const ownerLabel = owner ? owner : 'this account'

  const keyAuths = publicKeys.map(key => [key, 1])
  const accountAuths = []
  if (template.guardian) {
    const guardianName = accountName(guardian)
    if (!guardianName) throw new Error('A guardian account is required for this template.')
    if (owner && guardianName === owner) {
      throw new Error('The guardian account cannot be ' + ownerLabel + ' itself.')
    }
    accountAuths.push([guardianName, 1])
  }

  const authority = {
    weight_threshold: template.threshold,
    key_auths: keyAuths,
    account_auths: accountAuths
  }
  if (authority.key_auths.length + authority.account_auths.length > MAX_AUTHORITY_MEMBERS) {
    throw new Error('An owner authority can contain at most ' + MAX_AUTHORITY_MEMBERS + ' members.')
  }
  return validateAuthority(authority, {
    label: template.label + ' owner authority',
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
      ? 'Your owner key + @guardian'
      : template.threshold + ' of ' + template.keyCount + ' owner key' + (template.keyCount === 1 ? '' : 's'),
    lockoutWarning: template.threshold > 1
      ? 'Lose too many signing keys and the account can never be recovered through the chain. Store backups separately.'
      : 'One stolen key is enough to take the account. Keep it offline and never reuse it as a posting or active key.',
    theftResistance: template.threshold > 1 ? 'High' : 'Low'
  }
}
