<template>
  <q-card flat bordered class="home-card recovery-status">
    <q-card-section>
      <div class="recovery-status__head">
        <div>
          <div class="recovery-card__eyebrow">Recovery status</div>
          <h2 class="recovery-card__title">Account safety overview</h2>
        </div>
        <q-badge v-if="showLevel" :color="badgeColor" :text-color="badgeTextColor" :label="levelLabel" />
      </div>

      <p class="recovery-status__summary">
        Public chain state only. This page cannot see your private keys or prove who controls them.
      </p>

      <div class="recovery-status__facts">
        <div class="recovery-status__fact">
          <span class="recovery-status__label">Owner authority changed</span>
          <strong>{{ ownerUpdateLabel }}</strong>
          <small>{{ windowLabel }}</small>
        </div>
        <div class="recovery-status__fact">
          <span class="recovery-status__label">Recovery account</span>
          <strong>{{ recoveryAccountLabel }}</strong>
          <small>{{ recoveryHealthLabel }}</small>
        </div>
        <div class="recovery-status__fact">
          <span class="recovery-status__label">Recovery request</span>
          <strong>{{ requestLabel }}</strong>
          <small>{{ pendingChangeLabel }}</small>
        </div>
        <div class="recovery-status__fact">
          <span class="recovery-status__label">Trusted baseline</span>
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
            <span>Readiness checklist</span>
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
        A clear checklist is not a guarantee. Recovery depends on keeping a recent owner key and a trustee you can actually reach.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import moment from 'src/utils/time'

export default {
  name: 'RecoveryStatusCard',
  props: {
    account: { type: Object, default: null },
    level: { type: String, default: 'low' },
    levelLabel: { type: String, default: 'No recovery warnings' },
    window: { type: Object, default: () => ({}) },
    request: { type: Object, default: null },
    pendingChange: { type: Object, default: null },
    recoveryHealth: { type: Object, default: null },
    checklist: { type: Object, default: () => ({ items: [], label: 'Not checked' }) },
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
      if (!value || String(value).startsWith('1970')) return 'Never recorded'
      return moment.utc(value).fromNow()
    },
    windowLabel () {
      if (this.window?.status === 'window-open') {
        return 'Recovery window open · ' + Math.max(1, Math.ceil(this.window.daysLeft || 0)) + ' days left'
      }
      if (this.window?.status === 'window-missing') return 'Recent change, no previous owner key returned'
      if (this.window?.status === 'history-available') {
        return this.window.eligible?.length ? 'Previous owner history is available' : 'Previous owner history has expired'
      }
      return 'No recent owner change'
    },
    recoveryAccountLabel () {
      const name = String(this.account?.recovery_account || '').trim()
      return name ? '@' + name : 'Not set'
    },
    recoveryHealthLabel () {
      return this.recoveryHealth?.label || 'Activity not checked'
    },
    requestLabel () {
      if (!this.request) return 'None active'
      if (this.request.expired) return 'Expired'
      return Math.max(1, Math.ceil(this.request.hoursLeft || 0)) + 'h left'
    },
    pendingChangeLabel () {
      if (!this.pendingChange?.pending) return 'No pending account change'
      return 'Changes to @' + this.pendingChange.recoveryAccount + ' in ' + Math.max(1, Math.ceil(this.pendingChange.daysLeft || 0)) + 'd'
    },
    baselineLabel () {
      return this.baseline?.short ? this.baseline.short.slice(0, 8) + '…' : 'Not marked yet'
    },
    baselineHint () {
      if (this.ownerVerification?.at) return 'Owner key proven ' + moment.utc(this.ownerVerification.at).fromNow()
      if (!this.baseline?.short) return 'Mark the current authorities after review'
      return this.baseline.ownerVerifiedAt ? 'Owner key drill recorded' : 'Stored in this browser only'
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
