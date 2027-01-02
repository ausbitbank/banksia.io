<template>
  <div class="price-alert">
    <q-btn
      flat
      dense
      no-caps
      size="sm"
      icon="notifications_none"
      :label="$t('marketPriceAlert.label')"
      :aria-label="alerts.length ? $t('marketPriceAlert.alertsAria', { count: alerts.length }) : $t('marketPriceAlert.addAria')"
    >
      <q-badge v-if="alerts.length" color="primary" text-color="black" floating>{{ alerts.length }}</q-badge>
      <q-menu anchor="bottom right" self="top right" class="price-alert__menu-card">
        <div class="price-alert__menu">
          <div class="price-alert__head">
            <span>{{ $t('marketPriceAlert.heading') }}</span>
            <span class="price-alert__latest">{{ $t('marketPriceAlert.latest', { price: formatPrice(latest) }) }}</span>
          </div>

          <div class="price-alert__types" role="group" :aria-label="$t('marketPriceAlert.alertType')">
            <button type="button" :class="{ 'is-active': type === 'price' }" :aria-pressed="type === 'price'" @click="type = 'price'">{{ $t('tokenPage.price') }}</button>
            <button type="button" :class="{ 'is-active': type === 'imbalance' }" :aria-pressed="type === 'imbalance'" @click="type = 'imbalance'">{{ $t('skinStudio.depth') }}</button>
            <button type="button" :class="{ 'is-active': type === 'wall' }" :aria-pressed="type === 'wall'" @click="type = 'wall'">{{ $t('marketPriceAlert.typeWall') }}</button>
          </div>

          <form class="price-alert__form" @submit.prevent="add">
            <template v-if="type === 'price'">
              <div class="price-alert__direction" role="group" :aria-label="$t('marketPriceAlert.priceDirectionAria')">
                <button type="button" :class="{ 'is-active': direction === 'above' }" :aria-pressed="direction === 'above'" @click="direction = 'above'">{{ $t('recipesPage.above') }}</button>
                <button type="button" :class="{ 'is-active': direction === 'below' }" :aria-pressed="direction === 'below'" @click="direction = 'below'">{{ $t('recipesPage.below') }}</button>
              </div>
              <label class="price-alert__field">
                <span>{{ $t('marketPriceAlert.priceLabel') }}</span>
                <input v-model="price" type="text" inputmode="decimal" placeholder="0.000000">
              </label>
            </template>

            <template v-else-if="type === 'imbalance'">
              <div class="price-alert__direction" role="group" :aria-label="$t('marketPriceAlert.depthDirectionAria')">
                <button type="button" :class="{ 'is-active': imbalanceDirection === 'bid' }" :aria-pressed="imbalanceDirection === 'bid'" @click="imbalanceDirection = 'bid'">{{ $t('marketPriceAlert.bidsDominate') }}</button>
                <button type="button" :class="{ 'is-active': imbalanceDirection === 'ask' }" :aria-pressed="imbalanceDirection === 'ask'" @click="imbalanceDirection = 'ask'">{{ $t('marketPriceAlert.asksDominate') }}</button>
              </div>
              <label class="price-alert__field">
                <span>{{ $t('marketPriceAlert.imbalanceLabel') }}</span>
                <input v-model="threshold" type="text" inputmode="decimal" placeholder="30">
              </label>
              <p class="price-alert__hint">{{ $t('marketPriceAlert.imbalanceHint') }}</p>
            </template>

            <template v-else>
              <div class="price-alert__direction" role="group" :aria-label="$t('marketPriceAlert.wallDirectionAria')">
                <button type="button" :class="{ 'is-active': wallDirection === 'appear' }" :aria-pressed="wallDirection === 'appear'" @click="wallDirection = 'appear'">{{ $t('marketPriceAlert.appears') }}</button>
                <button type="button" :class="{ 'is-active': wallDirection === 'disappear' }" :aria-pressed="wallDirection === 'disappear'" @click="wallDirection = 'disappear'">{{ $t('marketPriceAlert.disappears') }}</button>
              </div>
              <label class="price-alert__field">
                <span>{{ $t('marketPriceAlert.levelSizeLabel') }}</span>
                <input v-model="wallSize" type="text" inputmode="decimal" placeholder="10000">
              </label>
              <p class="price-alert__hint">{{ $t('marketPriceAlert.wallHint') }}</p>
            </template>

            <q-btn
              type="submit"
              no-caps
              unelevated
              color="primary"
              text-color="black"
              :label="$t('marketPriceAlert.addAlert')"
              :disable="!canAdd"
            />
          </form>

          <ul v-if="alerts.length" class="price-alert__list">
            <li v-for="alert in alerts" :key="alert.id">
              <span>{{ alertLabel(alert) }}</span>
              <button type="button" :aria-label="$t('marketPriceAlert.removeAria', { label: alertLabel(alert) })" @click="remove(alert.id)">×</button>
            </li>
          </ul>
          <p v-else class="price-alert__empty">{{ $t('marketPriceAlert.empty') }}</p>
        </div>
      </q-menu>
    </q-btn>
  </div>
</template>

<script>
import {
  MARKET_ALERT_KINDS,
  addAlertRule,
  alertRuleLabel,
  createAlertRule,
  emptyAlertCenterState,
  evaluateAlertRules,
  loadAlertCenter,
  recordTriggeredAlerts,
  removeAlertRule,
  subscribeAlertCenter
} from 'src/services/market/priceAlertCenter'
import {
  findWalls,
  formatAmount,
  formatPrice,
  wallKey
} from 'src/services/market/market'

export default {
  name: 'MarketPriceAlert',
  props: {
    latest: { type: Number, default: null },
    book: { type: Object, default: () => ({ asks: [], bids: [] }) },
    stats: { type: Object, default: () => ({}) }
  },
  emits: ['trigger'],
  data () {
    return {
      state: emptyAlertCenterState(),
      unsubscribe: null,
      type: 'price',
      direction: 'above',
      price: '',
      imbalanceDirection: 'bid',
      threshold: '30',
      wallDirection: 'appear',
      wallSize: '10000',
      wallSeen: {}
    }
  },
  computed: {
    alerts () {
      return this.state.rules.filter(rule => MARKET_ALERT_KINDS.includes(rule.kind))
    },
    canAdd () {
      if (this.type === 'price') return Number(this.price) > 0
      if (this.type === 'imbalance') {
        const value = Number(this.threshold)
        return value > 0 && value <= 100
      }
      return Number(this.wallSize) > 0
    }
  },
  mounted () {
    this.applyState(loadAlertCenter())
    this.unsubscribe = subscribeAlertCenter(state => this.applyState(state))
  },
  beforeUnmount () {
    if (typeof this.unsubscribe === 'function') this.unsubscribe()
    this.unsubscribe = null
  },
  methods: {
    formatPrice,
    formatAmount,
    applyState (state) {
      this.state = state
      const wallRules = new Set(state.rules.filter(rule => rule.kind === 'wall').map(rule => rule.id))
      const seen = {}
      for (const [id, map] of Object.entries(this.wallSeen)) {
        if (wallRules.has(id)) seen[id] = map
      }
      this.wallSeen = seen
    },
    currentWalls (target) {
      return findWalls(this.book, this.stats.mid, { pct: 2, minHive: target })
    },
    seedWallSeen (rule) {
      const map = new Map()
      for (const wall of this.currentWalls(rule.target)) map.set(wallKey(wall), wall)
      this.wallSeen = { ...this.wallSeen, [rule.id]: map }
    },
    add () {
      if (!this.canAdd) return
      let input
      if (this.type === 'price') {
        input = { kind: 'market-price', direction: this.direction, target: Number(this.price) }
      } else if (this.type === 'imbalance') {
        input = { kind: 'imbalance', direction: this.imbalanceDirection, target: Number(this.threshold) }
      } else {
        input = { kind: 'wall', direction: this.wallDirection, target: Number(this.wallSize) }
      }
      const rule = createAlertRule(input)
      if (!rule) return
      const state = addAlertRule(undefined, rule)
      const added = state.rules.find(item => item.id === rule.id)
      this.applyState(state)
      if (!added) return
      this.price = ''
      if (added.kind === 'wall') {
        this.seedWallSeen(added)
      } else if (added.kind === 'market-price') {
        this.check(this.latest)
      }
    },
    remove (id) {
      this.applyState(removeAlertRule(undefined, id))
      const seen = { ...this.wallSeen }
      delete seen[id]
      this.wallSeen = seen
    },
    alertLabel (rule) {
      return alertRuleLabel(rule)
    },
    check (latest) {
      const snapshot = {
        latest: latest ?? this.latest,
        stats: this.stats,
        book: this.book
      }
      const result = evaluateAlertRules(this.alerts, snapshot, { wallSeen: this.wallSeen })
      const keptRules = new Set(result.rules.map(rule => rule.id))
      const seen = {}
      for (const [id, map] of Object.entries(result.wallSeen)) {
        if (keptRules.has(id)) seen[id] = map
      }
      this.wallSeen = seen
      if (!result.triggered.length) return []
      const outcome = recordTriggeredAlerts(undefined, result.triggered, { source: 'market' })
      this.applyState(outcome.state)
      if (!outcome.claimed.length) return []
      outcome.claimed.forEach(event => this.$emit('trigger', event))
      return outcome.claimed
    }
  }
}
</script>

<style scoped>
.price-alert__menu {
  width: 300px;
  padding: 0.7rem 0.8rem 0.75rem;
}

.price-alert__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  margin-bottom: 0.45rem;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.price-alert__latest {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.price-alert__types,
.price-alert__direction {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
}

.price-alert__types {
  margin-bottom: 0.45rem;
}

.price-alert__types button,
.price-alert__direction button {
  flex: 1;
  padding: 0.24rem 0.35rem;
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

.price-alert__types button.is-active,
.price-alert__direction button.is-active {
  background: color-mix(in srgb, var(--c-link) 18%, transparent);
  color: var(--c-text);
}

.price-alert__form {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.price-alert__field {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.price-alert__field input {
  width: 100%;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--c-field-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.price-alert__field input:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 1px;
}

.price-alert__hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.price-alert__list {
  margin: 0.55rem 0 0;
  padding: 0;
  list-style: none;
}

.price-alert__list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  padding: 0.25rem 0;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.price-alert__list button {
  border: 0;
  background: transparent;
  color: var(--c-text-faint);
  font-size: var(--fs-sm);
  line-height: 1;
  cursor: pointer;
}

.price-alert__list button:hover {
  color: var(--c-negative);
}

.price-alert__empty {
  margin: 0.55rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>
