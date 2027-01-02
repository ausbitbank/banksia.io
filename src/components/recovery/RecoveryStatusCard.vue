<template>
  <q-card flat bordered class="home-card recovery-status">
    <q-card-section>
      <div class="recovery-status__head">
        <div>
          <div class="recovery-card__eyebrow">{{ $t('recoveryStatusCard.eyebrow') }}</div>
          <h2 class="recovery-card__title">{{ $t('recoveryStatusCard.title') }}</h2>
        </div>
        <q-badge v-if="showLevel" :color="badgeColor" :text-color="badgeTextColor" :label="levelLabel" />
      </div>

      <p class="recovery-status__summary">
        {{ $t('recoveryStatusCard.summary') }}
      </p>

      <div class="recovery-status__facts">
        <div class="recovery-status__fact">
          <span class="recovery-status__label">{{ $t('recoveryStatusCard.ownerChanged') }}</span>
          <strong>{{ ownerUpdateLabel }}</strong>
          <small>{{ windowLabel }}</small>
        </div>
        <div class="recovery-status__fact">
          <span class="recovery-status__label">{{ $t('recoveryStatusCard.recoveryAccount') }}</span>
          <strong>{{ recoveryAccountLabel }}</strong>
          <small>{{ recoveryHealthLabel }}</small>
        </div>
        <div class="recovery-status__fact">
          <span class="recovery-status__label">{{ $t('recoveryStatusCard.recoveryRequest') }}</span>
          <strong>{{ requestLabel }}</strong>
          <small>{{ pendingChangeLabel }}</small>
        </div>
        <div class="recovery-status__fact">
          <span class="recovery-status__label">{{ $t('recoveryStatusCard.baseline') }}</span>
          <strong>{{ baselineLabel }}</strong>
          <small>{{ baselineHint }}</small>
        </div>
      </div>

      <q-expansion-item
        class="recovery-status__checklist"
        dense
        :default-opened="level === 'urgent'"
      >
        <template #header>
          <div class="recovery-status__checklist-head">
            <span>{{ $t('recoveryStatusCard.checklistTitle') }}</span>
            <span class="recovery-status__count">{{ checklist.label }}</span>
          </div>
        </template>
        <ul>
          <li v-for="item in checklist.items" :key="item.id" :class="'recovery-status__item recovery-status__item--' + item.status">
            <q-icon :name="statusIcon(item.status)" size="16px" aria-hidden="true" />
            <div>
              <span class="recovery-status__item-label">{{ item.label }}</span>
              <span class="recovery-status__item-detail">{{ item.detail }}</span>
            </div>
          </li>
        </ul>
      </q-expansion-item>

      <p class="recovery-status__note">
        {{ $t('recoveryStatusCard.note') }}
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import { t } from 'src/i18n'

export default {
  name: 'RecoveryStatusCard',
  props: {
    account: { type: Object, default: null },
    level: { type: String, default: 'low' },
    levelLabel: { type: String, default: () => t('recoveryStatusCard.levelLabelDefault') },
    window: { type: Object, default: () => ({}) },
    request: { type: Object, default: null },
    pendingChange: { type: Object, default: null },
    recoveryHealth: { type: Object, default: null },
    checklist: { type: Object, default: () => ({ items: [], label: t('recoveryStatusCard.notChecked') }) },
    baseline: { type: Object, default: null },
    ownerVerification: { type: Object, default: null },
    loading: { type: Boolean, default: false },
    showLevel: { type: Boolean, default: true }
  },
  computed: {
    badgeColor () {
      if (this.level === 'urgent') return 'red-9'
      if (this.level === 'review') return 'orange-9'
      if (this.level === 'unknown') return 'grey-7'
      return 'green-9'
    },
    badgeTextColor () {
      return this.level === 'review' ? 'black' : 'white'
    },
    ownerUpdateLabel () {
      const value = this.account?.last_owner_update
      if (!value || String(value).startsWith('1970')) return t('recoveryStatusCard.neverRecorded')
      return dayjs.utc(value).fromNow()
    },
    windowLabel () {
      if (this.window?.status === 'window-open') {
        return t('recoveryStatusCard.windowOpen', { count: Math.max(1, Math.ceil(this.window.daysLeft || 0)) })
      }
      if (this.window?.status === 'window-missing') return t('recoveryStatusCard.windowMissing')
      if (this.window?.status === 'history-available') {
        return this.window.eligible?.length ? t('recoveryStatusCard.historyAvailable') : t('recoveryStatusCard.historyExpired')
      }
      return t('recoveryStatusCard.noRecentChange')
    },
    recoveryAccountLabel () {
      const name = String(this.account?.recovery_account || '').trim()
      return name ? '@' + name : t('recoveryStatusCard.notSet')
    },
    recoveryHealthLabel () {
      return this.recoveryHealth?.label || t('recoveryStatusCard.activityNotChecked')
    },
    requestLabel () {
      if (!this.request) return t('recoveryStatusCard.noneActive')
      if (this.request.expired) return t('recoveryStatusCard.expired')
      return t('recoveryStatusCard.hoursLeft', { hours: Math.max(1, Math.ceil(this.request.hoursLeft || 0)) })
    },
    pendingChangeLabel () {
      if (!this.pendingChange?.pending) return t('recoveryStatusCard.noPendingChange')
      return t('recoveryStatusCard.pendingChange', {
        account: this.pendingChange.recoveryAccount,
        days: Math.max(1, Math.ceil(this.pendingChange.daysLeft || 0))
      })
    },
    baselineLabel () {
      return this.baseline?.short ? this.baseline.short.slice(0, 8) + '…' : t('recoveryStatusCard.notMarkedYet')
    },
    baselineHint () {
      if (this.ownerVerification?.at) return t('recoveryStatusCard.ownerProven', { time: dayjs.utc(this.ownerVerification.at).fromNow() })
      if (!this.baseline?.short) return t('recoveryStatusCard.markBaseline')
      return this.baseline.ownerVerifiedAt ? t('recoveryStatusCard.drillRecorded') : t('recoveryStatusCard.storedLocal')
    }
  },
  methods: {
    statusIcon (status) {
      if (status === 'ok') return 'check_circle'
      if (status === 'warn') return 'warning'
      if (status === 'bad') return 'cancel'
      return 'help_outline'
    }
  }
}
</script>

<style scoped>
.recovery-status {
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

.recovery-status__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-status__summary {
  margin: 0.35rem 0 0.75rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.recovery-status__facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
  gap: 0.55rem;
}

.recovery-status__fact {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  padding: 0.55rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.recovery-status__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.recovery-status__fact strong {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.recovery-status__fact small {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.recovery-status__checklist {
  margin-top: 0.8rem;
  padding-top: 0.2rem;
  border-top: 1px solid var(--border-subtle);
}

.recovery-status__checklist :deep(.q-item) {
  min-height: 34px;
  padding: 0;
}

.recovery-status__checklist-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  padding-right: 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.recovery-status__count {
  color: var(--c-text-subtle);
  letter-spacing: 0;
  text-transform: none;
}

.recovery-status__checklist ul {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin: 0.45rem 0 0;
  padding: 0;
  list-style: none;
}

.recovery-status__item {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  min-width: 0;
}

.recovery-status__item .q-icon {
  flex: none;
  margin-top: 1px;
}

.recovery-status__item--ok .q-icon { color: var(--c-positive); }
.recovery-status__item--warn .q-icon { color: var(--c-warning); }
.recovery-status__item--bad .q-icon { color: var(--c-negative); }
.recovery-status__item--unknown .q-icon { color: var(--c-text-faint); }

.recovery-status__item-label {
  display: block;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
  line-height: 1.35;
}

.recovery-status__item-detail {
  display: block;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.recovery-status__note {
  margin: 0.7rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>
