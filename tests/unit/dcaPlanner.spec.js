import { describe, expect, it } from 'vitest'
import {
  DCA_STORAGE_KEY,
  addCadence,
  addDcaPlan,
  advanceDcaPlan,
  advanceDcaPlanInStore,
  cadenceLabel,
  createDcaPlan,
  dueDcaPlans,
  isDcaPlanDue,
  loadDcaPlans,
  nextDueAfter,
  nextScheduledAfter,
  normalizeCadence,
  removeDcaPlan,
  saveDcaPlans,
  setDcaPlanPaused,
  updateDcaPlan
} from '../../src/services/market/dcaPlanner'

function memoryStorage (initial = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem (key) {
      return values.has(key) ? values.get(key) : null
    },
    setItem (key, value) {
      values.set(key, String(value))
    },
    removeItem (key) {
      values.delete(key)
    }
  }
}

const NOW = Date.UTC(2026, 4, 10, 9, 0, 0)

describe('DCA cadence and next-due math', () => {
  it('normalizes the supported cadences', () => {
    expect(normalizeCadence('Daily')).toBe('daily')
    expect(normalizeCadence(' weekly ')).toBe('weekly')
    expect(normalizeCadence('monthly')).toBe('monthly')
    expect(normalizeCadence('hourly')).toBe('')
    expect(normalizeCadence(null)).toBe('')
    expect(cadenceLabel('monthly')).toBe('Monthly')
    expect(cadenceLabel('hourly')).toBe('')
  })

  it('adds daily, weekly, and clamped monthly periods', () => {
    const base = Date.UTC(2026, 0, 15, 12, 30)
    expect(addCadence(base, 'daily')).toBe(base + 86400000)
    expect(addCadence(base, 'weekly')).toBe(base + 7 * 86400000)
    expect(addCadence(Date.UTC(2026, 0, 31, 12), 'monthly')).toBe(Date.UTC(2026, 1, 28, 12))
    expect(addCadence(Date.UTC(2024, 0, 31, 12), 'monthly')).toBe(Date.UTC(2024, 1, 29, 12))
    expect(addCadence(Date.UTC(2026, 2, 31, 12), 'monthly')).toBe(Date.UTC(2026, 3, 30, 12))
  })

  it('computes the first cadence occurrence strictly after now', () => {
    expect(nextDueAfter(Date.UTC(2026, 0, 15, 12), 'daily')).toBe(Date.UTC(2026, 0, 16, 12))
    expect(nextDueAfter(Date.UTC(2026, 0, 15, 12), 'weekly')).toBe(Date.UTC(2026, 0, 22, 12))
    expect(nextDueAfter(Date.UTC(2026, 0, 31, 12), 'monthly')).toBe(Date.UTC(2026, 1, 28, 12))
    expect(nextDueAfter(Date.UTC(2026, 0, 31), 'monthly')).toBe(Date.UTC(2026, 1, 28))
  })

  it('keeps monthly anchors on their original day across missed periods', () => {
    const anchor = Date.UTC(2026, 0, 31, 12)
    expect(nextScheduledAfter(anchor, 'monthly', Date.UTC(2026, 1, 28, 12))).toBe(Date.UTC(2026, 2, 31, 12))
    expect(nextScheduledAfter(anchor, 'monthly', Date.UTC(2026, 2, 1, 0))).toBe(Date.UTC(2026, 2, 31, 12))
    expect(nextScheduledAfter(anchor, 'monthly', Date.UTC(2025, 11, 1))).toBe(anchor)

    const dailyAnchor = Date.UTC(2026, 0, 1)
    expect(nextScheduledAfter(dailyAnchor, 'daily', Date.UTC(2026, 0, 10, 12))).toBe(Date.UTC(2026, 0, 11))
    expect(nextScheduledAfter(dailyAnchor, 'weekly', Date.UTC(2026, 0, 1))).toBe(Date.UTC(2026, 0, 8))
  })
})

describe('DCA plan creation', () => {
  it('builds a normalized HIVE buy reminder plan', () => {
    const plan = createDcaPlan({
      name: '  Weekly top-up  ',
      side: 'buy',
      pair: 'hive/hbd',
      amount: '25.5',
      cadence: 'weekly'
    }, { now: NOW, id: 'plan-buy' })

    expect(plan).toMatchObject({
      id: 'plan-buy',
      name: 'Weekly top-up',
      pair: 'HIVE/HBD',
      side: 'buy',
      asset: 'HIVE',
      spendAsset: 'HBD',
      amount: 25.5,
      cadence: 'weekly',
      anchorAt: NOW + 7 * 86400000,
      nextDue: NOW + 7 * 86400000,
      paused: false
    })
  })

  it('maps asset input to the matching side and preserves an explicit first due time', () => {
    const firstDue = Date.UTC(2026, 5, 1, 8, 30)
    const plan = createDcaPlan({
      name: 'Monthly HBD',
      asset: 'HBD',
      amount: 100,
      cadence: 'monthly',
      nextDue: firstDue
    }, { now: NOW })

    expect(plan).toMatchObject({
      side: 'sell',
      asset: 'HBD',
      spendAsset: 'HIVE',
      nextDue: firstDue,
      anchorAt: firstDue
    })
    expect(plan.id).toBeTruthy()
  })

  it('rejects incomplete or invalid plans', () => {
    const valid = { name: 'DCA', side: 'buy', amount: 10, cadence: 'daily' }
    expect(createDcaPlan({ ...valid, name: '  ' }, { now: NOW })).toBeNull()
    expect(createDcaPlan({ ...valid, name: undefined }, { now: NOW })).toBeNull()
    expect(createDcaPlan({ ...valid, amount: 0 }, { now: NOW })).toBeNull()
    expect(createDcaPlan({ ...valid, amount: -5 }, { now: NOW })).toBeNull()
    expect(createDcaPlan({ ...valid, cadence: 'hourly' }, { now: NOW })).toBeNull()
    expect(createDcaPlan({ ...valid, pair: 'BTC/USD' }, { now: NOW })).toBeNull()
    expect(createDcaPlan({ ...valid, nextDue: 'not-a-date' }, { now: NOW })).toBeNull()
  })
})

describe('DCA due reminders and advancing', () => {
  const base = createDcaPlan({
    name: 'Daily buy',
    side: 'buy',
    amount: 10,
    cadence: 'daily'
  }, { now: Date.UTC(2026, 0, 1, 0), id: 'daily' })

  it('is due at and after the scheduled time unless paused', () => {
    expect(isDcaPlanDue(base, base.nextDue - 1)).toBe(false)
    expect(isDcaPlanDue(base, base.nextDue)).toBe(true)
    expect(isDcaPlanDue(base, base.nextDue + 5000)).toBe(true)
    expect(isDcaPlanDue({ ...base, paused: true }, base.nextDue + 5000)).toBe(false)
  })

  it('lists only active due plans ordered by next due', () => {
    const early = { ...base, id: 'early', nextDue: 100, anchorAt: 100 }
    const late = { ...base, id: 'late', nextDue: 200, anchorAt: 200 }
    const paused = { ...base, id: 'paused', nextDue: 50, paused: true }
    const future = { ...base, id: 'future', nextDue: 900, anchorAt: 900 }
    const due = dueDcaPlans([late, future, paused, early], 250)
    expect(due.map(plan => plan.id)).toEqual(['early', 'late'])
  })

  it('advances reminders without changing plan identity or executing anything', () => {
    const daily = advanceDcaPlan(base, { now: Date.UTC(2026, 0, 20, 12) })
    expect(daily.id).toBe(base.id)
    expect(daily.amount).toBe(base.amount)
    expect(daily.nextDue).toBe(Date.UTC(2026, 0, 21, 0))

    const monthly = createDcaPlan({
      name: 'Monthly',
      side: 'buy',
      amount: 100,
      cadence: 'monthly',
      nextDue: Date.UTC(2026, 0, 31, 12)
    }, { now: NOW, id: 'monthly' })
    const advanced = advanceDcaPlan(monthly, { now: Date.UTC(2026, 2, 1) })
    expect(advanced.nextDue).toBe(Date.UTC(2026, 2, 31, 12))
    expect(advanced.paused).toBe(false)
  })
})

describe('DCA local persistence', () => {
  it('persists, reloads, pauses, advances, and deletes plans', () => {
    const storage = memoryStorage()
    const first = addDcaPlan(storage, {
      name: 'Weekly buy',
      side: 'buy',
      amount: 25,
      cadence: 'weekly'
    }, { now: NOW, id: 'weekly-buy' })
    expect(first.plan).not.toBeNull()
    expect(first.plans).toHaveLength(1)
    expect(loadDcaPlans(storage)).toHaveLength(1)
    expect(JSON.parse(storage.getItem(DCA_STORAGE_KEY))).toHaveLength(1)

    const duplicate = addDcaPlan(storage, {
      name: 'Duplicate',
      side: 'buy',
      amount: 25,
      cadence: 'weekly'
    }, { now: NOW, id: 'weekly-buy' })
    expect(duplicate.plan).toBeNull()
    expect(duplicate.plans).toHaveLength(1)

    const paused = setDcaPlanPaused(storage, 'weekly-buy', true, { now: NOW + 1000 })
    expect(paused.plan.paused).toBe(true)
    expect(loadDcaPlans(storage)[0].paused).toBe(true)
    const resumed = setDcaPlanPaused(storage, 'weekly-buy', false, { now: NOW + 2000 })
    expect(resumed.plan.paused).toBe(false)

    const advanced = advanceDcaPlanInStore(storage, 'weekly-buy', { now: NOW + 8 * 86400000 })
    expect(advanced.plan.nextDue).toBeGreaterThan(NOW + 8 * 86400000)
    expect(loadDcaPlans(storage)[0].nextDue).toBe(advanced.plan.nextDue)

    const updated = updateDcaPlan(storage, 'weekly-buy', { amount: 30 }, { now: NOW + 9 * 86400000 })
    expect(updated.plan.amount).toBe(30)

    const removed = removeDcaPlan(storage, 'weekly-buy')
    expect(removed.plan.id).toBe('weekly-buy')
    expect(removed.plans).toEqual([])
    expect(loadDcaPlans(storage)).toEqual([])
  })

  it('handles wrapped or malformed storage without throwing', () => {
    const wrapped = memoryStorage({
      [DCA_STORAGE_KEY]: JSON.stringify({
        plans: [
          { id: 'a', name: 'A', side: 'buy', amount: 5, cadence: 'daily', nextDue: NOW },
          { id: 'a', name: 'Duplicate', side: 'buy', amount: 5, cadence: 'daily', nextDue: NOW },
          { id: 'bad', name: 'Bad', side: 'buy', amount: 0, cadence: 'daily', nextDue: NOW }
        ]
      })
    })
    const loaded = loadDcaPlans(wrapped)
    expect(loaded).toHaveLength(1)
    expect(loaded[0]).toMatchObject({ id: 'a', name: 'A', anchorAt: NOW })

    const broken = memoryStorage({ [DCA_STORAGE_KEY]: '{not json' })
    expect(loadDcaPlans(broken)).toEqual([])
    expect(saveDcaPlans(broken, [{ nope: true }])).toEqual([])
    expect(loadDcaPlans(null)).toEqual([])
    expect(addDcaPlan(null, {
      name: 'No storage',
      side: 'buy',
      amount: 5,
      cadence: 'daily'
    }, { now: NOW, id: 'no-storage' }).plan).not.toBeNull()
  })
})
