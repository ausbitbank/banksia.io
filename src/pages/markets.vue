<template>
  <q-page class="market-page">
    <div class="market-shell">
      <header class="market-head">
        <div class="market-head__text">
          <div class="market-eyebrow">
            <span class="home-live-dot" :class="{ 'is-live': !loading }" aria-hidden="true"></span>
            {{ $t('marketsPage.eyebrow') }}
          </div>
          <h1 class="market-head__title">{{ $t('marketsPage.title') }}</h1>
          <p class="market-intro">
            {{ $t('marketsPage.intro') }}
          </p>
        </div>
        <div class="market-actions">
          <q-btn no-caps outline color="primary" icon="store" :label="$t('marketsPage.internalMarket')" to="/market" />
          <q-btn no-caps outline color="primary" icon="currency_exchange" :label="$t('marketsPage.crossChainSwap')" to="/swap" />
          <q-btn no-caps outline color="primary" icon="attach_money" :label="$t('marketsPage.hbdMonitor')" to="/hbd" />
        </div>
      </header>

      <div v-if="loadError" class="markets-warning" role="status">
        <q-icon name="warning" size="15px" aria-hidden="true" />
        {{ loadError }}
        <q-btn flat dense no-caps color="primary" :label="$t('common.retry')" @click="loadMarketData()" />
      </div>

      <div class="markets-layout">
        <market-chart-card
          :pair="pair"
          :interval="interval"
          @update:pair="selectPair"
          @update:interval="selectInterval"
        />

        <div class="markets-side">
          <market-snapshot-card
            :stats="stats"
            :prices="prices"
            :peg="peg"
            :loading="loading || refreshing"
            :updated-label="updatedLabel"
            @refresh="loadMarketData()"
          />

          <sats-quote-card />

          <q-card flat bordered class="home-card home-panel markets-cta">
            <q-card-section class="home-panel__head">
              <div>
                <div class="home-eyebrow">{{ $t('marketsPage.onChainEyebrow') }}</div>
                <h2 class="home-panel__title">{{ $t('marketsPage.tradeTitle') }}</h2>
              </div>
            </q-card-section>
            <div class="markets-cta__body">
              <p>
                {{ $t('marketsPage.tradeBody') }}
              </p>
              <div class="markets-cta__actions">
                <q-btn no-caps unelevated color="primary" icon="store" :label="$t('marketsPage.openInternalMarket')" to="/market" class="markets-cta__button" />
                <q-btn no-caps outline color="primary" icon="account_balance_wallet" :label="$t('marketsPage.openWallet')" :to="walletLink" class="markets-cta__button" />
              </div>
              <router-link to="/markets#hbd-tools" class="home-panel__link">{{ $t('marketsPage.linkPegAprConverter') }}</router-link>
              <router-link to="/markets#price-alerts" class="home-panel__link">{{ $t('marketsPage.linkPriceAlerts') }}</router-link>
              <router-link to="/market#dca-planner" class="home-panel__link">{{ $t('marketsPage.linkDcaPlanner') }}</router-link>
            </div>
          </q-card>
        </div>
      </div>

      <section id="hbd-tools" class="market-section" aria-labelledby="hbd-tools-title">
        <div class="market-section__head">
          <div>
            <div class="market-eyebrow">{{ $t('marketsPage.hbdEyebrow') }}</div>
            <h2 id="hbd-tools-title" class="market-section__title">{{ $t('marketsPage.pegAndYieldTitle') }}</h2>
          </div>
          <span class="market-section__hint">{{ $t('marketsPage.pegAndYieldHint') }}</span>
        </div>

        <div class="markets-tools-grid">
          <hbd-peg-card :peg="peg" />
          <savings-apr-card :apr="hbdApr" :balance="savingsBalance" :signed-in="Boolean(loggedInUser)" />
          <hbd-conversion-calculator
            :internal-price="internalPrice"
            :median-price="medianPrice"
            :hive-usd="hiveUsd"
            :hbd-usd="hbdUsd"
            :logged-in="Boolean(loggedInUser)"
            :username="loggedInUser || ''"
          />
        </div>
      </section>

      <section class="market-section" aria-labelledby="price-alert-center-title">
        <div class="market-section__head">
          <div>
            <div class="market-eyebrow">{{ $t('marketsPage.localRulesEyebrow') }}</div>
            <h2 id="price-alert-center-title" class="market-section__title">{{ $t('marketsPage.priceAlertsTitle') }}</h2>
          </div>
          <span class="market-section__hint">{{ $t('marketsPage.priceAlertsHint') }}</span>
        </div>

        <price-alert-center />
      </section>

      <section class="market-section" aria-labelledby="market-resources-title">
        <div class="market-section__head">
          <div>
            <div class="market-eyebrow">{{ $t('marketsPage.nextStepsEyebrow') }}</div>
            <h2 id="market-resources-title" class="market-section__title">{{ $t('marketsPage.resourcesTitle') }}</h2>
          </div>
        </div>

        <q-card flat bordered class="home-card markets-resources">
          <div class="markets-resources__grid">
            <div class="markets-resources__item">
              <h3>{{ $t('marketsPage.internalMarket') }}</h3>
              <p>{{ $t('marketsPage.resourceInternalMarketBody') }}</p>
              <router-link to="/market">{{ $t('marketsPage.tradeHiveHbdLink') }}</router-link>
            </div>
            <div class="markets-resources__item">
              <h3>{{ $t('marketsPage.resourceHbdStabilityTitle') }}</h3>
              <p>{{ $t('marketsPage.resourceHbdStabilityBody') }}</p>
              <router-link to="/hbd">{{ $t('marketsPage.openHbdMonitorLink') }}</router-link>
            </div>
            <div class="markets-resources__item">
              <h3>{{ $t('marketsPage.resourceExternalInterfacesTitle') }}</h3>
              <p>{{ $t('marketsPage.resourceExternalInterfacesBody') }}</p>
              <a href="https://wallet.hive.blog/market" target="_blank" rel="noopener noreferrer">wallet.hive.blog/market</a>
              <router-link to="/hbdstabilizer">{{ $t('marketsPage.hbdStabilizerLink') }}</router-link>
            </div>
          </div>
          <q-card-section class="home-panel__footer">
            <span>{{ $t('marketsPage.chartsCredit') }}</span>
            <span v-if="updatedLabel">{{ updatedLabel }}</span>
          </q-card-section>
        </q-card>
      </section>
    </div>
  </q-page>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import VueTimers from 'src/mixins/timers.js'
import MarketChartCard from 'components/market/MarketChartCard.vue'
import MarketSnapshotCard from 'components/market/MarketSnapshotCard.vue'
import SatsQuoteCard from 'components/market/SatsQuoteCard.vue'
import HbdPegCard from 'components/market/HbdPegCard.vue'
import SavingsAprCard from 'components/market/SavingsAprCard.vue'
import HbdConversionCalculator from 'components/market/HbdConversionCalculator.vue'
import PriceAlertCenter from 'components/market/PriceAlertCenter.vue'
import { t } from 'src/i18n'
import { getHivePrices } from 'src/services/prices'
import { fetchAccount, fetchFeedHistory } from 'src/services/chain/chainData'
import {
  hbdPeg,
  marketStats,
  parseAssetAmount,
  resolveChartInterval,
  resolveTradingPair,
  savingsApr
} from 'src/services/market/market'
import { setPageMeta } from 'src/utils/pageMeta'

export default {
  name: 'MarketsPage',
  components: {
    MarketChartCard,
    MarketSnapshotCard,
    SatsQuoteCard,
    HbdPegCard,
    SavingsAprCard,
    HbdConversionCalculator,
    PriceAlertCenter
  },
  mixins: [VueTimers],
  data () {
    return {
      pair: resolveTradingPair(this.$route.query.pair),
      interval: resolveChartInterval(this.$route.query.interval),
      ticker: {},
      median: null,
      feed: null,
      prices: null,
      loading: true,
      refreshing: false,
      loadError: '',
      lastUpdated: null,
      account: null
    }
  },
  timers: {
    refreshMarket: { time: 60000, autostart: true, repeat: true, immediate: true }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    savingsAccount () {
      const username = this.loggedInUser
      if (!username) return null
      return this.$hiveStore.accounts[username] || this.account || null
    },
    savingsBalance () {
      const raw = this.savingsAccount?.savings_hbd_balance
      if (raw === undefined || raw === null || raw === '') return null
      return parseAssetAmount(raw)
    },
    stats () {
      return marketStats(this.ticker, { asks: [], bids: [] })
    },
    internalPrice () {
      const mid = Number(this.stats.mid)
      if (Number.isFinite(mid) && mid > 0) return mid
      const latest = Number(this.stats.latest)
      return Number.isFinite(latest) && latest > 0 ? latest : null
    },
    medianPrice () {
      const base = parseFloat(this.median?.base)
      const quote = parseFloat(this.median?.quote)
      return Number.isFinite(base) && Number.isFinite(quote) && quote > 0 ? base / quote : null
    },
    witnessMedianPrice () {
      const price = this.feed?.market_median_history
      if (!price) return this.medianPrice
      const base = parseFloat(price.base)
      const quote = parseFloat(price.quote)
      return Number.isFinite(base) && Number.isFinite(quote) && quote > 0 ? base / quote : this.medianPrice
    },
    hiveUsd () {
      const value = Number(this.prices?.hive?.usd)
      return Number.isFinite(value) && value > 0 ? value : null
    },
    hbdUsd () {
      const value = Number(this.prices?.hive_dollar?.usd)
      return Number.isFinite(value) && value > 0 ? value : null
    },
    peg () {
      return hbdPeg({
        hbdUsd: this.hbdUsd,
        hiveUsd: this.hiveUsd,
        internalHivePrice: this.internalPrice,
        medianHivePrice: this.witnessMedianPrice
      })
    },
    hbdApr () {
      return savingsApr(this.$hiveStore.globalProps)
    },
    updatedLabel () {
      return this.lastUpdated ? dayjs.utc(this.lastUpdated).fromNow() : ''
    },
    walletLink () {
      return this.loggedInUser
        ? '/@' + encodeURIComponent(this.loggedInUser) + '/wallet'
        : '/market'
    }
  },
  watch: {
    '$route.query.pair' (value) {
      const next = resolveTradingPair(value)
      if (next !== this.pair) this.pair = next
    },
    '$route.query.interval' (value) {
      const next = resolveChartInterval(value)
      if (next !== this.interval) this.interval = next
    }
  },
  mounted () {
    setPageMeta({
      title: t('marketsPage.metaTitle'),
      description: t('marketsPage.metaDescription'),
      url: '/markets'
    })
  },
  methods: {
    async refreshMarket () {
      await this.loadMarketData({ quiet: true })
    },
    async loadMarketData ({ quiet = false } = {}) {
      if (quiet) this.refreshing = true
      else this.loading = true
      this.loadError = ''

      const results = await Promise.allSettled([
        this.$hive.api.getTickerAsync(),
        this.$hive.api.getCurrentMedianHistoryPriceAsync(),
        getHivePrices(),
        fetchFeedHistory(),
        this.loggedInUser ? fetchAccount(this.loggedInUser) : Promise.resolve(null)
      ])
      if (results[4]?.status === 'fulfilled') this.account = results[4].value || null

      let failed = false
      if (results[0].status === 'fulfilled') this.ticker = results[0].value || {}
      else failed = true
      if (results[1].status === 'fulfilled') this.median = results[1].value || null
      else failed = true
      if (results[2].status === 'fulfilled') this.prices = results[2].value
      else failed = true
      if (results[3].status === 'fulfilled') this.feed = results[3].value || null

      if (this.$hiveStore.globalProps?.empty) {
        await this.$hiveStore.getGlobalProps()
      }

      if (failed) {
        this.loadError = t('marketsPage.loadError')
      } else {
        this.lastUpdated = Date.now()
      }

      this.loading = false
      this.refreshing = false
    },
    selectPair (value) {
      this.pair = resolveTradingPair(value)
      this.syncQuery()
    },
    selectInterval (value) {
      this.interval = resolveChartInterval(value)
      this.syncQuery()
    },
    syncQuery () {
      if (this.$route.query.pair === this.pair && this.$route.query.interval === this.interval) return
      this.$router.replace({
        query: { ...this.$route.query, pair: this.pair, interval: this.interval },
        hash: this.$route.hash
      })
    }
  }
}
</script>

<style scoped>
.markets-warning {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
  padding: 0.4rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.markets-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  align-items: start;
  gap: var(--space-4);
}

.markets-side {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.markets-cta__body {
  padding: 0.7rem 1rem 0.8rem;
}

.markets-cta__body p {
  margin: 0 0 0.6rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.markets-cta__actions {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-bottom: 0.6rem;
}

.markets-cta__button {
  width: 100%;
}

.markets-tools-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  align-items: start;
  gap: var(--space-3);
}

.markets-resources__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: var(--space-4);
  padding: 0.9rem 1rem 1rem;
}

.markets-resources__item h3 {
  margin: 0 0 0.25rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.markets-resources__item p {
  margin: 0 0 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.markets-resources__item a {
  display: block;
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.markets-resources__item a + a {
  margin-top: 0.25rem;
}

.markets-resources__item a:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

@media (max-width: 1023px) {
  .markets-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .markets-side {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
  }
}

@media (max-width: 799px) {
  .markets-side {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 599px) {
  .markets-tools-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
