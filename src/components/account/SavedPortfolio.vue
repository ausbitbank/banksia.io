<template>
  <section class="saved-portfolio" :aria-label="$t('savedPortfolio.ariaLabel')">
    <header class="saved-portfolio__head">
      <div>
        <h2 class="saved-portfolio__title">{{ $t('savedPortfolio.title') }}</h2>
        <p class="saved-portfolio__hint">
          {{ $t('savedPortfolio.hint') }}
        </p>
      </div>
      <q-btn
        flat
        dense
        no-caps
        color="primary"
        icon="refresh"
        :label="$t('moderationPage.refresh')"
        :loading="loading"
        :disable="!hasAccounts || loading"
        @click="loadPortfolio({ force: true })"
      />
    </header>

    <div v-if="loading && !loaded" class="saved-portfolio__state" role="status">
      <q-spinner color="primary" size="22px" />
      <span>{{ $t('savedPortfolio.loading') }}</span>
    </div>

    <template v-else-if="loaded">
      <p v-if="error" class="saved-portfolio__notice saved-portfolio__notice--error" role="alert">{{ error }}</p>
      <p v-if="globalPropsMissing && hasAccounts" class="saved-portfolio__notice">
        {{ $t('savedPortfolio.globalPropsMissing') }}
      </p>
      <p v-if="priceWarning && hasAccounts" class="saved-portfolio__notice">{{ priceWarning }}</p>

      <template v-if="hasAccounts">
        <div class="saved-portfolio__totals">
          <div class="saved-portfolio__total">
            <span class="saved-portfolio__label">{{ $t('savedPortfolio.combinedValue') }}</span>
            <span class="saved-portfolio__value">{{ totalsUsdLabel }}</span>
            <span v-if="hasPrices" class="saved-portfolio__sub">{{ priceSourceLabel }}</span>
          </div>
          <dl class="saved-portfolio__assets">
            <div>
              <dt>{{ $t('walletPage.liquidHiveLabel') }}</dt>
              <dd>{{ formatAsset(portfolio.totals.liquidHive) }}</dd>
            </div>
            <div>
              <dt>{{ $t('walletPage.liquidHbdLabel') }}</dt>
              <dd>{{ formatAsset(portfolio.totals.liquidHbd) }}</dd>
            </div>
            <div>
              <dt>HP</dt>
              <dd>{{ formatAsset(portfolio.totals.hp) }}</dd>
            </div>
            <div>
              <dt>{{ $t('walletPage.savingsHiveLabel') }}</dt>
              <dd>{{ formatAsset(portfolio.totals.savingsHive) }}</dd>
            </div>
            <div>
              <dt>{{ $t('walletPage.savingsHbdLabel') }}</dt>
              <dd>{{ formatAsset(portfolio.totals.savingsHbd) }}</dd>
            </div>
          </dl>
        </div>

        <p v-if="partialMessage" class="saved-portfolio__partial">{{ partialMessage }}</p>

        <ul class="saved-portfolio__list">
          <li v-for="row in portfolio.rows" :key="row.username" class="saved-portfolio__row">
            <template v-if="row.status === 'ready'">
              <div class="saved-portfolio__row-head">
                <span class="saved-portfolio__username">@{{ row.username }}</span>
                <span class="saved-portfolio__usd">{{ formatUsdValue(row.portfolio.totalUsd) }}</span>
              </div>
              <div class="saved-portfolio__row-assets">
                <span>HIVE {{ formatAsset(row.portfolio.liquidHive) }}</span>
                <span>HBD {{ formatAsset(row.portfolio.liquidHbd) }}</span>
                <span>HP {{ formatAsset(row.portfolio.stakedHive) }}</span>
                <span>
                  {{ $t('savedPortfolio.savingsRow', {
                    hive: formatAsset(row.portfolio.savingsHive),
                    hbd: formatAsset(row.portfolio.savingsHbd)
                  }) }}
                </span>
              </div>
            </template>
            <template v-else>
              <div class="saved-portfolio__row-head">
                <span class="saved-portfolio__username">@{{ row.username }}</span>
                <span class="saved-portfolio__failed">{{ $t('healthPage.unavailable') }}</span>
              </div>
              <p class="saved-portfolio__row-error">{{ row.error }}</p>
            </template>
          </li>
        </ul>
      </template>

      <p v-else class="saved-portfolio__empty">
        {{ $t('savedPortfolio.empty') }}
      </p>
    </template>
  </section>
</template>

<script>
import { fetchAccounts, fetchGlobalProps } from 'src/services/chain/chainData'
import { getHivePricesSnapshot } from 'src/services/prices'
import { aggregateSavedPortfolios } from 'src/services/wallet/savedPortfolio'
import { tidyNumber } from 'src/services/wallet/wallet'
import { formatUsd } from 'src/utils/format'
import { t } from 'src/i18n'

export default {
  name: 'SavedPortfolio',
  props: {
    accounts: {
      type: Array,
      default: () => []
    }
  },
  data () {
    return {
      loading: false,
      loaded: false,
      loadedKey: '',
      error: '',
      accountData: {},
      globalProps: null,
      priceSnapshot: { at: 0, value: null, source: '' }
    }
  },
  computed: {
    usernames () {
      const seen = new Set()
      const names = []
      for (const record of this.accounts) {
        const username = typeof record === 'string' ? record : record?.username
        if (!username) continue
        const key = String(username).toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        names.push(key)
      }
      return names
    },
    usernamesKey () {
      return this.usernames.join(',')
    },
    hasAccounts () {
      return this.usernames.length > 0
    },
    hivePriceUsd () {
      return Number(this.priceSnapshot?.value?.hive?.usd) || 0
    },
    hbdPriceUsd () {
      return Number(this.priceSnapshot?.value?.hive_dollar?.usd) || 0
    },
    portfolio () {
      return aggregateSavedPortfolios({
        accounts: this.usernames,
        accountData: this.accountData,
        globalProps: this.globalProps,
        hivePriceUsd: this.hivePriceUsd,
        hbdPriceUsd: this.hbdPriceUsd,
        hiveChange: this.priceSnapshot?.value?.hive?.usd_24h_change ?? null,
        hbdChange: this.priceSnapshot?.value?.hive_dollar?.usd_24h_change ?? null
      })
    },
    hasPrices () {
      return this.portfolio.hasPrices
    },
    totalsUsdLabel () {
      return this.hasPrices ? formatUsd(this.portfolio.totals.totalUsd) : '—'
    },
    priceSourceLabel () {
      const source = this.priceSnapshot?.source
      if (source === 'coingecko') return t('savedPortfolio.priceSourceCoinGecko')
      if (source === 'hive-median') return t('savedPortfolio.priceSourceHiveMedian')
      return t('savedPortfolio.priceSourceDefault')
    },
    priceWarning () {
      if (!this.hasAccounts || this.hasPrices) return ''
      return t('savedPortfolio.priceWarning')
    },
    globalPropsMissing () {
      return !this.globalProps || Boolean(this.globalProps.empty)
    },
    partialMessage () {
      const { failedCount, readyCount, rows } = this.portfolio
      if (failedCount === 0) return ''
      if (readyCount > 0) {
        return t('savedPortfolio.partialFailed', { failed: failedCount, total: rows.length })
      }
      return this.error ? '' : t('savedPortfolio.noAccountsLoaded')
    }
  },
  watch: {
    usernamesKey (value) {
      if (value !== this.loadedKey) this.loadPortfolio()
    }
  },
  mounted () {
    this.loadPortfolio()
  },
  methods: {
    formatAsset (value) {
      return tidyNumber(value, 3)
    },
    formatUsdValue (value) {
      return this.hasPrices ? formatUsd(value) : '—'
    },
    async loadPortfolio ({ force = false } = {}) {
      if (this.loading) return
      const requestedKey = this.usernamesKey
      if (!this.hasAccounts) {
        this.loaded = true
        this.loadedKey = ''
        this.error = ''
        this.accountData = {}
        this.globalProps = null
        this.priceSnapshot = { at: 0, value: null, source: '' }
        return
      }
      this.loading = true
      this.error = ''
      try {
        const [accountsResult, globalPropsResult, pricesResult] = await Promise.allSettled([
          fetchAccounts(this.usernames, { force }),
          fetchGlobalProps({ force }),
          getHivePricesSnapshot()
        ])
        if (this.usernamesKey !== requestedKey) return

        if (accountsResult.status === 'fulfilled') {
          const byName = {}
          for (const account of accountsResult.value || []) {
            if (account?.name) byName[String(account.name).toLowerCase()] = account
          }
          this.accountData = byName
        } else {
          this.accountData = {}
          this.error = t('savedPortfolio.loadError')
        }

        this.globalProps = globalPropsResult.status === 'fulfilled'
          ? (globalPropsResult.value || null)
          : null

        this.priceSnapshot = pricesResult.status === 'fulfilled' && pricesResult.value
          ? pricesResult.value
          : { at: 0, value: null, source: '' }
      } finally {
        this.loading = false
        this.loaded = true
        this.loadedKey = requestedKey
      }
      if (this.usernamesKey !== this.loadedKey) this.loadPortfolio()
    }
  }
}
</script>

<style scoped>
.saved-portfolio {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-4);
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
}

.saved-portfolio__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
}

.saved-portfolio__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.saved-portfolio__hint,
.saved-portfolio__sub,
.saved-portfolio__empty {
  margin: 0.25rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.saved-portfolio__state {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  color: var(--c-text-faint);
  font-size: var(--fs-sm);
}

.saved-portfolio__notice {
  margin: 0;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: 0.5rem;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.saved-portfolio__notice--error {
  color: var(--q-negative);
  border-color: color-mix(in srgb, var(--q-negative) 35%, transparent);
}

.saved-portfolio__totals {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: 0.65rem;
}

.saved-portfolio__total {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.saved-portfolio__label,
.saved-portfolio__assets dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.saved-portfolio__value {
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.saved-portfolio__assets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
  gap: var(--space-2);
  margin: 0;
}

.saved-portfolio__assets div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.saved-portfolio__assets dd {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}

.saved-portfolio__partial,
.saved-portfolio__row-error {
  margin: 0;
  color: var(--q-warning);
  font-size: var(--fs-2xs);
}

.saved-portfolio__list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.saved-portfolio__row {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.6rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: 0.55rem;
}

.saved-portfolio__row-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.saved-portfolio__username {
  color: var(--c-text);
  font-weight: 600;
}

.saved-portfolio__usd {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}

.saved-portfolio__failed {
  color: var(--q-warning);
  font-size: var(--fs-xs);
}

.saved-portfolio__row-assets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 599px) {
  .saved-portfolio {
    padding: var(--space-3);
  }

  .saved-portfolio__head {
    flex-direction: column;
  }
}
</style>
