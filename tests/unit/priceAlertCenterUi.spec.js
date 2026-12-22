import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ALERT_CENTER_KEY } from '../../src/services/market/priceAlertCenter'

const pricesMock = vi.hoisted(() => ({ getHivePrices: vi.fn() }))
const engineMock = vi.hoisted(() => ({ getHiveEngine: vi.fn() }))

vi.mock('src/services/prices', () => pricesMock)
vi.mock('src/services/hive/hiveEngine', () => engineMock)
vi.mock('src/services/polling', () => ({
  pollWhileVisible: vi.fn(() => ({ start: vi.fn(), stop: vi.fn() }))
}))

import PriceAlertCenter from '../../src/components/market/PriceAlertCenter.vue'

const QBtn = {
  name: 'QBtn',
  props: {
    label: { type: String, default: '' },
    disable: { type: Boolean, default: false },
    loading: { type: Boolean, default: false }
  },
  emits: ['click'],
  template: '<button type="button" :disabled="disable" :data-loading="loading" @click="$emit(\'click\', $event)"><slot /><span v-if="label">{{ label }}</span></button>'
}

function mountCenter () {
  return mount(PriceAlertCenter, {
    global: {
      mocks: { $q: { notify: vi.fn() } },
      stubs: {
        'q-card': { template: '<div><slot /></div>' },
        'q-card-section': { template: '<div><slot /></div>' },
        'q-btn': QBtn
      }
    }
  })
}

function buttonByText (wrapper, text) {
  return wrapper.findAll('button').find(button => button.text().includes(text))
}

describe('PriceAlertCenter UI', () => {
  beforeEach(() => {
    window.localStorage.removeItem(ALERT_CENTER_KEY)
    pricesMock.getHivePrices.mockReset().mockResolvedValue({
      hive: { usd: 0.5 },
      hive_dollar: { usd: 0.95 }
    })
    engineMock.getHiveEngine.mockReset().mockReturnValue({
      find: vi.fn().mockResolvedValue([])
    })
  })

  it('loads quotes, persists rules, and moves triggered alerts into history', async () => {
    const wrapper = mountCenter()
    await flushPromises()

    expect(wrapper.text()).toContain('US$0.500000')
    expect(wrapper.text()).toContain('US$0.950000')

    const targetInput = wrapper.find('input[placeholder="0.00"]')
    await targetInput.setValue('0.6')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('HIVE/USD ≥ US$0.600000')
    expect(JSON.parse(window.localStorage.getItem(ALERT_CENTER_KEY)).rules).toHaveLength(1)

    pricesMock.getHivePrices.mockResolvedValue({
      hive: { usd: 0.65 },
      hive_dollar: { usd: 0.96 }
    })
    await buttonByText(wrapper, 'Check now').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('HIVE/USD rose above US$0.600000 (now US$0.650000).')
    expect(wrapper.text()).toContain('Triggered history')
    expect(wrapper.text()).toContain('No alert rules yet')
    const stored = JSON.parse(window.localStorage.getItem(ALERT_CENTER_KEY))
    expect(stored.rules).toEqual([])
    expect(stored.history).toHaveLength(1)
    wrapper.unmount()
  })

  it('tracks Hive-Engine token alerts using metric price times HIVE/USD', async () => {
    let lastPrice = 2
    engineMock.getHiveEngine.mockReturnValue({
      find: vi.fn(async () => [{ symbol: 'LEO', lastPrice }])
    })
    const wrapper = mountCenter()
    await flushPromises()

    await buttonByText(wrapper, 'Hive-Engine token').trigger('click')
    const symbolInput = wrapper.find('input[placeholder="LEO"]')
    await symbolInput.setValue('leo')
    await wrapper.find('input[placeholder="0.00"]').setValue('3')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('LEO/USD ≥ US$3.0000')
    expect(engineMock.getHiveEngine).toHaveBeenCalled()

    lastPrice = 7
    await buttonByText(wrapper, 'Check now').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('LEO/USD rose above US$3.0000 (now US$3.5000).')
    expect(JSON.parse(window.localStorage.getItem(ALERT_CENTER_KEY)).history).toHaveLength(1)
    wrapper.unmount()
  })
})
