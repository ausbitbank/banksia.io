<template>
  <q-card flat bordered class="wallet-card wallet-portfolio">
    <q-card-section class="wallet-portfolio__head">
      <div class="wallet-portfolio__identity">
        <div class="wallet-eyebrow">{{ $t('walletPortfolioHeader.eyebrow') }}</div>
        <h2 class="wallet-portfolio__title">{{ $t('walletPortfolioHeader.title') }}</h2>
        <div class="wallet-portfolio__sub">{{ $t('walletPortfolioHeader.subtitle', { account: accountName }) }}</div>
      </div>

      <div class="wallet-portfolio__actions">
        <q-btn v-if="loggedIn" no-caps outline color="primary" icon="send" :label="$t('walletPortfolioHeader.send')" :aria-label="$t('walletPortfolioHeader.sendAria')">
          <q-menu>
            <q-list bordered separator role="group">
              <q-item clickable @click="$emit('send-hive')">
                <q-item-section avatar><q-icon name="send" color="primary" /></q-item-section>
                <q-item-section>{{ $t('walletPortfolioHeader.sendHive') }}</q-item-section>
                <q-item-section side><q-badge color="orange-9" text-color="black">{{ $t('walletPortfolioHeader.active') }}</q-badge></q-item-section>
              </q-item>
              <q-item clickable @click="$emit('send-hbd')">
                <q-item-section avatar><q-icon name="send" color="primary" /></q-item-section>
                <q-item-section>{{ $t('walletPortfolioHeader.sendHbd') }}</q-item-section>
                <q-item-section side><q-badge color="orange-9" text-color="black">{{ $t('walletPortfolioHeader.active') }}</q-badge></q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
        <q-btn v-if="loggedIn" no-caps outline color="green" icon="arrow_upward" :label="$t('walletPortfolioHeader.powerUp')" :aria-label="$t('walletPortfolioHeader.powerUpAria')" @click="$emit('power-up')" />
        <q-btn flat round dense icon="refresh" :aria-label="$t('walletPortfolioHeader.refreshAria')" :title="$t('walletPortfolioHeader.refreshAria')" :loading="refreshing" @click="$emit('refresh')" />
      </div>
    </q-card-section>

    <div class="wallet-portfolio__value">
      <div class="wallet-portfolio__total" :title="pricesReady ? $t('walletPortfolioHeader.totalTitle') : $t('walletPortfolioHeader.pricesLoadingTitle')">
        <template v-if="pricesReady">{{ totalLabel }}</template>
        <template v-else>—</template>
      </div>
      <div class="wallet-portfolio__chips">
        <span v-if="changePercent !== null" class="wallet-chip" :class="changePercent >= 0 ? 'wallet-chip--up' : 'wallet-chip--down'">
          <q-icon :name="changePercent >= 0 ? 'arrow_upward' : 'arrow_downward'" aria-hidden="true" />
          {{ $t('walletPortfolioHeader.change24h', { percent: Math.abs(changePercent).toFixed(2) }) }}
        </span>
        <span v-else class="wallet-chip">{{ $t('walletPortfolioHeader.changeUnavailable') }}</span>
        <span class="wallet-chip" :title="$t('walletPortfolioHeader.hpAprTitle')">
          <q-icon name="bolt" aria-hidden="true" />
          {{ $t('walletPortfolioHeader.hpAprValue', { value: hiveApr !== null ? hiveApr.toFixed(2) + '%' : '—' }) }}
        </span>
        <span class="wallet-chip" :title="$t('walletPortfolioHeader.hbdAprTitle')">
          <q-icon name="savings" aria-hidden="true" />
          {{ $t('walletPortfolioHeader.hbdAprValue', { value: hbdApr ? hbdApr.toFixed(2) + '%' : '0.00%' }) }}
        </span>
      </div>
    </div>

    <q-card-section class="wallet-portfolio__footer">
      <nav class="wallet-jump" :aria-label="$t('walletPortfolioHeader.sectionsAria')">
        <router-link
          v-for="tab in tabs"
          :key="tab.section"
          class="wallet-jump__link"
          :class="{ 'wallet-jump__link--active': tab.section === activeSection }"
          :to="{ path: $route.path, hash: '#' + tab.section }"
          :aria-current="tab.section === activeSection ? 'location' : undefined"
        >{{ tab.label }}</router-link>
      </nav>
      <span v-if="loggedIn" class="wallet-portfolio__note">
        <q-icon name="key" aria-hidden="true" />
        {{ $t('walletPortfolioHeader.note') }}
      </span>
    </q-card-section>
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

.wallet-portfolio__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: 1rem 1.1rem 0.5rem;
}

.wallet-portfolio__title {
  margin: 0.12rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
  line-height: 1.2;
}

.wallet-portfolio__sub {
  margin-top: 0.2rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.wallet-portfolio__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.wallet-portfolio__value {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: 0 1.1rem 0.9rem;
}

.wallet-portfolio__total {
  color: var(--c-text);
  font-size: clamp(1.9rem, 3.4vw, 2.6rem);
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.wallet-portfolio__chips {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.wallet-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.2rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.wallet-chip--up {
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  color: var(--c-positive);
}

.wallet-chip--down {
  border-color: color-mix(in srgb, var(--c-negative) 35%, transparent);
  color: var(--c-negative);
}

.wallet-portfolio__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  flex-wrap: wrap;
  padding: 0.55rem 1.1rem 0.65rem;
  border-top: 1px solid var(--border-subtle);
}

.wallet-jump {
  display: flex;
  align-items: center;
  gap: 0.35rem 0.85rem;
  flex-wrap: wrap;
}

.wallet-jump__link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--c-link);
  font: inherit;
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.wallet-jump__link:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.wallet-jump__link--active {
  color: var(--c-text);
  text-decoration: underline;
  text-decoration-color: var(--c-link);
  text-underline-offset: 4px;
}

.wallet-portfolio__note {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

@media (max-width: 599px) {
  .wallet-portfolio__head,
  .wallet-portfolio__value {
    padding-left: 0.8rem;
    padding-right: 0.8rem;
  }

  .wallet-portfolio__footer {
    padding-left: 0.8rem;
    padding-right: 0.8rem;
  }

  .wallet-portfolio__total {
    font-size: var(--fs-3xl);
  }
}
</style>

<script>
import { formatUsd } from 'src/services/wallet/wallet'

export default {
  name: 'WalletPortfolioHeader',
  props: {
    accountName: { type: String, required: true },
    totalUsd: { type: Number, default: 0 },
    pricesReady: { type: Boolean, default: false },
    changePercent: { type: Number, default: null },
    hiveApr: { type: Number, default: null },
    hbdApr: { type: Number, default: 0 },
    loggedIn: { type: Boolean, default: false },
    refreshing: { type: Boolean, default: false },
    hasMagi: { type: Boolean, default: false }
  },
  emits: ['refresh', 'send-hive', 'send-hbd', 'power-up', 'navigate'],
  computed: {
    // Rendered in page order; each one is a #hash the wallet page scrolls to,
    // so refresh and back keep the last navigation.
    tabs () {
      const tabs = [
        { section: 'overview', label: this.$t('walletPortfolioHeader.tabOverview') },
        { section: 'delegations', label: this.$t('walletPortfolioHeader.tabDelegations') },
        { section: 'recent', label: this.$t('walletPortfolioHeader.tabRecent') },
        { section: 'activity', label: this.$t('walletPortfolioHeader.tabActivity') },
        { section: 'curation', label: this.$t('walletPortfolioHeader.tabCuration') },
        { section: 'recurring', label: this.$t('walletPortfolioHeader.tabRecurring') },
        { section: 'pending', label: this.$t('walletPortfolioHeader.tabPending') },
        { section: 'lightning', label: this.$t('walletPortfolioHeader.tabLightning') },
        { section: 'tokens', label: this.$t('walletPortfolioHeader.tabTokens') }
      ]
      if (this.hasMagi) tabs.push({ section: 'magi', label: this.$t('walletPortfolioHeader.tabMagi') })
      return tabs
    },
    totalLabel () {
      return formatUsd(this.totalUsd)
    },
    activeSection () {
      return String(this.$route.hash || '').replace(/^#/, '')
    }
  }
}
</script>
