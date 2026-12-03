// Operator authentication for the creator analytics page.
//
// The browser asks for a short-lived challenge, signs it with the posting key
// through the account's normal signer (Keychain, SmartLock or HiveAuth), and
// posts the signature. The server verifies the recovered key against the
// account's on-chain posting authority and the operator allowlist. A successful
// exchange returns a short-lived, in-memory session token.

import { createHash, randomBytes } from 'node:crypto'

const SIGNATURE_RE = /^[0-9a-f]{130}$/i
const MAX_ENTRIES = 1000

export class OperatorAuthError extends Error {
  constructor (status, code, message) {
    super(message)
    this.name = 'OperatorAuthError'
    this.status = status
    this.code = code
  }
}

function normaliseAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

export function createOperatorAuth ({
  hive,
  accounts = ['ausbitbank', 'banksia-io'],
  now = () => Date.now(),
  challengeTtlMs = 5 * 60 * 1000,
  sessionTtlMs = 30 * 60 * 1000
} = {}) {
  const allowed = new Set((Array.isArray(accounts) ? accounts : [])
    .map(normaliseAccount)
    .filter(Boolean))
  const challenges = new Map()
  const sessions = new Map()
  let lastPrune = 0

  function prune (at) {
    if (at - lastPrune < 60_000 && challenges.size + sessions.size < MAX_ENTRIES) return
    lastPrune = at
    for (const [key, value] of challenges) {
      if (!value || value.expires <= at) challenges.delete(key)
    }
    for (const [key, value] of sessions) {
      if (!value || value.expires <= at) sessions.delete(key)
    }
    while (challenges.size > MAX_ENTRIES) challenges.delete(challenges.keys().next().value)
    while (sessions.size > MAX_ENTRIES) sessions.delete(sessions.keys().next().value)
  }

  function isOperator (account) {
    return allowed.has(normaliseAccount(account))
  }

  function challenge ({ account } = {}) {
    const owner = normaliseAccount(account)
    if (!isOperator(owner)) {
      throw new OperatorAuthError(403, 'operator_forbidden', 'This account cannot read the operator summary.')
    }
    const at = now()
    prune(at)
    const nonce = randomBytes(24).toString('hex')
    const expires = at + challengeTtlMs
    const message = 'Banksia operator analytics\n' +
      'Account: ' + owner + '\n' +
      'Nonce: ' + nonce + '\n' +
      'Expires: ' + new Date(expires).toISOString()
    challenges.set(message, { account: owner, expires })
    return {
      account: owner,
      challenge: message,
      expiresAt: new Date(expires).toISOString()
    }
  }

  async function verify ({ account, challenge: message, signature } = {}) {
    const owner = normaliseAccount(account)
    if (!isOperator(owner)) {
      throw new OperatorAuthError(403, 'operator_forbidden', 'This account cannot read the operator summary.')
    }
    if (typeof message !== 'string' || !message) {
      throw new OperatorAuthError(400, 'challenge_required', 'An operator challenge is required.')
    }
    const at = now()
    const record = challenges.get(message)
    if (!record) {
      throw new OperatorAuthError(403, 'challenge_invalid', 'The operator challenge is missing or has already been used.')
    }
    challenges.delete(message)
    if (record.account !== owner) {
      throw new OperatorAuthError(403, 'challenge_account', 'The operator challenge belongs to a different account.')
    }
    if (record.expires <= at) {
      throw new OperatorAuthError(403, 'challenge_expired', 'The operator challenge expired. Request a new one.')
    }

    const clean = String(signature || '').trim().replace(/^0x/i, '').toLowerCase()
    if (!SIGNATURE_RE.test(clean)) {
      throw new OperatorAuthError(400, 'signature_invalid', 'A 130-character Hive signature is required.')
    }
    if (!hive || typeof hive.fetchAccount !== 'function') {
      throw new OperatorAuthError(503, 'chain_unavailable', 'The operator signature could not be checked right now.')
    }

    let postingKeys
    try {
      const accountData = await hive.fetchAccount(owner)
      postingKeys = (accountData?.posting?.key_auths || []).map(row => String(row[0] || '')).filter(Boolean)
    } catch {
      throw new OperatorAuthError(502, 'chain_unavailable', 'The posting authority could not be read from Hive.')
    }
    if (!postingKeys || !postingKeys.length) {
      throw new OperatorAuthError(403, 'operator_forbidden', 'That account has no readable posting authority.')
    }

    let recovered
    try {
      const { Signature } = await import('hive-tx')
      const digest = createHash('sha256').update(message, 'utf8').digest('hex')
      recovered = Signature.from(clean).getPublicKey(digest).toString()
    } catch {
      throw new OperatorAuthError(403, 'signature_invalid', 'The operator signature could not be verified.')
    }
    if (!postingKeys.includes(recovered)) {
      throw new OperatorAuthError(403, 'signature_invalid', 'The signature does not match the posting key for that account.')
    }

    const token = randomBytes(32).toString('base64url')
    const expires = at + sessionTtlMs
    sessions.set(token, { account: owner, expires })
    return {
      account: owner,
      token,
      expiresAt: new Date(expires).toISOString()
    }
  }

  function session (token) {
    const value = String(token || '').trim()
    if (!value) return null
    const at = now()
    prune(at)
    const record = sessions.get(value)
    if (!record) return null
    if (record.expires <= at) {
      sessions.delete(value)
      return null
    }
    return { account: record.account, expiresAt: new Date(record.expires).toISOString() }
  }

  return {
    accounts: [...allowed],
    isOperator,
    challenge,
    verify,
    session
  }
}
