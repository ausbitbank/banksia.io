<template>
  <div class="basket">
    <div class="basket__head">
      <span class="basket__hint">
        <q-icon name="add_circle" size="14px" aria-hidden="true" />
        Click prices in the order book, or add a row below.
      </span>
      <button type="button" class="basket__add" @click="addManual">Add row</button>
    </div>

    <div v-if="rows.length" class="basket__rows">
      <div v-for="row in rows" :key="row.id" class="basket__row">
        <span class="basket__side" :class="'is-' + row.side">{{ row.side === 'buy' ? 'Buy' : 'Sell' }}</span>
        <label class="basket__field">
          <span>Price</span>
          <input :value="row.price" type="text" inputmode="decimal" @input="update(row, 'price', $event)">
        </label>
        <label class="basket__field">
          <span>HIVE</span>
          <input :value="row.hive" type="text" inputmode="decimal" @input="update(row, 'hive', $event)">
        </label>
        <button type="button" class="basket__remove" :aria-label="'Remove ' + row.side + ' level at ' + row.price" @click="remove(row.id)">×</button>
      </div>
    </div>

    <p v-else class="basket__empty">
      The basket is empty. Click an ask to add a buy level or a bid to add a sell level.
    </p>

    <p v-if="rows.length" class="basket__total">
      {{ orders.length }} orders · {{ formatAmount(totalHive) }} HIVE ·
      {{ formatAmount(totalHbd) }} HBD
    </p>

    <market-expiry-picker v-model="expirySeconds" />

    <p v-if="balanceError" class="basket__error">{{ balanceError }}</p>

    <q-btn
      no-caps
      unelevated
      class="ticket__submit"
      color="primary"
      text-color="black"
      :disable="!canSubmit"
      :label="orders.length ? 'Review ' + orders.length + (orders.length === 1 ? ' order' : ' orders') : 'Add a level to continue'"
      @click="submit"
    />
  </div>
</template>

<script>
import {
  formatAmount,
  orderPlan,
  parseAssetAmount,
  roundAmount,
  sanitizeDecimal
} from 'src/services/market/market'
import MarketExpiryPicker from 'components/market/MarketExpiryPicker.vue'

let rowId = 0

export default {
  name: 'MarketOrderBasket',
  components: { MarketExpiryPicker },
  props: {
    book: { type: Object, default: () => ({ asks: [], bids: [] }) },
    account: { type: Object, default: null },
    priceRequest: { type: Object, default: null },
    loggedIn: { type: Boolean, default: false },
    defaultSize: { type: Number, default: 100 }
  },
  emits: ['submit'],
  data () {
    return {
      rows: [],
      expirySeconds: 86400
    }
  },
  computed: {
    balanceHive () {
      return parseAssetAmount(this.account?.balance)
    },
    balanceHbd () {
      return parseAssetAmount(this.account?.hbd_balance)
    },
    orders () {
      return this.rows.map(row => {
        const plan = orderPlan({
          side: row.side,
          intent: row.side === 'buy' ? 'receive' : 'spend',
          amount: Number(row.hive),
          limitPrice: Number(row.price),
          book: this.book,
          slippageBps: 0
        })
        return plan
          ? {
              side: plan.side,
              amountToSell: plan.amountToSell,
              minToReceive: plan.minToReceive,
              fillOrKill: false,
              expirySeconds: this.expirySeconds
            }
          : null
      }).filter(Boolean)
    },
    totalHive () {
      return this.orders.reduce((sum, order) => sum + (order.side === 'buy' ? order.minToReceive : order.amountToSell), 0)
    },
    totalHbd () {
      return this.orders.reduce((sum, order) => sum + (order.side === 'buy' ? order.amountToSell : order.minToReceive), 0)
    },
    balanceError () {
      if (!this.loggedIn) return 'Log in to place these orders.'
      if (!this.orders.length) return ''
      const buyHbd = this.orders.filter(order => order.side === 'buy').reduce((sum, order) => sum + order.amountToSell, 0)
      const sellHive = this.orders.filter(order => order.side === 'sell').reduce((sum, order) => sum + order.amountToSell, 0)
      if (buyHbd > this.balanceHbd + 1e-9) {
        return 'The buy levels need ' + formatAmount(buyHbd) + ' HBD.'
      }
      if (sellHive > this.balanceHive + 1e-9) {
        return 'The sell levels need ' + formatAmount(sellHive) + ' HIVE.'
      }
      return ''
    },
    canSubmit () {
      return this.loggedIn && this.orders.length > 0 && !this.balanceError
    }
  },
  watch: {
    priceRequest: {
      immediate: true,
      handler (request) {
        if (request && Number(request.price) > 0) this.addLevel(request.price, request.side)
      }
    }
  },
  methods: {
    formatAmount,
    addLevel (price, side) {
      const value = Number(price)
      if (!(value > 0)) return
      const existing = this.rows.find(row => row.side === side && Math.abs(Number(row.price) - value) < 1e-9)
      if (existing) return
      this.rows.push({
        id: ++rowId,
        side,
        price: String(roundAmount(value, 6)),
        hive: String(roundAmount(this.defaultSize, 3))
      })
    },
    addManual () {
      this.rows.push({
        id: ++rowId,
        side: 'buy',
        price: '',
        hive: String(roundAmount(this.defaultSize, 3))
      })
    },
    update (row, field, event) {
      row[field] = sanitizeDecimal(event.target.value)
    },
    remove (id) {
      this.rows = this.rows.filter(row => row.id !== id)
    },
    submit () {
      if (!this.canSubmit) return
      this.$emit('submit', {
        kind: 'batch',
        label: 'order basket',
        orders: this.orders
      })
    }
  }
}
</script>

<style scoped>
.basket {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.basket__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.basket__hint {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.basket__add {
  padding: 0.15rem 0.4rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  cursor: pointer;
  white-space: nowrap;
}

.basket__add:hover {
  border-color: color-mix(in srgb, var(--c-link) 50%, transparent);
  color: var(--c-text);
}

.basket__rows {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.basket__row {
  display: grid;
  grid-template-columns: auto 1fr 1fr auto;
  align-items: end;
  gap: 0.35rem;
}

.basket__side {
  padding-bottom: 0.35rem;
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.basket__side.is-buy {
  color: var(--c-positive);
}

.basket__side.is-sell {
  color: var(--c-negative);
}

.basket__field {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.basket__field input {
  width: 100%;
  min-width: 0;
  padding: 0.26rem 0.4rem;
  border: 1px solid var(--c-field-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  outline: none;
}

.basket__field input:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 1px;
}

.basket__remove {
  width: 22px;
  height: 26px;
  border: 0;
  background: transparent;
  color: var(--c-text-faint);
  font-size: var(--fs-sm);
  cursor: pointer;
}

.basket__remove:hover {
  color: var(--c-negative);
}

.basket__empty {
  margin: 0;
  padding: 0.5rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-md);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.basket__total {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.basket__error {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.ticket__submit {
  width: 100%;
}

.ticket__submit.q-btn--disabled {
  opacity: 0.55;
}

</style>
