<template>
  <div class="ladder-builder">
    <div class="ticket__segmented" role="group" :aria-label="$t('marketLadderBuilder.directionAria')">
      <button
        type="button"
        :class="{ 'is-active': ladderSide === 'buy' }"
        :aria-pressed="ladderSide === 'buy'"
        @click="setSide('buy')"
      >{{ $t('marketLadderBuilder.buyLadder') }}</button>
      <button
        type="button"
        :class="{ 'is-active': ladderSide === 'sell' }"
        :aria-pressed="ladderSide === 'sell'"
        @click="setSide('sell')"
      >{{ $t('marketLadderBuilder.sellLadder') }}</button>
    </div>

    <div class="ladder-builder__fields">
      <label class="ticket__compact">
        <span>{{ $t('marketLadderBuilder.totalHive') }}</span>
        <input
          :value="totalHive"
          type="text"
          inputmode="decimal"
          placeholder="0.000"
          @input="onNumber('totalHive', $event)"
        >
      </label>
      <label class="ticket__compact">
        <span>{{ $t('marketLadderBuilder.levels') }}</span>
        <input
          :value="levels"
          type="number"
          min="1"
          max="8"
          step="1"
          @input="onLevels"
        >
      </label>
      <label class="ticket__compact">
        <span>{{ $t('marketLadderBuilder.startPrice') }}</span>
        <input
          :value="startPrice"
          type="text"
          inputmode="decimal"
          placeholder="0.000000"
          @input="onNumber('startPrice', $event)"
        >
      </label>
      <label class="ticket__compact">
        <span>{{ $t('marketLadderBuilder.stepPercent') }}</span>
        <input
          :value="stepPercent"
          type="text"
          inputmode="decimal"
          @input="onNumber('stepPercent', $event)"
        >
      </label>
    </div>

    <div v-if="rows.length" class="ladder-builder__preview">
      <table>
        <caption class="sr-only">{{ $t('marketLadderBuilder.tableCaption') }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ $t('tokenPage.price') }}</th>
            <th scope="col">HIVE</th>
            <th scope="col">HBD</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in rows" :key="index">
            <td>{{ formatPrice(row.price) }}</td>
            <td>{{ formatAmount(row.hive) }}</td>
            <td>{{ formatAmount(row.hbd) }}</td>
          </tr>
        </tbody>
      </table>
      <p class="ladder-builder__total">
        {{ $t(
          ladderSide === 'buy' ? 'marketLadderBuilder.totalBuy' : 'marketLadderBuilder.totalSell',
          { count: rows.length, hive: formatAmount(totalHive), hbd: formatAmount(totalHbd) }
        ) }}
      </p>
    </div>

    <market-expiry-picker v-model="expirySeconds" />

    <label v-if="replaceableOrders.length" class="ladder-builder__replace">
      <input v-model="replaceOpen" type="checkbox">
      <span>
        {{ $t('marketLadderBuilder.cancelFirst', {
          side: ladderSide === 'buy' ? $t('marketLadderBuilder.openBids') : $t('marketLadderBuilder.openAsks'),
          count: replaceableOrders.length
        }) }}
        ({{ replaceableOrders.length }})
      </span>
    </label>
    <p v-if="replaceOpen" class="ladder-builder__replace-hint">
      {{ $t('marketLadderBuilder.replaceHint', { count: replaceableOrders.length }) }}
    </p>

    <p v-if="balanceError" class="ladder-builder__error">{{ balanceError }}</p>

    <q-btn
      no-caps
      unelevated
      class="ticket__submit"
      :color="ladderSide === 'buy' ? 'green' : 'red'"
      text-color="black"
      :disable="!canSubmit"
      :label="rows.length ? $t('marketOrderBasket.reviewCount', { count: rows.length }) : $t('marketLadderBuilder.submitEmpty')"
      @click="submit"
    />
  </div>
</template>

<script>
import {
  MAX_LADDER_LEVELS,
  formatAmount,
  formatPrice,
  ladderPlan,
  orderPlan,
  parseAssetAmount,
  roundAmount,
  sanitizeDecimal
} from 'src/services/market/market'
import MarketExpiryPicker from 'components/market/MarketExpiryPicker.vue'
import { t } from 'src/i18n'

export default {
  name: 'MarketLadderBuilder',
  components: { MarketExpiryPicker },
  props: {
    side: { type: String, default: 'buy' },
    stats: { type: Object, default: () => ({}) },
    book: { type: Object, default: () => ({ asks: [], bids: [] }) },
    account: { type: Object, default: null },
    openOrders: { type: Array, default: () => [] },
    priceRequest: { type: Object, default: null },
    loggedIn: { type: Boolean, default: false }
  },
  emits: ['submit'],
  data () {
    return {
      ladderSide: this.side,
      levels: 3,
      totalHive: '',
      startPrice: '',
      stepPercent: '0.5',
      expirySeconds: 86400,
      replaceOpen: false
    }
  },
  computed: {
    balanceHive () {
      return parseAssetAmount(this.account?.balance)
    },
    balanceHbd () {
      return parseAssetAmount(this.account?.hbd_balance)
    },
    replaceableOrders () {
      return (this.openOrders || []).filter(order => order.side === this.ladderSide)
    },
    freedHbd () {
      if (!this.replaceOpen) return 0
      return this.replaceableOrders
        .filter(order => order.side === 'buy')
        .reduce((sum, order) => sum + (Number(order.totalHbd) || 0), 0)
    },
    freedHive () {
      if (!this.replaceOpen) return 0
      return this.replaceableOrders
        .filter(order => order.side === 'sell')
        .reduce((sum, order) => sum + (Number(order.hiveAmount) || 0), 0)
    },
    cancelIds () {
      return this.replaceOpen ? this.replaceableOrders.map(order => order.orderid) : []
    },
    rows () {
      return ladderPlan({
        side: this.ladderSide,
        levels: this.levels,
        totalHive: Number(this.totalHive),
        startPrice: Number(this.startPrice),
        stepPercent: Number(this.stepPercent)
      })
    },
    orders () {
      return this.rows.map(row => {
        const plan = orderPlan({
          side: row.side,
          intent: row.side === 'buy' ? 'receive' : 'spend',
          amount: row.hive,
          limitPrice: row.price,
          book: this.book,
          slippageBps: 0
        })
        return plan
          ? {
              side: plan.side,
              amountToSell: plan.amountToSell,
              minToReceive: plan.minToReceive,
              fillOrKill: false,
              expirySeconds: this.expirySeconds,
              price: row.price,
              hive: row.hive
            }
          : null
      }).filter(Boolean)
    },
    totalHbd () {
      return this.orders.reduce((sum, order) => sum + (order.side === 'buy' ? order.amountToSell : order.minToReceive), 0)
    },
    balanceError () {
      if (!this.loggedIn) return t('marketLadderBuilder.loginRequired')
      if (this.orders.length === 0) return ''
      if (this.ladderSide === 'buy' && this.totalHbd > this.balanceHbd + this.freedHbd + 1e-9) {
        return t('marketLadderBuilder.insufficientHbd', { amount: formatAmount(this.totalHbd) })
      }
      const hive = this.orders.reduce((sum, order) => sum + (order.side === 'sell' ? order.amountToSell : 0), 0)
      if (this.ladderSide === 'sell' && hive > this.balanceHive + this.freedHive + 1e-9) {
        return t('marketLadderBuilder.insufficientHive', { amount: formatAmount(hive) })
      }
      return ''
    },
    canSubmit () {
      return this.loggedIn && this.orders.length > 0 && !this.balanceError
    }
  },
  watch: {
    side (value) {
      this.setSide(value)
    },
    'stats.mid' () {
      if (!this.startPrice) this.applyDefaultPrice()
    },
    priceRequest: {
      immediate: true,
      handler (request) {
        if (request && Number(request.price) > 0) this.usePrice(request.price)
      }
    }
  },
  mounted () {
    this.applyDefaultPrice()
  },
  methods: {
    formatAmount,
    formatPrice,
    setSide (value) {
      this.ladderSide = value
      this.applyDefaultPrice()
    },
    applyDefaultPrice () {
      const fallback = this.ladderSide === 'buy' ? this.stats.bestBid : this.stats.bestAsk
      const price = Number(fallback) > 0 ? Number(fallback) : Number(this.stats.mid)
      if (price > 0) this.startPrice = String(roundAmount(price, 6))
    },
    onNumber (field, event) {
      this[field] = sanitizeDecimal(event.target.value)
    },
    onLevels (event) {
      const value = Math.round(Number(event.target.value))
      this.levels = Math.max(1, Math.min(MAX_LADDER_LEVELS, Number.isFinite(value) ? value : 1))
    },
    usePrice (price) {
      if (Number(price) > 0) this.startPrice = String(roundAmount(price, 6))
    },
    submit () {
      if (!this.canSubmit) return
      this.$emit('submit', {
        kind: 'batch',
        label: this.ladderSide === 'buy' ? t('marketLadderBuilder.actionBuy') : t('marketLadderBuilder.actionSell'),
        orders: this.orders,
        cancels: this.cancelIds
      })
    }
  }
}
</script>

<style scoped>
.ladder-builder {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.ladder-builder__fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
}

.ladder-builder__preview {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 0.35rem 0.5rem 0.45rem;
  overflow-x: auto;
}

.ladder-builder__preview table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.ladder-builder__preview th {
  padding: 0.15rem 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 500;
  text-align: right;
  text-transform: uppercase;
}

.ladder-builder__preview th:first-child,
.ladder-builder__preview td:first-child {
  text-align: left;
}

.ladder-builder__preview td {
  padding: 0.22rem 0.3rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-soft);
  text-align: right;
}

.ladder-builder__total {
  margin: 0.35rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.ladder-builder__replace {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.ladder-builder__replace input {
  accent-color: var(--c-primary);
}

.ladder-builder__replace-hint {
  margin: 0;
  padding: 0.3rem 0.4rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 30%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.ladder-builder__error {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.ticket__segmented {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 2.5%, transparent);
}

.ticket__segmented button {
  flex: 1;
  padding: 0.24rem 0.4rem;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
}

.ticket__segmented button.is-active {
  background: var(--c-surface-1);
  color: var(--c-text);
}

.ticket__compact {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.ticket__compact input {
  width: 100%;
  min-width: 0;
  padding: 0.32rem 0.45rem;
  border: 1px solid var(--c-field-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  outline: none;
}

.ticket__compact input:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 1px;
}

.ticket__submit {
  width: 100%;
}

.ticket__submit.q-btn--disabled {
  opacity: 0.55;
}

</style>
