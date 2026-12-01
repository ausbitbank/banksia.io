<template>
  <q-card flat bordered class="home-card recovery-findings">
    <q-card-section>
      <div class="recovery-findings__head">
        <div>
          <div class="recovery-card__eyebrow">Signals</div>
          <h2 class="recovery-card__title">What needs review</h2>
        </div>
        <span class="recovery-findings__count">{{ findings.length }} signal{{ findings.length === 1 ? '' : 's' }}</span>
      </div>

      <p v-if="!findings.length" class="recovery-findings__empty">
        No recovery-relevant signal was found in the public state. That is not proof the account is safe.
      </p>

      <ul v-else class="recovery-findings__list">
        <li v-for="item in visible" :key="item.id" :class="'recovery-findings__item recovery-findings__item--' + item.severity">
          <q-icon :name="item.icon || 'info'" size="17px" aria-hidden="true" />
          <div class="recovery-findings__body">
            <div class="recovery-findings__label">{{ item.label }}</div>
            <div class="recovery-findings__detail">{{ item.detail }}</div>
            <q-btn
              v-if="item.action"
              flat
              dense
              no-caps
              size="sm"
              color="primary"
              class="recovery-findings__action"
              :label="actionLabel(item)"
              @click="$emit('action', item)"
            />
          </div>
        </li>
      </ul>

      <q-btn
        v-if="hiddenCount > 0"
        flat
        dense
        no-caps
        color="primary"
        icon="expand_more"
        class="recovery-findings__more"
        :label="'Show all ' + findings.length + ' signals in Review'"
        @click="$emit('show-all')"
      />

      <p class="recovery-findings__note">
        Signals are descriptive, not proof of compromise. Confirm unexpected changes with your own records or trustee before signing.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
const ACTION_LABELS = {
  'open-owner-timeline': 'Review timeline',
  'open-recovery-window': 'Open recovery steps',
  'review-recovery-request': 'Review request',
  'change-recovery-account': 'Change recovery account',
  'review-recovery-account-change': 'Review pending change',
  'review-voting-rights': 'Review voting rights',
  'edit-owner-authority': 'Prepare owner change',
  'edit-active-authority': 'Edit active authority',
  'review-key-reuse': 'Review key reuse',
  'explain-recovery': 'See recovery options',
  'open-safety': 'Open safety check',
  'witness-settings': 'Open witness settings',
  'cancel-powerdown': 'Queue cancel power-down',
  'review-recurring': 'Review recurring transfers',
  'review-orders': 'Review open orders',
  'review-savings': 'Review savings withdrawals',
  'review-withdraw-routes': 'Review withdrawal routes',
  'clear-proxy': 'Prepare clear proxy'
}

export default {
  name: 'RecoveryFindingsCard',
  props: {
    findings: { type: Array, default: () => [] },
    limit: { type: Number, default: 0 }
  },
  emits: ['action', 'show-all'],
  computed: {
    visible () {
      const rows = Array.isArray(this.findings) ? this.findings : []
      return this.limit > 0 ? rows.slice(0, this.limit) : rows
    },
    hiddenCount () {
      const rows = Array.isArray(this.findings) ? this.findings : []
      return this.limit > 0 ? Math.max(0, rows.length - this.limit) : 0
    }
  },
  methods: {
    actionLabel (item) {
      return ACTION_LABELS[item.action] || 'Review'
    }
  }
}
</script>

<style scoped>
.recovery-findings {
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

.recovery-findings__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-findings__count {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.recovery-findings__empty {
  margin: 0.5rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.recovery-findings__list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin: 0.6rem 0 0;
  padding: 0;
  list-style: none;
}

.recovery-findings__item {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  padding: 0.5rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.recovery-findings__item > .q-icon {
  flex: none;
  margin-top: 1px;
}

.recovery-findings__item--critical {
  border-color: color-mix(in srgb, var(--c-negative) 40%, transparent);
  background: color-mix(in srgb, var(--c-negative) 6%, transparent);
  color: var(--c-negative);
}

.recovery-findings__item--warning {
  border-color: color-mix(in srgb, var(--c-warning) 32%, transparent);
  background: color-mix(in srgb, var(--c-warning) 5%, transparent);
  color: var(--c-warning-soft);
}

.recovery-findings__item--info {
  color: var(--c-link-hover);
}

.recovery-findings__body {
  min-width: 0;
}

.recovery-findings__label {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  line-height: 1.35;
}

.recovery-findings__detail {
  margin-top: 0.1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-findings__action {
  margin: 0.25rem 0 0 -0.35rem;
}

.recovery-findings__more {
  margin: 0.3rem 0 0 -0.35rem;
}

.recovery-findings__note {
  margin: 0.65rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>
