<template>
  <div class="dw-wa">
    <q-card-section class="home-panel__head dw-wa__head">
      <div>
        <div class="home-eyebrow">{{ $t('nav.links.wallet.title') }}</div>
        <h2 class="home-panel__title">
          <template v-if="accountName">@{{ accountName }}</template>
          <template v-else>{{ $t('widgetWalletActions.title') }}</template>
        </h2>
      </div>
      <div class="home-panel__actions">
        <q-btn
          flat
          dense
          round
          icon="refresh"
          :aria-label="$t('widgetWalletActions.refreshAria')"
          :title="$t('widgetWalletActions.refreshAria')"
          :loading="loading || extrasLoading"
          @click="reload"
        />
      </div>
    </q-card-section>

    <dashboard-widget-state
      :state="displayState"
      :error="loadError"
      :guest-title="$t('widgetWalletActions.guestTitle')"
      :guest-text="$t('widgetWalletActions.guestText')"
      @retry="reload"
    />

    <template v-if="displayState === 'ready' || displayState === 'stale'">
      <p v-if="staleNotice" class="dw-wa__notice" role="status">
        <q-icon name="cloud_off" size="16px" aria-hidden="true" />
        <span>{{ staleNotice }}</span>
      </p>

      <p v-if="queuedAction" class="dw-wa__notice dw-wa__notice--queued" role="status">
        <q-icon name="playlist_add_check" size="16px" aria-hidden="true" />
        <span>{{ $t('widgetWalletActions.queuedNotice', { action: queuedAction }) }}</span>
      </p>

      <div v-if="!summary.hasAnything" class="dw-wa__clear">
        <q-icon :name="checking ? 'hourglass_top' : 'check_circle'" size="22px" aria-hidden="true" />
        <div>
          <strong>{{ checking ? $t('widgetWalletActions.checkingChain') : $t('widgetWalletActions.allClear') }}</strong>
          <span>{{ clearText }}</span>
        </div>
      </div>

      <div v-else-if="!visibleSections" class="dw-wa__clear">
        <q-icon name="visibility_off" size="22px" aria-hidden="true" />
        <div>
          <strong>{{ $t('widgetWalletActions.hiddenTitle') }}</strong>
          <span>{{ $t('widgetWalletActions.hiddenText') }}</span>
        </div>
      </div>

      <q-card-section v-else class="dw-wa__grid">
        <section v-if="showPowerDown && summary.powerdown.active" class="dw-wa__item" aria-labelledby="dw-wa-powerdown-title">
          <div class="dw-wa__item-head">
            <h3 id="dw-wa-powerdown-title"><q-icon name="arrow_circle_down" aria-hidden="true" /> {{ $t('queue.op.powerDown') }}</h3>
            <span class="dw-wa__item-actions">
              <widget-action-button
                v-if="canAct"
                :action="actions.cancelPowerdown"
                :account="accountName"
                :label="$t('common.cancel')"
                @queued="onQueued"
              />
              <router-link :to="pendingPath" class="dw-wa__link" :aria-label="$t('widgetWalletActions.managePowerDownAria')">{{ $t('nav.links.wallet.title') }}</router-link>
            </span>
          </div>
          <div class="dw-wa__facts">
            <div><span>{{ $t('widgetWalletActions.total') }}</span><strong>{{ amountLabel(summary.powerdown.toWithdraw) }}</strong></div>
            <div><span>{{ $t('widgetWalletActions.withdrawn') }}</span><strong>{{ amountLabel(summary.powerdown.withdrawn) }}</strong></div>
            <div><span>{{ $t('widgetWalletActions.nextPayment') }}</span><strong>{{ summary.powerdown.nextLabel }}</strong></div>
          </div>
          <div
            class="dw-wa__bar"
            role="progressbar"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="Math.round(summary.powerdown.progress * 100)"
            :aria-label="$t('widgetWalletActions.powerDownProgressAria')"
          >
            <span :style="{ width: (summary.powerdown.progress * 100) + '%' }"></span>
          </div>
          <p class="dw-wa__hint">
            {{ summary.powerdown.countdown || $t('widgetWalletActions.noCountdown') }} · {{ $t('widgetWalletActions.weeklyPaymentsLeft', { count: summary.powerdown.cyclesLeft }) }}
          </p>
        </section>

        <section v-if="showSavings && summary.savingsWithdrawals.length" class="dw-wa__item" aria-labelledby="dw-wa-savings-title">
          <div class="dw-wa__item-head">
            <h3 id="dw-wa-savings-title"><q-icon name="savings" aria-hidden="true" /> {{ $t('widgetWalletActions.savingsWithdrawals') }}</h3>
            <router-link :to="pendingPath" class="dw-wa__link" :aria-label="$t('widgetWalletActions.manageSavingsAria')">{{ $t('nav.links.wallet.title') }}</router-link>
          </div>
          <ul class="dw-wa__list">
            <li v-for="item in summary.savingsWithdrawals" :key="'savings-' + item.id">
              <span class="dw-wa__row-main">
                <strong>{{ item.amount }}</strong>
                <span class="dw-wa__row-meta">
                  <span>{{ item.to && item.to !== accountName ? $t('widgetWalletActions.toAccount', { account: item.to }) : $t('widgetWalletActions.toYou') }}</span>
                  <span>{{ item.countdown || '—' }}</span>
                </span>
              </span>
              <widget-action-button
                v-if="canAct"
                :action="actions.cancelSavings(item.id)"
                :account="accountName"
                :label="$t('common.cancel')"
                @queued="onQueued"
              />
            </li>
          </ul>
        </section>

        <section v-if="showConversions && summary.conversions.length" class="dw-wa__item" aria-labelledby="dw-wa-conversions-title">
          <div class="dw-wa__item-head">
            <h3 id="dw-wa-conversions-title"><q-icon name="cached" aria-hidden="true" /> {{ $t('widgetWalletActions.conversions') }}</h3>
            <router-link :to="pendingPath" class="dw-wa__link" :aria-label="$t('widgetWalletActions.manageConversionsAria')">{{ $t('nav.links.wallet.title') }}</router-link>
          </div>
          <ul class="dw-wa__list">
            <li v-for="item in summary.conversions" :key="'conversion-' + item.id">
              <strong>{{ item.amount }} {{ item.direction }}</strong>
              <span class="dw-wa__row-meta">{{ item.countdown || '—' }}</span>
            </li>
          </ul>
        </section>

        <section v-if="showOrders && summary.orders.length" class="dw-wa__item" aria-labelledby="dw-wa-orders-title">
          <div class="dw-wa__item-head">
            <h3 id="dw-wa-orders-title"><q-icon name="store" aria-hidden="true" /> {{ $t('widgetWalletActions.openOrders') }}</h3>
            <router-link :to="pendingPath" class="dw-wa__link" :aria-label="$t('widgetWalletActions.manageOrdersAria')">{{ $t('nav.links.wallet.title') }}</router-link>
          </div>
          <ul class="dw-wa__list">
            <li v-for="order in summary.orders" :key="'order-' + order.id">
              <span class="dw-wa__row-main">
                <strong>{{ order.sell }} → {{ order.receive }}</strong>
                <span class="dw-wa__row-meta">{{ orderPrice(order) }}</span>
              </span>
              <widget-action-button
                v-if="canAct"
                :action="actions.cancelOrder(order.id)"
                :account="accountName"
                :label="$t('common.cancel')"
                @queued="onQueued"
              />
            </li>
          </ul>
        </section>

        <section v-if="showRewards && summary.rewards.has" class="dw-wa__item" aria-labelledby="dw-wa-rewards-title">
          <div class="dw-wa__item-head">
            <h3 id="dw-wa-rewards-title"><q-icon name="stars" aria-hidden="true" /> {{ $t('widgetWalletActions.pendingRewards') }}</h3>
            <span class="dw-wa__value">{{ summary.rewards.usd }}</span>
          </div>
          <div class="dw-wa__chips">
            <span v-for="part in summary.rewards.parts" :key="part" class="dw-wa__chip">{{ part }}</span>
          </div>
          <p class="dw-wa__hint">
            <router-link :to="pendingPath">{{ $t('widgetWalletActions.claimInWallet') }}</router-link>
          </p>
          <widget-action-button
            v-if="canAct"
            :action="actions.claimRewards"
            :account="accountName"
            :label="$t('queue.op.claimRewards')"
            @queued="onQueued"
          />
        </section>

        <section v-if="showSavings && summary.interest.amount > 0.01" class="dw-wa__item" aria-labelledby="dw-wa-interest-title">
          <div class="dw-wa__item-head">
            <h3 id="dw-wa-interest-title"><q-icon name="trending_up" aria-hidden="true" /> {{ $t('widgetWalletActions.hbdInterest') }}</h3>
            <span class="dw-wa__status" :class="summary.interest.claimable ? 'is-claimable' : ''">
              {{ summary.interest.claimable ? $t('widgetWalletActions.claimable') : $t('widgetWalletActions.accruing') }}
            </span>
          </div>
          <div class="dw-wa__facts">
            <div><span>{{ $t('widgetWalletActions.pending') }}</span><strong>{{ tidyNumber(summary.interest.amount, 3) }} HBD</strong></div>
            <div><span>{{ $t('widgetWalletActions.nextPayout') }}</span><strong>{{ summary.interest.nextLabel }}</strong></div>
          </div>
          <p class="dw-wa__hint">
            {{ $t('widgetWalletActions.interestHint') }}
            <router-link :to="pendingPath">{{ $t('widgetWalletActions.claimInWallet') }}</router-link>
          </p>
          <widget-action-button
            v-if="canAct"
            :action="actions.claimInterest"
            :account="accountName"
            :label="$t('widgetWalletActions.claimInterest')"
            @queued="onQueued"
          />
        </section>
      </q-card-section>

      <q-card-section class="home-panel__footer dw-wa__footer">
        <router-link :to="pendingPath">{{ $t('widgetWalletActions.manageInWallet') }}</router-link>
        <span>{{ extrasLoading ? $t('widgetWalletActions.refreshing') : canAct ? $t('widgetWalletActions.actionsQueue') : $t('widgetWalletActions.readOnly') }}</span>
      </q-card-section>
    </template>
  </div>
</template>

<style scoped>
.dw-wa__head {
  align-items: flex-start;
}

.dw-wa__notice {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin: 0;
  padding: 0.45rem 1rem 0;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.dw-wa__notice--queued {
  color: var(--c-positive);
}

.dw-wa__item-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.dw-wa__clear {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  padding: 0.95rem 1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.dw-wa__clear .q-icon {
  color: var(--c-positive);
  flex: none;
}

.dw-wa__clear strong {
  display: block;
  color: var(--c-text);
}

.dw-wa__clear span {
  display: block;
}

.dw-wa__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  align-items: start;
  gap: 0.45rem;
  padding: 0.7rem 1rem 0.6rem;
}

.dw-wa__item {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  min-width: 0;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.dw-wa__item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.dw-wa__item-head h3 {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.dw-wa__item-head .q-icon {
  color: var(--c-text-subtle);
}

.dw-wa__link {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.dw-wa__link:hover {
  text-decoration: underline;
}

.dw-wa__facts {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.dw-wa__facts > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: var(--fs-2xs);
}

.dw-wa__facts span {
  color: var(--c-text-subtle);
}

.dw-wa__facts strong {
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.dw-wa__bar {
  overflow: hidden;
  height: 6px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
}

.dw-wa__bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--c-link), var(--c-link-hover));
}

.dw-wa__list {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.dw-wa__list li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  padding-top: 0.3rem;
  border-top: 1px solid var(--border-subtle);
  font-size: var(--fs-2xs);
}

.dw-wa__row-main {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.dw-wa__list li:first-child {
  padding-top: 0;
  border-top: 0;
}

.dw-wa__list strong {
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
  min-width: 0;
  overflow-wrap: anywhere;
}

.dw-wa__row-meta {
  display: inline-flex;
  gap: 0.35rem;
  flex-wrap: wrap;
  justify-content: flex-end;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.dw-wa__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.dw-wa__chip {
  padding: 0.12rem 0.4rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 9%, transparent);
  color: var(--c-link-soft);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.dw-wa__status {
  display: inline-flex;
  align-items: center;
  padding: 0.08rem 0.4rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 7%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.dw-wa__status.is-claimable {
  background: color-mix(in srgb, var(--c-positive) 14%, transparent);
  color: var(--c-positive);
}

.dw-wa__value {
  color: var(--c-text);
  font-size: var(--fs-2xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.dw-wa__hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.dw-wa__hint a {
  color: var(--c-link);
  text-decoration: none;
}

.dw-wa__hint a:hover {
  text-decoration: underline;
}

.dw-wa__footer {
  align-items: center;
}

@media (max-width: 599px) {
  .dw-wa__grid {
    padding-left: 0.7rem;
    padding-right: 0.7rem;
  }

  .dw-wa__item {
    padding: 0.45rem 0.5rem;
  }
}
</style>

<script>
import dayjs from 'src/utils/dayjs'
import DashboardWidgetState from 'components/dashboard/DashboardWidgetState.vue'
import WidgetActionButton from 'components/dashboard/WidgetActionButton.vue'
import { accountWidgetMixin } from 'components/dashboard/accountWidgetMixin'
import { walletActionsSummary } from 'src/services/wallet/walletActions'
import { tidyNumber } from 'src/services/wallet/wallet'
import {
  cancelOrderAction,
  cancelPowerdownAction,
  cancelSavingsWithdrawalAction,
  claimInterestAction,
  claimRewardsAction
} from 'src/services/widgetActions'
import { t } from 'src/i18n'

export default {
  name: 'WidgetWalletActions',
  components: { DashboardWidgetState, WidgetActionButton },
  mixins: [accountWidgetMixin],
  props: {
    account: { type: String, default: '' },
    showPowerDown: { type: Boolean, default: true },
    showSavings: { type: Boolean, default: true },
    showConversions: { type: Boolean, default: true },
    showOrders: { type: Boolean, default: true },
    showRewards: { type: Boolean, default: true },
    enableActions: { type: Boolean, default: false }
  },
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
      extrasRequest: 0,
      queuedAction: '',
      nowTick: Date.now(),
      clockTimer: null
    }
  },
  computed: {
    // Same accrual calculation as `pages/wallet.vue`: seconds of HBD balance
    // held, converted at the chain's interest rate.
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
      return walletActionsSummary({
        account: this.accountRecord,
        globalProps: this.globalProps,
        prices: this.prices,
        openOrders: this.openOrders,
        conversions: this.conversions,
        collateralizedConversions: this.collateralizedConversions,
        savingsWithdrawals: this.savingsWithdrawals,
        pendingInterest: this.pendingHbdInterest,
        now: this.nowTick
      })
    },
    displayState () {
      if (this.loading && this.loaded) return this.loadError ? 'stale' : 'ready'
      return this.state
    },
    staleNotice () {
      if (this.state === 'stale') {
        return this.loadError || t('widgetWalletActions.staleRefreshFailed')
      }
      return this.extrasError
    },
    checking () {
      return this.extrasLoading && !this.extrasLoaded
    },
    clearText () {
      if (this.checking) return t('widgetWalletActions.fetchingExtras')
      if (this.extrasFailed) return t('widgetWalletActions.extrasFailedClear')
      return t('widgetWalletActions.nothingPending')
    },
    visibleSections () {
      return (this.showPowerDown && this.summary.powerdown.active) ||
        (this.showSavings && (this.summary.savingsWithdrawals.length > 0 || this.summary.interest.amount > 0.01)) ||
        (this.showConversions && this.summary.conversions.length > 0) ||
        (this.showOrders && this.summary.orders.length > 0) ||
        (this.showRewards && this.summary.rewards.has)
    },
    pendingPath () {
      return '/@' + this.accountName + '/wallet#pending'
    },
    /**
     * Actions are only offered for the signed-in user's own account. A widget
     * pointing at someone else stays a read-only view, and the setting is off
     * by default.
     */
    canAct () {
      return Boolean(this.enableActions && this.accountName && this.signedInUser === this.accountName)
    },
    actions () {
      const name = this.accountName
      return {
        claimRewards: this.canAct ? claimRewardsAction(name, this.accountRecord) : null,
        claimInterest: this.canAct ? claimInterestAction(name) : null,
        cancelPowerdown: this.canAct ? cancelPowerdownAction(name) : null,
        cancelSavings: id => (this.canAct ? cancelSavingsWithdrawalAction(name, id) : null),
        cancelOrder: id => (this.canAct ? cancelOrderAction(name, id) : null)
      }
    }
  },
  watch: {
    targetAccount () {
      this.nowTick = Date.now()
      this.resetExtras()
      this.queuedAction = ''
    }
  },
  mounted () {
    this.startClock()
  },
  beforeUnmount () {
    this.stopClock()
    this.extrasRequest += 1
    this.extrasLoading = false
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
    tidyNumber,
    onQueued (action) {
      this.queuedAction = action?.label || t('widgetWalletActions.actionFallback')
    },
    amountLabel (value) {
      return tidyNumber(value, 2) + ' HIVE'
    },
    orderPrice (order) {
      if (!order || !Number.isFinite(Number(order.price)) || Number(order.price) <= 0) return '—'
      return t('widgetWalletActions.orderAtPrice', { price: tidyNumber(order.price, 4) })
    },
    applyAccountData (result) {
      const name = result.accountName || this.targetAccount
      if (!name) return
      if (this.extrasAccount !== name) this.resetExtras()
      this.extrasAccount = name
      this.queuedAction = ''
      this.loadExtras(name)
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
      this.queuedAction = ''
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
          ? t('widgetWalletActions.extrasRefreshFailed')
          : ''
      } catch (error) {
        if (token !== this.extrasRequest || this.extrasAccount !== name) return
        console.error('Failed to load pending wallet actions for @' + name, error)
        this.extrasFailed = true
        this.extrasLoaded = true
        this.extrasError = t('widgetWalletActions.extrasRefreshFailed')
      } finally {
        if (token === this.extrasRequest && this.extrasAccount === name) this.extrasLoading = false
      }
    }
  }
}
</script>
