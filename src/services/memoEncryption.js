// Memo encryption rules for direct Hive transfers.
//
// SmartLock encrypts a transfer memo when it starts with `#`. Hive Keychain
// does the same when the transfer goes through requestTransfer. HiveAuth
// broadcasts operations verbatim and its PKSA does not expose the memo key, so
// it cannot encrypt a transfer memo. Exchanges need to read the memo to credit
// a deposit. Keeping the decision here stops each dialog from inventing its own
// rule.

export const MEMO_ENCRYPTING_LOGIN_TYPES = new Set(['smartlock', 'keychain'])

export function memoEncryptionAvailable ({
  network = 'hive',
  recurrent = false,
  loginType = '',
  isExchange = false
} = {}) {
  return network === 'hive' &&
    !recurrent &&
    MEMO_ENCRYPTING_LOGIN_TYPES.has(loginType) &&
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
  if (loginType === 'hiveauth') return 'HiveAuth wallets do not encrypt transfer memos. This memo will be public.'
  return 'Sign in with SmartLock or Hive Keychain to encrypt memos. This memo will be public.'
}

export function hasMemoEncryptionPrefix (memo) {
  return String(memo ?? '').startsWith('#')
}

export function applyMemoEncryptionPrefix (memo, encrypted) {
  const text = String(memo ?? '')
  if (encrypted) return hasMemoEncryptionPrefix(text) ? text : '#' + text
  return hasMemoEncryptionPrefix(text) ? text.slice(1) : text
}
