// Memo encryption rules for direct Hive transfers.
//
// SmartLock encrypts a transfer memo when it starts with `#`; Keychain and
// HiveAuth broadcast the memo literally, and exchanges need to read the memo to
// credit a deposit. Keeping the decision here stops each dialog from inventing
// its own rule.

export function memoEncryptionAvailable ({
  network = 'hive',
  recurrent = false,
  loginType = '',
  isExchange = false
} = {}) {
  return network === 'hive' &&
    !recurrent &&
    loginType === 'smartlock' &&
    !isExchange
}

export function memoEncryptionUnavailableReason ({
  network = 'hive',
  recurrent = false,
  loginType = '',
  isExchange = false
} = {}) {
  if (network !== 'hive') return 'Encrypted memos are available on Hive transfers only.'
  if (recurrent) return 'Recurring payments cannot carry an encrypted memo.'
  if (isExchange) return 'Exchange deposits need a readable memo, so encryption is disabled.'
  if (loginType !== 'smartlock') return 'Sign in with SmartLock to encrypt memos. This memo will be public.'
  return 'This memo will be public on chain.'
}

export function hasMemoEncryptionPrefix (memo) {
  return String(memo ?? '').startsWith('#')
}

export function applyMemoEncryptionPrefix (memo, encrypted) {
  const text = String(memo ?? '')
  if (encrypted) return hasMemoEncryptionPrefix(text) ? text : '#' + text
  return hasMemoEncryptionPrefix(text) ? text.slice(1) : text
}
