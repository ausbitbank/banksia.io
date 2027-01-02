<template>
  <q-card flat bordered class="home-card home-panel market-orders">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ $t('marketOpenOrders.eyebrow') }}</div>
        <h2 :id="headingId" class="home-panel__title">{{ $t('marketOpenOrders.title') }}</h2>
      </div>
      <span class="market-orders__authority">
        <q-icon name="lock" size="13px" aria-hidden="true" />
        {{ $t('marketOpenOrders.activeKey') }}
      </span>
    </q-card-section>

    <div v-if="!loggedIn" class="home-panel__state">
      <q-icon name="lock_person" size="24px" color="grey" aria-hidden="true" />
      <span>{{ $t('marketOpenOrders.loginHint') }}</span>
    </div>

    <div v-else-if="loading && orders.length === 0" class="market-orders__skeleton">
      <q-skeleton v-for="i in 4" :key="i" type="text" height="18px" />
    </div>

    <template v-else>
      <div class="market-orders__toolbar">
        <div class="market-orders__filters" role="group" :aria-label="$t('marketOpenOrders.filterAria')">
          <button
            v-for="option in filters"
            :key="option.value"
            type="button"
            :class="{ 'is-active': filter === option.value }"
            :aria-pressed="filter === option.value"
            @click="filter = option.value"
          >{{ option.label }}<span v-if="counts[option.value]"> {{ counts[option.value] }}</span></button>
        </div>
        <q-btn
          v-if="filtered.length"
          flat
          dense
          no-caps
          size="sm"
          color="red"
          icon="cancel"
          :label="$t('marketOpenOrders.cancelAll')"
          :loading="cancellingAll"
          @click="$emit('cancel-all', filtered.map(order => order.orderid))"
        />
      </div>

      <div v-if="filtered.length === 0" class="home-panel__state">
        <q-icon name="playlist_remove" size="24px" color="grey" aria-hidden="true" />
        <span v-if="orders.length">{{ emptyOrdersMessage }}</span>
        <span v-else>{{ $t('marketOpenOrders.noOrders') }}</span>
      </div>

      <div v-else class="market-orders__body">
        <table class="market-orders__table">
          <caption class="sr-only">{{ $t('marketOpenOrders.tableCaption') }}</caption>
          <thead>
            <tr>
              <th scope="col">{{ $t('marketOpenOrders.colSide') }}</th>
              <th scope="col">{{ $t('marketOpenOrders.colSell') }}</th>
              <th scope="col">{{ $t('marketOpenOrders.colReceive') }}</th>
              <th scope="col">{{ $t('marketOpenOrders.colPrice') }}</th>
              <th scope="col" class="market-orders__distance-col">{{ $t('marketOpenOrders.colVsMid') }}</th>
              <th scope="col" class="market-orders__expiry-col">{{ $t('marketOpenOrders.colExpires') }}</th>
              <th scope="col"><span class="sr-only">{{ $t('marketOpenOrders.colActions') }}</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="order in filtered" :key="order.id">
              <td>
                <span :class="order.side === 'buy' ? 'market-orders__buy' : 'market-orders__sell'">
                  {{ order.side === 'buy' ? $t('marketOpenOrders.buyHive') : $t('marketOpenOrders.sellHive') }}
                </span>
              </td>
              <td>{{ formatAmount(order.amount) }} {{ order.asset }}</td>
              <td>{{ formatAmount(order.receive) }} {{ order.receiveAsset }}</td>
              <td>{{ formatPrice(order.price) }}</td>
              <td class="market-orders__distance-col" :class="distanceClass(order)">
                {{ distanceLabel(order) }}
              </td>
              <td class="market-orders__expiry-col">
                <time :datetime="order.expiration">{{ expiresLabel(order.expiration) }}</time>
              </td>
              <td class="market-orders__actions">
                <q-btn
                  flat
                  dense
                  no-caps
                  color="red"
                  icon="cancel"
                  :label="$t('marketOpenOrders.cancel')"
                  :loading="cancellingId === order.orderid"
                  :aria-label="$t('marketOpenOrders.cancelOrderAria', { id: order.orderid })"
                  @click="$emit('cancel', order.orderid)"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="market-orders__summary">
        <span v-if="orders.length">
          {{ $t('marketOpenOrders.summary', {
            buy: counts.buy,
            sell: counts.sell,
            hbd: formatAmount(totalBuyHbd),
            hive: formatAmount(totalSellHive)
          }) }}
        </span>
        <span v-else>{{ $t('marketOpenOrders.noResting') }}</span>
        <span>{{ $t('marketOpenOrders.openCount', { count: orders.length }) }}</span>
      </div>
    </template>

    <q-card-section v-if="loggedIn" class="home-panel__footer">
      <span>{{ $t('marketOpenOrders.footerNote') }}</span>
      <span>{{ $t('marketOpenOrders.ordersExpire') }}</span>
    </q-card-section>
  </q-card>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import { formatAmount, formatPrice, premiumPercent } from 'src/services/market/market'

export default {
  name: 'MarketOpenOrders',
  props: {
    orders: { type: Array, default: () => [] },
    stats: { type: Object, default: () => ({}) },
    loading: { type: Boolean, default: false },
    loggedIn: { type: Boolean, default: false },
    cancellingId: { type: [Number, String], default: null },
    cancellingAll: { type: Boolean, default: false },
    headingId: { type: String, default: 'open-orders-title' }
  },
  emits: ['cancel', 'cancel-all'],
  data () {
    return {
      filter: 'all'
    }
  },
  computed: {
    filters () {
      return [
        { value: 'all', label: this.$t('marketOpenOrders.filterAll') },
        { value: 'buy', label: this.$t('marketOpenOrders.filterBuys') },
        { value: 'sell', label: this.$t('marketOpenOrders.filterSells') }
      ]
    },
    emptyOrdersMessage () {
      if (this.filter === 'buy') return this.$t('marketOpenOrders.noBuyOrders')
      if (this.filter === 'sell') return this.$t('marketOpenOrders.noSellOrders')
      return this.$t('marketOpenOrders.noOrders')
    },
    filtered () {
      if (this.filter === 'all') return this.orders
      return this.orders.filter(order => order.side === this.filter)
    },
    counts () {
      return {
        all: this.orders.length,
        buy: this.orders.filter(order => order.side === 'buy').length,
        sell: this.orders.filter(order => order.side === 'sell').length
      }
    },
    totalBuyHbd () {
      return this.orders.filter(order => order.side === 'buy').reduce((sum, order) => sum + (Number(order.totalHbd) || 0), 0)
    },
    totalSellHive () {
      return this.orders.filter(order => order.side === 'sell').reduce((sum, order) => sum + (Number(order.hiveAmount) || 0), 0)
    }
  },
  methods: {
    formatAmount,
    formatPrice,
    expiresLabel (value) {
      if (!value) return '—'
      return dayjs.utc(value).fromNow()
    },
    distance (order) {
      return premiumPercent(order.price, this.stats.mid)
    },
    distanceLabel (order) {
      const value = this.distance(order)
      if (value === null) return '—'
      if (Math.abs(value) < 0.005) return this.$t('marketOpenOrders.atMid')
      const percent = Math.abs(value).toFixed(2)
      if (value > 0) return this.$t('marketOpenOrders.aboveMid', { percent })
      return this.$t('marketOpenOrders.belowMid', { percent })
    },
    distanceClass (order) {
      const value = this.distance(order)
      if (value === null) return ''
      const good = order.side === 'buy' ? value < 0 : value > 0
      return good ? 'is-good' : 'is-away'
    }
  }
}
</script>

<style scoped>
.market-orders__authority {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.market-orders__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding: 0.4rem 0.6rem;
  border-bottom: 1px solid var(--border-subtle);
}

.market-orders__filters {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
}

.market-orders__filters button {
  padding: 0.18rem 0.5rem;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
}

.market-orders__filters button.is-active {
  background: var(--c-surface-1);
  color: var(--c-text);
}

.market-orders__body {
  padding: 0.35rem 0.5rem 0.4rem;
  overflow-x: auto;
}

.market-orders__skeleton {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.7rem 1rem;
}

.market-orders__table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.market-orders__table th {
  padding: 0.22rem 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
}

.market-orders__table td {
  padding: 0.32rem 0.4rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-soft);
  white-space: nowrap;
}

.market-orders__buy {
  color: var(--c-positive);
  font-weight: 600;
}

.market-orders__sell {
  color: var(--c-negative);
  font-weight: 600;
}

.market-orders__distance-col {
  color: var(--c-text-faint);
}

.market-orders__distance-col.is-good {
  color: var(--c-positive);
}

.market-orders__distance-col.is-away {
  color: var(--c-warning);
}

.market-orders__expiry-col {
  color: var(--c-text-faint);
}

.market-orders__actions {
  text-align: right;
}

.market-orders__summary {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  flex-wrap: wrap;
  padding: 0.35rem 0.6rem 0.45rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 799px) {
  .market-orders__distance-col {
    display: none;
  }
}
</style>
