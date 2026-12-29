<template>
  <q-page class="hbd-page">
    <div class="hbd-shell">
      <page-header
        eyebrow="Stablecoin"
        title="Hive Backed Dollars"
        :live="!loading && propsReady"
        intro="HBD is Hive's dollar-pegged asset. Track the 20% soft limit, the 30% haircut cutoff, redemption value, print rate and savings yield."
      >
        <template #actions>
          <q-btn no-caps outline color="primary" icon="show_chart" label="Markets" to="/markets#hbd-tools" />
          <q-btn no-caps outline color="primary" icon="swap_horiz" label="HBD stabilizer" to="/hbdstabilizer" />
          <q-btn flat round dense icon="refresh" aria-label="Refresh HBD data" title="Refresh HBD data" :loading="loading" @click="load({ force: true })" />
        </template>
      </page-header>

      <empty-state
        v-if="loadError && !propsReady && !loading"
        icon="error_outline"
        title="HBD data unavailable"
        :message="loadError"
        action-label="Retry"
        action-icon="refresh"
        @action="load({ force: true })"
      />

      <skeleton v-else-if="showLoadingSkeleton" :rows="5" label="Loading HBD data" />

      <template v-else>
        <div v-if="loadError && !loading" class="hbd-warning" role="status">
          <q-icon name="warning" size="15px" aria-hidden="true" />
          {{ loadError }}
          <q-btn flat dense no-caps color="primary" label="Retry" @click="load({ force: true })" />
        </div>

        <section
          class="hbd-state"
          :class="'is-' + condition.state.key"
          aria-labelledby="hbd-state-title"
        >
          <div class="hbd-state__icon" aria-hidden="true">
            <q-icon :name="stateIcon" size="26px" />
          </div>
          <div class="hbd-state__body">
            <div class="hbd-state__eyebrow">{{ stateEyebrow }}</div>
            <h2 id="hbd-state-title" class="hbd-state__title">{{ stateTitle }}</h2>
            <p class="hbd-state__copy">{{ stateCopy }}</p>
            <div class="hbd-state__facts">
              <span class="hbd-state__fact"><strong>{{ redemptionHiveLabel }}</strong> HIVE per HBD</span>
              <span v-if="redemptionValueUsd !== null" class="hbd-state__fact"><strong>{{ redemptionValueLabel }}</strong> HIVE value</span>
              <span class="hbd-state__fact"><strong>{{ marketRatioLabel }}</strong> debt ratio</span>
              <span class="hbd-state__fact"><strong>{{ printRateLabel }}</strong> print rate</span>
            </div>
          </div>
          <div class="hbd-state__actions">
            <q-btn no-caps unelevated color="primary" icon="local_fire_department" label="HBD stabilizer" to="/hbdstabilizer" />
            <q-btn flat no-caps class="hbd-state__secondary" label="How it works" @click="scrollToConditions" />
          </div>
        </section>

        <q-card flat bordered class="home-card home-panel hbd-gauge-card" id="hbd-conditions">
          <q-card-section class="home-panel__head">
            <div>
              <div class="home-eyebrow">Debt ratio</div>
              <h2 class="home-panel__title">Distance to the haircut</h2>
            </div>
            <q-badge :color="condition.state.color" text-color="black">{{ condition.state.label }}</q-badge>
          </q-card-section>
          <div class="hbd-gauge">
            <div class="hbd-gauge__track" role="img" :aria-label="gaugeAriaLabel">
              <span class="hbd-gauge__zone is-normal" :style="{ width: softGaugePercent + '%' }"></span>
              <span class="hbd-gauge__zone is-warning" :style="{ width: (hardGaugePercent - softGaugePercent) + '%' }"></span>
              <span class="hbd-gauge__zone is-danger" :style="{ width: (100 - hardGaugePercent) + '%' }"></span>
              <span v-if="marketGaugePercent !== null" class="hbd-gauge__marker is-market" :style="{ left: marketGaugePercent + '%' }" aria-hidden="true"></span>
              <span v-if="chainGaugePercent !== null" class="hbd-gauge__marker is-chain" :style="{ left: chainGaugePercent + '%' }" aria-hidden="true"></span>
            </div>
            <div class="hbd-gauge__legend">
              <span><i class="is-normal"></i>Below {{ softLimit }}%: normal</span>
              <span><i class="is-warning"></i>{{ softLimit }}–{{ hardLimit }}%: printing halted</span>
              <span><i class="is-danger"></i>{{ hardLimit }}%+: haircut</span>
            </div>
            <div class="hbd-gauge__markers">
              <span><i class="is-market"></i>Market debt {{ marketRatioLabel }}</span>
              <span v-if="chainRatio !== null"><i class="is-chain"></i>Chain-capped {{ chainRatioLabel }}</span>
            </div>
            <p class="hbd-gauge__note">
              The market marker uses the uncorrected witness median. The chain marker is the ratio
              after the haircut correction and sits at the {{ hardLimit }}% cutoff while the haircut is active.
            </p>
          </div>
        </q-card>

        <div class="ui-stat-grid hbd-stat-grid">
          <stat-card
            label="1 HBD redeems for"
            :value="redemptionHiveLabel"
            unit="HIVE"
            icon="swap_horiz"
            :status-label="redemptionStatusLabel"
            :status-color="redemptionStatusColor"
            :hint="redemptionHint"
          />
          <stat-card
            label="HBD debt ratio"
            :value="marketRatioLabel"
            icon="account_balance"
            :status-label="condition.state.label"
            :status-color="condition.state.color"
            :progress="debtProgress"
            :aria-label="'HBD debt ratio ' + marketRatioLabel + ' at the witness median'"
            :hint="'Witness median · chain cap ' + chainRatioLabel + ' · hard limit ' + hardLimit + '%'"
          />
          <stat-card
            label="Print rate"
            :value="printRateLabel"
            icon="print"
            :status-label="printStatusLabel"
            :status-color="printStatusColor"
            :hint="printHint"
          />
          <stat-card
            label="HBD savings APR"
            :value="hbdAprLabel"
            icon="savings"
            :status-label="hbdApr === null ? 'Unavailable' : 'Paid in HBD'"
            :status-color="hbdApr === null ? 'grey' : 'green'"
            :hint="savingsAmountLabel + ' earns ' + formatAmount(projection.annual, 2) + ' HBD/year'"
          />
          <stat-card
            label="HBD supply"
            :value="formatCompactNumber(condition.debt.totalHbd, 2)"
            unit="HBD"
            icon="toll"
            :hint="'Debt-bearing ' + formatCompactNumber(condition.debt.debtHbd, 2) + ' · treasury excluded ' + formatCompactNumber(condition.debt.treasuryHbd, 2)"
          />
          <stat-card
            label="External HBD price"
            :value="externalHbdLabel"
            icon="public"
            :status-label="externalHbdStatus"
            :status-color="externalHbdColor"
            :hint="externalHint"
          />
        </div>

        <div class="hbd-grid">
          <q-card flat bordered class="home-card home-panel">
            <q-card-section class="home-panel__head">
              <div>
                <div class="home-eyebrow">Redemption</div>
                <h2 class="home-panel__title">Haircut conditions</h2>
              </div>
              <q-badge :color="condition.state.color" text-color="black">{{ condition.state.label }}</q-badge>
            </q-card-section>
            <div class="hbd-copy">
              <p>{{ conditionsIntro }}</p>
              <dl class="hbd-facts">
                <div class="hbd-facts__row">
                  <dt>Witness median (uncorrected)</dt>
                  <dd>{{ witnessMedianLabel }}</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>Haircut cutoff ({{ hardLimit }}%)</dt>
                  <dd>{{ cutoffLabel }}</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>Gap to cutoff</dt>
                  <dd :class="{ 'is-warn': condition.haircutActive }">{{ gapToCutoffLabel }}</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>Chain median (corrected)</dt>
                  <dd>{{ chainMedianLabel }}</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>Chain correction</dt>
                  <dd :class="{ 'is-warn': condition.haircutActive }">{{ correctionLabel }}</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>Debt-bearing HBD</dt>
                  <dd>{{ formatCompactNumber(condition.debt.debtHbd, 2) }} HBD</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>HIVE value at witness median</dt>
                  <dd>{{ formatCompactNumber(condition.debt.hiveAsHbdAtWitness, 2) }} HBD</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>Total HBD supply</dt>
                  <dd>{{ formatCompactNumber(condition.debt.totalHbd, 2) }} HBD</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>Internal HIVE price</dt>
                  <dd>{{ internalHiveLabel }} HBD</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>Internal HBD value</dt>
                  <dd>{{ internalHbdLabel }}</dd>
                </div>
              </dl>
              <p class="hbd-note">
                <q-icon name="info" size="14px" aria-hidden="true" />
                Debt ratio = debt-bearing HBD / (debt-bearing HBD + HIVE supply × median). The
                @hive.fund treasury ({{ formatCompactNumber(condition.debt.treasuryHbd, 2) }} HBD) is excluded.
                Internal HBD is valued at {{ internalHbdReference }}.
              </p>
            </div>
            <q-card-section class="home-panel__footer">
              <span>Witness median vs chain-corrected median</span>
              <router-link to="/hbdstabilizer">HBD stabilizer</router-link>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="home-card home-panel">
            <q-card-section class="home-panel__head">
              <div>
                <div class="home-eyebrow">Impact</div>
                <h2 class="home-panel__title">What this means</h2>
              </div>
            </q-card-section>
            <div class="hbd-copy">
              <ul class="hbd-impact">
                <li v-for="item in impactItems" :key="item.title">
                  <q-icon :name="item.icon" size="18px" aria-hidden="true" />
                  <div>
                    <strong>{{ item.title }}</strong>
                    <span>{{ item.body }}</span>
                  </div>
                </li>
              </ul>
            </div>
            <q-card-section class="home-panel__footer">
              <span>HBD peg · debt ratio · savings</span>
              <router-link to="/markets#hbd-tools">Conversion calculator</router-link>
            </q-card-section>
          </q-card>
        </div>

        <div class="hbd-grid">
          <q-card flat bordered class="home-card home-panel">
            <q-card-section class="home-panel__head">
              <div>
                <div class="home-eyebrow">Yield</div>
                <h2 class="home-panel__title">HBD savings</h2>
              </div>
              <q-badge :color="hbdApr === null ? 'orange' : 'green'" text-color="black">{{ hbdApr === null ? 'No yield' : 'Paid in HBD' }}</q-badge>
            </q-card-section>
            <div class="hbd-copy">
              <div class="hbd-apr">{{ hbdAprLabel }} <span>APR</span></div>
              <p>
                The savings rate is set by witness consensus and paid in HBD from the HBD interest
                pool. Savings stays denominated in HBD with a three-day withdrawal window.
              </p>
              <div class="hbd-planner">
                <label class="hbd-planner__label" for="hbd-savings-hypothetical">Hypothetical savings balance (HBD)</label>
                <div class="hbd-planner__row">
                  <input
                    id="hbd-savings-hypothetical"
                    v-model="savingsHypothetical"
                    class="hbd-planner__input"
                    type="number"
                    inputmode="decimal"
                    min="0"
                    step="0.001"
                    placeholder="e.g. 1000"
                    aria-describedby="hbd-savings-mode"
                  >
                  <button
                    v-if="savingsHypothetical !== ''"
                    type="button"
                    class="hbd-planner__reset"
                    @click="savingsHypothetical = ''"
                  >
                    Reset
                  </button>
                </div>
                <div class="hbd-planner__chips" role="group" aria-label="Scenario amounts">
                  <button
                    v-for="amount in savingsScenarios"
                    :key="amount"
                    type="button"
                    class="hbd-planner__chip"
                    :class="{ 'hbd-planner__chip--active': savingsPlan.mode === 'custom' && savingsPlan.balance === amount }"
                    :aria-pressed="savingsPlan.mode === 'custom' && savingsPlan.balance === amount ? 'true' : 'false'"
                    @click="savingsHypothetical = String(amount)"
                  >
                    {{ formatAmount(amount, 0) }} HBD
                  </button>
                </div>
                <p id="hbd-savings-mode" class="hbd-planner__mode" :class="'hbd-planner__mode--' + savingsPlan.mode">
                  {{ savingsModeLabel }}
                </p>
              </div>
              <dl class="hbd-facts">
                <div class="hbd-facts__row">
                  <dt>{{ savingsAmountLabel }} earns</dt>
                  <dd>{{ formatAmount(projection.annual, 2) }} HBD / year</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>Monthly estimate</dt>
                  <dd>{{ formatAmount(projection.monthly, 2) }} HBD</dd>
                </div>
                <div v-if="savingsValueUsd !== null" class="hbd-facts__row">
                  <dt>Market value of interest</dt>
                  <dd>{{ savingsValueLabel }}</dd>
                </div>
              </dl>
              <p v-if="condition.state.key === 'haircut'" class="hbd-note hbd-note--warn">
                <q-icon name="warning" size="14px" aria-hidden="true" />
                Interest is paid in HBD. In haircut mode, {{ savingsAmountLabel }} is worth about
                {{ savingsPrincipalValueLabel }} on the external market, not {{ formatMoney(savingsAmount) }}.
              </p>
              <p class="hbd-planner__disclaimer">
                Simple projection: balance × APR, before compounding or future rate changes.
              </p>
              <router-link :to="walletLink" class="hbd-link">Open wallet savings</router-link>
            </div>
            <q-card-section class="home-panel__footer">
              <span>Interest is applied to HBD savings balances</span>
              <router-link to="/markets#hbd-tools">APR tools</router-link>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="home-card home-panel">
            <q-card-section class="home-panel__head">
              <div>
                <div class="home-eyebrow">Get HBD</div>
                <h2 class="home-panel__title">Where to acquire HBD</h2>
              </div>
            </q-card-section>
            <div class="hbd-get-grid">
              <div class="hbd-get-item">
                <h3>Earn it</h3>
                <p v-if="printRate === 0">
                  Post rewards are paid in HIVE while HBD printing is halted. HBD printing resumes
                  when the debt ratio falls back below the soft limit.
                </p>
                <p v-else>
                  Publish original content and receive HBD as part of your post rewards.
                </p>
                <router-link to="/created">Browse posts</router-link>
              </div>
              <div class="hbd-get-item">
                <h3>Trade on-chain</h3>
                <p v-if="condition.state.key === 'haircut'">
                  Conversions use the corrected median, so 1 HBD returns {{ redemptionHiveLabel }} HIVE
                  — not $1.00 of HIVE.
                </p>
                <p v-else>
                  Use the internal market or convert HIVE and HBD from your wallet.
                </p>
                <router-link to="/market">Internal market</router-link>
                <router-link :to="walletLink">Wallet conversions</router-link>
                <router-link to="/markets#hbd-tools">Conversion calculator</router-link>
              </div>
            </div>
            <q-card-section class="home-panel__footer">
              <span>Witness median · chain median · savings APR · external quote</span>
              <span v-if="updatedLabel">{{ updatedLabel }}</span>
            </q-card-section>
          </q-card>
        </div>
      </template>
    </div>
  </q-page>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import VueTimers from 'src/mixins/timers.js'
import PageHeader from 'components/ui/PageHeader.vue'
import StatCard from 'components/ui/StatCard.vue'
import EmptyState from 'components/ui/EmptyState.vue'
import Skeleton from 'components/ui/Skeleton.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { fetchAccount, fetchFeedHistory, fetchMedianHistoryPrice, fetchTicker } from 'src/services/chain/chainData'
import { formatCompactNumber, formatMoney } from 'src/services/home/home'
import {
  formatAmount,
  formatSignedPercent,
  parseAssetAmount,
  SAVINGS_PLANNER_SCENARIOS,
  savingsApr,
  savingsPlanner
} from 'src/services/market/market'
import { getHivePricesSnapshot } from 'src/services/prices'
import { hbdCondition } from 'src/services/hbdPeg'

const GAUGE_MAX_PERCENT = 50

export default {
  name: 'HbdPage',
  components: { PageHeader, StatCard, EmptyState, Skeleton },
  mixins: [VueTimers],
  timers: {
    refreshHbd: { time: 60000, autostart: true, repeat: true, immediate: true }
  },
  data () {
    return {
      feed: null,
      medianHistory: null,
      ticker: null,
      fund: null,
      external: null,
      loading: true,
      loadError: '',
      lastUpdated: null,
      account: null,
      savingsHypothetical: '',
      savingsScenarios: SAVINGS_PLANNER_SCENARIOS
    }
  },
  computed: {
    globalProps () {
      return this.$hiveStore.globalProps
    },
    propsReady () {
      const props = this.globalProps
      return Boolean(props && props.current_supply && props.current_hbd_supply && props.hbd_interest_rate !== undefined)
    },
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    treasuryHbd () {
      return this.fund?.hbd_balance || 0
    },
    condition () {
      return hbdCondition({
        feed: this.feed,
        median: this.medianHistory,
        globalProps: this.globalProps,
        treasuryHbd: this.treasuryHbd,
        externalHiveUsd: this.external?.hiveUsd,
        externalHbdUsd: this.external?.hbdUsd
      })
    },
    showLoadingSkeleton () {
      return this.loading && !(this.propsReady && this.condition.feedAvailable)
    },
    softLimit () {
      return this.condition.debt.softLimit
    },
    hardLimit () {
      return this.condition.debt.hardLimit
    },
    marketRatio () {
      return this.condition.debt.marketRatio
    },
    chainRatio () {
      return this.condition.debt.chainRatio
    },
    marketRatioLabel () {
      return this.marketRatio === null ? '—' : this.marketRatio.toFixed(2) + '%'
    },
    chainRatioLabel () {
      return this.chainRatio === null ? '—' : this.chainRatio.toFixed(2) + '%'
    },
    witnessMedianLabel () {
      return this.condition.witnessMedianLabel
    },
    chainMedianLabel () {
      return this.condition.chainMedianLabel
    },
    cutoffLabel () {
      return this.condition.cutoffLabel
    },
    gapToCutoffLabel () {
      if (this.condition.witnessMedian === null || this.condition.cutoffPrice === null) return '—'
      const gap = (this.condition.witnessMedian / this.condition.cutoffPrice - 1) * 100
      return formatSignedPercent(gap, 2)
    },
    correctionLabel () {
      if (this.condition.correctionPercent === null) return '—'
      return formatSignedPercent(this.condition.correctionPercent, 2)
    },
    distanceToHardLabel () {
      if (this.marketRatio === null) return '—'
      return Math.max(0, this.hardLimit - this.marketRatio).toFixed(2) + ' pts'
    },
    redemptionHive () {
      return this.condition.redemption.hivePerHbd
    },
    redemptionHiveLabel () {
      return this.redemptionHive === null ? '—' : formatAmount(this.redemptionHive, 2)
    },
    witnessHivePerHbdLabel () {
      return this.condition.witnessMedian === null ? '—' : formatAmount(1 / this.condition.witnessMedian, 2)
    },
    redemptionValueUsd () {
      return this.condition.redemption.valueUsd
    },
    redemptionValueLabel () {
      return this.redemptionValueUsd === null ? '—' : formatMoney(this.redemptionValueUsd)
    },
    redemptionDiscount () {
      return this.condition.redemption.discountPercent
    },
    redemptionStatusLabel () {
      if (this.condition.state.key === 'unknown') return 'Unavailable'
      if (this.redemptionValueUsd === null) return this.condition.haircutActive ? 'Haircut' : 'At median'
      if (Math.abs(this.redemptionDiscount) < 0.1) return 'At $1.00'
      return formatSignedPercent(-this.redemptionDiscount, 1) + ' vs $1'
    },
    redemptionStatusColor () {
      if (this.redemptionValueUsd === null) return 'grey'
      if (this.redemptionDiscount > 2) return 'negative'
      if (this.redemptionDiscount > 0.25) return 'orange'
      return 'green'
    },
    redemptionHint () {
      if (this.condition.state.key === 'unknown') return 'Waiting for the witness median and debt data.'
      if (this.condition.haircutActive) {
        return 'Chain uses the corrected median. The uncorrected median would imply ' + this.witnessHivePerHbdLabel + ' HIVE.'
      }
      return 'At the 3.5-day witness median.'
    },
    printRate () {
      return this.condition.printRate
    },
    printRateLabel () {
      return this.condition.printRateLabel
    },
    printStatusLabel () {
      if (this.printRate === null) return 'Unavailable'
      if (this.printRate <= 0) return 'Halted'
      if (this.printRate >= 100) return 'Full'
      return 'Reduced'
    },
    printStatusColor () {
      if (this.printRate === null) return 'grey'
      if (this.printRate <= 0) return 'orange'
      if (this.printRate >= 100) return 'green'
      return 'orange'
    },
    printHint () {
      if (this.printRate === null) return 'Chain print rate unavailable'
      if (this.printRate <= 0) return 'Post rewards are paid in HIVE; no new HBD is printed'
      return 'Share of HBD rewards the chain is printing'
    },
    hbdApr () {
      return savingsApr(this.globalProps)
    },
    hbdAprLabel () {
      return this.hbdApr === null ? '—' : this.hbdApr.toFixed(2) + '%'
    },
    savingsAccount () {
      const username = this.loggedInUser
      if (!username) return null
      return this.$hiveStore.accounts[username] || this.account || null
    },
    savingsOwnedBalance () {
      const raw = this.savingsAccount?.savings_hbd_balance
      if (raw === undefined || raw === null || raw === '') return null
      return parseAssetAmount(raw)
    },
    savingsPlan () {
      return savingsPlanner({
        apr: this.hbdApr,
        ownedBalance: this.savingsOwnedBalance,
        signedIn: Boolean(this.loggedInUser),
        hypothetical: this.savingsHypothetical
      })
    },
    savingsAmount () {
      return this.savingsPlan.balance
    },
    savingsAmountLabel () {
      const digits = this.savingsAmount % 1 === 0 ? 0 : 2
      return formatAmount(this.savingsAmount, digits) + ' HBD'
    },
    savingsModeLabel () {
      if (this.savingsPlan.mode === 'account') {
        return 'Using your HBD savings balance: ' + formatAmount(this.savingsAmount, 2) + ' HBD'
      }
      if (this.savingsPlan.mode === 'custom') {
        return 'Hypothetical scenario: ' + formatAmount(this.savingsAmount, 2) + ' HBD (not your balance)'
      }
      return 'Illustrative example (1,000 HBD) — sign in to project your real savings balance'
    },
    projection () {
      return this.savingsPlan.projection
    },
    savingsPrincipalValueUsd () {
      return this.external?.hbdUsd ? this.savingsAmount * this.external.hbdUsd : null
    },
    savingsPrincipalValueLabel () {
      return this.savingsPrincipalValueUsd === null ? '—' : formatMoney(this.savingsPrincipalValueUsd)
    },
    savingsValueUsd () {
      return this.external?.hbdUsd && this.projection.annual !== null
        ? this.projection.annual * this.external.hbdUsd
        : null
    },
    savingsValueLabel () {
      return this.savingsValueUsd === null ? '—' : formatMoney(this.savingsValueUsd)
    },
    internalHiveUsd () {
      const latest = Number(this.ticker?.latest)
      return Number.isFinite(latest) && latest > 0 ? latest : null
    },
    internalHiveLabel () {
      return this.internalHiveUsd === null ? '—' : formatAmount(this.internalHiveUsd, 4)
    },
    internalHbdReference () {
      return this.external?.hiveUsd ? 'the external HIVE price' : 'the witness median'
    },
    internalHbdUsd () {
      const reference = this.external?.hiveUsd || this.condition.witnessMedian
      return this.internalHiveUsd && reference ? reference / this.internalHiveUsd : null
    },
    internalHbdLabel () {
      return this.internalHbdUsd === null ? '—' : formatMoney(this.internalHbdUsd)
    },
    externalHiveLabel () {
      return this.external?.hiveUsd ? formatMoney(this.external.hiveUsd) : '—'
    },
    externalHbdLabel () {
      return this.external?.hbdUsd ? formatMoney(this.external.hbdUsd) : '—'
    },
    externalHbdStatus () {
      if (!this.external?.hbdUsd) return 'Unavailable'
      return formatSignedPercent((this.external.hbdUsd - 1) * 100, 1) + ' vs $1'
    },
    externalHbdColor () {
      if (!this.external?.hbdUsd) return 'grey'
      const premium = (this.external.hbdUsd - 1) * 100
      if (premium < -2) return 'negative'
      if (premium < -0.25) return 'orange'
      return 'green'
    },
    externalHint () {
      return this.external
        ? 'CoinGecko · HIVE ' + this.externalHiveLabel
        : 'External quote unavailable; chain medians are shown.'
    },
    debtProgress () {
      if (this.marketRatio === null) return null
      return Math.min(1, Math.max(0, this.marketRatio / GAUGE_MAX_PERCENT))
    },
    softGaugePercent () {
      return (this.softLimit / GAUGE_MAX_PERCENT) * 100
    },
    hardGaugePercent () {
      return (this.hardLimit / GAUGE_MAX_PERCENT) * 100
    },
    marketGaugePercent () {
      return this.gaugePercent(this.marketRatio)
    },
    chainGaugePercent () {
      return this.gaugePercent(this.chainRatio)
    },
    gaugeAriaLabel () {
      return 'HBD debt ratio ' + this.marketRatioLabel + ' at the witness median, chain-capped at ' +
        this.chainRatioLabel + '. Printing stops at ' + this.softLimit + '% and the haircut activates at ' +
        this.hardLimit + '%.'
    },
    stateEyebrow () {
      switch (this.condition.state.key) {
        case 'haircut':
          return 'Protection active'
        case 'printing-halted':
        case 'printing-reduced':
          return 'Debt pressure'
        case 'normal':
          return 'Normal conditions'
        default:
          return 'Status unavailable'
      }
    },
    stateTitle () {
      switch (this.condition.state.key) {
        case 'haircut':
          return 'HBD haircut is active'
        case 'printing-halted':
          return 'HBD printing is halted'
        case 'printing-reduced':
          return 'HBD printing is reduced'
        case 'normal':
          return 'Haircut rule is inactive'
        default:
          return 'Haircut status unavailable'
      }
    },
    stateIcon () {
      switch (this.condition.state.key) {
        case 'haircut':
          return 'content_cut'
        case 'printing-halted':
          return 'pause_circle'
        case 'printing-reduced':
          return 'slow_motion_video'
        case 'normal':
          return 'check_circle'
        default:
          return 'help_outline'
      }
    },
    stateCopy () {
      const printing = this.printRate === null
        ? 'the chain print rate is unavailable'
        : 'HBD printing is at ' + this.printRateLabel
      switch (this.condition.state.key) {
        case 'haircut':
          return 'The witness median (' + this.witnessMedianLabel + ') is below the ' + this.hardLimit +
            '% haircut cutoff (' + this.cutoffLabel + '). The chain is using the corrected median, so ' +
            '1 HBD redeems for ' + this.redemptionHiveLabel + ' HIVE instead of $1.00 of HIVE. ' +
            'New HBD printing is halted.'
        case 'printing-halted':
          return 'The debt ratio is ' + this.marketRatioLabel + ' at the witness median — above the ' +
            this.softLimit + '% soft limit — so post rewards are paid in HIVE instead of HBD. The ' +
            this.hardLimit + '% haircut cutoff is ' + this.distanceToHardLabel + ' away; conversions ' +
            'still use the full witness median.'
        case 'printing-reduced':
          return 'The debt ratio is ' + this.marketRatioLabel + ', so the chain is printing HBD at ' +
            this.printRateLabel + ' of the normal rate. The ' + this.hardLimit + '% haircut cutoff is ' +
            this.distanceToHardLabel + ' away.'
        case 'normal':
          return 'The witness median (' + this.witnessMedianLabel + ') is above the ' + this.hardLimit +
            '% haircut cutoff. 1 HBD redeems for $1.00 of HIVE at the 3.5-day median, and ' +
            printing + '.'
        default:
          return 'The witness median or debt data did not load, so the haircut state cannot be verified. ' +
            'Refresh to try again.'
      }
    },
    conditionsIntro () {
      switch (this.condition.state.key) {
        case 'haircut':
          return 'The uncorrected witness median is at or below the ' + this.hardLimit +
            '% cutoff, so the chain is using the corrected median for conversions. Both prices are shown below.'
        case 'printing-halted':
          return 'The debt ratio is above the ' + this.softLimit + '% soft limit, so new HBD printing is halted. ' +
            'The ' + this.hardLimit + '% haircut cutoff is still ' + this.distanceToHardLabel + ' away.'
        case 'printing-reduced':
          return 'The debt ratio is above the ' + this.softLimit + '% soft limit, so HBD printing is reduced. ' +
            'The ' + this.hardLimit + '% haircut cutoff is ' + this.distanceToHardLabel + ' away.'
        case 'normal':
          return 'The debt ratio is below both limits. Conversions use the full 3.5-day witness median.'
        default:
          return 'The witness median or debt data did not load. This page does not claim normal conditions ' +
            'until it can verify the ' + this.hardLimit + '% cutoff.'
      }
    },
    impactItems () {
      const key = this.condition.state.key
      if (key === 'haircut') {
        return [
          {
            icon: 'swap_horiz',
            title: 'Conversions return less HIVE',
            body: '1 HBD redeems for ' + this.redemptionHiveLabel + ' HIVE at the corrected median. ' +
              'The uncorrected witness median would imply ' + this.witnessHivePerHbdLabel + ' HIVE.'
          },
          {
            icon: 'savings',
            title: 'Savings still earns HBD',
            body: this.savingsPrincipalValueUsd === null
              ? 'The ' + this.hbdAprLabel + ' APR keeps accruing in HBD, but each HBD is worth less than $1 on the market.'
              : 'The ' + this.hbdAprLabel + ' APR keeps accruing in HBD. At the external HBD price, ' + this.savingsAmountLabel + ' is worth about ' +
                this.savingsPrincipalValueLabel + ', not ' + formatMoney(this.savingsAmount) + '.'
          },
          {
            icon: 'payments',
            title: 'New HBD is not being printed',
            body: 'Post rewards are paid in HIVE while the print rate is 0%. Printing resumes when the debt ratio falls back below the soft limit.'
          },
          {
            icon: 'local_fire_department',
            title: 'The stabilizer is reducing supply',
            body: 'The HBD Stabilizer uses DAO HBD to buy and burn HBD, pushing the ratio back toward normal. Open the stabilizer to see the current proposal.'
          }
        ]
      }
      if (key === 'printing-halted' || key === 'printing-reduced') {
        return [
          {
            icon: 'payments',
            title: 'Rewards are paid in HIVE',
            body: 'HBD printing is ' + (this.printRate === 0 ? 'halted' : 'reduced') +
              ' while the debt ratio is above the soft limit.'
          },
          {
            icon: 'swap_horiz',
            title: 'Conversions still use the witness median',
            body: 'The ' + this.hardLimit + '% haircut cutoff is ' + this.distanceToHardLabel +
              ' away, so conversions are not haircut yet.'
          },
          {
            icon: 'savings',
            title: 'Savings APR is unchanged',
            body: 'HBD savings keeps earning ' + this.hbdAprLabel + ' in HBD.'
          }
        ]
      }
      if (key === 'normal') {
        return [
          {
            icon: 'check_circle',
            title: 'HBD redeems at the median',
            body: '1 HBD redeems for $1.00 of HIVE at the 3.5-day witness median (' + this.witnessMedianLabel + ').'
          },
          {
            icon: 'payments',
            title: 'HBD printing is running',
            body: 'The print rate is ' + this.printRateLabel + ', so post rewards include HBD.'
          },
          {
            icon: 'savings',
            title: 'Savings earns HBD',
            body: 'HBD savings keeps earning ' + this.hbdAprLabel + ' in HBD.'
          }
        ]
      }
      return [
        {
          icon: 'help_outline',
          title: 'State cannot be verified',
          body: 'Refresh after the witness median and debt data load. The page will not claim normal conditions without both.'
        }
      ]
    },
    walletLink () {
      return this.loggedInUser
        ? '/@' + encodeURIComponent(this.loggedInUser) + '/wallet'
        : '/market'
    },
    updatedLabel () {
      return this.lastUpdated ? dayjs.utc(this.lastUpdated).fromNow() : ''
    }
  },
  mounted () {
    setPageMeta({
      title: 'Hive Backed Dollars (HBD) — haircut, debt ratio, APR and peg',
      description: 'Track HBD debt, the 20% soft limit, the 30% haircut cutoff, redemption value in HIVE, print rate, savings APR, witness and corrected medians and the external HBD quote.',
      url: '/hbd'
    })
  },
  methods: {
    formatAmount,
    formatCompactNumber,
    formatMoney,
    positive (value) {
      const number = Number(value)
      return Number.isFinite(number) && number > 0 ? number : null
    },
    gaugePercent (value) {
      if (value === null) return null
      return Math.min(100, Math.max(0, (value / GAUGE_MAX_PERCENT) * 100))
    },
    scrollToConditions () {
      if (typeof document === 'undefined') return
      document.getElementById('hbd-conditions')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    },
    refreshHbd () {
      return this.load({ force: true })
    },
    async load ({ force = false } = {}) {
      this.account = null
      this.loading = true
      this.loadError = ''
      try {
        const accountPromise = this.loggedInUser
          ? fetchAccount(this.loggedInUser, { force })
          : Promise.resolve(null)
        const [feed, median, ticker, fund, prices, account] = await Promise.allSettled([
          fetchFeedHistory({ force }),
          fetchMedianHistoryPrice({ force }),
          fetchTicker({ force }),
          fetchAccount('hive.fund', { force }),
          getHivePricesSnapshot(),
          this.$hiveStore.getGlobalProps({ force }),
          accountPromise
        ])
        if (account.status === 'fulfilled') this.account = account.value || null
        if (feed.status === 'fulfilled') this.feed = feed.value || null
        if (median.status === 'fulfilled') this.medianHistory = median.value || null
        if (ticker.status === 'fulfilled') this.ticker = ticker.value || null
        if (fund.status === 'fulfilled') this.fund = fund.value || null

        if (prices.status === 'fulfilled' && prices.value?.source === 'coingecko') {
          this.external = {
            hiveUsd: this.positive(prices.value.value?.hive?.usd),
            hbdUsd: this.positive(prices.value.value?.hive_dollar?.usd)
          }
        } else {
          this.external = null
        }

        if (!this.propsReady) {
          this.loadError = 'The chain did not return global properties. Please retry.'
        } else if (feed.status === 'rejected' || median.status === 'rejected' || ticker.status === 'rejected') {
          this.loadError = 'Some HBD data could not be loaded. Showing the latest available values.'
        } else {
          this.loadError = ''
        }
        this.lastUpdated = Date.now()
      } catch {
        this.loadError = 'Could not load HBD data. Please retry.'
      } finally {
        this.loading = false
      }
    }
  }
}
</script>

<style scoped>
.hbd-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.hbd-shell {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.hbd-warning {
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

.hbd-state {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
  padding: 0.95rem 1rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, var(--c-surface-1));
}

.hbd-state.is-haircut {
  border-color: color-mix(in srgb, var(--c-negative) 40%, transparent);
  background: color-mix(in srgb, var(--c-negative) 8%, var(--c-surface-1));
}

.hbd-state.is-printing-halted,
.hbd-state.is-printing-reduced {
  border-color: color-mix(in srgb, var(--c-warning) 40%, transparent);
  background: color-mix(in srgb, var(--c-warning) 8%, var(--c-surface-1));
}

.hbd-state.is-normal {
  border-color: color-mix(in srgb, var(--c-positive) 32%, transparent);
  background: color-mix(in srgb, var(--c-positive) 6%, var(--c-surface-1));
}

.hbd-state__icon {
  display: grid;
  place-items: center;
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 50%;
  background: color-mix(in srgb, currentColor 12%, transparent);
  color: var(--c-text-subtle);
}

.hbd-state.is-haircut .hbd-state__icon {
  color: var(--c-negative);
}

.hbd-state.is-printing-halted .hbd-state__icon,
.hbd-state.is-printing-reduced .hbd-state__icon {
  color: var(--c-warning);
}

.hbd-state.is-normal .hbd-state__icon {
  color: var(--c-positive);
}

.hbd-state__body {
  min-width: 0;
}

.hbd-state__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.hbd-state.is-haircut .hbd-state__eyebrow {
  color: var(--c-negative);
}

.hbd-state.is-printing-halted .hbd-state__eyebrow,
.hbd-state.is-printing-reduced .hbd-state__eyebrow {
  color: var(--c-warning);
}

.hbd-state.is-normal .hbd-state__eyebrow {
  color: var(--c-positive);
}

.hbd-state__title {
  margin: 0.1rem 0 0.35rem;
  color: var(--c-text);
  font-size: var(--fs-xl);
  font-weight: 600;
  line-height: 1.2;
}

.hbd-state__copy {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.hbd-state__facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.9rem;
  margin-top: 0.6rem;
}

.hbd-state__fact {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.hbd-state__fact strong {
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}

.hbd-state__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.35rem;
}

/* The tinted banner lifts the surface above the tone --c-primary was checked
   against, so a flat primary label falls under AA here. The soft accent is the
   token the theme derives to stay legible on tinted backgrounds. */
.hbd-state__secondary {
  color: var(--c-primary-soft);
}

.ui-stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 205px), 1fr));
  align-items: stretch;
  gap: var(--space-3);
}

.hbd-stat-grid {
  margin-top: var(--space-4);
}

.hbd-gauge-card {
  scroll-margin-top: 1rem;
}

.hbd-gauge {
  padding: 0.85rem 1rem 1rem;
}

.hbd-gauge__track {
  position: relative;
  display: flex;
  height: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
}

.hbd-gauge__zone {
  height: 100%;
}

.hbd-gauge__zone.is-normal {
  background: color-mix(in srgb, var(--c-positive) 55%, transparent);
}

.hbd-gauge__zone.is-warning {
  background: color-mix(in srgb, var(--c-warning) 65%, transparent);
}

.hbd-gauge__zone.is-danger {
  background: color-mix(in srgb, var(--c-negative) 70%, transparent);
}

.hbd-gauge__marker {
  position: absolute;
  top: -4px;
  width: 2px;
  height: 20px;
  border-radius: 2px;
  background: var(--c-text);
  box-shadow: 0 0 0 2px var(--c-surface-1);
  transform: translateX(-1px);
}

.hbd-gauge__marker.is-chain {
  background: var(--c-link);
}

.hbd-gauge__legend,
.hbd-gauge__markers {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1rem;
  margin-top: 0.55rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.hbd-gauge__markers {
  margin-top: 0.4rem;
  color: var(--c-text-muted);
}

.hbd-gauge__legend i,
.hbd-gauge__markers i {
  display: inline-block;
  width: 0.55rem;
  height: 0.55rem;
  margin-right: 0.3rem;
  border-radius: 2px;
  vertical-align: middle;
  background: var(--c-text-subtle);
}

.hbd-gauge__legend i.is-normal {
  background: color-mix(in srgb, var(--c-positive) 70%, transparent);
}

.hbd-gauge__legend i.is-warning {
  background: color-mix(in srgb, var(--c-warning) 80%, transparent);
}

.hbd-gauge__legend i.is-danger {
  background: color-mix(in srgb, var(--c-negative) 85%, transparent);
}

.hbd-gauge__markers i.is-market {
  background: var(--c-text);
}

.hbd-gauge__markers i.is-chain {
  background: var(--c-link);
}

.hbd-gauge__note {
  margin: 0.55rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.hbd-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: var(--space-4);
  margin-top: var(--space-4);
}

.hbd-copy {
  padding: 0.8rem 1rem 0.8rem;
}

.hbd-copy p {
  margin: 0 0 0.65rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.hbd-copy strong {
  color: var(--c-text);
}

.hbd-apr {
  color: var(--c-positive);
  font-size: var(--fs-3xl);
  font-weight: 600;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.hbd-apr span {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  letter-spacing: 0.05em;
}

.hbd-facts {
  margin: 0;
}

.hbd-facts__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.38rem 0;
  border-top: 1px solid var(--border-subtle);
}

.hbd-facts__row dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.hbd-facts__row dd {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.hbd-facts__row dd.is-warn {
  color: var(--c-warning);
}

.hbd-note {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin: 0.7rem 0 0 !important;
  color: var(--c-text-faint) !important;
  font-size: var(--fs-2xs) !important;
}

.hbd-note--warn {
  color: var(--c-warning) !important;
}

.hbd-link {
  display: inline-block;
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.hbd-link:hover {
  text-decoration: underline;
}

.hbd-planner {
  margin: 0.5rem 0 0.7rem;
  padding: 0.6rem 0;
  border-top: 1px solid var(--border-subtle);
}

.hbd-planner__label {
  display: block;
  margin-bottom: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.hbd-planner__row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.hbd-planner__input {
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

.hbd-planner__reset {
  padding: 0.35rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  background: transparent;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.hbd-planner__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: 0.4rem;
}

.hbd-planner__chip {
  padding: 0.2rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  background: transparent;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.hbd-planner__chip--active {
  border-color: var(--c-primary);
  color: var(--c-primary);
}

.hbd-planner__mode {
  margin: 0.4rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.hbd-planner__mode--illustrative {
  color: var(--c-text-faint);
}

.hbd-planner__disclaimer {
  margin: 0.35rem 0 0.6rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.hbd-impact {
  display: grid;
  gap: 0.7rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hbd-impact li {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
}

.hbd-impact li > .q-icon {
  flex: none;
  margin-top: 0.1rem;
  color: var(--c-text-subtle);
}

.hbd-impact strong {
  display: block;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.hbd-impact span {
  display: block;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.hbd-get-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: var(--space-4);
  padding: 0.9rem 1rem 1rem;
}

.hbd-get-item h3 {
  margin: 0 0 0.25rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.hbd-get-item p {
  margin: 0 0 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.hbd-get-item a {
  display: block;
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.hbd-get-item a + a {
  margin-top: 0.25rem;
}

.hbd-get-item a:hover {
  text-decoration: underline;
}

@media (max-width: 899px) {
  .hbd-state {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .hbd-state__actions {
    grid-column: 1 / -1;
    justify-content: flex-start;
    padding-left: 3rem;
  }
}

@media (max-width: 799px) {
  .hbd-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 599px) {
  .hbd-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .hbd-state {
    padding: 0.8rem;
  }

  .hbd-state__actions {
    padding-left: 0;
  }
}
</style>
