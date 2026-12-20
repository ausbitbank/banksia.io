<template>
  <q-page class="swap-page">
    <div class="swap-shell">
      <header class="swap-head">
        <div class="swap-head__text">
          <div class="home-eyebrow">Cross-chain bridge</div>
          <h1 class="swap-head__title">Bridge to and from Hive</h1>
          <p class="swap-intro">
            Swap BTC, ETH, SOL, USDT and 1,500+ assets into native HIVE, or send
            HIVE out to another chain. Swaps run through SwapSpace's partner
            network &mdash; Banksia never holds your funds or your keys.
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

      <div v-if="fromAsset === 'hbd'" class="swap-note" role="note">
        <span>
          <strong>HBD is not listed by cross-chain partners.</strong>
          Convert HBD to HIVE on the internal market first &mdash; it charges no
          trading fee &mdash; then swap the HIVE here.
        </span>
        <router-link to="/market" class="swap-note__link">Convert HBD to HIVE</router-link>
      </div>

      <div class="swap-bridge">
        <section class="home-card swap-widget" aria-labelledby="swap-widget-title">
          <div class="swap-widget__head">
            <div>
              <div class="home-eyebrow">Swap &amp; bridge</div>
              <h2 id="swap-widget-title" class="swap-widget__title">Move value to or from Hive</h2>
            </div>
            <a
              class="swap-widget__brand"
              :href="support.referralUrl"
              target="_blank"
              rel="noopener noreferrer"
            >swapspace.co &#8599;</a>
          </div>

          <div class="swap-widget__frame-wrap">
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
            Partner fees are included in the quoted rate. Banksia charges no fee.
          </p>
          <p class="swap-widget__fallback">
            Widget not loading?
            <a :href="widgetSrc" target="_blank" rel="noopener noreferrer">Open this pair at SwapSpace</a>.
          </p>
        </section>

        <aside class="swap-guide" aria-label="Swap guidance">
          <section class="home-card swap-save" aria-labelledby="swap-save-title">
            <h2 id="swap-save-title" class="swap-guide__title">
              <q-icon name="warning" size="17px" class="swap-save__icon" aria-hidden="true" />
              Save your exchange ID
            </h2>
            <p>
              Before you send funds, copy or screenshot your
              <strong>SwapSpace exchange ID</strong> and deposit transaction ID
              from the order. Support needs the exchange ID to trace delays,
              wrong amounts or refunds &mdash; Banksia cannot view or recover
              partner orders.
            </p>
          </section>

          <section class="home-card swap-tips" aria-labelledby="swap-tips-title">
            <h2 id="swap-tips-title" class="swap-guide__title">Bridging to and from Hive</h2>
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
                <strong>HBD:</strong> partners list HIVE, not HBD.
                <router-link to="/market">Convert HBD to HIVE</router-link>
                on the internal market first (no trading fee).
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
          </section>

          <section class="home-card swap-help" aria-labelledby="swap-help-title">
            <h2 id="swap-help-title" class="swap-guide__title">Need help with an order?</h2>
            <p>
              Track a SwapSpace order with its exchange ID, or contact SwapSpace
              support. The partner's KYC/AML, refund and support policies apply.
            </p>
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
            <div class="swap-help__links">
              <a :href="support.contactsUrl" target="_blank" rel="noopener noreferrer">SwapSpace support</a>
              <a :href="support.faqUrl" target="_blank" rel="noopener noreferrer">FAQ</a>
              <a :href="support.termsUrl" target="_blank" rel="noopener noreferrer">Terms</a>
              <a :href="support.privacyUrl" target="_blank" rel="noopener noreferrer">Privacy</a>
            </div>
          </section>
        </aside>
      </div>

      <div v-if="inboundRoute" class="home-card swap-inbound-cta">
        <p>Sending HIVE outbound instead? Direct partner comparisons cover HIVE to BTC, ETH, USDT and four more.</p>
        <q-btn
          no-caps
          outline
          color="primary"
          icon="compare_arrows"
          label="Compare outbound partners"
          @click="startOutboundCompare"
        />
      </div>

      <section v-else class="swap-section swap-direct" aria-labelledby="swap-quotes-title">
        <div class="swap-section__head">
          <div>
            <div class="home-eyebrow">Direct partners</div>
            <h2 id="swap-quotes-title" class="swap-section__title">Sending HIVE out? Compare partner routes</h2>
          </div>
          <div class="swap-section__tools">
            <span v-if="updatedLabel" class="swap-updated">Spot prices {{ updatedLabel }}</span>
            <q-btn
              flat
              dense
              no-caps
              color="primary"
              icon="refresh"
              label="Refresh"
              :loading="pricesLoading"
              aria-label="Refresh swap estimates"
              @click="refresh()"
            />
          </div>
        </div>

        <div class="home-card swap-pair">
          <div class="swap-pair__head">
            <div>
              <h3 class="swap-pair__title">Outbound pair</h3>
              <p class="swap-pair__hint">
                HIVE outbound to 7 assets. For incoming swaps or 1,500+ other
                assets, use the SwapSpace bridge above.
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
                  aria-label="Amount to send"
                  aria-describedby="swap-amount-hint"
                  :aria-invalid="amountValid ? null : 'true'"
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
              <p id="swap-amount-hint" class="swap-hint" :class="{ 'swap-hint--warn': !amountValid }">
                <template v-if="!amountValid">
                  Enter an amount greater than 0 to compare estimates.
                </template>
                <template v-else>
                  <template v-if="sendUsd">&asymp; {{ formatUsd(sendUsd) }} at current spot. </template>
                  You send {{ fromMeta.symbol }} to the partner's deposit address; Banksia never holds funds.
                </template>
              </p>
            </div>

            <q-icon name="arrow_downward" size="22px" class="swap-arrow" aria-hidden="true" />

            <div class="swap-field">
              <span class="swap-label">
                You receive ({{ fromAsset === 'hbd' ? 'not listed' : headlineRow && headlineRow.status === 'live' ? 'live quote' : 'estimated' }})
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
                <template v-if="fromAsset === 'hbd'">
                  HBD is not quoted by direct partners; convert it to HIVE first.
                </template>
                <template v-else-if="headlineSummary">{{ headlineSummary }}</template>
                <template v-else>Enter an amount to see an estimate.</template>
                <template v-if="receiveUsd"> Worth about {{ formatUsd(receiveUsd) }} at current spot.</template>
              </p>
            </div>
          </div>

          <p v-if="fromAsset !== 'hbd'" class="swap-compare__note" :class="{ 'swap-compare__note--warn': !hasLiveQuote }" role="note">
            <q-icon name="info" size="15px" aria-hidden="true" />
            <span>{{ compareBasis }}</span>
          </p>

          <div v-if="fromAsset === 'hbd'" class="swap-hbd-route">
            <div class="swap-hbd-route__icon" aria-hidden="true">
              <q-icon name="swap_horiz" size="22px" />
            </div>
            <div>
              <h3 class="swap-hbd-route__title">Cross-chain partners list HIVE, not HBD</h3>
              <p class="swap-hbd-route__text">
                Convert HBD to HIVE on Banksia's internal market first &mdash; there is no
                trading fee &mdash; then come back and send HIVE out through any direct partner.
              </p>
            </div>
            <div class="swap-hbd-route__actions">
              <q-btn no-caps unelevated color="primary" icon="store" label="Convert HBD to HIVE" to="/market" />
              <q-btn flat no-caps color="primary" label="Compare with HIVE instead" @click="fromAsset = 'hive'" />
            </div>
          </div>

          <template v-else>
            <div class="swap-compare__columns" aria-hidden="true">
              <span>Partner</span>
              <span>You receive</span>
              <span>Fee &amp; limits</span>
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
                    <span v-if="!row.isTop" class="swap-badge" :class="'swap-badge--' + row.badgeKind">{{ row.badge }}</span>
                    <span v-if="row.isTop" class="swap-provider__rank">
                      {{ row.status === 'live' ? 'Best live quote' : 'Top estimate' }}
                    </span>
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
                  <div v-else class="swap-provider__output swap-provider__output--muted">
                    {{ row.status === 'link-only' ? 'At partner' : '\u2014' }}
                  </div>
                  <span v-if="row.outputUsd" class="swap-provider__usd">&asymp; {{ formatUsd(row.outputUsd) }}</span>
                </div>

                <dl class="swap-provider__meta">
                  <div>
                    <dt>Partner fee</dt>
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

                <div class="swap-provider__actions">
                  <q-btn
                    v-if="row.supported"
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
                  <span v-else class="swap-provider__unavailable">Choose another asset.</span>
                  <a
                    v-if="row.supported"
                    :href="row.provider.termsUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="swap-provider__terms"
                  >Partner terms</a>
                </div>
              </article>
            </div>
          </template>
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
  SWAPSPACE,
  buildSwapSpaceTrackUrl,
  buildSwapSpaceWidgetUrl,
  providerFeePct,
  providerSupportsPair,
  swapSpaceAsset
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

function queryString (value) {
  return Array.isArray(value) ? value[0] : value
}

export default {
  name: 'SwapPage',
  mixins: [VueTimers],
  data () {
    return {
      amountInput: '10',
      fromAsset: 'hive',
      toAsset: 'btc',
      widgetFrom: 'hive',
      widgetTo: 'btc',
      exchangeId: '',
      prices: null,
      pricesLoading: true,
      priceError: '',
      lastUpdated: null,
      liveQuotes: {},
      quoteDebounce: null,
      support: SWAPSPACE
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
      return SWAP_TO_ASSETS.map(asset => ({
        label: asset.id === 'usdt' ? 'USDT · TRC20' : asset.symbol + ' · ' + asset.label,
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
    inboundRoute () {
      return this.widgetFrom !== 'hive'
    },
    amountValid () {
      return this.amountValue > 0
    },
    sendUsd () {
      const price = this.prices?.[this.fromAsset]?.usd
      return this.amountValid && Number.isFinite(price) ? this.amountValue * price : null
    },
    updatedLabel () {
      if (!this.lastUpdated) return ''
      return new Date(this.lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    },
    widgetSrc () {
      return buildSwapSpaceWidgetUrl({ from: this.widgetFrom, to: this.widgetTo })
    },
    rows () {
      const list = SWAP_PROVIDERS.map((provider, index) => {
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
        // A partner that reports the pair offline must not still show a
        // locally estimated number that the user cannot actually get.
        const output = live?.status === 'live'
          ? live.amountOut
          : (live?.status === 'pair-unavailable' ? null : estimate)
        const hasOutput = Number.isFinite(output) && output > 0
        let badge = swapStatusLabel(status)
        let badgeKind = BADGE_KINDS[status] || 'neutral'
        if (status === 'live') {
          badge = 'Live quote'
          badgeKind = 'live'
        } else if (hasOutput) {
          badge = 'Estimate'
          badgeKind = 'neutral'
        } else if (status === 'link-only') {
          badge = 'Link out'
          badgeKind = 'neutral'
        }

        let note = ''
        let noteKind = 'warn'
        if (!supported) {
          note = 'This pair is not available at this partner right now.'
          noteKind = 'neutral'
        } else if (status === 'pair-unavailable') {
          note = 'The partner reports this pair as offline. Try another partner.'
        } else if (status === 'rate-limit') {
          note = 'The partner is rate limiting quotes; showing a spot-based estimate.'
        } else if (status === 'unauthorized') {
          note = 'The partner quote feed rejected its key; showing a spot-based estimate.'
        } else if (['timeout', 'unreachable', 'offline', 'provider-error', 'error'].includes(status)) {
          note = 'The live quote is unavailable; showing a spot-based estimate.'
        }

        const toUsd = this.prices?.[this.toAsset]?.usd
        const outputUsd = hasOutput && Number.isFinite(toUsd) ? output * toUsd : null
        return {
          index,
          provider,
          supported,
          feePct,
          live,
          status,
          badge,
          badgeKind,
          output: hasOutput ? output : null,
          outputUsd,
          note,
          noteKind,
          link: provider.link({ from: this.fromAsset, to: this.toAsset, amount: this.amountValue }),
          ctaLabel: provider.id === 'swapzone'
            ? 'View offers at SwapZone'
            : 'Continue at ' + provider.label
        }
      })

      // Live quotes lead, then estimates high-to-low, then link-only partners.
      const rankGroup = row => row.status === 'live' ? 0 : row.output ? 1 : 2
      list.sort((a, b) => {
        const groupDelta = rankGroup(a) - rankGroup(b)
        if (groupDelta !== 0) return groupDelta
        const outputDelta = (b.output || 0) - (a.output || 0)
        if (outputDelta !== 0) return outputDelta
        return a.index - b.index
      })

      const best = list.find(row => row.output) || null
      const bestGroup = best ? rankGroup(best) : -1
      for (const row of list) {
        row.isTop = Boolean(best && row.output && rankGroup(row) === bestGroup &&
          Math.abs(row.output - best.output) <= best.output * 1e-9)
      }
      return list
    },
    headlineRow () {
      return this.rows.find(row => row.output) || null
    },
    receiveUsd () {
      const output = this.headlineRow?.output
      const price = this.prices?.[this.toAsset]?.usd
      return output && Number.isFinite(price) ? output * price : null
    },
    topRows () {
      return this.rows.filter(row => row.isTop)
    },
    headlineSummary () {
      const row = this.headlineRow
      if (!row) return ''
      if (row.status === 'live') {
        return `Live quote from ${row.provider.label}. Final rate and network fees are confirmed at checkout.`
      }
      const names = this.topRows.map(item => item.provider.label)
      const via = names.length === 0
        ? row.provider.label
        : names.length === 1
          ? names[0]
          : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]
      return `Top estimate via ${via}, based on live spot prices and each partner's published fee. Not a firm quote; final rate is shown at checkout.`
    },
    hasLiveQuote () {
      return this.rows.some(row => row.status === 'live')
    },
    compareBasis () {
      return this.hasLiveQuote
        ? 'Live quotes come directly from partner APIs and are shown first. Estimates use live spot prices plus each partner\'s published fee; network fees and final rates are confirmed at checkout.'
        : 'No live partner quote is available right now. Outputs are ranked estimates from live spot prices and each partner\'s published fee — not firm quotes. Network fees and final rates are confirmed at partner checkout.'
    }
  },
  watch: {
    amountInput () {
      this.queueQuotes()
    },
    fromAsset () {
      this.queueQuotes()
      this.syncWidgetWithPair()
      this.syncQuery()
    },
    toAsset () {
      this.queueQuotes()
      this.syncWidgetWithPair()
      this.syncQuery()
    }
  },
  mounted () {
    this.loadFromQuery()
    setPageMeta({
      title: 'Bridge to and from Hive — swap 1,500+ assets — Banksia',
      description: 'Swap BTC, ETH, SOL, USDT and 1,500+ assets into native HIVE, or bridge HIVE out to another chain with SwapSpace. Banksia never holds your funds or keys.',
      url: '/swap'
    })
  },
  beforeUnmount () {
    clearTimeout(this.quoteDebounce)
  },
  methods: {
    loadFromQuery () {
      const query = this.$route.query
      const from = queryString(query.from)
      const to = queryString(query.to)
      if (swapSpaceAsset(from) && swapSpaceAsset(to) && from !== to) {
        this.widgetFrom = from
        this.widgetTo = to
      }
      if (SWAP_FROM_ASSETS.some(asset => asset.id === query.from)) this.fromAsset = String(query.from)
      if (SWAP_TO_ASSETS.some(asset => asset.id === query.to)) this.toAsset = String(query.to)
      if (Number(query.amount) > 0) this.amountInput = String(query.amount)
    },
    syncWidgetWithPair () {
      if (this.widgetFrom !== 'hive') return
      this.widgetTo = swapSpaceAsset(this.toAsset) ? this.toAsset : 'btc'
    },
    syncQuery () {
      // Inbound routes keep the query params that loaded them; the direct
      // partner comparator only covers outbound HIVE routes.
      if (this.widgetFrom !== 'hive') return
      this.$router.replace({
        query: {
          ...this.$route.query,
          from: this.fromAsset,
          to: this.toAsset,
          ...(this.amountValue ? { amount: String(this.amountValue) } : {})
        }
      }).catch(() => {})
    },
    startOutboundCompare () {
      if (!SWAP_TO_ASSETS.some(asset => asset.id === this.toAsset)) this.toAsset = 'btc'
      this.fromAsset = 'hive'
      this.widgetFrom = 'hive'
      this.widgetTo = this.toAsset
      this.syncQuery()
    },
    trackOrder () {
      const url = buildSwapSpaceTrackUrl(this.exchangeId)
      if (!url) return
      window.open(url, '_blank', 'noopener,noreferrer')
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
    },
    formatUsd (value) {
      const num = Number(value)
      if (!Number.isFinite(num) || num <= 0) return ''
      if (num < 0.01) return '< $0.01'
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: num < 1 ? 4 : 2
      }).format(num)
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

.swap-note {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 0.55rem;
  margin-bottom: var(--space-3);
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

.swap-bridge {
  display: grid;
  grid-template-columns: minmax(0, 460px) minmax(0, 1fr);
  gap: var(--space-3);
  align-items: start;
  margin-bottom: var(--space-4);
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

.swap-widget__fallback a,
.swap-tips__list a {
  color: var(--c-link);
}

.swap-guide {
  display: grid;
  gap: var(--space-3);
  align-content: start;
}

.swap-save,
.swap-tips,
.swap-help {
  padding: 0.8rem 0.95rem;
}

.swap-save {
  border-color: color-mix(in srgb, var(--c-warning) 35%, var(--c-border));
}

.swap-guide__title {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0 0 0.35rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.swap-save__icon {
  color: var(--c-warning);
}

.swap-save p,
.swap-help p {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.55;
}

.swap-save strong {
  color: var(--c-text);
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
  margin: 0.55rem 0;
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
  flex: 0 0 158px;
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

.swap-inbound-cta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
  padding: 0.85rem 1rem;
}

.swap-inbound-cta p {
  margin: 0;
  max-width: 62ch;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.swap-compare__note {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  margin: 0.85rem 0 0;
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
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.swap-provider__note--neutral {
  color: var(--c-text-subtle);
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

.swap-provider__usd {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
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

.swap-hbd-route {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.55rem 0.75rem;
  align-items: start;
  margin-top: 0.9rem;
  padding: 0.9rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 25%, var(--c-border));
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
}

.swap-hbd-route__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--c-primary-soft);
  color: var(--c-primary);
}

.swap-hbd-route__title {
  margin: 0 0 0.25rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.swap-hbd-route__text {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.55;
}

.swap-hbd-route__actions {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

@media (max-width: 900px) {
  .swap-bridge {
    grid-template-columns: minmax(0, 1fr);
  }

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
    flex-basis: 152px;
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

  .swap-hbd-route {
    grid-template-columns: minmax(0, 1fr);
  }

  .swap-hbd-route__icon {
    width: 34px;
    height: 34px;
  }

  .swap-inbound-cta {
    align-items: flex-start;
  }
}
</style>
