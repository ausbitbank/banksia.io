import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Quasar } from 'quasar'
import MarketTradePanel from '../../src/components/market/MarketTradePanel.vue'

const book = {
  asks: [
    { price: 0.3090, hive: 150, cumulativeHive: 150, cumulativeHbd: 46.35 },
    { price: 0.3105, hive: 220, cumulativeHive: 370, cumulativeHbd: 114.66 }
  ],
  bids: [
    { price: 0.3060, hive: 200, cumulativeHive: 200, cumulativeHbd: 61.2 },
    { price: 0.3040, hive: 400, cumulativeHive: 600, cumulativeHbd: 182.8 }
  ]
}

const stats = {
  bestBid: 0.3060,
  bestAsk: 0.3090,
  mid: 0.3075,
  latest: 0.3078,
  spread: 0.003,
  spreadPercent: 0.97
}

const account = {
  balance: '1000.000 HIVE',
  hbd_balance: '500.000 HBD',
  savings_hbd_balance: '100.000 HBD'
}

function mountTicket (overrides = {}) {
  return mount(MarketTradePanel, {
    props: {
      loggedIn: true,
      accountName: 'alice',
      account,
      stats,
      book,
      trades: [
        { price: 0.306, hive: 100, hbd: 30.6, date: '2026-12-03T10:00:00' },
        { price: 0.31, hive: 200, hbd: 62, date: '2026-12-03T11:00:00' }
      ],
      fair: { price: 0.3 },
      openOrders: [],
      ...overrides
    },
    global: {
      plugins: [[Quasar, {}]],
      stubs: {
        'router-link': { template: '<a><slot /></a>' }
      }
    }
  })
}

async function settle (wrapper) {
  await flushPromises()
  await vi.dynamicImportSettled()
  await wrapper.vm.$nextTick()
  await flushPromises()
}

async function setAmount (wrapper, value) {
  await wrapper.find('.market-ticket__amount-input').setValue(value)
  await settle(wrapper)
}

describe('market trade ticket', () => {
  it('turns a now buy into a bounded all-or-nothing order', async () => {
    const wrapper = mountTicket()
    await setAmount(wrapper, '100')

    const receipt = wrapper.find('.receipt').text()
    expect(receipt).toContain('Fills now')
    expect(receipt).toContain('All or nothing')
    expect(receipt).toContain('You pay')
    expect(receipt).toContain('100.000 HBD')
    expect(receipt).toContain('You receive')
    expect(receipt).toContain('about 322.786 HIVE')
    expect(receipt).toContain('at least 321.419')

    await wrapper.find('.market-ticket__submit').trigger('click')
    const payload = wrapper.emitted('submit')[0][0]
    expect(payload.kind).toBe('single')
    expect(payload.orders[0]).toMatchObject({
      side: 'buy',
      amountToSell: 100,
      minToReceive: 321.419,
      fillOrKill: true,
      expirySeconds: 3600
    })
  })

  it('leaves a limit order resting and shows the receive amount when filled', async () => {
    const wrapper = mountTicket()
    await wrapper.findAll('.market-ticket__door')[1].trigger('click')
    await settle(wrapper)
    expect(wrapper.find('.market-ticket__price-input').element.value).toBe('0.3075')

    await setAmount(wrapper, '100')
    const receipt = wrapper.find('.receipt').text()
    expect(receipt).toContain('Rests at your price')
    expect(receipt).toContain('when filled')
    expect(receipt).toContain('325.204 HIVE')
    expect(receipt).not.toContain('Fills now')

    await wrapper.find('.market-ticket__submit').trigger('click')
    const payload = wrapper.emitted('submit')[0][0]
    expect(payload.orders[0]).toMatchObject({
      side: 'buy',
      amountToSell: 100,
      minToReceive: 325.204,
      fillOrKill: false,
      expirySeconds: 86400
    })
  })

  it('switches to a receive-first amount and keeps the bound in HIVE', async () => {
    const wrapper = mountTicket()
    await wrapper.findAll('.market-ticket__inputmode button')[1].trigger('click')
    await setAmount(wrapper, '500')

    const receipt = wrapper.find('.receipt').text()
    expect(receipt).toContain('500.000 HIVE')
    expect(receipt).toContain('up to')
    expect(receipt).toContain('HBD')
    expect(wrapper.find('.market-ticket__asset').text()).toBe('HIVE')
  })

  it('warns about a price far from mid and blocks submission until acknowledged', async () => {
    const wrapper = mountTicket()
    await wrapper.findAll('.market-ticket__door')[1].trigger('click')
    await settle(wrapper)
    await wrapper.find('.market-ticket__price-input').setValue('0.5')
    await setAmount(wrapper, '100')

    const warnings = wrapper.find('.market-ticket__warnings').text()
    expect(warnings).toContain('away from the current mid price')
    await wrapper.find('.market-ticket__submit').trigger('click')
    expect(wrapper.emitted('submit')).toBeUndefined()
  })
})

import MarketLadderBuilder from '../../src/components/market/MarketLadderBuilder.vue'

describe('advanced ladder replace', () => {
  it('offers to cancel matching open orders and counts their funds as available', async () => {
    const wrapper = mount(MarketLadderBuilder, {
      props: {
        side: 'buy',
        stats,
        book,
        account: { balance: '100.000 HIVE', hbd_balance: '0.000 HBD' },
        openOrders: [{ side: 'buy', orderid: 123, hiveAmount: 160, totalHbd: 50 }],
        loggedIn: true
      },
      global: { plugins: [[Quasar, {}]] }
    })

    const fields = wrapper.findAll('.ladder-builder__fields input')
    await fields[0].setValue('100')
    await fields[1].setValue('1')
    await wrapper.find('.ladder-builder__replace input').setValue(true)

    expect(wrapper.find('.ladder-builder__replace-hint').text()).toContain('1 cancel')
    expect(wrapper.find('.ladder-builder__error').exists()).toBe(false)

    await wrapper.find('.ticket__submit').trigger('click')
    const payload = wrapper.emitted('submit')[0][0]
    expect(payload.cancels).toEqual([123])
    expect(payload.orders).toHaveLength(1)
    expect(payload.orders[0]).toMatchObject({ side: 'buy', fillOrKill: false })
  })
})
