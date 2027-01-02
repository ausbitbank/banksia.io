<template>
  <q-card flat bordered class="home-card home-panel market-inventory">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ $t('marketInventory.eyebrow') }}</div>
        <h2 class="home-panel__title">{{ $t('marketInventory.title') }}</h2>
      </div>
      <span class="market-inventory__hint">{{ $t('marketInventory.hint') }}</span>
    </q-card-section>

    <div v-if="loading && isEmpty" class="market-inventory__skeleton" aria-hidden="true">
      <q-skeleton v-for="i in 6" :key="i" type="text" height="18px" />
    </div>

    <div v-else class="market-inventory__grid">
      <div class="market-inventory__stat">
        <span class="market-inventory__label">{{ $t('marketInventory.liquidHive') }}</span>
        <strong>{{ formatAmount(summary.liquidHive) }}</strong>
      </div>
      <div class="market-inventory__stat">
        <span class="market-inventory__label">{{ $t('marketInventory.liquidHbd') }}</span>
        <strong>{{ formatAmount(summary.liquidHbd) }}</strong>
      </div>
      <div class="market-inventory__stat">
        <span class="market-inventory__label">{{ $t('marketInventory.hbdSavings') }}</span>
        <strong>{{ formatAmount(summary.savingsHbd) }} <span>HBD</span></strong>
      </div>
      <div class="market-inventory__stat">
        <span class="market-inventory__label">{{ $t('marketInventory.hbdInOpenBids') }}</span>
        <strong>{{ formatAmount(summary.buyingHbd) }} <span>HBD</span></strong>
      </div>
      <div class="market-inventory__stat">
        <span class="market-inventory__label">{{ $t('marketInventory.hiveInOpenAsks') }}</span>
        <strong>{{ formatAmount(summary.sellingHive) }} <span>HIVE</span></strong>
      </div>
      <div class="market-inventory__stat">
        <span class="market-inventory__label">{{ $t('marketInventory.hiveHeldNow') }}</span>
        <strong>{{ formatAmount(summary.heldHive) }} <span>HIVE</span></strong>
        <span class="market-inventory__sub">{{ $t('marketInventory.liquidPlusOpenAsks') }}</span>
      </div>
      <div class="market-inventory__stat market-inventory__stat--wide">
        <span class="market-inventory__label">{{ $t('marketInventory.hiveIfEveryOrderFills') }}</span>
        <strong>{{ formatAmount(summary.settledHive) }} <span>HIVE</span></strong>
        <span class="market-inventory__sub">
          {{ summary.mid > 0 ? $t('marketInventory.midValue', { value: formatAmount(summary.valueHbd) }) : $t('marketInventory.midUnavailable') }}
        </span>
      </div>
    </div>

    <div v-if="summary.openBuyAvg || summary.openSellAvg" class="market-inventory__quotes">
      <span v-if="summary.openBuyAvg">
        {{ $t('marketInventory.bidAvg') }} <strong>{{ formatPrice(summary.openBuyAvg) }}</strong>
        <span class="market-inventory__edge" :class="edgeClass(summary.openBuyAvg, 'buy')">
          {{ edgeLabel(summary.openBuyAvg, 'buy') }}
        </span>
      </span>
      <span v-if="summary.openSellAvg">
        {{ $t('marketInventory.askAvg') }} <strong>{{ formatPrice(summary.openSellAvg) }}</strong>
        <span class="market-inventory__edge" :class="edgeClass(summary.openSellAvg, 'sell')">
          {{ edgeLabel(summary.openSellAvg, 'sell') }}
        </span>
      </span>
    </div>
  </q-card>
</template>

<script>
import { formatAmount, formatPrice, inventorySummary, premiumPercent } from 'src/services/market/market'

export default {
  name: 'MarketInventory',
  props: {
    account: { type: Object, default: null },
    openOrders: { type: Array, default: () => [] },
    stats: { type: Object, default: () => ({}) },
    loading: { type: Boolean, default: false }
  },
  computed: {
    isEmpty () {
      return !this.account && this.openOrders.length === 0
    },
    summary () {
      return inventorySummary({
        account: this.account || {},
        openOrders: this.openOrders,
        stats: this.stats
      })
    }
  },
  methods: {
    formatAmount,
    formatPrice,
    edgePercent (average, side) {
      const value = premiumPercent(average, this.summary.mid)
      return side === 'buy' ? (value === null ? null : -value) : value
    },
    edgeClass (average, side) {
      const value = this.edgePercent(average, side)
      if (value === null) return ''
      return value >= 0 ? 'is-good' : 'is-away'
    },
    edgeLabel (average, side) {
      const value = premiumPercent(average, this.summary.mid)
      if (value === null) return this.$t('marketInventory.edgeUnavailable')
      const good = side === 'buy' ? value <= 0 : value >= 0
      const aboveMid = side === 'buy' ? value > 0 : value >= 0
      const key = aboveMid
        ? (good ? 'marketInventory.edgeAboveMid' : 'marketInventory.edgeAboveMidUnattractive')
        : (good ? 'marketInventory.edgeBelowMid' : 'marketInventory.edgeBelowMidUnattractive')
      return this.$t(key, { percent: Math.abs(value).toFixed(2) })
    }
  }
}
</script>

<style scoped>
.market-inventory__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.market-inventory__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1px;
  background: var(--border-subtle);
}

.market-inventory__skeleton {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-height: 148px;
  padding: 0.7rem 0.85rem;
}

.market-inventory__stat {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.55rem 0.7rem;
  background: var(--c-card);
}

.market-inventory__stat--wide {
  grid-column: 1 / -1;
}

.market-inventory__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.market-inventory__stat strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.market-inventory__stat strong span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 500;
}

.market-inventory__quotes {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 1rem;
  padding: 0.5rem 0.7rem 0.6rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.market-inventory__quotes strong {
  color: var(--c-text-soft);
  font-weight: 600;
}

.market-inventory__edge.is-good {
  color: var(--c-positive);
}

.market-inventory__edge.is-away {
  color: var(--c-warning);
}

.market-inventory__sub {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 799px) {
  .market-inventory__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .market-inventory__stat--wide {
    grid-column: 1 / -1;
  }
}
</style>
