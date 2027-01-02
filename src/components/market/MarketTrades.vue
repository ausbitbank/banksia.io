<template>
  <q-card flat bordered class="home-card home-panel market-trades">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ $t('marketTrades.eyebrow') }}</div>
        <h2 :id="headingId" class="home-panel__title">{{ $t('marketTrades.title') }}</h2>
      </div>
      <span class="market-trades__unit">{{ $t('marketTrades.newestFirst') }}</span>
    </q-card-section>

    <div v-if="loading && trades.length === 0" class="market-trades__skeleton">
      <q-skeleton v-for="i in 8" :key="i" type="text" height="18px" />
    </div>

    <div v-else-if="trades.length === 0" class="home-panel__state">
      <q-icon name="receipt_long" size="24px" color="grey" aria-hidden="true" />
      <span>{{ $t('marketTrades.empty') }}</span>
    </div>

    <div v-else class="market-trades__body">
      <table class="market-trades__table">
        <caption class="sr-only">{{ $t('marketTrades.caption') }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ $t('marketTrades.colPrice') }}</th>
            <th scope="col">HIVE</th>
            <th scope="col">HBD</th>
            <th scope="col">{{ $t('marketTrades.colTime') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(trade, index) in visibleTrades" :key="tradeKey(trade) + '-' + index" :class="{ 'is-new': newKeys[tradeKey(trade)] }">
            <td>
              <span class="sr-only">{{ trade.side === 'buy' ? $t('marketTrades.buy') : $t('marketTrades.sell') }} </span>
              <q-icon
                :name="trade.side === 'buy' ? 'arrow_upward' : 'arrow_downward'"
                :color="trade.side === 'buy' ? 'green' : 'red'"
                size="13px"
                aria-hidden="true"
              />
              <span :class="trade.side === 'buy' ? 'market-trades__buy' : 'market-trades__sell'">
                {{ formatPrice(trade.price) }}
              </span>
            </td>
            <td>{{ formatAmount(trade.hive) }}</td>
            <td>{{ formatAmount(trade.hbd) }}</td>
            <td class="market-trades__time-cell">
              <time :datetime="trade.date">{{ timeAgo(trade.date) }}</time>
              <router-link class="market-trades__taker" :to="accountLink(trade.taker)">{{ trade.taker }}</router-link>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <q-card-section class="home-panel__footer">
      <span>{{ $t('marketTrades.showing', { visible: visibleTrades.length, total: trades.length }) }}</span>
      <span>{{ $t('marketTrades.unit') }}</span>
    </q-card-section>
  </q-card>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import { formatAmount, formatPrice } from 'src/services/market/market'

export default {
  name: 'MarketTrades',
  props: {
    trades: { type: Array, default: () => [] },
    loading: { type: Boolean, default: false },
    limit: { type: Number, default: 12 },
    headingId: { type: String, default: 'recent-trades-title' }
  },
  data () {
    return {
      newKeys: {},
      previousKeys: null,
      flashTimer: null
    }
  },
  computed: {
    visibleTrades () {
      return this.trades.slice(0, this.limit)
    }
  },
  watch: {
    trades () { this.markNewTrades() }
  },
  beforeUnmount () {
    if (this.flashTimer) clearTimeout(this.flashTimer)
  },
  methods: {
    formatAmount,
    tradeKey (trade) {
      return trade.date + '|' + trade.taker + '|' + trade.price + '|' + trade.hive
    },
    markNewTrades () {
      const keys = new Set(this.visibleTrades.map(trade => this.tradeKey(trade)))
      if (!this.previousKeys) {
        this.previousKeys = keys
        return
      }
      const next = {}
      for (const key of keys) if (!this.previousKeys.has(key)) next[key] = true
      this.previousKeys = keys
      if (!Object.keys(next).length) return
      this.newKeys = { ...this.newKeys, ...next }
      if (this.flashTimer) clearTimeout(this.flashTimer)
      this.flashTimer = setTimeout(() => { this.newKeys = {} }, 1200)
    },
    formatPrice,
    accountLink (account) {
      return '/@' + encodeURIComponent(account || '')
    },
    timeAgo (value) {
      if (!value) return '—'
      return dayjs.utc(value).fromNow()
    }
  }
}
</script>

<style scoped>
.market-trades__unit {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.market-trades__body {
  padding: 0.35rem 0.5rem 0.4rem;
  overflow-x: auto;
}

.market-trades__skeleton {
  display: flex;
  flex-direction: column;
  justify-content: space-around;
  gap: 0.35rem;
  min-height: 360px;
  padding: 0.7rem 1rem;
}

.market-trades__table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.market-trades__table th {
  padding: 0.22rem 0.45rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 500;
  letter-spacing: 0.04em;
  text-align: right;
  text-transform: uppercase;
}

.market-trades__table th:first-child,
.market-trades__table td:first-child {
  text-align: left;
}

.market-trades__table td {
  padding: 0.26rem 0.45rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-soft);
  text-align: right;
  white-space: nowrap;
}

.market-trades__table td:first-child {
  white-space: nowrap;
}

.market-trades__buy {
  color: var(--c-positive);
  font-weight: 600;
}

.market-trades__sell {
  color: var(--c-negative);
  font-weight: 600;
}

.market-trades__time-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.05rem;
  max-width: 120px;
}

.market-trades__table time {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.market-trades__taker {
  display: block;
  max-width: 120px;
  overflow: hidden;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.market-trades__taker:hover {
  color: var(--c-link);
  text-decoration: underline;
}

.market-trades__table tbody tr.is-new {
  animation: tapeRowFlash 1.2s ease-out;
}

@keyframes tapeRowFlash {
  0% { background: color-mix(in srgb, var(--c-positive) 16%, transparent); }
  100% { background: transparent; }
}

@media (prefers-reduced-motion: reduce) {
  .market-trades__table tbody tr.is-new {
    animation: none;
  }
}
</style>
