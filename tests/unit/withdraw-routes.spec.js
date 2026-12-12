import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import WithdrawRoutes from '../../src/components/WithdrawRoutes.vue'

function mountRoutes (api) {
  return mount(WithdrawRoutes, {
    props: { username: 'alice' },
    global: {
      mocks: {
        $hive: { api },
        $hiveStore: { user: { username: 'alice' }, addToQueue: vi.fn() }
      },
      directives: { 'close-popup': {} },
      stubs: {
        'router-link': { template: '<a><slot /></a>' },
        'q-btn': { props: ['label'], template: '<button>{{ label }}<slot /></button>' },
        'q-icon': { template: '<i><slot /></i>' },
        'q-spinner': true,
        'q-popup-proxy': { template: '<div><slot /></div>' },
        'q-card': { template: '<div><slot /></div>' },
        'q-input': true,
        'q-slider': true,
        'q-checkbox': true
      }
    }
  })
}

describe('withdraw routes', () => {
  it('shows a retryable error and only shows the empty state after a successful read', async () => {
    const api = {
      getWithdrawRoutesAsync: vi.fn().mockRejectedValue(new Error('node offline'))
    }
    const wrapper = mountRoutes(api)
    await flushPromises()

    expect(wrapper.text()).toContain('node offline')
    expect(wrapper.text()).toContain('Retry')
    expect(wrapper.text()).not.toContain('No withdraw routes set')

    api.getWithdrawRoutesAsync.mockResolvedValue([])
    await wrapper.vm.getWithdrawRoutes()
    await flushPromises()

    expect(wrapper.text()).not.toContain('node offline')
    expect(wrapper.text()).toContain('No withdraw routes set')
    wrapper.unmount()
  })
})
