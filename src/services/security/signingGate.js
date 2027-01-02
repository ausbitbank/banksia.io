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
import { t } from '../../i18n'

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
        title: t('signingGate.confirm.title'),
        message: [
          evaluation?.summary || operationSummary(action),
          evaluation?.reasons?.length ? evaluation.reasons.join(' ') : '',
          t('signingGate.confirm.phraseMessage', { phrase: GUARD_CONFIRMATION_PHRASE })
        ].filter(Boolean).join(' '),
        prompt: {
          model: '',
          type: 'text',
          label: t('signingGate.confirm.phraseLabel', { phrase: GUARD_CONFIRMATION_PHRASE })
        },
        persistent: true,
        ok: { label: t('skinStudio.confirm'), color: 'primary', noCaps: true },
        cancel: { label: t('common.cancel'), flat: true, noCaps: true }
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
        message: t('signingGate.confirm.mismatch'),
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
      finish({ ok: false, reason: t('signingGate.passkey.dialogRequired') })
      return
    }
    let dialog
    try {
      dialog = q.dialog({
        title: t('signingGate.passkey.title'),
        message: [
          evaluation?.summary || operationSummary(action),
          t('signingGate.passkey.policyMessage'),
          t('signingGate.passkey.tokenHelp')
        ].join(' '),
        prompt: {
          model: '',
          type: 'text',
          label: t('signingGate.passkey.tokenLabel')
        },
        persistent: true,
        ok: { label: t('claim.continue'), color: 'primary', noCaps: true },
        cancel: { label: t('common.cancel'), flat: true, noCaps: true }
      })
    } catch {
      finish({ ok: false, reason: t('signingGate.passkey.dialogOpenFailed') })
      return
    }
    if (!dialog || typeof dialog.onOk !== 'function' || typeof dialog.onCancel !== 'function') {
      finish({ ok: false, reason: t('signingGate.passkey.dialogUnavailable') })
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
        ? t('signingGate.passkey.invalidJson')
        : (error?.message || t('signingGate.passkey.openFailed'))
      return { ok: false, reason }
    }
  }
  try {
    return { ok: true, ...(await createPasskeyApproval(request)) }
  } catch (error) {
    return { ok: false, reason: error?.message || t('signingGate.passkey.unavailable') }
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
      error: t('signingGate.noOperation')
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
      message: t('signingGate.blocked', {
        reason: evaluation.reasons[0] || t('signingGate.policyDidNotApprove')
      }),
      caption: evaluation.reasons[1] || t('signingGate.reviewPolicy'),
      color: 'red',
      icon: 'shield',
      position: 'top',
      timeout: 7000
    })
    return { ok: false, blocked: true, cancelled: false, evaluation, error: evaluation.reasons[0] || t('signingGate.policyDidNotApprove') }
  }

  if (auto && evaluation.requiresConfirmation) {
    recordGuardAudit({ ...auditBase, decision: 'review-required' })
    guardNotify(vm, {
      message: t('signingGate.confirmationRequired'),
      caption: evaluation.reasons[0] || t('signingGate.autoSendPaused'),
      color: 'orange',
      icon: 'shield',
      position: 'top',
      timeout: 7000
    })
    return { ok: false, blocked: false, cancelled: false, reviewRequired: true, evaluation, error: t('signingGate.confirmationRequired') }
  }

  if (auto && evaluation.requiresPasskeyApproval) {
    const reason = t('signingGate.passkey.manualAction')
    const blockedEvaluation = { ...evaluation, reasons: [reason, ...evaluation.reasons] }
    recordGuardAudit({ ...auditBase, decision: 'review-required', reasons: blockedEvaluation.reasons })
    guardNotify(vm, {
      message: t('signingGate.passkey.requiredMessage'),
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
        message: t('signingGate.confirm.cancelledNotice'),
        color: 'orange',
        icon: 'shield',
        position: 'top',
        timeout: 4000
      })
      return { ok: false, blocked: false, cancelled: true, evaluation, error: t('signingGate.confirm.cancelledError') }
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
          message: t('signingGate.passkey.cancelledNotice'),
          color: 'orange',
          icon: 'shield',
          position: 'top',
          timeout: 4000
        })
        return { ok: false, blocked: false, cancelled: true, evaluation, error: t('signingGate.passkey.cancelledError') }
      }
      const reason = outcome?.reason || t('signingGate.passkey.unavailable')
      const blockedEvaluation = { ...evaluation, reasons: [reason, ...evaluation.reasons] }
      recordGuardAudit({ ...auditBase, decision: 'blocked', reasons: blockedEvaluation.reasons })
      guardNotify(vm, {
        message: t('signingGate.blocked', { reason }),
        caption: t('signingGate.passkey.noSignerCalled'),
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
    const error = t('signingGate.auditSaveFailed')
    const blockedEvaluation = { ...evaluation, reasons: [error, ...evaluation.reasons] }
    guardNotify(vm, {
      message: t('signingGate.blocked', { reason: error }),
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
      error: t('signingGate.noOperation')
    })
  }
  const action = [owner, keyType, ops]
  return runGuardGate(vm, action, { origin, confirm, approval, now })
}
