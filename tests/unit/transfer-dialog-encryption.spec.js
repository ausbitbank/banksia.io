import { describe, expect, it } from 'vitest'
import TransferDialog from '../../src/components/transferDialog.vue'
import {
  applyMemoEncryptionPrefix,
  memoEncryptionAvailable,
  memoEncryptionUnavailableReason
} from '../../src/services/memoEncryption'

function context ({ network = 'hive', recurrent = false, loginType = 'smartlock', isExchange = false, memo = '' } = {}) {
  return {
    network,
    recurrent,
    isExchange,
    memo,
    $hiveStore: { user: { loginType } }
  }
}

describe('transfer memo encryption', () => {
  it('is offered for SmartLock and Keychain Hive transfers to a normal account', () => {
    const canEncrypt = TransferDialog.computed.canEncryptMemo
    expect(canEncrypt.call(context())).toBe(true)
    expect(canEncrypt.call(context({ loginType: 'keychain' }))).toBe(true)
    expect(canEncrypt.call(context({ loginType: 'hiveauth' }))).toBe(false)
    expect(canEncrypt.call(context({ network: 'hiveEngine' }))).toBe(false)
    expect(canEncrypt.call(context({ recurrent: true }))).toBe(false)
    expect(canEncrypt.call(context({ isExchange: true }))).toBe(false)
  })

  it('keeps the # prefix in sync with the toggle', () => {
    expect(applyMemoEncryptionPrefix('thanks', true)).toBe('#thanks')
    expect(applyMemoEncryptionPrefix('#thanks', true)).toBe('#thanks')
    expect(applyMemoEncryptionPrefix('#thanks', false)).toBe('thanks')
    expect(applyMemoEncryptionPrefix('thanks', false)).toBe('thanks')
  })

  it('explains why encryption is unavailable instead of silently disabling it', () => {
    expect(memoEncryptionUnavailableReason({ loginType: 'hiveauth' })).toMatch(/HiveAuth/)
    expect(memoEncryptionUnavailableReason({ recurrent: true })).toMatch(/Recurring/)
    expect(memoEncryptionUnavailableReason({ isExchange: true })).toMatch(/Exchange/)
    expect(memoEncryptionUnavailableReason({ network: 'hiveEngine' })).toMatch(/Hive transfers/)
  })

  it('treats SmartLock and Keychain as memo-encrypting signers', () => {
    expect(memoEncryptionAvailable({ loginType: 'smartlock' })).toBe(true)
    expect(memoEncryptionAvailable({ loginType: 'keychain' })).toBe(true)
    expect(memoEncryptionAvailable({ loginType: 'hiveauth' })).toBe(false)
    expect(memoEncryptionAvailable({ loginType: 'smartlock', isExchange: true })).toBe(false)
  })

  it('blocks a # memo that SmartLock would encrypt when encryption is unavailable', () => {
    const blocked = TransferDialog.computed.blockedMemoPrefix
    const exchange = context({ isExchange: true, memo: '#hashtag' })
    exchange.canEncryptMemo = false
    expect(blocked.call(exchange)).toBe(true)

    const keychain = context({ loginType: 'keychain', memo: '#hashtag' })
    keychain.canEncryptMemo = false
    expect(blocked.call(keychain)).toBe(false)
  })
})
