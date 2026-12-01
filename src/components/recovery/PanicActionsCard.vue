<template>
  <q-card flat bordered class="home-card recovery-panic">
    <q-card-section>
      <div class="recovery-panic__head">
        <div>
          <div class="recovery-card__eyebrow">Exposure</div>
          <h2 class="recovery-card__title">Stop the bleeding</h2>
        </div>
        <span class="recovery-panic__count">{{ exposures?.count || 0 }} open</span>
      </div>

      <p class="recovery-panic__copy">
        These actions use active authority. They stop known mechanisms but do not replace an owner-key reset.
      </p>

      <div v-if="exposures?.checked === false" class="recovery-panic__empty">
        <q-icon name="help_outline" size="18px" aria-hidden="true" />
        <span>Some exposure checks failed. Open orders, recurring transfers or savings withdrawals cannot be ruled out.</span>
      </div>
      <div v-else-if="!exposures?.count" class="recovery-panic__empty">
        <q-icon name="check_circle" size="18px" aria-hidden="true" />
        <span>No power-down, recurring transfer, open order, savings withdrawal or voting proxy was found.</span>
      </div>

      <ul v-else class="recovery-panic__list">
        <li v-if="exposures.powerDown">
          <div>
            <strong>Power-down is active</strong>
            <span>{{ account?.vesting_withdraw_rate }} is leaving Hive Power weekly.</span>
          </div>
          <q-btn flat dense no-caps color="primary" label="Queue cancel" @click="$emit('cancel-powerdown')" />
        </li>

        <li v-for="row in recurrentTransfers" :key="'recurring-' + (row.id || row.pair_id || row.to)">
          <div>
            <strong>Recurring to @{{ row.to }}</strong>
            <span>{{ row.amount }} · {{ recurrenceLabel(row.recurrence) }}</span>
          </div>
          <q-btn flat dense no-caps color="primary" label="Queue cancel" @click="$emit('cancel-recurring', row)" />
        </li>

        <li v-for="order in openOrders" :key="'order-' + order.orderid">
          <div>
            <strong>Open order #{{ order.orderid }}</strong>
            <span>{{ order.sell_price?.base || '' }} / {{ order.sell_price?.quote || '' }}</span>
          </div>
          <q-btn flat dense no-caps color="primary" label="Queue cancel" @click="$emit('cancel-order', order.orderid)" />
        </li>

        <li v-for="request in savingsWithdrawals" :key="'savings-' + request.request_id">
          <div>
            <strong>Savings withdrawal #{{ request.request_id }}</strong>
            <span>{{ request.amount || 'Pending' }}</span>
          </div>
          <q-btn flat dense no-caps color="primary" label="Queue cancel" @click="$emit('cancel-savings', request.request_id)" />
        </li>

        <li v-if="exposures.proxy">
          <div>
            <strong>Voting proxy is set</strong>
            <span>@{{ exposures.proxy }} controls witness and proposal votes.</span>
          </div>
          <q-btn flat dense no-caps color="primary" label="Queue clear" @click="$emit('clear-proxy')" />
        </li>
      </ul>

      <p class="recovery-panic__note">
        Cancelling an action does not remove the key that created it. Rotate any exposed key with the owner or active authority you still control.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
export default {
  name: 'PanicActionsCard',
  props: {
    account: { type: Object, default: null },
    exposures: { type: Object, default: () => ({ count: 0, items: [] }) },
    recurrentTransfers: { type: Array, default: () => [] },
    openOrders: { type: Array, default: () => [] },
    savingsWithdrawals: { type: Array, default: () => [] }
  },
  emits: ['cancel-powerdown', 'cancel-recurring', 'cancel-order', 'cancel-savings', 'clear-proxy'],
  methods: {
    recurrenceLabel (hours) {
      const value = Number(hours)
      if (!Number.isFinite(value) || value <= 0) return 'recurring'
      if (value === 24) return 'daily'
      if (value === 168) return 'weekly'
      if (value >= 720 && value <= 744) return 'monthly'
      if (value >= 8736 && value <= 8784) return 'yearly'
      return 'every ' + value + ' hours'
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
