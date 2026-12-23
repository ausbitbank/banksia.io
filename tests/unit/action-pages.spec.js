import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Quasar } from 'quasar'
import ActionBuilderPage from '../../src/pages/actionBuilder.vue'
import ActionReviewPage from '../../src/pages/actionReview.vue'
import { encodeActionPacket, isPacketUsed } from '../../src/services/actions/actionLinks'
import { setOnlineStatus } from '../../src/services/connectivity'

const HOUR = 60 * 60 * 1000
const CREATED = 1700000000000

function quasarStubs () {
  const passthrough = {
    template: '<div><slot name="after" /><slot name="action" /><slot /></div>'
  }
  return {
    'q-page': passthrough,
    'q-card': passthrough,
    'q-card-section': passthrough,
    'q-separator': true,
    'q-icon': true,
    'q-btn': { template: '<button type="button"><slot /></button>' },
    'q-input': passthrough,
    'q-select': passthrough,
    'q-toggle': passthrough,
    'q-banner': passthrough,
    'q-chip': true,
    'q-checkbox': passthrough,
    PageHeader: true
  }
}

function mountBuilder () {
  return mount(ActionBuilderPage, {
    global: {
      plugins: [[Quasar, {}]],
      stubs: quasarStubs()
    }
  })
}

function reviewPacket () {
  const now = Date.now()
  return {
    v: 1,
    id: 'ACT-review-1',
    createdAt: now,
    expiresAt: now + HOUR,
    actions: [{ type: 'transfer', to: 'bob', amount: '1', asset: 'HIVE' }]
  }
}

function mountReview (store) {
  const packet = reviewPacket()
  const hash = '#' + encodeActionPacket(packet, { now: packet.createdAt })
  window.history.replaceState(null, '', '/actions/review' + hash)
  return mount(ActionReviewPage, {
    global: {
      plugins: [[Quasar, {}]],
      mocks: {
        $hiveStore: store,
        $route: { hash }
      },
      stubs: quasarStubs()
    }
  })
}

describe('ActionBuilder expiry handling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(CREATED)
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('refreshes creation time on edits and regenerates an expired link from a stale tab', async () => {
    const wrapper = mountBuilder()
    wrapper.vm.to = 'bob'
    wrapper.vm.amount = '1'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.packetCheck.valid).toBe(true)
    expect(wrapper.vm.generatedLink).toContain('/actions/review#')

    vi.setSystemTime(CREATED + 25 * HOUR)
    wrapper.vm.amount = '2'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.createdAt).toBe(CREATED + 25 * HOUR)
    expect(wrapper.vm.expired).toBe(false)
    expect(wrapper.vm.packetCheck.valid).toBe(true)
    expect(wrapper.vm.generatedLink).not.toBe('')

    vi.setSystemTime(CREATED + 50 * HOUR)
    window.dispatchEvent(new Event('focus'))
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.expired).toBe(true)
    expect(wrapper.vm.packetCheck.valid).toBe(false)
    expect(wrapper.vm.generatedLink).toBe('')
    expect(wrapper.text()).toContain('This action link has expired.')

    wrapper.vm.regenerate()
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.createdAt).toBe(CREATED + 50 * HOUR)
    expect(wrapper.vm.expired).toBe(false)
    expect(wrapper.vm.generatedLink).not.toBe('')
    wrapper.unmount()
  })

  it('validates expiry before copying and reports the expired reason', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    })
    const wrapper = mountBuilder()
    wrapper.vm.to = 'bob'
    wrapper.vm.amount = '1'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.generatedLink).not.toBe('')

    vi.setSystemTime(CREATED + 25 * HOUR)
    await wrapper.vm.copyLink()
    await wrapper.vm.$nextTick()
    expect(writeText).not.toHaveBeenCalled()
    expect(wrapper.vm.copyState).toContain('expired')
    expect(wrapper.text()).toContain('This action link has expired.')

    wrapper.vm.regenerate()
    await wrapper.vm.$nextTick()
    await wrapper.vm.copyLink()
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(wrapper.vm.generatedLink)
    expect(wrapper.vm.copyState).toBe('Copied to clipboard.')
    wrapper.unmount()
  })
})

describe('ActionReview queue failures', () => {
  let wrapper = null
  let store = null

  beforeEach(() => {
    localStorage.clear()
    setOnlineStatus(true)
    store = {
      user: { username: 'alice' },
      addToQueue: vi.fn(),
      removeFromQueue: vi.fn()
    }
  })

  afterEach(() => {
    if (wrapper) wrapper.unmount()
    wrapper = null
    setOnlineStatus(true)
    localStorage.clear()
  })

  it('does not mark the packet used or show success when offline', async () => {
    setOnlineStatus(false)
    wrapper = mountReview(store)
    wrapper.vm.confirmed = true
    await wrapper.vm.$nextTick()

    await wrapper.vm.addToQueue()
    await flushPromises()

    expect(store.addToQueue).not.toHaveBeenCalled()
    expect(wrapper.vm.queued).toBe(false)
    expect(wrapper.vm.used).toBe(false)
    expect(wrapper.vm.queueError).toContain('offline')
    expect(isPacketUsed(wrapper.vm.packet.id, wrapper.vm.digest)).toBe(false)
    expect(wrapper.text()).toContain('offline')
  })

  it('checks failed queue status, rolls back, surfaces the reason and allows a retry', async () => {
    const failedAction = ['alice', 'active', ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE' }]]
    store.addToQueue = vi.fn()
      .mockReturnValueOnce({
        action: failedAction,
        meta: { status: 'failed', error: 'Active authority rejected' },
        status: 'failed',
        ok: false,
        error: 'Active authority rejected'
      })
      .mockImplementationOnce(action => {
        const canonical = action
        return {
          action: canonical,
          meta: { status: 'pending', error: '' },
          status: 'pending',
          ok: true,
          error: ''
        }
      })
    wrapper = mountReview(store)
    wrapper.vm.confirmed = true
    await wrapper.vm.$nextTick()

    await wrapper.vm.addToQueue()
    await flushPromises()

    expect(store.removeFromQueue).toHaveBeenCalledWith(failedAction)
    expect(wrapper.vm.queued).toBe(false)
    expect(wrapper.vm.used).toBe(false)
    expect(wrapper.vm.queuedCount).toBe(0)
    expect(wrapper.vm.queueError).toBe('Active authority rejected')
    expect(wrapper.vm.confirmed).toBe(true)
    expect(isPacketUsed(wrapper.vm.packet.id, wrapper.vm.digest)).toBe(false)
    expect(wrapper.text()).toContain('Active authority rejected')

    await wrapper.vm.addToQueue()
    await flushPromises()

    expect(store.addToQueue).toHaveBeenCalledTimes(2)
    expect(wrapper.vm.queued).toBe(true)
    expect(wrapper.vm.used).toBe(true)
    expect(wrapper.vm.queuedCount).toBe(1)
    expect(wrapper.vm.queueError).toBe('')
    expect(isPacketUsed(wrapper.vm.packet.id, wrapper.vm.digest)).toBe(true)
  })
})
