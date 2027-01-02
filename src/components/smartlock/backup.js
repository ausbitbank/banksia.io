// Passphrase-encrypted SmartLock backup files.
//
// The backup contains the already-encrypted SmartLock locker records (plus
// passkey wrapping metadata), sealed again with the existing PBKDF2-SHA256 /
// AES-256-GCM envelope. No private key is decrypted for export, and restore
// never writes plaintext key material to storage.

import { validateAccountName } from 'src/services/hive/hiveNames'
import { normalizePasskeyRecord } from 'src/services/smartlockPasskey'
import {
  ENVELOPE_ALG,
  decryptKey,
  encryptKey,
  isEncryptedRecord
} from './utils'
import { t } from '../../i18n'

export const BACKUP_FORMAT = 'banksia.smartlock.backup'
export const BACKUP_VERSION = 1
export const BACKUP_ROLE = 'backup'
export const BACKUP_MIN_PASSPHRASE = 12

const ROLES = ['posting', 'active', 'memo']
const MAX_BACKUP_BYTES = 2 * 1024 * 1024

function normalizePassphrase (passphrase) {
  const value = typeof passphrase === 'string' ? passphrase : ''
  if (value.length < BACKUP_MIN_PASSPHRASE) {
    throw new Error(t('smartlock.backup.passphraseTooShort', { min: BACKUP_MIN_PASSPHRASE }))
  }
  return value
}

function unsafeKey (name) {
  return !name || name === '__proto__' || name === 'constructor' || name === 'prototype'
}

function sanitizeAccounts (accounts) {
  if (!accounts || typeof accounts !== 'object' || Array.isArray(accounts)) {
    throw new Error(t('smartlock.backup.invalid'))
  }
  const cleaned = {}
  for (const [rawName, rawRecord] of Object.entries(accounts)) {
    const username = String(rawName || '').trim().replace(/^@/, '').toLowerCase()
    if (unsafeKey(username) || validateAccountName(username)) {
      throw new Error(t('smartlock.backup.invalidAccountName'))
    }
    if (!rawRecord || typeof rawRecord !== 'object' || Array.isArray(rawRecord)) {
      throw new Error(t('smartlock.backup.invalidAccountRecord'))
    }
    const record = {}
    for (const field of Object.keys(rawRecord)) {
      if (field !== 'passkey' && !ROLES.includes(field)) {
        throw new Error(t('smartlock.backup.unexpectedField'))
      }
    }
    for (const role of ROLES) {
      if (rawRecord[role] === undefined) continue
      if (typeof rawRecord[role] !== 'string' || !isEncryptedRecord(rawRecord[role])) {
        throw new Error(t('smartlock.backup.recordNotEncrypted'))
      }
      record[role] = rawRecord[role]
    }
    if (!record.posting) {
      throw new Error(t('smartlock.backup.missingPostingKey'))
    }
    if (rawRecord.passkey !== undefined && rawRecord.passkey !== null) {
      const passkey = normalizePasskeyRecord(rawRecord.passkey)
      if (!passkey) throw new Error(t('smartlock.backup.invalidPasskey'))
      record.passkey = passkey
    }
    cleaned[username] = record
  }
  if (!Object.keys(cleaned).length) throw new Error(t('smartlock.backup.noAccounts'))
  return cleaned
}

/**
 * Seal SmartLock records into the serialisable backup envelope.
 * Returns the object to write to disk; `payload` is the only key-bearing field.
 */
export async function createEncryptedBackup (records, passphrase, { createdAt = new Date().toISOString() } = {}) {
  const phrase = normalizePassphrase(passphrase)
  const accounts = sanitizeAccounts(records)
  const plaintext = JSON.stringify({ version: BACKUP_VERSION, createdAt, accounts })
  const payload = await encryptKey(plaintext, phrase, { role: BACKUP_ROLE })
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    alg: ENVELOPE_ALG,
    createdAt,
    payload
  }
}

function parseBackupJson (input) {
  if (input && typeof input === 'object' && !Array.isArray(input)) return input
  const text = typeof input === 'string' ? input.trim() : ''
  if (!text) throw new Error(t('smartlock.backup.chooseFile'))
  if (text.length > MAX_BACKUP_BYTES) throw new Error(t('smartlock.backup.fileTooLarge'))
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(t('smartlock.backup.invalid'))
  }
}

/**
 * Open a backup file with its passphrase and return sanitised encrypted
 * SmartLock records plus metadata. Never returns decrypted private keys.
 */
export async function readEncryptedBackup (input, passphrase) {
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new Error(t('smartlock.backup.enterPassphrase'))
  }
  const file = parseBackupJson(input)
  if (!file || typeof file !== 'object' || Array.isArray(file)) {
    throw new Error(t('smartlock.backup.invalid'))
  }
  if (file.format !== BACKUP_FORMAT || Number(file.version) !== BACKUP_VERSION) {
    throw new Error(t('smartlock.backup.unsupported'))
  }
  if (typeof file.payload !== 'string' || !file.payload || file.alg !== ENVELOPE_ALG) {
    throw new Error(t('smartlock.backup.invalid'))
  }
  let plaintext
  try {
    plaintext = await decryptKey(file.payload, passphrase, { role: BACKUP_ROLE })
  } catch {
    throw new Error(t('smartlock.backup.wrongPassphrase'))
  }
  let parsed
  try {
    parsed = JSON.parse(plaintext)
  } catch {
    throw new Error(t('smartlock.backup.invalid'))
  }
  if (!parsed || typeof parsed !== 'object' || Number(parsed.version) !== BACKUP_VERSION) {
    throw new Error(t('smartlock.backup.invalid'))
  }
  const accounts = sanitizeAccounts(parsed.accounts)
  return {
    createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : (typeof file.createdAt === 'string' ? file.createdAt : ''),
    accounts
  }
}
