<template>
  <q-card flat bordered class="home-card home-panel home-market">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ $t('homeMarketCard.eyebrow') }}</div>
        <h2 class="home-panel__title">{{ $t('homeMarketCard.coinPrices') }}</h2>
      </div>
      <div class="home-panel__actions">
        <q-btn
          v-if="!configured"
          flat
          dense
          round
          icon="tune"
          :aria-label="$t('homeMarketCard.customizeCoinsTitle')"
          :title="$t('homeMarketCard.customizeCoinsTitle')"
          @click="openSettings"
        />
        <q-btn flat dense round icon="refresh" :aria-label="$t('homeMarketCard.refreshPrices')" :title="$t('homeMarketCard.refreshPrices')" :loading="refreshing" @click="loadPrices({ force: true })" />
        <router-link to="/markets" class="home-panel__link">{{ $t('homeMarketCard.markets') }}</router-link>
      </div>
    </q-card-section>

    <q-dialog v-model="settingsOpen">
      <q-card class="home-market-settings">
        <q-card-section class="home-market-settings__head">
          <div>
            <div class="home-eyebrow">{{ $t('homeMarketCard.customize') }}</div>
            <div class="home-panel__title">{{ $t('homeMarketCard.coinsAndCurrency') }}</div>
          </div>
          <q-btn flat dense round icon="close" :aria-label="$t('homeMarketCard.close')" v-close-popup />
        </q-card-section>

        <q-card-section class="home-market-settings__body">
          <div class="home-market-settings__label">{{ $t('homeMarketCard.quoteCurrency') }}</div>
          <q-select
            v-model="draftCurrency"
            :options="currencyOptions"
            emit-value
            map-options
            dense
            outlined
            options-dense
            :aria-label="$t('homeMarketCard.quoteCurrency')"
          />
          <div v-if="draftIsForex" class="home-market-settings__note">
            {{ $t('homeMarketCard.forexNote', { currency: draftCurrency.toUpperCase() }) }}
          </div>

          <div class="home-market-settings__label">
            {{ $t('homeMarketCard.coins') }}
            <span class="home-market-settings__hint">{{ draftCoinIds.length }}/{{ maxCoins }}</span>
          </div>
          <div v-if="compact && draftCoinIds.length > 4" class="home-market-settings__note">
            {{ $t('homeMarketCard.compactFirst4') }}
          </div>

          <div v-if="draftCoinIds.length" class="home-market-settings__selected">
            <q-chip
              v-for="id in draftCoinIds"
              :key="id"
              dense
              removable
              :disable="draftCoinIds.length <= minCoins"
              :aria-label="$t('homeMarketCard.removeCoinAria', { coin: coinLabel(id) })"
              class="home-market-settings__chip"
              @remove="toggleDraftCoin(id)"
            >
              {{ coinLabel(id) }}
            </q-chip>
          </div>

          <q-input
            v-model="searchQuery"
            dense
            outlined
            clearable
            debounce="300"
            :placeholder="$t('homeMarketCard.searchPlaceholder')"
            :aria-label="$t('homeMarketCard.searchAria')"
            class="home-market-settings__search"
            @update:model-value="onSearchInput"
          >
            <template #prepend>
              <q-icon name="search" size="18px" />
            </template>
            <template #append>
              <q-spinner v-if="searching" size="16px" />
            </template>
          </q-input>

          <div class="home-market-settings__coins">
            <template v-if="searchResults.length">
              <button
                v-for="coin in searchResults"
                :key="coin.id"
                type="button"
                class="home-market-settings__option"
                :class="{ 'is-selected': draftCoinIds.includes(coin.id) }"
                :disabled="isAddDisabled(coin.id)"
                @click="toggleDraftCoin(coin.id)"
              >
                <span class="home-market-settings__option-symbol">{{ coin.symbol || '?' }}</span>
                <span class="home-market-settings__option-name">{{ coin.name }}</span>
                <q-icon
                  :name="draftCoinIds.includes(coin.id) ? 'check' : 'add'"
                  size="16px"
                  aria-hidden="true"
                />
              </button>
            </template>
            <template v-else>
              <button
                v-for="coin in suggestedCoins"
                :key="coin.id"
                type="button"
                class="home-market-settings__option"
                :class="{ 'is-selected': draftCoinIds.includes(coin.id) }"
                :disabled="isAddDisabled(coin.id)"
                @click="toggleDraftCoin(coin.id)"
              >
                <span class="home-market-settings__option-symbol">{{ coin.symbol || '?' }}</span>
                <span class="home-market-settings__option-name">{{ coin.name }}</span>
                <q-icon
                  :name="draftCoinIds.includes(coin.id) ? 'check' : 'add'"
                  size="16px"
                  aria-hidden="true"
                />
              </button>
            </template>
          </div>

          <div v-if="searchError" class="home-market-settings__note">
            {{ searchError }}
          </div>
          <div v-else-if="searchQuery.trim().length >= 2 && !searching && searchResults.length === 0 && !searchError" class="home-market-settings__note">
            {{ $t('homeMarketCard.noCoinFound', { query: searchQuery.trim() }) }}
          </div>
        </q-card-section>

        <q-card-actions align="right" class="home-market-settings__actions">
          <q-btn flat no-caps :label="$t('homeMarketCard.reset')" @click="resetDraft" />
          <q-btn color="primary" no-caps :label="$t('homeMarketCard.save')" @click="saveSettings" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <div v-if="staleAt" class="home-panel__notice">
      <data-notice
        variant="stale"
        :message="offline ? $t('homeMarketCard.offlinePrices') : $t('homeMarketCard.refreshFailed')"
        :updated-at="updatedAt || staleAt"
        :action-label="$t('homeMarketCard.retry')"
        @action="loadPrices({ force: true })"
      />
    </div>

    <q-card-section v-if="loading && coins.length === 0" class="home-panel__body">
      <div v-for="i in 4" :key="i" class="home-market-skeleton">
        <q-skeleton type="circle" size="26px" />
        <div class="home-market-skeleton__body">
          <q-skeleton type="text" width="35%" />
          <q-skeleton type="text" width="22%" />
        </div>
        <q-skeleton type="text" width="60px" />
      </div>
    </q-card-section>

    <q-card-section v-else-if="error && coins.length === 0" class="home-panel__state">
      <q-icon name="cloud_off" size="24px" color="orange" aria-hidden="true" />
      <span>{{ $t('homeMarketCard.priceUnavailable') }}</span>
      <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('homeMarketCard.retry')" @click="loadPrices({ force: true })" />
    </q-card-section>

    <template v-else>
      <div class="home-market-list">
        <component
          :is="coin.to ? 'router-link' : 'a'"
          v-for="coin in visibleRows"
          :key="coin.id"
          v-bind="coin.linkProps"
          class="home-market-row"
          :class="{ 'home-market-row--hive': coin.isHive }"
          :title="coin.title"
          :aria-label="coin.ariaLabel"
        >
          <q-avatar size="28px">
            <q-img :src="coin.image" :alt="$t('homeMarketCard.coinLogoAlt', { coin: coin.name })" />
          </q-avatar>
          <div class="home-market-row__name">
            <span class="home-market-row__symbol">{{ coin.symbol }}</span>
            <span class="home-market-row__coin">{{ coin.name }}</span>
          </div>
          <sparkline
            v-if="coin.sparkline"
            :data="coin.sparkline"
            :width="160"
            :height="30"
            :stroke="coin.stroke"
            fill="none"
            animate
            class="home-market-row__spark"
          />
          <div class="home-market-row__quote">
            <span class="home-market-row__price">{{ coin.price }}</span>
            <span class="home-market-row__change" :class="coin.changeClass">
              <q-icon
                :name="coin.changeIcon"
                size="12px"
                class="home-market-row__arrow"
                aria-hidden="true"
              />
              {{ coin.change }}
            </span>
          </div>
          <q-icon
            :name="coin.to ? 'chevron_right' : 'open_in_new'"
            size="14px"
            class="home-market-row__external"
            aria-hidden="true"
          />
        </component>
      </div>

      <p v-if="hiddenRowCount" class="home-market__compact-note" role="status">
        {{ $t('homeMarketCard.compactNote', { visible: visibleRows.length, total: rows.length }) }}
      </p>

      <div v-if="error" class="home-market__error">
        <q-icon name="warning" size="14px" color="orange" aria-hidden="true" />
        {{ $t('homeMarketCard.lastRefreshFailed') }}
        <q-btn flat dense no-caps color="primary" :label="$t('homeMarketCard.retry')" @click="loadPrices({ force: true })" />
      </div>

      <q-card-section class="home-panel__footer home-market__footer">
        <span class="home-market__footer-links">
          <router-link to="/market">{{ $t('homeMarketCard.internalMarket') }}</router-link>
          <router-link to="/swap">{{ $t('homeMarketCard.crossChainSwap') }}</router-link>
          <router-link to="/markets#hbd-tools">{{ $t('homeMarketCard.hbdPeg') }}</router-link>
          <span v-if="satsLabel" class="home-market__sats" :title="$t('homeMarketCard.satsTitle')">
            <q-icon name="bolt" size="12px" aria-hidden="true" />
            {{ satsLabel }}
          </span>
          <span>{{ $t('homeMarketCard.changeLabel', { currency: activeCurrency.toUpperCase() }) }}<template v-if="isForex"> {{ $t('homeMarketCard.viaUsd') }}</template></span>
        </span>
        <span>{{ $t('homeMarketCard.viaCoinGecko') }}<span v-if="updatedLabel"> · {{ updatedLabel }}</span></span>
      </q-card-section>
    </template>
  </q-card>
</template>

<style scoped>
.home-market-list {
  display: flex;
  flex-direction: column;
}

.home-market-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.58rem 1rem;
  border-top: 1px solid var(--border-subtle);
  color: inherit;
  text-decoration: none;
  transition: background-color 160ms ease;
}

.home-market-row::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 2px;
  background: var(--c-link);
  opacity: 0;
  transition: opacity 160ms ease;
}

.home-market-row:hover::before,
.home-market-row:focus-visible::before {
  opacity: 1;
}

.home-market-row:visited {
  color: inherit;
}

.home-market-row:first-child {
  border-top: 0;
}

.home-market-row:hover {
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.home-market-row__name {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.home-market-row__symbol {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.home-market-row--hive .home-market-row__symbol {
  color: var(--c-link-hover);
}

.home-market-row__coin {
  overflow: hidden;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.home-market-row__spark {
  /* The SVG has an intrinsic 160px width. Without an explicit CSS width the
     flex allocation grows the box but leaves the drawing at its intrinsic size
     and left-aligned, so the chart drifts over the name when the row narrows.
     Let the element fill its flex share and shrink with it instead. */
  flex: 1 1 30%;
  width: 100%;
  min-width: 48px;
  max-width: 220px;
  height: 30px;
  opacity: 0.9;
  transition: opacity 160ms ease;
}

.home-market-row:hover .home-market-row__spark {
  opacity: 1;
}

.home-market-row__quote {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.05rem;
  min-width: 76px;
}

.home-market-row__price {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.home-market-row__change {
  display: inline-flex;
  align-items: center;
  gap: 0.1rem;
  font-size: var(--fs-2xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.home-market-row__arrow {
  margin-right: -1px;
}

.home-market-row__external {
  flex: none;
  color: var(--c-text-faint);
}

.home-market__compact-note {
  margin: 0;
  padding: 0.45rem 0.8rem 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.35;
  text-align: center;
}

.home-market__error {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  flex-wrap: wrap;
  padding: 0.35rem 0.8rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.home-market__footer-links {
  display: flex;
  align-items: center;
  gap: 0.25rem 0.8rem;
  flex-wrap: wrap;
}

.home-market__sats {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  color: var(--c-warning-soft);
  font-variant-numeric: tabular-nums;
}

.home-market-settings {
  width: min(420px, 92vw);
}

.home-market-settings__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
}

.home-market-settings__body {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.home-market-settings__label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: 0.35rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.home-market-settings__hint {
  color: var(--c-text-faint);
  font-weight: 500;
}

.home-market-settings__note {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.3;
}

.home-market-settings__selected {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.home-market-settings__chip {
  margin: 0;
}

.home-market-settings__search {
  margin-top: 0.15rem;
}

.home-market-settings__coins {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  max-height: 34vh;
  overflow-y: auto;
}

.home-market-settings__option {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.38rem 0.5rem;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--c-text-soft);
  font: inherit;
  font-size: var(--fs-xs);
  text-align: left;
  cursor: pointer;
}

.home-market-settings__option:hover:not(:disabled),
.home-market-settings__option:focus-visible {
  background: color-mix(in srgb, var(--c-text) 6%, transparent);
}

.home-market-settings__option:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.home-market-settings__option.is-selected {
  color: var(--c-link-hover);
}

.home-market-settings__option-symbol {
  flex: none;
  width: 4.2rem;
  overflow: hidden;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.home-market-settings__option-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.home-market-settings__actions {
  padding: 0.35rem 0.75rem 0.6rem;
}

.home-market-skeleton {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.55rem 0;
}

.home-market-skeleton__body {
  flex: 1;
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

@media (max-width: 599px) {
  .home-market-row {
    padding: 0.55rem 0.8rem;
  }

  .home-market-row__external {
    display: none;
  }
}

@media (max-width: 479px) {
  .home-market-row__spark {
    display: none;
  }
}
</style>

<script>
import dayjs from 'src/utils/dayjs'
import Sparkline from 'components/Sparkline.vue'
import {
  changeClass,
  changeDirection,
  formatMoney,
  sortMarketCoins
} from 'src/services/home/home'
import { formatPercent } from 'src/utils/format'
import DataNotice from 'components/ui/DataNotice.vue'
import { loadSnapshot, saveSnapshot } from 'src/services/snapshots'
import { getHomeSnapshot, whenHomeSnapshot } from 'src/services/home/homeSnapshot'
import { formatSats, satsRatesFromPrices } from 'src/services/lightning'
import { getHivePrices } from 'src/services/prices'
import { t } from 'src/i18n'
import {
  HOME_MARKET_COIN_SUGGESTIONS,
  HOME_MARKET_CURRENCIES,
  MAX_HOME_MARKET_COINS,
  MIN_HOME_MARKET_COINS,
  buildMarketUrl,
  convertCoinPrices,
  currencySymbol,
  defaultHomeMarketPrefs,
  homeMarketSnapshotKey,
  isForexCurrency,
  loadForexRate,
  loadHomeMarketPrefs,
  orderCoinIds,
  saveHomeMarketPrefs,
  satsPerHiveFromCoins,
  searchCoins,
  toggleCoinId
} from 'src/services/home/homeMarket'

const MARKET_LINKS = {
  hive: {
    to: '/markets?pair=BINANCE:HIVEUSDT',
    titleKey: 'homeMarketCard.hiveMarketTitle'
  },
  hive_dollar: {
    to: '/markets#hbd-tools',
    titleKey: 'homeMarketCard.hbdMarketTitle'
  }
}

const MARKET_FETCH_TIMEOUT_MS = 8000

/** The widget owns this fetch, so it also owns the timeout. */
async function fetchMarketWithTimeout (url) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), MARKET_FETCH_TIMEOUT_MS)
  try {
    return await fetch(url, { signal: controller.signal })
  } finally {
    clearTimeout(timeout)
  }
}

export default {
  name: 'homeMarketCard',
  components: { Sparkline, DataNotice },
  props: {
    // Widget-level coin list; falls back to the legacy homeMarketPrefs.
    coinIds: { type: Array, default: () => [] },
    // Widget-level quote currency; falls back to the legacy homeMarketPrefs.
    currency: { type: String, default: '' },
    // Limit the list to four rows for narrow slots.
    compact: { type: Boolean, default: false }
  },
  data () {
    // Guests (and the front page) use the legacy per-browser preferences;
    // a configured dashboard widget overrides them through props.
    const prefs = loadHomeMarketPrefs()
    return {
      coins: [],
      loading: true,
      refreshing: false,
      error: '',
      updatedAt: null,
      staleAt: null,
      satsPerHive: null,
      // Chosen coins/currency when the widget is not configured by settings.
      selection: { coinIds: prefs.coinIds, currency: prefs.currency },
      settingsOpen: false,
      draftCoinIds: [...prefs.coinIds],
      draftCurrency: prefs.currency,
      suggestedCoins: HOME_MARKET_COIN_SUGGESTIONS,
      searchQuery: '',
      searchResults: [],
      searching: false,
      searchError: '',
      searchToken: 0,
      requestToken: 0,
      appliedSelectionKey: '',
      maxCoins: MAX_HOME_MARKET_COINS,
      minCoins: MIN_HOME_MARKET_COINS
    }
  },
  computed: {
    configuredCoinIds () {
      if (!Array.isArray(this.coinIds)) return []
      const valid = this.coinIds
        .map(id => String(id || '').trim().toLowerCase())
        .filter(Boolean)
      return valid.length ? orderCoinIds(valid) : []
    },
    // A widget configured by its settings is read-only here: the dashboard's
    // configure dialog owns it, so the in-card tune button is hidden.
    configured () {
      return this.configuredCoinIds.length > 0 || Boolean(this.currency)
    },
    activeCoinIds () {
      const configured = this.configuredCoinIds
      return orderCoinIds(configured.length ? configured : this.selection.coinIds)
    },
    activeCurrency () {
      return (this.configured && this.currency) || this.selection.currency
    },
    selectionKey () {
      return JSON.stringify([this.activeCoinIds, this.activeCurrency])
    },
    offline () {
      return this.$online ? !this.$online.online : (typeof navigator !== 'undefined' && navigator.onLine === false)
    },
    currencyOptions () {
      return HOME_MARKET_CURRENCIES.map(entry => ({
        value: entry.id,
        label: entry.label + ' (' + entry.symbol + ')'
      }))
    },
    symbol () {
      return currencySymbol(this.activeCurrency)
    },
    isForex () {
      return isForexCurrency(this.activeCurrency)
    },
    draftIsForex () {
      return isForexCurrency(this.draftCurrency)
    },
    visibleRows () {
      return this.compact ? this.rows.slice(0, 4) : this.rows
    },
    hiddenRowCount () {
      return Math.max(0, this.rows.length - this.visibleRows.length)
    },
    rows () {
      return sortMarketCoins(this.coins, this.activeCoinIds).map(coin => {
        const change = Number(coin.price_change_percentage_24h)
        const marketLink = MARKET_LINKS[coin.id]
        const priceLabel = formatMoney(coin.current_price, this.symbol)
        const changeLabel = formatPercent(change, { signed: true, digits: 2 })
        const baseAria = this.$t('homeMarketCard.priceAria', { coin: coin.name, price: priceLabel, change: changeLabel })
        const linkTitle = marketLink?.to ? this.$t(marketLink.titleKey) : ''

        return {
          id: coin.id,
          symbol: String(coin.symbol || '').toUpperCase(),
          name: coin.name,
          image: coin.image,
          isHive: coin.id === 'hive' || coin.id === 'hive_dollar',
          price: priceLabel,
          change: changeLabel,
          changeClass: changeClass(change),
          changeIcon: changeDirection(change) === 'up' ? 'north_east' : changeDirection(change) === 'down' ? 'south_east' : 'remove',
          sparkline: coin.sparkline_in_7d && coin.sparkline_in_7d.price,
          stroke: change < 0 ? '#ef5350' : '#66bb6a',
          to: marketLink?.to || '',
          linkProps: marketLink?.to
            ? { to: marketLink.to }
            : {
                href: 'https://www.coingecko.com/en/coins/' + coin.id,
                target: '_blank',
                rel: 'noopener noreferrer'
              },
          title: linkTitle || this.$t('homeMarketCard.marketCapTitle', {
            coin: coin.name,
            marketCap: formatMoney(coin.market_cap, this.symbol),
            volume: formatMoney(coin.total_volume, this.symbol)
          }),
          ariaLabel: marketLink?.to ? baseAria + '. ' + linkTitle : baseAria
        }
      })
    },
    updatedLabel () {
      return this.updatedAt ? dayjs.utc(this.updatedAt).fromNow() : ''
    },
    satsLabel () {
      const rate = Number(this.satsPerHive)
      return Number.isFinite(rate) && rate > 0 ? this.$t('homeMarketCard.satsRate', { sats: formatSats(Math.round(rate)) }) : ''
    }
  },
  watch: {
    selectionKey (key) {
      if (key === this.appliedSelectionKey) return
      this.appliedSelectionKey = key
      this.reloadForSelection()
    }
  },
  created () {
    this.appliedSelectionKey = this.selectionKey
    if (this.applySnapshot(getHomeSnapshot())) return
    whenHomeSnapshot({ timeoutMs: 400 }).then(snapshot => {
      if (!this.coins.length) this.applySnapshot(snapshot)
    })
  },
  mounted () {
    this.loadPrices()
  },
  methods: {
    async reloadForSelection () {
      // The old rows are quoted in the previous currency and may belong to
      // other coins, so never leave them on screen while the new set loads.
      this.coins = []
      this.updatedAt = null
      this.staleAt = null
      this.error = ''
      this.satsPerHive = null
      await this.loadPrices({ force: true })
    },
    applySnapshot (snapshot) {
      const market = snapshot?.market
      if (!market?.coins?.length) return false
      if (market.currency !== this.activeCurrency) return false
      if (market.coinIds && market.coinIds.join(',') !== this.activeCoinIds.join(',')) return false
      this.coins = market.coins
      this.updatedAt = Number(snapshot.generatedAt) || Date.now()
      this.satsPerHive = satsPerHiveFromCoins(market.coins) || this.satsPerHive
      this.loading = false
      return true
    },
    prefs () {
      return { coinIds: this.activeCoinIds, currency: this.activeCurrency }
    },
    openSettings () {
      this.draftCoinIds = [...this.activeCoinIds]
      this.draftCurrency = this.activeCurrency
      this.searchQuery = ''
      this.searchResults = []
      this.searchError = ''
      this.settingsOpen = true
    },
    toggleDraftCoin (id) {
      this.draftCoinIds = toggleCoinId(this.draftCoinIds, id)
    },
    isAddDisabled (id) {
      return !this.draftCoinIds.includes(id) && this.draftCoinIds.length >= this.maxCoins
    },
    /** Known display name for a stored id, falling back to the raw coin id. */
    coinLabel (id) {
      const known = this.suggestedCoins.find(coin => coin.id === id) ||
        this.searchResults.find(coin => coin.id === id) ||
        this.coins.find(coin => coin.id === id)
      if (!known) return id
      const symbol = String(known.symbol || '').toUpperCase()
      return symbol ? symbol + ' · ' + known.name : known.name
    },
    async onSearchInput (value) {
      const query = String(value || '').trim()
      this.searchError = ''
      if (query.length < 2) {
        this.searchResults = []
        this.searching = false
        return
      }
      const token = ++this.searchToken
      this.searching = true
      try {
        const results = await searchCoins(query)
        if (token !== this.searchToken) return
        this.searchResults = results
      } catch (error) {
        if (token !== this.searchToken) return
        console.error('Coin search failed', error)
        this.searchResults = []
        this.searchError = t('homeMarketCard.searchUnavailable')
      } finally {
        if (token === this.searchToken) this.searching = false
      }
    },
    resetDraft () {
      const defaults = defaultHomeMarketPrefs()
      this.draftCoinIds = defaults.coinIds
      this.draftCurrency = defaults.currency
    },
    async saveSettings () {
      this.selection = {
        coinIds: orderCoinIds(this.draftCoinIds),
        currency: this.draftCurrency
      }
      saveHomeMarketPrefs({ coinIds: this.selection.coinIds, currency: this.selection.currency })
      this.settingsOpen = false
      // Mark the new key before the watcher runs so this save does not start a
      // second, duplicate fetch.
      this.appliedSelectionKey = this.selectionKey
      // The previous mix is no longer relevant, so start from a clean slate.
      this.coins = []
      this.updatedAt = null
      this.staleAt = null
      await this.loadPrices({ force: true })
    },
    async loadPrices ({ force = false } = {}) {
      const token = ++this.requestToken
      const prefs = this.prefs()
      const snapshotKey = homeMarketSnapshotKey(prefs)
      const hasCoins = this.coins.length > 0
      if (hasCoins) this.refreshing = true
      else this.loading = true
      this.error = ''

      try {
        const [response, forex] = await Promise.all([
          fetchMarketWithTimeout(buildMarketUrl(prefs)),
          this.isForex
            ? loadForexRate(this.activeCurrency, force ? { now: Date.now(), ttlMs: 0 } : {})
            : Promise.resolve(null)
        ])
        if (token !== this.requestToken) return
        if (!response.ok) throw new Error('HTTP ' + response.status)
        const data = await response.json()
        if (token !== this.requestToken) return
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error('Empty price response')
        }
        const coins = this.isForex ? convertCoinPrices(data, forex) : data
        this.coins = coins
        // Prefer the rows we already fetched; only ask the shared price feed
        // when the selection has no Bitcoin row to compare against.
        this.satsPerHive = satsPerHiveFromCoins(coins) || this.satsPerHive
        if (!this.satsPerHive) this.loadSatsRate(force)
        this.updatedAt = Date.now()
        this.staleAt = null
        saveSnapshot(snapshotKey, { coins, updatedAt: this.updatedAt, forexRate: forex || null })
      } catch (error) {
        if (token !== this.requestToken) return
        console.error('Failed to load home prices', error)
        if (this.coins.length) {
          this.staleAt = Date.now()
        } else if (!this.restoreSnapshot()) {
          this.error = t('homeMarketCard.priceUnavailable')
        }
      } finally {
        if (token === this.requestToken) {
          this.loading = false
          this.refreshing = false
        }
      }
    },
    restoreSnapshot () {
      const snapshot = loadSnapshot(homeMarketSnapshotKey(this.prefs()))
      const data = snapshot?.data
      if (!Array.isArray(data?.coins) || !data.coins.length) return false
      this.coins = data.coins
      this.updatedAt = Number(data.updatedAt) || snapshot.savedAt
      this.satsPerHive = satsPerHiveFromCoins(data.coins) || this.satsPerHive
      this.staleAt = this.updatedAt
      this.error = ''
      return true
    },
    async loadSatsRate (force = false) {
      try {
        const prices = await getHivePrices(force ? { maxAge: 0 } : {})
        const rate = Number(satsRatesFromPrices(prices).satsPerHive)
        if (Number.isFinite(rate) && rate > 0) this.satsPerHive = rate
      } catch (error) {
        // The chip simply stays hidden; prices themselves are unaffected.
        console.error('Failed to load the HIVE sats rate', error)
      }
    }
  }
}
</script>
