<template>
  <div class="price-alert">
    <q-btn
      flat
      dense
      no-caps
      size="sm"
      icon="notifications_none"
      label="Alert"
      :aria-label="alerts.length ? alerts.length + ' price alerts' : 'Add a price alert'"
    >
      <q-badge v-if="alerts.length" color="primary" text-color="black" floating>{{ alerts.length }}</q-badge>
      <q-menu anchor="bottom right" self="top right" class="price-alert__menu-card">
        <div class="price-alert__menu">
          <div class="price-alert__head">
            <span>Price alert</span>
            <span class="price-alert__latest">Last {{ formatPrice(latest) }}</span>
          </div>

          <form class="price-alert__form" @submit.prevent="add">
            <div class="price-alert__direction" role="group" aria-label="Alert direction">
              <button
                type="button"
                :class="{ 'is-active': direction === 'above' }"
                :aria-pressed="direction === 'above'"
                @click="direction = 'above'"
              >Above</button>
              <button
                type="button"
                :class="{ 'is-active': direction === 'below' }"
                :aria-pressed="direction === 'below'"
                @click="direction = 'below'"
              >Below</button>
            </div>
            <label class="price-alert__field">
              <span>Price (HBD per HIVE)</span>
              <input v-model="price" type="text" inputmode="decimal" placeholder="0.000000">
            </label>
            <q-btn
              type="submit"
              no-caps
              unelevated
              color="primary"
              text-color="black"
              label="Add alert"
              :disable="!(Number(price) > 0)"
            />
          </form>

          <ul v-if="alerts.length" class="price-alert__list">
            <li v-for="alert in alerts" :key="alert.id">
              <span>{{ alert.direction === 'above' ? 'Above' : 'Below' }} {{ formatPrice(alert.price) }}</span>
              <button type="button" :aria-label="'Remove alert at ' + formatPrice(alert.price)" @click="remove(alert.id)">×</button>
            </li>
          </ul>
          <p v-else class="price-alert__empty">Alerts are checked while this page is open.</p>
        </div>
      </q-menu>
    </q-btn>
  </div>
</template>

<script>
import { alertCrossed, formatPrice } from 'src/services/market'

const STORAGE_KEY = 'hive.market.priceAlerts.v1'

function readAlerts () {
  if (typeof window === 'undefined' || !window.localStorage) return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(parsed)
      ? parsed.filter(alert => alert && Number(alert.price) > 0 && (alert.direction === 'above' || alert.direction === 'below'))
      : []
  } catch {
    return []
  }
}

export default {
  name: 'MarketPriceAlert',
  props: {
    latest: { type: Number, default: null }
  },
  emits: ['trigger'],
  data () {
    return {
      alerts: [],
      direction: 'above',
      price: ''
    }
  },
  mounted () {
    this.alerts = readAlerts()
  },
  methods: {
    formatPrice,
    persist () {
      if (typeof window === 'undefined' || !window.localStorage) return
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.alerts))
      } catch {
        // A full or blocked storage quota should not break the ticket.
      }
    },
    add () {
      const value = Number(this.price)
      if (!(value > 0)) return
      this.alerts.push({
        id: Date.now() + '-' + Math.random().toString(16).slice(2, 8),
        direction: this.direction,
        price: value
      })
      this.price = ''
      this.persist()
      if (alertCrossed(this.alerts[this.alerts.length - 1], this.latest)) {
        this.check(this.latest)
      }
    },
    remove (id) {
      this.alerts = this.alerts.filter(alert => alert.id !== id)
      this.persist()
    },
    check (latest) {
      const crossed = this.alerts.filter(alert => alertCrossed(alert, latest))
      if (!crossed.length) return []
      this.alerts = this.alerts.filter(alert => !crossed.includes(alert))
      this.persist()
      crossed.forEach(alert => this.$emit('trigger', alert))
      return crossed
    }
  }
}
</script>

<style scoped>
.price-alert__menu {
  width: 260px;
  padding: 0.7rem 0.8rem 0.75rem;
}

.price-alert__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  margin-bottom: 0.5rem;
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

.price-alert__form {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.price-alert__direction {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
}

.price-alert__direction button {
  flex: 1;
  padding: 0.25rem 0.4rem;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
}

.price-alert__direction button.is-active {
  background: color-mix(in srgb, var(--c-link) 18%, transparent);
  color: var(--c-text);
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
