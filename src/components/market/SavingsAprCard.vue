<template>
  <q-card flat bordered class="home-card home-panel savings-apr-card">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">
          <q-icon name="savings" size="14px" aria-hidden="true" />
          {{ $t('savingsAprCard.eyebrow') }}
        </div>
        <h3 class="home-panel__title">{{ $t('healthPage.hbdSavingsApr') }}</h3>
      </div>
      <q-badge :color="apr === null ? 'grey' : apr > 0 ? 'green' : 'orange'" text-color="black">
        {{ apr === null ? $t('savingsAprCard.loading') : $t('savingsAprCard.paidMonthly') }}
      </q-badge>
    </q-card-section>

    <div class="savings-apr__body">
      <div class="savings-apr__rate">
        <span class="savings-apr__number">{{ aprLabel }}</span>
        <span class="savings-apr__unit">APR</span>
      </div>
      <p class="savings-apr__intro">
        {{ $t('savingsAprCard.intro') }}
      </p>

      <div class="savings-apr__planner">
        <label class="savings-apr__label" for="savings-apr-hypothetical">{{ $t('savingsAprCard.hypotheticalLabel') }}</label>
        <div class="savings-apr__input-row">
          <input
            id="savings-apr-hypothetical"
            v-model="hypothetical"
            class="savings-apr__input"
            type="number"
            inputmode="decimal"
            min="0"
            step="0.001"
            :placeholder="$t('savingsAprCard.placeholder')"
            aria-describedby="savings-apr-mode"
          >
          <button
            v-if="hypothetical !== ''"
            type="button"
            class="savings-apr__reset"
            @click="hypothetical = ''"
          >
            {{ $t('moderationPage.resetTitle') }}
          </button>
        </div>
        <div class="savings-apr__chips" role="group" :aria-label="$t('savingsAprCard.scenarioAria')">
          <button
            v-for="amount in scenarios"
            :key="amount"
            type="button"
            class="savings-apr__chip"
            :class="{ 'savings-apr__chip--active': plan.mode === 'custom' && plan.balance === amount }"
            :aria-pressed="plan.mode === 'custom' && plan.balance === amount ? 'true' : 'false'"
            @click="hypothetical = String(amount)"
          >
            {{ formatAmount(amount, 0) }} HBD
          </button>
        </div>
        <p id="savings-apr-mode" class="savings-apr__mode" :class="'savings-apr__mode--' + plan.mode">
          {{ modeLabel }}
        </p>
      </div>

      <dl class="savings-apr__list">
        <div class="savings-apr__row">
          <dt>{{ $t('savingsAprCard.earns', { balance: balanceLabel }) }}</dt>
          <dd>{{ formatAmount(projection.annual) }} {{ $t('savingsAprCard.hbdPerYear') }}</dd>
        </div>
        <div class="savings-apr__row">
          <dt>{{ $t('savingsAprCard.monthlyEstimate') }}</dt>
          <dd>{{ formatAmount(projection.monthly) }} HBD</dd>
        </div>
      </dl>
      <p class="savings-apr__disclaimer">
        {{ $t('savingsAprCard.disclaimer') }}
      </p>
    </div>

    <q-card-section class="home-panel__footer">
      <span>{{ $t('savingsAprCard.footerNote') }}</span>
      <router-link to="/hbd">{{ $t('savingsAprCard.learnMore') }}</router-link>
    </q-card-section>
  </q-card>
</template>

<script>
import {
  formatAmount,
  SAVINGS_PLANNER_SCENARIOS,
  savingsPlanner
} from 'src/services/market/market'
import { t } from 'src/i18n'

export default {
  name: 'SavingsAprCard',
  props: {
    apr: { type: Number, default: null },
    balance: { type: Number, default: null },
    signedIn: { type: Boolean, default: false }
  },
  data () {
    return {
      hypothetical: '',
      scenarios: SAVINGS_PLANNER_SCENARIOS
    }
  },
  computed: {
    aprLabel () {
      return this.apr === null ? '—' : this.apr.toFixed(2) + '%'
    },
    plan () {
      return savingsPlanner({
        apr: this.apr,
        ownedBalance: this.balance,
        signedIn: this.signedIn,
        hypothetical: this.hypothetical
      })
    },
    projection () {
      return this.plan.projection
    },
    balanceLabel () {
      const value = this.plan.balance
      const digits = value % 1 === 0 ? 0 : 2
      return formatAmount(value, digits) + ' HBD'
    },
    modeLabel () {
      if (this.plan.mode === 'account') {
        return t('savingsAprCard.modeAccount', { balance: formatAmount(this.plan.balance, 2) })
      }
      if (this.plan.mode === 'custom') {
        return t('savingsAprCard.modeCustom', { balance: formatAmount(this.plan.balance, 2) })
      }
      return t('savingsAprCard.modeExample')
    }
  },
  methods: {
    formatAmount
  }
}
</script>

<style scoped>
.savings-apr__body {
  padding: 0.8rem 1rem 0.7rem;
}

.savings-apr__rate {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
}

.savings-apr__number {
  color: var(--c-positive);
  font-size: var(--fs-3xl);
  font-weight: 600;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.savings-apr__unit {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
}

.savings-apr__intro {
  margin: 0.4rem 0 0.55rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.savings-apr__planner {
  margin: 0.5rem 0 0.6rem;
  padding: 0.55rem 0;
  border-top: 1px solid var(--border-subtle);
}

.savings-apr__label {
  display: block;
  margin-bottom: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.savings-apr__input-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.savings-apr__input {
  flex: 1;
  min-width: 0;
  padding: 0.35rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  background: var(--c-surface);
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.savings-apr__reset {
  padding: 0.35rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  background: transparent;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.savings-apr__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: 0.4rem;
}

.savings-apr__chip {
  padding: 0.2rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  background: transparent;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.savings-apr__chip--active {
  border-color: var(--c-primary);
  color: var(--c-primary);
}

.savings-apr__mode {
  margin: 0.4rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.savings-apr__mode--illustrative {
  color: var(--c-text-faint);
}

.savings-apr__disclaimer {
  margin: 0.35rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.savings-apr__list {
  margin: 0;
}

.savings-apr__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.4rem 0;
  border-top: 1px solid var(--border-subtle);
}

.savings-apr__row dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.savings-apr__row dd {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>
