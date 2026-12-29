<template>
  <q-card flat bordered class="home-card home-panel market-book">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">Market depth</div>
        <h2 :id="headingId" class="home-panel__title">Order book</h2>
      </div>
      <span class="market-book__unit">HBD per HIVE</span>
    </q-card-section>

    <div class="market-book__meta">
      <span v-if="range">
        Recent range
        <strong>{{ formatPrice(range.low) }} – {{ formatPrice(range.high) }}</strong>
        <span class="market-book__meta-count">{{ range.count }} trades</span>
      </span>
      <span v-else class="market-book__meta-count">No recent trades</span>
      <span v-if="stackMode" class="market-book__stackhint">
        <q-icon name="add_circle" size="13px" aria-hidden="true" />
        Click a price to use it in the builder
      </span>
    </div>

    <div v-if="loading && !hasOrders" class="market-book__skeleton">
      <q-skeleton v-for="i in 8" :key="i" type="text" height="18px" />
    </div>

    <div v-else-if="!hasOrders" class="home-panel__state">
      <q-icon name="menu_book" size="24px" color="grey" aria-hidden="true" />
      <span>The order book is empty right now.</span>
    </div>

    <div v-else class="market-book__body">
      <section aria-labelledby="book-asks-heading">
        <div id="book-asks-heading" class="market-book__side market-book__side--ask">
          <span>Asks · sell HIVE</span>
          <span>{{ displayAsks.length }} of {{ asks.length }}</span>
        </div>
        <table class="market-book__table">
          <caption class="sr-only">Offers to sell HIVE for HBD, best ask nearest the spread</caption>
          <thead>
            <tr>
              <th scope="col">Price</th>
              <th scope="col">HIVE</th>
              <th scope="col">Total HBD</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="ask in displayAsks" :key="'ask-' + ask.price + '-' + ask.created" :class="{ 'is-flash': isFlashing('ask', ask.price) }">
              <td class="market-book__price-cell">
                <span
                  class="market-book__bar market-book__bar--ask"
                  :style="{ width: askBar(ask) }"
                  aria-hidden="true"
                ></span>
                <button
                  type="button"
                  class="market-book__price market-book__price--ask"
                  :aria-label="priceLabel('ask', ask.price)"
                  @click="selectPrice(ask.price, 'buy')"
                >{{ formatPrice(ask.price) }}</button>
                <q-icon
                  v-if="hasOrder('sell', ask.price)"
                  name="check_circle"
                  size="11px"
                  class="market-book__own"
                  aria-label="You have an order at this price"
                />
              </td>
              <td>{{ formatAmount(ask.hive) }}</td>
              <td>{{ formatAmount(ask.cumulativeHbd) }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <div class="market-book__spread">
        <span>Spread <strong>{{ spreadLabel }}</strong></span>
        <span v-if="midLabel" class="market-book__mid">Mid {{ midLabel }}</span>
      </div>

      <section aria-labelledby="book-bids-heading">
        <div id="book-bids-heading" class="market-book__side market-book__side--bid">
          <span>Bids · buy HIVE</span>
          <span>{{ displayBids.length }} of {{ bids.length }}</span>
        </div>
        <table class="market-book__table">
          <caption class="sr-only">Offers to buy HIVE with HBD, best bid nearest the spread</caption>
          <thead>
            <tr>
              <th scope="col">Price</th>
              <th scope="col">HIVE</th>
              <th scope="col">Total HBD</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="bid in displayBids" :key="'bid-' + bid.price + '-' + bid.created" :class="{ 'is-flash': isFlashing('bid', bid.price) }">
              <td class="market-book__price-cell">
                <span
                  class="market-book__bar market-book__bar--bid"
                  :style="{ width: bidBar(bid) }"
                  aria-hidden="true"
                ></span>
                <button
                  type="button"
                  class="market-book__price market-book__price--bid"
                  :aria-label="priceLabel('bid', bid.price)"
                  @click="selectPrice(bid.price, 'sell')"
                >{{ formatPrice(bid.price) }}</button>
                <q-icon
                  v-if="hasOrder('buy', bid.price)"
                  name="check_circle"
                  size="11px"
                  class="market-book__own"
                  aria-label="You have an order at this price"
                />
              </td>
              <td>{{ formatAmount(bid.hive) }}</td>
              <td>{{ formatAmount(bid.cumulativeHbd) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>

    <q-card-section class="home-panel__footer">
      <span>{{ stackMode ? 'Click a price to use it in the builder' : 'Click a price to prefill the ticket' }}</span>
      <span>Cumulative depth</span>
    </q-card-section>
  </q-card>
</template>

<script>
import { formatAmount, formatPrice } from 'src/services/market/market'

export default {
  name: 'MarketOrderBook',
  props: {
    asks: { type: Array, default: () => [] },
    bids: { type: Array, default: () => [] },
    spread: { type: Number, default: null },
    spreadPercent: { type: Number, default: null },
    mid: { type: Number, default: null },
    range: { type: Object, default: null },
    openOrders: { type: Array, default: () => [] },
    stackMode: { type: Boolean, default: false },
    loading: { type: Boolean, default: false },
    limit: { type: Number, default: 10 },
    headingId: { type: String, default: 'order-book-title' }
  },
  emits: ['select'],
  data () {
    return {
      flashKeys: {},
      previousRows: null,
      flashTimer: null
    }
  },
  computed: {
    hasOrders () {
      return this.asks.length > 0 || this.bids.length > 0
    },
    displayAsks () {
      return this.asks.slice(0, this.limit).reverse()
    },
    displayBids () {
      return this.bids.slice(0, this.limit)
    },
    maxAskDepth () {
      return this.displayAsks.reduce((max, row) => Math.max(max, row.cumulativeHive || 0), 0)
    },
    maxBidDepth () {
      return this.displayBids.reduce((max, row) => Math.max(max, row.cumulativeHive || 0), 0)
    },
    spreadLabel () {
      if (this.spread === null || this.spread === undefined) return '—'
      if (this.spreadPercent === null || this.spreadPercent === undefined) return formatPrice(this.spread)
      return formatPrice(this.spread) + ' · ' + this.spreadPercent.toFixed(2) + '%'
    },
    midLabel () {
      return Number(this.mid) > 0 ? formatPrice(this.mid) : ''
    }
  },
  watch: {
    asks () { this.markChanges() },
    bids () { this.markChanges() }
  },
  beforeUnmount () {
    if (this.flashTimer) clearTimeout(this.flashTimer)
  },
  methods: {
    formatAmount,
    isFlashing (side, price) {
      return Boolean(this.flashKeys[side + ':' + price])
    },
    markChanges () {
      const next = new Map()
      for (const level of this.asks) next.set('ask:' + level.price, level.hive)
      for (const level of this.bids) next.set('bid:' + level.price, level.hive)
      if (!this.previousRows) {
        this.previousRows = next
        return
      }
      const flash = {}
      for (const [key, value] of next) {
        const previous = this.previousRows.get(key)
        if (previous === undefined || Math.abs(previous - value) > 1e-9) flash[key] = true
      }
      this.previousRows = next
      if (!Object.keys(flash).length) return
      this.flashKeys = { ...this.flashKeys, ...flash }
      if (this.flashTimer) clearTimeout(this.flashTimer)
      this.flashTimer = setTimeout(() => { this.flashKeys = {} }, 900)
    },
    formatPrice,
    askBar (row) {
      if (!(this.maxAskDepth > 0)) return '0%'
      return Math.min(100, ((row.cumulativeHive || 0) / this.maxAskDepth) * 100) + '%'
    },
    bidBar (row) {
      if (!(this.maxBidDepth > 0)) return '0%'
      return Math.min(100, ((row.cumulativeHive || 0) / this.maxBidDepth) * 100) + '%'
    },
    hasOrder (side, price) {
      return (this.openOrders || []).some(order =>
        order.side === side && Math.abs(Number(order.price) - Number(price)) < 1e-9
      )
    },
    priceLabel (kind, price) {
      const label = formatPrice(price) + ' HBD per HIVE'
      return this.stackMode ? 'Add level at ' + label : 'Use ' + kind + ' price ' + label
    },
    selectPrice (price, side) {
      this.$emit('select', { price, side })
    }
  }
}
</script>

<style scoped>
.market-book__unit {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.market-book__meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  flex-wrap: wrap;
  padding: 0.3rem 0.55rem;
  border-bottom: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.market-book__meta strong {
  color: var(--c-text-soft);
  font-weight: 600;
}

.market-book__meta-count {
  margin-left: 0.3rem;
  color: var(--c-text-faint);
}

.market-book__stackhint {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: var(--c-link);
  font-weight: 600;
}

.market-book__body {
  padding: 0.35rem 0.5rem 0.45rem;
}

.market-book__skeleton {
  display: flex;
  flex-direction: column;
  justify-content: space-around;
  gap: 0.35rem;
  min-height: 420px;
  padding: 0.7rem 1rem;
}

.market-book__side {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  padding: 0.28rem 0.5rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.market-book__side--ask {
  color: var(--c-negative);
}

.market-book__side--bid {
  color: var(--c-positive);
}

.market-book__table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.market-book__table th {
  padding: 0.22rem 0.5rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 500;
  letter-spacing: 0.04em;
  text-align: right;
  text-transform: uppercase;
}

.market-book__table th:first-child {
  text-align: left;
}

.market-book__table td {
  padding: 0.24rem 0.5rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-soft);
  text-align: right;
  white-space: nowrap;
}

.market-book__table td:first-child {
  text-align: left;
}

.market-book__price-cell {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.market-book__bar {
  position: absolute;
  top: 1px;
  bottom: 1px;
  left: 0;
  opacity: 0.12;
  pointer-events: none;
}

.market-book__bar--ask {
  background: var(--c-negative);
}

.market-book__bar--bid {
  background: var(--c-positive);
}

.market-book__price {
  position: relative;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.market-book__price:hover,
.market-book__price:focus-visible {
  text-decoration: underline;
  text-underline-offset: 0.15em;
}

.market-book__price--ask {
  color: var(--c-negative);
}

.market-book__price--bid {
  color: var(--c-positive);
}

.market-book__own {
  position: relative;
  color: var(--c-info);
}

.market-book__spread {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  margin: 0.28rem 0.5rem;
  padding: 0.34rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.market-book__spread strong {
  color: var(--c-text);
}

.market-book__mid {
  color: var(--c-text-faint);
}

.market-book__table tbody tr.is-flash {
  animation: bookRowFlash 0.9s ease-out;
}

@keyframes bookRowFlash {
  0% { background: color-mix(in srgb, var(--c-link) 16%, transparent); }
  100% { background: transparent; }
}

@media (prefers-reduced-motion: reduce) {
  .market-book__table tbody tr.is-flash {
    animation: none;
  }
}
</style>
