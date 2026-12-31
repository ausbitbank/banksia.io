import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { Quasar } from 'quasar'
import RecipesPage from '../../src/pages/recipes.vue'
import {
  MAX_ACTIONS,
  MAX_COOLDOWN_MS,
  MAX_CONDITIONS,
  MAX_HISTORY,
  MAX_INBOX,
  MAX_RECIPES,
  RECIPES_STORAGE_KEY,
  clearRecipeInbox,
  createRecipe,
  deleteRecipe,
  disableNotifications,
  enableNotifications,
  evaluateRecipe,
  normalizeRecipe,
  normalizeRecipesState,
  readRecipeInbox,
  readRecipesState,
  removeRecipeInboxItem,
  runRecipes,
  sampleEventForRecipe,
  toggleRecipe,
  updateRecipe,
  validateRecipe,
  writeRecipesState
} from '../../src/services/automation/recipes'
import {
  RECIPE_EVENT_NAME,
  bindRecipeRuntimeLifecycle,
  createRecipeRuntime
} from '../../src/services/automation/recipeRuntime'

vi.mock('src/utils/pageMeta', () => ({ setPageMeta: vi.fn() }))

function memoryStorage () {
  const map = new Map()
  return {
    map,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: key => { map.delete(key) }
  }
}

function priceRecipe (overrides = {}) {
  return {
    v: 1,
    id: 'price-1',
    name: 'HIVE dip',
    enabled: true,
    trigger: { type: 'price', params: { asset: 'HIVE', direction: 'below', threshold: 0.5 } },
    conditions: [],
    actions: [{ type: 'history', params: { title: 'HIVE dipped', message: 'HIVE below target' } }],
    cooldownMs: 0,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides
  }
}

function expectInvalid (recipe, pattern) {
  const result = validateRecipe(recipe, { now: 1000 })
  expect(result.valid, JSON.stringify(result.errors)).toBe(false)
  expect(result.recipe).toBeNull()
  if (pattern) expect(result.errors.join(' ')).toMatch(pattern)
}

function storedState (storage, rules, extra = {}) {
  return writeRecipesState(storage, {
    version: 1,
    rules,
    history: [],
    inbox: [],
    notificationsEnabled: false,
    updatedAt: 1000,
    ...extra
  }, { now: 1000, broadcast: false })
}

describe('recipe schema', () => {
  it('accepts the declarative v1 schema across allowed triggers and actions', () => {
    const triggers = [
      { type: 'price', params: { asset: 'HIVE', direction: 'above', threshold: 0.75 } },
      { type: 'manual', params: {} }
    ]
    for (const [index, trigger] of triggers.entries()) {
      const recipe = priceRecipe({
        id: 'recipe-' + index,
        name: 'Rule ' + index,
        trigger,
        conditions: [
          { field: 'value', op: 'gte', value: 0.25 },
          { field: 'tag', op: 'in', value: ['hive', 'hbd'] },
          { field: 'title', op: 'contains', value: 'HIVE' }
        ]
      })
      const result = validateRecipe(recipe, { now: 2000 })
      expect(result.valid, JSON.stringify(result.errors)).toBe(true)
      expect(result.recipe.v).toBe(1)
      expect(result.recipe.trigger.type).toBe(trigger.type)
    }

    const allActions = priceRecipe({
      actions: [
        { type: 'notify', params: { title: 'HIVE {asset} at {value}', body: 'Move noticed' } },
        { type: 'history', params: { title: 'Logged', message: 'Stored locally' } },
        { type: 'draft', params: { title: 'Draft post', body: 'Ready for review', tags: ['hive', 'market'] } },
        { type: 'prefill', params: { title: 'Prefill', body: 'Review me', payload: { asset: 'HIVE', value: 0.5 } } },
        { type: 'save', params: { title: 'Save', body: 'Local record', payload: { note: 'reviewed' } } }
      ]
    })
    const valid = validateRecipe(allActions, { now: 2000 })
    expect(valid.valid, JSON.stringify(valid.errors)).toBe(true)
    expect(valid.recipe.actions.map(action => action.type)).toEqual(['notify', 'history', 'draft', 'prefill', 'save'])
  })

  it('rejects script, queue, sign, broadcast, transfer and unknown fields/actions/triggers', () => {
    for (const key of ['queue', 'sign', 'broadcast', 'transfer', 'script', 'code', 'function', 'eval']) {
      expectInvalid({ ...priceRecipe(), [key]: 'do-something' })
    }
    expectInvalid({ ...priceRecipe(), unknownField: true }, /forbidden field|unknown field/)
    expectInvalid({
      ...priceRecipe(),
      trigger: { type: 'queue', params: {} }
    }, /trigger type not allowed/)
    expectInvalid({
      ...priceRecipe(),
      trigger: { type: 'webhook', params: {} }
    }, /trigger type not allowed/)
    expectInvalid({
      ...priceRecipe(),
      trigger: { type: 'price', params: { asset: 'HIVE', direction: 'above', threshold: 1, script: 'x' } }
    }, /forbidden trigger field/)
    expectInvalid({
      ...priceRecipe(),
      trigger: { type: 'price', params: { asset: 'HIVE', direction: 'above', threshold: 1, webhook: 'https://x' } }
    }, /unknown trigger field/)
    expectInvalid({
      ...priceRecipe(),
      trigger: { type: 'price', params: { asset: 'BTC', direction: 'above', threshold: 1 } }
    }, /asset/)
    expectInvalid({
      ...priceRecipe(),
      trigger: { type: 'price', params: { asset: 'HIVE', direction: 'above', threshold: 0 } }
    }, /threshold/)
    expectInvalid({
      ...priceRecipe(),
      trigger: { type: 'price', params: { asset: 'HIVE', direction: 'sideways', threshold: 1 } }
    }, /direction/)
    for (const type of ['balance', 'saved-search', 'account-tx', 'proposal', 'witness']) {
      expectInvalid({
        ...priceRecipe(),
        trigger: { type, params: {} }
      }, /trigger type not allowed/)
    }

    for (const type of ['queue', 'sign', 'broadcast', 'transfer', 'publish', 'webhook']) {
      expectInvalid({
        ...priceRecipe(),
        actions: [{ type, params: {} }]
      }, /action type not allowed/)
    }
    expectInvalid({
      ...priceRecipe(),
      actions: [{ type: 'draft', params: { title: 'x', script: 'alert(1)' } }]
    }, /forbidden/)
    expectInvalid({
      ...priceRecipe(),
      actions: [{ type: 'draft', params: { title: 'x', handler: () => {} } }]
    }, /forbidden|function|JSON/)
    expectInvalid({
      ...priceRecipe(),
      actions: [{ type: 'notify', params: {}, run: 'x' }]
    }, /unknown action field/)

    expectInvalid({
      ...priceRecipe(),
      conditions: [{ field: 'value', op: 'eq', value: 1, script: 'x' }]
    }, /forbidden condition field/)
    expectInvalid({
      ...priceRecipe(),
      conditions: [{ field: 'privateKey', op: 'eq', value: 'x' }]
    }, /field not allowed/)
    expectInvalid({
      ...priceRecipe(),
      conditions: [{ field: 'value', op: 'matches', value: 'x' }]
    }, /operator not allowed/)
  })

  it('enforces count, length and size caps', () => {
    expectInvalid(priceRecipe({ name: 'x'.repeat(81) }), /name/)
    expectInvalid(priceRecipe({ name: '' }), /name/)
    expectInvalid(priceRecipe({ actions: [] }), /actions/)
    expectInvalid(priceRecipe({
      conditions: Array.from({ length: MAX_CONDITIONS + 1 }, () => ({ field: 'value', op: 'gte', value: 1 }))
    }), /too many conditions/)
    expectInvalid(priceRecipe({
      actions: Array.from({ length: MAX_ACTIONS + 1 }, () => ({ type: 'history', params: {} }))
    }), /too many actions/)
    expectInvalid(priceRecipe({ cooldownMs: MAX_COOLDOWN_MS + 1 }), /cooldownMs/)
    expectInvalid(priceRecipe({
      conditions: [{ field: 'title', op: 'contains', value: 'x'.repeat(201) }]
    }), /condition 0 value/)
    expectInvalid(priceRecipe({
      actions: [{
        type: 'save',
        params: Object.fromEntries(Array.from({ length: 20 }, (_, index) => ['k' + index, 'x'.repeat(400)]))
      }]
    }), /too large/)
  })
})

describe('recipe normalization and state helpers', () => {
  it('creates normalized recipes with defaults and generated ids', () => {
    const first = createRecipe({ name: 'First rule', trigger: { type: 'manual' }, actions: [{ type: 'history', params: {} }] }, { now: 5000 })
    const second = createRecipe({ name: 'Second rule', trigger: { type: 'manual' }, actions: [{ type: 'notify', params: {} }] }, { now: 5000 })
    expect(first.v).toBe(1)
    expect(first.enabled).toBe(true)
    expect(first.conditions).toEqual([])
    expect(first.cooldownMs).toBe(0)
    expect(first.createdAt).toBe(5000)
    expect(first.updatedAt).toBe(5000)
    expect(first.id).toMatch(/^recipe-/)
    expect(second.id).not.toBe(first.id)
    expect(normalizeRecipe(null)).toBeNull()
    expect(normalizeRecipe({ ...priceRecipe(), v: 2 })).toBeNull()
  })

  it('normalizes versioned state and caps rules/history/inbox', () => {
    expect(normalizeRecipesState({ version: 2, rules: [priceRecipe()] }, 2000).rules).toEqual([])
    const rules = Array.from({ length: MAX_RECIPES + 5 }, (_, index) => priceRecipe({ id: 'rule-' + index, name: 'Rule ' + index }))
    const history = Array.from({ length: MAX_HISTORY + 5 }, (_, index) => ({
      id: 'history-' + index,
      recipeId: 'rule-0',
      recipeName: 'Rule 0',
      action: 'history',
      message: 'Entry ' + index,
      at: 1000 + index
    }))
    const inbox = Array.from({ length: MAX_INBOX + 5 }, (_, index) => ({
      id: 'inbox-' + index,
      kind: 'draft',
      recipeId: 'rule-0',
      recipeName: 'Rule 0',
      title: 'Draft ' + index,
      body: 'Body',
      createdAt: 1000 + index,
      status: 'pending'
    }))
    const state = normalizeRecipesState({
      version: 1,
      rules,
      history,
      inbox,
      claims: { stale: 100, live: 10000 },
      notificationsEnabled: true,
      updatedAt: 2000
    }, 2000)
    expect(state.rules).toHaveLength(MAX_RECIPES)
    expect(state.history).toHaveLength(MAX_HISTORY)
    expect(state.inbox).toHaveLength(MAX_INBOX)
    expect(state.claims).toEqual({ live: 10000 })
    expect(state.notificationsEnabled).toBe(true)
  })

  it('updates, toggles, deletes and persists recipes with bounded inbox', () => {
    const rules = [priceRecipe({ id: 'rule-a', name: 'A' }), priceRecipe({ id: 'rule-b', name: 'B' })]
    const updated = updateRecipe(rules, 'rule-a', { name: 'Updated A' }, { now: 2000 })
    expect(updated).not.toBe(rules)
    expect(updated[0].name).toBe('Updated A')
    expect(updated[0].id).toBe('rule-a')
    expect(updated[0].createdAt).toBe(1000)
    expect(updated[0].updatedAt).toBe(2000)
    expect(updateRecipe(rules, 'missing', { name: 'Nope' }, { now: 2000 })).toBe(rules)

    const disabled = toggleRecipe(updated, 'rule-a', false, { now: 3000 })
    expect(disabled[0].enabled).toBe(false)
    const reenabled = toggleRecipe(disabled, 'rule-a', { now: 4000 })
    expect(reenabled[0].enabled).toBe(true)
    expect(reenabled[0].updatedAt).toBe(4000)

    const deleted = deleteRecipe(reenabled, 'rule-b', { now: 5000 })
    expect(deleted.map(rule => rule.id)).toEqual(['rule-a'])
    expect(deleteRecipe(deleted, 'missing', { now: 5000 })).toEqual(deleted)

    const storage = memoryStorage()
    storedState(storage, deleted)
    expect(storage.getItem(RECIPES_STORAGE_KEY)).toContain('rule-a')
    const read = readRecipesState(storage, { now: 6000 })
    expect(read.rules.map(rule => rule.id)).toEqual(['rule-a'])
    expect(read.rules[0].enabled).toBe(true)
  })
})

describe('evaluateRecipe trigger matching, conditions and cooldown', () => {
  it('matches price thresholds inclusively and rejects mismatches', () => {
    const price = priceRecipe()
    expect(evaluateRecipe({ recipe: price, event: { type: 'price', asset: 'hive', value: 0.5 }, now: 2000 }))
      .toMatchObject({ matched: true, reason: 'matched' })
    expect(evaluateRecipe({ recipe: price, event: { type: 'price', asset: 'HIVE', price: 0.49 }, now: 2000 }).matched).toBe(true)
    expect(evaluateRecipe({ recipe: price, event: { type: 'price', asset: 'HIVE', value: 0.51 }, now: 2000 }))
      .toMatchObject({ matched: false, reason: 'trigger-mismatch' })
    expect(evaluateRecipe({ recipe: price, event: { type: 'price', asset: 'HBD', value: 0.1 }, now: 2000 }).reason)
      .toBe('trigger-mismatch')
    expect(evaluateRecipe({ recipe: price, event: { type: 'balance', asset: 'HIVE', amount: 0.1 }, now: 2000 }).reason)
      .toBe('trigger-mismatch')

    const above = priceRecipe({ trigger: { type: 'price', params: { asset: 'HIVE', direction: 'above', threshold: 0.75 } } })
    expect(evaluateRecipe({ recipe: above, event: { type: 'price', asset: 'HIVE', value: 0.75 }, now: 2000 }).matched).toBe(true)
    expect(evaluateRecipe({ recipe: above, event: { type: 'price', asset: 'HIVE', value: 0.74 }, now: 2000 }).matched).toBe(false)
  })

  it('matches manual events and rejects removed trigger types', () => {
    for (const type of ['balance', 'saved-search', 'account-tx', 'proposal', 'witness']) {
      expect(normalizeRecipe(priceRecipe({ trigger: { type, params: {} } }), 2000)).toBeNull()
    }

    const manual = priceRecipe({ id: 'manual-1', trigger: { type: 'manual', params: {} } })
    expect(evaluateRecipe({ recipe: manual, event: { type: 'manual' }, now: 2000 }).matched).toBe(true)
    expect(evaluateRecipe({ recipe: manual, event: { type: 'manual', recipeId: 'other' }, now: 2000 }).reason)
      .toBe('recipe-mismatch')
    expect(evaluateRecipe({ recipe: { ...manual, enabled: false }, event: { type: 'manual' }, now: 2000 }).reason)
      .toBe('disabled')
  })

  it('applies every allowed condition operator and rejects failed conditions', () => {
    const condition = (field, op, value) => ({ field, op, value })
    const recipeWith = conditions => priceRecipe({
      trigger: { type: 'price', params: { asset: 'HIVE', direction: 'above', threshold: 0.25 } },
      conditions
    })
    const event = {
      type: 'price',
      asset: 'HIVE',
      value: 0.6,
      changePercent: -12.5,
      account: 'alice',
      author: 'bob',
      permlink: 'hive-update',
      title: 'HIVE development update',
      tags: ['hive', 'dev'],
      status: 'active',
      amount: 42,
      memo: 'monthly payout'
    }
    expect(evaluateRecipe({ recipe: recipeWith([condition('asset', 'eq', 'hive')]), event, now: 2000 }).matched).toBe(true)
    expect(evaluateRecipe({ recipe: recipeWith([condition('asset', 'neq', 'HBD')]), event, now: 2000 }).matched).toBe(true)
    expect(evaluateRecipe({ recipe: recipeWith([condition('value', 'gt', 0.5)]), event, now: 2000 }).matched).toBe(true)
    expect(evaluateRecipe({ recipe: recipeWith([condition('value', 'gte', 0.6)]), event, now: 2000 }).matched).toBe(true)
    expect(evaluateRecipe({ recipe: recipeWith([condition('changePercent', 'lt', -10)]), event, now: 2000 }).matched).toBe(true)
    expect(evaluateRecipe({ recipe: recipeWith([condition('amount', 'lte', 42)]), event, now: 2000 }).matched).toBe(true)
    expect(evaluateRecipe({ recipe: recipeWith([condition('title', 'contains', 'development')]), event, now: 2000 }).matched).toBe(true)
    expect(evaluateRecipe({ recipe: recipeWith([condition('status', 'in', ['active', 'pending'])]), event, now: 2000 }).matched).toBe(true)
    expect(evaluateRecipe({ recipe: recipeWith([condition('value', 'gt', 0.7)]), event, now: 2000 }).reason)
      .toBe('condition-mismatch')
    expect(evaluateRecipe({ recipe: recipeWith([condition('memo', 'contains', 'missing')]), event, now: 2000 }).matched).toBe(false)
    expect(evaluateRecipe({ recipe: recipeWith([condition('author', 'eq', 'carol')]), event, now: 2000 }).matched).toBe(false)
  })

  it('enforces cooldown from lastFiredAt without firing actions', () => {
    const recipe = priceRecipe({ cooldownMs: 5000, lastFiredAt: 10000 })
    expect(evaluateRecipe({
      recipe,
      event: { type: 'price', asset: 'HIVE', value: 0.4 },
      now: 14999
    })).toEqual({ matched: false, reason: 'cooldown', actions: [] })
    const ready = evaluateRecipe({
      recipe,
      event: { type: 'price', asset: 'HIVE', value: 0.4 },
      now: 15000
    })
    expect(ready.matched).toBe(true)
    expect(ready.actions.map(action => action.type)).toEqual(['history'])
  })
})

describe('runRecipes single-fire and local-only actions', () => {
  it('writes history and review inbox items, but never queues or signs', () => {
    const storage = memoryStorage()
    const actions = [
      { type: 'notify', params: { title: 'HIVE {asset} at {value}', body: 'Price moved' } },
      { type: 'history', params: { title: 'Logged', message: 'Price moved locally' } },
      { type: 'draft', params: { title: 'Draft for {asset}', body: 'Draft body', tags: ['market', 'hive'] } },
      { type: 'prefill', params: { title: 'Prefill', body: 'Review prefill', payload: { asset: 'HIVE', price: 0.6 } } },
      { type: 'save', params: { title: 'Save', body: 'Reviewed record', payload: { note: 'save' } } }
    ]
    const recipe = priceRecipe({
      trigger: { type: 'price', params: { asset: 'HIVE', direction: 'above', threshold: 0.5 } },
      actions
    })
    storedState(storage, [recipe])
    const event = { key: 'evt-price-1', type: 'price', asset: 'HIVE', value: 0.6, price: 0.6 }

    const first = runRecipes({ storage, event, now: 2000 })
    expect(first.ok).toBe(true)
    expect(first.matched).toBe(1)
    expect(first.fired[0].recipeId).toBe('price-1')
    expect(first.fired[0].eventKey).toBe('evt-price-1')
    expect(first.fired[0].actions.map(action => action.type)).toEqual(['notify', 'history', 'draft', 'prefill', 'save'])
    expect(first.fired[0].actions.every(action => !action.error)).toBe(true)
    expect(first.actions.map(action => action.type)).toEqual(['notify', 'history', 'draft', 'prefill', 'save'])

    const state = readRecipesState(storage, { now: 2000 })
    expect(state.rules[0].lastFiredAt).toBe(2000)
    expect(state.history).toHaveLength(2)
    expect(state.history.map(entry => entry.action).sort()).toEqual(['history', 'notify'])
    expect(state.history.find(entry => entry.action === 'notify')).toMatchObject({
      title: 'HIVE HIVE at 0.6',
      body: 'Price moved'
    })
    expect(state.history.find(entry => entry.action === 'history')).toMatchObject({
      message: 'Price moved locally'
    })
    expect(state.inbox).toHaveLength(3)
    expect(state.inbox.map(item => item.kind).sort()).toEqual(['draft', 'prefill', 'save'])
    expect(state.inbox.find(item => item.kind === 'draft')).toMatchObject({
      title: 'Draft for HIVE',
      body: 'Draft body',
      tags: ['market', 'hive'],
      status: 'pending',
      payload: null
    })
    expect(state.inbox.find(item => item.kind === 'prefill').payload).toEqual({ asset: 'HIVE', price: 0.6 })
    expect(state.inbox.find(item => item.kind === 'save').payload).toEqual({ note: 'save' })
    expect(readRecipeInbox(storage, 2000)).toHaveLength(3)
    // Only local state keys exist: no signing, queue or broadcast storage.
    expect([...storage.map.keys()].every(key => key.startsWith('banksia.recipe'))).toBe(true)

    const duplicate = runRecipes({ storage, event, now: 2500 })
    expect(duplicate.ok).toBe(true)
    expect(duplicate.matched).toBe(0)
    expect(duplicate.fired).toEqual([])
    expect(duplicate.skipped).toEqual([{ recipeId: 'price-1', reason: 'duplicate' }])
    const afterDuplicate = readRecipesState(storage, { now: 2500 })
    expect(afterDuplicate.history).toHaveLength(2)
    expect(afterDuplicate.inbox).toHaveLength(3)

    // A fresh runtime over the same storage still dedupes the same recipe/event key.
    const secondRuntime = runRecipes({ storage, rules: [recipe], event, now: 2600 })
    expect(secondRuntime.matched).toBe(0)
    expect(readRecipesState(storage, { now: 2600 }).history).toHaveLength(2)
  })

  it('respects cooldown between different events for the same recipe', () => {
    const storage = memoryStorage()
    const recipe = priceRecipe({ cooldownMs: 5000 })
    storedState(storage, [recipe])
    const event = key => ({ key, type: 'price', asset: 'HIVE', value: 0.4 })

    const first = runRecipes({ storage, event: event('evt-1'), now: 2000 })
    expect(first.matched).toBe(1)
    const cooled = runRecipes({ storage, event: event('evt-2'), now: 3000 })
    expect(cooled.matched).toBe(0)
    expect(cooled.skipped).toEqual([{ recipeId: 'price-1', reason: 'cooldown' }])
    const afterCooldown = runRecipes({ storage, event: event('evt-3'), now: 7000 })
    expect(afterCooldown.matched).toBe(1)
    const finalState = readRecipesState(storage, { now: 7000 })
    expect(finalState.rules[0].lastFiredAt).toBe(7000)
    expect(finalState.history).toHaveLength(2)
  })

  it('supports an injectable dispatcher without writing default history or inbox', () => {
    const calls = []
    const dispatcher = vi.fn((action, context) => {
      calls.push({ type: action.type, recipeId: context.recipe.id, eventKey: context.event.__recipeEventKey })
      return { accepted: action.type }
    })
    const recipe = priceRecipe({
      actions: [{ type: 'history', params: {} }, { type: 'draft', params: { title: 'x' } }]
    })
    const result = runRecipes({
      rules: [recipe],
      event: { key: 'evt-dispatch', type: 'price', asset: 'HIVE', value: 0.4 },
      now: 2000,
      storage: null,
      dispatcher
    })
    expect(result.ok).toBe(true)
    expect(result.matched).toBe(1)
    expect(dispatcher).toHaveBeenCalledTimes(2)
    expect(calls).toEqual([
      { type: 'history', recipeId: 'price-1', eventKey: 'evt-dispatch' },
      { type: 'draft', recipeId: 'price-1', eventKey: 'evt-dispatch' }
    ])
    expect(result.fired[0].actions).toEqual([
      { type: 'history', ok: true, result: { accepted: 'history' } },
      { type: 'draft', ok: true, result: { accepted: 'draft' } }
    ])
    expect(result.state.history).toEqual([])
    expect(result.state.inbox).toEqual([])
  })

  it('requires explicit notification opt-in and reports browser notification results', async () => {
    const storage = memoryStorage()
    const sent = []
    const requestPermission = vi.fn(async () => {
      Notifier.permission = 'granted'
      return 'granted'
    })
    class Notifier {
      static permission = 'default'
      static requestPermission = requestPermission
      constructor (title, options) {
        sent.push({ title, options })
      }
    }
    const recipe = priceRecipe({ actions: [{ type: 'notify', params: { title: 'Alert', body: 'HIVE moved' } }] })
    storedState(storage, [recipe])

    const beforeEnable = runRecipes({
      storage,
      event: { key: 'notify-1', type: 'price', asset: 'HIVE', value: 0.4 },
      now: 2000,
      NotificationImpl: Notifier
    })
    expect(beforeEnable.matched).toBe(1)
    expect(beforeEnable.fired[0].actions[0]).toMatchObject({ type: 'notify', notified: false })
    expect(sent).toEqual([])
    expect(requestPermission).not.toHaveBeenCalled()

    const enabled = await enableNotifications({ storage, NotificationImpl: Notifier, now: 3000 })
    expect(enabled).toEqual({ ok: true, permission: 'granted' })
    expect(requestPermission).toHaveBeenCalledTimes(1)
    expect(readRecipesState(storage, { now: 3000 }).notificationsEnabled).toBe(true)

    const afterEnable = runRecipes({
      storage,
      event: { key: 'notify-2', type: 'price', asset: 'HIVE', value: 0.4 },
      now: 4000,
      NotificationImpl: Notifier
    })
    expect(afterEnable.matched).toBe(1)
    expect(afterEnable.fired[0].actions[0]).toMatchObject({ type: 'notify', notified: true })
    expect(sent).toEqual([{ title: 'Alert', options: { body: 'HIVE moved', tag: 'recipe-price-1' } }])

    disableNotifications({ storage, now: 5000 })
    expect(readRecipesState(storage, { now: 5000 }).notificationsEnabled).toBe(false)

    const deniedStorage = memoryStorage()
    storedState(deniedStorage, [recipe])
    const denied = await enableNotifications({
      storage: deniedStorage,
      NotificationImpl: { permission: 'denied', requestPermission: vi.fn() },
      now: 3000
    })
    expect(denied.ok).toBe(false)
    expect(readRecipesState(deniedStorage, { now: 3000 }).notificationsEnabled).toBe(false)
  })

  it('clears and removes inbox items locally', () => {
    const storage = memoryStorage()
    const recipe = priceRecipe({
      actions: [
        { type: 'draft', params: { title: 'Draft 1' } },
        { type: 'prefill', params: { title: 'Prefill 1' } }
      ]
    })
    storedState(storage, [recipe])
    runRecipes({
      storage,
      event: { key: 'inbox-1', type: 'price', asset: 'HIVE', value: 0.4 },
      now: 2000
    })
    const state = readRecipesState(storage, { now: 2000 })
    expect(state.inbox).toHaveLength(2)
    removeRecipeInboxItem(storage, state.inbox[0].id, { now: 3000 })
    expect(readRecipesState(storage, { now: 3000 }).inbox).toHaveLength(1)
    clearRecipeInbox(storage, { now: 4000 })
    expect(readRecipesState(storage, { now: 4000 }).inbox).toEqual([])
  })

  it('builds sample events for manual tests', () => {
    const recipe = priceRecipe({ id: 'manual-1', trigger: { type: 'manual', params: {} } })
    const sample = sampleEventForRecipe(recipe, 5000)
    expect(sample).toMatchObject({ type: 'manual', recipeId: 'manual-1', key: 'sample:manual-1:5000' })
    expect(evaluateRecipe({ recipe, event: sample, now: 5000 }).matched).toBe(true)
  })
})

function mountRecipesPage () {
  const passthrough = { template: '<div><slot /></div>' }
  return mount(RecipesPage, {
    global: {
      plugins: [[Quasar, {}]],
      mocks: { $q: { notify: vi.fn() } },
      stubs: {
        'q-page': passthrough,
        'q-tabs': passthrough,
        'q-tab': {
          props: ['label'],
          template: '<button type="button" class="q-tab">{{ label }}</button>'
        },
        'q-tab-panels': passthrough,
        'q-tab-panel': passthrough,
        'q-btn': {
          props: ['label'],
          template: '<button type="button" class="q-btn">{{ label }}<slot /></button>'
        },
        'q-input': true,
        'q-select': true,
        'q-toggle': true,
        'q-badge': true,
        'q-icon': true
      }
    }
  })
}

describe('recipes page', () => {
  let wrapper = null

  afterEach(() => {
    if (wrapper) wrapper.unmount()
    wrapper = null
    window.localStorage.clear()
  })

  it('renders the heading, warning, tabs and form controls', () => {
    wrapper = mountRecipesPage()
    expect(wrapper.findAll('h1')).toHaveLength(1)
    expect(wrapper.get('h1').text()).toBe('Banksia Recipes')
    expect(wrapper.text()).toContain('Recipes never sign, queue or broadcast. Actions only notify or prepare local drafts.')
    expect(wrapper.findAll('.q-tab')).toHaveLength(3)
    expect(wrapper.text()).toContain('Rules (0)')
    expect(wrapper.text()).toContain('History (0)')
    expect(wrapper.text()).toContain('Inbox (0)')
    expect(wrapper.text()).toContain('Test with sample event')
    expect(wrapper.text()).toContain('Save recipe')
  })

  it('saves a valid rule locally and simulates without queueing or persisting', async () => {
    wrapper = mountRecipesPage()
    wrapper.vm.name = 'HIVE price watch'
    wrapper.vm.triggerType = 'price'
    wrapper.vm.triggerAsset = 'HIVE'
    wrapper.vm.triggerDirection = 'above'
    wrapper.vm.triggerThreshold = '0.75'
    wrapper.vm.actions = [{ type: 'history', title: 'HIVE moved', body: 'Threshold crossed', tags: '' }]
    wrapper.vm.saveRecipe()
    await wrapper.vm.$nextTick()

    const saved = readRecipesState(window.localStorage, { now: Date.now() })
    expect(saved.rules).toHaveLength(1)
    expect(saved.rules[0]).toMatchObject({
      name: 'HIVE price watch',
      trigger: { type: 'price', params: { asset: 'HIVE', direction: 'above', threshold: 0.75 } }
    })
    expect(wrapper.vm.rules).toHaveLength(1)

    wrapper.vm.testRecipe(saved.rules[0])
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.lastResult).toMatchObject({ matched: true, reason: 'matched', actions: ['history'] })

    wrapper.vm.simulateRecipe(saved.rules[0])
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.lastResult).toMatchObject({
      kind: 'simulate',
      matched: true,
      reason: 'matched',
      actions: ['history']
    })
    const after = readRecipesState(window.localStorage, { now: Date.now() })
    expect(after.history).toHaveLength(0)
    expect(after.inbox).toHaveLength(0)
    expect(after.rules[0].lastFiredAt).toBeUndefined()
  })

  it('offers only price and manual triggers and renders tags only for tag-consuming actions', async () => {
    wrapper = mountRecipesPage()
    expect(wrapper.vm.triggerOptions).toEqual([
      { label: 'Price', value: 'price' },
      { label: 'Manual', value: 'manual' }
    ])
    expect(wrapper.text()).not.toContain('Run now')

    wrapper.vm.triggerType = 'manual'
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Manual recipes run only when you test or trigger them explicitly.')

    wrapper.vm.actions = [{ type: 'notify', title: '', body: '', tags: '' }]
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[label="Tags (optional, comma separated)"]').exists()).toBe(false)

    wrapper.vm.actions[0].type = 'draft'
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[label="Tags (optional, comma separated)"]').exists()).toBe(true)
    wrapper.vm.actions[0].tags = 'hive, market'
    expect(wrapper.vm.buildActions()).toEqual([
      { type: 'draft', params: { tags: 'hive, market' } }
    ])
  })
})

describe('createRecipeRuntime', () => {
  let fakeWin
  let fakeVisibility
  let runtime

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(10000)
    fakeWin = new EventTarget()
    fakeVisibility = new EventTarget()
    fakeVisibility.visibilityState = 'visible'
    runtime = null
  })

  afterEach(() => {
    if (runtime) runtime.stop()
    vi.useRealTimers()
  })

  it('polls only while visible, dedupes repeated snapshots, handles custom events and stops cleanly', async () => {
    const storage = memoryStorage()
    const recipe = priceRecipe()
    storedState(storage, [recipe])
    const provider = vi.fn(async () => ({ prices: { HIVE: 0.4 } }))

    runtime = createRecipeRuntime({
      intervalMs: 1000,
      provider,
      storage: storage,
      visibility: fakeVisibility,
      win: fakeWin,
      now: () => Date.now()
    })
    runtime.start()
    expect(runtime.isRunning()).toBe(true)
    expect(provider).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1000)
    expect(provider).toHaveBeenCalledTimes(1)
    expect(readRecipesState(storage, { now: 11000 }).history).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(1000)
    expect(provider).toHaveBeenCalledTimes(2)
    expect(readRecipesState(storage, { now: 12000 }).history).toHaveLength(1)

    fakeWin.dispatchEvent(new CustomEvent(RECIPE_EVENT_NAME, {
      detail: { key: 'external-1', type: 'price', asset: 'HIVE', value: 0.4 }
    }))
    expect(readRecipesState(storage, { now: 12000 }).history).toHaveLength(2)
    fakeWin.dispatchEvent(new CustomEvent(RECIPE_EVENT_NAME, {
      detail: { key: 'external-1', type: 'price', asset: 'HIVE', value: 0.4 }
    }))
    expect(readRecipesState(storage, { now: 12000 }).history).toHaveLength(2)

    fakeVisibility.visibilityState = 'hidden'
    fakeVisibility.dispatchEvent(new Event('visibilitychange'))
    expect(runtime.isHidden()).toBe(true)
    await vi.advanceTimersByTimeAsync(3000)
    expect(provider).toHaveBeenCalledTimes(2)
    expect((await runtime.poll()).reason).toBe('hidden')

    runtime.stop()
    expect(runtime.isRunning()).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
    fakeVisibility.visibilityState = 'visible'
    fakeVisibility.dispatchEvent(new Event('visibilitychange'))
    fakeWin.dispatchEvent(new CustomEvent(RECIPE_EVENT_NAME, {
      detail: { key: 'external-2', type: 'price', asset: 'HIVE', value: 0.4 }
    }))
    await vi.advanceTimersByTimeAsync(5000)
    expect(provider).toHaveBeenCalledTimes(2)
    expect(readRecipesState(storage, { now: 17000 }).history).toHaveLength(2)
  })

  it('does not poll while hidden and resumes when visibility returns', async () => {
    fakeVisibility.visibilityState = 'hidden'
    const storage = memoryStorage()
    storedState(storage, [priceRecipe()])
    const provider = vi.fn(async () => ({ prices: { HIVE: 0.4 } }))

    runtime = createRecipeRuntime({
      intervalMs: 1000,
      provider,
      storage,
      visibility: fakeVisibility,
      win: fakeWin,
      immediate: true,
      now: () => Date.now()
    })
    runtime.start()
    await vi.advanceTimersByTimeAsync(5000)
    expect(provider).not.toHaveBeenCalled()

    fakeVisibility.visibilityState = 'visible'
    fakeVisibility.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(provider).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1000)
    expect(provider).toHaveBeenCalledTimes(2)

    fakeVisibility.visibilityState = 'hidden'
    fakeVisibility.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(5000)
    expect(provider).toHaveBeenCalledTimes(2)
  })

  it('fetches Hive-Engine metrics for HE: asset triggers and converts to USD', async () => {
    const storage = memoryStorage()
    const fetchImpl = vi.fn(async (url, init) => {
      if (String(url).includes('coingecko')) {
        return { ok: true, json: async () => ({ hive: { usd: 0.5 }, hive_dollar: { usd: 1 } }) }
      }
      const body = JSON.parse(init.body)
      expect(body.params.table).toBe('metrics')
      expect(body.params.query).toEqual({ symbol: { $in: ['LEO'] } })
      return {
        ok: true,
        json: async () => ({
          result: [{ symbol: 'LEO', lastPrice: '2', quote: 'SWAP.HIVE', priceChangePercent: '4.5' }]
        })
      }
    })
    storedState(storage, [priceRecipe({
      id: 'he-1',
      trigger: { type: 'price', params: { asset: 'HE:LEO', direction: 'above', threshold: 0.9 } },
      actions: [{ type: 'history', params: { message: 'LEO {value}' } }]
    })])
    runtime = createRecipeRuntime({
      intervalMs: 1000,
      fetchImpl,
      storage,
      visibility: fakeVisibility,
      win: fakeWin,
      now: () => Date.now()
    })
    const result = await runtime.poll()
    expect(result.matched).toBe(1)
    expect(result.fired[0].recipeId).toBe('he-1')
    expect(readRecipesState(storage, { now: Date.now() }).history[0].message).toBe('LEO 1')
  })

  it('does not poll when there are no enabled rules and stops on manual trigger', async () => {
    const storage = memoryStorage()
    const manualRule = priceRecipe({
      id: 'manual-rule',
      trigger: { type: 'manual', params: {} },
      actions: [
        { type: 'history', params: { title: 'Manual history' } },
        { type: 'draft', params: { title: 'Manual draft', body: 'Review' } }
      ]
    })
    const disabled = priceRecipe({ id: 'disabled-rule', enabled: false })
    storedState(storage, [manualRule, disabled])
    runtime = createRecipeRuntime({
      intervalMs: 1000,
      storage,
      visibility: fakeVisibility,
      win: fakeWin,
      now: () => Date.now()
    })
    runtime.start()

    const first = runtime.triggerManual('manual-rule')
    expect(first.ok).toBe(true)
    expect(first.matched).toBe(1)
    expect(first.fired[0].recipeId).toBe('manual-rule')
    let state = readRecipesState(storage, { now: Date.now() })
    expect(state.history).toHaveLength(1)
    expect(state.history[0]).toMatchObject({ recipeId: 'manual-rule', action: 'history' })
    expect(state.inbox).toHaveLength(1)
    expect(state.inbox[0]).toMatchObject({ kind: 'draft', recipeId: 'manual-rule', title: 'Manual draft' })
    expect(state.rules.find(rule => rule.id === 'disabled-rule').lastFiredAt).toBeUndefined()

    const second = runtime.triggerManual('manual-rule')
    expect(second.matched).toBe(1)
    expect(readRecipesState(storage, { now: Date.now() }).inbox).toHaveLength(2)

    const missing = runtime.triggerManual('missing-rule')
    expect(missing.ok).toBe(true)
    expect(missing.matched).toBe(0)

    runtime.stop()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not poll when no rules are enabled', async () => {
    const storage = memoryStorage()
    storedState(storage, [priceRecipe({ enabled: false })])
    const provider = vi.fn(async () => ({ prices: { HIVE: 0.4 } }))
    runtime = createRecipeRuntime({
      intervalMs: 1000,
      provider,
      storage,
      visibility: fakeVisibility,
      win: fakeWin,
      now: () => Date.now()
    })
    runtime.start()
    await vi.advanceTimersByTimeAsync(3000)
    expect(provider).not.toHaveBeenCalled()
    expect(runtime.getLastResult().reason).toBe('no-rules')
  })

  it('catches provider errors and reports them without throwing', async () => {
    const storage = memoryStorage()
    storedState(storage, [priceRecipe()])
    const provider = vi.fn(async () => { throw new Error('network down') })
    const onError = vi.fn()
    runtime = createRecipeRuntime({
      intervalMs: 1000,
      provider,
      storage,
      visibility: fakeVisibility,
      win: fakeWin,
      onError,
      now: () => Date.now()
    })
    runtime.start()
    const result = await runtime.poll()
    expect(result.ok).toBe(false)
    expect(result.reason).toBe('error')
    expect(result.error).toBe('network down')
    expect(onError).toHaveBeenCalledTimes(1)
    expect(readRecipesState(storage, { now: Date.now() }).history).toEqual([])
  })
})

describe('recipe runtime crossings and lifecycle', () => {
  let storage
  let runtime
  let fakeWin
  let fakeVisibility
  let price
  let provider

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(10000)
    storage = memoryStorage()
    fakeWin = new EventTarget()
    fakeVisibility = new EventTarget()
    fakeVisibility.visibilityState = 'visible'
    price = 0.4
    provider = vi.fn(async () => ({ prices: { HIVE: price } }))
    storedState(storage, [priceRecipe({
      actions: [
        { type: 'history', params: { message: 'Price observed' } },
        { type: 'draft', params: { title: 'Price draft' } }
      ]
    })])
    runtime = null
  })

  afterEach(() => {
    if (runtime) runtime.stop()
    runtime = null
    vi.useRealTimers()
  })

  it('fires once per threshold crossing and again after a genuine later re-cross', async () => {
    runtime = createRecipeRuntime({
      intervalMs: 1000,
      provider,
      storage,
      visibility: fakeVisibility,
      win: fakeWin,
      now: () => Date.now()
    })
    runtime.start()

    await vi.advanceTimersByTimeAsync(1000)
    let state = readRecipesState(storage, { now: Date.now() })
    expect(state.history).toHaveLength(1)
    expect(state.inbox).toHaveLength(1)
    expect(state.rules[0].lastFiredAt).toBe(11000)
    const firstKey = state.history[0].eventKey
    expect(firstKey).toMatch(/^price:price-1:/)
    expect(state.history[0].at).toBe(11000)

    await vi.advanceTimersByTimeAsync(1000)
    expect(readRecipesState(storage, { now: Date.now() }).history).toHaveLength(1)

    price = 0.45
    await vi.advanceTimersByTimeAsync(1000)
    expect(readRecipesState(storage, { now: Date.now() }).history).toHaveLength(1)

    price = 0.6
    await vi.advanceTimersByTimeAsync(1000)
    expect(readRecipesState(storage, { now: Date.now() }).history).toHaveLength(1)

    price = 0.4
    await vi.advanceTimersByTimeAsync(1000)
    state = readRecipesState(storage, { now: Date.now() })
    expect(state.history).toHaveLength(2)
    expect(state.inbox).toHaveLength(2)
    expect(state.history[0].eventKey).not.toBe(firstKey)

    runtime.stop()
    const restarted = createRecipeRuntime({
      intervalMs: 1000,
      provider,
      storage,
      visibility: fakeVisibility,
      win: fakeWin,
      now: () => Date.now()
    })
    runtime = restarted
    restarted.start()
    await vi.advanceTimersByTimeAsync(1000)
    expect(readRecipesState(storage, { now: Date.now() }).history).toHaveLength(2)

    price = 0.6
    await vi.advanceTimersByTimeAsync(1000)
    price = 0.4
    await vi.advanceTimersByTimeAsync(1000)
    expect(readRecipesState(storage, { now: Date.now() }).history).toHaveLength(3)
  })

  it('skips stop on bfcache pagehide and restarts on pageshow', async () => {
    let running = true
    const fakeRuntime = {
      start: vi.fn(() => { running = true }),
      stop: vi.fn(() => { running = false }),
      isRunning: () => running
    }
    const detach = bindRecipeRuntimeLifecycle(fakeRuntime, fakeWin)

    const cachedHide = new Event('pagehide')
    Object.defineProperty(cachedHide, 'persisted', { value: true })
    fakeWin.dispatchEvent(cachedHide)
    expect(fakeRuntime.stop).not.toHaveBeenCalled()

    fakeWin.dispatchEvent(new Event('pagehide'))
    expect(fakeRuntime.stop).toHaveBeenCalledTimes(1)
    expect(running).toBe(false)

    fakeWin.dispatchEvent(new Event('pageshow'))
    expect(fakeRuntime.start).toHaveBeenCalledTimes(1)
    expect(running).toBe(true)

    const cachedShow = new Event('pageshow')
    Object.defineProperty(cachedShow, 'persisted', { value: true })
    fakeWin.dispatchEvent(cachedShow)
    expect(fakeRuntime.start).toHaveBeenCalledTimes(2)

    detach()
    fakeRuntime.stop()
    fakeWin.dispatchEvent(new Event('pageshow'))
    expect(fakeRuntime.start).toHaveBeenCalledTimes(2)
  })
})
