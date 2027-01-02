<template>
  <q-page class="flex">
    <h1 class="sr-only">{{ $t('tokenPage.pageTitle', { token }) }}</h1>
    <div class="fit row wrap justify-center items-start content-start">
      <account-header :account="account" v-if="account" />
      <q-card dense flat bordered class="q-ma-sm q-pa-sm text-center bg-red" v-if="error || !token">
        <div v-if="token"><q-icon name="warning" /> {{ $t('tokenPage.tokenMissing', { token }) }}</div>
        <div v-else><q-icon name="warning" /> {{ $t('tokenPage.noTokenSpecified') }}</div>
      </q-card>
      <q-card dense flat bordered class="q-ma-sm q-pa-md text-center" style="width: 100%; max-width: 500px" v-else-if="loading">
        <q-spinner-dots size="28px" color="primary" :aria-label="$t('tokenPage.loadingAria')" />
        <div class="q-mt-sm">{{ $t('tokenPage.loading', { token }) }}</div>
      </q-card>
      <q-card dense flat bordered class="q-ma-sm q-pa-md text-center" style="width: 100%; max-width: 500px" v-else-if="loadError">
        <q-icon name="error_outline" size="24px" color="orange" aria-hidden="true" />
        <div class="q-mt-sm">{{ loadError }}</div>
        <q-btn class="q-mt-sm" outline no-caps color="primary" icon="refresh" :label="$t('common.retry')" @click="init" />
      </q-card>
      <q-card dense flat bordered class="q-ma-sm q-pa-sm text-center" style="width: 100%; max-width: 500px" v-if="ti && mi">
        <div class="text-h5">{{ ti.symbol }}</div>
        <q-card-section>
            <span class="text-caption">{{ ti.metadata.desc}}</span>
            <div v-if="ti.metadata.url"><a v-if="safeTokenUrl" :href="safeTokenUrl" target="_blank" rel="noopener noreferrer"><q-icon name="link" /> {{ ti.metadata.url }} </a><span v-else><q-icon name="link" /> {{ ti.metadata.url }} </span></div>
            <q-img :src="ti.metadata.icon" style="max-width: 50%" />
        </q-card-section>
        <q-card-section>
          <q-list dense role="group" :aria-label="$t('tokenPage.marketStats')">
            <q-item clickable @click="tradeForm.buy.price = lastPrice; tradeForm.sell.price = lastPrice">
              <q-item-section>
                <q-item-label class="text-bold">
                  {{ $t('tokenPage.lastPrice') }}
                </q-item-label>
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  {{ tidyNumber(lastPrice) }} <q-icon name="img:/statics/hive.svg" alt="Hive" />
                </q-item-label>
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  $ {{ usdValue(lastPrice) }}
                </q-item-label>
              </q-item-section>
            </q-item>
            <q-item>
              <q-item-section>
                <q-item-label class="text-bold">
                  {{ $t('tokenPage.change24h') }}
                </q-item-label>
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  <q-icon :name="priceChange > 0 ? 'arrow_upward' : 'arrow_downward'" :color="priceChange > 0 ? 'green' : 'red'" aria-hidden="true" />{{ mi.priceChangePercent }}
                </q-item-label>
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  <q-icon :name="priceChange > 0 ? 'arrow_upward' : 'arrow_downward'" :color="priceChange > 0 ? 'green' : 'red'" aria-hidden="true" />{{ priceChangeHive.toFixed(3) }} <q-icon name="img:/statics/hive.svg" alt="Hive" />
                </q-item-label>
              </q-item-section>
            </q-item>
            <q-item clickable @click="tradeForm.buy.price = highestBid; tradeForm.sell.price = highestBid">
              <q-item-section>
                <q-item-label class="text-bold">
                  {{ $t('tokenPage.highestBid') }}
                </q-item-label>
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  {{ tidyNumber(highestBid) }} <q-icon name="img:/statics/hive.svg" alt="Hive" />
                </q-item-label>
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  $ {{ usdValue(highestBid) }}
                </q-item-label>
              </q-item-section>
            </q-item>
            <q-item clickable @click="tradeForm.buy.price = lowestAsk; tradeForm.sell.price = lowestAsk">
              <q-item-section>
                <q-item-label class="text-bold">
                  {{ $t('tokenPage.lowestAsk') }}
                </q-item-label>
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  {{ tidyNumber(lowestAsk) }} <q-icon name="img:/statics/hive.svg" alt="Hive" />
                </q-item-label>
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  $ {{ usdValue(lowestAsk) }}
                </q-item-label>
              </q-item-section>
            </q-item>
            <q-item>
              <q-item-section>
                <q-item-label class="text-bold">
                  {{ $t('tokenPage.volume') }}
                </q-item-label>
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  {{ tidyNumber(volume) }} <q-icon name="img:/statics/hive.svg" alt="Hive" />
                </q-item-label>
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  $ {{ usdValue(volume) }}
                </q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
        </q-card-section>
        <q-separator />
        <q-expansion-item dense :label="$t('tokenPage.fullTokenInfo')">
        <json-viewer :data="ti" />
        </q-expansion-item>
        <q-expansion-item dense :label="$t('tokenPage.fullMarketInfo')">
            <json-viewer :data="mi" />
        </q-expansion-item>
        <q-separator />
        <span class="q-ma-sm">{{ $t('tokenPage.viewingToken') }}</span>
        <q-form @submit="token = token.toUpperCase(); $router.push('/token/' + token); token = token; init()">
        <q-input v-model="token" :label="$t('tokenPage.tokenLabel')" dense class="text-center" />
        </q-form>
        <q-btn flat color="primary" :label="$t('tokenPage.changeToken')" @click="token.toUpperCase();$router.push('/token/' + token); token = token; init()"/>
        <q-btn icon="refresh" color="primary" flat dense :aria-label="$t('tokenPage.refreshInfoAria')" :title="$t('tokenPage.refreshInfoAria')" @click="init()" />
      </q-card>
      <q-card dense flat bordered class="q-ma-sm q-pa-sm" v-if="loggedInUser === username && !error">
        <div class="text-center text-h5">{{ $t('tokenPage.trade') }}</div>
        <q-tabs v-model="tradeTab" dense align="justify" narrow-indicator>
          <q-tab name="buy" :label="$t('tokenPage.buy')" class="text-green" />
          <q-tab name="sell" :label="$t('tokenPage.sell')" class="text-red" />
        </q-tabs>
        <q-separator />
        <q-tab-panels v-model="tradeTab" animated class="text-center">
          <q-tab-panel name="buy">
            <q-input :label="$t('tokenPage.price')" v-model.number="tradeForm.buy.price" type="number"/>
            <q-input :label="$t('tokenPage.quantity')" v-model.number="tradeForm.buy.quantity" type="number"/>
            <q-input :label="$t('tokenPage.total')" readonly v-model="buyTotal" />
            <q-btn flat color="green" icon="trending_up" @click="tradeHiveEngine(token, 'buy', tradeForm.buy.quantity, tradeForm.buy.price)" :disable="!buyValid">{{ $t('tokenPage.buyToken', { token }) }}</q-btn>
          </q-tab-panel>
          <q-tab-panel name="sell">
            <q-input :label="$t('tokenPage.price')" v-model.number="tradeForm.sell.price" type="number"/>
            <q-input :label="$t('tokenPage.quantity')" v-model.number="tradeForm.sell.quantity" type="number"/>
            <q-input :label="$t('tokenPage.total')" readonly v-model="sellTotal" />
            <q-btn flat color="red" icon="trending_down" @click="tradeHiveEngine(token, 'sell', tradeForm.sell.quantity, tradeForm.sell.price)" :disable="!sellValid">{{ $t('tokenPage.sellToken', { token }) }}</q-btn>
          </q-tab-panel>
        </q-tab-panels>
        <div class="text-center">
          <div v-if="username === loggedInUser && swapHiveBalance === null" class="text-caption">
            <q-icon name="warning" color="orange" />
            {{ $t('tokenPage.noSwapHive') }}<br />
            <a href="https://tribaldex.com/" target="_blank" rel="noopener noreferrer">{{ $t('tokenPage.depositWithTribaldex') }}</a>
          </div>
          <div v-if="tokenBalance !== null">{{ token }} <q-btn color="primary" dense flat  @click="tradeTab = 'sell'; tradeForm.sell.quantity = tokenBalance.balance; if (tradeForm.sell.price === 0) { tradeForm.sell.price = mi.highestBid }">{{ tidyNumber(tokenBalance.balance) }}</q-btn></div>
          <div v-if="swapHiveBalance !== null"><q-icon name="img:/statics/hive.svg" title="Hive" /> <q-btn color="primary" dense flat @click="tradeTab = 'buy'; if (tradeForm.buy.price === 0) { tradeForm.buy.price = mi.lowestAsk }; tradeForm.buy.quantity = (swapHiveBalance.balance / tradeForm.buy.price).toFixed(ti.precision);">{{ tidyNumber(swapHiveBalance.balance) }}</q-btn></div>
        </div>
      </q-card>
      <q-card dense flat bordered class="q-ma-sm q-pa-sm" v-if="buyBook && !error" style="max-width: 400px">
        <div class="text-h5 text-center">
          <q-icon name="trending_up" color="green"/> {{ $t('tokenPage.buyOrders') }}
          <q-btn dense flat icon="settings" color="grey" :aria-label="$t('tokenPage.customiseBuyColumns')" :title="$t('tokenPage.customiseBuyColumns')">
            <q-popup-proxy>
              <q-card flat bordered class="q-pa-sm">
                <q-input :label="$t('tokenPage.orderLimitLabel')" v-model="buyBookLimit" v-if="false" />
                {{ $t('tokenPage.customiseTable') }}
                <q-select v-model="orderColumnsVisible" multiple outlined dense options-dense :display-value="$q.lang.table.columns" emit-value map-options :options="buyOrderColumns" option-value="name" options-cover style="min-width: 150px" />
              </q-card>
            </q-popup-proxy>
          </q-btn>
          <q-btn dense flat icon="refresh" color="primary" :aria-label="$t('tokenPage.refreshBuyOrders')" :title="$t('tokenPage.refreshBuyOrders')" @click="getMyHiveEngineOrders(); getHiveEngineOrderBookBuy()" />
        </div>
        <q-list dense separator class="text-center">
        <q-item v-for="o in myOrders.buy" :key="o.index" class="text-bold">
          <q-item-section>
          {{ tidyNumber(o.quantity) }} @ {{ o.price }}
          <q-item-label caption class="text-caption">
            <q-btn icon="clear" dense flat color="red" :label="$t('tokenPage.cancelOrder')" @click="cancelOrder('buy', o.txId)" :disable="username !== loggedInUser"/>
          </q-item-label>
          </q-item-section>
        </q-item>
        </q-list>
        <q-table dense :rows="buyBook" :columns="buyOrderColumns" :pagination="{ rowsPerPage: 25 }" row-key="_id" :visible-columns="orderColumnsVisible">
        </q-table>
      </q-card>
      <q-card dense flat bordered class="q-ma-sm q-pa-sm" v-if="sellBook && !error">
        <div class="text-h5 text-center">
          <q-icon name="trending_down" color="red"/> {{ $t('tokenPage.sellOrders') }}
          <q-btn dense flat icon="settings" color="grey" :aria-label="$t('tokenPage.customiseSellColumns')" :title="$t('tokenPage.customiseSellColumns')">
            <q-popup-proxy>
              <q-card flat bordered class="q-pa-sm">
                <q-input :label="$t('tokenPage.orderLimitLabel')" v-model="sellBookLimit" v-if="false" />
                {{ $t('tokenPage.customiseTable') }}
                <q-select v-model="orderColumnsVisible" multiple outlined dense options-dense :display-value="$q.lang.table.columns" emit-value map-options :options="sellOrderColumns" option-value="name" options-cover style="min-width: 150px" />
              </q-card>
            </q-popup-proxy>
          </q-btn>
          <q-btn dense flat icon="refresh" color="primary" :aria-label="$t('tokenPage.refreshSellOrders')" :title="$t('tokenPage.refreshSellOrders')" @click="getMyHiveEngineOrders(); getHiveEngineOrderBookSell()" />
        </div>
        <q-list dense separator class="text-center">
        <q-item v-for="o in myOrders.sell" :key="o.index" class="text-bold">
          <q-item-section>
          {{ tidyNumber(o.quantity) }} @ {{ o.price }}
          <q-item-label caption>
            <q-btn icon="clear" dense flat color="red" :label="$t('tokenPage.cancelOrder')" @click="cancelOrder('sell', o.txId)" :disable="username !== loggedInUser"/>
          </q-item-label>
          </q-item-section>
        </q-item>
        </q-list>
        <q-table dense :rows="sellBook" :columns="sellOrderColumns" :pagination="{ rowsPerPage: 25 }" row-key="_id" :visible-columns="orderColumnsVisible" />
      </q-card>
      <q-card dense flat bordered class="q-ma-sm q-pa-sm" v-if="th && !error">
        <div class="text-h5 text-center">
          {{ $t('tokenPage.tradeHistory') }}
          <q-btn dense flat icon="settings" color="grey" :aria-label="$t('tokenPage.changeHistoryLimit')" :title="$t('tokenPage.changeHistoryLimit')">
            <q-popup-proxy>
              <q-card flat bordered class="q-pa-sm">
                <q-input :label="$t('tokenPage.tradeHistoryLimit')" v-model.number="thLimit" :rules="[val => !!val && val <= 1000 || $t('tokenPage.maxLimit')]"/>
              </q-card>
            </q-popup-proxy>
          </q-btn>
          <q-btn icon="refresh" color="primary" flat dense :aria-label="$t('tokenPage.refreshTradeHistory')" :title="$t('tokenPage.refreshTradeHistory')" @click="getHiveEngineTradeHistory()"/>
        </div>
        <div class="text-center" v-if="sparkline.length > 3">
          <sparkline
            :series="[
              { data: th.map(t => t.volume), stroke: 'red' },
              { data: sparkline, stroke: 'white', fill: 'white' }
            ]"
            :width="260"
            :height="100"
          />
        </div>
        <q-list dense separator>
        <q-item v-for="t in th" :key="t.index">
          <q-item-section>
            <q-item-label>
            <router-link :to="getAccountLink(t.buyer)">{{ t.buyer }}</router-link>
             {{ $t('tokenPage.swapped') }} <q-badge dense color="primary">{{ t.quantity }}</q-badge> {{ t.symbol }}
              {{ $t('tokenPage.for') }} <q-badge dense color="primary">{{ parseFloat(t.volume).toFixed(5) }}</q-badge> <q-icon name="img:/statics/hive.svg" alt="Hive" />
              {{ $t('tokenPage.from') }} <router-link :to="getAccountLink(t.seller)">{{ t.seller }}</router-link>
            </q-item-label>
          <q-item-label caption>
            <q-icon name="arrow_downward" color="red" v-if="t.type === 'sell'" />
            <q-icon name="arrow_upward" color="green" v-else />
            {{ t.price }} <q-icon name="img:/statics/hive.svg" alt="Hive" /> {{ $t('tokenPage.per') }} {{ t.symbol }}
            <q-icon name="schedule" color="grey" /> {{ timeDelta(t.timestamp) }}
          </q-item-label>
          <q-item-label caption v-if="false">
            <q-icon name="schedule" color="grey" /> {{ timeDelta(t.timestamp) }}
          </q-item-label>
          <q-item-label side v-if="false">
            <router-link :to="getTxLink(t.buyTxId)"><q-icon name="link" alt="tx link" /> b</router-link> &nbsp; <router-link :to="getTxLink(t.sellTxId)"><q-icon name="link" alt="tx link" /> s</router-link>
          </q-item-label>
          </q-item-section>
        </q-item>
        </q-list>
        <q-expansion-item :label="$t('tokenPage.fullTradeHistory')" dense>
          <json-viewer :data="th" />
        </q-expansion-item>
      </q-card>
    </div>
  </q-page>
</template>
<script>
import { defineAsyncComponent } from 'vue'
import { formatRelativeTime, t } from 'src/i18n'
import { getHiveEngine } from 'src/services/hive/hiveEngine'
import { hiveEngineOperation, isValidOrderQuantity, isValidOrderTotal, parseAssetAmount } from 'src/services/signingInputs'
import { getHivePrices } from 'src/services/prices'
import { safeExternalUrl } from 'src/utils/safeUrl'
import { setPageMeta } from 'src/utils/pageMeta'

export default {
  name: 'token',
  data () {
    return {
      username: this.$route.params.username || this.$hiveStore.user.username,
      token: String(this.$route.params.token || '').trim().toUpperCase(),
      ti: null,
      mi: null,
      bi: null,
      th: null,
      thLimit: 20,
      hivePriceUsd: null,
      buyBook: null,
      buyBookLimit: 100,
      sellBook: null,
      sellBookLimit: 100,
      error: false,
      loading: true,
      loadError: '',
      tradeTab: 'buy',
      tradeQueued: false,
      requestEpochs: {},
      tradeForm: {
        buy: {
          price: 0,
          quantity: 0,
          total: 0
        },
        sell: {
          price: 0,
          quantity: 0,
          total: 0
        }
      },
      myOrders: {
        buy: null,
        sell: null
      },
      buyOrderColumns: [
        { name: 'account', label: t('tokenPage.colAccount'), field: 'account', sortable: true },
        { name: 'quantity', label: t('tokenPage.quantity'), field: row => parseFloat(row.quantity), required: true, sortable: true },
        { name: 'price', label: t('tokenPage.price'), field: row => parseFloat(row.price), required: true, sortable: true, sortOrder: 'ad' },
        { name: 'txid', label: 'txId', field: 'txId', required: false, sortable: true },
        { name: 'symbol', label: t('tokenPage.colSymbol'), field: 'symbol', required: false, sortable: false },
        { name: 'tokensLocked', label: t('tokenPage.colTokensLocked'), field: row => row.tokensLocked, required: false, sortable: true }
      ],
      sellOrderColumns: [
        { name: 'account', label: t('tokenPage.colAccount'), field: 'account', sortable: true },
        { name: 'quantity', label: t('tokenPage.quantity'), field: row => parseFloat(row.quantity), required: true, sortable: true },
        { name: 'price', label: t('tokenPage.price'), field: row => parseFloat(row.price), required: true, sortable: true, sortOrder: 'da' },
        { name: 'txid', label: 'txId', field: 'txId', required: false, sortable: true },
        { name: 'symbol', label: t('tokenPage.colSymbol'), field: 'symbol', required: false, sortable: false }
      ],
      orderColumnsVisible: ['account', 'quantity', 'price'],
      sparklineIndicatorStyle: false,
      sparklineStyle: { stroke: '#54a5ff' },
      spotStyle: { fill: '#54a5ff' },
      spotProps: { size: 2 }
    }
  },
  components: {
    accountHeader: defineAsyncComponent(() => import('components/AccountHeader.vue')),
    jsonViewer: defineAsyncComponent(() => import('components/JsonViewer.vue')),
    Sparkline: defineAsyncComponent(() => import('components/Sparkline.vue'))
  },
  computed: {
    globalProps: function () { return this.$hiveStore.globalProps },
    account: {
      cache: false,
      get () { return this.$hiveStore.accounts[this.username] }
    },
    loggedInUser: function () { return this.$hiveStore.user.username },
    swapHiveBalance: function () { if (this.bi === null) { return null } else { var b = this.bi.filter(t => t.symbol === 'SWAP.HIVE')[0]; if (b !== undefined) { return b } else { return null } } },
    tokenBalance: function () { if (this.bi === null) { return null } else { var b = this.bi.filter(t => t.symbol === this.token)[0]; if (b !== undefined) { return b } else { return null } } },
    myTrades: function () { return this.th.filter() },
    buyTotal: function () { return (this.tradeForm.buy.price * this.tradeForm.buy.quantity).toFixed(5) },
    sellTotal: function () { return (this.tradeForm.sell.price * this.tradeForm.sell.quantity).toFixed(5) },
    buyValid: function () {
      if (this.tradeQueued) return false
      const normalized = this.normalizeOrderInput(this.tradeForm.buy.price, this.tradeForm.buy.quantity)
      if (!normalized) return false
      return isValidOrderTotal(normalized.price, normalized.quantity, this.swapHiveBalance?.balance)
    },
    sellValid: function () {
      if (this.tradeQueued) return false
      const normalized = this.normalizeOrderInput(this.tradeForm.sell.price, this.tradeForm.sell.quantity)
      if (!normalized) return false
      return isValidOrderQuantity(normalized.quantity, this.tokenBalance?.balance)
    },
    sparkline: function () {
      if (this.th) {
        var sl = []; this.th.forEach(t => { sl.push(t.price) }); return sl.reverse()
      } else { return null }
    },
    safeTokenUrl: function () {
      if (this.ti && this.ti.metadata) { return safeExternalUrl(this.ti.metadata.url) }
      return null
    },
    /** Metrics arrive as strings and a missing field must not break the page. */
    priceChange: function () {
      return this.metricNumber(this.mi && this.mi.priceChangePercent)
    },
    priceChangeHive: function () {
      return this.metricNumber(this.mi && this.mi.priceChangeHive)
    },
    lastPrice: function () {
      return this.metricNumber(this.mi && this.mi.lastPrice)
    },
    highestBid: function () {
      return this.metricNumber(this.mi && this.mi.highestBid)
    },
    lowestAsk: function () {
      return this.metricNumber(this.mi && this.mi.lowestAsk)
    },
    volume: function () {
      return this.metricNumber(this.mi && this.mi.volume)
    }
  },
  watch: {
    // The layout remounts this page when the route path changes, so the page
    // only needs to refresh account-scoped reads when the profile arrives.
    account: function () { this.refreshAccountScoped() }
  },
  methods: {
    refreshAccountScoped () {
      this.getHiveEngineBalanceInfo()
      this.getMyHiveEngineOrders()
    },
    getHiveEngineTokenInfo () {
      const requestedToken = this.token
      const requestedUser = this.username
      const request = this.nextRequest('tokenInfo')
      var tokens = [requestedToken]
      if (tokens.length > 0) {
        this.loading = true
        this.loadError = ''
        getHiveEngine().find('tokens', 'tokens', { symbol: { $in: tokens } }, 1000, 0, [])
          .then((response) => {
            if (!this.isCurrentRequest('tokenInfo', request, requestedToken, requestedUser)) return
            if (!Array.isArray(response) || response.length === 0) {
              this.error = true
            } else {
              this.error = false
              this.ti = response[0]
              try {
                this.ti.metadata = typeof this.ti.metadata === 'string'
                  ? JSON.parse(this.ti.metadata)
                  : (this.ti.metadata || {})
              } catch {
                this.ti.metadata = {}
              }
            }
          })
          .catch(() => {
            if (!this.isCurrentRequest('tokenInfo', request, requestedToken, requestedUser)) return
            this.loadError = t('tokenPage.loadTokenError')
          })
          .finally(() => {
            if (this.isCurrentRequest('tokenInfo', request, requestedToken, requestedUser)) this.loading = false
          })
      }
    },
    getHiveEngineMarketInfo () {
      const requestedToken = this.token
      const requestedUser = this.username
      const request = this.nextRequest('marketInfo')
      var tokens = [requestedToken]
      getHiveEngine().find('market', 'metrics', { symbol: { $in: tokens } }, 1000, 0, [])
        .then((response) => {
          if (!this.isCurrentRequest('marketInfo', request, requestedToken, requestedUser)) return
          this.mi = Array.isArray(response) ? response[0] : null
          if (!this.mi && !this.error) this.loadError = t('tokenPage.marketUnavailable')
        })
        .catch(() => {
          if (!this.isCurrentRequest('marketInfo', request, requestedToken, requestedUser)) return
          if (!this.error) this.loadError = t('tokenPage.loadMarketError')
        })
    },
    getHiveEngineBalanceInfo () {
      if (this.username) {
        const requestedToken = this.token
        const requestedUser = this.username
        const request = this.nextRequest('balance')
        var tokens = [requestedToken, 'SWAP.HIVE']
        getHiveEngine().find('tokens', 'balances', { account: requestedUser, symbol: { $in: tokens } }, 1000, 0, [])
          .then((response) => {
            if (!this.isCurrentRequest('balance', request, requestedToken, requestedUser)) return
            this.bi = response
          })
          .catch(() => {
            if (this.isCurrentRequest('balance', request, requestedToken, requestedUser)) {
              console.error('Error connecting to Hive-Engine api')
            }
          })
      }
    },
    getHiveEngineTradeHistory () {
      const requestedToken = this.token
      const requestedUser = this.username
      const request = this.nextRequest('tradeHistory')
      const limit = this.thLimit
      getHiveEngine().find('market', 'tradesHistory', { symbol: requestedToken }, limit, 0, [{ descending: true, index: '_id' }])
        .then((response) => {
          if (!this.isCurrentRequest('tradeHistory', request, requestedToken, requestedUser)) return
          this.th = response
        })
        .catch(() => {
          if (this.isCurrentRequest('tradeHistory', request, requestedToken, requestedUser)) {
            console.error('Error connecting to Hive-Engine api')
          }
        })
    },
    getHiveEngineOrderBookBuy () {
      const requestedToken = this.token
      const requestedUser = this.username
      const request = this.nextRequest('buyBook')
      const limit = this.buyBookLimit
      getHiveEngine().find('market', 'buyBook', { symbol: requestedToken }, limit, 0, [{ descending: true, index: 'priceDec' }])
        .then((response) => {
          if (!this.isCurrentRequest('buyBook', request, requestedToken, requestedUser)) return
          this.buyBook = response
        })
        .catch(() => {
          if (this.isCurrentRequest('buyBook', request, requestedToken, requestedUser)) {
            console.error('Error connecting to Hive-Engine api')
          }
        })
    },
    getHiveEngineOrderBookSell () {
      const requestedToken = this.token
      const requestedUser = this.username
      const request = this.nextRequest('sellBook')
      const limit = this.sellBookLimit
      getHiveEngine().find('market', 'sellBook', { symbol: requestedToken }, limit, 0, [{ descending: false, index: 'priceDec' }])
        .then((response) => {
          if (!this.isCurrentRequest('sellBook', request, requestedToken, requestedUser)) return
          this.sellBook = response
        })
        .catch(() => {
          if (this.isCurrentRequest('sellBook', request, requestedToken, requestedUser)) {
            console.error('Error connecting to Hive-Engine api')
          }
        })
    },
    getMyHiveEngineOrders () {
      if (this.username) {
        const requestedToken = this.token
        const requestedUser = this.username
        const buyRequest = this.nextRequest('myBuyOrders')
        const sellRequest = this.nextRequest('mySellOrders')
        getHiveEngine().find('market', 'buyBook', { symbol: requestedToken, account: requestedUser }, 25, 0, [{ descending: true, index: '_id' }])
          .then((response) => {
            if (!this.isCurrentRequest('myBuyOrders', buyRequest, requestedToken, requestedUser)) return
            this.myOrders.buy = response
          })
          .catch(() => {
            if (this.isCurrentRequest('myBuyOrders', buyRequest, requestedToken, requestedUser)) {
              console.error('Error connecting to Hive-Engine api')
            }
          })
        getHiveEngine().find('market', 'sellBook', { symbol: requestedToken, account: requestedUser }, 25, 0, [{ descending: true, index: '_id' }])
          .then((response) => {
            if (!this.isCurrentRequest('mySellOrders', sellRequest, requestedToken, requestedUser)) return
            this.myOrders.sell = response
          })
          .catch(() => {
            if (this.isCurrentRequest('mySellOrders', sellRequest, requestedToken, requestedUser)) {
              console.error('Error connecting to Hive-Engine api')
            }
          })
      }
    },
    nextRequest (key) {
      this.requestEpochs[key] = (this.requestEpochs[key] || 0) + 1
      return this.requestEpochs[key]
    },
    isCurrentRequest (key, request, requestedToken, requestedUser) {
      return this.requestEpochs[key] === request &&
        this.token === requestedToken &&
        this.username === requestedUser
    },
    normalizeOrderInput (price, quantity) {
      const normalizedPrice = parseAssetAmount(price, { precision: 8 })
      const normalizedQuantity = parseAssetAmount(quantity, { precision: 8 })
      if (!normalizedPrice || !normalizedQuantity) return null
      return { price: normalizedPrice, quantity: normalizedQuantity }
    },
    getAccountLink (account) { return '/@' + account },
    getTxLink (txid) { return '/tx/' + txid },
    metricNumber (value) {
      const parsed = parseFloat(String(value ?? '').split(' ')[0])
      return Number.isFinite(parsed) ? parsed : 0
    },
    async getPricesCoingecko () {
      try {
        const prices = await getHivePrices()
        this.hivePriceUsd = prices?.hive?.usd ?? 0
      } catch {
        // A blocked price provider must not turn a token page into an
        // unhandled rejection; show an unavailable marker instead of $0.000.
        this.hivePriceUsd = null
      }
    },
    usdValue (amount) {
      const value = Number(amount)
      if (!Number.isFinite(this.hivePriceUsd) || this.hivePriceUsd <= 0 || !Number.isFinite(value)) return '—'
      return (this.hivePriceUsd * value).toFixed(3)
    },
    timeDelta (timestamp) {
      return formatRelativeTime(new Date(Number(timestamp) * 1000))
    },
    tradeHiveEngine (token, type, quantity, price) {
      if (this.tradeQueued) return
      const normalized = this.normalizeOrderInput(price, quantity)
      if (!normalized) return
      const balance = type === 'buy' ? this.swapHiveBalance?.balance : this.tokenBalance?.balance
      const valid = type === 'buy'
        ? isValidOrderTotal(normalized.price, normalized.quantity, balance)
        : isValidOrderQuantity(normalized.quantity, balance)
      if (!valid) return
      this.tradeQueued = true
      setTimeout(() => { this.tradeQueued = false }, 1500)
      const operation = hiveEngineOperation(this.username, 'market', type, {
        symbol: String(token),
        quantity: normalized.quantity,
        price: normalized.price
      })
      this.$hiveStore.addToQueue([this.username, 'active', operation])
    },
    cancelOrder (type, id) {
      const operation = hiveEngineOperation(this.username, 'market', 'cancel', {
        type: String(type),
        id: String(id)
      })
      this.$hiveStore.addToQueue([this.username, 'active', operation])
    },
    tidyNumber (x) { if (x) { var parts = x.toString().split('.'); parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return parts.join('.') } else { return null } },
    init () {
      if (!this.username && this.loggedInUser) { this.username = this.loggedInUser }
      if (!this.token) {
        this.loading = false
        this.error = true
        this.loadError = ''
        return
      }
      this.getHiveEngineMarketInfo()
      this.getHiveEngineTokenInfo()
      this.getHiveEngineBalanceInfo()
      this.getHiveEngineTradeHistory()
      this.getPricesCoingecko()
      this.getHiveEngineOrderBookBuy()
      this.getHiveEngineOrderBookSell()
      this.getMyHiveEngineOrders()
      if (this.username && this.account === undefined) { this.$hiveStore.getAccount(this.username) }
    }
  },
  mounted () {
    setPageMeta({
      title: t('tokenPage.metaTitle', { token: this.token }),
      description: t('tokenPage.metaDescription', { token: this.token }),
      url: this.$route.path
    })
    this.init()
  },
  created () {}
}
</script>
