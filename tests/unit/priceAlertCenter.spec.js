import { describe, expect, it, vi } from 'vitest'
import {
  ALERT_CENTER_KEY,
  ALERT_SYNC_EVENT,
  LEGACY_ALERT_KEYS,
  MAX_ALERT_HISTORY,
  addAlertRule,
  alertHistoryLabel,
  alertRuleLabel,
  clearAlertHistory,
  createAlertRule,
  evaluateAlertRules,
  formatAlertUsd,
  legacyAlertCenterState,
  loadAlertCenter,
  normalizeAlertCenterState,
  notifyBrowserAlert,
  readAlertCenter,
  recordTriggeredAlerts,
  removeAlertRule,
  setAlertNotificationsEnabled,
  subscribeAlertCenter,
  writeAlertCenter
} from '../../src/services/market/priceAlertCenter'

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

function makeRule (id, overrides = {}) {
  return createAlertRule({
    id,
    kind: 'hive-usd',
    direction: 'above',
    target: 0.5,
    ...overrides
  }, { now: 1000 })
}

describe('alert rules and labels', () => {
  it('normalizes rule kinds, directions, symbols, and validation', () => {
    const token = createAlertRule({ kind: 'he-token', symbol: ' leo ', target: '2' }, { now: 50 })
    expect(token).toMatchObject({ kind: 'he-token', symbol: 'LEO', direction: 'above', target: 2, createdAt: 50 })
    expect(token.id).toMatch(/^alert-/)

    const peg = createAlertRule({ kind: 'hbd-peg', target: 0.95 }, { id: 'peg', now: 10 })
    expect(peg.direction).toBe('below')

    expect(createAlertRule({ kind: 'he-token', target: 1 })).toBeNull()
    expect(createAlertRule({ kind: 'he-token', symbol: 'bad symbol!', target: 1 })).toBeNull()
    expect(createAlertRule({ kind: 'hive-usd', target: 0 })).toBeNull()
    expect(createAlertRule({ kind: 'hive-usd', target: -1 })).toBeNull()
    expect(createAlertRule({ kind: 'imbalance', target: 101 })).toBeNull()
    expect(createAlertRule({ kind: 'unknown', target: 1 })).toBeNull()
    expect(createAlertRule({})).toBeNull()
  })

  it('formats usd values and human-readable rule/history labels', () => {
    expect(formatAlertUsd(0.5)).toBe('US$0.500000')
    expect(formatAlertUsd(12.34567)).toBe('US$12.3457')
    expect(formatAlertUsd(0.0005)).toBe('US$0.000500')
    expect(formatAlertUsd('nope')).toBe('—')

    expect(alertRuleLabel(makeRule('hive', { direction: 'above', target: 0.5 }))).toBe('HIVE/USD ≥ US$0.500000')
    expect(alertRuleLabel(makeRule('peg', { kind: 'hbd-peg', direction: 'below', target: 0.98 }))).toBe('HBD peg ≤ US$0.980000')
    expect(alertRuleLabel(makeRule('token', { kind: 'he-token', symbol: 'LEO', direction: 'above', target: 1 }))).toBe('LEO/USD ≥ US$1.0000')
    expect(alertRuleLabel(makeRule('market', { kind: 'market-price', direction: 'above', target: 0.3 }))).toContain('HIVE/HBD ≥')
    expect(alertRuleLabel(makeRule('imb', { kind: 'imbalance', direction: 'bid', target: 60 }))).toBe('Bids ≥ 60%')
    expect(alertRuleLabel(makeRule('wall', { kind: 'wall', direction: 'appear', target: 2500 }))).toBe('Wall ≥ 2,500 HIVE appears')

    expect(alertHistoryLabel({ kind: 'hive-usd', direction: 'above', target: 0.5 })).toBe('HIVE/USD above US$0.500000')
    expect(alertHistoryLabel({ kind: 'hbd-peg', direction: 'below', target: 0.98 })).toBe('HBD peg below US$0.980000')
    expect(alertHistoryLabel({ kind: 'he-token', symbol: 'LEO', direction: 'above', target: 1 })).toBe('LEO/USD above US$1.0000')
    expect(alertHistoryLabel({ kind: 'imbalance', direction: 'ask' })).toBe('Ask depth')
    expect(alertHistoryLabel({ kind: 'wall' })).toBe('Wall')
  })
})

describe('pure alert evaluation', () => {
  it('fires external price alerts on threshold crossing and keeps the rest', () => {
    const rules = [
      makeRule('hive-above', { kind: 'hive-usd', direction: 'above', target: 0.5 }),
      makeRule('hive-below', { kind: 'hive-usd', direction: 'below', target: 0.2 }),
      makeRule('peg', { kind: 'hbd-peg', direction: 'below', target: 0.99 }),
      makeRule('leo', { kind: 'he-token', symbol: 'LEO', direction: 'above', target: 1 }),
      makeRule('swap', { kind: 'he-token', symbol: 'SWAP.HIVE', direction: 'above', target: 1.5 }),
      makeRule('market', { kind: 'market-price', direction: 'above', target: 0.3 })
    ]

    const result = evaluateAlertRules(rules, {
      hiveUsd: 0.55,
      hbdUsd: 0.98,
      tokens: { LEO: 0.5 },
      latest: 0.32
    })

    expect(result.triggered.map(event => event.rule.id)).toEqual(['hive-above', 'peg', 'market'])
    expect(result.triggered[0]).toMatchObject({
      value: 0.55,
      dedupeKey: 'hive-above',
      message: 'HIVE/USD rose above US$0.500000 (now US$0.550000).'
    })
    expect(result.triggered[1].message).toBe('HBD peg fell below US$0.990000 (now US$0.980000).')
    expect(result.triggered[2].message).toContain('HIVE/HBD price rose above')
    expect(result.rules.map(rule => rule.id)).toEqual(['hive-below', 'leo', 'swap'])
  })

  it('fires at exact thresholds and ignores missing or invalid snapshot prices', () => {
    const above = makeRule('above', { direction: 'above', target: 0.5 })
    const below = makeRule('below', { direction: 'below', target: 0.5 })
    const both = evaluateAlertRules([above, below], { hiveUsd: 0.5 })
    expect(both.triggered.map(event => event.rule.id)).toEqual(['above', 'below'])

    const missing = evaluateAlertRules([above, below], {})
    expect(missing.triggered).toEqual([])
    expect(missing.rules).toHaveLength(2)
    expect(evaluateAlertRules([above], { hiveUsd: 0 }).triggered).toEqual([])
    expect(evaluateAlertRules([above], { hiveUsd: -1 }).triggered).toEqual([])
    expect(evaluateAlertRules([above], { hiveUsd: 'not-a-number' }).triggered).toEqual([])
  })

  it('evaluates order-book imbalance and wall appearance/disappearance', () => {
    const imbalanceBook = {
      bids: [{ price: 0.298, hive: 300 }, { price: 0.295, hive: 100 }],
      asks: [{ price: 0.302, hive: 100 }]
    }
    const imbalance = evaluateAlertRules(
      [makeRule('imb', { kind: 'imbalance', direction: 'bid', target: 50 })],
      { stats: { mid: 0.3 }, book: imbalanceBook }
    )
    expect(imbalance.triggered).toHaveLength(1)
    expect(imbalance.triggered[0].message).toBe('Bid pressure reached 60.0% (threshold 50%).')
    expect(imbalance.rules).toEqual([])

    const askOnly = {
      bids: [{ price: 0.298, hive: 100 }],
      asks: [{ price: 0.302, hive: 400 }]
    }
    const askPressure = evaluateAlertRules(
      [makeRule('ask-imb', { kind: 'imbalance', direction: 'ask', target: 50 })],
      { stats: { mid: 0.3 }, book: askOnly }
    )
    expect(askPressure.triggered[0].message).toBe('Ask pressure reached 60.0% (threshold 50%).')

    const wallRule = makeRule('wall', { kind: 'wall', direction: 'appear', target: 1000 })
    const emptyBook = { bids: [], asks: [] }
    const wallBook = { bids: [], asks: [{ price: 0.303, hive: 2000 }] }
    const seeded = evaluateAlertRules([wallRule], { stats: { mid: 0.3 }, book: emptyBook }, { wallSeen: {} })
    expect(seeded.triggered).toEqual([])
    expect(seeded.wallSeen.wall.size).toBe(0)

    const appeared = evaluateAlertRules(seeded.rules, { stats: { mid: 0.3 }, book: wallBook }, { wallSeen: seeded.wallSeen })
    expect(appeared.triggered).toHaveLength(1)
    expect(appeared.triggered[0].message).toContain('Ask wall of')
    expect(appeared.triggered[0].message).toContain('appeared')
    expect(appeared.triggered[0].value).toBe(2000)

    const disappearRule = makeRule('wall-out', { kind: 'wall', direction: 'disappear', target: 1000 })
    const hasWall = evaluateAlertRules([disappearRule], { stats: { mid: 0.3 }, book: wallBook }, { wallSeen: {} })
    expect(hasWall.triggered).toEqual([])
    const disappeared = evaluateAlertRules(hasWall.rules, { stats: { mid: 0.3 }, book: emptyBook }, { wallSeen: hasWall.wallSeen })
    expect(disappeared.triggered).toHaveLength(1)
    expect(disappeared.triggered[0].message).toContain('disappeared')
  })
})

describe('alert persistence, migration, and trigger history', () => {
  it('migrates legacy v2 rules into the center and removes the legacy key', () => {
    const storage = memoryStorage({
      [LEGACY_ALERT_KEYS[0]]: JSON.stringify([
        { id: 'legacy-price', type: 'price', direction: 'above', price: 0.5, createdAt: 11 },
        { id: 'legacy-imb', type: 'imbalance', direction: 'ask', threshold: 60 },
        { id: 'legacy-wall', type: 'wall', direction: 'disappear', size: 2500 }
      ])
    })
    const state = loadAlertCenter(storage, { now: 1234 })
    expect(state.rules).toHaveLength(3)
    expect(state.rules[0]).toMatchObject({ id: 'legacy-price', kind: 'market-price', direction: 'above', target: 0.5, createdAt: 11 })
    expect(state.rules[1]).toMatchObject({ id: 'legacy-imb', kind: 'imbalance', direction: 'ask', target: 60 })
    expect(state.rules[2]).toMatchObject({ id: 'legacy-wall', kind: 'wall', direction: 'disappear', target: 2500 })
    expect(storage.getItem(ALERT_CENTER_KEY)).not.toBeNull()
    expect(storage.getItem(LEGACY_ALERT_KEYS[0])).toBeNull()
    expect(readAlertCenter(storage).rules.map(rule => rule.id)).toEqual(['legacy-price', 'legacy-imb', 'legacy-wall'])
  })

  it('uses the v1 legacy key when v2 is absent and maps default prices', () => {
    const storage = memoryStorage({
      [LEGACY_ALERT_KEYS[1]]: JSON.stringify([
        { id: 'old-default', type: 'price', price: 0.25 }
      ])
    })
    const legacy = legacyAlertCenterState(storage)
    expect(legacy.rules).toHaveLength(1)
    expect(legacy.rules[0]).toMatchObject({ id: 'old-default', kind: 'market-price', direction: 'above', target: 0.25 })
    const migrated = loadAlertCenter(storage)
    expect(migrated.rules).toHaveLength(1)
    expect(storage.getItem(LEGACY_ALERT_KEYS[1])).toBeNull()
  })

  it('adds, removes, clears history, and toggles notifications with persistence', () => {
    const storage = memoryStorage()
    const added = addAlertRule(storage, { id: 'rule-1', kind: 'hive-usd', direction: 'above', target: 0.5 }, { now: 100 })
    expect(added.rules).toHaveLength(1)
    expect(added.revision).toBe(1)
    expect(loadAlertCenter(storage).rules[0].id).toBe('rule-1')

    const duplicate = addAlertRule(storage, { id: 'rule-1', kind: 'hive-usd', direction: 'above', target: 0.6 }, { now: 200 })
    expect(duplicate.rules).toHaveLength(1)
    expect(duplicate.rules[0].target).toBe(0.5)

    const disabled = setAlertNotificationsEnabled(storage, true, { now: 300 })
    expect(disabled.notificationsEnabled).toBe(true)
    expect(loadAlertCenter(storage).notificationsEnabled).toBe(true)
    expect(setAlertNotificationsEnabled(storage, true, { now: 301 }).notificationsEnabled).toBe(true)

    const withHistory = writeAlertCenter(storage, {
      ...disabled,
      history: [{
        id: 'history-1',
        ruleId: 'rule-1',
        kind: 'hive-usd',
        direction: 'above',
        target: 0.5,
        message: 'HIVE/USD rose above US$0.500000 (now US$0.550000).',
        triggeredAt: 350,
        value: 0.55
      }]
    }, { now: 350 })
    expect(withHistory.history).toHaveLength(1)
    expect(clearAlertHistory(storage, { now: 400 }).history).toEqual([])

    const removed = removeAlertRule(storage, 'rule-1', { now: 500 })
    expect(removed.rules).toEqual([])
    expect(removeAlertRule(storage, 'missing').rules).toEqual([])
    expect(loadAlertCenter(storage).rules).toEqual([])
  })

  it('records claimed triggers once, removes fired rules, and keeps remaining rules', () => {
    const storage = memoryStorage()
    addAlertRule(storage, { id: 'hive', kind: 'hive-usd', direction: 'above', target: 0.5 }, { now: 100 })
    addAlertRule(storage, { id: 'peg', kind: 'hbd-peg', direction: 'below', target: 0.99 }, { now: 100 })
    addAlertRule(storage, { id: 'low', kind: 'hive-usd', direction: 'below', target: 0.1 }, { now: 100 })

    const evaluated = evaluateAlertRules(loadAlertCenter(storage).rules, { hiveUsd: 0.55, hbdUsd: 0.98 })
    expect(evaluated.triggered).toHaveLength(2)

    const first = recordTriggeredAlerts(storage, evaluated.triggered, { now: 500, source: 'test' })
    expect(first.claimed).toHaveLength(2)
    expect(first.claimed.map(entry => entry.rule.id)).toEqual(['hive', 'peg'])
    expect(first.claimed[0].eventId).toBe('history-hive-500-0')
    expect(first.state.rules.map(rule => rule.id)).toEqual(['low'])
    expect(first.state.history).toHaveLength(2)
    expect(first.state.history[0]).toMatchObject({
      id: 'history-hive-500-0',
      ruleId: 'hive',
      kind: 'hive-usd',
      value: 0.55,
      triggeredAt: 500
    })

    const second = recordTriggeredAlerts(storage, evaluated.triggered, { now: 600 })
    expect(second.claimed).toEqual([])
    expect(second.state.history).toHaveLength(2)
    expect(second.state.rules.map(rule => rule.id)).toEqual(['low'])

    const empty = recordTriggeredAlerts(storage, [], { now: 700 })
    expect(empty.claimed).toEqual([])
    expect(empty.state.rules.map(rule => rule.id)).toEqual(['low'])

    // Re-adding a previously fired rule id cannot replay history.
    addAlertRule(storage, { id: 'hive', kind: 'hive-usd', direction: 'above', target: 0.5 }, { now: 800 })
    const replay = recordTriggeredAlerts(storage, evaluated.triggered.slice(0, 1), { now: 900 })
    expect(replay.claimed).toEqual([])
  })

  it('does not claim rules another tab already removed', () => {
    const storage = memoryStorage()
    addAlertRule(storage, { id: 'hive', kind: 'hive-usd', direction: 'above', target: 0.5 }, { now: 100 })
    const evaluated = evaluateAlertRules(loadAlertCenter(storage).rules, { hiveUsd: 0.55 })
    // Another tab fires and removes the rule before this tab records its event.
    const otherTab = recordTriggeredAlerts(storage, evaluated.triggered, { now: 200 })
    expect(otherTab.claimed).toHaveLength(1)
    const thisTab = recordTriggeredAlerts(storage, evaluated.triggered, { now: 300 })
    expect(thisTab.claimed).toEqual([])
    expect(thisTab.state.rules).toEqual([])
    expect(thisTab.state.history).toHaveLength(1)
    expect(thisTab.state.history[0].ruleId).toBe('hive')
  })

  it('caps history at MAX_ALERT_HISTORY entries and keeps newest first', () => {
    const storage = memoryStorage()
    const oldHistory = Array.from({ length: MAX_ALERT_HISTORY }, (_, index) => ({
      id: 'old-' + index,
      ruleId: 'old-rule-' + index,
      kind: 'hive-usd',
      direction: 'above',
      target: 1,
      message: 'Old alert ' + index,
      triggeredAt: index
    }))
    writeAlertCenter(storage, {
      rules: [makeRule('new-rule')],
      history: oldHistory
    }, { now: 100, broadcast: false })
    const event = {
      rule: makeRule('new-rule'),
      value: 0.55,
      dedupeKey: 'new-rule',
      message: 'HIVE/USD rose above US$0.5000 (now US$0.5500).'
    }
    const result = recordTriggeredAlerts(storage, [event], { now: 500 })
    expect(result.claimed).toHaveLength(1)
    expect(result.state.history).toHaveLength(MAX_ALERT_HISTORY)
    expect(result.state.history[0].ruleId).toBe('new-rule')
    expect(result.state.history[MAX_ALERT_HISTORY - 1].id).toBe('old-' + (MAX_ALERT_HISTORY - 2))
    expect(result.state.history.some(entry => entry.id === 'old-' + (MAX_ALERT_HISTORY - 1))).toBe(false)
  })

  it('survives malformed state and failing storage without throwing', () => {
    const malformed = memoryStorage({ [ALERT_CENTER_KEY]: '{broken' })
    expect(loadAlertCenter(malformed)).toEqual(normalizeAlertCenterState(null))
    expect(readAlertCenter(malformed)).toEqual(normalizeAlertCenterState(null))

    const throwing = {
      getItem () { throw new Error('blocked') },
      setItem () { throw new Error('blocked') },
      removeItem () { throw new Error('blocked') }
    }
    expect(() => loadAlertCenter(throwing)).not.toThrow()
    expect(loadAlertCenter(throwing).rules).toEqual([])
    const added = addAlertRule(throwing, { id: 'offline', kind: 'hive-usd', direction: 'above', target: 0.5 }, { now: 100 })
    expect(added.rules).toHaveLength(1)
    expect(() => removeAlertRule(throwing, 'offline')).not.toThrow()
    expect(() => clearAlertHistory(throwing)).not.toThrow()
    expect(() => setAlertNotificationsEnabled(throwing, true)).not.toThrow()
  })
})

describe('cross-tab sync and optional browser notification', () => {
  it('notifies local subscribers on writes and stops after unsubscribe', () => {
    const storage = memoryStorage()
    const onChange = vi.fn()
    const unsubscribe = subscribeAlertCenter(onChange, { storage })
    const extraUnsubscribe = subscribeAlertCenter(() => {}, { storage })
    expect(extraUnsubscribe).toBeTypeOf('function')

    const state = writeAlertCenter(storage, {
      rules: [makeRule('sync-rule')],
      history: []
    }, { now: 100 })
    expect(state.rules).toHaveLength(1)
    expect(onChange).toHaveBeenCalled()
    expect(onChange.mock.calls.at(-1)[0].rules[0].id).toBe('sync-rule')

    expect(typeof ALERT_SYNC_EVENT).toBe('string')
    unsubscribe()
    extraUnsubscribe()
    onChange.mockClear()
    writeAlertCenter(storage, { ...state, rules: [] }, { now: 200 })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('notifies only when Notification permission is granted', () => {
    const instances = []
    function FakeNotification (title, options) {
      instances.push({ title, options })
    }
    FakeNotification.permission = 'granted'

    expect(notifyBrowserAlert('HIVE alert', { title: 'Alert', tag: 'hive', NotificationImpl: FakeNotification })).toBe(true)
    expect(instances).toEqual([{ title: 'Alert', options: { body: 'HIVE alert', tag: 'hive' } }])

    function Denied () {}
    Denied.permission = 'denied'
    expect(notifyBrowserAlert('HIVE alert', { NotificationImpl: Denied })).toBe(false)
    expect(notifyBrowserAlert('HIVE alert', { NotificationImpl: null })).toBe(false)

    function Throwing () { throw new Error('blocked') }
    Throwing.permission = 'granted'
    expect(notifyBrowserAlert('HIVE alert', { NotificationImpl: Throwing })).toBe(false)
  })
})
