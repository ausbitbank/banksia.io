<template>
  <q-card v-if="alerts.length" flat bordered class="witness-alerts">
    <q-card-section class="witness-alerts__body">
      <div class="witness-alerts__head">
        <div>
          <div class="witness-alerts__eyebrow">{{ $t('witnessAlertList.eyebrow') }}</div>
          <h2 class="witness-alerts__title">{{ $t('witnessAlertList.checksToReview', { count: alerts.length }) }}</h2>
        </div>
        <q-badge :color="badgeColor" :text-color="badgeTextColor">{{ summaryLabel }}</q-badge>
      </div>

      <ul class="witness-alerts__list">
        <li
          v-for="alert in alerts"
          :key="alert.id"
          class="witness-alerts__item"
          :class="'witness-alerts__item--' + alert.severity"
        >
          <q-icon :name="alert.icon || 'warning'" size="18px" aria-hidden="true" />
          <div class="witness-alerts__copy">
            <strong>{{ alert.label }}</strong>
            <span>{{ alert.detail }}</span>
          </div>
          <q-btn
            v-if="alert.action"
            flat
            dense
            no-caps
            size="sm"
            color="primary"
            :label="actionLabel(alert.action)"
            @click="$emit('action', alert.action)"
          />
        </li>
      </ul>
    </q-card-section>
  </q-card>

  <q-card v-else-if="checked" flat bordered class="witness-alerts witness-alerts--clear">
    <q-card-section class="witness-alerts__clear">
      <q-icon name="check_circle" color="green" size="22px" aria-hidden="true" />
      <div>
        <strong>{{ $t('witnessAlertList.allClearTitle') }}</strong>
        <span>{{ $t('witnessAlertList.allClearBody') }}</span>
      </div>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.witness-alerts {
  overflow: hidden;
  margin-bottom: var(--space-3);
  border-color: color-mix(in srgb, var(--c-warning) 30%, transparent);
  background: color-mix(in srgb, var(--c-warning) 5%, transparent);
}

.witness-alerts--clear {
  border-color: color-mix(in srgb, var(--c-positive) 28%, transparent);
  background: color-mix(in srgb, var(--c-positive) 5%, transparent);
}

.witness-alerts__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0.75rem 1rem;
}

.witness-alerts__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.witness-alerts__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.witness-alerts__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.witness-alerts__list {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.witness-alerts__item {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
  color: var(--c-text-muted);
}

.witness-alerts__item--critical {
  border-color: color-mix(in srgb, var(--c-negative) 40%, transparent);
  color: var(--c-negative);
}

.witness-alerts__item--warning {
  border-color: color-mix(in srgb, var(--c-warning) 40%, transparent);
  color: var(--c-warning-soft);
}

.witness-alerts__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.witness-alerts__copy strong {
  color: currentColor;
  font-weight: 600;
}

.witness-alerts__copy span {
  color: var(--c-text-subtle);
}

.witness-alerts__clear {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.65rem 1rem;
}

.witness-alerts__clear div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.witness-alerts__clear strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.witness-alerts__clear span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

@media (max-width: 599px) {
  .witness-alerts__item {
    flex-wrap: wrap;
  }

  .witness-alerts__item :deep(.q-btn) {
    margin-left: 1.6rem;
  }
}
</style>

<script>
import { t } from 'src/i18n'

const ACTION_LABEL_KEYS = {
  feed: 'witnessAlertList.actionFixFeed',
  production: 'witnessAlertList.actionInspect',
  rank: 'witnessAlertList.actionViewRank',
  security: 'witnessAlertList.actionReview',
  governance: 'witnessAlertList.actionReview',
  operations: 'witnessAlertList.actionUpgrade'
}

export default {
  name: 'WitnessAlertList',
  props: {
    alerts: { type: Array, default: () => [] },
    checked: { type: Boolean, default: false }
  },
  emits: ['action'],
  computed: {
    badgeColor () {
      if (this.alerts.some(alert => alert.severity === 'critical')) return 'red-9'
      return 'orange-9'
    },
    badgeTextColor () {
      return this.alerts.some(alert => alert.severity === 'critical') ? 'white' : 'black'
    },
    summaryLabel () {
      const critical = this.alerts.filter(alert => alert.severity === 'critical').length
      const warning = this.alerts.filter(alert => alert.severity === 'warning').length
      if (critical) return t('witnessAlertList.criticalCount', { count: critical })
      if (warning) return t('witnessAlertList.warningCount', { count: warning })
      return t('witnessAlertList.noteCount', { count: this.alerts.length })
    }
  },
  methods: {
    actionLabel (action) {
      return t(ACTION_LABEL_KEYS[action] || 'witnessAlertList.actionOpen')
    }
  }
}
</script>
