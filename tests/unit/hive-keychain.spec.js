import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  normalizeHiveKeychainResponse,
  requestHiveKeychain
} from '../../src/services/hiveKeychain'

describe('Hive Keychain requests', () => {
  afterEach(() => {
    delete window.hive_keychain
    localStorage.removeItem('hasKeychain')
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('waits for injection and signs directly without a handshake', async () => {
    vi.useFakeTimers()
    const calls = []
    const handshake = vi.fn()
    const pending = requestHiveKeychain('requestSignBuffer', ['alice', 'banksia.io login for alice', 'Posting'], {
      waitMs: 500,
      timeoutMs: 1000
    })

    await vi.advanceTimersByTimeAsync(100)
    window.hive_keychain = {
      requestHandshake: handshake,
      requestSignBuffer: (...args) => {
        calls.push(args.slice(0, -1))
        args.at(-1)({ success: true, result: 'signed-buffer' })
      }
    }
    await vi.advanceTimersByTimeAsync(50)

    await expect(pending).resolves.toMatchObject({ success: true, msg: 'signed-buffer' })
    expect(calls).toEqual([['alice', 'banksia.io login for alice', 'Posting']])
    expect(handshake).not.toHaveBeenCalled()
    expect(localStorage.getItem('hasKeychain')).toBe('true')
  })

  it('reports a missing extension versus a previously used one that stayed absent', async () => {
    vi.useFakeTimers()
    const first = requestHiveKeychain('requestSignBuffer', [], { waitMs: 100 })
    await vi.advanceTimersByTimeAsync(100)
    await expect(first).resolves.toMatchObject({
      success: false,
      unavailable: true,
      notInstalled: true
    })

    localStorage.setItem('hasKeychain', 'true')
    const second = requestHiveKeychain('requestSignBuffer', [], { waitMs: 100 })
    await vi.advanceTimersByTimeAsync(100)
    await expect(second).resolves.toMatchObject({
      success: false,
      unavailable: true,
      notInstalled: false,
      msg: expect.stringMatching(/Reload the page or open the extension/)
    })
  })

  it('times out a silent request and still forwards a late approval', async () => {
    vi.useFakeTimers()
    let respond
    const onLateResult = vi.fn()
    window.hive_keychain = {
      requestSignBuffer: (...args) => {
        respond = args.at(-1)
      }
    }

    const pending = requestHiveKeychain('requestSignBuffer', ['alice', 'message', 'Posting'], {
      timeoutMs: 1000,
      onLateResult
    })
    await vi.advanceTimersByTimeAsync(1000)

    await expect(pending).resolves.toMatchObject({ success: false, timedOut: true })
    expect(onLateResult).not.toHaveBeenCalled()

    respond({ success: true, result: 'late-signature' })
    expect(onLateResult).toHaveBeenCalledWith(expect.objectContaining({ success: true, msg: 'late-signature' }))
  })

  it('normalizes cancellation and inactive extension responses', () => {
    expect(normalizeHiveKeychainResponse({ success: false, error: 'user_cancel', message: 'Cancelled' }))
      .toMatchObject({ success: false, cancel: true, notActive: false })
    expect(normalizeHiveKeychainResponse({ success: false, error: 'not_active' }))
      .toMatchObject({ success: false, cancel: false, notActive: true })
  })
})
