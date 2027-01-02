<template>
  <section class="receipt" aria-live="polite" :aria-label="$t('marketOrderReceipt.orderSummary')">
    <div class="receipt__head">
      <span class="receipt__eyebrow">{{ $t('marketOrderReceipt.orderSummary') }}</span>
      <span v-if="plan" class="receipt__side" :class="plan.buy ? 'is-buy' : 'is-sell'">
        {{ plan.buy ? $t('marketOrderReceipt.buyHive') : $t('marketOrderReceipt.sellHive') }}
      </span>
    </div>

    <dl v-if="plan" class="receipt__rows">
      <div class="receipt__row">
        <dt>{{ $t('marketOrderReceipt.youPay') }}</dt>
        <dd>{{ payText }}</dd>
      </div>
      <div class="receipt__row">
        <dt>{{ $t('marketOrderReceipt.youReceive') }}</dt>
        <dd>{{ receiveText }}</dd>
      </div>
      <div class="receipt__row">
        <dt>{{ $t('marketOrderReceipt.limitPrice') }}</dt>
        <dd>{{ formatPrice(plan.limitPrice) }} <span class="receipt__unit">HBD / HIVE</span></dd>
      </div>
      <div v-if="plan.expectedAvg" class="receipt__row">
        <dt>{{ $t('marketOrderReceipt.expectedAverage') }}</dt>
        <dd>{{ formatPrice(plan.expectedAvg) }}</dd>
      </div>
      <div v-if="midPremium !== null" class="receipt__row">
        <dt>{{ $t('marketOrderReceipt.vsMid') }}</dt>
        <dd :class="premiumClass(midPremium)">{{ formatSignedPercent(midPremium) }}</dd>
      </div>
      <div v-if="fairPremium !== null" class="receipt__row">
        <dt>{{ fairLabel }}</dt>
        <dd :class="premiumClass(fairPremium)">{{ formatSignedPercent(fairPremium) }}</dd>
      </div>
      <div class="receipt__row">
        <dt>{{ $t('marketOrderReceipt.timing') }}</dt>
        <dd class="receipt__timing">
          <span :class="'receipt__fill is-' + (fill.tone || 'neutral')">{{ fill.label }}</span>
          <span v-if="fill.detail" class="receipt__fill-detail">{{ fill.detail }}</span>
        </dd>
      </div>
      <div class="receipt__row">
        <dt>{{ $t('marketOrderReceipt.protection') }}</dt>
        <dd>{{ protectionText }}</dd>
      </div>
    </dl>

    <p v-else class="receipt__empty">
      {{ $t('marketOrderReceipt.emptyHint') }}
    </p>

    <p v-if="partialNote" class="receipt__note" :class="{ 'is-warning': fillMode === 'aon' }">
      <q-icon name="info" size="14px" aria-hidden="true" />
      {{ partialNote }}
    </p>

    <details v-if="plan" class="receipt__exact">
      <summary>{{ $t('marketOrderReceipt.exactAmounts') }}</summary>
      <dl>
        <div>
          <dt>{{ $t('marketOrderReceipt.sell') }}</dt>
          <dd>{{ plan.amountToSell.toFixed(3) }} {{ plan.spendAsset }}</dd>
        </div>
        <div>
          <dt>{{ $t('marketOrderReceipt.receiveAtLeast') }}</dt>
          <dd>{{ plan.minToReceive.toFixed(3) }} {{ plan.receiveAsset }}</dd>
        </div>
      </dl>
      <p>{{ $t('marketOrderReceipt.decimalsNote') }}</p>
    </details>
  </section>
</template>

<script>
import { t } from 'src/i18n'
import {
  formatAmount,
  formatPrice,
  formatSignedPercent,
  premiumPercent
} from 'src/services/market/market'

export default {
  name: 'MarketOrderReceipt',
  props: {
    plan: { type: Object, default: null },
    fill: { type: Object, default: () => ({ label: t('marketOrderReceipt.setPrice'), detail: '', tone: 'neutral' }) },
    stats: { type: Object, default: () => ({}) },
    fair: { type: Object, default: null },
    fillMode: { type: String, default: 'limit' },
    expiryText: { type: String, default: '' }
  },
  computed: {
    payText () {
      if (!this.plan) return ''
      const amount = formatAmount(this.plan.amountToSell)
      if (this.plan.intent === 'spend') return amount + ' ' + this.plan.spendAsset
      return t('marketOrderReceipt.upTo', { amount: amount, asset: this.plan.spendAsset })
    },
    receiveText () {
      if (!this.plan) return ''
      const amount = formatAmount(this.plan.minToReceive)
      if (this.plan.intent === 'receive') return t('marketOrderReceipt.atLeast', { amount: amount, asset: this.plan.receiveAsset })
      if (this.plan.complete && this.plan.expectedReceive > 0) {
        return t('marketOrderReceipt.aboutReceive', {
          amount: formatAmount(this.plan.expectedReceive),
          asset: this.plan.receiveAsset,
          min: amount
        })
      }
      return t('marketOrderReceipt.whenFilled', { amount: amount, asset: this.plan.receiveAsset })
    },
    midPremium () {
      if (!this.plan) return null
      return premiumPercent(this.plan.expectedAvg || this.plan.limitPrice, this.stats.mid)
    },
    fairLabel () {
      return this.fair?.source === 'hive-median'
        ? t('marketOrderReceipt.vsOnchainMedian')
        : t('marketOrderReceipt.vsExternalFair')
    },
    fairPremium () {
      if (!this.plan) return null
      return premiumPercent(this.plan.expectedAvg || this.plan.limitPrice, this.fair?.price)
    },
    protectionText () {
      const expiry = this.expiryText ? t('marketOrderReceipt.goodFor', { expiry: this.expiryText }) : ''
      if (this.fillMode === 'aon') return t('marketOrderReceipt.allOrNothing')
      if (this.fillMode === 'rest') return t('marketOrderReceipt.fillsThenRests') + expiry
      return t('marketOrderReceipt.restsAtPrice') + expiry
    },
    partialNote () {
      if (!this.plan || this.plan.complete) return ''
      if (this.fillMode !== 'aon' && this.fillMode !== 'rest') return ''
      if (this.fillMode === 'aon') {
        return t('marketOrderReceipt.aonNote')
      }
      return t('marketOrderReceipt.restNote')
    }
  },
  methods: {
    formatAmount,
    formatPrice,
    formatSignedPercent,
    premiumClass (value) {
      if (value === null || value === undefined) return ''
      const above = value > 0
      if (this.plan?.buy) return above ? 'is-cost' : 'is-gain'
      return above ? 'is-gain' : 'is-cost'
    }
  }
}
</script>

<style scoped>
.receipt {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-text) 2.5%, transparent);
  padding: 0.55rem 0.65rem 0.6rem;
}

.receipt__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  margin-bottom: 0.2rem;
}

.receipt__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.receipt__side {
  padding: 0.1rem 0.42rem;
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.receipt__side.is-buy {
  background: color-mix(in srgb, var(--c-positive) 16%, transparent);
  color: var(--c-positive);
}

.receipt__side.is-sell {
  background: color-mix(in srgb, var(--c-negative) 16%, transparent);
  color: var(--c-negative);
}

.receipt__rows {
  margin: 0;
}

.receipt__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.26rem 0;
  border-top: 1px solid var(--border-subtle);
}

.receipt__row:first-child {
  border-top: 0;
}

.receipt__row dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.receipt__row dd {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.receipt__unit {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 500;
}

.receipt__timing {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.05rem;
}

.receipt__fill {
  font-weight: 600;
}

.receipt__fill.is-positive {
  color: var(--c-positive);
}

.receipt__fill.is-warning {
  color: var(--c-warning);
}

.receipt__fill.is-negative {
  color: var(--c-negative);
}

.receipt__fill.is-neutral {
  color: var(--c-text-soft);
}

.receipt__fill-detail {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 400;
  line-height: 1.35;
}

.is-cost {
  color: var(--c-warning);
}

.is-gain {
  color: var(--c-positive);
}

.receipt__empty {
  margin: 0.35rem 0 0.1rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.receipt__note {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin: 0.4rem 0 0;
  padding-top: 0.35rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.receipt__note.is-warning {
  color: var(--c-warning);
}

.receipt__exact {
  margin-top: 0.35rem;
  border-top: 1px solid var(--border-subtle);
  padding-top: 0.3rem;
}

.receipt__exact summary {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.receipt__exact summary:hover {
  color: var(--c-text-soft);
}

.receipt__exact dl {
  display: flex;
  gap: 1rem;
  margin: 0.3rem 0 0;
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.receipt__exact dt {
  color: var(--c-text-faint);
}

.receipt__exact dd {
  margin: 0;
  color: var(--c-text-soft);
  font-weight: 600;
}

.receipt__exact p {
  margin: 0.3rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>
