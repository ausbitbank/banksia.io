import { Notify } from 'quasar'
import { hive } from 'src/services/hive/hive'
import {
  broadcastOperations,
  encodeMemo,
  signBufferData,
  toPublicKey
} from 'src/services/hive/hiveTx'
import { expandQueueOperation } from 'src/services/queue/queue'
import { getPosting, readActiveKey, readMemoKey, readPasskeyKeys } from './store'
import { ignoreError } from 'src/utils/bestEffort'
import { t } from 'src/i18n'

const signBuffer = async (username, data) => {
  const wif = getPosting(username)
  if (!wif) throw new Error(t('smartlock.api.lockedSign'))

  // Some callers pass a JSON-serialised Node Buffer. Preserve that shape and
  // sign the bytes, matching Keychain's requestSignBuffer behaviour.
  let buf = data
  try {
    const o = JSON.parse(buf, (k, v) => {
      if (v !== null && typeof v === 'object' && 'type' in v && v.type === 'Buffer' && 'data' in v && Array.isArray(v.data)) {
        return Uint8Array.from(v.data)
      }
      return v
    })
    if (o instanceof Uint8Array) {
      buf = o
    }
  } catch { ignoreError() }

  return signBufferData(buf, wif)
}

// Sign a plain text challenge and return the matching public key. Used by the
// read-only v4v.app session, which needs both halves of the proof.
const signBufferWithPublicKey = async (username, data) => {
  const wif = getPosting(username)
  if (!wif) throw new Error(t('smartlock.api.lockedV4v'))
  return {
    signature: await signBufferData(data, wif),
    publicKey: await toPublicKey(wif)
  }
}

const broadcastAsync = async (username, operations, role = 'posting', password, options = {}) => {
  // Strip queue-only markers, split comment options and append an optional
  // self-reblog so the chain receives plain operations in the right order.
  const chainOperations = operations.flatMap(operation => expandQueueOperation(operation, username))
  const needsEncryption = operation => operation?.[0] === 'transfer' &&
    typeof operation[1]?.memo === 'string' &&
    operation[1].memo.startsWith('#')
  if (operations.length > 1 && chainOperations.some(needsEncryption)) {
    throw new Error(t('smartlock.api.batchEncrypted'))
  }
  const unsupportedMemo = chainOperations.find(operation =>
    operation?.[1]?.memo?.startsWith?.('#') && operation[0] !== 'transfer')
  if (unsupportedMemo) {
    throw new Error(t('smartlock.api.memoTransferOnly'))
  }

  const normalizedRole = String(role || '').toLowerCase()
  const passkeyMode = Boolean(options && options.passkey)
  const needsMemo = chainOperations.some(needsEncryption)
  let passkeyKeys = null
  if (passkeyMode) {
    if (normalizedRole !== 'posting' && normalizedRole !== 'active') {
      throw new Error(t('smartlock.api.passkeyPermission'))
    }
    const needed = []
    if (needsMemo) needed.push('memo')
    if (normalizedRole === 'active') needed.push('active')
    if (normalizedRole === 'posting' && !getPosting(username)) needed.push('posting')
    if (needed.length) {
      passkeyKeys = await readPasskeyKeys(username, needed, { credentialId: options.credentialId })
    }
  }

  for (const operation of chainOperations) {
    if (!needsEncryption(operation)) continue
    if (!password && !passkeyMode) {
      throw new Error(t('smartlock.api.memoPasswordRequired'))
    }
    try {
      const receiver = await hive.api.getAccountsAsync([operation[1].to])
      if (!receiver?.length) throw new Error(t('smartlock.api.receiverMemoKey'))
      const receiverMemoKey = receiver[0].memo_key
      const senderMemoKey = passkeyMode
        ? (passkeyKeys && passkeyKeys.memo)
        : await readMemoKey(username, password)
      if (!senderMemoKey) throw new Error(t('smartlock.api.ownMemoKey'))
      operation[1].memo = await encodeMemo(senderMemoKey, receiverMemoKey, operation[1].memo)
    } catch (error) {
      throw new Error(t('smartlock.api.memoEncryptFailed', { message: error?.message || '' }), { cause: error })
    }
  }

  let wif = null
  if (normalizedRole === 'posting') {
    wif = getPosting(username) || (passkeyKeys && passkeyKeys.posting)
  } else if (normalizedRole === 'active') {
    if (password) {
      wif = await readActiveKey(username, password)
    } else if (passkeyKeys && passkeyKeys.active) {
      wif = passkeyKeys.active
    }
  }

  if (!wif) {
    Notify.create({
      type: 'negative',
      message: t('smartlock.api.signingKeyUnavailable')
    })
    return Promise.reject(new Error(t('smartlock.api.signingKeyUnavailableError')))
  }

  const { tx_id } = await broadcastOperations(chainOperations, wif)
  return {
    success: Boolean(tx_id),
    result: { id: tx_id }
  }
}

export default {
  broadcastAsync,
  signBuffer,
  signBufferWithPublicKey
}
