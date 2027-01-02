// Pure helpers for the signing queue UI.
//
// User-facing labels and summaries are localized through src/i18n. Keep the
// English catalog wording stable because operation summaries are also shown in
// signing guard prompts and unit tests.
// Queue actions stay in the existing `[owner, keyType, operation]` shape so
// every caller can keep using addToQueue. A batch action carries an array of
// operations instead of one operation: `[owner, keyType, [operation, ...]]`.
// One queue entry is always one atomic transaction. The store keeps each action
// and its metadata together in `queueEntries`; these helpers still accept a
// meta array for callers that only have the derived view.

import { formatNumber, t } from '../../i18n'

export const QUEUE_STATUS = {
  PENDING: 'pending',
  BROADCASTING: 'broadcasting',
  SENT: 'sent',
  FAILED: 'failed'
}

export const QUEUE_STATUSES = Object.values(QUEUE_STATUS)

const STATUS_META = {
  [QUEUE_STATUS.PENDING]: { labelKey: 'queue.status.queued', color: 'grey', icon: 'schedule' },
  [QUEUE_STATUS.BROADCASTING]: { labelKey: 'queue.status.sending', color: 'blue', icon: 'sync' },
  [QUEUE_STATUS.SENT]: { labelKey: 'queue.status.sent', color: 'green', icon: 'check_circle' },
  [QUEUE_STATUS.FAILED]: { labelKey: 'queue.status.failed', color: 'red', icon: 'error' }
}

const KEY_REQUIREMENTS = {
  posting: {
    key: 'posting',
    labelKey: 'queue.key.posting.label',
    shortLabelKey: 'queue.key.posting.short',
    color: 'green',
    icon: 'lock',
    summaryKey: 'queue.key.posting.summary',
    detailKey: 'queue.key.posting.detail'
  },
  active: {
    key: 'active',
    labelKey: 'queue.key.active.label',
    shortLabelKey: 'queue.key.active.short',
    color: 'orange',
    icon: 'lock',
    summaryKey: 'queue.key.active.summary',
    detailKey: 'queue.key.active.detail'
  }
}

// Known `custom_json` namespaces get a plain-language label; anything else
// keeps the id so the queue never reports an anonymous "App action".
const CUSTOM_JSON_LABELS = {
  follow: 'queue.customJson.follow',
  community: 'queue.customJson.community',
  notify: 'queue.customJson.notify',
  rc: 'queue.customJson.rc',
  polls: 'queue.customJson.polls',
  'ssc-mainnet-hive': 'queue.customJson.hiveEngine',
  'banksia.vault.reader_key': 'queue.customJson.vaultReaderKey',
  v4vapp_transfer: 'queue.customJson.keepsats',
  v4vapp_notification: 'queue.customJson.keepsats'
}

const OPERATION_LABELS = {
  vote: 'queue.op.vote',
  comment: 'queue.op.comment',
  delete_comment: 'queue.op.deleteComment',
  transfer: 'queue.op.transfer',
  transfer_to_vesting: 'queue.op.powerUp',
  withdraw_vesting: 'queue.op.powerDown',
  transfer_to_savings: 'queue.op.depositSavings',
  transfer_from_savings: 'queue.op.withdrawSavings',
  cancel_transfer_from_savings: 'queue.op.cancelSavingsWithdrawal',
  convert: 'queue.op.convertHbdHive',
  collateralized_convert: 'queue.op.convertHiveHbd',
  limit_order_create: 'queue.op.createLimitOrder',
  limit_order_cancel: 'queue.op.cancelLimitOrder',
  claim_reward_balance: 'queue.op.claimRewards',
  account_witness_vote: 'queue.op.witnessVote',
  account_witness_proxy: 'queue.op.votingProxy',
  witness_update: 'queue.op.witnessUpdate',
  account_update: 'queue.op.accountUpdate',
  account_update2: 'queue.op.accountUpdate',
  delegate_vesting_shares: 'queue.op.delegateHp',
  custom_json: 'queue.op.appAction',
  update_proposal_votes: 'queue.op.proposalVote',
  recurrent_transfer: 'queue.op.recurringTransfer'
}

/**
 * A posting-authority `account_update2` may only touch posting metadata. Hive
 * treats an empty legacy `json_metadata` as "unchanged"; echoing the current
 * value back silently escalates the operation to active authority. Repair any
 * already-queued item (for example a failed retry from an older build) before
 * it can be broadcast again.
 *
 * `comment_options` must always carry an `extensions` array. hive-tx throws
 * while serialising a missing field, which Keychain reports as the generic
 * "An error occured while signing the transaction". Repair queued posts from
 * older builds so retrying them does not need a fresh draft.
 */
function isValidOperation (operation) {
  return Array.isArray(operation) &&
    operation.length >= 2 &&
    typeof operation[0] === 'string' &&
    operation[1] !== null &&
    typeof operation[1] === 'object' &&
    !Array.isArray(operation[1])
}

function normalizeQueueOperation (operation, keyType) {
  if (keyType !== 'posting' || !Array.isArray(operation)) return operation

  if (operation[0] === 'account_update2') {
    const data = operation[1]
    if (!data || typeof data !== 'object' || !data.json_metadata) return operation
    return ['account_update2', { ...data, json_metadata: '' }]
  }

  if (operation[0] === 'comment') {
    const data = operation[1]
    const options = data && data.comment_options
    if (!options || typeof options !== 'object' || Array.isArray(options.extensions)) return operation
    return ['comment', {
      ...data,
      comment_options: { ...options, extensions: [] }
    }]
  }

  return operation
}

export const MAX_QUEUE_BATCH_OPERATIONS = 100

export function isBatchAction (action) {
  return Array.isArray(action) &&
    action.length === 3 &&
    Array.isArray(action[2]) &&
    Array.isArray(action[2][0])
}

/**
 * The operations in a queue action, whether it is a legacy single operation or
 * a batch. Malformed/empty payloads return an empty list.
 */
export function queueOperations (action) {
  if (!Array.isArray(action) || action.length !== 3) return []
  const payload = action[2]
  if (!Array.isArray(payload) || payload.length === 0) return []
  if (typeof payload[0] === 'string') return [payload]
  if (Array.isArray(payload[0])) return payload
  return []
}

export function operationCount (action) {
  return queueOperations(action).length
}

/** Validate the structural and encrypted-memo rules for a batch payload. */
export function batchOperationError (operations) {
  if (!Array.isArray(operations) || operations.length === 0) {
    return t('queue.error.batchEmpty')
  }
  if (operations.length > MAX_QUEUE_BATCH_OPERATIONS) {
    return t('queue.error.batchTooLarge', { max: MAX_QUEUE_BATCH_OPERATIONS })
  }
  for (const operation of operations) {
    if (!isValidOperation(operation)) return t('queue.error.malformedBatchOperation')
    if (operation[0] === 'transfer' && String(operation[1]?.memo || '').startsWith('#')) {
      return t('queue.error.encryptedMemoBatch')
    }
  }
  return ''
}

export function normalizeQueueAction (action) {
  if (!Array.isArray(action) || action.length !== 3) return action
  const [owner, keyType, payload] = action
  if (!Array.isArray(payload)) return action

  if (payload.length > 0 && Array.isArray(payload[0])) {
    let changed = false
    const normalized = payload.map(operation => {
      const next = normalizeQueueOperation(operation, keyType)
      if (next !== operation) changed = true
      return next
    })
    return changed ? [owner, keyType, normalized] : action
  }

  const normalized = normalizeQueueOperation(payload, keyType)
  return normalized === payload ? action : [owner, keyType, normalized]
}

const REBLOG_ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/

/**
 * The `follow`/`reblog` operation Hivemind reads to show a post on an account's
 * blog and in their followers' feeds. Used for the composer's "also reblog to
 * my blog" option and by the standalone reblog control.
 *
 * @param {{ account?: string, author?: string, permlink?: string, remove?: boolean }} [input]
 */
export function reblogOperation ({ account, author, permlink, remove = false } = {}) {
  const owner = String(account || '').trim().toLowerCase()
  const targetAuthor = String(author || '').trim().toLowerCase()
  const targetPermlink = String(permlink || '').trim()
  if (!REBLOG_ACCOUNT_RE.test(owner)) throw new Error(t('queue.error.reblogAccountRequired'))
  if (!targetAuthor || !targetPermlink) throw new Error(t('queue.error.reblogPostRequired'))
  const payload = ['reblog', {
    account: owner,
    author: targetAuthor,
    permlink: targetPermlink,
    ...(remove ? { delete: 'delete' } : {})
  }]
  return ['custom_json', {
    required_auths: [],
    required_posting_auths: [owner],
    id: 'follow',
    json: JSON.stringify(payload)
  }]
}

/**
 * Expand one queued operation into the exact chain operations to broadcast.
 * A queued `comment` may carry app-only markers and nested `comment_options`:
 * `_edit` labels an edit, `_reblog` asks for a same-transaction self-reblog,
 * and `comment_options` is a separate on-chain operation. Keeping the reblog
 * in the same transaction guarantees Hivemind sees the post first; a second
 * queue item could be reblogged before the post is indexed.
 */
export function expandQueueOperation (operation, owner = '') {
  if (!Array.isArray(operation) || typeof operation[0] !== 'string' || !operation[1] || typeof operation[1] !== 'object') {
    throw new Error(t('queue.error.invalidOperation'))
  }
  const normalized = JSON.parse(JSON.stringify(operation))
  const operations = [normalized]
  if (normalized[0] !== 'comment') return operations

  const body = normalized[1]
  const wantsReblog = body._reblog === true
  delete body._edit
  delete body._reblog

  if (body.comment_options) {
    const options = body.comment_options
    delete body.comment_options
    operations.push(['comment_options', {
      ...options,
      extensions: Array.isArray(options.extensions) ? options.extensions : []
    }])
  }
  if (wantsReblog) {
    const account = String(owner || body.author || '').trim().toLowerCase()
    const author = String(body.author || '').trim().toLowerCase()
    if (account !== author) {
      throw new Error(t('queue.error.selfReblogOwner'))
    }
    operations.push(reblogOperation({
      account,
      author,
      permlink: body.permlink
    }))
  }
  return operations
}

/**
 * Expand every queued operation, preserving order. A batch is one transaction,
 * so comment options/reblogs stay in the same expanded list.
 */
export function expandQueueOperations (operations, owner = '') {
  if (!Array.isArray(operations) || operations.length === 0) {
    throw new Error(t('queue.error.invalidOperation'))
  }
  const expanded = []
  for (const operation of operations) {
    expanded.push(...expandQueueOperation(operation, owner))
  }
  return expanded
}

/** Expand a single-operation or batch queue action into chain operations. */
export function expandQueueAction (action, owner = '') {
  const operations = queueOperations(action)
  if (!operations.length) throw new Error(t('queue.error.invalidOperation'))
  if (isBatchAction(action)) {
    const error = batchOperationError(operations)
    if (error) throw new Error(error)
  }
  return expandQueueOperations(operations, owner)
}

/**
 * How a queued `comment` should be handed to Keychain.
 *
 * `requestPost` is convenient for normal top-level posts because it also adds
 * comment options, but Keychain returns "incomplete" for a top-level comment
 * with no `comment_options` (the Vault product and container). Replies and
 * edits already require the exact raw operation. Send those through
 * `requestBroadcast` instead of guessing at requestPost's defaults.
 *
 * @returns {'raw'|'post'}
 */
export function commentBroadcastMode (operation) {
  if (!Array.isArray(operation) || operation[0] !== 'comment') return 'raw'
  const data = operation[1] && typeof operation[1] === 'object' ? operation[1] : {}
  if (data._edit === true || data._reblog === true) return 'raw'
  if (data.parent_author) return 'raw'
  if (!data.comment_options) return 'raw'
  return 'post'
}

export function operationType (action) {
  if (isBatchAction(action)) return 'batch'
  const op = Array.isArray(action) ? action[2] : null
  return Array.isArray(op) ? op[0] : ''
}

export function operationData (action) {
  if (isBatchAction(action)) return {}
  const op = Array.isArray(action) ? action[2] : null
  return Array.isArray(op) && op[1] && typeof op[1] === 'object' ? op[1] : {}
}

export function operationLabel (action) {
  if (isBatchAction(action)) {
    const count = queueOperations(action).length
    return t('queue.batchLabel', { count })
  }
  const type = operationType(action)
  if (type === 'custom_json') {
    const id = String(operationData(action)?.id || '')
    if (CUSTOM_JSON_LABELS[id]) return t(CUSTOM_JSON_LABELS[id])
    if (id) return t('queue.summary.customJsonFallback', { id })
  }
  return OPERATION_LABELS[type] ? t(OPERATION_LABELS[type]) : (type.replace(/_/g, ' ') || t('queue.op.action'))
}

/**
 * Keychain's requestPost expects json_metadata as a JSON string. Queue items
 * already store the operation's metadata as a string, so only stringify raw
 * objects; double-encoding would make tags and cross-post metadata unreadable.
 */
export function postMetadataArgument (value) {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  try {
    return JSON.stringify(value)
  } catch {
    return ''
  }
}

// A tiny duplicate of the keepsats label rules keeps the keepsats parser out of
// the main bundle; the operation builders live in services/keepsats.js.
function keepsatsSummary (data = {}) {
  if (data.id !== 'v4vapp_transfer' && data.id !== 'v4vapp_notification') return ''
  let json = data.json
  if (typeof json === 'string') {
    try {
      json = JSON.parse(json)
    } catch {
      json = null
    }
  }
  if (!json || typeof json !== 'object') return t('queue.summary.keepsatsAction')
  if (data.id === 'v4vapp_notification') {
    return json.parent_id
      ? t('queue.summary.keepsatsNotificationWithId', { id: json.parent_id })
      : t('queue.summary.keepsatsNotification')
  }
  const memo = String(json.memo || '')
  if (/^lnbc[0-9a-z]+$/i.test(memo)) return t('queue.summary.keepsatsPayInvoice')
  if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(memo)) return t('queue.summary.keepsatsSendTo', { target: memo })
  if (/^#HBD\b/i.test(memo)) return t('queue.summary.keepsatsConvertHbd')
  if (/^#HIVE\b/i.test(memo)) return t('queue.summary.keepsatsConvertHive')
  if (json.to_account && json.to_account !== 'v4vapp') return t('queue.summary.keepsatsSendTo', { target: '@' + json.to_account })
  return t('queue.summary.keepsatsAction')
}

function shorten (value, max = 70) {
  const text = String(value || '')
  return text.length > max ? text.slice(0, max - 1) + '…' : text
}

function mention (author, permlink) {
  if (!author) return ''
  return '@' + author + (permlink ? '/' + shorten(permlink, 28) : '')
}

function rcDelegationSummary (data = {}) {
  if (data?.id !== 'rc') return ''
  try {
    const parsed = JSON.parse(data.json)
    if (!Array.isArray(parsed) || parsed[0] !== 'delegate_rc') return ''
    const body = parsed[1] || {}
    const targets = Array.isArray(body.delegatees) ? body.delegatees : []
    if (!targets.length) return ''
    return t('queue.summary.rcDelegate', {
      amount: formatNumber(Number(body.max_rc || 0)),
      targets: targets.map(name => '@' + name).join(', ')
    })
  } catch {
    return ''
  }
}

function parseCustomJson (data) {
  let json = data?.json
  if (typeof json === 'string') {
    try {
      json = JSON.parse(json)
    } catch {
      return null
    }
  }
  return json && typeof json === 'object' ? json : null
}

function followSummary (data) {
  const parsed = parseCustomJson(data)
  if (!Array.isArray(parsed)) return ''
  const [action, body = {}] = parsed

  if (action === 'reblog') {
    const target = mention(body.author, body.permlink)
    if (!target) return ''
    return t(body.delete ? 'queue.summary.removeReblog' : 'queue.summary.reblog', { target })
  }
  if (action !== 'follow') return ''

  const target = body.following || body.account
  if (!target) return ''
  const what = Array.isArray(body.what) ? body.what : []
  if (what.includes('blacklist') || what.includes('follow_blacklist')) return t('queue.summary.blacklist', { target: '@' + target })
  if (what.includes('follow_muted')) return t('queue.summary.mute', { target: '@' + target })
  if (what.includes('ignore')) return t('queue.summary.ignore', { target: '@' + target })
  if (what.includes('blog')) return t('queue.summary.follow', { target: '@' + target })
  return t('queue.summary.unfollow', { target: '@' + target })
}

function communitySummary (data) {
  const parsed = parseCustomJson(data)
  if (!Array.isArray(parsed)) return ''
  const [action, body = {}] = parsed
  const community = body.community
  if (!community) return ''
  const member = t('queue.summary.member')
  const target = body.account ? '@' + body.account : member
  const post = body.permlink ? shorten(body.permlink, 28) : ''
  const postTarget = [target, post].filter(Boolean).join('/')
  const params = { community: '@' + community, target, post: postTarget, role: body.role || member }
  switch (action) {
    case 'subscribe':
      return t('queue.summary.communitySubscribe', params)
    case 'unsubscribe':
      return t('queue.summary.communityUnsubscribe', params)
    case 'updateProps':
      return t('queue.summary.communityUpdateProps', params)
    case 'setRole':
      return t('queue.summary.communitySetRole', params)
    case 'setUserTitle':
      return t('queue.summary.communitySetTitle', params)
    case 'mutePost':
      return t('queue.summary.communityMutePost', params)
    case 'unmutePost':
      return t('queue.summary.communityUnmutePost', params)
    case 'pinPost':
      return t('queue.summary.communityPinPost', params)
    case 'unpinPost':
      return t('queue.summary.communityUnpinPost', params)
    case 'flagPost':
      return t('queue.summary.communityFlagPost', params)
    default:
      return t('queue.summary.communityUpdate', params)
  }
}

function notifySummary (data) {
  const parsed = parseCustomJson(data)
  if (!Array.isArray(parsed) || parsed[0] !== 'setLastRead') return ''
  return t('queue.summary.markNotificationsRead')
}

function hiveEngineSummary (data) {
  const parsed = parseCustomJson(data)
  if (!parsed || typeof parsed !== 'object' || !parsed.contractAction) return ''
  const body = parsed.contractPayload && typeof parsed.contractPayload === 'object'
    ? parsed.contractPayload
    : {}
  const symbol = String(body.symbol || '')
  const quantity = String(body.quantity || '')
  const tokens = t('queue.summary.tokens')
  const amount = quantity ? quantity + (symbol ? ' ' + symbol : '') : symbol
  const displayAmount = amount || tokens

  switch (parsed.contractAction) {
    case 'buy':
      return t('queue.summary.engineBuy', { amount: displayAmount })
    case 'sell':
      return t('queue.summary.engineSell', { amount: displayAmount })
    case 'cancel':
      return body.id
        ? t('queue.summary.engineCancelWithId', { id: body.id })
        : t('queue.summary.engineCancel')
    case 'transfer':
      if (body.to) return t('queue.summary.engineTransferTo', { amount: displayAmount, account: '@' + body.to })
      return t('queue.summary.engineTransfer', { amount: displayAmount })
    case 'stake':
      if (body.to) return t('queue.summary.engineStakeFor', { amount: displayAmount, account: '@' + body.to })
      return t('queue.summary.engineStake', { amount: displayAmount })
    case 'unstake':
      return t('queue.summary.engineUnstake', { amount: displayAmount })
    default:
      return t('queue.summary.engineOther', { action: parsed.contractAction })
  }
}

function customJsonSummary (data = {}) {
  switch (data.id) {
    case 'rc':
      return rcDelegationSummary(data)
    case 'v4vapp_transfer':
    case 'v4vapp_notification':
      return keepsatsSummary(data)
    case 'follow':
      return followSummary(data)
    case 'community':
      return communitySummary(data)
    case 'notify':
      return notifySummary(data)
    case 'ssc-mainnet-hive':
      return hiveEngineSummary(data)
    case 'banksia.vault.reader_key':
      return t('queue.summary.updateVaultReaderKey')
    default:
      return ''
  }
}

function baseOperationSummary (action) {
  const type = operationType(action)
  const data = operationData(action)

  switch (type) {
    case 'vote':
      return t('queue.summary.vote', { target: mention(data.author, data.permlink) })
    case 'comment':
      // An edit is a `comment` operation targeted at the same permlink. It has
      // no comment_options and either matches an existing parent or carries an
      // explicit edit marker from the composer.
      if (data._edit) {
        return data.parent_author
          ? t('queue.summary.editReply', { target: mention(data.parent_author, data.parent_permlink) })
          : t('queue.summary.edit', { post: shorten(data.title || data.permlink || t('queue.summary.aPost'), 58) })
      }
      if (data.parent_author) return t('queue.summary.reply', { target: mention(data.parent_author, data.parent_permlink) })
      return t('queue.summary.publish', { post: shorten(data.title || data.permlink || t('queue.summary.aPost'), 58) })
    case 'delete_comment':
      return t('queue.summary.delete', { target: mention(data.author, data.permlink) })
    case 'transfer':
      if (data.to === 'v4vapp' && /#sats\b/i.test(String(data.memo || ''))) {
        return t('queue.summary.keepsatsDeposit', { amount: data.amount || '' })
      }
      if (data.to === 'v4vapp' && /lnbc[0-9a-z]+/i.test(String(data.memo || ''))) {
        return t('queue.summary.payLightningInvoice', { currency: String(data.amount || '').split(/\s+/)[1] || '' })
      }
      return t('queue.summary.transfer', {
        amount: data.amount || t('queue.summary.transferFallback'),
        to: data.to || t('queue.summary.unknownAccount')
      })
    case 'transfer_to_vesting':
      return data.to
        ? t('queue.summary.powerUpTo', { amount: data.amount || 'HIVE', to: '@' + data.to })
        : t('queue.summary.powerUp', { amount: data.amount || 'HIVE' })
    case 'withdraw_vesting':
      return t('queue.summary.powerDown', { shares: data.vesting_shares || 'HP' })
    case 'transfer_to_savings':
      return t('queue.summary.depositSavings', { amount: data.amount || '' })
    case 'transfer_from_savings':
      return t('queue.summary.withdrawSavings', { amount: data.amount || '' })
    case 'cancel_transfer_from_savings':
      return t('queue.summary.cancelSavingsWithdrawal', { id: data.request_id ?? '' })
    case 'limit_order_create':
      return t('queue.summary.limitOrder', {
        sell: data.amount_to_sell || t('queue.summary.order'),
        min: data.min_to_receive || ''
      })
    case 'limit_order_cancel':
      return t('queue.summary.cancelOrder', { id: data.orderid ?? '' })
    case 'convert':
      return t('queue.summary.convertToHive', { amount: data.amount || 'HBD' })
    case 'collateralized_convert':
      return t('queue.summary.convertToHbd', { amount: data.amount || 'HIVE' })
    case 'claim_reward_balance':
      return t('queue.summary.claimRewards')
    case 'account_witness_vote':
      return t(data.approve ? 'queue.summary.voteWitness' : 'queue.summary.unvoteWitness', {
        witness: data.witness || t('queue.summary.witnessFallback')
      })
    case 'account_witness_proxy':
      return data.proxy
        ? t('queue.summary.setProxy', { proxy: '@' + data.proxy })
        : t('queue.summary.clearProxy')
    case 'witness_update':
      return t('queue.summary.witnessUpdate')
    case 'account_update':
    case 'account_update2':
      return t('queue.summary.accountUpdate')
    case 'delegate_vesting_shares':
      return t('queue.summary.delegate', {
        shares: data.vesting_shares || 'HP',
        delegatee: data.delegatee || ''
      })
    case 'custom_json': {
      return customJsonSummary(data) || t('queue.summary.customJsonFallback', { id: data.id || 'custom' })
    }
    case 'update_proposal_votes':
      return t('queue.summary.updateProposalVotes')
    default:
      return operationLabel(action)
  }
}

function singleOperationSummary (action) {
  const summary = baseOperationSummary(action)
  if (operationType(action) === 'comment' && operationData(action)._reblog === true) {
    return t('queue.summary.withReblog', { summary })
  }
  return summary
}

/** A short human summary of the queued operation, independent of the raw JSON. */
export function operationSummary (action) {
  if (isBatchAction(action)) {
    return queueOperations(action)
      .map(operation => singleOperationSummary([action[0], action[1], operation]))
      .join(' • ')
  }
  return singleOperationSummary(action)
}

export function keyRequirement (action) {
  const type = typeof action === 'string' ? action : (Array.isArray(action) ? action[1] : '')
  const requirement = KEY_REQUIREMENTS[type]
  if (requirement) {
    return {
      key: requirement.key,
      color: requirement.color,
      icon: requirement.icon,
      label: t(requirement.labelKey),
      shortLabel: t(requirement.shortLabelKey),
      summary: t(requirement.summaryKey),
      detail: t(requirement.detailKey)
    }
  }
  return {
    key: type || 'unknown',
    label: type ? t('queue.key.unknownLabel', { type }) : t('queue.key.unknown'),
    shortLabel: type || t('queue.key.unknownShort'),
    color: 'grey',
    icon: 'help_outline',
    summary: t('queue.key.unknownSummary'),
    detail: ''
  }
}

export function statusMeta (status) {
  const meta = STATUS_META[status] || STATUS_META[QUEUE_STATUS.PENDING]
  return { label: t(meta.labelKey), color: meta.color, icon: meta.icon }
}

export function createQueueMeta (now = Date.now(), { manualOnly = false } = {}) {
  const meta = {
    status: QUEUE_STATUS.PENDING,
    error: '',
    txId: '',
    addedAt: now,
    updatedAt: now,
    // A fresh item has not been handed to the signer yet. Items that fail
    // before any broadcast (offline, authority) stay safely retryable.
    attempted: false
  }
  if (manualOnly) meta.manualOnly = true
  return meta
}

export function normalizeQueueMetaEntry (entry, now = Date.now()) {
  if (!entry || typeof entry !== 'object') return createQueueMeta(now)
  const status = QUEUE_STATUSES.includes(entry.status) ? entry.status : QUEUE_STATUS.PENDING
  const normalized = {
    status,
    error: typeof entry.error === 'string' ? entry.error : '',
    txId: typeof entry.txId === 'string' ? entry.txId : '',
    addedAt: Number.isFinite(Number(entry.addedAt)) ? Number(entry.addedAt) : now,
    updatedAt: Number.isFinite(Number(entry.updatedAt)) ? Number(entry.updatedAt) : now
  }
  // Recorded when a broadcast starts so a failed active item can be reconciled
  // against account history before it is retried.
  if (Number.isFinite(Number(entry.attemptedAt)) && Number(entry.attemptedAt) > 0) {
    normalized.attemptedAt = Number(entry.attemptedAt)
  }
  // Whether the item was ever handed to the signer. Legacy metadata has no
  // flag: treat failed items (and any entry with an attempt time) as attempted
  // so an interrupted broadcast still fails closed, while new offline or
  // authority failures remain directly retryable.
  normalized.attempted = typeof entry.attempted === 'boolean'
    ? entry.attempted
    : status === QUEUE_STATUS.FAILED || Boolean(normalized.attemptedAt)
  if (entry.manualOnly === true) normalized.manualOnly = true
  return normalized
}

/** Keep metadata aligned with queue items, including legacy queues with no meta. */
export function normalizeQueueMeta (items, meta, now = Date.now()) {
  const size = Array.isArray(items) ? items.length : 0
  return Array.from({ length: size }, (_, index) => normalizeQueueMetaEntry(meta?.[index], now))
}

export function queueCounts (meta) {
  const counts = {
    pending: 0,
    broadcasting: 0,
    sent: 0,
    failed: 0,
    active: 0,
    total: Array.isArray(meta) ? meta.length : 0
  }
  for (const entry of Array.isArray(meta) ? meta : []) {
    const status = QUEUE_STATUSES.includes(entry?.status) ? entry.status : QUEUE_STATUS.PENDING
    counts[status] += 1
  }
  counts.active = counts.pending + counts.broadcasting + counts.failed
  return counts
}

export function canBroadcast (status) {
  return status === QUEUE_STATUS.PENDING || status === QUEUE_STATUS.FAILED
}

export function canRemove (status) {
  return status !== QUEUE_STATUS.BROADCASTING
}

export function isComplete (status) {
  return status === QUEUE_STATUS.SENT
}

/**
 * First item that may be broadcast. Auto-send skips failed items until retried,
 * and never auto-broadcasts explicitly held `manualOnly` actions.
 */
export function nextActionableIndex (meta, { includeFailed = false, skip = [], auto = false } = {}) {
  if (!Array.isArray(meta)) return -1
  const skipped = new Set(skip)
  for (let index = 0; index < meta.length; index++) {
    if (skipped.has(index)) continue
    const entry = normalizeQueueMetaEntry(meta[index])
    if (auto && entry.manualOnly) continue
    if (entry.status === QUEUE_STATUS.PENDING) return index
    if (includeFailed && entry.status === QUEUE_STATUS.FAILED) return index
  }
  return -1
}

export function queueBadgeCount (meta) {
  const counts = queueCounts(meta)
  return counts.pending + counts.broadcasting + counts.failed
}
