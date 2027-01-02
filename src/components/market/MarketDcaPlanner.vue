<template>
  <q-card id="dca-planner" flat bordered class="home-card home-panel dca-planner">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ $t('marketDcaPlanner.eyebrow') }}</div>
        <h2 class="home-panel__title">{{ $t('marketsPage.linkDcaPlanner') }}</h2>
      </div>
      <span class="dca-planner__pill">{{ $t('marketDcaPlanner.reminderOnly') }}</span>
    </q-card-section>

    <div class="dca-planner__body">
      <p class="dca-planner__copy">
        {{ $t('marketDcaPlanner.copy') }}
      </p>

      <div v-if="duePlans.length" class="dca-planner__due" role="status" aria-live="polite">
        <q-icon name="notifications_active" size="18px" aria-hidden="true" />
        <div>
          <strong>{{ $t('marketDcaPlanner.duePlansNow', { count: duePlans.length }) }}</strong>
          {{ $t('marketDcaPlanner.duePlansHint') }}
        </div>
      </div>

      <form class="dca-planner__form" @submit.prevent="addPlan">
        <div class="dca-planner__row">
          <label class="dca-planner__field dca-planner__field--name">
            <span>{{ $t('marketDcaPlanner.planName') }}</span>
            <input
              v-model="name"
              type="text"
              autocomplete="off"
              maxlength="60"
              :placeholder="$t('marketDcaPlanner.planNamePlaceholder')"
              :aria-label="$t('marketDcaPlanner.planName')"
            >
          </label>

          <fieldset class="dca-planner__fieldset">
            <legend>{{ $t('marketDcaPlanner.assetAndPair') }}</legend>
            <div class="dca-planner__pair">HIVE/HBD</div>
            <div class="dca-planner__segmented" role="group" :aria-label="$t('marketDcaPlanner.planDirectionAria')">
              <button
                type="button"
                :class="{ 'is-active': side === 'buy' }"
                :aria-pressed="side === 'buy'"
                @click="side = 'buy'"
              >{{ $t('marketDcaPlanner.directionBuy') }}</button>
              <button
                type="button"
                :class="{ 'is-active': side === 'sell' }"
                :aria-pressed="side === 'sell'"
                @click="side = 'sell'"
              >{{ $t('marketDcaPlanner.directionSell') }}</button>
            </div>
          </fieldset>
        </div>

        <div class="dca-planner__row">
          <label class="dca-planner__field">
            <span>{{ $t('marketDcaPlanner.amountToSpendWith', { asset: spendAsset }) }}</span>
            <input
              v-model.trim="amount"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              placeholder="0.000"
              :aria-label="$t('marketDcaPlanner.amountToSpend')"
            >
          </label>

          <fieldset class="dca-planner__fieldset">
            <legend>{{ $t('marketDcaPlanner.cadence') }}</legend>
            <div class="dca-planner__segmented" role="group" :aria-label="$t('marketDcaPlanner.cadenceAria')">
              <button
                v-for="option in cadenceOptions"
                :key="option.value"
                type="button"
                :class="{ 'is-active': cadence === option.value }"
                :aria-pressed="cadence === option.value"
                @click="cadence = option.value"
              >{{ option.label }}</button>
            </div>
          </fieldset>

          <label class="dca-planner__field">
            <span>{{ $t('marketDcaPlanner.firstReminder') }}</span>
            <input
              v-model="firstDue"
              type="datetime-local"
              :aria-label="$t('marketDcaPlanner.firstReminderAria')"
            >
          </label>
        </div>

        <p class="dca-planner__hint">
          {{ $t('marketDcaPlanner.hint', { spend: spendAsset, receive: receiveAsset }) }}
        </p>

        <div class="dca-planner__form-foot">
          <q-btn
            type="submit"
            no-caps
            unelevated
            color="primary"
            text-color="black"
            icon="event_repeat"
            :label="$t('marketDcaPlanner.addPlan')"
            :disable="!canAdd"
          />
        </div>
      </form>

      <section class="dca-planner__plans" aria-labelledby="dca-plans-title">
        <div class="dca-planner__plans-head">
          <h3 id="dca-plans-title" class="dca-planner__plans-title">
            {{ $t('marketDcaPlanner.savedPlans') }} <span class="dca-planner__count">{{ plans.length }}</span>
          </h3>
          <span v-if="duePlans.length" class="dca-planner__due-count">{{ $t('marketDcaPlanner.dueCount', { count: duePlans.length }) }}</span>
        </div>

        <ul v-if="sortedPlans.length" class="dca-planner__list">
          <li
            v-for="plan in sortedPlans"
            :key="plan.id"
            class="dca-planner__plan"
            :class="{ 'is-due': isPlanDue(plan), 'is-paused': plan.paused }"
          >
            <div class="dca-planner__plan-main">
              <div class="dca-planner__plan-heading">
                <strong class="dca-planner__plan-name">{{ plan.name }}</strong>
                <span v-if="plan.paused" class="dca-planner__badge">{{ $t('marketDcaPlanner.paused') }}</span>
                <span v-else-if="isPlanDue(plan)" class="dca-planner__badge dca-planner__badge--due" role="status">
                  {{ $t('marketDcaPlanner.dueNow') }}
                </span>
                <span v-else class="dca-planner__badge">{{ relativeDue(plan.nextDue) }}</span>
              </div>
              <div class="dca-planner__plan-meta">
                {{ $t('marketDcaPlanner.planMeta', { pair: plan.pair, asset: plan.asset, spend: plan.spendAsset }) }} ·
                {{ formatAmount(plan.amount) }} {{ plan.spendAsset }} · {{ cadenceLabel(plan.cadence) }}
              </div>
              <div class="dca-planner__plan-meta">
                <span v-if="plan.paused">{{ $t('marketDcaPlanner.pausedHint') }}</span>
                <span v-else-if="isPlanDue(plan)">
                  {{ $t('marketDcaPlanner.dueReview', { time: formatDue(plan.nextDue) }) }}
                </span>
                <span v-else>{{ $t('marketDcaPlanner.nextReminder', { time: formatDue(plan.nextDue) }) }}</span>
              </div>
            </div>

            <div class="dca-planner__plan-actions">
              <q-btn
                dense
                no-caps
                :unelevated="isPlanDue(plan)"
                :outline="!isPlanDue(plan)"
                color="primary"
                :text-color="isPlanDue(plan) ? 'black' : undefined"
                size="sm"
                icon="edit"
                :label="isPlanDue(plan) ? $t('marketDcaPlanner.prefillDue') : $t('marketDcaPlanner.prefill')"
                :disable="plan.paused"
                :aria-label="$t('marketDcaPlanner.prefillAria', { name: plan.name })"
                @click="prefill(plan)"
              />
              <q-btn
                v-if="!plan.paused"
                flat
                dense
                no-caps
                size="sm"
                icon="skip_next"
                :label="$t('marketDcaPlanner.skip')"
                :aria-label="$t('marketDcaPlanner.skipAria', { name: plan.name })"
                :title="$t('marketDcaPlanner.skipTitle')"
                @click="advance(plan)"
              />
              <q-btn
                flat
                dense
                no-caps
                size="sm"
                :icon="plan.paused ? 'play_arrow' : 'pause'"
                :label="plan.paused ? $t('marketDcaPlanner.resume') : $t('marketDcaPlanner.pause')"
                :aria-label="plan.paused ? $t('marketDcaPlanner.resumeAria', { name: plan.name }) : $t('marketDcaPlanner.pauseAria', { name: plan.name })"
                @click="togglePause(plan)"
              />
              <button
                type="button"
                class="dca-planner__delete"
                :aria-label="$t('marketDcaPlanner.deleteAria', { name: plan.name })"
                @click="remove(plan)"
              >{{ $t('marketDcaPlanner.delete') }}</button>
            </div>
          </li>
        </ul>
        <p v-else class="dca-planner__empty">
          {{ $t('marketDcaPlanner.noPlans') }}
        </p>

        <p class="dca-planner__footnote">
          {{ $t('marketDcaPlanner.footnote') }}
        </p>
      </section>
    </div>
  </q-card>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import { pollWhileVisible } from 'src/services/polling'
import { formatAmount } from 'src/services/market/market'
import {
  DCA_CADENCES,
  DCA_PAIR,
  DCA_STORAGE_KEY,
  addDcaPlan,
  advanceDcaPlanInStore,
  dueDcaPlans,
  isDcaPlanDue,
  loadDcaPlans,
  normalizeCadence,
  removeDcaPlan,
  setDcaPlanPaused
} from 'src/services/market/dcaPlanner'

export default {
  name: 'MarketDcaPlanner',
  emits: ['prefill'],
  data () {
    return {
      now: Date.now(),
      plans: [],
      name: '',
      side: 'buy',
      amount: '',
      cadence: 'weekly',
      firstDue: '',
      poller: null,
      storageHandler: null,
      cadenceValues: DCA_CADENCES.map(option => option.value)
    }
  },
  computed: {
    spendAsset () {
      return this.side === 'sell' ? 'HIVE' : 'HBD'
    },
    receiveAsset () {
      return this.side === 'buy' ? 'HIVE' : 'HBD'
    },
    firstDueTimestamp () {
      const raw = String(this.firstDue || '').trim()
      if (!raw) return null
      const timestamp = new Date(raw).getTime()
      return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : NaN
    },
    canAdd () {
      if (!this.name.trim()) return false
      const amount = Number(this.amount)
      if (!(Number.isFinite(amount) && amount > 0)) return false
      if (!normalizeCadence(this.cadence)) return false
      if (Number.isNaN(this.firstDueTimestamp)) return false
      return true
    },
    duePlans () {
      return dueDcaPlans(this.plans, this.now)
    },
    cadenceOptions () {
      return this.cadenceValues.map(value => ({
        value,
        label: this.$t('marketDcaPlanner.cadence' + value.charAt(0).toUpperCase() + value.slice(1))
      }))
    },
    sortedPlans () {
      const rank = plan => {
        if (isDcaPlanDue(plan, this.now)) return 0
        if (plan.paused) return 2
        return 1
      }
      return this.plans.slice().sort((a, b) => {
        const diff = rank(a) - rank(b)
        if (diff !== 0) return diff
        return Number(a.nextDue) - Number(b.nextDue)
      })
    }
  },
  mounted () {
    this.now = Date.now()
    this.plans = loadDcaPlans()
    this.poller = pollWhileVisible(() => {
      this.now = Date.now()
    }, 60000, { immediate: false })
    this.poller.start()
    if (typeof window !== 'undefined') {
      this.storageHandler = event => {
        if (!event || event.key === null || event.key === DCA_STORAGE_KEY) {
          this.plans = loadDcaPlans()
          this.now = Date.now()
        }
      }
      window.addEventListener('storage', this.storageHandler)
    }
  },
  beforeUnmount () {
    if (this.poller) this.poller.stop()
    this.poller = null
    if (typeof window !== 'undefined' && this.storageHandler) {
      window.removeEventListener('storage', this.storageHandler)
    }
    this.storageHandler = null
  },
  methods: {
    formatAmount,
    cadenceLabel (value) {
      const cadence = String(value || '').toLowerCase()
      if (cadence === 'daily') return this.$t('marketDcaPlanner.cadenceDaily')
      if (cadence === 'weekly') return this.$t('marketDcaPlanner.cadenceWeekly')
      if (cadence === 'monthly') return this.$t('marketDcaPlanner.cadenceMonthly')
      return cadence
    },
    isPlanDue (plan) {
      return isDcaPlanDue(plan, this.now)
    },
    formatDue (timestamp) {
      return dayjs(timestamp).format('MMM D, YYYY HH:mm')
    },
    relativeDue (timestamp) {
      const diff = Number(timestamp) - Number(this.now)
      if (!(diff > 0)) return this.$t('marketDcaPlanner.dueNow')
      const hours = Math.ceil(diff / 3600000)
      if (hours < 24) return this.$t('marketDcaPlanner.inHours', { count: hours })
      const days = Math.ceil(diff / 86400000)
      return this.$t('marketDcaPlanner.inDays', { count: days })
    },
    addPlan () {
      if (!this.canAdd) return
      const input = {
        name: this.name,
        side: this.side,
        pair: DCA_PAIR,
        amount: Number(this.amount),
        cadence: this.cadence
      }
      const firstDue = this.firstDueTimestamp
      if (Number.isFinite(firstDue) && firstDue > 0) input.nextDue = firstDue
      const now = Date.now()
      const outcome = addDcaPlan(undefined, input, { now })
      this.now = now
      if (!outcome.plan) {
        this.$q?.notify({
          message: this.$t('marketDcaPlanner.saveError'),
          color: 'negative',
          textColor: 'white',
          position: 'top'
        })
        return
      }
      this.plans = outcome.plans
      this.name = ''
      this.amount = ''
      this.firstDue = ''
      this.$q?.notify({
        message: this.$t('marketDcaPlanner.saved', { name: outcome.plan.name }),
        caption: this.$t('marketDcaPlanner.savedCaption'),
        icon: 'event_repeat',
        color: 'primary',
        textColor: 'black',
        position: 'top',
        timeout: 5000
      })
    },
    prefill (plan) {
      if (!plan || plan.paused) return
      // Deliberately only emits a prefill request. The trade panel fills its
      // normal ticket and still requires an explicit user submit and queue.
      this.$emit('prefill', plan)
    },
    togglePause (plan) {
      if (!plan) return
      const now = Date.now()
      const outcome = setDcaPlanPaused(undefined, plan.id, !plan.paused, { now })
      this.now = now
      this.plans = outcome.plans
      if (outcome.plan) {
        this.$q?.notify({
          message: plan.paused
            ? this.$t('marketDcaPlanner.resumed', { name: outcome.plan.name })
            : this.$t('marketDcaPlanner.pausedReminders', { name: outcome.plan.name }),
          caption: this.$t('marketDcaPlanner.localPlanOnly'),
          position: 'top',
          timeout: 3000
        })
      }
    },
    advance (plan) {
      if (!plan) return
      const now = Date.now()
      const outcome = advanceDcaPlanInStore(undefined, plan.id, { now })
      this.now = now
      this.plans = outcome.plans
      if (outcome.plan) {
        this.$q?.notify({
          message: this.$t('marketDcaPlanner.moved', { time: dayjs(outcome.plan.nextDue).format('MMM D, YYYY HH:mm') }),
          caption: this.$t('marketDcaPlanner.reminderOnly'),
          icon: 'skip_next',
          position: 'top',
          timeout: 4000
        })
      }
    },
    remove (plan) {
      if (!plan) return
      const outcome = removeDcaPlan(undefined, plan.id)
      this.plans = outcome.plans
      this.$q?.notify({
        message: this.$t('marketDcaPlanner.deleted', { name: plan.name }),
        position: 'top',
        timeout: 3000
      })
    }
  }
}
</script>

<style scoped>
.dca-planner__pill {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  white-space: nowrap;
}

.dca-planner__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 0 1rem 1rem;
}

.dca-planner__copy {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.dca-planner__due {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 45%, var(--border-subtle));
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 10%, var(--c-surface-2));
  color: var(--c-text);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.dca-planner__due strong {
  margin-right: 0.25rem;
}

.dca-planner__form {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.dca-planner__row {
  display: flex;
  align-items: flex-end;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.dca-planner__field {
  display: flex;
  flex: 1 1 170px;
  flex-direction: column;
  gap: 0.15rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.dca-planner__field--name {
  flex: 1 1 220px;
}

.dca-planner__field input {
  width: 100%;
  min-height: 2rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--c-field-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.dca-planner__field input:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 1px;
}

.dca-planner__fieldset {
  display: flex;
  flex: 1 1 260px;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.dca-planner__fieldset legend {
  padding: 0;
  margin-bottom: 0.15rem;
}

.dca-planner__pair {
  margin-bottom: 0.2rem;
  color: var(--c-text);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.03em;
}

.dca-planner__segmented {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
}

.dca-planner__segmented button {
  flex: 1;
  padding: 0.24rem 0.5rem;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.dca-planner__segmented button.is-active {
  background: color-mix(in srgb, var(--c-link) 18%, transparent);
  color: var(--c-text);
}

.dca-planner__hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.dca-planner__form-foot {
  display: flex;
  justify-content: flex-end;
}

.dca-planner__plans {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.dca-planner__plans-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.dca-planner__plans-title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.dca-planner__count {
  display: inline-block;
  min-width: 1.25rem;
  margin-left: 0.25rem;
  padding: 0 0.3rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 16%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.dca-planner__due-count {
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.dca-planner__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.dca-planner__plan {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.6rem 0;
  border-top: 1px solid var(--border-subtle);
}

.dca-planner__plan.is-due {
  margin: 0 -0.5rem;
  padding: 0.6rem 0.5rem;
  border-top-color: color-mix(in srgb, var(--c-warning) 45%, var(--border-subtle));
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
}

.dca-planner__plan.is-paused {
  opacity: 0.75;
}

.dca-planner__plan-main {
  display: flex;
  flex: 1 1 250px;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.dca-planner__plan-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.dca-planner__plan-name {
  color: var(--c-text);
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
}

.dca-planner__badge {
  display: inline-flex;
  align-items: center;
  padding: 0.1rem 0.4rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.dca-planner__badge--due {
  border-color: color-mix(in srgb, var(--c-warning) 55%, transparent);
  color: var(--c-warning);
  font-weight: 600;
}

.dca-planner__plan-meta {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
}

.dca-planner__plan-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.dca-planner__delete {
  padding: 0.2rem 0.4rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.dca-planner__delete:hover {
  border-color: var(--c-negative);
  color: var(--c-negative);
}

.dca-planner__empty {
  margin: 0;
  padding: 0.4rem 0;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.dca-planner__footnote {
  margin: 0.2rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

@media (max-width: 600px) {
  .dca-planner__plan-actions {
    width: 100%;
  }
}
</style>
