import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import Rc from '../../src/components/rc.vue'

function mountRc (api) {
  return mount(Rc, {
    props: { username: 'alice', compact: true },
    global: {
      mocks: {
        $hive: { api },
        $hiveStore: { user: { username: '' }, getAccount: vi.fn() }
      },
      stubs: {
        jsonViewer: true,
        'q-btn': { props: ['label'], template: '<button>{{ label }}<slot /></button>' },
        'q-icon': true,
        'q-spinner': true,
        'q-linear-progress': true,
        'q-dialog': true,
        'q-card': true
      }
    }
  })
}

describe('resource credit tile', () => {
  it('keeps an error shell with retry when rc_accounts is empty', async () => {
    const api = { callAsync: vi.fn().mockResolvedValue({ rc_accounts: [] }) }
    const wrapper = mountRc(api)
    await flushPromises()

    expect(wrapper.vm.error).toBe(true)
    expect(wrapper.text()).toContain('Resource credits could not be loaded.')
    expect(wrapper.text()).toContain('Retry')

    api.callAsync.mockResolvedValue({
      rc_accounts: [{ max_rc: 100, rc_manabar: { current_mana: 50 } }]
    })
    await wrapper.vm.init()
    await flushPromises()

    expect(wrapper.vm.error).toBe(false)
    expect(wrapper.vm.RC.max_rc).toBe(100)
    expect(wrapper.text()).toContain('50.00%')
    wrapper.unmount()
  })
})
