import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  UPDATE_KIND_SERVICE_WORKER,
  UPDATE_KIND_STALE_BUNDLE,
  applyUpdateNow,
  dismissUpdateNotice,
  offerUpdate,
  resetUpdateNotice,
  updateCopy,
  updateNotice
} from '../../src/services/updateNotice'

describe('update notice', () => {
  beforeEach(() => {
    resetUpdateNotice()
  })

  it('shows one notice and ignores duplicate offers', () => {
    const first = vi.fn()
    const second = vi.fn()

    expect(offerUpdate(UPDATE_KIND_SERVICE_WORKER, first)).toBe(true)
    expect(offerUpdate(UPDATE_KIND_SERVICE_WORKER, second)).toBe(false)
    expect(updateNotice.visible).toBe(true)

    applyUpdateNow()
    expect(first).toHaveBeenCalledOnce()
    expect(second).not.toHaveBeenCalled()
  })

  it('keeps a dismissed update pending and applies it later', () => {
    const apply = vi.fn()
    offerUpdate(UPDATE_KIND_SERVICE_WORKER, apply)
    dismissUpdateNotice()

    expect(updateNotice.visible).toBe(false)
    expect(updateNotice.applying).toBe(false)

    applyUpdateNow()
    expect(apply).toHaveBeenCalledOnce()
  })

  it('stops routine notices after "Not now" until the page reloads', () => {
    offerUpdate(UPDATE_KIND_SERVICE_WORKER, vi.fn())
    dismissUpdateNotice()

    expect(offerUpdate(UPDATE_KIND_SERVICE_WORKER, vi.fn())).toBe(false)
    expect(updateNotice.visible).toBe(false)

    // A dead navigation is still worth surfacing.
    expect(offerUpdate(UPDATE_KIND_STALE_BUNDLE, vi.fn())).toBe(true)
  })

  it('lets a dead navigation replace a routine deploy notice', () => {
    const deploy = vi.fn()
    const staleBundle = vi.fn()
    offerUpdate(UPDATE_KIND_SERVICE_WORKER, deploy)

    expect(offerUpdate(UPDATE_KIND_STALE_BUNDLE, staleBundle)).toBe(true)
    expect(updateNotice.kind).toBe(UPDATE_KIND_STALE_BUNDLE)

    applyUpdateNow()
    expect(staleBundle).toHaveBeenCalledOnce()
    expect(deploy).not.toHaveBeenCalled()
  })

  it('does not apply twice while a reload is in flight', () => {
    const apply = vi.fn()
    offerUpdate(UPDATE_KIND_SERVICE_WORKER, apply)

    applyUpdateNow()
    applyUpdateNow()
    expect(apply).toHaveBeenCalledOnce()
  })

  it('describes both update kinds', () => {
    expect(updateCopy(UPDATE_KIND_SERVICE_WORKER).title).toContain('new version')
    expect(updateCopy(UPDATE_KIND_STALE_BUNDLE).title).toContain('older version')
  })
})
