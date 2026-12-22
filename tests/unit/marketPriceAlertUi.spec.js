import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MarketPriceAlert from '../../src/components/market/MarketPriceAlert.vue'
import {
  ALERT_CENTER_KEY,
  LEGACY_ALERT_KEYS,
  addAlertRule,
  loadAlertCenter
} from '../../src/services/market/priceAlertCenter'

const alertBook = {
  bids: [
    { price: 0.298, hive: 300 },
    { price: 0.295, hive: 100 }
  ],
  asks: [
    { price: 0.302, hive: 100 }
  ]
}

const stubs = {
  'q-btn': {
    props: { label: { type: String, default: '' } },
    template: '<button type="button"><slot /><span v-if="label">{{ label }}</span></button>'
  },
  'q-badge': { template: '<span><slot /></span>' },
  'q-menu': { template: '<div><slot /></div>' }
}

describe('MarketPriceAlert with central alert store', () => {
  beforeEach(() => {
    window.localStorage.removeItem(ALERT_CENTER_KEY)
    for (const key of LEGACY_ALERT_KEYS) window.localStorage.removeItem(key)
  })

  it('migrates legacy market alerts and emits triggered alerts into history', async () => {
    window.localStorage.setItem(LEGACY_ALERT_KEYS[0], JSON.stringify([
      { id: 'legacy-price', type: 'price', direction: 'above', price: 0.3, createdAt: 10 }
    ]))
    const wrapper = mount(MarketPriceAlert, {
      props: { latest: 0.29, stats: { mid: 0.3 }, book: alertBook },
      global: { stubs }
    })
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('HIVE/HBD')
    expect(window.localStorage.getItem(LEGACY_ALERT_KEYS[0])).toBeNull()
    expect(loadAlertCenter().rules[0]).toMatchObject({ id: 'legacy-price', kind: 'market-price', target: 0.3 })

    const fired = wrapper.vm.check(0.31)
    expect(fired).toHaveLength(1)
    expect(wrapper.emitted('trigger')).toHaveLength(1)
    expect(wrapper.emitted('trigger')[0][0].message).toContain('HIVE/HBD price rose above')
    expect(loadAlertCenter().rules).toEqual([])
    expect(loadAlertCenter().history).toHaveLength(1)
    wrapper.unmount()
  })

  it('syncs rules added from the central alert center', async () => {
    const wrapper = mount(MarketPriceAlert, {
      props: { latest: 0.3, stats: { mid: 0.3 }, book: alertBook },
      global: { stubs }
    })
    await wrapper.vm.$nextTick()

    addAlertRule(undefined, {
      id: 'market-rule',
      kind: 'market-price',
      direction: 'above',
      target: 0.35
    })
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.alerts.map(rule => rule.id)).toEqual(['market-rule'])
    wrapper.unmount()
  })
})
