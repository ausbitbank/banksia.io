import { describe, expect, it, vi } from 'vitest'
import {
  SW_BEHAVIOR_NONE,
  SW_BEHAVIOR_PROMPT,
  SW_BEHAVIOR_SILENT,
  SW_UPDATE_MESSAGE,
  isUpdateAvailable,
  requestSkipWaiting,
  shouldOfferServiceWorkerNotice,
  swUpdateBehavior
} from '../../src/services/swUpdates'

describe('service-worker update prompt', () => {
  it('never prompts on the first install', () => {
    expect(isUpdateAvailable({
      waiting: null,
      installing: { state: 'installed' },
      controlled: false
    })).toBe(false)
  })

  it('prompts for a waiting worker or an installed update', () => {
    expect(isUpdateAvailable({ waiting: { state: 'installed' }, controlled: true })).toBe(true)
    expect(isUpdateAvailable({ installing: { state: 'installed' }, controlled: true })).toBe(true)
    expect(isUpdateAvailable({ installing: { state: 'installing' }, controlled: true })).toBe(false)
  })

  it('sends the explicit skip-waiting message only to a real worker', () => {
    const worker = { postMessage: vi.fn() }
    expect(requestSkipWaiting(worker)).toBe(true)
    expect(worker.postMessage).toHaveBeenCalledWith(SW_UPDATE_MESSAGE)
    expect(requestSkipWaiting(null)).toBe(false)
  })
})

describe('service-worker update policy by surface', () => {
  it('prompts on the explorer, stays silent on blogs and never installs on custom domains', () => {
    expect(swUpdateBehavior()).toBe(SW_BEHAVIOR_PROMPT)
    expect(swUpdateBehavior({ blog: true })).toBe(SW_BEHAVIOR_SILENT)
    expect(swUpdateBehavior({ customDomain: true })).toBe(SW_BEHAVIOR_NONE)
    // A custom domain is never a blog surface even if it also looks like one.
    expect(swUpdateBehavior({ customDomain: true, blog: true })).toBe(SW_BEHAVIOR_NONE)
  })

  it('does not interrupt a page that already runs the deployed build', () => {
    expect(shouldOfferServiceWorkerNotice({ buildStatus: 'current' })).toBe(false)
    expect(shouldOfferServiceWorkerNotice({ buildStatus: 'stale' })).toBe(true)
    // A failed version read must not swallow a real update.
    expect(shouldOfferServiceWorkerNotice({ buildStatus: 'error' })).toBe(true)
    expect(shouldOfferServiceWorkerNotice({ buildStatus: 'unknown' })).toBe(true)
  })

  it('never offers the notice on a silent or disabled surface', () => {
    expect(shouldOfferServiceWorkerNotice({
      behavior: SW_BEHAVIOR_SILENT,
      buildStatus: 'stale'
    })).toBe(false)
    expect(shouldOfferServiceWorkerNotice({
      behavior: SW_BEHAVIOR_NONE,
      buildStatus: 'stale'
    })).toBe(false)
  })
})
