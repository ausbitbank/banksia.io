<template>
  <div class="grid-builder">
    <div class="grid-builder__intro">
      <div>
        <strong>Grid</strong>
        <span>Resting buys below the mid and sells above it. Each fill leaves the opposite side one step away.</span>
      </div>
      <button type="button" class="grid-builder__reset" @click="resetRange">Use current mid</button>
    </div>

    <div class="grid-builder__fields">
      <label class="ticket__compact">
        <span>Lower price</span>
        <input :value="lower" type="text" inputmode="decimal" @input="onNumber('lower', $event)">
      </label>
      <label class="ticket__compact">
        <span>Upper price</span>
        <input :value="upper" type="text" inputmode="decimal" @input="onNumber('upper', $event)">
      </label>
      <label class="ticket__compact">
        <span>Levels</span>
        <input :value="levels" type="number" min="2" max="20" step="1" @input="onLevels">
      </label>
      <label class="ticket__compact">
        <span>HIVE per level</span>
        <input :value="sizeHive" type="text" inputmode="decimal" @input="onNumber('sizeHive', $event)">
      </label>
      <label class="ticket__compact">
        <span>Spacing</span>
        <select :value="spacing" @change="spacing = $event.target.value">
          <option value="arithmetic">Arithmetic</option>
          <option value="geometric">Geometric</option>
        </select>
      </label>
      <label class="ticket__compact">
        <span>Sides</span>
        <select :value="sides" @change="onSides">
          <option value="both">Both</option>
          <option value="buy">Buys only</option>
          <option value="sell">Sells only</option>
        </select>
      </label>
      <label class="ticket__compact">
        <span>Inventory skew %</span>
        <input :value="skewPercent" type="text" inputmode="decimal" @input="onNumber('skewPercent', $event)">
      </label>
    </div>

    <div v-if="plan" class="grid-builder__summary">
      <span><strong>{{ plan.levels.length }}</strong> levels</span>
      <span><strong>{{ formatAmount(plan.requiredHbd) }}</strong> HBD needed</span>
      <span><strong>{{ formatAmount(plan.requiredHive) }}</strong> HIVE needed</span>
      <span><strong>{{ formatAmount(plan.profitPerCycle) }}</strong> HBD / cycle</span>
    </div>

    <div v-if="plan" class="grid-builder__preview">
      <table>
        <caption class="sr-only">Grid levels to review</caption>
        <thead>
          <tr>
            <th scope="col">Side</th>
            <th scope="col">Price</th>
            <th scope="col">HIVE</th>
            <th scope="col">HBD</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="level in plan.levels" :key="level.side + level.price">
            <td :class="level.side === 'buy' ? 'is-buy' : 'is-sell'">{{ level.side === 'buy' ? 'Buy' : 'Sell' }}</td>
            <td>{{ formatPrice(level.price) }}</td>
            <td>{{ formatAmount(level.hive) }}</td>
            <td>{{ formatAmount(level.hbd) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="simulation" class="grid-builder__simulation">
      <div class="grid-builder__simulation-head">
        <strong>Recent-sample simulation</strong>
        <span>{{ simulationLabel }}</span>
      </div>
      <p>
        {{ simulation.fills }} fills · {{ simulation.cycles }} cycles ·
        <span :class="simulation.profitHbd >= 0 ? 'is-good' : 'is-bad'">{{ formatAmount(simulation.profitHbd) }} HBD</span>
        net, including <strong>{{ formatAmount(simulation.inventoryHive) }}</strong> HIVE left in inventory.
        This model fills on price crossings, not queue position.
      </p>
    </div>

    <market-expiry-picker v-model="expirySeconds" />

    <label v-if="replaceableOrders.length" class="grid-builder__replace">
      <input v-model="replaceOpen" type="checkbox">
      <span>Cancel {{ replaceableOrders.length }} open order{{ replaceableOrders.length === 1 ? '' : 's' }} inside this range first</span>
    </label>
    <p v-if="replaceOpen" class="grid-builder__replace-hint">
      Queues {{ replaceableOrders.length }} cancels before the grid. The freed funds are counted in this review,
      but there is a moment when the old orders are gone and the new grid is not on the book.
    </p>

    <p v-if="balanceError" class="grid-builder__error">{{ balanceError }}</p>

    <q-btn
      no-caps
      unelevated
      class="ticket__submit"
      color="primary"
      text-color="black"
      :disable="!canSubmit"
      :label="orders.length ? 'Review ' + orders.length + ' grid orders' : 'Set a valid range'"
      @click="submit"
    />
  </div>
</template>

<script>
import {
  formatAmount,
  formatPrice,
  gridPlan,
  orderPlan,
  parseAssetAmount,
  roundAmount,
  sanitizeDecimal,
  simulateGrid
} from 'src/services/market'
import MarketExpiryPicker from 'components/market/MarketExpiryPicker.vue'

export default {
  name: 'MarketGridBuilder',
  components: { MarketExpiryPicker },
  props: {
    stats: { type: Object, default: () => ({}) },
    book: { type: Object, default: () => ({ asks: [], bids: [] }) },
    account: { type: Object, default: null },
    openOrders: { type: Array, default: () => [] },
    trades: { type: Array, default: () => [] },
    loggedIn: { type: Boolean, default: false }
  },
  emits: ['submit'],
  data () {
    return {
      lower: '',
      upper: '',
      levels: 6,
      sizeHive: '100',
      sizeTouched: false,
      rangeTouched: false,
      spacing: 'arithmetic',
      sides: 'both',
      sidesTouched: false,
      skewPercent: '0',
      expirySeconds: 3600,
      replaceOpen: false
    }
  },
  computed: {
    mid () {
      return Number(this.stats.mid) || Number(this.stats.latest) || 0
    },
    balanceHive () {
      return parseAssetAmount(this.account?.balance)
    },
    balanceHbd () {
      return parseAssetAmount(this.account?.hbd_balance)
    },
    plan () {
      return gridPlan({
        mid: this.mid,
        lower: Number(this.lower),
        upper: Number(this.upper),
        levels: this.levels,
        sizeHive: Number(this.sizeHive),
        spacing: this.spacing,
        skew: Number(this.skewPercent) / 100,
        sides: this.sides
      })
    },
    tradesForSimulation () {
      const cutoff = Date.now() - 24 * 60 * 60 * 1000
      return (this.trades || []).filter(trade => {
        const time = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(String(trade.date)) ? trade.date : trade.date + 'Z')
        return Number.isFinite(time) ? time >= cutoff : false
      })
    },
    recentRange () {
      const prices = this.tradesForSimulation.map(trade => Number(trade.price)).filter(price => price > 0)
      return prices.length ? { low: Math.min(...prices), high: Math.max(...prices) } : null
    },
    simulation () {
      return this.plan ? simulateGrid({ plan: this.plan, trades: this.tradesForSimulation }) : null
    },
    orders () {
      if (!this.plan) return []
      return this.plan.levels.map(level => {
        const plan = orderPlan({
          side: level.side,
          intent: level.side === 'buy' ? 'receive' : 'spend',
          amount: level.hive,
          limitPrice: level.price,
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
    replaceableOrders () {
      if (!this.plan) return []
      return (this.openOrders || []).filter(order => order.price >= this.plan.lower && order.price <= this.plan.upper)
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
    balanceError () {
      if (!this.loggedIn) return 'Log in to place a grid.'
      if (!this.plan || !this.orders.length) return ''
      if (this.plan.requiredHbd > this.balanceHbd + this.freedHbd + 1e-9) {
        return 'Not enough HBD for the buys. This grid needs ' + formatAmount(this.plan.requiredHbd) + ' HBD.'
      }
      if (this.plan.requiredHive > this.balanceHive + this.freedHive + 1e-9) {
        return 'Not enough HIVE for the sells. This grid needs ' + formatAmount(this.plan.requiredHive) + ' HIVE.'
      }
      return ''
    },
    canSubmit () {
      return this.loggedIn && this.orders.length > 0 && !this.balanceError
    },
    simulationLabel () {
      return this.tradesForSimulation.length
        ? this.tradesForSimulation.length + ' trades in the last 24h'
        : 'not enough recent trades'
    }
  },
  watch: {
    mid () {
      if (!this.lower || !this.upper) this.resetRange()
      if (!this.sizeTouched) this.applyDefaultSize()
    },
    lower () {
      if (!this.sizeTouched) this.applyDefaultSize()
    },
    upper () {
      if (!this.sizeTouched) this.applyDefaultSize()
    },
    levels () {
      if (!this.sizeTouched) this.applyDefaultSize()
    },
    account: {
      deep: true,
      handler () {
        this.autoSides()
        if (!this.rangeTouched) this.resetRange()
        if (!this.sizeTouched) this.applyDefaultSize()
      }
    },
    trades () {
      if (!this.rangeTouched) this.resetRange()
    },
    sides () {
      if (!this.rangeTouched) this.resetRange()
      if (!this.sizeTouched) this.applyDefaultSize()
    }
  },
  mounted () {
    this.autoSides()
    this.resetRange()
    this.applyDefaultSize()
  },
  methods: {
    formatAmount,
    formatPrice,
    resetRange () {
      if (!(this.mid > 0)) return
      if (this.sides === 'buy') {
        this.lower = String(roundAmount(this.mid * 0.96, 6))
        this.upper = String(roundAmount(this.mid * 0.995, 6))
        return
      }
      if (this.sides === 'sell') {
        this.lower = String(roundAmount(this.mid * 1.005, 6))
        this.upper = String(roundAmount(this.mid * 1.04, 6))
        return
      }
      const range = this.recentRange
      if (range && range.high > range.low) {
        const low = Math.max(range.low, this.mid * 0.9)
        const high = Math.min(range.high, this.mid * 1.1)
        if (high > low) {
          this.lower = String(roundAmount(low, 6))
          this.upper = String(roundAmount(high, 6))
          return
        }
      }
      this.lower = String(roundAmount(this.mid * 0.97, 6))
      this.upper = String(roundAmount(this.mid * 1.03, 6))
    },
    autoSides () {
      if (this.sidesTouched) return
      if (this.balanceHive <= 0 && this.balanceHbd > 0) this.sides = 'buy'
      else if (this.balanceHbd <= 0 && this.balanceHive > 0) this.sides = 'sell'
      else this.sides = 'both'
    },
    applyDefaultSize () {
      if (this.sizeTouched) return
      const provisional = gridPlan({
        mid: this.mid,
        lower: Number(this.lower),
        upper: Number(this.upper),
        levels: this.levels,
        sizeHive: 1,
        spacing: this.spacing,
        sides: this.sides
      })
      const buyCount = Math.max(1, provisional?.buys.length || Math.floor(this.levels / 2))
      const sellCount = Math.max(1, provisional?.sells.length || this.levels - buyCount)
      const reference = this.mid || (Number(this.lower) + Number(this.upper)) / 2
      const caps = []
      if (this.sides !== 'sell' && this.balanceHbd > 0 && reference > 0) {
        caps.push(this.balanceHbd / (buyCount * reference))
      }
      if (this.sides !== 'buy' && this.balanceHive > 0) {
        caps.push(this.balanceHive / sellCount)
      }
      const size = caps.length ? Math.min(...caps) : 100
      this.sizeHive = String(Math.max(0.001, Math.min(Math.floor(size * 995) / 1000, 10000)))
    },
    onSides (event) {
      this.sides = event.target.value
      this.sidesTouched = true
      this.rangeTouched = false
      this.resetRange()
      if (!this.sizeTouched) this.applyDefaultSize()
    },
    onNumber (field, event) {
      this[field] = sanitizeDecimal(event.target.value)
      if (field === 'sizeHive') this.sizeTouched = true
      if (field === 'lower' || field === 'upper') this.rangeTouched = true
    },
    onLevels (event) {
      const value = Math.round(Number(event.target.value))
      this.levels = Math.max(2, Math.min(20, Number.isFinite(value) ? value : 2))
    },
    submit () {
      if (!this.canSubmit) return
      this.$emit('submit', {
        kind: 'batch',
        label: 'grid',
        orders: this.orders,
        cancels: this.cancelIds
      })
    }
  }
}
</script>

<style scoped>
.grid-builder {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.grid-builder__intro {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.grid-builder__intro strong {
  display: block;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.grid-builder__reset {
  flex: none;
  padding: 0.15rem 0.4rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.grid-builder__fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
}

.grid-builder__fields select {
  width: 100%;
  padding: 0.32rem 0.45rem;
  border: 1px solid var(--c-field-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-xs);
}

.grid-builder__summary {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem 0.7rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.grid-builder__summary strong {
  color: var(--c-text-soft);
}

.grid-builder__preview {
  max-height: 190px;
  overflow-y: auto;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}

.grid-builder__preview table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.grid-builder__preview th {
  position: sticky;
  top: 0;
  padding: 0.22rem 0.35rem;
  background: var(--c-card);
  color: var(--c-text-faint);
  font-weight: 500;
  text-align: right;
  text-transform: uppercase;
}

.grid-builder__preview th:first-child,
.grid-builder__preview td:first-child {
  text-align: left;
}

.grid-builder__preview td {
  padding: 0.2rem 0.35rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-soft);
  text-align: right;
}

.grid-builder__preview td.is-buy {
  color: var(--c-positive);
  font-weight: 600;
}

.grid-builder__preview td.is-sell {
  color: var(--c-negative);
  font-weight: 600;
}

.grid-builder__simulation {
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-link) 5%, transparent);
}

.grid-builder__simulation-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
}

.grid-builder__simulation-head span {
  color: var(--c-text-faint);
}

.grid-builder__simulation p {
  margin: 0.25rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.grid-builder__simulation strong {
  color: var(--c-text-soft);
}

.grid-builder__simulation .is-good {
  color: var(--c-positive);
}

.grid-builder__simulation .is-bad {
  color: var(--c-negative);
}

.grid-builder__replace {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.grid-builder__replace input {
  accent-color: var(--c-primary);
}

.grid-builder__replace-hint {
  margin: 0;
  padding: 0.3rem 0.4rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 30%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.grid-builder__error {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>
