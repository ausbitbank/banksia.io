// Verify an externally signed owner operation against the broadcast transaction.
//
// Owner operations are prepared as public packets and signed in another tool.
// After the user pastes the transaction id, this module checks that the chain
// transaction contains the exact operation that was prepared.

function stableStringify (value) {
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']'
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return '{' + keys.map(key => JSON.stringify(key) + ':' + stableStringify(value[key])).join(',') + '}'
  }
  return JSON.stringify(value)
}

function normalizeOperation (operation) {
  if (Array.isArray(operation) && typeof operation[0] === 'string') {
    return [operation[0], operation[1] && typeof operation[1] === 'object' ? operation[1] : {}]
  }
  if (operation && typeof operation === 'object' && typeof operation.type === 'string') {
    return [operation.type, operation.value && typeof operation.value === 'object' ? operation.value : {}]
  }
  return null
}

/** Chain operations from the several shapes returned by Hive APIs. */
export function transactionOperations (transaction) {
  const lists = [
    transaction?.transaction?.operations,
    transaction?.operations,
    transaction?.trx?.operations
  ]
  const rows = lists.find(list => Array.isArray(list)) || []
  return rows.map(normalizeOperation).filter(Boolean)
}

export function operationMatches (expected, actual) {
  const left = normalizeOperation(expected)
  const right = normalizeOperation(actual)
  if (!left || !right) return false
  if (left[0] !== right[0]) return false
  return stableStringify(left[1]) === stableStringify(right[1])
}

/**
 * Find the prepared operation inside a transaction. Extra operations are
 * allowed because a signing tool may batch related owner changes.
 */
export function verifyOperationInTransaction (expected, transaction) {
  const operations = transactionOperations(transaction)
  const index = operations.findIndex(operation => operationMatches(expected, operation))
  return {
    match: index >= 0,
    index,
    count: operations.length,
    operationNames: operations.map(operation => operation[0]),
    txId: String(transaction?.transaction_id || transaction?.trx_id || transaction?.id || '').trim()
  }
}
