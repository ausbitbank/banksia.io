// Resource Credit delegation appears in account history in two shapes.
//
// Before the hardfork that makes `delegate_rc` a native operation, a delegation
// is the posting-authority `rc` custom_json built in `accountDelegation.js`.
// The hardfork injects the delegation that actually took effect as a
// `delegate_rc` operation immediately after the custom_json in the same
// transaction, while the block API keeps returning the original transaction.
// Both rows carry the same `trx_id`, so history consumers must show one
// delegation, not two.
//
// The exact native shape is still being settled upstream. Parsing therefore
// accepts `delegatees`/`delegatee`/`to` and `max_rc`/`rc`, and ignores any
// expiry-related operation or extension it does not recognise.

const EMPTY_TX = '0000000000000000000000000000000000000000'

/** Clamp an RC amount to a non-negative integer; anything else becomes 0. */
export function rcDelegationAmount (value) {
  const amount = Number(value)
  return Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 0
}

function delegateeList (data = {}) {
  const list = Array.isArray(data.delegatees)
    ? data.delegatees
    : [data.delegatee, data.to]
  return [...new Set(list
    .map(value => String(value || '').trim().replace(/^@/, '').toLowerCase())
    .filter(Boolean))]
}

/**
 * Parse an `rc` custom_json or a native `delegate_rc` operation.
 * Returns `{ from, delegatees, maxRc, shape }` or `null` for anything else.
 */
export function parseRcDelegationOperation (operation, fallbackAuth = '') {
  if (!Array.isArray(operation) || operation.length < 2) return null
  const type = operation[0]
  const data = operation[1] || {}
  const auth = String(fallbackAuth || '').toLowerCase()

  if (type === 'delegate_rc') {
    const from = String(data.from || auth).trim().replace(/^@/, '').toLowerCase()
    const delegatees = delegateeList(data)
    if (!from || !delegatees.length) return null
    return { from, delegatees, maxRc: rcDelegationAmount(data.max_rc ?? data.rc), shape: 'operation' }
  }

  if (type === 'custom_json' && data.id === 'rc') {
    try {
      const parsed = JSON.parse(data.json)
      if (!Array.isArray(parsed) || parsed[0] !== 'delegate_rc') return null
      const body = parsed[1] || {}
      const postingAuth = Array.isArray(data.required_posting_auths) ? data.required_posting_auths[0] : ''
      const from = String(body.from || postingAuth || auth).trim().replace(/^@/, '').toLowerCase()
      const delegatees = delegateeList(body)
      if (!from || !delegatees.length) return null
      return { from, delegatees, maxRc: rcDelegationAmount(body.max_rc ?? body.rc), shape: 'custom_json' }
    } catch {
      return null
    }
  }

  return null
}

function transactionId (entry) {
  const id = entry?.[1]?.trx_id
  return id && id !== EMPTY_TX ? String(id) : ''
}

/**
 * Drop the `rc` custom_json row when the injected `delegate_rc` operation for
 * the same transaction is present, keeping one RC delegation per transaction.
 * A missing transaction id (older rows) leaves both rows untouched.
 */
export function dedupeRcDelegations (history) {
  const entries = Array.isArray(history) ? history : []
  const injected = new Set()
  for (const entry of entries) {
    const op = entry?.[1]?.op
    const id = transactionId(entry)
    if (id && Array.isArray(op) && op[0] === 'delegate_rc') injected.add(id)
  }
  if (!injected.size) return entries
  return entries.filter(entry => {
    const payload = entry?.[1]
    const op = payload?.op
    if (!Array.isArray(op) || op[0] !== 'custom_json' || op[1]?.id !== 'rc') return true
    return !injected.has(transactionId(entry))
  })
}
