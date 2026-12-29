<template>
  <q-page class="swap-page">
    <div class="swap-shell">
      <header class="swap-head">
        <div class="swap-head__text">
          <div class="home-eyebrow">Instant exchange</div>
          <h1 class="swap-head__title">Swap to and from Hive</h1>
          <p class="swap-intro">
            Send HIVE out through a small curated list of routes, or swap 1,500+
            assets in either direction with SwapSpace. Swaps are handled by
            third-party partners; Banksia never holds your funds or keys and may
            earn a commission from partner swaps.
          </p>
        </div>
        <div class="swap-head__actions">
          <q-btn no-caps outline color="primary" icon="store" label="Internal market" to="/market" />
          <q-btn no-caps outline color="primary" icon="bolt" label="Lightning" to="/lightning" />
        </div>
      </header>

      <q-tabs
        v-model="tab"
        class="swap-tabs"
        no-caps
        align="left"
        active-color="primary"
        indicator-color="primary"
        aria-label="Swap mode"
      >
        <q-tab name="popular" icon="compare_arrows" label="Popular routes" />
        <q-tab name="any" icon="travel_explore" label="Swap any asset" />
      </q-tabs>

      <q-tab-panels v-model="tab" class="swap-panels">
        <q-tab-panel name="popular" class="swap-panel">
          <div class="swap-section__head">
            <div>
              <div class="home-eyebrow">Curated by Banksia</div>
              <h2 id="swap-quotes-title" class="swap-section__title">Send HIVE on a curated route</h2>
            </div>
            <div class="swap-section__tools">
              <span v-if="quotesLoading" class="swap-updated" role="status">Checking live quotes…</span>
              <q-btn
                flat
                dense
                no-caps
                color="primary"
                icon="refresh"
                label="Refresh rates"
                :loading="quotesLoading"
                aria-label="Refresh partner rates"
                @click="refresh()"
              />
            </div>
          </div>

          <div class="home-card swap-pair">
            <div class="swap-pair__head">
              <div>
                <h3 class="swap-pair__title">HIVE outbound</h3>
                <p class="swap-pair__hint">
                  HIVE out to eight curated assets. Live partner quotes are shown
                  when available; otherwise each row opens the partner's own rate
                  page. Banksia does not estimate or rank rates it cannot verify.
                </p>
              </div>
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
                    placeholder="0.00"
                    aria-label="Amount to send"
                    aria-describedby="swap-amount-hint"
                    :aria-invalid="amountValid || amountInput === '' ? null : 'true'"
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
                <p id="swap-amount-hint" class="swap-hint" :class="{ 'swap-hint--warn': amountInput !== '' && !amountValid }">
                  <template v-if="amountInput !== '' && !amountValid">
                    Enter an amount greater than 0 for a live quote.
                  </template>
                  <template v-else>
                    You send HIVE on the Hive network to the partner's deposit address; Banksia never holds funds.
                  </template>
                </p>
              </div>

              <q-icon name="arrow_downward" size="22px" class="swap-arrow" aria-hidden="true" />

              <div class="swap-field">
                <span class="swap-label">
                  You receive ({{ headlineRow ? 'live quote' : 'rate at partner' }})
                </span>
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
                  <template v-if="headlineRow">
                    Live quote from {{ headlineRow.provider.label }}. Final rate and network fees are confirmed at checkout.
                  </template>
                  <template v-else-if="quotesLoading">
                    Checking partner APIs for a live quote…
                  </template>
                  <template v-else>
                    No live quote is available; open a partner to see its current rate.
                  </template>
                  Receive {{ toMeta.symbol }} on {{ toMeta.network }}.
                </p>
              </div>
            </div>

            <div class="swap-note" role="note">
              <span>
                <strong>Holding HBD?</strong> Cross-chain partners list HIVE, not
                HBD. Convert HBD to HIVE on the internal market first &mdash; it
                charges no trading fee &mdash; then swap the HIVE here.
              </span>
              <router-link to="/market" class="swap-note__link">Convert HBD to HIVE</router-link>
            </div>

            <p class="swap-compare__note" :class="{ 'swap-compare__note--warn': !hasLiveQuote }" role="note">
              <q-icon name="info" size="15px" aria-hidden="true" />
              <span>{{ compareBasis }}</span>
            </p>

            <template v-if="rows.length">
              <div class="swap-compare__columns" aria-hidden="true">
                <span>Partner</span>
                <span>You receive</span>
                <span>Rate &amp; limits</span>
                <span>Next step</span>
              </div>

              <div class="swap-list" role="list">
                <article
                  v-for="row in rows"
                  :key="row.provider.id"
                  class="swap-provider"
                  :class="{ 'swap-provider--top': row.isTop }"
                  role="listitem"
                  :aria-labelledby="'swap-provider-' + row.provider.id"
                >
                  <div class="swap-provider__main">
                    <header class="swap-provider__head">
                      <h3 :id="'swap-provider-' + row.provider.id" class="swap-provider__name">
                        {{ row.provider.label }}
                      </h3>
                      <span class="swap-badge" :class="'swap-badge--' + row.badgeKind">{{ row.badge }}</span>
                      <span v-if="row.isTop" class="swap-provider__rank">Best live quote</span>
                    </header>

                    <p class="swap-provider__blurb">{{ row.provider.blurb }}</p>

                    <p v-if="row.note" class="swap-provider__note" :class="'swap-provider__note--' + row.noteKind">
                      {{ row.note }}
                    </p>
                  </div>

                  <div class="swap-provider__value">
                    <span class="swap-provider__label">You receive</span>
                    <div v-if="row.output" class="swap-provider__output">
                      {{ formatAmount(row.output) }}
                      <span class="swap-provider__symbol">{{ toMeta.symbol }}</span>
                    </div>
                    <div v-else class="swap-provider__output swap-provider__output--muted">Rate at partner</div>
                  </div>

                  <dl class="swap-provider__meta">
                    <template v-if="row.live && row.live.status === 'live'">
                      <div>
                        <dt>Partner fee</dt>
                        <dd v-if="row.feePct !== null">{{ row.feePct }}% included in the rate</dd>
                        <dd v-else>Shown at checkout</dd>
                      </div>
                      <div>
                        <dt>Partner minimum</dt>
                        <dd v-if="row.live.minAmount">{{ formatAmount(row.live.minAmount) }} {{ fromMeta.symbol }}</dd>
                        <dd v-else>Shown at checkout</dd>
                      </div>
                      <div>
                        <dt>Network fee</dt>
                        <dd>Shown at checkout</dd>
                      </div>
                    </template>
                    <template v-else>
                      <div>
                        <dt>Partner fee</dt>
                        <dd>{{ row.provider.feeNote || 'Shown at partner' }}</dd>
                      </div>
                      <div>
                        <dt>Route</dt>
                        <dd>{{ fromMeta.symbol }} → {{ toMeta.symbol }} on {{ toMeta.network }}</dd>
                      </div>
                    </template>
                  </dl>

                  <div class="swap-provider__actions">
                    <q-btn
                      no-caps
                      :unelevated="row.isTop"
                      :outline="!row.isTop"
                      color="primary"
                      :icon="row.provider.id === 'swapzone' ? 'compare_arrows' : 'open_in_new'"
                      :label="row.ctaLabel"
                      :href="row.link"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="swap-provider__button"
                    />
                    <a
                      :href="row.provider.termsUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="swap-provider__terms"
                    >Partner terms</a>
                  </div>
                </article>
              </div>
            </template>
            <p v-else class="swap-provider__unavailable">No curated partner currently lists this pair.</p>
          </div>
        </q-tab-panel>

        <q-tab-panel name="any" class="swap-panel">
          <section class="home-card swap-widget" aria-labelledby="swap-widget-title">
            <div class="swap-widget__head">
              <div>
                <div class="home-eyebrow">Long-tail fallback</div>
                <h2 id="swap-widget-title" class="swap-widget__title">Swap any asset via SwapSpace</h2>
              </div>
              <a
                class="swap-widget__brand"
                :href="support.referralUrl"
                target="_blank"
                rel="noopener noreferrer"
              >swapspace.co &#8599;</a>
            </div>

            <p class="swap-widget__hint">
              SwapSpace supports 1,500+ assets in both directions. Its catalog
              controls availability &mdash; an asset appearing there is not a
              Banksia endorsement.
            </p>

            <div v-if="!widgetLoaded" class="swap-widget__placeholder">
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="widgets"
                label="Open SwapSpace widget"
                @click="loadWidget"
              />
              <a :href="widgetSrc" target="_blank" rel="noopener noreferrer">
                Open this pair in a new tab instead &#8599;
              </a>
            </div>
            <div v-else class="swap-widget__frame-wrap">
              <iframe
                class="swap-widget__frame"
                :src="widgetSrc"
                title="SwapSpace cross-chain swap widget"
                sandbox="allow-scripts allow-same-origin allow-forms allow-top-navigation-by-user-activation"
                allow="clipboard-write"
                referrerpolicy="no-referrer-when-downgrade"
              ></iframe>
            </div>

            <p class="swap-widget__hint">
              Pick any asset on either side. Use the flip button in the widget to
              switch direction &mdash; incoming swaps settle to your Hive username
              without the <code>@</code>, with no memo needed.
            </p>
            <p class="swap-widget__hint">
              The partner holds funds during the swap. SwapSpace sets fees,
              KYC/AML and refund policies; Banksia never holds your funds or keys
              and may earn commission from partner swaps.
            </p>
            <p class="swap-widget__fallback">
              Widget not loading?
              <a :href="widgetSrc" target="_blank" rel="noopener noreferrer">Open this pair at SwapSpace</a>.
            </p>
          </section>
        </q-tab-panel>
      </q-tab-panels>

      <section class="home-card swap-safety" aria-labelledby="swap-safety-title">
        <h2 id="swap-safety-title" class="swap-guide__title">Before you send</h2>
        <ol class="swap-steps">
          <li>
            <strong>Choose a route.</strong> Check the partner's rate, fee, limits
            and terms at checkout.
          </li>
          <li>
            <strong>Save your exchange ID.</strong> Copy or screenshot the
            partner's exchange ID and deposit transaction ID. Support needs the
            exchange ID to trace delays, wrong amounts or refunds &mdash; Banksia
            cannot view or recover partner orders.
          </li>
          <li>
            <strong>Send the exact memo or username.</strong> Outbound HIVE needs
            the partner's memo; incoming HIVE uses your Hive username without
            <code>@</code> and no memo.
          </li>
        </ol>

        <details class="swap-details">
          <summary>Order help, tracking and safety notes</summary>
          <div class="swap-details__body">
            <div class="swap-help__links">
              <a :href="support.contactsUrl" target="_blank" rel="noopener noreferrer">SwapSpace support</a>
              <a :href="support.faqUrl" target="_blank" rel="noopener noreferrer">FAQ</a>
              <a :href="support.termsUrl" target="_blank" rel="noopener noreferrer">Terms</a>
              <a :href="support.privacyUrl" target="_blank" rel="noopener noreferrer">Privacy</a>
            </div>

            <form class="swap-track" @submit.prevent="trackOrder">
              <q-input
                v-model="exchangeId"
                class="swap-track__input"
                outlined
                dense
                hide-bottom-space
                label="SwapSpace exchange ID"
              />
              <q-btn
                unelevated
                no-caps
                color="primary"
                type="submit"
                icon="open_in_new"
                label="Track"
                :disable="!exchangeId.trim()"
              />
            </form>

            <ul class="swap-tips__list">
              <li>
                <strong>Receiving HIVE:</strong> enter your Hive username
                without the <code>@</code>. No memo is needed.
              </li>
              <li>
                <strong>Sending HIVE out:</strong> include the exact memo the
                partner gives you, or the deposit can be lost.
              </li>
              <li>
                <strong>Small Bitcoin swaps:</strong> under about $80, use the
                <router-link to="/lightning">Lightning bridge</router-link>
                instead.
              </li>
              <li>
                <strong>Privacy:</strong> deposit addresses and memos are public
                on chain. Never put personal information in a memo.
              </li>
            </ul>
          </div>
        </details>

        <p class="swap-policy">
          Long-tail assets are available through SwapSpace when its catalog
          supports them. Curated routes are chosen internally by Banksia.
          <a :href="assetPolicyUrl" target="_blank" rel="noopener noreferrer">
            Asset listing policy &#8599;
          </a>
        </p>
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
  SWAPSPACE,
  buildSwapSpaceTrackUrl,
  buildSwapSpaceWidgetUrl,
  providerSupportsPair,
  swapSpaceAsset
} from 'src/config/swap'
import { BRAND } from 'src/config/brand'
import {
  formatSwapAmount,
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
  unauthorized: 'warn',
  timeout: 'neutral',
  unreachable: 'neutral',
  offline: 'neutral',
  'provider-error': 'neutral',
  'no-key': 'neutral',
  'invalid-amount': 'muted'
}

function queryString (value) {
  return Array.isArray(value) ? value[0] : value
}

export default {
  name: 'SwapPage',
  mixins: [VueTimers],
  data () {
    return {
      toAsset: 'btc',
      fromAsset: 'hive',
      amountInput: '',
      tab: 'popular',
      widgetFrom: 'hive',
      widgetTo: 'btc',
      widgetLoaded: false,
      exchangeId: '',
      liveQuotes: {},
      quotesLoading: false,
      quoteDebounce: null,
      quoteRequestId: 0,
      support: SWAPSPACE,
      assetPolicyUrl: BRAND.repoUrl + '/blob/main/docs/swap-assets.md'
    }
  },
  timers: {
    refresh: { time: 60000, autostart: true, repeat: true }
  },
  computed: {
    fromOptions () {
      return SWAP_FROM_ASSETS.map(asset => ({ label: asset.symbol + ' · ' + asset.network, value: asset.id }))
    },
    toOptions () {
      return SWAP_TO_ASSETS.map(asset => ({
        label: asset.symbol + ' · ' + asset.network,
        value: asset.id
      }))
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
    amountValid () {
      return this.amountValue > 0
    },
    widgetSrc () {
      return buildSwapSpaceWidgetUrl({ from: this.widgetFrom, to: this.widgetTo })
    },
    rows () {
      const list = SWAP_PROVIDERS
        .filter(provider => providerSupportsPair(provider, 'hive', this.toAsset))
        .map((provider, index) => {
          const live = this.liveQuotes[provider.id] || null
          const status = live?.status || (provider.quote ? 'no-key' : 'link-only')
          const hasOutput = live?.status === 'live' && Number.isFinite(live.amountOut) && live.amountOut > 0
          const badgeKind = BADGE_KINDS[status] || 'neutral'
          const noteKind = ['pair-unavailable', 'rate-limit', 'unauthorized', 'timeout', 'unreachable', 'offline', 'provider-error'].includes(status)
            ? 'warn'
            : 'neutral'

          let note = ''
          if (status === 'pair-unavailable') {
            note = 'The partner reports this pair as offline. Try another partner.'
          } else if (status === 'rate-limit') {
            note = 'The partner is rate limiting quotes. Open the partner to check its current rate.'
          } else if (status === 'unauthorized') {
            note = 'The partner quote feed rejected its key. Open the partner to check its current rate.'
          } else if (['timeout', 'unreachable', 'offline', 'provider-error', 'error'].includes(status)) {
            note = 'The live quote is unavailable. Open the partner to check its current rate.'
          } else if (status === 'invalid-amount') {
            note = 'Enter an amount for a live quote.'
          }

          return {
            index,
            provider,
            live,
            status,
            badge: swapStatusLabel(status),
            badgeKind,
            output: hasOutput ? live.amountOut : null,
            feePct: live?.status === 'live' ? (live.feePct ?? null) : null,
            note,
            noteKind,
            link: provider.link({ from: 'hive', to: this.toAsset, amount: this.amountValue }),
            ctaLabel: provider.id === 'swapzone'
              ? 'View offers at SwapZone'
              : 'Check rate at ' + provider.label
          }
        })

      // Live quotes lead (highest output first); link-only rows keep registry order.
      list.sort((a, b) => {
        const groupA = a.status === 'live' ? 0 : 1
        const groupB = b.status === 'live' ? 0 : 1
        if (groupA !== groupB) return groupA - groupB
        if (groupA === 0) {
          const outputDelta = (b.output || 0) - (a.output || 0)
          if (outputDelta !== 0) return outputDelta
        }
        return a.index - b.index
      })

      const best = list.find(row => row.status === 'live' && row.output) || null
      for (const row of list) {
        row.isTop = Boolean(best && row.status === 'live' && row.output &&
          Math.abs(row.output - best.output) <= best.output * 1e-9)
      }
      return list
    },
    headlineRow () {
      return this.rows.find(row => row.status === 'live' && row.output) || null
    },
    hasLiveQuote () {
      return this.rows.some(row => row.status === 'live')
    },
    compareBasis () {
      if (this.quotesLoading && !this.hasLiveQuote) {
        return 'Checking partner APIs for a live quote. Partner links are available below.'
      }
      return this.hasLiveQuote
        ? 'Live quotes come directly from partner APIs and are ranked by output. Final rate and network fees are confirmed at partner checkout.'
        : 'No live partner quote is available right now. Each row links to the partner\'s current rate — Banksia does not estimate or rank it.'
    }
  },
  watch: {
    amountInput () {
      this.scheduleQuotes()
      this.syncQuery()
    },
    toAsset () {
      this.scheduleQuotes()
      this.syncQuery()
    }
  },
  mounted () {
    this.loadFromQuery()
    this.scheduleQuotes()
    setPageMeta({
      title: 'Swap to and from Hive — curated routes and 1,500+ assets — Banksia',
      description: 'Swap HIVE to BTC, ETH, USDT, SOL, XNO and more, or use SwapSpace for 1,500+ assets in either direction. Partner custody; Banksia never holds funds or keys.',
      url: '/swap'
    })
  },
  beforeUnmount () {
    clearTimeout(this.quoteDebounce)
    this.quoteRequestId += 1
  },
  methods: {
    loadFromQuery () {
      const query = this.$route.query
      const from = queryString(query.from)
      const to = queryString(query.to)
      if (SWAP_TO_ASSETS.some(asset => asset.id === to)) this.toAsset = to
      if (Number(query.amount) > 0) this.amountInput = String(query.amount)

      if (from === 'hbd') {
        this.tab = 'popular'
        return
      }
      if (from && from !== 'hive') {
        if (swapSpaceAsset(from) && swapSpaceAsset(to) && from !== to) {
          this.widgetFrom = from
          this.widgetTo = to
        }
        this.tab = 'any'
        return
      }
      if (to && !SWAP_TO_ASSETS.some(asset => asset.id === to)) {
        if (from === 'hive' && swapSpaceAsset(to) && swapSpaceAsset('hive')) {
          this.widgetFrom = 'hive'
          this.widgetTo = to
        }
        this.tab = 'any'
        return
      }
      this.tab = 'popular'
    },
    syncQuery () {
      if (this.tab !== 'popular') return
      const query = { ...this.$route.query, from: 'hive', to: this.toAsset }
      if (this.amountValid) query.amount = String(this.amountValue)
      else delete query.amount
      this.$router.replace({ query }).catch(() => {})
    },
    loadWidget () {
      this.widgetLoaded = true
    },
    trackOrder () {
      const url = buildSwapSpaceTrackUrl(this.exchangeId)
      if (!url) return
      window.open(url, '_blank', 'noopener,noreferrer')
    },
    refresh () {
      this.scheduleQuotes()
    },
    scheduleQuotes () {
      clearTimeout(this.quoteDebounce)
      this.liveQuotes = {}
      const requestId = ++this.quoteRequestId
      if (!this.amountValid) {
        this.quotesLoading = false
        return
      }
      this.quotesLoading = true
      const snapshot = { from: 'hive', to: this.toAsset, amount: this.amountValue }
      this.quoteDebounce = setTimeout(() => {
        this.refreshQuotes(snapshot, requestId)
      }, 300)
    },
    async refreshQuotes (snapshot, requestId) {
      const providers = SWAP_PROVIDERS.filter(provider => providerSupportsPair(provider, snapshot.from, snapshot.to))
      const results = await Promise.all(providers.map(async provider => [
        provider.id,
        await quoteProvider({
          provider,
          from: snapshot.from,
          to: snapshot.to,
          amount: snapshot.amount
        })
      ]))
      if (requestId !== this.quoteRequestId) return
      if (this.fromAsset !== snapshot.from || this.toAsset !== snapshot.to || this.amountValue !== snapshot.amount) return
      this.liveQuotes = Object.fromEntries(results)
      this.quotesLoading = false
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

.swap-tabs {
  margin-bottom: var(--space-3);
  border-bottom: 1px solid var(--c-border);
  color: var(--c-text-subtle);
}

.swap-panels {
  background: transparent;
}

.swap-panel {
  padding: 0;
}

.swap-note {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 0.55rem;
  margin-top: 0.9rem;
  padding: 0.55rem 0.8rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 30%, var(--c-border));
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.swap-note strong {
  color: var(--c-text);
}

.swap-note__link {
  color: var(--c-link);
  font-weight: 600;
}

.swap-widget {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.9rem 1rem 1rem;
}

.swap-widget__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.3rem var(--space-3);
}

.swap-widget__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-lg);
}

.swap-widget__brand {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.swap-widget__brand:hover {
  text-decoration: underline;
}

.swap-widget__placeholder {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.6rem;
  width: 100%;
  max-width: 420px;
  margin: 0 auto;
  padding: 1rem;
  border: 1px dashed var(--c-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  font-size: var(--fs-2xs);
}

.swap-widget__placeholder a,
.swap-widget__fallback a,
.swap-tips__list a {
  color: var(--c-link);
}

.swap-widget__frame-wrap {
  width: 100%;
  max-width: 420px;
  margin: 0 auto;
  border: 1px solid var(--c-border);
  border-radius: 16px;
  overflow: hidden;
}

.swap-widget__frame {
  display: block;
  width: 100%;
  height: 600px;
  border: 0;
}

.swap-widget__hint {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.swap-widget__fallback {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.swap-guide__title {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0 0 0.35rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.swap-safety {
  margin-top: var(--space-4);
  padding: 0.85rem 1rem;
}

.swap-steps {
  margin: 0;
  padding-left: 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.swap-steps strong {
  color: var(--c-text);
}

.swap-details {
  margin-top: 0.75rem;
  border-top: 1px solid var(--c-border);
  padding-top: 0.55rem;
}

.swap-details summary {
  cursor: pointer;
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.swap-details__body {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  margin-top: 0.65rem;
}

.swap-tips__list {
  margin: 0;
  padding-left: 1.05rem;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.swap-tips__list strong {
  color: var(--c-text);
}

.swap-track {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
}

.swap-track__input {
  flex: 1 1 auto;
  min-width: 0;
}

.swap-help__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.8rem;
  font-size: var(--fs-2xs);
}

.swap-help__links a {
  color: var(--c-link);
  text-decoration: none;
}

.swap-help__links a:hover {
  text-decoration: underline;
}

.swap-policy {
  margin: 0.7rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.swap-policy a {
  color: var(--c-link);
}

.swap-section__head {
  display: flex;
  align-items: flex-end;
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

.swap-section__tools {
  display: flex;
  align-items: center;
  gap: 0.25rem 0.75rem;
  flex-wrap: wrap;
}

.swap-updated {
  color: var(--c-text-faint);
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

.swap-pair__title {
  margin: 0 0 0.15rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.swap-pair__hint {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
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
  flex: 0 0 170px;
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

.swap-hint--warn {
  color: var(--c-warning);
}

.swap-compare__note {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  margin: 0.75rem 0 0;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.swap-compare__note .q-icon {
  flex: 0 0 auto;
  margin-top: 0.15rem;
  color: var(--c-link);
}

.swap-compare__note--warn {
  border-color: color-mix(in srgb, var(--c-warning) 30%, var(--c-border));
}

.swap-compare__note--warn .q-icon {
  color: var(--c-warning);
}

.swap-compare__columns {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(150px, 0.85fr) minmax(170px, 0.95fr) 196px;
  gap: var(--space-3);
  margin-top: 0.85rem;
  padding: 0.45rem 0.55rem;
  border-bottom: 1px solid var(--c-border);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.swap-list {
  display: flex;
  flex-direction: column;
}

.swap-provider {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(150px, 0.85fr) minmax(170px, 0.95fr) 196px;
  gap: var(--space-3);
  align-items: center;
  padding: 0.75rem 0.55rem;
  border-top: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
}

.swap-provider:first-child {
  border-top: 0;
}

.swap-provider--top {
  box-shadow: inset 3px 0 0 var(--c-primary);
}

.swap-provider__main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.swap-provider__head {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.swap-provider__name {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.swap-badge {
  padding: 0.1rem 0.4rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.swap-badge--live {
  color: var(--c-success);
  border-color: color-mix(in srgb, var(--c-success) 35%, transparent);
}

.swap-badge--warn {
  color: var(--c-warning);
  border-color: color-mix(in srgb, var(--c-warning) 35%, transparent);
}

.swap-badge--neutral,
.swap-badge--muted {
  color: var(--c-text-subtle);
  border-color: var(--c-border);
}

.swap-provider__blurb {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.swap-provider__rank {
  display: inline-flex;
  align-items: center;
  padding: 0.05rem 0.4rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 35%, transparent);
  border-radius: 999px;
  background: var(--c-surface);
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 600;
  white-space: nowrap;
}

.swap-provider__note {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.swap-provider__note--warn {
  color: var(--c-warning);
}

.swap-provider__value {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

@media (min-width: 901px) {
  .swap-provider__value .swap-provider__label {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }
}

.swap-provider__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.swap-provider__output {
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.swap-provider__output--muted {
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
  font-weight: 500;
}

.swap-provider__meta {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin: 0;
  font-size: var(--fs-2xs);
}

.swap-provider__meta div {
  display: flex;
  gap: 0.3rem;
  flex-wrap: wrap;
}

.swap-provider__meta dt {
  color: var(--c-text-faint);
}

.swap-provider__meta dd {
  margin: 0;
  color: var(--c-text-subtle);
}

.swap-provider__actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.3rem;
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

.swap-provider__terms:hover {
  text-decoration: underline;
}

.swap-provider__unavailable {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

@media (max-width: 900px) {
  .swap-compare__columns {
    display: none;
  }

  .swap-list {
    margin-top: 0.8rem;
  }

  .swap-provider {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-2) var(--space-3);
    align-items: start;
  }

  .swap-provider__main {
    grid-column: 1 / -1;
  }

  .swap-provider__actions {
    grid-column: 1 / -1;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
  }

  .swap-provider__button {
    width: auto;
    flex: 1 1 auto;
  }
}

@media (max-width: 767px) {
  .swap-form {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.6rem;
  }

  .swap-arrow {
    justify-self: center;
  }

  .swap-asset {
    flex-basis: 160px;
  }
}

@media (max-width: 600px) {
  .swap-provider {
    grid-template-columns: minmax(0, 1fr) minmax(0, 0.9fr);
    gap: 0.45rem var(--space-3);
  }

  .swap-provider__actions {
    flex-direction: column;
    align-items: stretch;
  }

  .swap-provider__button {
    width: 100%;
  }

  .swap-provider__terms {
    text-align: left;
  }
}
</style>
