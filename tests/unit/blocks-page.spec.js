import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Quasar } from 'quasar'

const mocks = vi.hoisted(() => ({
  fetchGlobalProps: vi.fn(),
  pollWhileVisible: vi.fn(() => ({ start: vi.fn(), stop: vi.fn() }))
}))

vi.mock('src/utils/pageMeta', () => ({ setPageMeta: vi.fn() }))
vi.mock('src/services/polling', () => ({ pollWhileVisible: mocks.pollWhileVisible }))
vi.mock('src/services/chain/chainData', () => ({ fetchGlobalProps: mocks.fetchGlobalProps }))

import BlocksPage from '../../src/pages/blocks.vue'

function block (number) {
  return {
    timestamp: '2026-12-29T10:00:00',
    witness: 'alice',
    transactions: [{ id: number }]
  }
}

function mountPage (getBlockAsync) {
  return mount(BlocksPage, {
    global: {
      plugins: [[Quasar, {}]],
      mocks: {
        $hive: { api: { getBlockAsync } },
        $online: { online: true }
      },
      stubs: {
        RouterLink: true,
        DataNotice: true
      }
    }
  })
}

describe('latest blocks polling', () => {
  beforeEach(() => {
    localStorage.clear()
    mocks.fetchGlobalProps.mockReset()
    mocks.pollWhileVisible.mockClear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('fetches only newly appeared blocks and keeps the newest-first window', async () => {
    const getBlockAsync = vi.fn(async number => block(number))
    mocks.fetchGlobalProps.mockResolvedValue({ head_block_number: 100 })
    const wrapper = mountPage(getBlockAsync)
    await flushPromises()

    expect(getBlockAsync).toHaveBeenCalledTimes(10)
    expect(wrapper.vm.blocks.map(item => item.number)).toEqual([100, 99, 98, 97, 96, 95, 94, 93, 92, 91])

    getBlockAsync.mockClear()
    mocks.fetchGlobalProps.mockResolvedValue({ head_block_number: 101 })
    await wrapper.vm.loadBlocks()
    await flushPromises()

    expect(getBlockAsync).toHaveBeenCalledTimes(1)
    expect(getBlockAsync).toHaveBeenCalledWith(101)
    expect(wrapper.vm.blocks.map(item => item.number)).toEqual([101, 100, 99, 98, 97, 96, 95, 94, 93, 92])

    getBlockAsync.mockClear()
    await wrapper.vm.loadBlocks()
    await flushPromises()
    expect(getBlockAsync).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('keeps displayed blocks and reports the refresh error when a poll fails', async () => {
    const getBlockAsync = vi.fn(async number => block(number))
    mocks.fetchGlobalProps.mockResolvedValue({ head_block_number: 100 })
    const wrapper = mountPage(getBlockAsync)
    await flushPromises()
    const shown = wrapper.vm.blocks

    mocks.fetchGlobalProps.mockRejectedValueOnce(new Error('node unavailable'))
    await wrapper.vm.loadBlocks()
    await flushPromises()

    expect(wrapper.vm.blocks).toEqual(shown)
    expect(wrapper.vm.error).toBe('node unavailable')
    expect(wrapper.vm.staleAt).toBeTruthy()
    expect(wrapper.text()).toContain('Could not load blocks: node unavailable')

    wrapper.unmount()
  })
})
