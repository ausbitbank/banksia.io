<template>
  <q-card flat bordered class="home-card recovery-panic">
    <q-card-section>
      <div class="recovery-panic__head">
        <div>
          <div class="recovery-card__eyebrow">{{ $t('panicActionsCard.exposure') }}</div>
          <h2 class="recovery-card__title">{{ $t('panicActionsCard.stopBleeding') }}</h2>
        </div>
        <span class="recovery-panic__count">{{ $t('panicActionsCard.openCount', { count: exposures?.count || 0 }) }}</span>
      </div>

      <p class="recovery-panic__copy">
        {{ $t('panicActionsCard.copy') }}
      </p>

      <div v-if="exposures?.checked === false" class="recovery-panic__empty">
        <q-icon name="help_outline" size="18px" aria-hidden="true" />
        <span>{{ $t('panicActionsCard.checksFailed') }}</span>
      </div>
      <div v-else-if="!exposures?.count" class="recovery-panic__empty">
        <q-icon name="check_circle" size="18px" aria-hidden="true" />
        <span>{{ $t('panicActionsCard.empty') }}</span>
      </div>

      <ul v-else class="recovery-panic__list">
        <li v-if="exposures.powerDown">
          <div>
            <strong>{{ $t('panicActionsCard.powerDownActive') }}</strong>
            <span>{{ $t('panicActionsCard.powerDownDetail', { rate: account?.vesting_withdraw_rate }) }}</span>
          </div>
          <q-btn flat dense no-caps color="primary" :label="$t('panicActionsCard.queueCancel')" @click="$emit('cancel-powerdown')" />
        </li>

        <li v-for="row in recurrentTransfers" :key="'recurring-' + (row.id || row.pair_id || row.to)">
          <div>
            <strong>{{ $t('panicActionsCard.recurringTo', { account: row.to }) }}</strong>
            <span>{{ row.amount }} · {{ recurrenceLabel(row.recurrence) }}</span>
          </div>
          <q-btn flat dense no-caps color="primary" :label="$t('panicActionsCard.queueCancel')" @click="$emit('cancel-recurring', row)" />
        </li>

        <li v-for="order in openOrders" :key="'order-' + order.orderid">
          <div>
            <strong>{{ $t('panicActionsCard.openOrder', { id: order.orderid }) }}</strong>
            <span>{{ order.sell_price?.base || '' }} / {{ order.sell_price?.quote || '' }}</span>
          </div>
          <q-btn flat dense no-caps color="primary" :label="$t('panicActionsCard.queueCancel')" @click="$emit('cancel-order', order.orderid)" />
        </li>

        <li v-for="request in savingsWithdrawals" :key="'savings-' + request.request_id">
          <div>
            <strong>{{ $t('panicActionsCard.savingsWithdrawal', { id: request.request_id }) }}</strong>
            <span>{{ request.amount || $t('panicActionsCard.pending') }}</span>
          </div>
          <q-btn flat dense no-caps color="primary" :label="$t('panicActionsCard.queueCancel')" @click="$emit('cancel-savings', request.request_id)" />
        </li>

        <li v-if="exposures.proxy">
          <div>
            <strong>{{ $t('panicActionsCard.votingProxySet') }}</strong>
            <span>{{ $t('panicActionsCard.votingProxyDetail', { account: exposures.proxy }) }}</span>
          </div>
          <q-btn flat dense no-caps color="primary" :label="$t('panicActionsCard.queueClear')" @click="$emit('clear-proxy')" />
        </li>
      </ul>

      <p class="recovery-panic__note">
        {{ $t('panicActionsCard.note') }}
      </p>

      <div v-if="withdrawRoutes.length" class="recovery-panic__routes">
        <div class="recovery-panic__routes-head">
          <strong>{{ $t('panicActionsCard.withdrawalRoutes') }}</strong>
          <span>{{ $t('panicActionsCard.routesSet', { count: withdrawRoutes.length }) }}</span>
        </div>
        <ul>
          <li v-for="route in withdrawRoutes" :key="routeKey(route)">
            <div>
              <strong>@{{ route.to_account || route.to }}</strong>
              <span>{{ percentLabel(route.percent) }}{{ route.auto_vest ? $t('panicActionsCard.autoVestSuffix') : '' }}</span>
            </div>
            <q-btn
              v-if="routeIsExternal(route)"
              flat
              dense
              no-caps
              color="primary"
              :label="$t('panicActionsCard.queueCancel')"
              @click="$emit('cancel-withdraw-route', route)"
            />
          </li>
        </ul>
        <p v-if="!externalRoutes.length" class="recovery-panic__routes-note">
          {{ $t('panicActionsCard.routesNote') }}
        </p>
      </div>
    </q-card-section>
  </q-card>
</template>

<script>
import { t } from 'src/i18n'

export default {
  name: 'PanicActionsCard',
  props: {
    account: { type: Object, default: null },
    exposures: { type: Object, default: () => ({ count: 0, items: [] }) },
    recurrentTransfers: { type: Array, default: () => [] },
    openOrders: { type: Array, default: () => [] },
    savingsWithdrawals: { type: Array, default: () => [] },
    withdrawRoutes: { type: Array, default: () => [] }
  },
  emits: ['cancel-powerdown', 'cancel-recurring', 'cancel-order', 'cancel-savings', 'cancel-withdraw-route', 'clear-proxy'],
  computed: {
    externalRoutes () {
      const owner = String(this.account?.name || '').trim().toLowerCase()
      return (Array.isArray(this.withdrawRoutes) ? this.withdrawRoutes : []).filter(route => {
        const destination = String(route?.to_account || route?.to || '').trim().toLowerCase()
        return Number(route?.percent) > 0 && destination && destination !== owner
      })
    }
  },
  methods: {
    recurrenceLabel (hours) {
      const value = Number(hours)
      if (!Number.isFinite(value) || value <= 0) return t('panicActionsCard.recurrenceRecurring')
      if (value === 24) return t('panicActionsCard.recurrenceDaily')
      if (value === 168) return t('panicActionsCard.recurrenceWeekly')
      if (value >= 720 && value <= 744) return t('panicActionsCard.recurrenceMonthly')
      if (value >= 8736 && value <= 8784) return t('panicActionsCard.recurrenceYearly')
      return t('panicActionsCard.recurrenceEveryHours', { hours: value })
    },
    routeKey (route) {
      return String(route?.id || '') + ':' + String(route?.to_account || route?.to || '') + ':' + String(route?.percent || 0)
    },
    routeIsExternal (route) {
      const owner = String(this.account?.name || '').trim().toLowerCase()
      const destination = String(route?.to_account || route?.to || '').trim().toLowerCase()
      return Number(route?.percent) > 0 && destination && destination !== owner
    },
    percentLabel (value) {
      const percent = Number(value)
      if (!Number.isFinite(percent)) return t('panicActionsCard.unknownPercent')
      return (percent / 100).toFixed(percent % 100 === 0 ? 0 : 2) + '%'
    }
  }
}
</script>

<style scoped>
.recovery-panic {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.recovery-card__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.recovery-card__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.3;
}

.recovery-panic__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-panic__count {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.recovery-panic__copy,
.recovery-panic__note {
  margin: 0.5rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-panic__routes {
  margin-top: 0.7rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.recovery-panic__routes-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
}

.recovery-panic__routes-head span {
  color: var(--c-text-faint);
}

.recovery-panic__routes ul {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0.4rem 0 0;
  padding: 0;
  list-style: none;
}

.recovery-panic__routes li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.recovery-panic__routes li div {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
  min-width: 0;
}

.recovery-panic__routes li strong {
  color: var(--c-text);
  font-size: var(--fs-2xs);
}

.recovery-panic__routes li span,
.recovery-panic__routes-note {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-panic__routes-note {
  margin: 0.4rem 0 0;
}

.recovery-panic__empty {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  margin-top: 0.55rem;
  padding: 0.5rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-panic__empty .q-icon {
  flex: none;
  color: var(--c-positive);
}

.recovery-panic__list {
  margin: 0.55rem 0 0;
  padding: 0;
  list-style: none;
}

.recovery-panic__list li {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.4rem 0;
  border-top: 1px solid var(--border-subtle);
}

.recovery-panic__list li:first-child {
  border-top: 0;
}

.recovery-panic__list strong,
.recovery-panic__list span {
  display: block;
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-panic__list strong {
  color: var(--c-text);
}

.recovery-panic__list span {
  color: var(--c-text-subtle);
}
</style>
