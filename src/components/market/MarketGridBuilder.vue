<template>
  <div class="grid-builder">
    <div class="grid-builder__intro">
      <div>
        <strong>{{ $t('marketGridBuilder.title') }}</strong>
        <span>{{ $t('marketGridBuilder.intro') }}</span>
      </div>
      <button type="button" class="grid-builder__reset" @click="resetRange">{{ $t('marketGridBuilder.useCurrentMid') }}</button>
    </div>

    <div class="grid-builder__fields">
      <label class="ticket__compact">
        <span>{{ $t('marketGridBuilder.lowerPrice') }}</span>
        <input :value="lower" type="text" inputmode="decimal" @input="onNumber('lower', $event)">
      </label>
      <label class="ticket__compact">
        <span>{{ $t('marketGridBuilder.upperPrice') }}</span>
        <input :value="upper" type="text" inputmode="decimal" @input="onNumber('upper', $event)">
      </label>
      <label class="ticket__compact">
        <span>{{ $t('marketGridBuilder.levels') }}</span>
        <input :value="levels" type="number" min="2" max="20" step="1" @input="onLevels">
      </label>
      <label class="ticket__compact">
        <span>{{ $t('marketGridBuilder.hivePerLevel') }}</span>
        <input :value="sizeHive" type="text" inputmode="decimal" @input="onNumber('sizeHive', $event)">
      </label>
      <label class="ticket__compact">
        <span>{{ $t('marketGridBuilder.spacing') }}</span>
        <select :value="spacing" @change="spacing = $event.target.value">
          <option value="arithmetic">{{ $t('marketGridBuilder.spacingArithmetic') }}</option>
          <option value="geometric">{{ $t('marketGridBuilder.spacingGeometric') }}</option>
        </select>
      </label>
      <label class="ticket__compact">
        <span>{{ $t('marketGridBuilder.sides') }}</span>
        <select :value="sides" @change="onSides">
          <option value="both">{{ $t('marketGridBuilder.sideBoth') }}</option>
          <option value="buy">{{ $t('marketGridBuilder.sideBuy') }}</option>
          <option value="sell">{{ $t('marketGridBuilder.sideSell') }}</option>
        </select>
      </label>
      <label class="ticket__compact">
        <span>{{ $t('marketGridBuilder.inventorySkew') }}</span>
        <input :value="skewPercent" type="text" inputmode="decimal" @input="onNumber('skewPercent', $event)">
      </label>
    </div>

    <div v-if="plan" class="grid-builder__summary">
      <span><strong>{{ plan.levels.length }}</strong> {{ $t('marketGridBuilder.levelUnit', { count: plan.levels.length }) }}</span>
      <span><strong>{{ formatAmount(plan.requiredHbd) }}</strong> {{ $t('marketGridBuilder.hbdNeeded') }}</span>
      <span><strong>{{ formatAmount(plan.requiredHive) }}</strong> {{ $t('marketGridBuilder.hiveNeeded') }}</span>
      <span><strong>{{ formatAmount(plan.profitPerCycle) }}</strong> {{ $t('marketGridBuilder.hbdPerCycle') }}</span>
    </div>

    <div v-if="plan" class="grid-builder__preview">
      <table>
        <caption class="sr-only">{{ $t('marketGridBuilder.tableCaption') }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ $t('marketGridBuilder.colSide') }}</th>
            <th scope="col">{{ $t('marketGridBuilder.colPrice') }}</th>
            <th scope="col">HIVE</th>
            <th scope="col">HBD</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="level in plan.levels" :key="level.side + level.price">
            <td :class="level.side === 'buy' ? 'is-buy' : 'is-sell'">{{ level.side === 'buy' ? $t('marketGridBuilder.buy') : $t('marketGridBuilder.sell') }}</td>
            <td>{{ formatPrice(level.price) }}</td>
            <td>{{ formatAmount(level.hive) }}</td>
            <td>{{ formatAmount(level.hbd) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="simulation" class="grid-builder__simulation">
      <div class="grid-builder__simulation-head">
        <strong>{{ $t('marketGridBuilder.recentSimulation') }}</strong>
        <span>{{ simulationLabel }}</span>
      </div>
      <p>
        {{ $t('marketGridBuilder.simFills', { count: simulation.fills }) }} · {{ $t('marketGridBuilder.simCycles', { count: simulation.cycles }) }} ·
        <span :class="simulation.profitHbd >= 0 ? 'is-good' : 'is-bad'">{{ formatAmount(simulation.profitHbd) }} HBD</span>
        {{ $t('marketGridBuilder.simNet') }} <strong>{{ formatAmount(simulation.inventoryHive) }}</strong>
        {{ $t('marketGridBuilder.simInventoryNote') }}
      </p>
    </div>

    <div class="grid-builder__paper">
      <div class="grid-builder__paper-head">
        <strong>{{ $t('marketGridBuilder.paperTrading') }}</strong>
        <button v-if="paper" type="button" @click="resetPaper">{{ $t('marketGridBuilder.reset') }}</button>
      </div>
      <div v-if="!paper" class="grid-builder__paper-start">
        <label class="ticket__compact">
          <span>{{ $t('marketGridBuilder.paperHbd') }}</span>
          <input v-model="paperHbd" type="text" inputmode="decimal">
        </label>
        <label class="ticket__compact">
          <span>{{ $t('marketGridBuilder.paperHive') }}</span>
          <input v-model="paperHive" type="text" inputmode="decimal">
        </label>
        <q-btn no-caps outline color="primary" :label="$t('marketGridBuilder.startPaper')" :disable="!plan" @click="startPaper" />
      </div>
      <div v-else class="grid-builder__paper-stats">
        <div><span>{{ $t('marketGridBuilder.equity') }}</span><strong>{{ formatAmount(paperMetrics.equity) }} HBD</strong></div>
        <div>
          <span>{{ $t('marketGridBuilder.pnl') }}</span>
          <strong :class="paperMetrics.pnl >= 0 ? 'is-good' : 'is-bad'">
            {{ paperMetrics.pnl >= 0 ? '+' : '' }}{{ formatAmount(paperMetrics.pnl) }} HBD
            <template v-if="paperMetrics.pnlPercent !== null">({{ paperMetrics.pnlPercent.toFixed(2) }}%)</template>
          </strong>
        </div>
        <div><span>{{ $t('marketGridBuilder.cash') }}</span><strong>{{ formatAmount(paperMetrics.cashHbd) }} HBD</strong></div>
        <div><span>{{ $t('marketGridBuilder.inventory') }}</span><strong>{{ formatAmount(paperMetrics.inventoryHive) }} HIVE</strong></div>
        <div><span>{{ $t('marketGridBuilder.fills') }}</span><strong>{{ $t('marketGridBuilder.fillsSummary', { fills: paperMetrics.fills, buys: paperMetrics.buys, sells: paperMetrics.sells }) }}</strong></div>
      </div>
      <p v-if="paperError" class="grid-builder__error">{{ paperError }}</p>
      <p class="grid-builder__paper-note">{{ $t('marketGridBuilder.paperNote') }}</p>
    </div>

    <market-expiry-picker v-model="expirySeconds" />

    <label v-if="replaceableOrders.length" class="grid-builder__replace">
      <input v-model="replaceOpen" type="checkbox">
      <span>{{ $t('marketGridBuilder.replaceOpen', { count: replaceableOrders.length }) }}</span>
    </label>
    <p v-if="replaceOpen" class="grid-builder__replace-hint">
      {{ $t('marketGridBuilder.replaceHint', { count: replaceableOrders.length }) }}
    </p>

    <p v-if="balanceError" class="grid-builder__error">{{ balanceError }}</p>

    <q-btn
      no-caps
      unelevated
      class="ticket__submit"
      color="primary"
      text-color="black"
      :disable="!canSubmit"
      :label="orders.length ? $t('marketGridBuilder.reviewOrders', { count: orders.length }) : $t('marketGridBuilder.setValidRange')"
      @click="submit"
    />

    <div class="grid-builder__loop">
      <div class="grid-builder__loop-head">
        <strong>{{ $t('marketGridBuilder.requoteLoop') }}</strong>
        <button type="button" :disabled="!plan" @click="armed ? disarmLoop() : armLoop()">
          {{ armed ? $t('marketGridBuilder.disarm') : $t('marketGridBuilder.armLoop') }}
        </button>
      </div>
      <p class="grid-builder__loop-status">{{ loopStatus }}</p>
      <ul v-if="loopLog.length" class="grid-builder__loop-log">
        <li v-for="(entry, index) in loopLog" :key="entry.time + '-' + index">{{ formatLogTime(entry.time) }} · {{ entry.text }}</li>
      </ul>
      <p class="grid-builder__loop-note">{{ $t('marketGridBuilder.loopNote') }}</p>
    </div>
  </div>
</template>

<script>
import {
  formatAmount,
  formatPrice,
  gridPlan,
  orderPlan,
  paperGridMetrics,
  paperGridStart,
  paperGridStep,
  parseAssetAmount,
  roundAmount,
  sanitizeDecimal,
  simulateGrid
} from 'src/services/market/market'
import { formatDate, t } from 'src/i18n'
import { browserStorage, readStoredJson, storageRemove, storageSetJson } from 'src/utils/storage'
import MarketExpiryPicker from 'components/market/MarketExpiryPicker.vue'

export default {
  name: 'MarketGridBuilder',
  components: { MarketExpiryPicker },
  props: {
    stats: { type: Object, default: () => ({}) },
    book: { type: Object, default: () => ({ asks: [], bids: [] }) },
    account: { type: Object, default: null },
    accountName: { type: String, default: '' },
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
      replaceOpen: false,
      paper: null,
      paperHbd: '',
      paperHive: '',
      paperError: '',
      armed: false,
      loopPlan: null,
      loopSeeded: false,
      loopPaused: '',
      seenOpen: {},
      pendingRequeues: {},
      requoted: 0,
      requoteTimes: [],
      loopLog: []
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
      if (!this.loggedIn) return t('marketGridBuilder.loginToGrid')
      if (!this.plan || !this.orders.length) return ''
      if (this.plan.requiredHbd > this.balanceHbd + this.freedHbd + 1e-9) {
        return t('marketGridBuilder.notEnoughHbd', { amount: formatAmount(this.plan.requiredHbd) })
      }
      if (this.plan.requiredHive > this.balanceHive + this.freedHive + 1e-9) {
        return t('marketGridBuilder.notEnoughHive', { amount: formatAmount(this.plan.requiredHive) })
      }
      return ''
    },
    canSubmit () {
      return this.loggedIn && this.orders.length > 0 && !this.balanceError
    },
    simulationLabel () {
      return this.tradesForSimulation.length
        ? t('marketGridBuilder.simTrades24h', { count: this.tradesForSimulation.length })
        : t('marketGridBuilder.simNotEnough')
    },
    paperMetrics () {
      return this.paper ? paperGridMetrics(this.paper, this.mid) : null
    },
    paperKey () {
      return 'hive.market.paperGrid.v1:' + (this.accountName || 'guest')
    },
    loopKey () {
      return 'hive.market.gridLoop.v1:' + (this.accountName || 'guest')
    },
    loopStatus () {
      if (this.loopPaused) return this.loopPaused
      if (!this.armed) return t('marketGridBuilder.loopDisarmed')
      if (!this.loopPlan) return t('marketGridBuilder.loopArmToTrack')
      if (!this.loopSeeded) return t('marketGridBuilder.loopArmedWaiting')
      return t('marketGridBuilder.loopArmedStatus', { rungs: this.loopPlan.levels.length, requoted: this.requoted })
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
      this.stepPaper()
    },
    openOrders: {
      deep: true,
      handler () { this.handleOpenOrders() }
    },
    accountName () {
      this.paper = null
      this.armed = false
      this.loopPlan = null
      this.loopSeeded = false
      this.loopPaused = ''
      this.seenOpen = {}
      this.pendingRequeues = {}
      this.requoted = 0
      this.loopLog = []
      this.loadPaper()
      this.loadLoop()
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
    this.paperHbd = String(this.balanceHbd || 1000)
    this.paperHive = String(this.balanceHive || 1000)
    this.loadPaper()
    this.loadLoop()
    if (this.armed) this.$nextTick(() => this.handleOpenOrders())
  },
  methods: {
    formatAmount,
    formatPrice,
    loadPaper () {
      const saved = readStoredJson(browserStorage(), this.paperKey)
      if (saved && saved.account === this.accountName && saved.plan) this.paper = saved
    },
    persistPaper () {
      const store = browserStorage()
      if (!store) return
      if (this.paper) storageSetJson(store, this.paperKey, { ...this.paper, account: this.accountName })
      else storageRemove(store, this.paperKey)
    },
    startPaper () {
      if (!this.plan) return
      const hbd = Number(this.paperHbd)
      const hive = Number(this.paperHive)
      if (!(hbd >= 0) || !(hive >= 0)) {
        this.paperError = t('marketGridBuilder.paperError')
        return
      }
      this.paperError = ''
      this.paper = paperGridStart({ plan: this.plan, hbd, hive, mid: this.mid, now: Date.now() })
      this.persistPaper()
    },
    resetPaper () {
      this.paper = null
      this.paperError = ''
      this.persistPaper()
    },
    stepPaper () {
      if (!this.paper) return
      const next = paperGridStep(this.paper, this.trades)
      if (next && next.lastTradeTs !== this.paper.lastTradeTs) {
        this.paper = next
        this.persistPaper()
      }
    },
    loadLoop () {
      const saved = readStoredJson(browserStorage(), this.loopKey)
      if (saved && saved.account === this.accountName && saved.plan) {
        this.loopPlan = saved.plan
        this.armed = Boolean(saved.armed)
        this.requoted = Number(saved.requoted) || 0
        this.loopLog = Array.isArray(saved.log) ? saved.log : []
        this.loopPaused = saved.paused || ''
        this.loopSeeded = false
        this.seenOpen = {}
      }
    },
    persistLoop () {
      const store = browserStorage()
      if (!store) return
      if (!this.loopPlan) {
        storageRemove(store, this.loopKey)
        return
      }
      storageSetJson(store, this.loopKey, {
        account: this.accountName,
        plan: this.loopPlan,
        armed: this.armed,
        requoted: this.requoted,
        paused: this.loopPaused,
        log: this.loopLog.slice(0, 8)
      })
    },
    armLoop () {
      if (!this.plan) return
      if (!this.loopPlan || JSON.stringify(this.loopPlan.levels) !== JSON.stringify(this.plan.levels)) {
        this.loopPlan = JSON.parse(JSON.stringify(this.plan))
      }
      this.armed = true
      this.loopPaused = ''
      this.loopSeeded = false
      this.seenOpen = {}
      this.requoteTimes = []
      this.persistLoop()
      this.$nextTick(() => this.handleOpenOrders())
    },
    disarmLoop () {
      this.armed = false
      this.loopPaused = ''
      this.persistLoop()
    },
    levelKey (level) {
      return level.side + '|' + Number(level.price).toFixed(6)
    },
    matchingLevel (order) {
      if (!this.loopPlan) return null
      return this.loopPlan.levels.find(level =>
        level.side === order.side && Math.abs(Number(level.price) - Number(order.price)) < 1e-5
      ) || null
    },
    handleOpenOrders () {
      if (!this.armed || !this.loopPlan) return
      const current = new Map()
      for (const order of this.openOrders || []) {
        const level = this.matchingLevel(order)
        if (level) current.set(this.levelKey(level), order)
      }
      if (!this.loopSeeded) {
        if (!current.size) return
        this.seenOpen = Object.fromEntries([...current.keys()].map(key => [key, true]))
        this.loopSeeded = true
        return
      }
      const disappeared = Object.keys(this.seenOpen).filter(key => !current.has(key))
      for (const key of current.keys()) delete this.pendingRequeues[key]
      this.seenOpen = Object.fromEntries([...current.keys()].map(key => [key, true]))

      if (!disappeared.length) return
      if (disappeared.length >= 3 && disappeared.length > Math.floor(this.loopPlan.levels.length / 2)) {
        this.armed = false
        this.loopPaused = t('marketGridBuilder.loopPausedVanished')
        this.persistLoop()
        return
      }
      for (const key of disappeared) {
        if (this.pendingRequeues[key]) continue
        const level = this.loopPlan.levels.find(item => this.levelKey(item) === key)
        if (level) this.queueRequote(level, key)
      }
      this.persistLoop()
    },
    queueRequote (level, key) {
      const now = Date.now()
      this.requoteTimes = this.requoteTimes.filter(time => now - time < 60000)
      if (this.requoteTimes.length >= 5) {
        this.armed = false
        this.loopPaused = t('marketGridBuilder.loopPausedRate')
        this.persistLoop()
        return
      }
      if (level.side === 'buy' && level.price >= this.mid - 1e-9) {
        this.logLoop(t('marketGridBuilder.logSkippedMovedBuy', { price: formatPrice(level.price) }))
        return
      }
      if (level.side === 'sell' && level.price <= this.mid + 1e-9) {
        this.logLoop(t('marketGridBuilder.logSkippedMovedSell', { price: formatPrice(level.price) }))
        return
      }
      if (level.side === 'buy' && level.price * level.hive > this.balanceHbd + 1e-9) {
        this.logLoop(t('marketGridBuilder.logSkippedHbd', { price: formatPrice(level.price) }))
        return
      }
      if (level.side === 'sell' && level.hive > this.balanceHive + 1e-9) {
        this.logLoop(t('marketGridBuilder.logSkippedHive', { price: formatPrice(level.price) }))
        return
      }
      const plan = orderPlan({
        side: level.side,
        intent: level.side === 'buy' ? 'receive' : 'spend',
        amount: level.hive,
        limitPrice: level.price,
        book: this.book,
        slippageBps: 0
      })
      if (!plan) return
      this.pendingRequeues = { ...this.pendingRequeues, [key]: true }
      this.requoteTimes.push(now)
      this.requoted += 1
      this.logLoop(level.side === 'buy'
        ? t('marketGridBuilder.logQueuedBuy', { amount: formatAmount(level.hive), price: formatPrice(level.price) })
        : t('marketGridBuilder.logQueuedSell', { amount: formatAmount(level.hive), price: formatPrice(level.price) }))
      setTimeout(() => {
        this.$emit('submit', {
          kind: 'batch',
          label: t('marketGridBuilder.batchLabelRequote'),
          orders: [{
            side: plan.side,
            amountToSell: plan.amountToSell,
            minToReceive: plan.minToReceive,
            fillOrKill: false,
            expirySeconds: this.expirySeconds
          }],
          cancels: []
        })
      }, 900)
      setTimeout(() => {
        const pending = { ...this.pendingRequeues }
        delete pending[key]
        this.pendingRequeues = pending
      }, 30000)
    },
    logLoop (text) {
      this.loopLog = [{ time: Date.now(), text }, ...this.loopLog].slice(0, 8)
    },
    formatLogTime (time) {
      return formatDate(time, { hour: '2-digit', minute: '2-digit' })
    },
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
      if (this.armed) {
        this.loopPlan = JSON.parse(JSON.stringify(this.plan))
        this.loopSeeded = false
        this.seenOpen = {}
        this.persistLoop()
      }
      this.$emit('submit', {
        kind: 'batch',
        label: t('marketGridBuilder.batchLabelGrid'),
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

.grid-builder__paper {
  padding: 0.45rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}

.grid-builder__paper-head,
.grid-builder__loop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  color: var(--c-text);
  font-size: var(--fs-2xs);
}

.grid-builder__paper-head button,
.grid-builder__loop-head button {
  padding: 0.15rem 0.4rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.grid-builder__paper-head button:hover,
.grid-builder__loop-head button:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--c-link) 50%, transparent);
  color: var(--c-text);
}

.grid-builder__loop-head button:disabled {
  opacity: 0.4;
  cursor: default;
}

.grid-builder__paper-start {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem;
  margin-top: 0.4rem;
}

.grid-builder__paper-start :deep(.q-btn) {
  grid-column: 1 / -1;
}

.grid-builder__paper-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.25rem 0.5rem;
  margin-top: 0.35rem;
  font-variant-numeric: tabular-nums;
}

.grid-builder__paper-stats div {
  display: flex;
  flex-direction: column;
  gap: 0.02rem;
}

.grid-builder__paper-stats span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.grid-builder__paper-stats strong {
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.grid-builder__paper-stats .is-good {
  color: var(--c-positive);
}

.grid-builder__paper-stats .is-bad {
  color: var(--c-negative);
}

.grid-builder__paper-note,
.grid-builder__loop-note {
  margin: 0.35rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.grid-builder__loop {
  padding-top: 0.45rem;
  border-top: 1px solid var(--border-subtle);
}

.grid-builder__loop-status {
  margin: 0.3rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.grid-builder__loop-log {
  margin: 0.35rem 0 0;
  padding: 0;
  list-style: none;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.grid-builder__loop-log li {
  padding: 0.15rem 0;
  border-top: 1px solid var(--border-subtle);
}

.grid-builder__error {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>
