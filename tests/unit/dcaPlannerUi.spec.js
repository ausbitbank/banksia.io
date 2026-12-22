import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import InternalMarket from '../../src/components/InternalMarket.vue'
import MarketDcaPlanner from '../../src/components/market/MarketDcaPlanner.vue'
import MarketTradePanel from '../../src/components/market/MarketTradePanel.vue'
import {
  DCA_STORAGE_KEY,
  addDcaPlan,
  loadDcaPlans
} from '../../src/services/market/dcaPlanner'

const QBtn = {
  name: 'QBtn',
  props: {
    label: { type: String, default: '' },
    disable: { type: Boolean, default: false }
  },
  emits: ['click'],
  template: '<button type="button" :disabled="disable" @click="$emit(\'click\', $event)"><slot /><span v-if="label">{{ label }}</span></button>'
}

function mountPlanner () {
  return mount(MarketDcaPlanner, {
    global: {
      mocks: { $q: { notify: vi.fn() } },
      stubs: {
        'q-card': { template: '<div><slot /></div>' },
        'q-card-section': { template: '<div><slot /></div>' },
        'q-icon': true,
        'q-btn': QBtn
      }
    }
  })
}

function buttonByText (wrapper, text) {
  return wrapper.findAll('button').find(button => button.text().includes(text))
}

describe('MarketDcaPlanner UI', () => {
  beforeEach(() => {
    window.localStorage.removeItem(DCA_STORAGE_KEY)
  })

  it('prefills via an emitted reminder only and does not advance or sign anything', async () => {
    const now = 1700000000000
    const state = addDcaPlan(undefined, {
      name: 'Weekly top-up',
      asset: 'HIVE',
      amount: 25,
      cadence: 'weekly',
      firstDue: now - 60_000
    }, { now })
    const plan = state.plans[0]
    expect(loadDcaPlans()).toHaveLength(1)
    const wrapper = mountPlanner()
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.plans).toHaveLength(1)

    expect(wrapper.text()).toContain('Weekly top-up')
    expect(wrapper.text()).toContain('Due now')
    await buttonByText(wrapper, 'Prefill due ticket').trigger('click')

    expect(wrapper.emitted('prefill')).toHaveLength(1)
    expect(wrapper.emitted('prefill')[0][0]).toMatchObject({
      id: plan.id,
      name: 'Weekly top-up',
      asset: 'HIVE',
      spendAsset: 'HBD',
      amount: 25,
      side: 'buy',
      nextDue: plan.nextDue
    })
    expect(loadDcaPlans()[0].nextDue).toBe(plan.nextDue)
    wrapper.unmount()
  })

  it('pauses, resumes, skips, and deletes persisted plans', async () => {
    const now = Date.now()
    addDcaPlan(undefined, {
      name: 'Daily HBD',
      asset: 'HBD',
      amount: 10,
      cadence: 'daily',
      firstDue: now - 1000
    }, { now })
    const wrapper = mountPlanner()
    await wrapper.vm.$nextTick()

    await buttonByText(wrapper, 'Pause').trigger('click')
    expect(loadDcaPlans()[0].paused).toBe(true)
    expect(wrapper.text()).toContain('Paused')

    await buttonByText(wrapper, 'Resume').trigger('click')
    expect(loadDcaPlans()[0].paused).toBe(false)
    const beforeSkip = loadDcaPlans()[0].nextDue

    await buttonByText(wrapper, 'Skip to next').trigger('click')
    const afterSkip = loadDcaPlans()[0].nextDue
    expect(afterSkip).toBeGreaterThan(beforeSkip)
    expect(afterSkip).toBeGreaterThan(now)

    await buttonByText(wrapper, 'Delete').trigger('click')
    expect(loadDcaPlans()).toEqual([])
    expect(wrapper.text()).toContain('No reminder plans yet')
    wrapper.unmount()
  })

  it('prefills the ticket state without submitting or queuing a trade', () => {
    const ticket = {
      side: 'buy',
      intent: 'aov',
      inputMode: 'receive',
      priceInput: '0.3',
      amountInput: '',
      ackWarnings: true,
      $emit: vi.fn()
    }
    MarketTradePanel.methods.prefillPlan.call(ticket, { side: 'sell', amount: 12.3456 })
    expect(ticket).toMatchObject({
      side: 'sell',
      intent: 'now',
      inputMode: 'spend',
      priceInput: '',
      amountInput: '12.346',
      ackWarnings: false
    })
    expect(ticket.$emit).not.toHaveBeenCalled()

    MarketTradePanel.methods.prefillPlan.call(ticket, { side: 'buy', amount: -5 })
    expect(ticket).toMatchObject({ side: 'buy', amountInput: '' })

    const prefill = vi.fn()
    const scroll = vi.fn()
    const notify = vi.fn()
    const market = {
      $refs: { tradePanel: { prefillPlan: prefill } },
      $nextTick: callback => {
        callback()
        return Promise.resolve()
      },
      scrollToTicket: scroll,
      $q: { notify }
    }
    InternalMarket.methods.prefillDcaPlan.call(market, {
      name: 'Weekly top-up',
      side: 'buy',
      amount: 25
    })
    expect(prefill).toHaveBeenCalledWith({ side: 'buy', amount: 25 })
    expect(scroll).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      caption: 'DCA reminder only'
    }))
  })

  it('adds a named plan from the form without creating a trade', async () => {
    const wrapper = mountPlanner()
    const nameInput = wrapper.find('input[aria-label="Plan name"]')
    const amountInput = wrapper.find('input[aria-label="Amount to spend"]')

    await nameInput.setValue('Monthly HBD')
    await wrapper.findAll('button').find(button => button.text().includes('Get HBD')).trigger('click')
    await amountInput.setValue('12.5')
    await wrapper.findAll('button').find(button => button.text().includes('Monthly')).trigger('click')
    await wrapper.find('form').trigger('submit')

    const plans = loadDcaPlans()
    expect(plans).toHaveLength(1)
    expect(plans[0]).toMatchObject({
      name: 'Monthly HBD',
      asset: 'HBD',
      spendAsset: 'HIVE',
      side: 'sell',
      amount: 12.5,
      cadence: 'monthly'
    })
    expect(wrapper.emitted('prefill')).toBeUndefined()
    wrapper.unmount()
  })
})
