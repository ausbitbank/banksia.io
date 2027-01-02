<template>
  <div class="dw-attn">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ $t('widgetNeedsAttention.eyebrow') }}</div>
        <h2 class="home-panel__title">
          <template v-if="accountName">@{{ accountName }}</template>
          <template v-else>{{ $t('widgetNeedsAttention.title') }}</template>
          <span v-if="summary.total" class="dw-attn__count">{{ summary.total }}</span>
        </h2>
      </div>
      <q-btn
        flat
        dense
        round
        icon="refresh"
        :aria-label="$t('widgetNeedsAttention.refreshAria')"
        :title="$t('widgetNeedsAttention.refreshAria')"
        :loading="loading || extrasLoading"
        @click="refreshAll"
      />
    </q-card-section>

    <dashboard-widget-state
      :state="displayState"
      :error="loadError"
      :guest-title="$t('widgetNeedsAttention.guestTitle')"
      :guest-text="$t('widgetNeedsAttention.guestText')"
      @retry="refreshAll"
    />

    <template v-if="displayState === 'ready' || displayState === 'stale'">
      <p v-if="sourcesError" class="dw-attn__notice" role="status">
        <q-icon name="cloud_off" size="15px" aria-hidden="true" />
        <span>{{ sourcesError }}</span>
      </p>

      <q-card-section v-if="!summary.hasItems && clear" class="dw-attn__clear">
        <q-icon name="check_circle" size="24px" aria-hidden="true" />
        <div>
          <strong>{{ $t('widgetNeedsAttention.allClear') }}</strong>
          <span>{{ $t('widgetNeedsAttention.allClearText') }}</span>
        </div>
      </q-card-section>

      <q-card-section v-else-if="!summary.hasItems" class="dw-attn__clear">
        <q-icon :name="sourcesFailed ? 'cloud_off' : 'hourglass_top'" size="24px" aria-hidden="true" />
        <div>
          <strong>{{ sourcesFailed ? $t('widgetNeedsAttention.someSourcesFailed') : loadingSources ? $t('widgetNeedsAttention.checkingAccount') : $t('widgetNeedsAttention.noItems') }}</strong>
          <span v-if="sourcesFailed && loadingSources">{{ $t('widgetNeedsAttention.failedAndLoading') }}</span>
          <span v-else-if="sourcesFailed">{{ $t('widgetNeedsAttention.failedRetry') }}</span>
          <span v-else-if="loadingSources">{{ $t('widgetNeedsAttention.sourcesStillLoading') }}</span>
          <span v-else>{{ $t('widgetNeedsAttention.noItemsFound') }}</span>
        </div>
      </q-card-section>

      <ul v-else class="dw-attn__list" role="list">
        <li v-for="row in summary.items" :key="row.id">
          <router-link v-if="row.to" :to="row.to" class="dw-attn__row">
            <span class="dw-attn__icon" :class="'is-' + row.tone">
              <q-icon :name="row.icon" size="16px" aria-hidden="true" />
            </span>
            <span class="dw-attn__body">
              <span class="dw-attn__label">{{ row.label }}</span>
              <span class="dw-attn__detail">{{ row.detail }}</span>
            </span>
            <q-icon name="chevron_right" size="16px" class="dw-attn__chevron" aria-hidden="true" />
          </router-link>
          <button v-else type="button" class="dw-attn__row" @click="runAction(row)">
            <span class="dw-attn__icon" :class="'is-' + row.tone">
              <q-icon :name="row.icon" size="16px" aria-hidden="true" />
            </span>
            <span class="dw-attn__body">
              <span class="dw-attn__label">{{ row.label }}</span>
              <span class="dw-attn__detail">{{ row.detail }}</span>
            </span>
            <q-icon name="chevron_right" size="16px" class="dw-attn__chevron" aria-hidden="true" />
          </button>
        </li>
      </ul>

      <q-card-section v-if="summary.hiddenCount" class="dw-attn__more">
        {{ $t('widgetNeedsAttention.hiddenMore', { count: summary.hiddenCount }) }}
      </q-card-section>

      <q-card-section class="home-panel__footer">
        <router-link :to="walletPath">{{ $t('nav.links.wallet.title') }}</router-link>
        <router-link to="/compose">{{ $t('widgetNeedsAttention.drafts') }}</router-link>
        <span>{{ $t('widgetNeedsAttention.readOnly') }}</span>
      </q-card-section>
    </template>
  </div>
</template>

<style scoped>
.dw-attn {
  min-width: 0;
}

.dw-attn__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.35rem;
  height: 1.35rem;
  margin-left: 0.4rem;
  padding: 0 0.35rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
  font-weight: 700;
  vertical-align: middle;
}

.dw-attn__notice {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin: 0;
  padding: 0.4rem 1rem 0;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.dw-attn__clear {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.dw-attn__clear strong {
  display: block;
  color: var(--c-text);
}

.dw-attn__clear .q-icon {
  flex: none;
  color: var(--c-positive);
}

.dw-attn__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.dw-attn__row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  width: 100%;
  padding: 0.55rem 1rem;
  border: 0;
  border-top: 1px solid var(--border-subtle);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.dw-attn__list li:first-child .dw-attn__row {
  border-top: 0;
}

.dw-attn__row:hover,
.dw-attn__row:focus-visible {
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  text-decoration: none;
}

.dw-attn__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--c-text) 7%, transparent);
  color: var(--c-text-subtle);
}

.dw-attn__icon.is-positive {
  background: color-mix(in srgb, var(--c-positive) 12%, transparent);
  color: var(--c-positive);
}

.dw-attn__icon.is-accent {
  background: color-mix(in srgb, var(--c-link) 12%, transparent);
  color: var(--c-link-hover);
}

.dw-attn__icon.is-warning {
  background: color-mix(in srgb, var(--c-warning) 12%, transparent);
  color: var(--c-warning-soft);
}

.dw-attn__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.dw-attn__label {
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dw-attn__detail {
  overflow: hidden;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dw-attn__chevron {
  flex: none;
  color: var(--c-text-faint);
}

.dw-attn__more {
  padding: 0.35rem 1rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}
</style>

<script>
import dayjs from 'src/utils/dayjs'
import DashboardWidgetState from 'components/dashboard/DashboardWidgetState.vue'
import { accountWidgetMixin } from 'components/dashboard/accountWidgetMixin'
import { needsAttentionSummary } from 'src/services/needsAttention'
import { draftsQueueSummary } from 'src/services/draftsQueueSummary'
import { readDraftState } from 'src/services/drafts'
import { browserStorage } from 'src/utils/storage'
import { notifyAccountNotifications } from 'src/services/notifications'
import { t } from 'src/i18n'

export default {
  name: 'WidgetNeedsAttention',
  components: { DashboardWidgetState },
  mixins: [accountWidgetMixin],
  data () {
    return {
      openOrders: [],
      savingsWithdrawals: [],
      conversions: [],
      collateralizedConversions: [],
      extrasLoading: false,
      extrasLoaded: false,
      extrasFailed: false,
      extrasError: '',
      extrasAccount: '',
      drafts: [],
      notificationsUnread: 0,
      feedLoading: false,
      feedError: '',
      feedRequest: 0,
      extrasRequest: 0,
      clockTimer: null,
      nowTick: Date.now()
    }
  },
  computed: {
    queue () {
      return Array.isArray(this.$hiveStore?.queue) ? this.$hiveStore.queue : []
    },
    queueMeta () {
      return Array.isArray(this.$hiveStore?.queueMeta) ? this.$hiveStore.queueMeta : []
    },
    draftSummary () {
      return draftsQueueSummary({
        drafts: this.drafts,
        queue: this.queue,
        queueMeta: this.queueMeta,
        now: this.nowTick
      })
    },
    pendingHbdInterest () {
      const account = this.accountRecord
      const globalProps = this.globalProps
      if (!account || !globalProps) return 0
      const secondsInYear = 60 * 60 * 24 * 365
      const secondsSinceUpdate = dayjs.utc(this.nowTick).diff(dayjs.utc(account.savings_hbd_seconds_last_update), 'seconds')
      const pendingSeconds = parseFloat(account.savings_hbd_balance) * parseFloat(secondsSinceUpdate)
      const secondsToPayFor = parseFloat(account.savings_hbd_seconds) / 1000 + pendingSeconds
      const estimatedPayout = (secondsToPayFor / secondsInYear) * (parseFloat(globalProps.hbd_interest_rate) / 10000)
      return Number.isFinite(estimatedPayout) ? Number(estimatedPayout.toFixed(3)) : 0
    },
    summary () {
      return needsAttentionSummary({
        account: this.accountRecord,
        globalProps: this.globalProps,
        prices: this.prices,
        openOrders: this.openOrders,
        conversions: this.conversions,
        collateralizedConversions: this.collateralizedConversions,
        savingsWithdrawals: this.savingsWithdrawals,
        pendingInterest: this.pendingHbdInterest,
        notificationsUnread: this.notificationsUnread,
        draftCount: this.draftSummary.draftCount,
        queuePending: this.draftSummary.activeQueueCount,
        now: this.nowTick
      })
    },
    displayState () {
      if (this.loading && this.loaded) return this.loadError ? 'stale' : 'ready'
      return this.state
    },
    sourcesError () {
      if (this.loadError) return this.loadError
      if (this.extrasError) return this.extrasError
      if (this.feedError) return this.feedError
      return ''
    },
    sourcesFailed () {
      return Boolean(this.extrasFailed || this.extrasError || this.feedError || this.loadError)
    },
    loadingSources () {
      return this.extrasLoading || !this.extrasLoaded || this.feedLoading
    },
    clear () {
      return this.extrasLoaded && !this.loadingSources && !this.extrasFailed && !this.feedError && !this.loadError
    },
    walletPath () {
      return this.accountName ? '/@' + this.accountName + '/wallet#pending' : '/wallet'
    }
  },
  watch: {
    targetAccount () {
      this.resetExtras()
      this.nowTick = Date.now()
    },
    queue: {
      handler () {
        this.nowTick = Date.now()
      },
      deep: true
    },
    queueMeta: {
      handler () {
        this.nowTick = Date.now()
      },
      deep: true
    }
  },
  mounted () {
    this.startClock()
    this.refreshDrafts()
  },
  beforeUnmount () {
    this.stopClock()
    this.extrasRequest += 1
    this.feedRequest += 1
    this.extrasLoading = false
    this.feedLoading = false
  },
  methods: {
    startClock () {
      this.stopClock()
      this.nowTick = Date.now()
      this.clockTimer = setInterval(() => {
        this.nowTick = Date.now()
      }, 30000)
    },
    stopClock () {
      if (this.clockTimer) {
        clearInterval(this.clockTimer)
        this.clockTimer = null
      }
    },
    refreshDrafts () {
      try {
        const storage = browserStorage()
        this.drafts = storage ? readDraftState(storage).drafts : []
      } catch {
        this.drafts = []
      }
    },
    refreshAll () {
      this.refreshDrafts()
      this.reload(true)
    },
    applyAccountData (result) {
      const name = result.accountName || this.targetAccount
      if (!name) return
      if (this.extrasAccount !== name) this.resetExtras()
      this.extrasAccount = name
      this.loadExtras(name)
      this.loadFeed()
    },
    resetExtras () {
      this.extrasRequest += 1
      this.extrasLoading = false
      this.extrasAccount = ''
      this.openOrders = []
      this.savingsWithdrawals = []
      this.conversions = []
      this.collateralizedConversions = []
      this.extrasLoaded = false
      this.extrasFailed = false
      this.extrasError = ''
      this.notificationsUnread = 0
      this.feedRequest += 1
      this.feedLoading = false
      this.feedError = ''
    },
    async loadExtras (name) {
      if (!name) return
      const token = ++this.extrasRequest
      this.extrasLoading = true
      this.extrasFailed = false
      this.extrasError = ''
      try {
        const results = await Promise.allSettled([
          this.$hive.api.getOpenOrdersAsync(name),
          this.$hive.api.getSavingsWithdrawFromAsync(name),
          this.$hive.api.getConversionRequestsAsync(name),
          this.$hive.api.callAsync('condenser_api.get_collateralized_conversion_requests', [name])
        ])
        if (token !== this.extrasRequest || this.extrasAccount !== name) return

        let failed = false
        const labels = ['open orders', 'savings withdrawals', 'conversions', 'collateralized conversions']
        const apply = (index, setter) => {
          if (results[index].status === 'fulfilled') {
            setter(results[index].value)
          } else {
            console.error('Failed to load ' + labels[index] + ' for @' + name, results[index].reason)
            failed = true
          }
        }
        apply(0, value => { this.openOrders = Array.isArray(value) ? value : [] })
        apply(1, value => { this.savingsWithdrawals = Array.isArray(value) ? value : [] })
        apply(2, value => { this.conversions = Array.isArray(value) ? value : [] })
        apply(3, value => { this.collateralizedConversions = Array.isArray(value) ? value : [] })

        this.extrasFailed = failed
        this.extrasLoaded = true
        this.extrasError = failed
          ? t('widgetNeedsAttention.extrasError')
          : ''
      } catch (error) {
        if (token !== this.extrasRequest || this.extrasAccount !== name) return
        console.error('Failed to load wallet actions extras for @' + name, error)
        this.extrasFailed = true
        this.extrasLoaded = true
        this.extrasError = t('widgetNeedsAttention.extrasError')
      } finally {
        if (token === this.extrasRequest && this.extrasAccount === name) this.extrasLoading = false
      }
    },
    async loadFeed () {
      const account = this.accountName
      if (!account) return
      const token = ++this.feedRequest
      this.feedError = ''
      this.feedLoading = true
      try {
        const feed = await notifyAccountNotifications(account, { limit: 1 })
        if (token !== this.feedRequest || account !== this.accountName) return
        this.notificationsUnread = feed.unread
      } catch (error) {
        if (token !== this.feedRequest || account !== this.accountName) return
        console.error('Failed to load attention notifications', error)
        this.notificationsUnread = 0
        this.feedError = t('widgetNeedsAttention.notificationsError')
      } finally {
        if (token === this.feedRequest && account === this.accountName) this.feedLoading = false
      }
    },
    runAction (row) {
      if (typeof window === 'undefined') return
      if (row.action === 'notifications') {
        window.dispatchEvent(new CustomEvent('banksia:open-notifications'))
      } else if (row.action === 'queue') {
        window.dispatchEvent(new CustomEvent('banksia:open-queue'))
      }
    }
  }
}
</script>
