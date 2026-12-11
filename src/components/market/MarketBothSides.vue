<template>
  <div class="both-sides">
    <div class="both-sides__fields">
      <label class="ticket__compact">
        <span>Size each side (HIVE)</span>
        <input :value="sizeHive" type="text" inputmode="decimal" placeholder="0.000" @input="onNumber('sizeHive', $event)">
      </label>
      <label class="ticket__compact">
        <span>Spread %</span>
        <input :value="spreadPercent" type="text" inputmode="decimal" @input="onNumber('spreadPercent', $event)">
      </label>
      <label class="ticket__compact">
        <span>Inventory skew %</span>
        <input :value="skewPercent" type="text" inputmode="decimal" @input="onNumber('skewPercent', $event)">
      </label>
    </div>

    <div v-if="plan" class="both-sides__quote">
      <div class="both-sides__side">
        <span class="both-sides__side-label is-buy">Bid · buy HIVE</span>
        <strong>{{ formatPrice(plan.bid.price) }}</strong>
        <span>{{ formatAmount(plan.bid.hive) }} HIVE</span>
      </div>
      <div class="both-sides__side">
        <span class="both-sides__side-label is-sell">Ask · sell HIVE</span>
        <strong>{{ formatPrice(plan.ask.price) }}</strong>
        <span>{{ formatAmount(plan.ask.hive) }} HIVE</span>
      </div>
    </div>

    <p class="both-sides__skew-hint">
      Positive skew moves both prices down; negative moves them up. Sizes stay equal.
    </p>

    <p v-if="plan" class="both-sides__capture">
      If both sides fill: <strong>{{ formatAmount(plan.capture) }} HBD</strong>
      ({{ plan.capturePercent.toFixed(2) }}% of the quoted size). One side filling leaves you
      holding inventory until the other fills or you cancel.
    </p>

    <market-expiry-picker v-model="expirySeconds" />

    <label v-if="openOrders.length" class="both-sides__replace">
      <input v-model="replaceOpen" type="checkbox">
      <span>Cancel my {{ openOrders.length }} open order{{ openOrders.length === 1 ? '' : 's' }} first</span>
    </label>
    <p v-if="replaceOpen" class="both-sides__replace-hint">
      Queues {{ openOrders.length }} cancels before the quote. The freed funds are available to this review,
      but there is a moment when the old orders are gone and the new ones are not on the book.
    </p>

    <p v-if="balanceError" class="both-sides__error">{{ balanceError }}</p>

    <q-btn
      no-caps
      unelevated
      class="ticket__submit"
      color="primary"
      text-color="black"
      :disable="!canSubmit"
      :label="orders.length ? 'Review both sides' : 'Enter a size for both sides'"
      @click="submit"
    />
  </div>
</template>

<script>
import {
  bothSidesPlan,
  formatAmount,
  formatPrice,
  orderPlan,
  parseAssetAmount,
  sanitizeDecimal
} from 'src/services/market/market'
import MarketExpiryPicker from 'components/market/MarketExpiryPicker.vue'

export default {
  name: 'MarketBothSides',
  components: { MarketExpiryPicker },
  props: {
    stats: { type: Object, default: () => ({}) },
    book: { type: Object, default: () => ({ asks: [], bids: [] }) },
    account: { type: Object, default: null },
    openOrders: { type: Array, default: () => [] },
    loggedIn: { type: Boolean, default: false }
  },
  emits: ['submit'],
  data () {
    return {
      sizeHive: '',
      spreadPercent: '1',
      skewPercent: '0',
      expirySeconds: 3600,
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
    freedHbd () {
      if (!this.replaceOpen) return 0
      return (this.openOrders || [])
        .filter(order => order.side === 'buy')
        .reduce((sum, order) => sum + (Number(order.totalHbd) || 0), 0)
    },
    freedHive () {
      if (!this.replaceOpen) return 0
      return (this.openOrders || [])
        .filter(order => order.side === 'sell')
        .reduce((sum, order) => sum + (Number(order.hiveAmount) || 0), 0)
    },
    cancelIds () {
      return this.replaceOpen ? (this.openOrders || []).map(order => order.orderid) : []
    },
    plan () {
      return bothSidesPlan({
        mid: this.stats.mid || this.stats.latest,
        spreadPercent: Number(this.spreadPercent),
        sizeHive: Number(this.sizeHive),
        skewPercent: Number(this.skewPercent)
      })
    },
    orders () {
      if (!this.plan) return []
      const bid = orderPlan({
        side: 'buy',
        intent: 'receive',
        amount: this.plan.bid.hive,
        limitPrice: this.plan.bid.price,
        book: this.book,
        slippageBps: 0
      })
      const ask = orderPlan({
        side: 'sell',
        intent: 'spend',
        amount: this.plan.ask.hive,
        limitPrice: this.plan.ask.price,
        book: this.book,
        slippageBps: 0
      })
      return [bid, ask].filter(Boolean).map(plan => ({
        side: plan.side,
        amountToSell: plan.amountToSell,
        minToReceive: plan.minToReceive,
        fillOrKill: false,
        expirySeconds: this.expirySeconds
      }))
    },
    totalSpendHbd () {
      return this.orders.filter(order => order.side === 'buy').reduce((sum, order) => sum + order.amountToSell, 0)
    },
    totalSpendHive () {
      return this.orders.filter(order => order.side === 'sell').reduce((sum, order) => sum + order.amountToSell, 0)
    },
    balanceError () {
      if (!this.loggedIn) return 'Log in to quote both sides.'
      if (!this.orders.length) return ''
      if (this.totalSpendHbd > this.balanceHbd + this.freedHbd + 1e-9) {
        return 'The bid needs ' + formatAmount(this.totalSpendHbd) + ' HBD. Reduce the size.'
      }
      if (this.totalSpendHive > this.balanceHive + this.freedHive + 1e-9) {
        return 'The ask needs ' + formatAmount(this.totalSpendHive) + ' HIVE. Reduce the size.'
      }
      return ''
    },
    canSubmit () {
      return this.loggedIn && this.orders.length > 0 && !this.balanceError
    }
  },
  methods: {
    formatAmount,
    formatPrice,
    onNumber (field, event) {
      this[field] = sanitizeDecimal(event.target.value)
    },
    submit () {
      if (!this.canSubmit) return
      this.$emit('submit', {
        kind: 'batch',
        label: 'two-sided quote',
        orders: this.orders,
        cancels: this.cancelIds
      })
    }
  }
}
</script>

<style scoped>
.both-sides {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.both-sides__fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
}

.both-sides__fields .ticket__compact:first-child {
  grid-column: 1 / -1;
}

.both-sides__quote {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
}

.both-sides__side {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  font-variant-numeric: tabular-nums;
}

.both-sides__side strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.both-sides__side span:last-child {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.both-sides__side-label {
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.both-sides__side-label.is-buy {
  color: var(--c-positive);
}

.both-sides__side-label.is-sell {
  color: var(--c-negative);
}

.both-sides__skew-hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.both-sides__capture {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.both-sides__capture strong {
  color: var(--c-positive);
}

.both-sides__replace {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.both-sides__replace input {
  accent-color: var(--c-primary);
}

.both-sides__replace-hint {
  margin: 0;
  padding: 0.3rem 0.4rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 30%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.both-sides__error {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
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
