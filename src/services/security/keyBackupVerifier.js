// Offline Hive key-backup verifier.
//
// Parses a local backup file in memory, derives public keys locally, and
// compares them with the supplied on-chain account. It never returns, logs,
// displays, or sends private key material; result objects contain only public
// keys and status labels.

import { isValidWif, toPublicKey } from 'src/services/hive/hiveTx'
import { validateAccountName } from 'src/services/hive/hiveNames'
import { HIVE_PUBLIC_KEY_RE } from 'src/services/recovery/recoveryOperations'

const ROLES = ['owner', 'active', 'posting', 'memo']
const LABELS = { owner: 'Owner', active: 'Active', posting: 'Posting', memo: 'Memo' }

const INVALID_FILE = 'The file is not a recognized Banksia key backup or is damaged.'

function roleFromLabel (value) {
  const text = String(value || '').toLowerCase()
  for (const role of ROLES) {
    if (text.includes(role)) return role
  }
  return ''
}

function cleanAccount (value) {
  const name = String(value || '').trim().replace(/^@/, '').toLowerCase()
  return name && !validateAccountName(name) ? name : ''
}

function readRows (rows, isPublic, target = {}) {
  const found = target
  if (!Array.isArray(rows)) return found
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const role = roleFromLabel(row.label || row.role || row.name)
    if (!role) continue
    const value = String(row.value || row.key || '').trim()
    if (!value) continue
    if (isPublic) found[role] = { ...(found[role] || {}), publicKey: value }
    else found[role] = { ...(found[role] || {}), privateKey: value }
  }
  return found
}

function parseBackup (text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Choose a key backup file first.')
  if (text.length > 1024 * 1024) throw new Error('That backup file is too large to be a Banksia key backup.')
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error(INVALID_FILE)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(INVALID_FILE)

  // AccountKeyToolCard download: { account, mode, public:[], private:[] }
  if (Array.isArray(parsed.public) || Array.isArray(parsed.private)) {
    const account = cleanAccount(parsed.account)
    const entries = readRows(parsed.private, false, readRows(parsed.public, true))
    if (!Object.keys(entries).length) throw new Error(INVALID_FILE)
    return {
      format: 'key-tool',
      account,
      entries
    }
  }

  // joinKeys download: { username, password, owner, active, posting, memo }
  if (parsed.username || parsed.owner || parsed.active || parsed.posting || parsed.memo) {
    const entries = {}
    for (const role of ROLES) {
      const value = String(parsed[role] || '').trim()
      if (!value) continue
      if (HIVE_PUBLIC_KEY_RE.test(value)) entries[role] = { publicKey: value }
      else entries[role] = { privateKey: value }
    }
    if (!Object.keys(entries).length) throw new Error(INVALID_FILE)
    return { format: 'join-keys', account: cleanAccount(parsed.username), entries }
  }
  throw new Error(INVALID_FILE)
}

function onChainKeys (account, role) {
  if (!account || typeof account !== 'object') return null
  if (role === 'memo') {
    return typeof account.memo_key === 'string' && account.memo_key ? [account.memo_key] : null
  }
  const auth = account[role]
  if (!auth || typeof auth !== 'object') return null
  const keys = (Array.isArray(auth.key_auths) ? auth.key_auths : [])
    .map(row => String(Array.isArray(row) ? row[0] : row?.key || ''))
    .filter(Boolean)
  return keys
}

function emptyResult (error, account = '') {
  return { valid: false, format: '', account, match: false, roles: [], warnings: [], error }
}

export async function verifyBackupText (text, {
  account = null,
  accountName = '',
  derive = toPublicKey,
  validateWif = isValidWif
} = {}) {
  let backup
  try {
    backup = parseBackup(text)
  } catch (error) {
    return emptyResult(error?.message || INVALID_FILE)
  }

  const targetAccount = account && typeof account === 'object' ? account : null
  const name = cleanAccount(accountName) || cleanAccount(targetAccount?.name) || backup.account
  const warnings = []
  if (backup.account && targetAccount?.name && backup.account !== cleanAccount(targetAccount.name)) {
    warnings.push('The backup names @' + backup.account + ' but the loaded account is @' + targetAccount.name + '.')
  }
  if (!targetAccount) {
    warnings.push('No on-chain account was loaded, so keys could only be checked for internal consistency.')
  }

  const roles = []
  for (const role of ROLES) {
    const entry = backup.entries[role]
    const base = { role, label: LABELS[role], backupPublicKey: '', expectedPublicKey: '', matchedKey: '', status: 'unknown', message: '' }
    if (!entry) {
      roles.push({ ...base, message: 'No ' + LABELS[role].toLowerCase() + ' key is present in this backup.' })
      continue
    }

    let derived = ''
    if (entry.privateKey) {
      let validWif
      try {
        validWif = await validateWif(entry.privateKey)
      } catch {
        validWif = false
      }
      if (!validWif) {
        roles.push({ ...base, status: 'unknown', message: 'The ' + LABELS[role].toLowerCase() + ' private key in this backup is not a valid Hive WIF.' })
        continue
      }
      try {
        derived = await derive(entry.privateKey)
      } catch {
        roles.push({ ...base, status: 'unknown', message: 'The ' + LABELS[role].toLowerCase() + ' private key in this backup could not be decoded.' })
        continue
      }
      if (!HIVE_PUBLIC_KEY_RE.test(derived)) {
        roles.push({ ...base, status: 'unknown', message: 'The ' + LABELS[role].toLowerCase() + ' private key produced an invalid public key.' })
        continue
      }
    }

    const expected = entry.publicKey && HIVE_PUBLIC_KEY_RE.test(entry.publicKey) ? entry.publicKey : ''
    if (entry.publicKey && !expected) {
      roles.push({ ...base, status: 'unknown', message: 'The ' + LABELS[role].toLowerCase() + ' public key in this backup is not a valid Hive public key.' })
      continue
    }
    if (derived && expected && derived !== expected) {
      roles.push({ ...base, backupPublicKey: derived, expectedPublicKey: expected, status: 'mismatch', message: 'The backup\'s ' + LABELS[role].toLowerCase() + ' public and private keys do not match each other.' })
      continue
    }
    const candidate = derived || expected
    if (!candidate) {
      roles.push({ ...base, status: 'unknown', message: 'No usable ' + LABELS[role].toLowerCase() + ' key was found in this backup.' })
      continue
    }

    const chainKeys = onChainKeys(targetAccount, role)
    if (chainKeys === null) {
      roles.push({ ...base, backupPublicKey: candidate, expectedPublicKey: expected, status: 'unknown', message: targetAccount ? 'The on-chain account has no readable ' + LABELS[role].toLowerCase() + ' authority.' : 'Load or enter an account to compare the ' + LABELS[role].toLowerCase() + ' key on-chain.' })
      continue
    }
    if (chainKeys.includes(candidate)) {
      roles.push({ ...base, backupPublicKey: candidate, expectedPublicKey: expected, matchedKey: candidate, status: 'match', message: 'The backup ' + LABELS[role].toLowerCase() + ' key matches the current on-chain authority.' })
    } else {
      roles.push({ ...base, backupPublicKey: candidate, expectedPublicKey: expected, status: 'mismatch', message: 'The backup ' + LABELS[role].toLowerCase() + ' key does not match the current on-chain authority.' })
    }
  }

  const checked = roles.filter(row => row.status !== 'unknown')
  const match = checked.length > 0 && roles.every(row => row.status === 'match' || row.status === 'unknown') &&
    roles.some(row => row.status === 'match')
  return {
    valid: true,
    format: backup.format,
    account: name,
    match,
    roles,
    warnings,
    error: ''
  }
}
