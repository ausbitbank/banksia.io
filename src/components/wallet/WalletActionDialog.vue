<template>
  <q-card flat class="wallet-action" :class="'wallet-action--' + tone" :style="widthStyle">
    <q-card-section class="wallet-action__head">
      <div class="wallet-action__title-wrap">
        <q-avatar size="34px" class="wallet-action__icon" aria-hidden="true">
          <q-icon :name="icon" size="18px" />
        </q-avatar>
        <div class="wallet-action__heading">
          <div class="wallet-action__eyebrow">{{ eyebrow }}</div>
          <h2 class="wallet-action__title">{{ title }}</h2>
        </div>
      </div>
      <q-btn flat dense round icon="close" :aria-label="closeLabel" v-close-popup />
    </q-card-section>

    <q-card-section class="wallet-action__body">
      <slot />
    </q-card-section>

    <q-card-actions v-if="$slots.actions" class="wallet-action__actions">
      <slot name="actions" />
    </q-card-actions>
  </q-card>
</template>

<script>
import { t } from 'src/i18n'

export default {
  name: 'WalletActionDialog',
  props: {
    eyebrow: { type: String, default: () => t('walletActionDialog.eyebrow') },
    title: { type: String, required: true },
    icon: { type: String, default: 'account_balance_wallet' },
    tone: {
      type: String,
      default: 'primary',
      validator: value => ['primary', 'positive', 'warning', 'negative', 'info'].includes(value)
    },
    closeLabel: { type: String, default: () => t('walletActionDialog.close') },
    width: { type: String, default: '460px' }
  },
  computed: {
    widthStyle () {
      return { '--wallet-action-width': this.width }
    }
  }
}
</script>

<style scoped>
.wallet-action {
  width: var(--wallet-action-width, 460px);
  max-width: 94vw;
  overflow: hidden;
  background: var(--c-surface);
}

.wallet-action--primary {
  --wa-accent: var(--c-primary);
  --wa-accent-soft: var(--c-primary-soft);
}

.wallet-action--positive {
  --wa-accent: var(--c-positive);
  --wa-accent-soft: var(--c-positive-soft);
}

.wallet-action--warning {
  --wa-accent: var(--c-warning);
  --wa-accent-soft: var(--c-warning-soft);
}

.wallet-action--negative {
  --wa-accent: var(--c-negative);
  --wa-accent-soft: var(--c-negative-soft);
}

.wallet-action--info {
  --wa-accent: var(--c-info);
  --wa-accent-soft: var(--c-info);
}

.wallet-action__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 0.9rem 1rem 0.75rem;
  border-bottom: 1px solid var(--border-subtle);
}

.wallet-action__title-wrap {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  min-width: 0;
}

.wallet-action__icon {
  flex: none;
  border: 1px solid color-mix(in srgb, var(--wa-accent) 35%, transparent);
  background: color-mix(in srgb, var(--wa-accent) 9%, transparent);
  color: var(--wa-accent-soft);
}

.wallet-action__heading {
  min-width: 0;
}

.wallet-action__eyebrow {
  color: var(--wa-accent-soft);
  font-size: var(--fs-2xs);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.wallet-action__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
  line-height: 1.25;
}

.wallet-action__body {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: 0.9rem 1rem 0.35rem;
}

.wallet-action__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.35rem;
  flex-wrap: wrap;
  padding: 0.55rem 1rem 1rem;
}

/* Shared body pieces used by the wallet forms. */
.wallet-action :deep(.wa-stack) {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.wallet-action :deep(.wa-field) {
  width: 100%;
}

.wallet-action :deep(.wa-label) {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.wallet-action :deep(.wa-hint) {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.wallet-action :deep(.wa-hint strong) {
  color: var(--c-text-muted);
  font-variant-numeric: tabular-nums;
}

.wallet-action :deep(.wa-note),
.wallet-action :deep(.wa-warning),
.wallet-action :deep(.wa-error),
.wallet-action :deep(.wa-success) {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 0.5rem 0.62rem;
  border: 1px solid;
  border-radius: var(--radius-md);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.wallet-action :deep(.wa-note) {
  border-color: var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-subtle);
}

.wallet-action :deep(.wa-warning) {
  border-color: color-mix(in srgb, var(--c-warning) 32%, transparent);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
  color: var(--c-warning-soft);
}

.wallet-action :deep(.wa-error) {
  border-color: color-mix(in srgb, var(--c-negative) 36%, transparent);
  background: color-mix(in srgb, var(--c-negative) 7%, transparent);
  color: var(--c-negative-soft);
}

.wallet-action :deep(.wa-success) {
  border-color: color-mix(in srgb, var(--c-positive) 36%, transparent);
  background: color-mix(in srgb, var(--c-positive) 7%, transparent);
  color: var(--c-positive-soft);
}

.wallet-action :deep(.wa-card) {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-shadow) 18%, transparent);
}

.wallet-action :deep(.wa-summary-row) {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.wallet-action :deep(.wa-summary-row strong) {
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}

.wallet-action :deep(.wa-summary-row--total) {
  padding-top: 0.3rem;
  border-top: 1px solid var(--border-subtle);
}

.wallet-action :deep(.wa-summary-row--total strong) {
  color: var(--wa-accent-soft);
}

.wallet-action :deep(.wa-amount-input input) {
  font-size: var(--fs-md);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.wallet-action :deep(.wa-suffix) {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.wallet-action :deep(.wa-full) {
  width: 100%;
}

@media (max-width: 599px) {
  .wallet-action__head {
    padding: 0.8rem 0.85rem 0.65rem;
  }

  .wallet-action__body {
    padding: 0.8rem 0.85rem 0.3rem;
  }

  .wallet-action__actions {
    padding: 0.5rem 0.85rem 0.85rem;
  }
}
</style>
