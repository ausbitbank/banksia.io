import { operationSummary, queueOperations } from 'src/services/queue/queue'
import {
  GUARD_CONFIRMATION_PHRASE,
  evaluateQueueAction,
  loadGuardState,
  normalizeGuardPolicy,
  recordGuardAudit
} from './signingGuard'
import {
  createApprovalRequest,
  openApprovalWithPrf,
  requestApprovalAssertion,
  sealApprovalWithPrf,
  verifyApprovalEnvelope
} from './passkeyApprovals'
import { listPasskeySlots } from 'src/components/smartlock/store.js'

function guardNotify (vm, options) {
  try {
    vm?.$q?.notify?.(options)
  } catch {
    // A notify failure must never let an unapproved action proceed.
  }
}

export function signingOrigin () {
  try {
    return (typeof window !== 'undefined' && window.location && window.location.origin) || ''
  } catch {
    return ''
  }
}

function normalizeOperations (operations) {
  if (!Array.isArray(operations) || !operations.length) return []
  if (typeof operations[0] === 'string') return [operations]
  return operations
}

function enrolledCredential (account, preferredCredentialId = '') {
  try {
    const slots = listPasskeySlots(account)
    if (!Array.isArray(slots) || !slots.length) return preferredCredentialId ? { credentialId: preferredCredentialId, transports: [] } : {}
    const slot = preferredCredentialId
      ? slots.find(item => item.credentialId === preferredCredentialId)
      : slots[0]
    const match = slot || (preferredCredentialId ? { credentialId: preferredCredentialId, transports: [] } : slots[0])
    return {
      credentialId: match.credentialId,
      transports: Array.isArray(match.transports) ? match.transports : []
    }
  } catch {
    return preferredCredentialId ? { credentialId: preferredCredentialId, transports: [] } : {}
  }
}

/**
 * Create a digest-bound approval request, seal it with a passkey PRF
 * assertion, then open it again to prove the seal matches the request.
 */
export async function createPasskeyApproval ({
  account,
  keyType,
  operations,
  origin,
  now = Date.now()
}) {
  const approval = await createApprovalRequest({ account, keyType, operations, origin, now })
  const credential = enrolledCredential(account)
  const assertion = await requestApprovalAssertion({
    digest: approval.digest,
    ...credential
  })
  const token = await sealApprovalWithPrf({
    approval,
    prfOutput: assertion.prfOutput,
    credentialId: assertion.credentialId
  })
  const opened = await openApprovalWithPrf({
    token,
    prfOutput: assertion.prfOutput,
    account,
    keyType,
    operations,
    origin,
    now
  })
  return { token, opened, created: true }
}

/**
 * Accept a pasted approval token, validate its structure, request a PRF
 * assertion for its digest, and open the seal before allowing signing.
 */
export async function openPasskeyApproval ({
  token,
  account,
  keyType,
  operations,
  origin,
  now = Date.now()
}) {
  const envelope = await verifyApprovalEnvelope(token, { account, keyType, operations, origin, now })
  const credential = enrolledCredential(account, envelope.credentialId)
  const assertion = await requestApprovalAssertion({
    digest: envelope.digest,
    ...credential
  })
  const opened = await openApprovalWithPrf({
    token,
    prfOutput: assertion.prfOutput,
    account,
    keyType,
    operations,
    origin,
    now
  })
  return { token, opened, created: false }
}

export function promptGuardConfirmation (vm, action, evaluation) {
  return new Promise(resolve => {
    let settled = false
    const finish = value => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const q = vm?.$q
    if (!q || typeof q.dialog !== 'function') {
      finish(false)
      return
    }
    let dialog
    try {
      dialog = q.dialog({
        title: 'Banksia Guard: confirm this signing action',
        message: [
          evaluation?.summary || operationSummary(action),
          evaluation?.reasons?.length ? evaluation.reasons.join(' ') : '',
          `Type ${GUARD_CONFIRMATION_PHRASE} exactly to sign this action.`
        ].filter(Boolean).join(' '),
        prompt: {
          model: '',
          type: 'text',
          label: `Type ${GUARD_CONFIRMATION_PHRASE} to confirm`
        },
        persistent: true,
        ok: { label: 'Confirm', color: 'primary', noCaps: true },
        cancel: { label: 'Cancel', flat: true, noCaps: true }
      })
    } catch {
      finish(false)
      return
    }
    if (!dialog || typeof dialog.onOk !== 'function' || typeof dialog.onCancel !== 'function') {
      finish(false)
      return
    }
    dialog.onOk(value => {
      if (value === GUARD_CONFIRMATION_PHRASE) {
        finish(true)
        return
      }
      guardNotify(vm, {
        message: 'Confirmation phrase did not match. Nothing was sent.',
        color: 'orange',
        icon: 'shield',
        position: 'top',
        timeout: 4000
      })
      finish(false)
    })
    dialog.onCancel(() => finish(false))
  })
}

function promptApprovalToken (vm, action, evaluation) {
  return new Promise(resolve => {
    let settled = false
    const finish = value => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const q = vm?.$q
    if (!q || typeof q.dialog !== 'function') {
      finish({ ok: false, reason: 'Passkey approval requires a signing dialog on this device.' })
      return
    }
    let dialog
    try {
      dialog = q.dialog({
        title: 'Banksia Guard: passkey approval required',
        message: [
          evaluation?.summary || operationSummary(action),
          'This policy requires a digest-bound passkey approval for the exact account, key role, operations and origin.',
          'Paste a saved approval token JSON, or leave the field blank to create and seal a new approval with your passkey.'
        ].join(' '),
        prompt: {
          model: '',
          type: 'text',
          label: 'Approval token JSON (leave blank to create with passkey)'
        },
        persistent: true,
        ok: { label: 'Continue', color: 'primary', noCaps: true },
        cancel: { label: 'Cancel', flat: true, noCaps: true }
      })
    } catch {
      finish({ ok: false, reason: 'The passkey approval dialog could not be opened.' })
      return
    }
    if (!dialog || typeof dialog.onOk !== 'function' || typeof dialog.onCancel !== 'function') {
      finish({ ok: false, reason: 'The passkey approval dialog is unavailable.' })
      return
    }
    dialog.onOk(value => finish({ ok: true, tokenText: String(value ?? '').trim() }))
    dialog.onCancel(() => finish({ ok: false, cancelled: true }))
  })
}

export async function promptPasskeyApproval (vm, action, evaluation, origin = signingOrigin(), now = Date.now()) {
  const account = String(action?.[0] || vm?.loggedInUser || '').trim().toLowerCase()
  const keyType = Array.isArray(action) && typeof action[1] === 'string' ? action[1] : ''
  const operations = queueOperations(action)
  const choice = await promptApprovalToken(vm, action, evaluation)
  if (!choice.ok) return choice
  const request = { account, keyType, operations, origin, now }
  if (choice.tokenText) {
    try {
      const token = JSON.parse(choice.tokenText)
      return { ok: true, ...(await openPasskeyApproval({ token, ...request })) }
    } catch (error) {
      const reason = error instanceof SyntaxError
        ? 'Paste the approval token as valid JSON.'
        : (error?.message || 'The approval token could not be opened with this passkey.')
      return { ok: false, reason }
    }
  }
  try {
    return { ok: true, ...(await createPasskeyApproval(request)) }
  } catch (error) {
    return { ok: false, reason: error?.message || 'Passkey approval is unavailable on this device.' }
  }
}

/**
 * Enforce Banksia Guard before any signer or broadcast call. The action is the
 * ordinary queue action `[account, keyType, operations]`; direct signing pages
 * build the same shape so they share one gate. Returns `{ ok: true }` only
 * after confirmation, any required passkey approval, and the audit entry.
 */
export async function runGuardGate (vm, action, {
  auto = false,
  confirm,
  approval,
  origin = signingOrigin(),
  now = Date.now()
} = {}) {
  const actionOperations = queueOperations(action)
  if (!actionOperations.length) {
    return {
      ok: false,
      blocked: true,
      cancelled: false,
      evaluation: null,
      error: 'No signing operation was provided.'
    }
  }
  const account = String(action?.[0] || vm?.loggedInUser || '').trim().toLowerCase()
  const state = loadGuardState()
  const accountPolicy = normalizeGuardPolicy(state.policies[account])
  const evaluation = evaluateQueueAction({ account, policy: accountPolicy, action, origin, now })
  const auditBase = {
    account,
    keyType: Array.isArray(action) && typeof action[1] === 'string' ? action[1] : '',
    summary: evaluation.summary || operationSummary(action),
    timestamp: now,
    aggregate: evaluation.aggregate,
    reasons: evaluation.reasons,
    warnings: evaluation.warnings,
    origin
  }

  if (!evaluation.allow) {
    recordGuardAudit({ ...auditBase, decision: 'blocked' })
    guardNotify(vm, {
      message: 'Banksia Guard blocked this action: ' + (evaluation.reasons[0] || 'Signing policy did not approve it.'),
      caption: evaluation.reasons[1] || 'Review the policy on /guard.',
      color: 'red',
      icon: 'shield',
      position: 'top',
      timeout: 7000
    })
    return { ok: false, blocked: true, cancelled: false, evaluation, error: evaluation.reasons[0] || 'Signing policy did not approve it.' }
  }

  if (auto && evaluation.requiresConfirmation) {
    recordGuardAudit({ ...auditBase, decision: 'review-required' })
    guardNotify(vm, {
      message: 'Banksia Guard needs confirmation before this action can be sent.',
      caption: evaluation.reasons[0] || 'Auto-send is paused. Send this action manually from the queue.',
      color: 'orange',
      icon: 'shield',
      position: 'top',
      timeout: 7000
    })
    return { ok: false, blocked: false, cancelled: false, reviewRequired: true, evaluation, error: 'Banksia Guard needs confirmation before this action can be sent.' }
  }

  if (auto && evaluation.requiresPasskeyApproval) {
    const reason = 'Passkey approval requires a manual action on this device.'
    const blockedEvaluation = { ...evaluation, reasons: [reason, ...evaluation.reasons] }
    recordGuardAudit({ ...auditBase, decision: 'review-required', reasons: blockedEvaluation.reasons })
    guardNotify(vm, {
      message: 'Banksia Guard needs passkey approval before this action can be sent.',
      caption: reason,
      color: 'orange',
      icon: 'shield',
      position: 'top',
      timeout: 7000
    })
    return { ok: false, blocked: false, cancelled: false, reviewRequired: true, evaluation: blockedEvaluation, error: reason }
  }

  let confirmed = false
  if (evaluation.requiresConfirmation) {
    const approve = typeof confirm === 'function'
      ? confirm
      : (act, ev) => (typeof vm?.confirmGuard === 'function'
          ? vm.confirmGuard(act, ev)
          : promptGuardConfirmation(vm, act, ev))
    const approved = await approve(action, evaluation)
    if (!approved) {
      recordGuardAudit({ ...auditBase, decision: 'cancelled' })
      guardNotify(vm, {
        message: 'Cancelled — Banksia Guard confirmation was not entered.',
        color: 'orange',
        icon: 'shield',
        position: 'top',
        timeout: 4000
      })
      return { ok: false, blocked: false, cancelled: true, evaluation, error: 'Banksia Guard confirmation was cancelled.' }
    }
    confirmed = true
  }

  let approvalResult = null
  if (evaluation.requiresPasskeyApproval) {
    const outcome = typeof approval === 'function'
      ? await approval(action, evaluation, { origin, now })
      : await promptPasskeyApproval(vm, action, evaluation, origin, now)
    if (!outcome || outcome.ok !== true || !outcome.opened) {
      if (outcome?.cancelled) {
        recordGuardAudit({ ...auditBase, decision: 'cancelled' })
        guardNotify(vm, {
          message: 'Cancelled — passkey approval was not provided.',
          color: 'orange',
          icon: 'shield',
          position: 'top',
          timeout: 4000
        })
        return { ok: false, blocked: false, cancelled: true, evaluation, error: 'Passkey approval was cancelled.' }
      }
      const reason = outcome?.reason || 'Passkey approval is unavailable on this device.'
      const blockedEvaluation = { ...evaluation, reasons: [reason, ...evaluation.reasons] }
      recordGuardAudit({ ...auditBase, decision: 'blocked', reasons: blockedEvaluation.reasons })
      guardNotify(vm, {
        message: 'Banksia Guard blocked this action: ' + reason,
        caption: 'No signer was called because passkey approval is required.',
        color: 'red',
        icon: 'shield',
        position: 'top',
        timeout: 7000
      })
      return { ok: false, blocked: true, cancelled: false, evaluation: blockedEvaluation, error: reason }
    }
    approvalResult = outcome
  }

  const decision = approvalResult ? 'approved' : (confirmed ? 'confirmed' : 'allowed')
  const auditEntry = recordGuardAudit({ ...auditBase, decision })
  if (!auditEntry && accountPolicy.enabled) {
    const error = 'Could not save the Banksia Guard audit record, so nothing was signed.'
    const blockedEvaluation = { ...evaluation, reasons: [error, ...evaluation.reasons] }
    guardNotify(vm, {
      message: 'Banksia Guard blocked this action: ' + error,
      color: 'red',
      icon: 'shield',
      position: 'top',
      timeout: 7000
    })
    return { ok: false, blocked: true, cancelled: false, evaluation: blockedEvaluation, error }
  }
  return {
    ok: true,
    blocked: false,
    cancelled: false,
    evaluation,
    ...(approvalResult ? { approval: approvalResult } : {})
  }
}

/**
 * Page-facing wrapper for direct signing pages: builds the queue action from
 * the signer, key role and exact operations, then runs the shared gate.
 */
export function guardDirectSigning (vm, { account, keyType, operations, origin, confirm, approval, now } = {}) {
  const owner = String(account || vm?.loggedInUser || '').trim().toLowerCase()
  const ops = normalizeOperations(operations)
  if (!owner || !keyType || !ops.length) {
    return Promise.resolve({
      ok: false,
      blocked: true,
      cancelled: false,
      evaluation: null,
      error: 'No signing operation was provided.'
    })
  }
  const action = [owner, keyType, ops]
  return runGuardGate(vm, action, { origin, confirm, approval, now })
}
