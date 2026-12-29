<template>
  <div class="internal-market">
    <q-card flat bordered class="home-card market-ticker">
      <div class="market-ticker__main">
        <div class="market-ticker__pair">
          <div class="home-eyebrow">
            <span class="home-live-dot" :class="{ 'is-live': !loading && hasData }" aria-hidden="true"></span>
            Live market
          </div>
          <div class="market-ticker__pair-name">
            <q-icon name="img:/statics/hive.svg" size="20px" aria-hidden="true" />
            <span>HIVE / HBD</span>
          </div>
          <span class="market-ticker__pair-note">HBD per HIVE</span>
        </div>

        <div class="market-ticker__stat">
          <span class="market-ticker__label">Last price</span>
          <span class="market-ticker__value">{{ formatPrice(stats.latest) }}</span>
          <span class="market-ticker__sub" :class="changeClass">{{ changeLabel }}</span>
        </div>

        <div class="market-ticker__stat">
          <span class="market-ticker__label">Best bid / ask</span>
          <span class="market-ticker__value market-ticker__value--small">
            {{ formatPrice(stats.bestBid) }} / {{ formatPrice(stats.bestAsk) }}
          </span>
          <span class="market-ticker__sub">Spread {{ spreadLabel }}</span>
        </div>

        <div class="market-ticker__stat">
          <span class="market-ticker__label">{{ fairSourceLabel }}</span>
          <span class="market-ticker__value market-ticker__value--small">{{ fair ? formatPrice(fair.price) : '—' }}</span>
          <span class="market-ticker__sub" :class="fairClass">{{ fairPremiumLabel }}</span>
        </div>

        <div class="market-ticker__stat">
          <span class="market-ticker__label">24h volume</span>
          <span class="market-ticker__value market-ticker__value--small">{{ formatVolume(stats.hiveVolume) }} HIVE</span>
          <span class="market-ticker__sub">{{ formatVolume(stats.hbdVolume) }} HBD</span>
        </div>
      </div>

      <div class="market-ticker__meta">
        <span>
          <q-icon name="schedule" size="13px" aria-hidden="true" />
          {{ updatedLabel }}
        </span>
        <market-price-alert ref="priceAlert" :latest="stats.latest" :book="book" :stats="stats" @trigger="onAlert" />
        <q-btn
          flat
          dense
          round
          icon="refresh"
          aria-label="Refresh internal market data"
          title="Refresh internal market data"
          :loading="loading || refreshing"
          @click="loadMarketData()"
        />
      </div>
    </q-card>

    <div v-if="loadError && hasData" class="market-warning" role="status">
      <q-icon name="warning" size="15px" aria-hidden="true" />
      {{ loadError }}
      <q-btn flat dense no-caps color="primary" label="Retry" @click="loadMarketData()" />
    </div>

    <q-card v-if="loadError && !hasData" flat bordered class="net-state net-state--error">
      <q-icon name="error_outline" size="2em" aria-hidden="true" />
      <div>{{ loadError }}</div>
      <q-btn flat dense no-caps color="primary" icon="refresh" label="Retry" @click="loadMarketData()" />
    </q-card>

    <div v-else class="market-layout">
      <div class="market-main">
        <div class="market-chart-grid">
          <market-price-chart :trades="trades" :stats="stats" :loading="loading" />
          <market-pulse :trades="trades" :book="book" :stats="stats" :loading="loading" />
        </div>

        <market-depth-chart :book="book" :stats="stats" :loading="loading" @select="onBookSelect" />

        <market-dca-planner @prefill="prefillDcaPlan" />

        <div class="market-data-grid">
          <market-order-book
            :asks="book.asks"
            :bids="book.bids"
            :spread="stats.spread"
            :spread-percent="stats.spreadPercent"
            :mid="stats.mid"
            :range="range"
            :open-orders="openOrders"
            :stack-mode="stackMode"
            :loading="loading"
            @select="onBookSelect"
          />
          <market-trades :trades="trades" :loading="loading" />
        </div>

        <market-inventory
          :account="account"
          :open-orders="openOrders"
          :stats="stats"
          :loading="loading || accountLoading || ordersLoading"
        />

        <div v-if="accountWarning" class="market-warning" role="status">
          <q-icon name="warning" size="15px" aria-hidden="true" />
          {{ accountWarning }}
          <q-btn flat dense no-caps color="primary" label="Retry" @click="refreshAccount()" />
        </div>

        <market-open-orders
          :orders="openOrders"
          :stats="stats"
          :loading="ordersLoading"
          :logged-in="Boolean(loggedInUser)"
          :cancelling-id="cancellingId"
          :cancelling-all="cancellingAll"
          @cancel="cancelOrder"
          @cancel-all="cancelOrders"
        />

        <q-card flat bordered class="home-card home-panel market-info">
          <details class="market-info__details">
            <summary>How the Hive exchange works</summary>
            <div class="market-info__body">
              <ul class="market-info__list">
                <li>HIVE and HBD trade natively on-chain. There is no trading fee, no deposit step and no intermediary.</li>
                <li>Every trade is a limit order. The “Get it now” ticket walks the book, caps the price and sets all-or-nothing by default.</li>
                <li>The book can be thin. Large orders may fill through arbitrage against external exchanges rather than resting orders.</li>
                <li>Creating or cancelling an order uses the active key. Actions queue for review before broadcast.</li>
                <li>External fair value combines the HIVE/USD quote with the HBD/USD quote. When that quote is unavailable it falls back to the on-chain median price. It is a reference, not a promise.</li>
              </ul>
              <p class="market-info__links">
                <router-link to="/markets">Price charts and HBD tools</router-link>
                <router-link to="/markets#price-alerts">Price alert center</router-link>
                <a href="#dca-planner">DCA reminder planner</a>
                <router-link to="/hbdstabilizer">HBD stabilizer</router-link>
                <a href="https://wallet.hive.blog/market" target="_blank" rel="noopener noreferrer">Original market interface</a>
              </p>
            </div>
          </details>
        </q-card>
      </div>

      <aside class="market-side" aria-label="Order form and balances">
        <div v-if="accountWarning" class="market-warning market-warning--side" role="status">
          <q-icon name="warning" size="15px" aria-hidden="true" />
          {{ accountWarning }}
          <q-btn flat dense no-caps color="primary" label="Retry" @click="refreshAccount()" />
        </div>

        <market-trade-panel
          ref="tradePanel"
          :logged-in="Boolean(loggedInUser)"
          :account-name="loggedInUser"
          :account="account"
          :stats="stats"
          :book="book"
          :trades="trades"
          :fair="fair"
          :median-fair="medianFair"
          :open-orders="openOrders"
          :loading="loading"
          @submit="queueOrders"
          @refresh="refreshAccount"
          @stack-mode="stackMode = $event"
        />
      </aside>
    </div>

    <div class="market-mobile-bar" role="group" aria-label="Quick trade">
      <button type="button" class="market-mobile-bar__btn is-buy" @click="openTicket('buy')">
        <q-icon name="trending_up" size="17px" aria-hidden="true" />
        Get HIVE
      </button>
      <button type="button" class="market-mobile-bar__btn is-sell" @click="openTicket('sell')">
        <q-icon name="trending_down" size="17px" aria-hidden="true" />
        Get HBD
      </button>
    </div>
  </div>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import VueTimers from 'src/mixins/timers.js'
import MarketDcaPlanner from 'components/market/MarketDcaPlanner.vue'
import MarketDepthChart from 'components/market/MarketDepthChart.vue'
import MarketInventory from 'components/market/MarketInventory.vue'
import MarketOpenOrders from 'components/market/MarketOpenOrders.vue'
import MarketOrderBook from 'components/market/MarketOrderBook.vue'
import MarketPriceAlert from 'components/market/MarketPriceAlert.vue'
import MarketPriceChart from 'components/market/MarketPriceChart.vue'
import MarketPulse from 'components/market/MarketPulse.vue'
import MarketTradePanel from 'components/market/MarketTradePanel.vue'
import MarketTrades from 'components/market/MarketTrades.vue'
import { getHivePricesSnapshot } from 'src/services/prices'
import {
  buildCancelOrder,
  buildLimitOrder,
  expiryLabel,
  externalFairPrice,
  formatPrice,
  formatSignedPercent,
  formatVolume,
  marketStats,
  medianHivePrice,
  normalizeOpenOrders,
  normalizeOrderBook,
  normalizeTrades,
  parseAssetAmount,
  premiumPercent,
  tradeRange
} from 'src/services/market/market'

const EMPTY_BOOK = { asks: [], bids: [] }
const MARKET_BOOK_LIMIT = 100
const MARKET_TRADES_LIMIT = 200
const MEDIAN_HISTORY_TTL = 60 * 1000

export default {
  name: 'internalMarket',
  components: {
    MarketDcaPlanner,
    MarketDepthChart,
    MarketInventory,
    MarketOpenOrders,
    MarketPriceChart,
    MarketPulse,
    MarketOrderBook,
    MarketPriceAlert,
    MarketTradePanel,
    MarketTrades
  },
  mixins: [VueTimers],
  props: {
    tradeEnabled: { type: Boolean, default: true }
  },
  data () {
    return {
      ticker: {},
      book: { ...EMPTY_BOOK },
      trades: [],
      openOrders: [],
      openOrdersError: '',
      accountError: '',
      prices: null,
      medianHistory: null,
      medianFetchedAt: 0,
      ordersLoading: false,
      accountLoading: false,
      loading: true,
      refreshing: false,
      loadError: '',
      lastUpdated: null,
      cancellingId: null,
      cancellingAll: false,
      stackMode: false,
      refreshingAccount: false,
      fastConfirmUntil: 0
    }
  },
  timers: {
    refreshMarket: { time: 10000, autostart: true, repeat: true, immediate: true },
    refreshBalances: { time: 15000, autostart: true, repeat: true },
    refreshOrders: { time: 20000, autostart: true, repeat: true },
    confirmBalances: { time: 1500, autostart: true, repeat: true }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    account () {
      return this.loggedInUser ? this.$hiveStore.accounts[this.loggedInUser] : null
    },
    stats () {
      return marketStats(this.ticker, this.book)
    },
    range () {
      return tradeRange(this.trades)
    },
    fair () {
      const hiveUsd = Number(this.prices?.hive?.usd)
      const hbdUsd = Number(this.prices?.hive_dollar?.usd) || 1
      const price = externalFairPrice({ hiveUsd, hbdUsd })
      if (!(price > 0)) return null
      return { price, hiveUsd, hbdUsd, source: this.prices?.source || 'coingecko' }
    },
    medianFair () {
      const value = medianHivePrice(this.medianHistory)
      return value > 0 ? value : null
    },
    fairSourceLabel () {
      return this.prices?.source === 'hive-median' ? 'On-chain median' : 'External fair value'
    },
    fairPremium () {
      return this.fair ? premiumPercent(this.stats.latest, this.fair.price) : null
    },
    fairPremiumLabel () {
      if (this.fairPremium === null) {
        return this.prices?.source === 'hive-median'
          ? 'On-chain median unavailable'
          : 'External quote unavailable'
      }
      const suffix = this.prices?.source === 'hive-median' ? ' vs median' : ' vs fair'
      return 'Internal ' + formatSignedPercent(this.fairPremium) + suffix
    },
    fairClass () {
      if (this.fairPremium === null) return 'is-flat'
      return Math.abs(this.fairPremium) >= 5 ? 'is-warning' : 'is-flat'
    },
    hasData () {
      return Boolean(this.stats.latest) || this.book.asks.length > 0 || this.book.bids.length > 0 || this.trades.length > 0
    },
    changeLabel () {
      return this.stats.change === null ? '—' : formatSignedPercent(this.stats.change)
    },
    changeClass () {
      if (this.stats.change === null) return 'is-flat'
      return this.stats.change > 0 ? 'is-up' : this.stats.change < 0 ? 'is-down' : 'is-flat'
    },
    spreadLabel () {
      if (this.stats.spread === null) return '—'
      if (this.stats.spreadPercent === null) return formatPrice(this.stats.spread)
      return formatPrice(this.stats.spread) + ' · ' + this.stats.spreadPercent.toFixed(2) + '%'
    },
    updatedLabel () {
      return this.lastUpdated ? dayjs.utc(this.lastUpdated).fromNow() : 'Not updated yet'
    },
    accountWarning () {
      return this.accountError || this.openOrdersError
    }
  },
  watch: {
    loggedInUser (value, previous) {
      if (value === previous) return
      this._ordersGeneration = (this._ordersGeneration || 0) + 1
      this._ordersInflight = null
      this._accountRequest = null
      this.ordersLoading = false
      this.accountLoading = false
      this.openOrders = []
      this.openOrdersError = ''
      this.accountError = ''
      this.refreshAccount()
    }
  },
  beforeUnmount () {
    this._marketGeneration = (this._marketGeneration || 0) + 1
    this._ordersGeneration = (this._ordersGeneration || 0) + 1
    this._ordersInflight = null
    this._accountRequest = null
    this.ordersLoading = false
    this.accountLoading = false
    for (const key of ['_refreshAccountTimer', '_cancelOrderTimer', '_cancelOrdersTimer']) {
      if (this[key]) clearTimeout(this[key])
    }
  },
  methods: {
    formatPrice,
    formatVolume,
    async loadMarketData ({ quiet = false } = {}) {
      if (this._marketLoadPromise) return this._marketLoadPromise
      const promise = this.performMarketLoad({ quiet }).finally(() => {
        if (this._marketLoadPromise === promise) this._marketLoadPromise = null
      })
      this._marketLoadPromise = promise
      return promise
    },
    async performMarketLoad ({ quiet = false } = {}) {
      const generation = (this._marketGeneration || 0) + 1
      this._marketGeneration = generation
      const current = () => this._marketGeneration === generation
      if (quiet) this.refreshing = true
      else this.loading = true
      this.loadError = ''

      const apply = (promise, onFulfilled) => Promise.resolve(promise).then(
        value => {
          if (current()) onFulfilled(value)
          return true
        },
        () => false
      )

      // Core market data renders as each RPC resolves. Prices and median are
      // applied separately so a slow external quote never blocks the page.
      const core = [
        apply(this.$hive.api.getTickerAsync(), value => {
          this.ticker = value || {}
        }),
        apply(this.$hive.api.getOrderBookAsync(MARKET_BOOK_LIMIT), value => {
          this.book = normalizeOrderBook(value)
        }),
        apply(this.$hive.api.getRecentTradesAsync(MARKET_TRADES_LIMIT), value => {
          this.trades = normalizeTrades(value)
            .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        })
      ]

      const background = []
      const medianTask = this.refreshMedianHistory(current)
      background.push(medianTask)
      background.push(this.refreshPrices(current, medianTask))

      if (!quiet) {
        if (this.loggedInUser) {
          if (!this.account) {
            background.push(this.fetchAccount({
              force: true,
              message: 'Account balances could not be loaded. Showing the latest available values.'
            }))
          }
          background.push(this.loadOpenOrders())
        } else {
          this.openOrders = []
          this.openOrdersError = ''
        }
      }

      const results = await Promise.all(core)
      if (current()) {
        if (results.some(ok => !ok)) {
          this.loadError = 'Some market data could not be loaded. Showing the latest available values.'
        } else {
          this.lastUpdated = Date.now()
        }
        this.$refs.priceAlert?.check(this.stats.latest)
        this.loading = false
        this.refreshing = false
      }
      await Promise.allSettled(background)
    },
    refreshMedianHistory (current) {
      if (this.medianHistory && Date.now() - this.medianFetchedAt < MEDIAN_HISTORY_TTL) {
        return Promise.resolve(this.medianHistory)
      }
      const request = Promise.resolve(this.$hive.api.getCurrentMedianHistoryPriceAsync())
      request.then(
        value => {
          if (!current()) return
          this.medianHistory = value
          this.medianFetchedAt = Date.now()
        },
        () => {}
      )
      return request
    },
    async refreshPrices (current, median) {
      try {
        const snapshot = await getHivePricesSnapshot({ median })
        if (!current()) return
        const value = snapshot?.value || snapshot
        if (!value) return
        this.prices = { ...value, source: snapshot?.source || value.source || 'coingecko' }
      } catch {
        // Keep the last usable quote; the ticker labels the missing source.
      }
    },
    async refreshMarket () {
      await this.loadMarketData({ quiet: true })
    },
    async refreshAccount () {
      if (!this.loggedInUser || this.refreshingAccount) return
      if (typeof document !== 'undefined' && document.hidden) return
      this.refreshingAccount = true
      try {
        await Promise.allSettled([
          this.fetchAccount({
            force: true,
            message: 'Account balances could not be refreshed. Showing the latest available values.'
          }),
          this.loadOpenOrders()
        ])
      } finally {
        this.refreshingAccount = false
      }
    },
    async refreshBalances () {
      if (!this.loggedInUser) return
      if (typeof document !== 'undefined' && document.hidden) return
      await this.fetchAccount({
        force: true,
        message: 'Account balances could not be refreshed. Showing the latest available values.'
      })
    },
    async refreshOrders () {
      if (!this.loggedInUser) return
      if (typeof document !== 'undefined' && document.hidden) return
      await this.loadOpenOrders()
    },
    async confirmBalances () {
      if (!this.loggedInUser || Date.now() > this.fastConfirmUntil) return
      await this.refreshBalances()
    },
    fetchAccount ({ force = true, message = 'Account balances could not be loaded. Showing the latest available values.' } = {}) {
      const user = this.loggedInUser
      if (!user) return Promise.resolve(true)
      if (this._accountRequest && this._accountRequest.user === user) return this._accountRequest.promise
      const entry = { user, promise: null }
      this._accountRequest = entry
      this.accountLoading = true
      entry.promise = (async () => {
        try {
          await this.$hiveStore.getAccount(user, { force, throwOnError: true })
          if (this.loggedInUser !== user) return false
          this.accountError = ''
          return true
        } catch {
          if (this.loggedInUser !== user) return false
          this.accountError = message
          return false
        } finally {
          if (this._accountRequest === entry) {
            this._accountRequest = null
            this.accountLoading = false
          }
        }
      })()
      return entry.promise
    },
    async loadOpenOrders () {
      const user = this.loggedInUser
      if (!user) {
        this._ordersGeneration = (this._ordersGeneration || 0) + 1
        this._ordersInflight = null
        this.ordersLoading = false
        this.openOrders = []
        this.openOrdersError = ''
        return
      }
      if (this._ordersInflight && this._ordersInflight.user === user) return this._ordersInflight.promise
      const generation = (this._ordersGeneration || 0) + 1
      this._ordersGeneration = generation
      this.ordersLoading = true
      const entry = { user, promise: null }
      this._ordersInflight = entry
      entry.promise = (async () => {
        try {
          const orders = normalizeOpenOrders(await this.$hive.api.getOpenOrdersAsync(user))
          if (this._ordersGeneration !== generation || this.loggedInUser !== user) return
          this.openOrders = orders
          this.openOrdersError = ''
        } catch {
          if (this._ordersGeneration !== generation || this.loggedInUser !== user) return
          this.openOrdersError = 'Open orders could not be loaded. Refresh before cancelling or replacing an order.'
        } finally {
          if (this._ordersInflight === entry) this._ordersInflight = null
          if (this._ordersGeneration === generation && this.loggedInUser === user) this.ordersLoading = false
        }
      })()
      return entry.promise
    },
    onBookSelect ({ price, side }) {
      this.$refs.tradePanel?.applyBookPrice({ price, side })
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        this.scrollToTicket()
      }
    },
    scrollToTicket () {
      this.$refs.tradePanel?.$el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    },
    openTicket (side) {
      this.$refs.tradePanel?.openTicket(side)
      this.$nextTick(() => this.scrollToTicket())
    },
    prefillDcaPlan (plan) {
      if (!plan) return
      this.$refs.tradePanel?.prefillPlan({ side: plan.side, amount: plan.amount })
      this.$nextTick(() => this.scrollToTicket())
      this.$q.notify({
        message: `Ticket prefilled from “${plan.name}”. Review it yourself — nothing is signed or broadcast until you submit it.`,
        caption: 'DCA reminder only',
        color: 'primary',
        textColor: 'black',
        icon: 'edit',
        position: 'top',
        timeout: 7000
      })
    },
    onAlert (alert) {
      this.$q.notify({
        message: alert.message || ('Price ' + (alert.direction === 'above' ? 'rose above ' : 'fell below ') + formatPrice(alert.price) + '.'),
        caption: 'Market alert',
        color: 'primary',
        textColor: 'black',
        icon: 'notifications_active',
        position: 'top',
        timeout: 8000
      })
    },
    queueOrders (payload) {
      if (!this.loggedInUser) {
        this.$q.notify({ message: 'Log in to place an order.', color: 'orange', icon: 'lock' })
        return
      }
      const orders = Array.isArray(payload?.orders) ? payload.orders : []
      const cancels = [...new Set(Array.isArray(payload?.cancels) ? payload.cancels : [])]
      if (!orders.length) return

      if (cancels.length && this.openOrdersError) {
        const known = id => this.openOrders.some(row => String(row.orderid) === String(id) || String(row.id) === String(id))
        if (cancels.some(id => !known(id))) {
          this.$q.notify({
            message: 'Open orders could not be loaded. Refresh your open orders before cancelling or replacing an order.',
            color: 'orange',
            icon: 'warning'
          })
          return
        }
      }

      const account = this.account || {}
      const available = {
        HBD: parseAssetAmount(account.hbd_balance),
        HIVE: parseAssetAmount(account.balance)
      }
      // A replace queues its cancels first, so the funds those orders hold are
      // available to the new orders in the same review.
      for (const id of cancels) {
        const order = this.openOrders.find(row => String(row.orderid) === String(id) || String(row.id) === String(id))
        if (!order) continue
        if (order.side === 'buy') available.HBD += Number(order.totalHbd) || 0
        else available.HIVE += Number(order.hiveAmount) || 0
      }
      const spend = { HBD: 0, HIVE: 0 }
      for (const order of orders) {
        spend[order.side === 'buy' ? 'HBD' : 'HIVE'] += Number(order.amountToSell) || 0
      }
      if (spend.HBD > available.HBD + 1e-9) {
        this.$q.notify({ message: 'Not enough HBD for this order.', color: 'orange', icon: 'warning' })
        return
      }
      if (spend.HIVE > available.HIVE + 1e-9) {
        this.$q.notify({ message: 'Not enough HIVE for this order.', color: 'orange', icon: 'warning' })
        return
      }

      const queued = orders.map(order => buildLimitOrder({
        owner: this.loggedInUser,
        side: order.side,
        amountToSell: order.amountToSell,
        minToReceive: order.minToReceive,
        fillOrKill: order.fillOrKill,
        expirySeconds: order.expirySeconds
      }))
      cancels.forEach(id => this.$hiveStore.addToQueue(buildCancelOrder(this.loggedInUser, id)))
      queued.forEach(op => this.$hiveStore.addToQueue(op))

      this.fastConfirmUntil = Date.now() + 30000
      this._refreshAccountTimer = setTimeout(() => { this.refreshAccount() }, 1200)
      if (payload.kind === 'single') this.$refs.tradePanel?.resetAmount()
      const noun = queued.length === 1 ? 'order' : 'orders'
      const prefix = cancels.length ? cancels.length + ' cancel' + (cancels.length === 1 ? '' : 's') + ' and ' : ''
      this.$q.notify({
        message: prefix + queued.length + ' ' + (payload.label || '') + ' ' + noun + ' queued. Review and broadcast with your active key.',
        caption: 'Expires ' + expiryLabel(orders[0].expirySeconds),
        color: 'orange',
        icon: 'schedule',
        position: 'top',
        timeout: 7000
      })
    },
    cancelOrder (orderid) {
      if (!this.loggedInUser) return
      this.cancellingId = orderid
      this.$hiveStore.addToQueue(buildCancelOrder(this.loggedInUser, orderid))
      this.$q.notify({
        message: 'Cancel queued. Review and broadcast it with your active key.',
        color: 'orange',
        icon: 'schedule',
        position: 'top'
      })
      this._cancelOrderTimer = setTimeout(() => { this.cancellingId = null }, 800)
    },
    cancelOrders (orderids) {
      if (!this.loggedInUser || !orderids?.length) return
      this.cancellingAll = true
      orderids.forEach(orderid => this.$hiveStore.addToQueue(buildCancelOrder(this.loggedInUser, orderid)))
      this.$q.notify({
        message: orderids.length + ' cancels queued. Review and broadcast them with your active key.',
        color: 'orange',
        icon: 'schedule',
        position: 'top'
      })
      this._cancelOrdersTimer = setTimeout(() => { this.cancellingAll = false }, 900)
    }
  }
}
</script>

<style scoped>
.internal-market {
  min-width: 0;
}

.market-ticker {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: 0.8rem 1rem;
}

.market-ticker__main {
  display: flex;
  align-items: stretch;
  gap: var(--space-5);
  flex-wrap: wrap;
  min-width: 0;
}

.market-ticker__pair {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.1rem;
  min-width: 145px;
}

.market-ticker__pair-name {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.2;
}

.market-ticker__pair-note {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.market-ticker__stat {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.05rem;
  min-width: 120px;
}

.market-ticker__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.market-ticker__value {
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.market-ticker__value--small {
  font-size: var(--fs-sm);
}

.market-ticker__sub {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.market-ticker__meta {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.market-ticker__meta span {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  white-space: nowrap;
}

.market-warning {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-top: var(--space-3);
  padding: 0.4rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.market-warning--side {
  margin: 0 0 var(--space-3);
}

.market-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 400px;
  align-items: start;
  gap: var(--space-4);
  margin-top: var(--space-4);
}

.market-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.market-chart-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(230px, 1fr);
  align-items: stretch;
  gap: var(--space-4);
  min-width: 0;
}

.market-data-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: start;
  gap: var(--space-4);
  min-width: 0;
}

.market-side {
  min-width: 0;
  position: sticky;
  top: 76px;
  max-height: calc(100vh - 92px);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

.market-info {
  overflow: hidden;
}

.market-info__details summary {
  padding: 0.75rem 1rem;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  font-weight: 600;
  cursor: pointer;
  list-style: none;
}

.market-info__details summary::-webkit-details-marker {
  display: none;
}

.market-info__details summary::after {
  content: '+';
  float: right;
  color: var(--c-text-faint);
  font-weight: 400;
}

.market-info__details[open] summary::after {
  content: '−';
}

.market-info__details summary:hover {
  color: var(--c-text);
}

.market-info__body {
  padding: 0 1rem 0.85rem;
}

.market-info__list {
  margin: 0;
  padding-left: 1.1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.market-info__list li + li {
  margin-top: 0.4rem;
}

.market-info__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1rem;
  margin: 0.8rem 0 0;
  font-size: var(--fs-xs);
  font-weight: 600;
}

.market-info__links a {
  color: var(--c-link);
  text-decoration: none;
}

.market-info__links a:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.is-up {
  color: var(--c-positive);
}

.is-down {
  color: var(--c-negative);
}

.is-flat {
  color: var(--c-text-subtle);
}

.is-warning {
  color: var(--c-warning);
}

.market-mobile-bar {
  display: none;
}

@media (max-width: 1199px) {
  .market-ticker__main {
    gap: var(--space-4);
  }

  .market-layout {
    grid-template-columns: minmax(0, 1fr) 360px;
  }
}

@media (max-width: 1023px) {
  .market-layout {
    display: flex;
    flex-direction: column;
  }

  .market-side {
    position: static;
    max-height: none;
    overflow: visible;
    order: -1;
    width: 100%;
  }

  .market-main {
    width: 100%;
  }

  .internal-market {
    padding-bottom: 64px;
  }

  .market-mobile-bar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 20;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1px;
    padding: 0.4rem max(0.5rem, env(safe-area-inset-left)) calc(0.4rem + env(safe-area-inset-bottom));
    background: color-mix(in srgb, var(--c-bg) 92%, transparent);
    border-top: 1px solid var(--border-subtle);
    backdrop-filter: blur(8px);
  }

  .market-mobile-bar__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    padding: 0.55rem 0.6rem;
    border: 0;
    border-radius: var(--radius-md);
    font: inherit;
    font-size: var(--fs-sm);
    font-weight: 600;
    cursor: pointer;
  }

  .market-mobile-bar__btn.is-buy {
    background: var(--c-positive);
    color: var(--c-text-inverse);
  }

  .market-mobile-bar__btn.is-sell {
    background: var(--c-negative);
    color: var(--c-text-inverse);
  }
}

@media (max-width: 799px) {
  .market-chart-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(230px, 1fr);
  align-items: stretch;
  gap: var(--space-4);
  min-width: 0;
}

.market-data-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 599px) {
  .market-ticker {
    padding: 0.7rem 0.8rem;
  }

  .market-ticker__main {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
    width: 100%;
  }

  .market-ticker__pair {
    grid-column: 1 / -1;
    min-width: 0;
  }

  .market-ticker__stat {
    min-width: 0;
  }

  .market-ticker__meta {
    width: 100%;
    justify-content: space-between;
  }
}
</style>
