import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Quasar } from 'quasar'

const mocks = vi.hoisted(() => ({
  collectNftHoldings: vi.fn()
}))

vi.mock('src/services/hive/nftHoldings', () => ({
  collectNftHoldings: mocks.collectNftHoldings
}))

import AccountNftsCard from '../../src/components/nft/AccountNftsCard.vue'

const RouterLink = {
  props: ['to'],
  template: '<a :href="to"><slot /></a>'
}

class MockIntersectionObserver {
  static instances = []

  constructor (callback, options) {
    this.callback = callback
    this.options = options
    this.observe = vi.fn()
    this.disconnect = vi.fn()
    MockIntersectionObserver.instances.push(this)
  }

  trigger (isIntersecting) {
    this.callback([{ isIntersecting }])
  }
}

function type (creator, symbol, name = symbol) {
  return { id: 1, creator, symbol, name }
}

function instance (id, holder = 'alice') {
  return { id: String(id), holder, data: '{}', tags: [], soulbound: false }
}

const qPassthrough = { template: '<div><slot /></div>' }

function mountCard (props = {}) {
  return mount(AccountNftsCard, {
    props: { username: 'alice', ...props },
    global: {
      plugins: [[Quasar, {}]],
      stubs: {
        RouterLink,
        'q-card': qPassthrough,
        'q-card-section': qPassthrough,
        'q-btn': {
          props: ['label'],
          emits: ['click'],
          template: '<button type="button" @click="$emit(\'click\', $event)">{{ label }}<slot /></button>'
        },
        'q-icon': true,
        'q-spinner-puff': true
      }
    }
  })
}

beforeEach(() => {
  MockIntersectionObserver.instances = []
  mocks.collectNftHoldings.mockReset()
  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AccountNftsCard', () => {
  it('waits for viewport visibility, then shows tracker-indexed holdings and links', async () => {
    mocks.collectNftHoldings.mockResolvedValue({
      ok: true,
      tokenCount: 2,
      failed: 0,
      total: 1,
      typesComplete: true,
      collections: [
        { type: type('creator', 'ART', 'Hive Art'), instances: [instance(1), instance(2)], hasMore: false }
      ]
    })
    const wrapper = mountCard()
    expect(mocks.collectNftHoldings).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Load collectibles')
    const observer = MockIntersectionObserver.instances[0]
    expect(observer.options).toEqual({ rootMargin: '200px' })

    observer.trigger(false)
    expect(mocks.collectNftHoldings).not.toHaveBeenCalled()
    observer.trigger(true)
    await flushPromises()

    expect(mocks.collectNftHoldings).toHaveBeenCalledWith('alice', expect.objectContaining({
      limitPerType: 5,
      maxPagesPerType: 1,
      concurrency: 4,
      signal: expect.any(AbortSignal)
    }))
    expect(wrapper.text()).toContain('2 indexed tokens across 1 indexed collection')
    expect(wrapper.text()).toContain('Hive Art')
    expect(wrapper.find('a[href="/nfts/creator/ART"]').exists()).toBe(true)
    expect(wrapper.find('.nft-account__collection .nft-glyph').text()).toBe('HA')
    expect(wrapper.find('a[href="/@alice/nfts"]').text()).toContain('View all collectibles')
  })

  it('shows known collection artwork inside collection rows', async () => {
    mocks.collectNftHoldings.mockResolvedValue({
      ok: true,
      tokenCount: 1,
      failed: 0,
      total: 1,
      typesComplete: true,
      collections: [
        { type: type('zingtoken', 'ZING', 'HoloZing'), instances: [instance(1)], hasMore: false }
      ]
    })
    const wrapper = mountCard()
    await wrapper.find('button').trigger('click')
    await flushPromises()

    const glyph = wrapper.find('.nft-account__collection .nft-glyph')
    expect(glyph.attributes('aria-label')).toBe('HoloZing artwork')
    const img = glyph.find('img')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe('https://holozing.com/haf-art/infurno.webp')
  })

  it('loads explicitly and reports partial failures without inventing coverage', async () => {
    mocks.collectNftHoldings.mockResolvedValue({
      ok: true,
      tokenCount: 1,
      failed: 1,
      total: 3,
      typesComplete: true,
      collections: [
        { type: type('creator', 'ART', 'Hive Art'), instances: [instance(1)], hasMore: false }
      ]
    })
    const wrapper = mountCard()
    await wrapper.find('button').trigger('click')
    await flushPromises()

    expect(mocks.collectNftHoldings).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('1 indexed token across 1 indexed collection')
    expect(wrapper.text()).toContain('1 of 3 collections could not be checked')
    expect(wrapper.text()).toContain('Results may be incomplete')
  })

  it('fails open with a retry button when the tracker cannot be reached', async () => {
    mocks.collectNftHoldings.mockResolvedValueOnce({ ok: false, error: 'HTTP 500' })
    mocks.collectNftHoldings.mockResolvedValueOnce({
      ok: true,
      tokenCount: 0,
      failed: 0,
      total: 1,
      typesComplete: true,
      collections: []
    })
    const wrapper = mountCard()
    await wrapper.find('button').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Could not check indexed collectibles right now.')
    const retry = wrapper.findAll('button').find(button => button.text().includes('Retry'))
    expect(retry).toBeTruthy()
    await retry.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('No indexed tokens were found for this account.')
  })

  it('aborts an in-flight request and disconnects the observer on unmount', async () => {
    mocks.collectNftHoldings.mockImplementation(() => new Promise(() => {}))
    const wrapper = mountCard()
    const observer = MockIntersectionObserver.instances[0]
    observer.trigger(true)
    await flushPromises()
    const signal = mocks.collectNftHoldings.mock.calls[0][1].signal
    expect(signal.aborted).toBe(false)

    wrapper.unmount()
    expect(signal.aborted).toBe(true)
    expect(observer.disconnect).toHaveBeenCalled()
  })
})
