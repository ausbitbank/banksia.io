<template>
  <div class="dw-he">
    <q-card-section class="home-panel__head dw-he__head">
      <div>
        <div class="home-eyebrow">Hive-Engine</div>
        <h2 class="home-panel__title">{{ title }}</h2>
      </div>
      <q-btn
        flat
        round
        dense
        icon="refresh"
        :aria-label="$t('widgetHiveEngineWatchlist.refreshAria')"
        :title="$t('widgetHiveEngineWatchlist.refreshAria')"
        :loading="loading"
        @click="refresh"
      />
    </q-card-section>

    <dashboard-widget-state v-if="state === 'loading'" state="loading" />

    <dashboard-widget-state
      v-else-if="state === 'error'"
      state="error"
      :error="loadError || $t('widgetHiveEngineWatchlist.loadError')"
      @retry="refresh"
    />

    <template v-else>
      <q-card-section v-if="state === 'stale' && loadError" class="dw-he__warn" role="status">
        <q-icon name="warning" size="15px" aria-hidden="true" />
        <span>{{ loadError }}</span>
      </q-card-section>

      <q-card-section v-if="!summary.hasData" class="home-panel__state">
        <q-icon :name="normalizedSymbols.length ? 'token' : 'tune'" size="22px" aria-hidden="true" />
        <span v-if="!normalizedSymbols.length">{{ $t('widgetHiveEngineWatchlist.noTokens') }}</span>
        <span v-else>{{ $t('widgetHiveEngineWatchlist.noData') }}</span>
        <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('widgetHiveEngineWatchlist.retry')" @click="refresh" />
      </q-card-section>

      <template v-else>
        <q-card-section class="dw-he__body">
          <ul class="dw-he__list">
            <li v-for="row in summary.rows" :key="row.symbol">
              <router-link :to="row.link" class="dw-he__row">
                <span class="dw-he__ident">
                  <span class="dw-he__symbol">{{ row.symbol }}</span>
                  <span class="dw-he__volume">{{ volumeLabel(row) }}</span>
                </span>
                <span class="dw-he__market">
                  <span class="dw-he__price">{{ formatPrice(row.priceQuote) }}</span>
                  <span class="dw-he__change" :class="changeClass(row)">
                    <q-icon :name="changeIcon(row)" size="13px" aria-hidden="true" />
                    {{ changeLabel(row) }}
                  </span>
                </span>
                <span v-if="showBalances && summary.hasBalances" class="dw-he__balance">
                  <span class="dw-he__balance-amount">{{ formatAmount(row.balance) }} {{ row.symbol }}</span>
                  <span v-if="row.valueQuote !== null" class="dw-he__balance-value">
                    ≈ {{ formatAmount(row.valueHive !== null ? row.valueHive : row.valueQuote) }} {{ row.quoteLabel }}
                  </span>
                  <span v-else class="dw-he__balance-value">{{ $t('widgetHiveEngineWatchlist.noMarketPrice') }}</span>
                </span>
              </router-link>
            </li>
          </ul>

          <p v-if="showBalances && !accountName" class="dw-he__note">
            {{ $t('widgetHiveEngineWatchlist.loginForBalances') }}
          </p>
          <p v-else-if="showBalances && accountName && !summary.hasBalances" class="dw-he__note">
            {{ $t('widgetHiveEngineWatchlist.noBalances', { account: '@' + accountName }) }}
          </p>
        </q-card-section>

        <q-card-section class="home-panel__footer dw-he__footer">
          <span v-if="showBalances && summary.hasBalances">
            {{ $t('widgetHiveEngineWatchlist.totalHive', { amount: formatAmount(summary.totalValueHive) }) }}
            <template v-if="summary.totalValueHbd > 0">
              · {{ $t('widgetHiveEngineWatchlist.totalHbd', { amount: formatAmount(summary.totalValueHbd) }) }}
            </template>
          </span>
          <div class="dw-he__links">
            <router-link to="/markets">{{ $t('home.links.markets') }}</router-link>
            <q-btn
              flat
              dense
              no-caps
              size="sm"
              color="primary"
              icon="refresh"
              :label="$t('widgetHiveEngineWatchlist.refresh')"
              :loading="loading"
              @click="refresh"
            />
          </div>
        </q-card-section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.dw-he {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dw-he__head {
  align-items: flex-start;
}

.dw-he__warn {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 1rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.dw-he__body {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding-top: 0.55rem;
}

.dw-he__list {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.dw-he__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.15rem 0.5rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text);
  text-decoration: none;
}

.dw-he__row:hover,
.dw-he__row:focus-visible {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
  text-decoration: none;
}

.dw-he__ident {
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
  min-width: 0;
}

.dw-he__symbol {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.dw-he__volume {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.dw-he__market {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.08rem;
}

.dw-he__price {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dw-he__change {
  display: inline-flex;
  align-items: center;
  gap: 0.14rem;
  padding: 0.1rem 0.4rem;
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dw-he__change.is-up {
  background: color-mix(in srgb, var(--c-positive) 14%, transparent);
  color: var(--c-positive);
}

.dw-he__change.is-down {
  background: color-mix(in srgb, var(--c-negative) 14%, transparent);
  color: color-mix(in srgb, var(--c-negative) 85%, var(--c-text));
}

.dw-he__change.is-flat {
  background: color-mix(in srgb, var(--c-text) 7%, transparent);
  color: var(--c-text-muted);
}

.dw-he__change.is-muted {
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
  color: var(--c-text-faint);
}

.dw-he__balance {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  grid-column: 1 / -1;
  min-width: 0;
  padding-top: 0.2rem;
  border-top: 1px dashed var(--border-subtle);
  font-size: var(--fs-2xs);
}

.dw-he__balance-amount {
  color: var(--c-text-muted);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.dw-he__balance-value {
  color: var(--c-text-faint);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dw-he__note {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.dw-he__footer {
  align-items: center;
}

.dw-he__links {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
}

@media (max-width: 479px) {
  .dw-he__balance {
    flex-wrap: wrap;
  }
}
</style>

<script>
import { t } from 'src/i18n'
import DashboardWidgetState from 'components/dashboard/DashboardWidgetState.vue'
import { useSignedInUsername } from 'src/composables/useAccountWidget'
import { getHiveEngine } from 'src/services/hive/hiveEngine'
import { hiveEngineWatchlistSummary } from 'src/services/hive/hiveEngineWatchlist'
import { formatAmount, formatPrice, formatSignedPercent, formatVolume } from 'src/services/market/market'

const MAX_SYMBOLS = 8

export default {
  name: 'WidgetHiveEngineWatchlist',
  components: { DashboardWidgetState },
  props: {
    account: { type: String, default: '' },
    symbols: { type: Array, default: () => ['SWAP.HIVE', 'DEC', 'LEO'] },
    showBalances: { type: Boolean, default: true },
    limit: { type: Number, default: 6 }
  },
  data () {
    return {
      metrics: [],
      balances: [],
      loading: true,
      loaded: false,
      loadError: '',
      updatedAt: 0,
      reloadToken: 0,
      balancesAccount: null
    }
  },
  computed: {
    accountName () {
      const explicit = String(this.account || '').replace(/^@/, '').trim().toLowerCase()
      return explicit || String(useSignedInUsername(this) || '').replace(/^@/, '').trim().toLowerCase()
    },
    normalizedSymbols () {
      const seen = new Set()
      const result = []
      for (const raw of Array.isArray(this.symbols) ? this.symbols : []) {
        const symbol = String(raw ?? '').trim().toUpperCase()
        if (!symbol || seen.has(symbol)) continue
        seen.add(symbol)
        result.push(symbol)
        if (result.length >= MAX_SYMBOLS) break
      }
      return result
    },
    queryLimit () {
      return Math.max(1, this.normalizedSymbols.length)
    },
    summary () {
      return hiveEngineWatchlistSummary({
        metrics: this.metrics,
        balances: this.balances,
        symbols: this.normalizedSymbols,
        limit: this.limit
      })
    },
    title () {
      return this.accountName ? '@' + this.accountName : t('widgetHiveEngineWatchlist.l2Watchlist')
    },
    state () {
      if (this.loading && !this.loaded) return 'loading'
      if (!this.loaded) return 'error'
      return this.loadError ? 'stale' : 'ready'
    }
  },
  watch: {
    accountName () {
      this.reload()
    },
    showBalances () {
      this.reload()
    },
    limit () {
      this.reload()
    },
    symbols: {
      deep: true,
      handler () {
        this.reload()
      }
    }
  },
  mounted () {
    this.reload()
  },
  methods: {
    formatAmount,
    formatPrice,
    refresh () {
      this.reload()
    },
    async reload () {
      const token = ++this.reloadToken
      const account = this.accountName
      const wasLoaded = this.loaded
      this.loading = !this.loaded
      this.loadError = ''
      const symbols = this.normalizedSymbols
      if (!symbols.length) {
        this.metrics = []
        this.balances = []
        this.loaded = true
        this.loading = false
        return
      }
      const engine = getHiveEngine()
      const withBalances = Boolean(this.accountName && this.showBalances)

      // Do not keep the previous account's token rows visible while the new
      // query runs. A refresh for the same account keeps its rows so a
      // failed refresh can honestly say it is showing the last values.
      if (this.balancesAccount !== account) {
        this.balancesAccount = account
        this.balances = []
      }
      if (!withBalances) this.balances = []
      const requests = [
        engine.find('market', 'metrics', { symbol: { $in: symbols } }, this.queryLimit)
      ]
      if (withBalances) {
        requests.push(engine.find('tokens', 'balances', {
          account: this.accountName,
          symbol: { $in: symbols }
        }, this.queryLimit))
      }

      const results = await Promise.allSettled(requests)
      if (token !== this.reloadToken || account !== this.accountName) return
      const metricsResult = results[0]
      let failed = false

      if (metricsResult.status === 'fulfilled') {
        this.metrics = Array.isArray(metricsResult.value) ? metricsResult.value : []
      } else {
        failed = true
      }

      if (withBalances) {
        const balancesResult = results[1]
        if (balancesResult.status === 'fulfilled') {
          this.balances = Array.isArray(balancesResult.value) ? balancesResult.value : []
        } else {
          failed = true
        }
      } else {
        this.balances = []
      }

      const anyFulfilled = results.some(result => result.status === 'fulfilled')
      if (anyFulfilled) this.loaded = true
      if (failed) {
        this.loadError = anyFulfilled
          ? (wasLoaded
              ? t('widgetHiveEngineWatchlist.staleError')
              : t('widgetHiveEngineWatchlist.partialError'))
          : t('widgetHiveEngineWatchlist.unavailableError')
      }

      this.loading = false
      this.updatedAt = Date.now()
    },
    changeLabel (row) {
      return row.change24h === null ? '—' : formatSignedPercent(row.change24h, 2)
    },
    changeIcon (row) {
      if (row.change24h === null) return 'remove'
      if (row.change24h > 0) return 'north_east'
      if (row.change24h < 0) return 'south_east'
      return 'remove'
    },
    changeClass (row) {
      if (row.change24h === null) return 'is-muted'
      if (row.change24h > 0) return 'is-up'
      if (row.change24h < 0) return 'is-down'
      return 'is-flat'
    },
    volumeLabel (row) {
      if (!row.hasMarket) return t('widgetHiveEngineWatchlist.noMarket')
      if (row.volume === null) return t('widgetHiveEngineWatchlist.volumeUnavailable')
      return t('widgetHiveEngineWatchlist.volume', { volume: formatVolume(row.volume), quote: row.quoteLabel })
    }
  }
}
</script>
