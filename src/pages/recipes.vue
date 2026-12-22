<template>
  <q-page class="recipes-page">
    <div class="recipes-shell">
      <header class="recipes-head">
        <div class="recipes-eyebrow">Local automation</div>
        <h1 class="recipes-title">Banksia Recipes</h1>
        <p class="recipes-sub">
          Declarative local rules that watch events and prepare reviewed drafts. Rules live in this browser.
        </p>
        <p class="recipes-warning" role="note">
          Recipes never sign, queue or broadcast. Actions only notify or prepare local drafts.
        </p>
        <div class="recipes-head__actions">
          <span class="recipes-permission">
            Browser notifications: {{ notificationLabel }}
          </span>
          <q-btn
            outline
            no-caps
            color="primary"
            icon="notifications_active"
            label="Enable browser notifications"
            :disable="notificationsEnabled && notificationPermission === 'granted'"
            @click="requestNotifications"
          />
          <q-btn
            v-if="notificationsEnabled"
            flat
            no-caps
            icon="notifications_off"
            label="Disable browser notifications"
            @click="turnOffNotifications"
          />
        </div>
      </header>

      <q-tabs
        v-model="tab"
        class="recipes-tabs"
        active-color="primary"
        indicator-color="primary"
        align="left"
        no-caps
      >
        <q-tab name="rules" :label="'Rules (' + rules.length + ')'" />
        <q-tab name="history" :label="'History (' + history.length + ')'" />
        <q-tab name="inbox" :label="'Inbox (' + inbox.length + ')'" />
      </q-tabs>

      <q-tab-panels v-model="tab" animated class="recipes-panels">
        <q-tab-panel name="rules" class="recipes-panel">
          <section class="recipes-builder home-card" aria-labelledby="recipe-builder-title">
            <div class="recipes-section-head">
              <div>
                <div class="recipes-eyebrow">{{ editingId ? 'Editing' : 'Builder' }}</div>
                <h2 id="recipe-builder-title" class="recipes-section-title">
                  {{ editingId ? 'Edit recipe' : 'New recipe' }}
                </h2>
              </div>
              <q-btn
                v-if="editingId"
                flat
                dense
                no-caps
                icon="close"
                label="Cancel edit"
                @click="resetForm"
              />
            </div>

            <div class="recipes-form">
              <q-input
                v-model="name"
                dense
                outlined
                label="Recipe name"
                maxlength="80"
                counter
              />

              <div class="recipes-form-row">
                <q-select
                  v-model="triggerType"
                  dense
                  outlined
                  emit-value
                  map-options
                  :options="triggerOptions"
                  label="Trigger"
                />
                <q-toggle
                  v-model="enabled"
                  label="Enabled"
                />
              </div>

              <div class="recipes-params">
                <template v-if="triggerType === 'price' || triggerType === 'balance'">
                  <q-input
                    v-model="triggerAsset"
                    dense
                    outlined
                    label="Asset (HIVE, HBD or HE:SYMBOL)"
                  />
                  <q-select
                    v-model="triggerDirection"
                    dense
                    outlined
                    emit-value
                    map-options
                    :options="directionOptions"
                    label="Direction"
                  />
                  <q-input
                    v-if="triggerType === 'price'"
                    v-model="triggerThreshold"
                    dense
                    outlined
                    type="number"
                    label="Threshold"
                  />
                  <q-input
                    v-else
                    v-model="triggerAmount"
                    dense
                    outlined
                    type="number"
                    label="Amount"
                  />
                </template>

                <template v-else-if="triggerType === 'saved-search'">
                  <q-input
                    v-model="savedSearchQueryId"
                    dense
                    outlined
                    label="Saved search query id"
                  />
                  <q-input
                    v-model="savedSearchName"
                    dense
                    outlined
                    label="Saved search name"
                  />
                  <q-input
                    v-model="savedSearchMatch"
                    dense
                    outlined
                    label="Match event (optional)"
                  />
                </template>

                <template v-else-if="triggerType === 'account-tx'">
                  <q-input
                    v-model="account"
                    dense
                    outlined
                    label="Account"
                  />
                  <q-input
                    v-model="opTypes"
                    dense
                    outlined
                    label="Operation types (comma separated)"
                  />
                </template>

                <template v-else-if="triggerType === 'proposal'">
                  <q-input
                    v-model="proposalId"
                    dense
                    outlined
                    label="Proposal id"
                  />
                  <q-input
                    v-model="proposalStatus"
                    dense
                    outlined
                    label="Status (optional)"
                  />
                </template>

                <template v-else-if="triggerType === 'witness'">
                  <q-input
                    v-model="witness"
                    dense
                    outlined
                    label="Witness account"
                  />
                  <q-input
                    v-model="witnessStatus"
                    dense
                    outlined
                    label="Status (optional)"
                  />
                  <q-input
                    v-model="witnessMissed"
                    dense
                    outlined
                    label="Missed (optional true/false or count)"
                  />
                </template>

                <p v-else class="recipes-hint">
                  Manual recipes run only when you test or trigger them explicitly.
                </p>
              </div>

              <div class="recipes-subsection">
                <div class="recipes-subsection-head">
                  <h3 class="recipes-subsection-title">Conditions</h3>
                  <q-btn
                    flat
                    dense
                    no-caps
                    icon="add"
                    label="Add condition"
                    :disable="conditions.length >= MAX_CONDITIONS"
                    @click="addCondition"
                  />
                </div>
                <p v-if="!conditions.length" class="recipes-hint">
                  All matching triggers fire when there are no extra conditions.
                </p>
                <div v-for="(condition, index) in conditions" :key="'condition-' + index" class="condition-row">
                  <q-select
                    v-model="condition.field"
                    dense
                    outlined
                    emit-value
                    map-options
                    :options="conditionFieldOptions"
                    label="Field"
                  />
                  <q-select
                    v-model="condition.op"
                    dense
                    outlined
                    emit-value
                    map-options
                    :options="conditionOpOptions"
                    label="Operator"
                  />
                  <q-input
                    v-model="condition.value"
                    dense
                    outlined
                    :label="condition.op === 'in' ? 'Values (comma separated)' : 'Value'"
                  />
                  <q-btn
                    flat
                    dense
                    round
                    icon="remove"
                    aria-label="Remove condition"
                    @click="removeCondition(index)"
                  />
                </div>
              </div>

              <div class="recipes-subsection">
                <div class="recipes-subsection-head">
                  <h3 class="recipes-subsection-title">Actions</h3>
                  <q-btn
                    flat
                    dense
                    no-caps
                    icon="add"
                    label="Add action"
                    :disable="actions.length >= MAX_ACTIONS"
                    @click="addAction"
                  />
                </div>
                <p v-if="!actions.length" class="recipes-hint">
                  Add at least one action. Actions only record history or prepare local drafts for review.
                </p>
                <div v-for="(action, index) in actions" :key="'action-' + index" class="action-row">
                  <div class="action-row__head">
                    <q-select
                      v-model="action.type"
                      dense
                      outlined
                      emit-value
                      map-options
                      :options="actionOptions"
                      label="Action"
                    />
                    <q-btn
                      flat
                      dense
                      round
                      icon="remove"
                      aria-label="Remove action"
                      @click="removeAction(index)"
                    />
                  </div>
                  <div class="action-row__fields">
                    <q-input v-model="action.title" dense outlined label="Title / label (optional)" />
                    <q-input v-model="action.body" dense outlined label="Message / body (optional)" />
                    <q-input v-model="action.tags" dense outlined label="Tags (optional, comma separated)" />
                  </div>
                </div>
              </div>

              <q-input
                v-model="cooldownSeconds"
                dense
                outlined
                type="number"
                min="0"
                label="Cooldown (seconds)"
              />

              <div v-if="formErrors.length" class="recipes-errors" role="alert">
                <div class="recipes-errors__title">Please fix these issues</div>
                <ul>
                  <li v-for="(error, index) in formErrors" :key="'form-error-' + index">{{ error }}</li>
                </ul>
              </div>

              <div class="recipes-form__actions">
                <q-btn
                  color="primary"
                  no-caps
                  icon="save"
                  :label="editingId ? 'Update recipe' : 'Save recipe'"
                  @click="saveRecipe"
                />
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon="play_arrow"
                  label="Test with sample event"
                  @click="testDraft"
                />
                <q-btn
                  flat
                  no-caps
                  label="Reset"
                  @click="resetForm"
                />
              </div>
            </div>
          </section>

          <section v-if="lastResult" class="recipes-result home-card" aria-live="polite">
            <div class="recipes-section-head">
              <h2 class="recipes-section-title">{{ lastResult.label }}</h2>
              <q-badge :color="lastResult.matched ? 'positive' : 'grey-7'" :label="lastResult.matched ? 'Matched' : 'Not matched'" />
            </div>
            <p class="recipes-result__line">
              Reason: <code>{{ lastResult.reason }}</code>
            </p>
            <p class="recipes-result__line">
              Actions: {{ lastResult.actions.length ? lastResult.actions.join(', ') : 'none' }}
            </p>
            <pre class="recipes-result__json">{{ resultJson }}</pre>
          </section>

          <section class="recipes-list-section" aria-labelledby="recipes-list-title">
            <div class="recipes-section-head">
              <div>
                <div class="recipes-eyebrow">Saved locally</div>
                <h2 id="recipes-list-title" class="recipes-section-title">Your recipes</h2>
              </div>
            </div>

            <div v-if="!rules.length" class="recipes-empty home-card">
              <q-icon name="auto_awesome" size="30px" aria-hidden="true" />
              <h3 class="recipes-empty__title">No recipes yet</h3>
              <p class="recipes-empty__text">
                Build a recipe above to watch a price, balance, saved search, account transaction, proposal or witness.
              </p>
            </div>

            <ul v-else class="recipes-list">
              <li v-for="rule in rules" :key="rule.id" class="recipes-item home-card">
                <div class="recipes-item__main">
                  <div class="recipes-item__title-row">
                    <h3 class="recipes-item__name">{{ rule.name }}</h3>
                    <q-badge :color="rule.enabled ? 'primary' : 'grey-7'" :label="rule.enabled ? 'Enabled' : 'Paused'" />
                  </div>
                  <p class="recipes-item__summary">{{ ruleSummary(rule) }}</p>
                  <div class="recipes-item__meta">
                    <span>{{ rule.actions.length }} {{ rule.actions.length === 1 ? 'action' : 'actions' }}</span>
                    <span aria-hidden="true">·</span>
                    <span>cooldown {{ cooldownLabel(rule.cooldownMs) }}</span>
                    <span aria-hidden="true">·</span>
                    <span>last fired {{ formatWhen(rule.lastFiredAt) }}</span>
                  </div>
                </div>
                <div class="recipes-item__actions">
                  <q-toggle
                    :model-value="rule.enabled"
                    :aria-label="'Enable ' + rule.name"
                    @update:model-value="toggleRule(rule, $event)"
                  />
                  <q-btn flat dense round icon="edit" :aria-label="'Edit ' + rule.name" title="Edit" @click="startEdit(rule)" />
                  <q-btn flat dense round icon="play_arrow" :aria-label="'Test ' + rule.name" title="Test with sample event" @click="testRecipe(rule)" />
                  <q-btn flat dense round icon="bolt" :aria-label="'Run now ' + rule.name" title="Run now" @click="runNow(rule)" />
                  <q-btn flat dense round icon="delete_outline" :aria-label="'Delete ' + rule.name" title="Delete" @click="removeRecipe(rule)" />
                </div>
              </li>
            </ul>
          </section>
        </q-tab-panel>

        <q-tab-panel name="history" class="recipes-panel">
          <section class="home-card recipes-tab-card">
            <div class="recipes-section-head">
              <h2 class="recipes-section-title">Run history</h2>
              <span class="recipes-hint">Local, bounded to {{ MAX_HISTORY }} entries</span>
            </div>
            <p v-if="!history.length" class="recipes-hint">No recipe actions have fired yet.</p>
            <ul v-else class="recipes-log-list">
              <li v-for="entry in history" :key="entry.id" class="recipes-log-item">
                <div class="recipes-log-item__head">
                  <strong>{{ entry.title || entry.recipeName || 'Recipe' }}</strong>
                  <span class="recipes-log-item__meta">{{ entry.action }} · {{ formatWhen(entry.at) }}</span>
                </div>
                <p class="recipes-log-item__body">{{ entry.message || entry.body || entry.title || '' }}</p>
              </li>
            </ul>
          </section>
        </q-tab-panel>

        <q-tab-panel name="inbox" class="recipes-panel">
          <section class="home-card recipes-tab-card">
            <div class="recipes-section-head">
              <h2 class="recipes-section-title">Recipe inbox</h2>
              <q-btn
                v-if="inbox.length"
                flat
                dense
                no-caps
                icon="delete_sweep"
                label="Clear inbox"
                @click="clearInbox"
              />
            </div>
            <p class="recipes-warning recipes-warning--small" role="note">
              Recipes never sign, queue or broadcast. Actions only notify or prepare local drafts.
            </p>
            <p v-if="!inbox.length" class="recipes-hint">No drafts or prefilled items waiting for review.</p>
            <ul v-else class="recipes-log-list">
              <li v-for="item in inbox" :key="item.id" class="recipes-log-item">
                <div class="recipes-log-item__head">
                  <strong>{{ item.title }}</strong>
                  <span class="recipes-log-item__meta">{{ item.kind }} · {{ formatWhen(item.createdAt) }}</span>
                </div>
                <p v-if="item.body" class="recipes-log-item__body">{{ item.body }}</p>
                <div v-if="item.tags && item.tags.length" class="recipes-inbox-tags">
                  <q-badge v-for="tag in item.tags" :key="tag" outline color="primary" :label="tag" />
                </div>
                <pre v-if="item.payload" class="recipes-result__json">{{ item.payload }}</pre>
                <div class="recipes-inbox-actions">
                  <span class="recipes-hint">Review locally before composing</span>
                  <q-btn flat dense no-caps icon="delete_outline" label="Remove" @click="removeInboxItem(item)" />
                </div>
              </li>
            </ul>
          </section>
        </q-tab-panel>
      </q-tab-panels>
    </div>
  </q-page>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import {
  ACTION_TYPES,
  CONDITION_FIELDS,
  CONDITION_OPS,
  MAX_ACTIONS,
  MAX_CONDITIONS,
  MAX_HISTORY,
  MAX_INBOX,
  MAX_RECIPES,
  TRIGGER_TYPES,
  clearRecipeInbox,
  createRecipe,
  deleteRecipe,
  disableNotifications,
  enableNotifications,
  evaluateRecipe,
  normalizeRecipe,
  readRecipeInbox,
  readRecipesState,
  recipeSummary,
  removeRecipeInboxItem,
  runRecipes,
  sampleEventForRecipe,
  toggleRecipe,
  updateRecipe,
  validateRecipe,
  writeRecipesState
} from 'src/services/automation/recipes'

const TRIGGER_LABELS = {
  price: 'Price',
  balance: 'Balance',
  'saved-search': 'Saved search',
  'account-tx': 'Account transaction',
  proposal: 'Proposal',
  witness: 'Witness',
  manual: 'Manual'
}

const ACTION_LABELS = {
  notify: 'Notify',
  history: 'Record history',
  draft: 'Create local draft',
  prefill: 'Prefill reviewed item',
  save: 'Save local record'
}

function defaultForm () {
  return {
    editingId: '',
    name: '',
    enabled: true,
    triggerType: 'price',
    triggerAsset: 'HIVE',
    triggerDirection: 'above',
    triggerThreshold: '',
    triggerAmount: '',
    savedSearchQueryId: '',
    savedSearchName: '',
    savedSearchMatch: '',
    account: '',
    opTypes: 'transfer',
    proposalId: '',
    proposalStatus: '',
    witness: '',
    witnessStatus: '',
    witnessMissed: '',
    conditions: [],
    actions: [{ type: 'notify', title: '', body: '', tags: '' }],
    cooldownSeconds: '0',
    formErrors: []
  }
}

export default {
  name: 'BanksiaRecipesPage',
  data () {
    return {
      MAX_CONDITIONS,
      MAX_ACTIONS,
      MAX_HISTORY,
      MAX_INBOX,
      tab: 'rules',
      rules: [],
      history: [],
      inbox: [],
      notificationsEnabled: false,
      notificationPermission: 'default',
      lastResult: null,
      runSequence: 0,
      ...defaultForm()
    }
  },
  computed: {
    triggerOptions () {
      return TRIGGER_TYPES.map(value => ({ label: TRIGGER_LABELS[value] || value, value }))
    },
    directionOptions () {
      return [
        { label: 'Above', value: 'above' },
        { label: 'Below', value: 'below' }
      ]
    },
    conditionFieldOptions () {
      return CONDITION_FIELDS.map(value => ({ label: value, value }))
    },
    conditionOpOptions () {
      return CONDITION_OPS.map(value => ({ label: value, value }))
    },
    actionOptions () {
      return ACTION_TYPES.map(value => ({ label: ACTION_LABELS[value] || value, value }))
    },
    notificationLabel () {
      if (this.notificationsEnabled && this.notificationPermission === 'granted') {
        return 'enabled'
      }
      return this.notificationPermission === 'denied' ? 'blocked by browser' : 'off'
    },
    resultJson () {
      if (!this.lastResult) return ''
      return JSON.stringify({
        matched: this.lastResult.matched,
        reason: this.lastResult.reason,
        actions: this.lastResult.actions,
        event: this.lastResult.event
      }, null, 2)
    }
  },
  created () {
    this.refresh()
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this._recipesChangeHandler = () => this.refresh()
      window.addEventListener('banksia:recipes-changed', this._recipesChangeHandler)
    }
    setPageMeta({
      title: 'Banksia Recipes — banksia.io',
      description: 'Declarative local automation recipes for prices, balances and account events. Recipes never sign, queue or broadcast.',
      url: '/recipes',
      noindex: true
    })
  },
  beforeUnmount () {
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function' && this._recipesChangeHandler) {
      window.removeEventListener('banksia:recipes-changed', this._recipesChangeHandler)
      this._recipesChangeHandler = null
    }
  },
  methods: {
    refresh () {
      const now = Date.now()
      const state = readRecipesState(undefined, { now })
      this.rules = state.rules
      this.history = state.history
      this.inbox = state.inbox.length ? state.inbox : readRecipeInbox(undefined, now)
      this.notificationsEnabled = state.notificationsEnabled === true
      this.refreshPermission()
    },
    refreshPermission () {
      try {
        const host = typeof Notification !== 'undefined' ? Notification : null
        this.notificationPermission = host && typeof host.permission === 'string' ? host.permission : 'unsupported'
      } catch {
        this.notificationPermission = 'unsupported'
      }
    },
    ruleSummary (rule) {
      return recipeSummary(rule)
    },
    cooldownLabel (ms) {
      const seconds = Math.max(0, Math.round(Number(ms || 0) / 1000))
      if (!seconds) return 'none'
      if (seconds < 60) return seconds + 's'
      if (seconds < 3600) return Math.round(seconds / 60) + 'm'
      if (seconds < 86400) return Math.round(seconds / 3600) + 'h'
      return Math.round(seconds / 86400) + 'd'
    },
    formatWhen (timestamp) {
      const value = Number(timestamp)
      if (!Number.isFinite(value) || value <= 0) return 'never'
      try {
        return new Date(value).toLocaleString()
      } catch {
        return new Date(value).toISOString()
      }
    },
    toNumericInput (raw) {
      const text = String(raw ?? '').trim()
      if (!text) return text
      const number = Number(text)
      return Number.isFinite(number) ? number : text
    },
    buildTriggerParams () {
      const asset = String(this.triggerAsset || '').trim().toUpperCase()
      const direction = this.triggerDirection
      if (this.triggerType === 'price') {
        return {
          asset,
          direction,
          threshold: this.toNumericInput(this.triggerThreshold)
        }
      }
      if (this.triggerType === 'balance') {
        return {
          asset,
          direction,
          amount: this.toNumericInput(this.triggerAmount)
        }
      }
      if (this.triggerType === 'saved-search') {
        const params = {}
        const queryId = String(this.savedSearchQueryId || '').trim()
        const name = String(this.savedSearchName || '').trim()
        const match = String(this.savedSearchMatch || '').trim()
        if (queryId) params.queryId = queryId
        if (name) params.name = name
        if (match) params.match = match
        return params
      }
      if (this.triggerType === 'account-tx') {
        return {
          account: String(this.account || '').trim(),
          opTypes: String(this.opTypes || '').split(/[,\s]+/).map(item => item.trim()).filter(Boolean)
        }
      }
      if (this.triggerType === 'proposal') {
        const params = { proposalId: this.toNumericInput(this.proposalId) }
        const status = String(this.proposalStatus || '').trim()
        if (status) params.status = status
        return params
      }
      if (this.triggerType === 'witness') {
        const params = { witness: String(this.witness || '').trim() }
        const status = String(this.witnessStatus || '').trim()
        if (status) params.status = status
        const missed = String(this.witnessMissed || '').trim().toLowerCase()
        if (missed) {
          if (missed === 'true') params.missed = true
          else if (missed === 'false') params.missed = false
          else params.missed = this.toNumericInput(missed)
        }
        return params
      }
      return {}
    },
    parseConditionValue (row) {
      const op = row.op
      const raw = String(row.value ?? '').trim()
      if (op === 'in') {
        return raw ? raw.split(',').map(item => item.trim()).filter(Boolean) : []
      }
      if (op === 'gt' || op === 'gte' || op === 'lt' || op === 'lte') {
        return this.toNumericInput(raw)
      }
      if (raw === 'true') return true
      if (raw === 'false') return false
      const number = Number(raw)
      if (raw && Number.isFinite(number) && /^-?\d+(?:\.\d+)?$/.test(raw)) return number
      return raw
    },
    buildActions () {
      return this.actions.map(action => {
        const type = action.type
        const title = String(action.title || '').trim()
        const body = String(action.body || '').trim()
        const tags = String(action.tags || '').trim()
        const params = {}
        if (title) params.title = title
        if (body) {
          if (type === 'history') params.message = body
          else params.body = body
        }
        if (type === 'history' && title && !body) params.message = title
        if (type === 'save' || type === 'prefill' || type === 'draft') {
          if (tags) params.tags = tags
        }
        return { type, params }
      })
    },
    buildDraft (now) {
      const recipe = {
        v: 1,
        name: String(this.name || '').trim(),
        enabled: Boolean(this.enabled),
        trigger: { type: this.triggerType, params: this.buildTriggerParams() },
        conditions: this.conditions.map(row => ({
          field: row.field,
          op: row.op,
          value: this.parseConditionValue(row)
        })),
        actions: this.buildActions(),
        cooldownMs: Math.max(0, Math.round((Number(this.cooldownSeconds) || 0) * 1000))
      }
      if (this.editingId) recipe.id = this.editingId
      return { recipe, now }
    },
    saveRecipe () {
      const now = Date.now()
      const state = readRecipesState(undefined, { now })
      const draft = this.buildDraft(now).recipe
      const preview = {
        ...draft,
        id: this.editingId || 'recipe-preview',
        createdAt: now,
        updatedAt: now
      }
      const validation = validateRecipe(preview, { now })
      if (!validation.valid) {
        this.formErrors = validation.errors
        return
      }
      if (this.editingId) {
        const rules = updateRecipe(state.rules, this.editingId, validation.recipe, { now })
        writeRecipesState(undefined, { ...state, rules, updatedAt: now }, { now })
        this.formErrors = []
        this.resetForm()
        this.refresh()
        this.$q.notify({ type: 'positive', message: 'Recipe updated', timeout: 2500 })
        return
      }
      if (state.rules.length >= MAX_RECIPES) {
        this.formErrors = ['Recipe limit reached (max ' + MAX_RECIPES + ')']
        return
      }
      const created = createRecipe(draft, { now })
      if (!created) {
        this.formErrors = ['Recipe could not be created']
        return
      }
      const rules = [...state.rules, created].slice(-MAX_RECIPES)
      writeRecipesState(undefined, { ...state, rules, updatedAt: now }, { now })
      this.formErrors = []
      this.resetForm()
      this.refresh()
      this.$q.notify({ type: 'positive', message: 'Recipe saved locally', timeout: 2500 })
    },
    resetForm () {
      Object.assign(this, defaultForm())
    },
    startEdit (rule) {
      this.resetForm()
      const normalized = normalizeRecipe(rule) || rule
      this.editingId = normalized.id
      this.name = normalized.name
      this.enabled = normalized.enabled !== false
      this.triggerType = normalized.trigger.type
      const params = normalized.trigger.params || {}
      if (normalized.trigger.type === 'price' || normalized.trigger.type === 'balance') {
        this.triggerAsset = params.asset || ''
        this.triggerDirection = params.direction || 'above'
        if (normalized.trigger.type === 'price') this.triggerThreshold = String(params.threshold ?? '')
        else this.triggerAmount = String(params.amount ?? '')
      } else if (normalized.trigger.type === 'saved-search') {
        this.savedSearchQueryId = params.queryId || ''
        this.savedSearchName = params.name || ''
        this.savedSearchMatch = params.match !== undefined ? String(params.match) : ''
      } else if (normalized.trigger.type === 'account-tx') {
        this.account = params.account || ''
        this.opTypes = (params.opTypes || []).join(', ')
      } else if (normalized.trigger.type === 'proposal') {
        this.proposalId = params.proposalId !== undefined ? String(params.proposalId) : ''
        this.proposalStatus = params.status || ''
      } else if (normalized.trigger.type === 'witness') {
        this.witness = params.witness || ''
        this.witnessStatus = params.status || ''
        this.witnessMissed = params.missed !== undefined ? String(params.missed) : ''
      }
      this.conditions = (normalized.conditions || []).map(condition => ({
        field: condition.field,
        op: condition.op,
        value: Array.isArray(condition.value) ? condition.value.join(', ') : String(condition.value)
      }))
      this.actions = (normalized.actions || []).map(action => {
        const params = action.params || {}
        return {
          type: action.type,
          title: params.title || params.label || '',
          body: params.body || params.message || '',
          tags: Array.isArray(params.tags)
            ? params.tags.join(', ')
            : (typeof params.tags === 'string' ? params.tags : '')
        }
      })
      this.cooldownSeconds = String(Math.round((normalized.cooldownMs || 0) / 1000))
      this.tab = 'rules'
    },
    addCondition () {
      if (this.conditions.length >= MAX_CONDITIONS) return
      this.conditions.push({ field: 'value', op: 'gte', value: '' })
    },
    removeCondition (index) {
      this.conditions.splice(index, 1)
    },
    addAction () {
      if (this.actions.length >= MAX_ACTIONS) return
      this.actions.push({ type: 'notify', title: '', body: '', tags: '' })
    },
    removeAction (index) {
      this.actions.splice(index, 1)
    },
    setResult (label, kind, matched, reason, actions, event) {
      this.lastResult = {
        label,
        kind,
        matched,
        reason,
        actions,
        event
      }
    },
    testDraft () {
      const now = Date.now()
      const draft = this.buildDraft(now).recipe
      const candidate = {
        ...draft,
        id: this.editingId || 'recipe-preview',
        createdAt: now,
        updatedAt: now
      }
      const validation = validateRecipe(candidate, { now })
      if (!validation.valid) {
        this.formErrors = validation.errors
        return
      }
      const recipe = normalizeRecipe(candidate, now)
      if (!recipe) {
        this.formErrors = ['Recipe could not be prepared']
        return
      }
      const event = sampleEventForRecipe(recipe, now)
      const evaluation = evaluateRecipe({ recipe, event, now })
      this.setResult(
        'Test · ' + recipe.name,
        'test',
        evaluation.matched,
        evaluation.reason,
        evaluation.actions.map(action => action.type),
        event
      )
    },
    testRecipe (rule) {
      const now = Date.now()
      const recipe = normalizeRecipe(rule, now)
      if (!recipe) {
        this.setResult('Test · ' + (rule?.name || 'Recipe'), 'test', false, 'invalid-recipe', [], null)
        return
      }
      const event = sampleEventForRecipe(recipe, now)
      const evaluation = evaluateRecipe({ recipe, event, now })
      this.setResult(
        'Test · ' + recipe.name,
        'test',
        evaluation.matched,
        evaluation.reason,
        evaluation.actions.map(action => action.type),
        event
      )
      this.tab = 'rules'
    },
    runNow (rule) {
      const now = Date.now()
      const recipe = normalizeRecipe(rule, now)
      if (!recipe) {
        this.setResult('Run · ' + (rule?.name || 'Recipe'), 'run', false, 'invalid-recipe', [], null)
        return
      }
      const event = sampleEventForRecipe(recipe, now)
      this.runSequence += 1
      event.key = 'manual-run:' + recipe.id + ':' + now.toString(36) + ':' + this.runSequence.toString(36)
      const result = runRecipes({ rules: [rule], event, now })
      const fired = result.fired?.[0]
      const skipped = result.skipped?.[0]
      const reason = fired ? 'matched' : (skipped?.reason || result.error || 'no-match')
      this.setResult(
        'Run now · ' + recipe.name,
        'run',
        Boolean(fired),
        reason,
        fired ? fired.actions.map(action => action.type) : [],
        event
      )
      this.refresh()
      this.tab = 'rules'
    },
    toggleRule (rule, value) {
      const now = Date.now()
      const state = readRecipesState(undefined, { now })
      const next = typeof value === 'boolean' ? value : !rule.enabled
      const rules = toggleRecipe(state.rules, rule.id, next, { now })
      writeRecipesState(undefined, { ...state, rules, updatedAt: now }, { now })
      this.refresh()
    },
    removeRecipe (rule) {
      const now = Date.now()
      const state = readRecipesState(undefined, { now })
      const rules = deleteRecipe(state.rules, rule.id, { now })
      writeRecipesState(undefined, { ...state, rules, updatedAt: now }, { now })
      if (this.editingId === rule.id) this.resetForm()
      this.refresh()
    },
    async requestNotifications () {
      try {
        const host = typeof Notification !== 'undefined' ? Notification : null
        const result = await enableNotifications({
          NotificationImpl: host,
          now: Date.now()
        })
        this.refresh()
        if (result.ok) {
          this.$q.notify({ type: 'positive', message: 'Browser notifications enabled for recipes', timeout: 2500 })
        } else {
          this.$q.notify({ type: 'warning', message: 'Notifications were not enabled (' + result.permission + ')', timeout: 3500 })
        }
      } catch {
        this.refreshPermission()
        this.$q.notify({ type: 'warning', message: 'Notifications could not be enabled', timeout: 3000 })
      }
    },
    turnOffNotifications () {
      disableNotifications({ now: Date.now() })
      this.refresh()
    },
    clearInbox () {
      clearRecipeInbox(undefined, { now: Date.now() })
      this.refresh()
    },
    removeInboxItem (item) {
      removeRecipeInboxItem(undefined, item.id, { now: Date.now() })
      this.refresh()
    }
  }
}
</script>

<style scoped>
.recipes-page {
  min-height: 100%;
}

.recipes-shell {
  max-width: 980px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.recipes-head {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-bottom: var(--space-4);
}

.recipes-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.recipes-title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-display);
  font-weight: 600;
  line-height: 1.15;
}

.recipes-sub {
  max-width: 68ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.recipes-warning {
  max-width: 72ch;
  margin: var(--space-1) 0 0;
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-left: 3px solid var(--c-warning);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  color: var(--c-warning-soft);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.recipes-warning--small {
  margin: 0 0 var(--space-3);
  font-size: var(--fs-xs);
}

.recipes-head__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.recipes-permission {
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.recipes-tabs {
  margin-bottom: var(--space-2);
  border-bottom: 1px solid var(--c-border-subtle);
}

.recipes-panels {
  background: transparent;
}

.recipes-panel {
  padding: var(--space-3) 0 0;
}

.recipes-builder,
.recipes-result,
.recipes-tab-card {
  padding: var(--space-4);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-card);
}

.recipes-builder {
  margin-bottom: var(--space-4);
}

.recipes-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.recipes-section-title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
}

.recipes-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.recipes-form-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
}

.recipes-params {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.recipes-hint {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.recipes-subsection {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid var(--c-border-subtle);
}

.recipes-subsection-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.recipes-subsection-title {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.condition-row {
  display: grid;
  grid-template-columns: minmax(120px, 1fr) minmax(100px, 0.8fr) minmax(140px, 1.3fr) auto;
  align-items: center;
  gap: var(--space-2);
}

.action-row {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.action-row__head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
}

.action-row__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: var(--space-2);
}

.recipes-errors {
  padding: var(--space-3);
  border: 1px solid var(--c-negative);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  color: var(--c-negative-soft);
  font-size: var(--fs-sm);
}

.recipes-errors__title {
  margin-bottom: var(--space-1);
  font-weight: 600;
}

.recipes-errors ul {
  margin: 0;
  padding-left: var(--space-4);
}

.recipes-form__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.recipes-result {
  margin-bottom: var(--space-4);
}

.recipes-result__line {
  margin: 0 0 var(--space-1);
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
}

.recipes-result__json {
  margin: var(--space-2) 0 0;
  padding: var(--space-3);
  overflow-x: auto;
  border: 1px solid var(--c-code-border);
  border-radius: var(--radius-card);
  background: var(--c-code-bg);
  color: var(--c-code-text);
  font-size: var(--fs-2xs);
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.recipes-list-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.recipes-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-5) var(--space-4);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  text-align: center;
}

.recipes-empty > .q-icon {
  color: var(--c-text-faint);
}

.recipes-empty__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-md);
}

.recipes-empty__text {
  max-width: 52ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.recipes-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.recipes-item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
}

.recipes-item__main {
  flex: 1;
  min-width: 0;
}

.recipes-item__title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.recipes-item__name {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
}

.recipes-item__summary {
  margin: var(--space-1) 0;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
}

.recipes-item__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.recipes-item__actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

.recipes-tab-card {
  min-height: 220px;
}

.recipes-log-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.recipes-log-item {
  padding: var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.recipes-log-item__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.recipes-log-item__meta {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.recipes-log-item__body {
  margin: var(--space-2) 0 0;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.recipes-inbox-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: var(--space-2);
}

.recipes-inbox-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

@media (max-width: 599px) {
  .recipes-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .recipes-form-row,
  .condition-row {
    grid-template-columns: 1fr;
  }

  .recipes-item {
    flex-wrap: wrap;
  }

  .recipes-item__actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
