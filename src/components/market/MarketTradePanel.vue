<template>
  <q-card flat bordered class="home-card home-panel market-ticket">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ $t('marketTradePanel.eyebrow') }}</div>
        <h2 :id="headingId" class="home-panel__title">{{ $t('marketTradePanel.title') }}</h2>
      </div>
      <span class="market-ticket__authority">
        <q-icon name="lock" size="13px" aria-hidden="true" />
        {{ $t('marketTradePanel.activeKey') }}
      </span>
    </q-card-section>

    <div class="market-ticket__body">
      <div v-if="loading && !hasMarket" class="market-ticket__skeleton" aria-hidden="true">
        <q-skeleton v-for="i in 9" :key="i" type="text" height="22px" />
      </div>

      <template v-else>
      <p v-if="!loggedIn" class="market-ticket__login">
        <q-icon name="info" size="15px" aria-hidden="true" />
        {{ $t('marketTradePanel.loginHint') }}
      </p>

      <div class="market-ticket__direction" role="group" :aria-label="$t('marketTradePanel.directionAria')">
        <button
          type="button"
          class="market-ticket__direction-btn"
          :class="{ 'is-active': side === 'buy' }"
          :aria-pressed="side === 'buy'"
          @click="setSide('buy')"
        >
          <span class="market-ticket__direction-main">{{ $t('marketTradePanel.getHive') }}</span>
          <span class="market-ticket__direction-sub">{{ $t('marketTradePanel.payWithHbd') }}</span>
        </button>
        <button
          type="button"
          class="market-ticket__direction-btn"
          :class="{ 'is-active': side === 'sell' }"
          :aria-pressed="side === 'sell'"
          @click="setSide('sell')"
        >
          <span class="market-ticket__direction-main">{{ $t('marketTradePanel.getHbd') }}</span>
          <span class="market-ticket__direction-sub">{{ $t('marketTradePanel.sellHive') }}</span>
        </button>
      </div>

      <div class="market-ticket__doors" role="tablist" :aria-label="$t('marketTradePanel.orderStyleAria')">
        <button
          v-for="door in doors"
          :key="door.value"
          type="button"
          role="tab"
          class="market-ticket__door"
          :class="{ 'is-active': intent === door.value }"
          :aria-selected="intent === door.value"
          @click="setIntent(door.value)"
        >
          <q-icon :name="door.icon" size="15px" aria-hidden="true" />
          <span class="market-ticket__door-label">{{ door.label }}</span>
        </button>
      </div>

      <p class="market-ticket__door-hint">{{ activeDoorHint }}</p>

      <div v-if="intent === 'advanced'" class="market-ticket__subtabs" role="tablist" :aria-label="$t('marketTradePanel.advancedToolsAria')">
        <button
          v-for="tab in advancedTabs"
          :key="tab.value"
          type="button"
          role="tab"
          :class="{ 'is-active': advancedTab === tab.value }"
          :aria-selected="advancedTab === tab.value"
          @click="advancedTab = tab.value"
        >{{ tab.label }}</button>
      </div>

      <market-ladder-builder
        v-if="intent === 'advanced' && advancedTab === 'ladder'"
        :side="side"
        :stats="stats"
        :book="book"
        :account="account"
        :open-orders="openOrders"
        :logged-in="loggedIn"
        :price-request="bookPriceRequest"
        @submit="$emit('submit', $event)"
      />

      <market-order-basket
        v-else-if="intent === 'advanced' && advancedTab === 'basket'"
        :book="book"
        :account="account"
        :logged-in="loggedIn"
        :price-request="bookPriceRequest"
        @submit="$emit('submit', $event)"
      />

      <market-grid-builder
        v-else-if="intent === 'advanced' && advancedTab === 'grid'"
        :stats="stats"
        :book="book"
        :account="account"
        :account-name="accountName"
        :open-orders="openOrders"
        :trades="trades"
        :logged-in="loggedIn"
        @submit="$emit('submit', $event)"
      />

      <market-both-sides
        v-else-if="intent === 'advanced' && advancedTab === 'both'"
        :stats="stats"
        :book="book"
        :account="account"
        :open-orders="openOrders"
        :logged-in="loggedIn"
        @submit="$emit('submit', $event)"
      />

      <template v-else>
        <div class="market-ticket__inputmode">
          <span>{{ $t('marketTradePanel.enter') }}</span>
          <button
            type="button"
            :class="{ 'is-active': inputMode === 'spend' }"
            :aria-pressed="inputMode === 'spend'"
            @click="setInputMode('spend')"
          >{{ $t('marketTradePanel.whatISpend') }}</button>
          <button
            type="button"
            :class="{ 'is-active': inputMode === 'receive' }"
            :aria-pressed="inputMode === 'receive'"
            @click="setInputMode('receive')"
          >{{ $t('marketTradePanel.whatIReceive') }}</button>
        </div>

        <label class="market-ticket__field" :for="amountId">
          <span class="market-ticket__field-label">{{ amountLabel }}</span>
          <span class="market-ticket__amount">
            <input
              :id="amountId"
              :value="amountInput"
              class="market-ticket__amount-input"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              placeholder="0.000"
              @input="onAmountInput"
            >
            <span class="market-ticket__asset">{{ inputAsset }}</span>
          </span>
        </label>

        <div class="market-ticket__quick">
          <div class="market-ticket__percentages" role="group" :aria-label="$t('marketTradePanel.percentAria')">
            <button
              v-for="percent in [25, 50, 75, 100]"
              :key="percent"
              type="button"
              :disabled="!canUsePercent"
              @click="applyPercent(percent)"
            >{{ percent }}%</button>
          </div>
          <span class="market-ticket__available">{{ availableLabel }}</span>
        </div>

        <template v-if="intent === 'now'">
          <div v-if="plan" class="market-ticket__now">
            <div class="market-ticket__now-main">
              <span class="market-ticket__field-label">{{ $t('marketTradePanel.bestAvailable') }}</span>
              <strong>{{ formatPrice(plan.expectedAvg) }}</strong>
              <span class="market-ticket__now-sub">{{ $t('marketTradePanel.avgLimit', { price: formatPrice(plan.limitPrice) }) }}</span>
            </div>
            <span class="market-ticket__now-levels">
              {{ $t('marketTradePanel.bookLevels', { count: plan.levels }) }}
            </span>
          </div>
          <div v-else-if="amountValue > 0" class="market-ticket__empty">
            <q-icon name="menu_book" size="18px" aria-hidden="true" />
            <span>{{ side === 'buy' ? $t('marketTradePanel.noRestingAsks') : $t('marketTradePanel.noRestingBids') }}</span>
            <q-btn flat dense no-caps color="primary" :label="$t('marketTradePanel.setOwnPrice')" @click="setIntent('good')" />
          </div>
          <div v-else class="market-ticket__empty is-hint">
            <q-icon name="info" size="18px" aria-hidden="true" />
            <span>{{ $t('marketTradePanel.walkBookHint') }}</span>
          </div>
        </template>

        <template v-else>
          <market-price-ladder
            :model-value="priceValue"
            :min="bounds.min"
            :max="bounds.max"
            :step="0.000001"
            :markers="markers"
            :band="range"
            :aria-label="$t('marketTradePanel.limitPriceAria')"
            @update:model-value="onLadderPrice"
          />

          <div class="market-ticket__presets" role="group" :aria-label="$t('marketTradePanel.pricePresetsAria')">
            <button type="button" :disabled="!presets.instant" @click="usePreset('instant')">
              {{ presetLabel('marketTradePanel.presetInstant', presets.instant) }}
            </button>
            <button type="button" :disabled="!presets.fair" @click="usePreset('fair')">
              {{ presetLabel('marketTradePanel.presetFair', presets.fair) }}
            </button>
            <button type="button" :disabled="!presets.patient" @click="usePreset('patient')">
              {{ presetLabel('marketTradePanel.presetPatient', presets.patient) }}
            </button>
          </div>

          <label class="market-ticket__field market-ticket__field--price" :for="priceId">
            <span class="market-ticket__field-label">{{ $t('marketTradePanel.yourPrice') }}</span>
            <input
              :id="priceId"
              :value="priceInput"
              class="market-ticket__price-input"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              placeholder="0.000000"
              @input="onPriceInput"
            >
          </label>

          <div class="market-ticket__outlook" :class="'is-' + fill.tone">
            <strong>{{ fill.label }}</strong>
            <span>{{ fill.detail }}</span>
          </div>
        </template>

        <div v-if="intent === 'now'" class="market-ticket__fillmode" role="group" :aria-label="$t('marketTradePanel.fillProtectionAria')">
          <button
            type="button"
            :class="{ 'is-active': fillMode === 'aon' }"
            :aria-pressed="fillMode === 'aon'"
            @click="fillMode = 'aon'"
          >{{ $t('marketTradePanel.allOrNothing') }}</button>
          <button
            type="button"
            :class="{ 'is-active': fillMode === 'rest' }"
            :aria-pressed="fillMode === 'rest'"
            @click="fillMode = 'rest'"
          >{{ $t('marketTradePanel.fillNowRest') }}</button>
        </div>

        <div v-if="intent !== 'now' || fillMode === 'rest'" class="market-ticket__expiry">
          <span class="market-ticket__field-label">{{ $t('marketTradePanel.goodFor') }}</span>
          <div class="market-ticket__expiry-options" role="group" :aria-label="$t('marketTradePanel.expiryAria')">
            <button
              v-for="preset in expiryPresets"
              :key="preset.value"
              type="button"
              :class="{ 'is-active': expirySeconds === preset.value }"
              :aria-pressed="expirySeconds === preset.value"
              @click="expirySeconds = preset.value"
            >{{ preset.short }}</button>
          </div>
        </div>

        <div v-if="intent === 'advanced'" class="market-ticket__advanced-controls">
          <q-checkbox
            v-model="advancedFillOrKill"
            dense
            :label="$t('marketTradePanel.allOrNothingAtPrice')"
            :title="$t('marketTradePanel.allOrNothingTitle')"
          />
          <span class="market-ticket__advanced-hint">{{ $t('marketTradePanel.advancedHint') }}</span>
        </div>

        <market-order-receipt
          v-if="plan"
          :plan="plan"
          :fill="fill"
          :stats="stats"
          :fair="fair"
          :fill-mode="receiptFillMode"
          :expiry-text="expiryText"
        />
        <p v-else class="market-ticket__receipt-hint">
          {{ $t('marketTradePanel.receiptHint') }}
        </p>

        <div v-if="warnings.length" class="market-ticket__warnings">
          <p v-for="warning in warnings" :key="warning">
            <q-icon name="warning" size="14px" aria-hidden="true" />
            {{ warning }}
            <router-link
              v-if="/savings/i.test(warning) && accountName"
              :to="'/' + accountName + '/wallet'"
            >{{ $t('marketTradePanel.openWallet') }}</router-link>
          </p>
          <q-checkbox v-model="ackWarnings" dense :label="$t('marketTradePanel.understandContinue')" />
        </div>

        <q-btn
          type="button"
          no-caps
          unelevated
          class="market-ticket__submit"
          :color="side === 'buy' ? 'green' : 'red'"
          text-color="black"
          :icon="side === 'buy' ? 'trending_up' : 'trending_down'"
          :label="submitLabel"
          :disable="!canSubmit"
          @click="submit"
        />
      </template>

      <section class="market-ticket__balances" aria-labelledby="trade-balances-title">
        <div class="market-ticket__balances-head">
          <h3 id="trade-balances-title">{{ $t('marketTradePanel.balances') }}</h3>
          <q-btn
            v-if="loggedIn"
            flat
            dense
            round
            icon="refresh"
            :aria-label="$t('marketTradePanel.refreshBalances')"
            :title="$t('marketTradePanel.refreshBalances')"
            @click="$emit('refresh')"
          />
        </div>
        <dl class="market-ticket__balance-list">
          <div class="market-ticket__balance-row">
            <dt><q-icon name="img:/statics/hive.svg" size="14px" aria-hidden="true" /> {{ $t('marketTradePanel.liquidHive') }}</dt>
            <dd>{{ formatAmount(balanceHive) }} HIVE</dd>
          </div>
          <div class="market-ticket__balance-row">
            <dt><q-icon name="img:/statics/hbd.svg" size="14px" aria-hidden="true" /> {{ $t('marketTradePanel.liquidHbd') }}</dt>
            <dd>{{ formatAmount(balanceHbd) }} HBD</dd>
          </div>
          <div class="market-ticket__balance-row">
            <dt><q-icon name="savings" size="14px" aria-hidden="true" /> {{ $t('marketTradePanel.hbdSavings') }}</dt>
            <dd>{{ formatAmount(balanceSavingsHbd) }} HBD</dd>
          </div>
        </dl>
      </section>
      </template>
    </div>

    <q-card-section class="home-panel__footer">
      <span>{{ $t('marketTradePanel.orderQueueNote') }}</span>
      <span>{{ $t('marketTradePanel.feeNote') }}</span>
    </q-card-section>
  </q-card>
</template>

<script>
import {
  DEFAULT_SLIPPAGE_BPS,
  EXPIRY_PRESETS,
  depthQuote,
  depthQuoteForSpend,
  expiryLabel,
  fillOutlook,
  formatAmount,
  formatPrice,
  marketPriceBounds,
  nowPrice,
  orderPlan,
  parseAssetAmount,
  roundAmount,
  sanitizeDecimal,
  tradeRange,
  validateTicket
} from 'src/services/market/market'
import { defineAsyncComponent } from 'vue'
import { t } from 'src/i18n'

// The advanced builders, receipt and price ladder are only needed after the
// user acts. Keeping them out of the route chunk keeps /market inside its
// performance budget.
const MarketBothSides = defineAsyncComponent(() => import('components/market/MarketBothSides.vue'))
const MarketGridBuilder = defineAsyncComponent(() => import('components/market/MarketGridBuilder.vue'))
const MarketLadderBuilder = defineAsyncComponent(() => import('components/market/MarketLadderBuilder.vue'))
const MarketOrderBasket = defineAsyncComponent(() => import('components/market/MarketOrderBasket.vue'))
const MarketOrderReceipt = defineAsyncComponent(() => import('components/market/MarketOrderReceipt.vue'))
const MarketPriceLadder = defineAsyncComponent(() => import('components/market/MarketPriceLadder.vue'))

let ticketId = 0

export default {
  name: 'MarketTradePanel',
  components: {
    MarketBothSides,
    MarketGridBuilder,
    MarketLadderBuilder,
    MarketOrderBasket,
    MarketOrderReceipt,
    MarketPriceLadder
  },
  props: {
    loggedIn: { type: Boolean, default: false },
    accountName: { type: String, default: '' },
    account: { type: Object, default: null },
    stats: { type: Object, default: () => ({}) },
    book: { type: Object, default: () => ({ asks: [], bids: [] }) },
    trades: { type: Array, default: () => [] },
    fair: { type: Object, default: null },
    medianFair: { type: Number, default: null },
    openOrders: { type: Array, default: () => [] },
    loading: { type: Boolean, default: false },
    headingId: { type: String, default: 'trade-order-title' }
  },
  emits: ['submit', 'refresh', 'stack-mode'],
  data () {
    const id = ++ticketId
    return {
      amountId: 'ticket-amount-' + id,
      priceId: 'ticket-price-' + id,
      side: 'buy',
      intent: 'now',
      advancedTab: 'single',
      inputMode: 'spend',
      amountInput: '',
      priceInput: '',
      fillMode: 'aon',
      advancedFillOrKill: false,
      expirySeconds: 86400,
      ackWarnings: false,
      slippageBps: DEFAULT_SLIPPAGE_BPS,
      bookPriceRequest: null
    }
  },
  computed: {
    doors () {
      return [
        { value: 'now', label: t('marketTradePanel.doorNow'), icon: 'bolt' },
        { value: 'good', label: t('marketTradePanel.doorMyPrice'), icon: 'tune' },
        { value: 'advanced', label: t('marketTradePanel.doorAdvanced'), icon: 'insights' }
      ]
    },
    advancedTabs () {
      return [
        { value: 'single', label: t('marketTradePanel.tabSingle') },
        { value: 'ladder', label: t('marketTradePanel.tabLadder') },
        { value: 'basket', label: t('marketTradePanel.tabBasket') },
        { value: 'grid', label: t('marketTradePanel.tabGrid') },
        { value: 'both', label: t('marketTradePanel.tabBoth') }
      ]
    },
    buy () {
      return this.side === 'buy'
    },
    sideLabel () {
      return this.side === 'buy' ? t('marketTradePanel.sideBuy') : t('marketTradePanel.sideSell')
    },
    balanceHive () {
      return parseAssetAmount(this.account?.balance)
    },
    balanceHbd () {
      return parseAssetAmount(this.account?.hbd_balance)
    },
    balanceSavingsHbd () {
      return parseAssetAmount(this.account?.savings_hbd_balance)
    },
    amountValue () {
      return Number(this.amountInput) || 0
    },
    priceValue () {
      return Number(this.priceInput) || 0
    },
    fairPrice () {
      return Number(this.fair?.price) > 0 ? Number(this.fair.price) : null
    },
    hasMarket () {
      const latest = Number(this.stats?.latest)
      const mid = Number(this.stats?.mid)
      return (Number.isFinite(latest) && latest > 0) ||
        (Number.isFinite(mid) && mid > 0) ||
        this.book.asks.length > 0 ||
        this.book.bids.length > 0
    },
    range () {
      return tradeRange(this.trades)
    },
    bounds () {
      return marketPriceBounds({
        stats: this.stats,
        range: this.range,
        fair: this.fairPrice || this.medianFair
      })
    },
    markers () {
      const rows = []
      const push = (value, label, tone) => {
        const price = Number(value)
        if (!(price > 0)) return
        if (rows.some(row => Math.abs(row.value - price) < 1e-9)) return
        rows.push({ value: price, label, tone })
      }
      push(this.stats.bestBid, t('marketTradePanel.markerBid', { price: formatPrice(this.stats.bestBid) }), 'positive')
      push(this.stats.mid, t('marketTradePanel.markerMid', { price: formatPrice(this.stats.mid) }), 'neutral')
      push(this.stats.bestAsk, t('marketTradePanel.markerAsk', { price: formatPrice(this.stats.bestAsk) }), 'negative')
      push(
        this.fairPrice,
        this.fair?.source === 'hive-median'
          ? t('marketTradePanel.markerMedian', { price: formatPrice(this.fairPrice) })
          : t('marketTradePanel.markerFair', { price: formatPrice(this.fairPrice) }),
        'info'
      )
      push(this.medianFair, t('marketTradePanel.markerMedian', { price: formatPrice(this.medianFair) }), 'info')
      return rows
    },
    presets () {
      return {
        instant: this.buy ? this.stats.bestAsk : this.stats.bestBid,
        fair: this.stats.mid || this.stats.latest,
        patient: this.buy ? this.stats.bestBid : this.stats.bestAsk
      }
    },
    inputAsset () {
      if (this.buy) return this.inputMode === 'spend' ? 'HBD' : 'HIVE'
      return this.inputMode === 'spend' ? 'HIVE' : 'HBD'
    },
    spendAsset () {
      return this.buy ? 'HBD' : 'HIVE'
    },
    receiveAsset () {
      return this.buy ? 'HIVE' : 'HBD'
    },
    amountLabel () {
      if (this.inputMode === 'spend') {
        return this.buy ? t('marketTradePanel.amountHbdSpend') : t('marketTradePanel.amountHiveSell')
      }
      return this.buy ? t('marketTradePanel.amountHiveReceive') : t('marketTradePanel.amountHbdReceive')
    },
    availableSpend () {
      return this.buy ? this.balanceHbd : this.balanceHive
    },
    referencePrice () {
      return this.nowQuote?.price || this.priceValue || Number(this.stats.mid) || 0
    },
    maxReceive () {
      if (!(this.availableSpend > 0)) return 0
      if (this.intent === 'now') {
        if (this.buy) return depthQuoteForSpend(this.book, 'buy', this.availableSpend).filled
        return depthQuote(this.book, 'sell', this.availableSpend).hbd
      }
      const price = this.priceValue || this.referencePrice
      if (!(price > 0)) return 0
      return this.buy ? this.availableSpend / price : this.availableSpend * price
    },
    availableLabel () {
      if (!this.loggedIn) return t('marketTradePanel.loginForBalances')
      const spend = formatAmount(this.availableSpend) + ' ' + this.spendAsset
      if (this.inputMode === 'spend') return t('marketTradePanel.availableAmount', { amount: spend })
      if (!(this.maxReceive > 0)) return t('marketTradePanel.balanceLabel', { amount: spend })
      return t('marketTradePanel.balanceUpTo', {
        amount: spend,
        max: formatAmount(this.maxReceive) + ' ' + this.receiveAsset
      })
    },
    canUsePercent () {
      return this.loggedIn && this.availableSpend > 0 && (this.inputMode === 'spend' || this.maxReceive > 0)
    },
    nowQuote () {
      if (this.intent !== 'now' || !(this.amountValue > 0)) return null
      return nowPrice({
        side: this.side,
        intent: this.inputMode,
        amount: this.amountValue,
        book: this.book
      })
    },
    limitBase () {
      if (this.intent === 'now') return this.nowQuote?.price || null
      return this.priceValue > 0 ? this.priceValue : null
    },
    plan () {
      if (this.intent === 'advanced' && this.advancedTab !== 'single') return null
      return orderPlan({
        side: this.side,
        intent: this.inputMode,
        amount: this.amountValue,
        limitPrice: this.limitBase,
        book: this.book,
        slippageBps: this.intent === 'now' ? this.slippageBps : 0
      })
    },
    fill () {
      if (this.intent === 'now') {
        if (!this.plan) {
          return {
            key: 'none',
            label: t('marketTradePanel.noFillLabel'),
            detail: t('marketTradePanel.noFillDetail'),
            tone: 'neutral'
          }
        }
        if (this.plan.complete) {
          return {
            key: 'now',
            label: t('marketTradePanel.fillsNow'),
            detail: t('marketTradePanel.fillNowDetail', { count: this.plan.levels }),
            tone: 'positive'
          }
        }
        return {
          key: 'thin',
          label: t('marketTradePanel.thinBook'),
          detail: this.fillMode === 'aon'
            ? t('marketTradePanel.thinAonDetail')
            : t('marketTradePanel.thinRestDetail'),
          tone: 'warning'
        }
      }
      return fillOutlook({
        side: this.side,
        price: this.priceValue,
        stats: this.stats,
        book: this.book,
        range: this.range
      })
    },
    validation () {
      if (!this.plan) return { valid: false, errors: [], warnings: [] }
      return validateTicket({
        side: this.side,
        price: this.plan.limitPrice,
        amountToSell: this.plan.amountToSell,
        minToReceive: this.plan.minToReceive,
        balanceHive: this.balanceHive,
        balanceHbd: this.balanceHbd,
        balanceSavingsHbd: this.balanceSavingsHbd,
        loggedIn: this.loggedIn,
        referencePrice: Number(this.stats.mid) || null,
        openOrders: this.openOrders
      })
    },
    warnings () {
      return this.validation.warnings
    },
    receiptFillMode () {
      if (this.intent === 'now') return this.fillMode
      if (this.intent === 'advanced' && this.advancedFillOrKill) return 'aon'
      return 'limit'
    },
    expiryText () {
      return expiryLabel(this.expirySeconds)
    },
    expiryPresets () {
      return EXPIRY_PRESETS
    },
    activeDoorHint () {
      if (this.intent === 'now') {
        return t('marketTradePanel.doorHintNow')
      }
      if (this.intent === 'good') {
        return t('marketTradePanel.doorHintGood')
      }
      return t('marketTradePanel.doorHintAdvanced')
    },
    stackMode () {
      return this.intent === 'advanced' && (this.advancedTab === 'ladder' || this.advancedTab === 'basket')
    },
    canSubmit () {
      return Boolean(
        this.loggedIn &&
        this.plan &&
        this.validation.valid &&
        !this.loading &&
        (this.warnings.length === 0 || this.ackWarnings)
      )
    },
    submitLabel () {
      if (!this.plan) return this.intent === 'now' ? t('marketTradePanel.enterAmount') : t('marketTradePanel.setPriceAndAmount')
      if (this.intent === 'now') return this.buy ? t('marketTradePanel.reviewInstantBuy') : t('marketTradePanel.reviewInstantSell')
      if (this.intent === 'advanced' && this.advancedFillOrKill) {
        return this.buy ? t('marketTradePanel.reviewAonBuy') : t('marketTradePanel.reviewAonSell')
      }
      return this.buy ? t('marketTradePanel.reviewBuy') : t('marketTradePanel.reviewSell')
    }
  },
  mounted () {
    this.$emit('stack-mode', this.stackMode)
  },
  watch: {
    'stats.mid' () {
      if (this.intent !== 'now' && !(this.priceValue > 0)) this.useMidPrice()
    },
    amountInput () {
      this.ackWarnings = false
    },
    priceInput () {
      this.ackWarnings = false
    },
    inputMode () {
      this.ackWarnings = false
    },
    intent () {
      this.ackWarnings = false
    },
    fillMode () {
      this.ackWarnings = false
    },
    expirySeconds () {
      this.ackWarnings = false
    },
    stackMode (value) {
      this.$emit('stack-mode', value)
    }
  },
  methods: {
    formatAmount,
    formatPrice,
    presetLabel (labelKey, price) {
      const preset = t(labelKey)
      return price
        ? t('marketTradePanel.presetWithPrice', { preset, price: formatPrice(price) })
        : preset
    },
    setSide (next) {
      if (next === this.side) return
      this.side = next
      this.amountInput = ''
      this.ackWarnings = false
      if (this.intent !== 'now') this.useMidPrice()
    },
    setIntent (next) {
      this.intent = next
      this.ackWarnings = false
      if (next !== 'now' && !(this.priceValue > 0)) this.useMidPrice()
      if (next === 'advanced') this.advancedTab = 'single'
    },
    setInputMode (next) {
      if (next === this.inputMode) return
      this.inputMode = next
      this.amountInput = ''
    },
    useMidPrice () {
      const price = Number(this.stats.mid) || Number(this.stats.latest)
      if (price > 0) this.priceInput = String(roundAmount(price, 6))
    },
    usePreset (kind) {
      const price = Number(this.presets[kind])
      if (price > 0) this.priceInput = String(roundAmount(price, 6))
    },
    onLadderPrice (value) {
      this.priceInput = String(roundAmount(value, 6))
    },
    sanitize (value) {
      return sanitizeDecimal(value)
    },
    onAmountInput (event) {
      this.amountInput = this.sanitize(event.target.value)
    },
    onPriceInput (event) {
      this.priceInput = this.sanitize(event.target.value)
    },
    applyPercent (percent) {
      if (!this.canUsePercent) return
      const share = percent / 100
      const value = this.inputMode === 'spend'
        ? this.availableSpend * share
        : this.maxReceive * share
      this.amountInput = String(roundAmount(value, 3))
    },
    /** Called by the parent when an order-book price is clicked. */
    requestBookPrice (price, side) {
      this.bookPriceRequest = { id: Date.now() + Math.random(), price, side }
    },
    applyBookPrice ({ price, side }) {
      if (side !== this.side) this.amountInput = ''
      if (this.intent === 'advanced' && (this.advancedTab === 'ladder' || this.advancedTab === 'basket')) {
        this.requestBookPrice(price, side)
        return
      }
      this.side = side
      this.intent = 'good'
      this.priceInput = String(roundAmount(price, 6))
      this.ackWarnings = false
    },
    addStackLevel (price, side) {
      if (!this.stackMode) {
        this.intent = 'advanced'
        this.advancedTab = 'basket'
      }
      this.requestBookPrice(price, side)
    },
    openTicket (side) {
      this.side = side
      this.intent = 'now'
      this.inputMode = 'spend'
      this.amountInput = ''
      this.ackWarnings = false
    },
    /**
     * Fill the normal ticket from a local plan without submitting or queuing.
     * The user still reviews the ticket and presses the explicit submit button.
     */
    prefillPlan ({ side = 'buy', amount } = {}) {
      const nextSide = side === 'sell' ? 'sell' : 'buy'
      const value = Number(amount)
      const rounded = Number.isFinite(value) && value > 0 ? roundAmount(value, 3) : 0
      this.side = nextSide
      this.intent = 'now'
      this.advancedTab = 'single'
      this.inputMode = 'spend'
      this.priceInput = ''
      this.amountInput = rounded > 0 ? String(rounded) : ''
      this.ackWarnings = false
    },
    resetAmount () {
      this.amountInput = ''
      this.ackWarnings = false
    },
    submit () {
      if (!this.canSubmit) return
      const fillOrKill = this.intent === 'now'
        ? this.fillMode === 'aon'
        : Boolean(this.advancedFillOrKill)
      const expirySeconds = this.intent === 'now' && this.fillMode === 'aon'
        ? 3600
        : this.expirySeconds
      this.$emit('submit', {
        kind: 'single',
        label: this.intent === 'now'
          ? t('marketTradePanel.orderLabelInstant', { side: this.sideLabel })
          : t('marketTradePanel.orderLabelLimit', { side: this.sideLabel }),
        orders: [{
          side: this.plan.side,
          amountToSell: this.plan.amountToSell,
          minToReceive: this.plan.minToReceive,
          fillOrKill,
          expirySeconds
        }]
      })
    }
  }
}
</script>

<style scoped>
.market-ticket__authority {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.market-ticket__body {
  padding: 0.5rem 0.85rem 0.65rem;
}

.market-ticket__skeleton {
  display: flex;
  flex-direction: column;
  justify-content: space-around;
  gap: 0.5rem;
  min-height: 520px;
  padding: 0.2rem 0;
}

.market-ticket__login {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin: 0 0 0.45rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.market-ticket__direction {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem;
  margin-bottom: 0.55rem;
}

.market-ticket__direction-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.05rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 150ms ease-out, background 150ms ease-out;
}

.market-ticket__direction-btn:hover {
  border-color: var(--border-strong);
}

.market-ticket__direction-btn.is-active {
  border-color: color-mix(in srgb, var(--c-link) 55%, transparent);
  background: color-mix(in srgb, var(--c-link) 10%, transparent);
  color: var(--c-text);
}

.market-ticket__direction-main {
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.2;
}

.market-ticket__direction-sub {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.market-ticket__direction-btn.is-active .market-ticket__direction-sub {
  color: var(--c-text-soft);
}

.market-ticket__doors {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-text) 2.5%, transparent);
}

.market-ticket__door {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  padding: 0.38rem 0.3rem;
  border: 0;
  border-radius: calc(var(--radius-md) - 2px);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
}

.market-ticket__door:hover {
  color: var(--c-text);
}

.market-ticket__door.is-active {
  background: var(--c-surface-1);
  color: var(--c-text);
  box-shadow: var(--shadow-sm);
}

.market-ticket__door-label {
  white-space: nowrap;
}

.market-ticket__door-hint {
  margin: 0.3rem 0 0.45rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.market-ticket__subtabs {
  display: flex;
  gap: 2px;
  margin-bottom: 0.5rem;
  border-bottom: 1px solid var(--border-subtle);
}

.market-ticket__subtabs button {
  padding: 0.3rem 0.5rem;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--c-text-faint);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
}

.market-ticket__subtabs button:hover {
  color: var(--c-text-soft);
}

.market-ticket__subtabs button.is-active {
  border-bottom-color: var(--c-link);
  color: var(--c-text);
}

.market-ticket__inputmode {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-bottom: 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.market-ticket__inputmode button {
  padding: 0.12rem 0.1rem;
  border: 0;
  border-bottom: 1px dashed color-mix(in srgb, var(--c-text) 24%, transparent);
  background: transparent;
  color: var(--c-text-faint);
  font: inherit;
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.market-ticket__inputmode button.is-active {
  border-bottom-color: var(--c-link);
  color: var(--c-text);
}

.market-ticket__field {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin-bottom: 0.4rem;
}

.market-ticket__field-label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.market-ticket__amount {
  display: flex;
  align-items: baseline;
  gap: 0.4rem;
  padding: 0.35rem 0.55rem 0.4rem;
  border: 1px solid var(--c-field-border);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
}

.market-ticket__amount:focus-within {
  border-color: var(--c-link);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--c-focus) 55%, transparent);
}

.market-ticket__amount-input {
  width: 100%;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-lg);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  outline: none;
}

.market-ticket__amount-input::placeholder {
  color: var(--c-text-faint);
}

.market-ticket__asset {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  font-weight: 600;
  white-space: nowrap;
}

.market-ticket__quick {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-bottom: 0.45rem;
}

.market-ticket__percentages {
  display: flex;
  gap: 2px;
}

.market-ticket__percentages button {
  padding: 0.12rem 0.36rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.market-ticket__percentages button:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--c-link) 50%, transparent);
  color: var(--c-text);
}

.market-ticket__percentages button:disabled {
  opacity: 0.45;
  cursor: default;
}

.market-ticket__available {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.market-ticket__now {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  flex-wrap: wrap;
  padding: 0.4rem 0.5rem;
  margin-bottom: 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-positive) 6%, transparent);
  font-variant-numeric: tabular-nums;
}

.market-ticket__now-main {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.market-ticket__now-main strong {
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.market-ticket__empty.is-hint {
  border-style: solid;
  border-color: var(--border-subtle);
  color: var(--c-text-faint);
}

.market-ticket__receipt-hint {
  margin: 0.2rem 0 0.45rem;
  padding: 0.4rem 0.5rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-md);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.market-ticket__now-sub,
.market-ticket__now-levels {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.market-ticket__empty {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  padding: 0.4rem 0.5rem;
  margin-bottom: 0.45rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-md);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.market-ticket__presets {
  display: flex;
  gap: 2px;
  margin-bottom: 0.4rem;
}

.market-ticket__presets button {
  flex: 1;
  min-width: 0;
  padding: 0.2rem 0.3rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.market-ticket__presets button:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--c-link) 50%, transparent);
  color: var(--c-text);
}

.market-ticket__presets button:disabled {
  opacity: 0.45;
  cursor: default;
}

.market-ticket__price-input {
  width: 100%;
  padding: 0.35rem 0.5rem;
  border: 1px solid var(--c-field-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
  outline: none;
}

.market-ticket__price-input:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 1px;
}

.market-ticket__outlook {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin: 0 0 0.45rem;
  padding: 0.3rem 0.45rem;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.market-ticket__outlook strong {
  font-weight: 600;
}

.market-ticket__outlook span {
  color: var(--c-text-faint);
}

.market-ticket__outlook.is-positive strong {
  color: var(--c-positive);
}

.market-ticket__outlook.is-warning strong {
  color: var(--c-warning);
}

.market-ticket__outlook.is-negative strong {
  color: var(--c-negative);
}

.market-ticket__fillmode {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px;
  margin-bottom: 0.45rem;
}

.market-ticket__fillmode button {
  padding: 0.28rem 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  line-height: 1.25;
  cursor: pointer;
}

.market-ticket__fillmode button.is-active {
  border-color: color-mix(in srgb, var(--c-link) 50%, transparent);
  background: color-mix(in srgb, var(--c-link) 9%, transparent);
  color: var(--c-text);
}

.market-ticket__expiry {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-bottom: 0.45rem;
}

.market-ticket__expiry-options {
  display: flex;
  gap: 2px;
}

.market-ticket__expiry-options button {
  padding: 0.12rem 0.38rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.market-ticket__expiry-options button.is-active {
  border-color: color-mix(in srgb, var(--c-link) 50%, transparent);
  background: color-mix(in srgb, var(--c-link) 9%, transparent);
  color: var(--c-text);
}

.market-ticket__advanced-controls {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  margin-bottom: 0.4rem;
}

.market-ticket__advanced-hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.market-ticket__warnings {
  margin: 0.45rem 0;
  padding: 0.4rem 0.5rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
}

.market-ticket__warnings p {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  flex-wrap: wrap;
  margin: 0 0 0.25rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.market-ticket__warnings a {
  color: var(--c-link);
  font-weight: 600;
}

.market-ticket__submit {
  margin-top: 0.15rem;
  width: 100%;
}

.market-ticket__submit.q-btn--disabled {
  opacity: 0.55;
}

.market-ticket__balances {
  margin-top: 0.75rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.market-ticket__balances-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.market-ticket__balances-head h3 {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.market-ticket__balance-list {
  margin: 0.2rem 0 0;
}

.market-ticket__balance-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.3rem 0;
  border-top: 1px solid var(--border-subtle);
}

.market-ticket__balance-row:first-child {
  border-top: 0;
}

.market-ticket__balance-row dt {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.market-ticket__balance-row dd {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>
