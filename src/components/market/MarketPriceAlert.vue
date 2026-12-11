<template>
  <div class="price-alert">
    <q-btn
      flat
      dense
      no-caps
      size="sm"
      icon="notifications_none"
      label="Alert"
      :aria-label="alerts.length ? alerts.length + ' market alerts' : 'Add a market alert'"
    >
      <q-badge v-if="alerts.length" color="primary" text-color="black" floating>{{ alerts.length }}</q-badge>
      <q-menu anchor="bottom right" self="top right" class="price-alert__menu-card">
        <div class="price-alert__menu">
          <div class="price-alert__head">
            <span>Market alert</span>
            <span class="price-alert__latest">Last {{ formatPrice(latest) }}</span>
          </div>

          <div class="price-alert__types" role="group" aria-label="Alert type">
            <button type="button" :class="{ 'is-active': type === 'price' }" :aria-pressed="type === 'price'" @click="type = 'price'">Price</button>
            <button type="button" :class="{ 'is-active': type === 'imbalance' }" :aria-pressed="type === 'imbalance'" @click="type = 'imbalance'">Depth</button>
            <button type="button" :class="{ 'is-active': type === 'wall' }" :aria-pressed="type === 'wall'" @click="type = 'wall'">Wall</button>
          </div>

          <form class="price-alert__form" @submit.prevent="add">
            <template v-if="type === 'price'">
              <div class="price-alert__direction" role="group" aria-label="Price alert direction">
                <button type="button" :class="{ 'is-active': direction === 'above' }" :aria-pressed="direction === 'above'" @click="direction = 'above'">Above</button>
                <button type="button" :class="{ 'is-active': direction === 'below' }" :aria-pressed="direction === 'below'" @click="direction = 'below'">Below</button>
              </div>
              <label class="price-alert__field">
                <span>Price (HBD per HIVE)</span>
                <input v-model="price" type="text" inputmode="decimal" placeholder="0.000000">
              </label>
            </template>

            <template v-else-if="type === 'imbalance'">
              <div class="price-alert__direction" role="group" aria-label="Depth alert direction">
                <button type="button" :class="{ 'is-active': imbalanceDirection === 'bid' }" :aria-pressed="imbalanceDirection === 'bid'" @click="imbalanceDirection = 'bid'">Bids dominate</button>
                <button type="button" :class="{ 'is-active': imbalanceDirection === 'ask' }" :aria-pressed="imbalanceDirection === 'ask'" @click="imbalanceDirection = 'ask'">Asks dominate</button>
              </div>
              <label class="price-alert__field">
                <span>Imbalance at least (%)</span>
                <input v-model="threshold" type="text" inputmode="decimal" placeholder="30">
              </label>
              <p class="price-alert__hint">Measured inside ±2% of the mid.</p>
            </template>

            <template v-else>
              <div class="price-alert__direction" role="group" aria-label="Wall alert direction">
                <button type="button" :class="{ 'is-active': wallDirection === 'appear' }" :aria-pressed="wallDirection === 'appear'" @click="wallDirection = 'appear'">Appears</button>
                <button type="button" :class="{ 'is-active': wallDirection === 'disappear' }" :aria-pressed="wallDirection === 'disappear'" @click="wallDirection = 'disappear'">Disappears</button>
              </div>
              <label class="price-alert__field">
                <span>Level size at least (HIVE)</span>
                <input v-model="wallSize" type="text" inputmode="decimal" placeholder="10000">
              </label>
              <p class="price-alert__hint">One order inside ±2% of the mid.</p>
            </template>

            <q-btn
              type="submit"
              no-caps
              unelevated
              color="primary"
              text-color="black"
              label="Add alert"
              :disable="!canAdd"
            />
          </form>

          <ul v-if="alerts.length" class="price-alert__list">
            <li v-for="alert in alerts" :key="alert.id">
              <span>{{ alertLabel(alert) }}</span>
              <button type="button" :aria-label="'Remove ' + alertLabel(alert)" @click="remove(alert.id)">×</button>
            </li>
          </ul>
          <p v-else class="price-alert__empty">Alerts are checked while this page is open.</p>
        </div>
      </q-menu>
    </q-btn>
  </div>
</template>

<script>
import {
  alertCrossed,
  depthWithin,
  findWalls,
  formatAmount,
  formatPrice,
  numberOrNull,
  wallKey
} from 'src/services/market/market'

const STORAGE_KEY = 'hive.market.priceAlerts.v2'
const LEGACY_KEY = 'hive.market.priceAlerts.v1'

function readAlerts () {
  if (typeof window === 'undefined' || !window.localStorage) return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) || window.localStorage.getItem(LEGACY_KEY) || '[]'
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(alert => alert && Number(alert.price) > 0 || alert?.type === 'imbalance' || alert?.type === 'wall')
      .map(alert => ({ ...alert, type: alert.type || 'price' }))
  } catch {
    return []
  }
}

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
      alerts: [],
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
    this.alerts = readAlerts()
  },
  methods: {
    formatPrice,
    formatAmount,
    persist () {
      if (typeof window === 'undefined' || !window.localStorage) return
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.alerts))
      } catch {}
    },
    currentWalls (size) {
      return findWalls(this.book, this.stats.mid, { pct: 2, minHive: size })
    },
    seedWallSeen (alert) {
      const map = new Map()
      for (const wall of this.currentWalls(alert.size)) map.set(wallKey(wall), wall)
      this.wallSeen = { ...this.wallSeen, [alert.id]: map }
    },
    add () {
      if (!this.canAdd) return
      const id = Date.now() + '-' + Math.random().toString(16).slice(2, 8)
      let alert
      if (this.type === 'price') {
        alert = { id, type: 'price', direction: this.direction, price: Number(this.price) }
      } else if (this.type === 'imbalance') {
        alert = { id, type: 'imbalance', direction: this.imbalanceDirection, threshold: Number(this.threshold) }
      } else {
        alert = { id, type: 'wall', direction: this.wallDirection, size: Number(this.wallSize) }
      }
      this.alerts.push(alert)
      if (alert.type === 'wall') this.seedWallSeen(alert)
      this.price = ''
      this.persist()
      if (alert.type === 'price' && alertCrossed(alert, this.latest)) this.check(this.latest)
    },
    remove (id) {
      this.alerts = this.alerts.filter(alert => alert.id !== id)
      const seen = { ...this.wallSeen }
      delete seen[id]
      this.wallSeen = seen
      this.persist()
    },
    alertLabel (alert) {
      if (alert.type === 'imbalance') {
        return (alert.direction === 'bid' ? 'Bids' : 'Asks') + ' > ' + alert.threshold + '%'
      }
      if (alert.type === 'wall') {
        return 'Wall ≥ ' + formatAmount(alert.size, 0) + ' HIVE ' + alert.direction + 's'
      }
      return (alert.direction === 'above' ? 'Above ' : 'Below ') + formatPrice(alert.price)
    },
    check (latest) {
      const crossed = []
      const mid = numberOrNull(this.stats.mid)
      const depth = depthWithin(this.book, mid, 2)
      for (const alert of this.alerts) {
        if (alert.type === 'price') {
          if (alertCrossed(alert, latest)) crossed.push({ ...alert, message: 'Price ' + (alert.direction === 'above' ? 'rose above ' : 'fell below ') + formatPrice(alert.price) + '.' })
        } else if (alert.type === 'imbalance') {
          if (depth.imbalance === null) continue
          const value = depth.imbalance * 100
          const hit = alert.direction === 'bid' ? value >= alert.threshold : value <= -alert.threshold
          if (hit) {
            crossed.push({
              ...alert,
              message: (alert.direction === 'bid' ? 'Bid' : 'Ask') + ' pressure reached ' + Math.abs(value).toFixed(1) + '% (threshold ' + alert.threshold + '%).'
            })
          }
        } else if (alert.type === 'wall') {
          const current = new Map()
          for (const wall of this.currentWalls(alert.size)) current.set(wallKey(wall), wall)
          const previous = this.wallSeen[alert.id] || new Map()
          const appeared = [...current.entries()].filter(([key]) => !previous.has(key)).map(([, wall]) => wall)
          const disappeared = [...previous.entries()].filter(([key]) => !current.has(key)).map(([, wall]) => wall)
          this.wallSeen = { ...this.wallSeen, [alert.id]: current }
          const hit = alert.direction === 'appear' ? appeared[0] : disappeared[0]
          if (hit) {
            crossed.push({
              ...alert,
              message: (hit.side === 'ask' ? 'Ask' : 'Bid') + ' wall of ' + formatAmount(hit.hive, 0) + ' HIVE ' + (alert.direction === 'appear' ? 'appeared' : 'disappeared') + ' near ' + formatPrice(hit.price) + '.'
            })
          }
        }
      }
      if (!crossed.length) return []
      const ids = new Set(crossed.map(alert => alert.id))
      this.alerts = this.alerts.filter(alert => !ids.has(alert.id))
      this.persist()
      crossed.forEach(alert => this.$emit('trigger', alert))
      return crossed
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
