<template>
  <div class="dw-hbd">
    <q-card-section class="dw-hbd__head">
      <div>
        <div class="dw-hbd__eyebrow">{{ $t('widgetHbdPeg.eyebrow') }}</div>
        <h2 class="dw-hbd__title">{{ $t('widgetHbdPeg.title') }}</h2>
      </div>
      <q-btn
        flat
        round
        dense
        icon="refresh"
        :aria-label="$t('widgetHbdPeg.refreshAria')"
        :title="$t('widgetHbdPeg.refreshAria')"
        :loading="loading"
        @click="refresh"
      />
    </q-card-section>

    <dashboard-widget-state v-if="state === 'loading'" state="loading" />

    <dashboard-widget-state
      v-else-if="state === 'error'"
      state="error"
      :error="loadError || $t('widgetHbdPeg.dataUnavailable')"
      @retry="refresh"
    />

    <template v-else>
      <q-card-section v-if="state === 'stale' && loadError" class="dw-hbd__warn" role="status">
        <q-icon name="warning" size="15px" aria-hidden="true" />
        <span>{{ loadError }}</span>
      </q-card-section>

      <q-card-section v-if="!summary.hasData" class="home-panel__state">
        <q-icon name="paid" size="22px" aria-hidden="true" />
        <span>{{ $t('widgetHbdPeg.marketDataUnavailable') }}</span>
        <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('widgetHbdPeg.retry')" @click="refresh" />
      </q-card-section>

      <template v-else>
        <q-card-section class="dw-hbd__body">
          <div class="dw-hbd__peg">
            <div>
              <span class="dw-hbd__label">{{ $t('widgetHbdPeg.hbdVsMedian') }}</span>
              <span class="dw-hbd__peg-price">{{ summary.hbdLabel }}</span>
            </div>
            <span class="dw-hbd__peg-badge" :class="directionClass">{{ summary.premiumLabel }}</span>
          </div>

          <dl class="dw-hbd__stats">
            <div>
              <dt>{{ $t('widgetHbdPeg.internalHive') }}</dt>
              <dd>
                {{ summary.internalLabel }}
                <small class="dw-hbd__hint">{{ $t('widgetHbdPeg.latestInternalTrade') }}</small>
              </dd>
            </div>
            <div>
              <dt>{{ $t('widgetHbdPeg.witnessMedian') }}</dt>
              <dd>
                {{ summary.medianLabel }}
                <small class="dw-hbd__hint">{{ $t('widgetHbdPeg.uncorrectedFeed') }}</small>
              </dd>
            </div>
            <div>
              <dt>{{ $t('widgetHbdPeg.redeemsFor') }}</dt>
              <dd>
                {{ redemptionHiveLabel }} HIVE
                <small class="dw-hbd__hint">{{ summary.condition.haircutActive ? $t('widgetHbdPeg.correctedMedian') : $t('widgetHbdPeg.witnessMedian') }}</small>
              </dd>
            </div>
            <div>
              <dt>{{ $t('widgetHbdPeg.savingsApr') }}</dt>
              <dd>
                {{ aprLabel }}
                <small class="dw-hbd__hint">{{ $t('widgetHbdPeg.paidOnSavings') }}</small>
              </dd>
            </div>
            <div>
              <dt>{{ $t('widgetHbdPeg.debtRatio') }}</dt>
              <dd>
                {{ summary.debt.label }}
                <small class="dw-hbd__status" :class="debtClass">{{ summary.condition.state.label }}</small>
              </dd>
            </div>
            <div>
              <dt>{{ $t('widgetHbdPeg.printRate') }}</dt>
              <dd>
                {{ summary.printRateLabel }}
                <small class="dw-hbd__hint">{{ printHint }}</small>
              </dd>
            </div>
          </dl>

          <div v-if="showProjection" class="dw-hbd__projection">
            <div class="dw-hbd__projection-head">
              <span class="dw-hbd__label">{{ $t('widgetHbdPeg.savingsProjection') }}</span>
              <span class="dw-hbd__hint">{{ $t('widgetHbdPeg.projectionSummary', { amount: formatAmount(summary.projection.amount, 0), apr: aprLabel }) }}</span>
            </div>
            <div class="dw-hbd__projection-values">
              <div>
                <strong>{{ annualLabel }}</strong>
                <span>{{ $t('widgetHbdPeg.hbdPerYear') }}</span>
              </div>
              <div>
                <strong>{{ monthlyLabel }}</strong>
                <span>{{ $t('widgetHbdPeg.hbdPerMonth') }}</span>
              </div>
            </div>
          </div>

          <p class="dw-hbd__haircut" :class="{ 'is-warn': haircutWarning }">
            <q-icon name="info" size="14px" aria-hidden="true" />
            <span>{{ haircutLabel }}</span>
          </p>
        </q-card-section>

        <q-card-section class="home-panel__footer dw-hbd__footer">
          <router-link to="/hbd">{{ $t('widgetHbdPeg.hbdOverview') }}</router-link>
          <router-link to="/markets">{{ $t('home.links.markets') }}</router-link>
        </q-card-section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.dw-hbd {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dw-hbd__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  padding-bottom: 0.2rem;
}

.dw-hbd__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.dw-hbd__title {
  margin: 0.05rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.2;
}

.dw-hbd__body {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding-top: 0.55rem;
}

.dw-hbd__warn {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 1rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.dw-hbd__peg {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding: 0.5rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.dw-hbd__label {
  display: block;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.dw-hbd__peg-price {
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
}

.dw-hbd__peg-badge {
  padding: 0.14rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  font-weight: 600;
  white-space: nowrap;
}

/* The tint is only 14%, so semantic-colour text can fall below AA in the light
   themes. Keep the semantic wash and border, but use the body ink for the label. */
.dw-hbd__peg-badge.is-premium {
  border: 1px solid color-mix(in srgb, var(--c-positive) 38%, transparent);
  background: color-mix(in srgb, var(--c-positive) 14%, transparent);
  color: var(--c-text);
}

.dw-hbd__peg-badge.is-discount {
  border: 1px solid color-mix(in srgb, var(--c-warning) 38%, transparent);
  background: color-mix(in srgb, var(--c-warning) 14%, transparent);
  color: var(--c-text);
}

.dw-hbd__peg-badge.is-par {
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
  color: var(--c-text-subtle);
}

.dw-hbd__peg-badge.is-muted {
  background: color-mix(in srgb, var(--c-text) 6%, transparent);
  color: var(--c-text-subtle);
}

.dw-hbd__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(118px, 1fr));
  gap: 0.3rem;
  margin: 0;
}

.dw-hbd__stats > div {
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
  min-width: 0;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.dw-hbd__stats dt {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.dw-hbd__stats dd {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.dw-hbd__hint {
  display: block;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.3;
}

.dw-hbd__status {
  display: block;
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.dw-hbd__status.is-good {
  color: var(--c-positive);
}

.dw-hbd__status.is-warn {
  color: var(--c-warning-soft);
}

.dw-hbd__status.is-bad {
  color: var(--c-negative);
}

.dw-hbd__status.is-muted {
  color: var(--c-text-faint);
}

.dw-hbd__projection {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.5rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.dw-hbd__projection-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.dw-hbd__projection-values {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
}

.dw-hbd__projection-values > div {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
  min-width: 0;
}

.dw-hbd__projection-values strong {
  color: var(--c-positive);
  font-size: var(--fs-base);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.dw-hbd__projection-values span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.dw-hbd__haircut {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.dw-hbd__haircut.is-warn {
  color: var(--c-warning);
}

.dw-hbd__footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.65rem;
}

@media (max-width: 479px) {
  .dw-hbd__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

<script>
import DashboardWidgetState from 'components/dashboard/DashboardWidgetState.vue'
import { fetchAccount, fetchFeedHistory, fetchGlobalProps } from 'src/services/chain/chainData'
import { formatAmount } from 'src/services/market/market'
import { parseAsset } from 'src/services/network'
import { hbdPegSummary } from 'src/services/hbdPeg'
import { t } from 'src/i18n'

export default {
  name: 'WidgetHbdPeg',
  components: { DashboardWidgetState },
  props: {
    amount: { type: Number, default: 1000 },
    showProjection: { type: Boolean, default: true }
  },
  data () {
    return {
      ticker: null,
      feed: null,
      globalProps: null,
      fund: null,
      loading: true,
      loaded: false,
      loadError: ''
    }
  },
  computed: {
    summary () {
      return hbdPegSummary({
        ticker: this.ticker,
        feed: this.feed,
        globalProps: this.globalProps,
        amount: this.amount,
        treasuryHbd: parseAsset(this.fund?.hbd_balance)
      })
    },
    state () {
      if (this.loading && !this.loaded) return 'loading'
      if (!this.loaded) return 'error'
      return this.loadError ? 'stale' : 'ready'
    },
    aprLabel () {
      return this.summary.savingsApr === null ? '—' : this.summary.savingsApr.toFixed(2) + '%'
    },
    annualLabel () {
      return this.summary.projection.annualHbd === null
        ? '—'
        : formatAmount(this.summary.projection.annualHbd, 2)
    },
    monthlyLabel () {
      return this.summary.projection.monthlyHbd === null
        ? '—'
        : formatAmount(this.summary.projection.monthlyHbd, 2)
    },
    redemptionHiveLabel () {
      const rate = this.summary.condition.redemption.hivePerHbd
      return rate === null ? '—' : formatAmount(rate, 2)
    },
    directionClass () {
      switch (this.summary.premiumDirection) {
        case 'premium':
          return 'is-premium'
        case 'discount':
          return 'is-discount'
        case 'par':
          return 'is-par'
        default:
          return 'is-muted'
      }
    },
    debtClass () {
      const key = this.summary.condition.state.key
      if (key === 'normal') return 'is-good'
      if (key === 'printing-halted' || key === 'printing-reduced') return 'is-warn'
      if (key === 'haircut') return 'is-bad'
      return 'is-muted'
    },
    printHint () {
      if (this.summary.printRate === null) return t('widgetHbdPeg.printUnavailable')
      if (this.summary.printRate <= 0) return t('widgetHbdPeg.noPrinting')
      return this.summary.printRate >= 100 ? t('widgetHbdPeg.fullPrinting') : t('widgetHbdPeg.reducedPrinting')
    },
    haircutWarning () {
      const key = this.summary.condition.state.key
      return key === 'haircut' || key === 'printing-halted' || key === 'printing-reduced'
    },
    haircutLabel () {
      const condition = this.summary.condition
      switch (condition.state.key) {
        case 'haircut':
          return t('widgetHbdPeg.haircutActive', {
            rate: condition.redemption.hivePerHbd === null ? '—' : formatAmount(condition.redemption.hivePerHbd, 2)
          })
        case 'printing-halted':
          return t('widgetHbdPeg.printingHalted', {
            debt: this.summary.debt.label,
            limit: this.summary.debt.hardLimit,
            distance: this.summary.debt.distanceToHard.toFixed(2)
          })
        case 'printing-reduced':
          return t('widgetHbdPeg.printingReduced', {
            rate: this.summary.printRateLabel,
            limit: this.summary.debt.hardLimit,
            distance: this.summary.debt.distanceToHard.toFixed(2)
          })
        case 'normal':
          return t('widgetHbdPeg.haircutInactive', {
            distance: this.summary.debt.distanceToHard.toFixed(2),
            limit: this.summary.debt.hardLimit
          })
        default:
          return t('widgetHbdPeg.haircutUnavailable')
      }
    }
  },
  created () {
    this.reload()
  },
  methods: {
    formatAmount,
    refresh () {
      this.reload(true)
    },
    async reload (force = false) {
      if (!this.loaded) this.loading = true
      this.loadError = ''
      const results = await Promise.allSettled([
        this.$hive.api.getTickerAsync(),
        fetchFeedHistory({ force }),
        fetchGlobalProps({ force }),
        fetchAccount('hive.fund', { force })
      ])
      const [tickerResult, feedResult, propsResult, fundResult] = results
      let failed = false

      if (tickerResult.status === 'fulfilled') this.ticker = tickerResult.value || null
      else failed = true

      if (feedResult.status === 'fulfilled') this.feed = feedResult.value || null
      else failed = true

      if (propsResult.status === 'fulfilled') this.globalProps = propsResult.value || null
      else failed = true

      if (fundResult.status === 'fulfilled') this.fund = fundResult.value || null
      else failed = true

      const anyFulfilled = results.some(result => result.status === 'fulfilled')
      if (!anyFulfilled) {
        this.loadError = t('widgetHbdPeg.marketDataUnavailable')
      } else if (!this.loaded) {
        this.loaded = true
        if (failed) this.loadError = t('widgetHbdPeg.someDataUnavailable')
      } else if (failed) {
        this.loadError = t('widgetHbdPeg.refreshFailed')
      }

      this.loading = false
    }
  }
}
</script>
