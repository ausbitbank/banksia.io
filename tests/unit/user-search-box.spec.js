import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import UserSearchBox from '../../src/components/userSearchBox.vue'

function mountBox (lookupAccountsAsync) {
  return mount(UserSearchBox, {
    global: {
      mocks: {
        $hive: { api: { lookupAccountsAsync } }
      },
      stubs: {
        'q-select': { template: '<input />' }
      }
    }
  })
}

function appliedUpdate () {
  return vi.fn(callback => callback())
}

describe('userSearchBox', () => {
  it('commits lookup results through the Quasar filter callback', async () => {
    let resolve
    const lookup = vi.fn(() => new Promise(done => { resolve = done }))
    const wrapper = mountBox(lookup)
    const update = appliedUpdate()

    wrapper.vm.filterFn('al', update, vi.fn())
    expect(lookup).toHaveBeenCalledWith('al', 20)
    expect(update).not.toHaveBeenCalled()

    resolve(['alice', 'alina'])
    await flushPromises()

    expect(update).toHaveBeenCalledTimes(1)
    expect(wrapper.vm.usernameSuggestions).toEqual(['alice', 'alina'])
  })

  it('ignores a stale lookup that resolves after a newer filter', async () => {
    const pending = []
    const lookup = vi.fn(() => new Promise(done => pending.push(done)))
    const wrapper = mountBox(lookup)

    wrapper.vm.filterFn('al', appliedUpdate(), vi.fn())
    wrapper.vm.filterFn('ali', appliedUpdate(), vi.fn())

    pending[1](['alina'])
    await flushPromises()
    expect(wrapper.vm.usernameSuggestions).toEqual(['alina'])

    pending[0](['alice'])
    await flushPromises()
    expect(wrapper.vm.usernameSuggestions).toEqual(['alina'])
  })

  it('clears the list for a one-character query without calling Hive', async () => {
    const lookup = vi.fn()
    const wrapper = mountBox(lookup)
    const update = appliedUpdate()

    wrapper.vm.filterFn('a', update, vi.fn())

    expect(lookup).not.toHaveBeenCalled()
    expect(wrapper.vm.usernameSuggestions).toEqual([])
  })
})
