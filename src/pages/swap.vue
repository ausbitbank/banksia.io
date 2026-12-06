<template>
  <q-page class="swap-page">
    <div class="swap-shell">
      <header class="swap-head">
        <div class="swap-head__text">
          <div class="home-eyebrow">Cross-chain</div>
          <h1 class="swap-head__title">Swap to and from other chains</h1>
          <p class="swap-intro">
            Move HIVE to Bitcoin, Ethereum, USDT and more, or bring another chain
            back to Hive. Every swap runs at a partner exchange &mdash; Banksia never
            holds your funds or your keys.
          </p>
        </div>
        <div class="swap-head__actions">
          <q-btn no-caps outline color="primary" icon="store" label="Internal market" to="/market" />
          <q-btn no-caps outline color="primary" icon="bolt" label="Lightning" to="/lightning" />
        </div>
      </header>

      <div v-if="priceError" class="swap-warning" role="status">
        <q-icon name="warning" size="15px" aria-hidden="true" />
        {{ priceError }}
        <q-btn flat dense no-caps color="primary" label="Retry" @click="refresh()" />
      </div>

      <section class="home-card swap-pair" aria-labelledby="swap-pair-title">
        <div class="swap-pair__head">
          <div>
            <div class="home-eyebrow">Quote</div>
            <h2 id="swap-pair-title" class="home-panel__title">Choose a pair</h2>
          </div>
          <span v-if="updatedLabel" class="swap-updated">Prices {{ updatedLabel }}</span>
        </div>

        <div class="swap-form">
          <div class="swap-field">
            <span class="swap-label">You send</span>
            <div class="swap-controls">
              <q-input
                id="swap-amount"
                v-model="amountInput"
                class="swap-amount"
                type="number"
                inputmode="decimal"
                min="0"
                step="any"
                outlined
                dense
                hide-bottom-space
                aria-label="Amount to send"
                aria-describedby="swap-amount-hint"
              />
              <q-select
                v-model="fromAsset"
                class="swap-asset"
                :options="fromOptions"
                emit-value
                map-options
                outlined
                dense
                label="Asset"
                hide-bottom-space
                aria-label="Asset to send"
              />
            </div>
            <p id="swap-amount-hint" class="swap-hint">
              HIVE and HBD are on-chain transfers; you sign them in your wallet.
            </p>
          </div>

          <q-icon name="arrow_downward" size="22px" class="swap-arrow" aria-hidden="true" />

          <div class="swap-field">
            <span class="swap-label">You receive (estimated)</span>
            <div class="swap-controls">
              <div id="swap-receive" class="swap-receive" aria-live="polite">
                <template v-if="headlineRow && headlineRow.output">
                  {{ formatAmount(headlineRow.output) }}
                  <span class="swap-receive__symbol">{{ toMeta.symbol }}</span>
                </template>
                <template v-else>&mdash;</template>
              </div>
              <q-select
                v-model="toAsset"
                class="swap-asset"
                :options="toOptions"
                emit-value
                map-options
                outlined
                dense
                label="Asset"
                hide-bottom-space
                aria-label="Asset to receive"
              />
            </div>
            <p class="swap-hint">
              <template v-if="headlineRow && headlineRow.output">
                Estimated at {{ headlineRow.provider.label }} after its partner fee. The final rate is shown at checkout.
              </template>
              <template v-else>
                Choose an amount and a partner to see an estimate.
              </template>
            </p>
          </div>
        </div>

        <div v-if="fromAsset === 'hbd'" class="swap-note" role="note">
          <strong>HBD is not listed by these partners.</strong>
          Convert HBD to HIVE on the internal market first &mdash; it charges no
          trading fee &mdash; then swap the HIVE here.
          <q-btn flat dense no-caps color="primary" icon="store" label="Open internal market" to="/market" />
        </div>
      </section>

      <section class="swap-section" aria-labelledby="swap-quotes-title">
        <div class="swap-section__head">
          <div>
            <div class="home-eyebrow">Partners</div>
            <h2 id="swap-quotes-title" class="swap-section__title">Quotes from partners</h2>
          </div>
          <span class="swap-section__hint">Rates refresh every minute</span>
        </div>

        <div class="swap-grid">
          <article
            v-for="row in rows"
            :key="row.provider.id"
            class="home-card swap-provider"
            :aria-labelledby="'swap-provider-' + row.provider.id"
          >
            <header class="swap-provider__head">
              <h3 :id="'swap-provider-' + row.provider.id" class="swap-provider__name">
                {{ row.provider.label }}
              </h3>
              <span class="swap-badge" :class="'swap-badge--' + row.badgeKind">{{ row.badge }}</span>
            </header>

            <p class="swap-provider__blurb">{{ row.provider.blurb }}</p>

            <div class="swap-provider__output">
              <template v-if="row.output">
                {{ formatAmount(row.output) }}
                <span class="swap-provider__symbol">{{ toMeta.symbol }}</span>
              </template>
              <template v-else>&mdash;</template>
            </div>

            <dl class="swap-provider__meta">
              <div>
                <dt>Fee</dt>
                <dd v-if="row.feePct !== null">{{ row.feePct }}% included in the rate</dd>
                <dd v-else>{{ row.provider.feeNote || 'Partner rate at checkout' }}</dd>
              </div>
              <div v-if="row.live && row.live.status === 'live'">
                <dt>Rate</dt>
                <dd>{{ formatAmount(row.live.amountOut) }} {{ toMeta.symbol }} for {{ formatAmount(amountValue) }} {{ fromMeta.symbol }}</dd>
              </div>
              <div v-if="row.live && row.live.minAmount">
                <dt>Partner minimum</dt>
                <dd>{{ formatAmount(row.live.minAmount) }} {{ fromMeta.symbol }}</dd>
              </div>
            </dl>

            <p v-if="fromAsset === 'hbd'" class="swap-provider__note">
              HBD is not listed. Convert HBD &rarr; HIVE first.
            </p>
            <p v-else-if="!row.supported" class="swap-provider__note">
              This pair is not available at this partner right now.
            </p>
            <p v-else-if="row.live && row.live.status === 'pair-unavailable'" class="swap-provider__note">
              The partner reports this pair as offline. Try another partner.
            </p>
            <p v-else-if="row.live && row.live.status === 'rate-limit'" class="swap-provider__note">
              The partner is rate limiting quotes. Try again in a minute.
            </p>

            <div class="swap-provider__actions">
              <q-btn
                v-if="fromAsset !== 'hbd' && row.supported"
                no-caps
                unelevated
                color="primary"
                icon="open_in_new"
                :label="'Continue at ' + row.provider.label"
                :href="row.link"
                target="_blank"
                rel="noopener noreferrer"
                class="swap-provider__button"
              />
              <q-btn
                v-else-if="fromAsset === 'hbd'"
                no-caps
                outline
                color="primary"
                icon="store"
                label="Convert HBD to HIVE"
                to="/market"
                class="swap-provider__button"
              />
              <span v-else class="swap-provider__unavailable">Choose another asset.</span>
              <a
                v-if="fromAsset !== 'hbd' && row.supported"
                :href="row.provider.termsUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="swap-provider__terms"
              >Partner terms</a>
            </div>
          </article>
        </div>
      </section>

      <section class="swap-section" aria-labelledby="swap-before-title">
        <div class="swap-section__head">
          <div>
            <div class="home-eyebrow">Before you swap</div>
            <h2 id="swap-before-title" class="swap-section__title">Custody, fees and the Hive side</h2>
          </div>
        </div>

        <div class="swap-info-grid">
          <div class="home-card swap-info">
            <h3>Custody</h3>
            <p>
              Each swap is handled by the partner you choose. Banksia never holds
              funds, never asks for keys and never signs the swap. The partner's
              AML/KYC thresholds, refund policy and support apply.
            </p>
          </div>
          <div class="home-card swap-info">
            <h3>Fees</h3>
            <p>
              The partner commission shown above is included in the quoted rate.
              Network fees on the destination chain are charged by the partner.
              No on-chain fee is paid to Banksia.
            </p>
          </div>
          <div class="home-card swap-info">
            <h3>Coming back to Hive</h3>
            <p>
              The same partners buy crypto into HIVE. Bitcoin already has a
              direct two-way rail: the
              <router-link to="/lightning">Lightning bridge</router-link> settles
              sats as HIVE or HBD.
            </p>
          </div>
          <div class="home-card swap-info">
            <h3>Privacy</h3>
            <p>
              Deposit addresses and memos are public on chain and link the swap
              to your Hive account. Do not put personal information in a memo.
            </p>
          </div>
        </div>
      </section>
    </div>
  </q-page>
</template>

<script>
import VueTimers from 'src/mixins/timers.js'
import {
  SWAP_FROM_ASSETS,
  SWAP_PROVIDERS,
  SWAP_TO_ASSETS,
  providerFeePct,
  providerSupportsPair
} from 'src/config/swap'
import {
  estimateOutput,
  formatSwapAmount,
  getSwapPrices,
  quoteProvider,
  swapStatusLabel
} from 'src/services/swap'
import { setPageMeta } from 'src/utils/pageMeta'

const BADGE_KINDS = {
  live: 'live',
  'link-only': 'neutral',
  unsupported: 'muted',
  'pair-unavailable': 'warn',
  'rate-limit': 'warn',
  unauthorized: 'muted',
  timeout: 'neutral',
  unreachable: 'neutral',
  offline: 'neutral',
  'no-key': 'neutral'
}

export default {
  name: 'SwapPage',
  mixins: [VueTimers],
  data () {
    return {
      amountInput: '10',
      fromAsset: 'hive',
      toAsset: 'btc',
      prices: null,
      pricesLoading: true,
      priceError: '',
      lastUpdated: null,
      liveQuotes: {},
      quoteDebounce: null
    }
  },
  timers: {
    refresh: { time: 60000, autostart: true, repeat: true, immediate: true }
  },
  computed: {
    fromOptions () {
      return SWAP_FROM_ASSETS.map(asset => ({ label: asset.label, value: asset.id }))
    },
    toOptions () {
      return SWAP_TO_ASSETS.map(asset => ({ label: asset.label + ' (' + asset.symbol + ')', value: asset.id }))
    },
    amountValue () {
      const value = Number(this.amountInput)
      return Number.isFinite(value) && value > 0 ? value : 0
    },
    fromMeta () {
      return SWAP_FROM_ASSETS.find(asset => asset.id === this.fromAsset) || SWAP_FROM_ASSETS[0]
    },
    toMeta () {
      return SWAP_TO_ASSETS.find(asset => asset.id === this.toAsset) || SWAP_TO_ASSETS[0]
    },
    updatedLabel () {
      if (!this.lastUpdated) return ''
      return new Date(this.lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    },
    rows () {
      return SWAP_PROVIDERS.map(provider => {
        const live = this.liveQuotes[provider.id] || null
        const supported = providerSupportsPair(provider, this.fromAsset, this.toAsset)
        const feePct = providerFeePct(provider)
        const estimate = supported && feePct !== null
          ? estimateOutput({
            amount: this.amountValue,
            fromUsd: this.prices?.[this.fromAsset]?.usd,
            toUsd: this.prices?.[this.toAsset]?.usd,
            feePct
          })
          : null
        const status = live?.status || (supported ? (provider.quote ? 'no-key' : 'link-only') : 'unsupported')
        return {
          provider,
          supported,
          feePct,
          live,
          status,
          badge: swapStatusLabel(status),
          badgeKind: BADGE_KINDS[status] || 'neutral',
          // A partner that reports the pair offline must not still show a
          // locally estimated number that the user cannot actually get.
          output: live?.status === 'live'
            ? live.amountOut
            : (live?.status === 'pair-unavailable' ? null : estimate),
          link: provider.link({ from: this.fromAsset, to: this.toAsset, amount: this.amountValue })
        }
      })
    },
    headlineRow () {
      return this.rows.find(row => row.supported && row.output) || null
    }
  },
  watch: {
    amountInput () {
      this.queueQuotes()
    },
    fromAsset () {
      this.queueQuotes()
      this.syncQuery()
    },
    toAsset () {
      this.queueQuotes()
      this.syncQuery()
    }
  },
  mounted () {
    this.loadFromQuery()
    setPageMeta({
      title: 'Swap HIVE to Bitcoin, Ethereum and other chains — Banksia',
      description: 'Estimate cross-chain swaps from HIVE to BTC, ETH, USDT, SOL and more, and compare partner exchanges. Banksia never holds your funds.',
      url: '/swap'
    })
  },
  beforeUnmount () {
    clearTimeout(this.quoteDebounce)
  },
  methods: {
    loadFromQuery () {
      const query = this.$route.query
      if (SWAP_FROM_ASSETS.some(asset => asset.id === query.from)) this.fromAsset = String(query.from)
      if (SWAP_TO_ASSETS.some(asset => asset.id === query.to)) this.toAsset = String(query.to)
      if (Number(query.amount) > 0) this.amountInput = String(query.amount)
    },
    syncQuery () {
      this.$router.replace({
        query: {
          ...this.$route.query,
          from: this.fromAsset,
          to: this.toAsset,
          ...(this.amountValue ? { amount: String(this.amountValue) } : {})
        }
      }).catch(() => {})
    },
    async refresh () {
      await this.loadPrices()
      this.queueQuotes()
    },
    async loadPrices () {
      this.pricesLoading = true
      try {
        this.prices = await getSwapPrices()
        this.lastUpdated = Date.now()
        this.priceError = ''
      } catch {
        this.priceError = 'Live prices are unavailable right now. Partner links still work.'
      } finally {
        this.pricesLoading = false
      }
    },
    queueQuotes () {
      clearTimeout(this.quoteDebounce)
      this.quoteDebounce = setTimeout(() => { this.refreshQuotes() }, 300)
    },
    async refreshQuotes () {
      if (!(this.amountValue > 0)) {
        this.liveQuotes = {}
        return
      }
      const snapshot = { from: this.fromAsset, to: this.toAsset, amount: this.amountValue }
      const results = await Promise.all(SWAP_PROVIDERS.map(async provider => [
        provider.id,
        await quoteProvider({
          provider,
          from: snapshot.from,
          to: snapshot.to,
          amount: snapshot.amount,
          prices: this.prices
        })
      ]))
      if (this.fromAsset !== snapshot.from || this.toAsset !== snapshot.to || this.amountValue !== snapshot.amount) return
      this.liveQuotes = Object.fromEntries(results)
    },
    formatAmount (value) {
      return formatSwapAmount(value)
    }
  }
}
</script>

<style scoped>
.swap-page {
  padding-bottom: var(--space-6);
}

.swap-shell {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: 0 var(--space-3);
}

.swap-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  padding: var(--space-4) 0 var(--space-3);
}

.swap-head__text {
  max-width: 62ch;
}

.swap-head__title {
  margin: 0.15rem 0 0.4rem;
  color: var(--c-text);
  font-size: var(--fs-xl);
  line-height: 1.15;
}

.swap-intro {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.swap-head__actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.swap-warning {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
  padding: 0.4rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.swap-pair {
  padding: 0.9rem 1rem 1rem;
}

.swap-pair__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: 0.8rem;
}

.swap-updated {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.swap-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: end;
  gap: var(--space-3);
}

.swap-field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

.swap-label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.swap-controls {
  display: flex;
  gap: 0.45rem;
  min-width: 0;
}

.swap-amount {
  flex: 1 1 auto;
}

.swap-asset {
  flex: 0 0 132px;
}

.swap-arrow {
  color: var(--c-text-faint);
  align-self: center;
}

.swap-receive {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.3rem;
  min-height: 40px;
  padding: 0 0.7rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text);
  font-size: var(--fs-md);
  font-variant-numeric: tabular-nums;
}

.swap-receive__symbol,
.swap-provider__symbol {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.swap-hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.swap-note {
  margin-top: 0.8rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 30%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.swap-section {
  margin-top: var(--space-5);
}

.swap-section__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.swap-section__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-lg);
}

.swap-section__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.swap-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  align-items: stretch;
  gap: var(--space-3);
}

.swap-provider {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.9rem 1rem 1rem;
}

.swap-provider__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.swap-provider__name {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 700;
}

.swap-badge {
  padding: 0.1rem 0.45rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  font-size: var(--fs-2xs);
  font-weight: 600;
  white-space: nowrap;
}

.swap-badge--live {
  border-color: color-mix(in srgb, var(--c-success) 45%, transparent);
  color: var(--c-success);
}

.swap-badge--warn {
  border-color: color-mix(in srgb, var(--c-warning) 45%, transparent);
  color: var(--c-warning);
}

.swap-badge--muted {
  color: var(--c-text-faint);
}

.swap-provider__blurb {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.swap-provider__output {
  display: flex;
  align-items: baseline;
  gap: 0.3rem;
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.swap-provider__meta {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.swap-provider__meta div {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
}

.swap-provider__meta dt {
  margin: 0;
}

.swap-provider__meta dd {
  margin: 0;
  text-align: right;
}

.swap-provider__note {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.swap-provider__actions {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-top: auto;
  padding-top: 0.2rem;
}

.swap-provider__button {
  width: 100%;
}

.swap-provider__terms {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  text-align: center;
  text-decoration: none;
}

.swap-provider__terms:hover,
.swap-provider__terms:focus-visible {
  text-decoration: underline;
}

.swap-provider__unavailable {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.swap-info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  gap: var(--space-3);
}

.swap-info {
  padding: 0.85rem 1rem;
}

.swap-info h3 {
  margin: 0 0 0.3rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.swap-info p {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.swap-info a {
  color: var(--c-link);
  text-decoration: none;
}

.swap-info a:hover,
.swap-info a:focus-visible {
  text-decoration: underline;
}

@media (max-width: 767px) {
  .swap-form {
    grid-template-columns: minmax(0, 1fr);
  }

  .swap-arrow {
    justify-self: center;
    transform: rotate(0deg);
  }

  .swap-controls {
    flex-wrap: wrap;
  }

  .swap-asset {
    flex: 1 1 120px;
  }
}
</style>
