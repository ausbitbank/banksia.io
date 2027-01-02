<template>
  <div
    class="wallet-loading"
    :role="standalone ? 'status' : null"
    :aria-busy="standalone ? 'true' : null"
    :aria-label="standalone ? label : null"
  >
    <div class="wallet-loading__header">
      <q-skeleton type="circle" size="72px" />
      <div class="wallet-loading__header-text">
        <q-skeleton type="text" width="180px" />
        <q-skeleton type="text" width="280px" />
      </div>
    </div>
    <q-skeleton type="rect" height="150px" class="wallet-loading__portfolio" />
    <div class="wallet-loading__grid">
      <q-skeleton v-for="i in 5" :key="i" type="rect" height="176px" />
    </div>
    <q-skeleton type="rect" height="240px" class="wallet-loading__activity" />
  </div>
</template>

<script>
import { t } from 'src/i18n'

export default {
  name: 'WalletLoadingSkeleton',
  props: {
    label: { type: String, default: () => t('walletLoadingSkeleton.loading') },
    standalone: { type: Boolean, default: true }
  }
}
</script>

<style scoped>
.wallet-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: 1280px;
  min-height: 78vh;
  margin: 0 auto;
  padding: var(--space-4);
}

.wallet-loading__header {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 112px;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.wallet-loading__header-text {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  flex: 1;
  min-width: 0;
}

.wallet-loading__grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.55rem;
}

.wallet-loading__activity {
  min-height: 240px;
}

@media (max-width: 1099px) {
  .wallet-loading__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 699px) {
  .wallet-loading__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 599px) {
  .wallet-loading {
    gap: var(--space-3);
    padding: var(--space-3) var(--space-2) var(--space-5);
  }
}
</style>
