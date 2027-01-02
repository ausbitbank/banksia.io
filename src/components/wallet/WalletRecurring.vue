<template>
  <q-card flat bordered class="wallet-card wallet-recurring">
    <q-card-section class="wallet-card__head">
      <div>
        <div class="wallet-eyebrow">{{ $t('walletRecurring.eyebrow') }}</div>
        <h2 :id="headingId" class="wallet-card__title">{{ $t('walletRecurring.title') }}</h2>
      </div>
      <div class="wallet-recurring__head-actions">
        <router-link v-if="hasMemberships" to="/subscriptions" class="wallet-recurring__link">{{ $t('walletRecurring.manageMemberships') }}</router-link>
        <q-btn flat round dense icon="refresh" :aria-label="$t('walletRecurring.refreshAria')" :title="$t('walletRecurring.refreshAria')" :loading="loading" @click="$emit('refresh')" />
      </div>
    </q-card-section>

    <div v-if="summary && summary.total" class="wallet-recurring__chips">
      <span v-if="summary.outgoingCount" class="wallet-chip">
        <q-icon name="north_east" aria-hidden="true" />
        {{ $t('walletRecurring.outgoing', { count: summary.outgoingCount }) }}
        <template v-if="summary.monthlyOut.length"> · {{ monthlyLabel(summary.monthlyOut) }}</template>
      </span>
      <span v-if="summary.incomingCount" class="wallet-chip wallet-chip--up">
        <q-icon name="south_west" aria-hidden="true" />
        {{ $t('walletRecurring.incoming', { count: summary.incomingCount }) }}
        <template v-if="summary.monthlyIn.length"> · {{ monthlyLabel(summary.monthlyIn) }}</template>
      </span>
      <span v-if="summary.detectedCount" class="wallet-chip">
        <q-icon name="insights" aria-hidden="true" />
        {{ $t('walletRecurring.detectedHistory', { count: summary.detectedCount }) }}
      </span>
      <span v-if="summary.next" class="wallet-chip">
        <q-icon name="event" aria-hidden="true" />
        {{ $t('walletRecurring.nextLabel', { when: relativeDay(summary.next.date) }) }}
      </span>
    </div>

    <div class="wallet-recurring__body">
      <div role="status" v-if="loading && !items.length" class="wallet-recurring__state" :aria-label="$t('walletRecurring.loadingAria')">
        <q-skeleton type="rect" height="54px" />
        <q-skeleton type="rect" height="54px" />
      </div>

      <div v-else-if="error && !items.length" class="wallet-recurring__state wallet-recurring__state--error" role="alert">
        <q-icon name="error_outline" size="1.3em" aria-hidden="true" />
        <span>{{ error }}</span>
      </div>

      <div v-else-if="!items.length" class="wallet-recurring__state">
        <q-icon name="autorenew" size="1.3em" aria-hidden="true" />
        <span>
          {{ $t('walletRecurring.empty') }}
        </span>
      </div>
      <ul v-if="items.length" class="wallet-recurring__list" :aria-label="$t('walletRecurring.listAria', { username })">
        <li v-for="item in items" :key="item.id" class="wallet-recurring__item">
          <div class="wallet-recurring__icon" :class="'wallet-recurring__icon--' + item.direction">
            <q-icon :name="iconFor(item)" aria-hidden="true" />
          </div>

          <div class="wallet-recurring__main">
            <div class="wallet-recurring__title-row">
              <h3 class="wallet-recurring__title">{{ item.title }}</h3>
              <q-badge v-if="item.source === 'scheduled'" color="green-9">{{ $t('walletRecurring.onChain') }}</q-badge>
              <q-badge v-else color="blue-grey-9">{{ $t('walletRecurring.detected') }}</q-badge>
              <q-badge v-if="!item.active" color="orange-9" text-color="black">{{ $t('walletRecurring.ended') }}</q-badge>
            </div>

            <p class="wallet-recurring__amount">
              <strong>{{ tidyAmount(item.amount) }}</strong>
              <span>{{ item.recurrenceLabel || item.recurrenceHours + 'h' }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ item.direction === 'out' ? $t('walletRecurring.toAccount', { account: item.counterparty }) : $t('walletRecurring.fromAccount', { account: item.counterparty }) }}</span>
            </p>

            <p v-if="item.memoLabel" class="wallet-recurring__memo">{{ item.memoLabel }}</p>

            <dl class="wallet-recurring__facts">
              <div v-if="item.active && item.nextExecution">
                <dt>{{ $t('walletRecurring.nextPayment') }}</dt>
                <dd :title="fullDate(item.nextExecution)">{{ relativeDay(item.nextExecution) }}</dd>
              </div>
              <div v-else-if="!item.active && item.lastPayment">
                <dt>{{ $t('walletRecurring.lastPayment') }}</dt>
                <dd :title="fullDate(item.lastPayment)">{{ shortDate(item.lastPayment) }}</dd>
              </div>
              <div v-if="item.remainingExecutions !== null && item.remainingExecutions !== undefined">
                <dt>{{ $t('walletRecurring.paymentsLeft') }}</dt>
                <dd>{{ item.remainingExecutions }}</dd>
              </div>
              <div v-if="item.occurrences">
                <dt>{{ $t('walletRecurring.seen') }}</dt>
                <dd>{{ $t('walletRecurring.paymentsCount', { count: item.occurrences }) }}</dd>
              </div>
              <div v-if="item.source === 'detected' && item.occurrences">
                <dt>{{ $t('walletRecurring.cadence') }}</dt>
                <dd>{{ item.recurrenceLabel }}</dd>
              </div>
            </dl>
          </div>

          <div class="wallet-recurring__actions">
            <router-link
              v-if="item.kind === 'membership'"
              class="wallet-recurring__link"
              :to="'/@' + item.counterparty"
            >{{ $t('walletRecurring.blog') }}</router-link>
            <q-btn
              v-if="loggedIn && item.cancellable && item.active"
              flat
              dense
              no-caps
              color="warning"
              :label="$t('common.cancel')"
              :aria-label="$t('walletRecurring.cancelAria', { account: item.counterparty })"
              @click="$emit('cancel', item)"
            />
          </div>
        </li>
      </ul>
    </div>

    <div class="wallet-recurring__footer">
      <span>
        {{ $t('walletRecurring.footerNote') }}
      </span>
      <router-link v-if="loggedIn && hasMemberships" to="/subscriptions" class="wallet-recurring__link">{{ $t('walletRecurring.openSubscriptions') }}</router-link>
    </div>
  </q-card>
</template>

<style scoped>
.wallet-card {
  overflow: hidden;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.wallet-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.wallet-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: 0.9rem 1rem 0.7rem;
  border-bottom: 1px solid var(--border-subtle);
}

.wallet-card__title {
  margin: 0.12rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.25;
}

.wallet-recurring__head-actions {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.wallet-recurring__chips {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  padding: 0.55rem 0.85rem;
  border-bottom: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.wallet-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.2rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.wallet-chip--up {
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  color: var(--c-positive);
}

.wallet-recurring__body {
  padding: 0.15rem 0;
}

.wallet-recurring__state {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 1.1rem 1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.wallet-recurring__state--error {
  color: var(--c-warning);
}

.wallet-recurring__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.wallet-recurring__item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 0.65rem;
  padding: 0.7rem 0.9rem;
}

.wallet-recurring__item + .wallet-recurring__item {
  border-top: 1px solid var(--border-subtle);
}

.wallet-recurring__icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  font-size: 1.05rem;
}

.wallet-recurring__icon--out {
  color: var(--c-warning);
}

.wallet-recurring__icon--in {
  color: var(--c-positive);
}

.wallet-recurring__main {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.wallet-recurring__title-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.wallet-recurring__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.wallet-recurring__amount {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.wallet-recurring__amount strong {
  color: var(--c-text);
}

.wallet-recurring__memo {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.wallet-recurring__facts {
  display: flex;
  align-items: baseline;
  gap: 0.35rem 0.9rem;
  flex-wrap: wrap;
  margin: 0.2rem 0 0;
}

.wallet-recurring__facts div {
  display: inline-flex;
  align-items: baseline;
  gap: 0.3rem;
}

.wallet-recurring__facts dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.wallet-recurring__facts dd {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.wallet-recurring__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.wallet-recurring__link {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.wallet-recurring__link:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.wallet-recurring__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem 1rem;
  flex-wrap: wrap;
  padding: 0.5rem 0.9rem 0.6rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

@media (max-width: 599px) {
  .wallet-card__head {
    padding-left: 0.8rem;
    padding-right: 0.8rem;
  }

  .wallet-recurring__item {
    grid-template-columns: auto minmax(0, 1fr);
    padding: 0.65rem 0.6rem;
  }

  .wallet-recurring__actions {
    grid-column: 2;
    justify-content: flex-start;
  }

  .wallet-recurring__footer {
    padding-left: 0.6rem;
    padding-right: 0.6rem;
  }
}
</style>

<script>
import dayjs from 'src/utils/dayjs'
import { formatNumber, t } from 'src/i18n'
import { tidyAmount } from 'src/services/wallet/wallet'

const DAY_MS = 24 * 60 * 60 * 1000

export default {
  name: 'WalletRecurring',
  props: {
    headingId: { type: String, default: 'wallet-recurring-title' },
    items: { type: Array, default: () => [] },
    summary: { type: Object, default: null },
    username: { type: String, required: true },
    loggedIn: { type: Boolean, default: false },
    loading: { type: Boolean, default: false },
    error: { type: String, default: '' }
  },
  emits: ['cancel', 'refresh'],
  computed: {
    hasMemberships () {
      return this.items.some(item => item.kind === 'membership')
    }
  },
  methods: {
    tidyAmount,
    iconFor (item) {
      if (item.kind === 'membership') return 'card_membership'
      if (item.kind === 'order') return 'shopping_bag'
      return item.direction === 'in' ? 'south_west' : 'north_east'
    },
    monthAmount (entry) {
      const value = Number(entry.amount)
      if (!Number.isFinite(value)) return ''
      return formatNumber(value, { maximumFractionDigits: 2 }) + ' ' + entry.currency
    },
    monthlyLabel (list) {
      return list.map(entry => t('walletRecurring.monthlySuffix', { amount: this.monthAmount(entry) })).join(' · ')
    },
    relativeDay (value) {
      const time = Date.parse(value)
      if (!Number.isFinite(time)) return '—'
      const days = Math.round((time - Date.now()) / DAY_MS)
      if (days === 0) return t('walletRecurring.today')
      if (days === 1) return t('walletRecurring.tomorrow')
      if (days === -1) return t('walletRecurring.yesterday')
      if (days > 1) return t('walletRecurring.inDays', { count: days })
      return t('walletRecurring.daysAgo', { count: Math.abs(days) })
    },
    shortDate (value) {
      const time = Date.parse(value)
      if (!Number.isFinite(time)) return '—'
      return dayjs.utc(time).format('D MMM YYYY')
    },
    fullDate (value) {
      const time = Date.parse(value)
      if (!Number.isFinite(time)) return ''
      return dayjs.utc(time).format('D MMM YYYY, HH:mm') + ' UTC'
    }
  }
}
</script>
