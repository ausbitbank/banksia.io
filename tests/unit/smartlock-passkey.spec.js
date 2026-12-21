import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  enrollPasskey,
  exportAccountForTransfer,
  importAccountForTransfer,
  listPasskeySlots,
  removePasskeySlot,
  unlockAccountWithPasskey
} from '../../src/components/smartlock/index'
import { buildPairingResponse, createPairingTarget } from '../../src/services/devicePairing'
import { promptSmartlockUnlock } from '../../src/services/smartlockUnlockPrompt'
import {
  getPosting,
  isUnlocked,
  lock,
  readPasskeyKeys,
  save,
  unlock
} from '../../src/components/smartlock/store'
import { installFakePasskeys } from './fakePasskey'

const USER = 'alice'
const PASSWORD = 'password123'
const POSTING = '5KfakePostingKey'
const ACTIVE = '5KfakeActiveKey'
const LOCKER_KEY = 'ausbitdev_peaklock_v2'

function dialogStub (answers) {
  const calls = []
  let index = 0
  const $q = {
    dialog (options) {
      calls.push(options)
      const answer = answers[index++]
      let onOk = () => {}
      let onCancel = () => {}
      const chain = {
        onOk (fn) { onOk = fn; return chain },
        onCancel (fn) { onCancel = fn; return chain }
      }
      queueMicrotask(() => {
        if (answer === false || answer === null || answer === undefined) onCancel()
        else onOk(answer)
      })
      return chain
    }
  }
  return { $q, calls }
}

describe('SmartLock passkey unlock', { tags: ['slow'] }, () => {
  let fake

  beforeEach(async () => {
    localStorage.clear()
    lock(USER)
    fake = installFakePasskeys()
    await save(USER, PASSWORD, { posting: POSTING, active: ACTIVE })
    lock(USER)
  })

  afterEach(() => {
    lock(USER)
    fake.restore()
    localStorage.clear()
  })

  it('unlocks the posting session with a passkey and keeps password fallback', async () => {
    const slot = await enrollPasskey(USER, PASSWORD, { label: 'Laptop' })
    expect(slot.credentialId).toBeTruthy()
    expect(listPasskeySlots(USER)).toEqual([
      expect.objectContaining({ credentialId: slot.credentialId, label: 'Laptop' })
    ])

    lock(USER)
    expect(isUnlocked(USER)).toBe(false)
    await expect(unlockAccountWithPasskey(USER)).resolves.toBe(true)
    expect(getPosting(USER)).toBe(POSTING)

    const active = await readPasskeyKeys(USER, ['active'])
    expect(active).toEqual({ active: ACTIVE })

    lock(USER)
    await unlock(USER, PASSWORD)
    expect(getPosting(USER)).toBe(POSTING)
  })

  it('fails closed for a wrong passkey and for tampered wrapped key material', async () => {
    const slot = await enrollPasskey(USER, PASSWORD, { label: 'Laptop' })
    const entry = fake.byCredentialId(slot.credentialId)
    const original = entry.prfOutput
    entry.prfOutput = new Uint8Array(32).fill(9)

    lock(USER)
    await expect(unlockAccountWithPasskey(USER)).rejects.toMatchObject({ code: 'unlock-failed' })
    expect(isUnlocked(USER)).toBe(false)
    entry.prfOutput = original

    const locker = JSON.parse(localStorage.getItem(LOCKER_KEY))
    const ciphertext = locker[USER].passkey.slots[0].keys.posting.ct
    locker[USER].passkey.slots[0].keys.posting.ct =
      (ciphertext[0] === 'A' ? 'B' : 'A') + ciphertext.slice(1)
    localStorage.setItem(LOCKER_KEY, JSON.stringify(locker))

    await expect(unlockAccountWithPasskey(USER)).rejects.toMatchObject({ code: 'unlock-failed' })
    expect(isUnlocked(USER)).toBe(false)

    await unlock(USER, PASSWORD)
    expect(getPosting(USER)).toBe(POSTING)
  })

  it('unlocks with whichever enrolled passkey the browser selects', async () => {
    const first = await enrollPasskey(USER, PASSWORD, { label: 'Laptop' })
    const second = await enrollPasskey(USER, PASSWORD, { label: 'Phone' })

    lock(USER)
    fake.select(second.credentialId)
    await expect(unlockAccountWithPasskey(USER)).resolves.toBe(true)
    expect(getPosting(USER)).toBe(POSTING)

    lock(USER)
    fake.select(first.credentialId)
    await expect(unlockAccountWithPasskey(USER)).resolves.toBe(true)
    expect(getPosting(USER)).toBe(POSTING)
  })

  it('offers a passkey before the password prompt and falls back to password', async () => {
    const passwordOnly = dialogStub([PASSWORD])
    await expect(promptSmartlockUnlock(passwordOnly.$q, { username: USER }))
      .resolves.toEqual({ method: 'password', password: PASSWORD })
    expect(passwordOnly.calls).toHaveLength(1)
    expect(passwordOnly.calls[0].prompt).toMatchObject({ type: 'password' })

    await enrollPasskey(USER, PASSWORD, { label: 'Laptop' })

    const usePasskey = dialogStub([true])
    await expect(promptSmartlockUnlock(usePasskey.$q, { username: USER }))
      .resolves.toEqual({ method: 'passkey' })
    expect(usePasskey.calls).toHaveLength(1)
    expect(usePasskey.calls[0]).toMatchObject({
      ok: { label: 'Use passkey' },
      cancel: { label: 'Use password' }
    })

    const choosePassword = dialogStub([false, PASSWORD])
    await expect(promptSmartlockUnlock(choosePassword.$q, { username: USER }))
      .resolves.toEqual({ method: 'password', password: PASSWORD })
    expect(choosePassword.calls).toHaveLength(2)
    expect(choosePassword.calls[1].prompt).toMatchObject({ type: 'password' })
  })

  it('transfers an account over QR and creates a fresh passkey slot on the target', async () => {
    const target = await createPairingTarget({ scope: 'smartlock', context: { username: USER } })
    const exported = await exportAccountForTransfer(USER, PASSWORD)
    const { encoded } = await buildPairingResponse(target.requestEncoded, exported)
    expect(encoded).not.toContain(POSTING)
    expect(encoded).not.toContain(ACTIVE)
    const payload = await target.accept(encoded)

    localStorage.clear()
    lock(USER)
    const slot = await importAccountForTransfer(payload, 'newpassword123', { label: 'Phone' })
    expect(listPasskeySlots(USER)).toEqual([
      expect.objectContaining({ credentialId: slot.credentialId, label: 'Phone' })
    ])

    await unlock(USER, 'newpassword123')
    expect(getPosting(USER)).toBe(POSTING)
    expect(await readPasskeyKeys(USER, ['active'])).toEqual({ active: ACTIVE })

    lock(USER)
    await unlockAccountWithPasskey(USER)
    expect(getPosting(USER)).toBe(POSTING)

    await expect(importAccountForTransfer(payload, 'newpassword123'))
      .rejects.toThrow(/already stored on this device/i)
    localStorage.clear()
    await expect(importAccountForTransfer({ ...payload, keys: {} }, 'newpassword123'))
      .rejects.toThrow(/posting key/i)
  })

  it('removes one passkey slot and requires the password to remove the last one', async () => {
    const first = await enrollPasskey(USER, PASSWORD, { label: 'Laptop' })
    const second = await enrollPasskey(USER, PASSWORD, { label: 'Phone' })
    expect(listPasskeySlots(USER).map(slot => slot.credentialId)).toEqual([
      first.credentialId,
      second.credentialId
    ])

    expect(await removePasskeySlot(USER, first.credentialId, PASSWORD)).toBe(1)
    expect(listPasskeySlots(USER).map(slot => slot.credentialId)).toEqual([second.credentialId])

    lock(USER)
    await unlockAccountWithPasskey(USER)
    expect(getPosting(USER)).toBe(POSTING)

    await expect(removePasskeySlot(USER, second.credentialId, 'wrong-password'))
      .rejects.toThrow(/password is incorrect/i)
    expect(listPasskeySlots(USER)).toHaveLength(1)

    expect(await removePasskeySlot(USER, second.credentialId, PASSWORD)).toBe(0)
    expect(listPasskeySlots(USER)).toEqual([])
    lock(USER)
    await expect(unlockAccountWithPasskey(USER)).rejects.toThrow(/No passkey is enrolled/i)
    await unlock(USER, PASSWORD)
    expect(getPosting(USER)).toBe(POSTING)
  })
})
