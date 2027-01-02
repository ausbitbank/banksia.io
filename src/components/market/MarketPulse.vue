<template>
  <q-card flat bordered class="home-card home-panel market-pulse">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ $t('marketPulse.eyebrow') }}</div>
        <h2 class="home-panel__title">{{ $t('marketPulse.title') }}</h2>
      </div>
      <span class="market-pulse__bias" :class="'is-' + pulse.bias">{{ biasLabel }}</span>
    </q-card-section>

    <div v-if="loading && isEmpty" class="market-pulse__skeleton" aria-hidden="true">
      <q-skeleton type="rect" height="6px" />
      <q-skeleton v-for="i in 5" :key="i" type="text" height="16px" />
    </div>

    <div v-else class="market-pulse__body">
      <div class="market-pulse__bar" aria-hidden="true">
        <span class="market-pulse__bar-buy" :style="{ width: buyWidth }"></span>
        <span class="market-pulse__bar-sell" :style="{ width: sellWidth }"></span>
      </div>
      <p class="market-pulse__legend">
        <span>{{ $t('marketPulse.bought', { amount: formatAmount(pulse.buyHive) }) }}</span>
        <span>{{ $t('marketPulse.sold', { amount: formatAmount(pulse.sellHive) }) }}</span>
      </p>

      <dl class="market-pulse__rows">
        <div>
          <dt>{{ $t('marketPulse.vwap') }}</dt>
          <dd>{{ formatPrice(pulse.vwap) }}</dd>
        </div>
        <div>
          <dt>{{ $t('marketPulse.bookImbalance') }}</dt>
          <dd :class="imbalanceClass">{{ imbalanceLabel }}</dd>
        </div>
        <div>
          <dt>{{ $t('marketPulse.spread') }}</dt>
          <dd>{{ formatPercent(pulse.spreadPct) }}</dd>
        </div>
        <div>
          <dt>{{ $t('marketPulse.rsi') }}</dt>
          <dd>{{ pulse.rsi === null ? '—' : pulse.rsi.toFixed(1) }}</dd>
        </div>
        <div>
          <dt>{{ $t('marketPulse.volatility') }}</dt>
          <dd>{{ formatPercent(pulse.volatility) }}</dd>
        </div>
        <div>
          <dt>{{ $t('marketPulse.trades') }}</dt>
          <dd>{{ pulse.tradeCount }}</dd>
        </div>
      </dl>

      <p class="market-pulse__note">
        {{ $t('marketPulse.note') }}
      </p>
    </div>
  </q-card>
</template>

<script>
import { t } from 'src/i18n'
import {
  formatAmount,
  formatPrice,
  marketPulse
} from 'src/services/market/market'

export default {
  name: 'MarketPulse',
  props: {
    trades: { type: Array, default: () => [] },
    book: { type: Object, default: () => ({ asks: [], bids: [] }) },
    stats: { type: Object, default: () => ({}) },
    loading: { type: Boolean, default: false }
  },
  computed: {
    isEmpty () {
      return this.trades.length === 0 && this.book.asks.length === 0 && this.book.bids.length === 0
    },
    pulse () {
      return marketPulse({ trades: this.trades, book: this.book, stats: this.stats })
    },
    buyWidth () {
      const total = (this.pulse.buyHive || 0) + (this.pulse.sellHive || 0)
      if (!(total > 0)) return '50%'
      return ((this.pulse.buyHive / total) * 100).toFixed(1) + '%'
    },
    sellWidth () {
      const total = (this.pulse.buyHive || 0) + (this.pulse.sellHive || 0)
      if (!(total > 0)) return '50%'
      return ((this.pulse.sellHive / total) * 100).toFixed(1) + '%'
    },
    biasLabel () {
      return this.pulse.bias === 'bullish'
        ? t('marketPulse.bidSide')
        : this.pulse.bias === 'bearish'
          ? t('marketPulse.askSide')
          : t('marketPulse.balanced')
    },
    imbalanceLabel () {
      if (this.pulse.imbalance === null) return '—'
      const value = this.pulse.imbalance * 100
      return t('marketPulse.imbalanceBids', { value: (value >= 0 ? '+' : '') + value.toFixed(1) })
    },
    imbalanceClass () {
      if (this.pulse.imbalance === null) return ''
      if (this.pulse.imbalance > 0.15) return 'is-positive'
      if (this.pulse.imbalance < -0.15) return 'is-negative'
      return ''
    }
  },
  methods: {
    formatAmount,
    formatPrice,
    formatPercent (value) {
      return value === null || value === undefined ? '—' : Number(value).toFixed(2) + '%'
    }
  }
}
</script>

<style scoped>
.market-pulse__bias {
  padding: 0.12rem 0.45rem;
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  font-weight: 600;
  white-space: nowrap;
}

.market-pulse__bias.is-bullish {
  background: color-mix(in srgb, var(--c-positive) 16%, transparent);
  color: var(--c-positive);
}

.market-pulse__bias.is-bearish {
  background: color-mix(in srgb, var(--c-negative) 16%, transparent);
  color: var(--c-negative);
}

.market-pulse__bias.is-neutral {
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
  color: var(--c-text-subtle);
}

.market-pulse__body {
  min-height: 172px;
  padding: 0.55rem 0.7rem 0.65rem;
}

.market-pulse__skeleton {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-height: 172px;
  padding: 0.7rem 0.7rem 0.8rem;
}

.market-pulse__bar {
  display: flex;
  height: 6px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
}

.market-pulse__bar-buy {
  background: var(--c-positive);
}

.market-pulse__bar-sell {
  background: var(--c-negative);
}

.market-pulse__legend {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  margin: 0.25rem 0 0.5rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.market-pulse__rows {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem 0.6rem;
  margin: 0;
}

.market-pulse__rows div {
  min-width: 0;
}

.market-pulse__rows dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.market-pulse__rows dd {
  margin: 0.05rem 0 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.market-pulse__rows dd.is-positive {
  color: var(--c-positive);
}

.market-pulse__rows dd.is-negative {
  color: var(--c-negative);
}

.market-pulse__note {
  margin: 0.55rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>
