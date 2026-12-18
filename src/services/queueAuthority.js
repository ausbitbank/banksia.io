import { batchOperationError, isBatchAction, queueOperations } from './queue/queue'

// Who must sign a queued Hive operation?
//
// The queue tuple carries its own `posting`/`active` label. That label is
// convenient for the UI but it is not evidence: a builder bug or a restored
// queue item could ask for the wrong key. This module maps the operations the
// app actually queues to the chain's authority rule so the queue can fail
// closed instead of prompting for the wrong key.

const POSTING_OPERATIONS = new Set([
  'vote',
  'comment',
  'delete_comment',
  'comment_options',
  // Hive requires posting authority for claim_reward_balance.
  'claim_reward_balance'
])

const ACTIVE_OPERATIONS = new Set([
  'account_create',
  'account_create_with_delegation',
  'account_update',
  'account_witness_proxy',
  'account_witness_vote',
  'cancel_transfer_from_savings',
  'claim_account',
  'collateralized_convert',
  'convert',
  'create_claimed_account',
  'create_proposal',
  'delegate_vesting_shares',
  'escrow_approve',
  'escrow_dispute',
  'escrow_release',
  'escrow_transfer',
  'feed_publish',
  'limit_order_cancel',
  'limit_order_create',
  'limit_order_create2',
  'recurrent_transfer',
  'remove_proposal',
  'request_account_recovery',
  'set_withdraw_vesting_route',
  'transfer',
  'transfer_from_savings',
  'transfer_to_savings',
  'transfer_to_vesting',
  'update_proposal',
  'update_proposal_votes',
  'withdraw_vesting',
  'witness_set_properties',
  'witness_update'
])

// Owner-only operations cannot be expressed by the posting/active queue. Keep
// them named here so an accidental queue item fails closed instead of asking
// for the wrong key.
const OWNER_OPERATIONS = new Set([
  'change_recovery_account',
  'decline_voting_rights',
  'recover_account',
  'set_reset_account'
])

function operationAuthority (operation) {
  if (!Array.isArray(operation)) return null
  const [name, body] = operation
  if (typeof name !== 'string' || !name) return null

  if (name === 'custom_json') {
    const active = Array.isArray(body?.required_auths) && body.required_auths.length > 0
    return active ? 'active' : 'posting'
  }

  if (name === 'account_update2') {
    // Only posting_json_metadata (and the empty legacy json_metadata repair)
    // may be signed with the posting key. Any authority or key field escalates.
    // An owner field is owner-only, not active.
    if (body && body.owner) return 'owner'
    const active = Boolean(body && (body.active || body.posting || body.memo_key || body.json_metadata))
    return active ? 'active' : 'posting'
  }

  if (name === 'account_update') {
    return body && body.owner ? 'owner' : 'active'
  }

  if (POSTING_OPERATIONS.has(name)) return 'posting'
  if (ACTIVE_OPERATIONS.has(name)) return 'active'
  if (OWNER_OPERATIONS.has(name)) return 'owner'
  return null
}

function operationsOf (input) {
  if (!Array.isArray(input)) return []
  if (Array.isArray(input[0])) return input
  if (input.length === 2 && typeof input[0] === 'string') return [input]
  return queueOperations(input)
}

/**
 * The chain's required role for an operation or operation batch, or `null`
 * when this app does not know one of the operations. A batch mixing posting
 * and active operations returns `'mixed'` and must fail closed.
 */
export function requiredAuthority (operation) {
  const operations = operationsOf(operation)
  if (!operations.length) return null
  const roles = new Set()
  for (const op of operations) {
    if (!Array.isArray(op) || typeof op[0] !== 'string' || !op[0]) return null
    const required = operationAuthority(op)
    if (!required) return null
    if (required === 'owner') return 'owner'
    roles.add(required)
  }
  if (roles.size > 1) return 'mixed'
  return [...roles][0]
}

/**
 * Build the queue tuple with its key type derived from the chain rule. Pass one
 * operation for a single action or an array of operations for an atomic batch.
 * Unknown, mixed or owner-only actions get an empty label so they fail closed.
 */
export function buildQueueItem (owner, operation) {
  const required = requiredAuthority(operation)
  const keyType = required === 'posting' || required === 'active' ? required : ''
  return [owner, keyType, operation]
}

/**
 * Return an error string when an action's declared authority, operations and
 * owner cannot be reconciled with the signed-in account. `''` means valid.
 */
export function queueAuthorityError (action, user = '') {
  if (!Array.isArray(action) || action.length !== 3) return 'Malformed queue item.'
  const [owner, keyType, payload] = action
  if (!owner || typeof owner !== 'string') return 'Queue item has no owner.'
  if (keyType !== 'posting' && keyType !== 'active') return 'Queue item has an unknown authority.'
  const batch = isBatchAction(action)
  const operations = queueOperations(action)
  if (!operations.length) return 'Malformed queue item.'
  if (batch) {
    const batchError = batchOperationError(operations)
    if (batchError) return batchError
  } else if (!Array.isArray(payload) || payload.length === 0) {
    return 'Malformed queue item.'
  }

  const roles = new Set()
  for (const operation of operations) {
    if (!Array.isArray(operation) || operation.length < 2 || typeof operation[0] !== 'string' ||
      !operation[0] || !operation[1] || typeof operation[1] !== 'object' || Array.isArray(operation[1])) {
      return 'Malformed queue item.'
    }
    const required = operationAuthority(operation)
    if (!required) return 'This operation has no known signing authority.'
    if (required === 'owner') {
      return 'This operation needs owner authority. Banksia cannot queue owner signing; use the owner-operation handoff.'
    }
    roles.add(required)
  }
  if (roles.size > 1) return 'A batch cannot mix posting and active operations.'
  const required = [...roles][0]
  if (required !== keyType) {
    return batch
      ? 'This batch needs the ' + required + ' key, not the ' + keyType + ' key.'
      : 'This operation needs the ' + required + ' key, not the ' + keyType + ' key.'
  }
  const signedIn = String(user || '').trim().replace(/^@/, '').toLowerCase()
  const ownerName = String(owner).trim().replace(/^@/, '').toLowerCase()
  if (signedIn && ownerName !== signedIn) {
    return 'This queue item belongs to @' + owner + ', not the signed-in account.'
  }
  return ''
}
