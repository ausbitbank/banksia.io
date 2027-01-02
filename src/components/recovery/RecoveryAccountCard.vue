<template>
  <q-card flat bordered class="home-card recovery-account">
    <q-card-section>
      <div class="recovery-account__head">
        <div>
          <div class="recovery-card__eyebrow">{{ $t('recoveryAccountCard.eyebrow') }}</div>
          <h2 class="recovery-card__title">{{ $t('recoveryAccountCard.title') }}</h2>
        </div>
        <q-btn
          flat
          dense
          no-caps
          color="primary"
          icon="swap_horiz"
          :label="$t('recoveryAccountCard.prepareChange')"
          @click="$emit('change')"
        />
      </div>

      <div class="recovery-account__current">
        <q-icon name="support_agent" size="18px" aria-hidden="true" />
        <div>
          <strong>{{ account?.recovery_account ? '@' + account.recovery_account : $t('recoveryAccountCard.noExplicit') }}</strong>
          <span>{{ health?.label || $t('recoveryAccountCard.activityNotChecked') }}</span>
        </div>
      </div>

      <p class="recovery-account__copy">
        {{ $t('recoveryAccountCard.copy') }}
      </p>

      <div v-if="pendingChange?.pending" class="recovery-account__pending">
        <q-icon name="schedule" size="16px" aria-hidden="true" />
        <div>
          <strong>{{ $t('recoveryAccountCard.pendingChange', { account: '@' + pendingChange.recoveryAccount }) }}</strong>
          <span>{{ $t('recoveryAccountCard.pendingEffective', { count: Math.max(1, Math.ceil(pendingChange.daysLeft || 0)) }) }}</span>
        </div>
      </div>

      <div class="recovery-account__window">
        <div class="recovery-account__window-head">
          <span>{{ $t('recoveryAccountCard.previousAuthorities') }}</span>
          <span>{{ $t('recoveryAccountCard.eligibleCount', { count: window?.eligible?.length || 0 }) }}</span>
        </div>
        <p v-if="!window?.entries?.length" class="recovery-account__empty">
          {{ $t('recoveryAccountCard.emptyWindow') }}
        </p>
        <ul v-else class="recovery-account__list">
          <li v-for="entry in window.entries" :key="entry.id">
            <div>
              <strong>{{ entry.eligible ? $t('recoveryAccountCard.eligible') : $t('recoveryAccountCard.expired') }}</strong>
              <span>{{ authorityLabel(entry.previousOwnerAuthority) }}</span>
            </div>
            <span :class="entry.eligible ? 'recovery-account__ok' : 'recovery-account__expired'">
              {{ entry.eligible ? $t('recoveryAccountCard.daysLeft', { count: Math.max(1, Math.ceil(entry.daysLeft)) }) : $t('recoveryAccountCard.expired') }}
            </span>
          </li>
        </ul>
      </div>

      <p class="recovery-account__note">
        {{ $t('recoveryAccountCard.note') }}
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import { describeAuthority } from 'src/services/account/accountRecovery'

export default {
  name: 'RecoveryAccountCard',
  props: {
    account: { type: Object, default: null },
    health: { type: Object, default: null },
    pendingChange: { type: Object, default: null },
    window: { type: Object, default: () => ({}) }
  },
  emits: ['change'],
  methods: {
    authorityLabel (authority) {
      return describeAuthority(authority).summary
    }
  }
}
</script>

<style scoped>
.recovery-account {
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

.recovery-account__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-account__current {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  margin-top: 0.55rem;
  padding: 0.5rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.recovery-account__current .q-icon {
  flex: none;
  color: var(--c-link);
}

.recovery-account__current strong,
.recovery-account__current span {
  display: block;
}

.recovery-account__current strong {
  color: var(--c-text);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.recovery-account__current span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.recovery-account__copy,
.recovery-account__note {
  margin: 0.55rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-account__pending {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  margin-top: 0.55rem;
  padding: 0.5rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 30%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
  color: var(--c-warning-soft);
}

.recovery-account__pending .q-icon {
  flex: none;
  margin-top: 1px;
}

.recovery-account__pending strong,
.recovery-account__pending span {
  display: block;
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-account__pending strong {
  color: var(--c-text);
}

.recovery-account__window {
  margin-top: 0.7rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.recovery-account__window-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.recovery-account__empty {
  margin: 0.45rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-account__list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin: 0.45rem 0 0;
  padding: 0;
  list-style: none;
}

.recovery-account__list li {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.35rem 0;
  border-top: 1px solid color-mix(in srgb, var(--c-text) 5%, transparent);
}

.recovery-account__list li:first-child {
  border-top: 0;
}

.recovery-account__list strong,
.recovery-account__list span {
  display: block;
  font-size: var(--fs-2xs);
}

.recovery-account__list strong {
  color: var(--c-text);
}

.recovery-account__list span {
  color: var(--c-text-subtle);
}

.recovery-account__ok {
  color: var(--c-positive) !important;
  white-space: nowrap;
}

.recovery-account__expired {
  color: var(--c-text-faint) !important;
  white-space: nowrap;
}
</style>
