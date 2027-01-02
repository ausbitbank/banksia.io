<template>
  <q-page class="hbd-page">
    <div class="hbd-shell">
      <page-header
        :eyebrow="$t('hbd.eyebrow')"
        :title="$t('hbd.title')"
        :live="!loading && propsReady"
        :intro="$t('hbd.intro')"
      >
        <template #actions>
          <q-btn no-caps outline color="primary" icon="show_chart" :label="$t('hbd.markets')" to="/markets#hbd-tools" />
          <q-btn no-caps outline color="primary" icon="swap_horiz" :label="$t('hbd.hbdStabilizer')" to="/hbdstabilizer" />
          <q-btn flat round dense icon="refresh" :aria-label="$t('hbd.refreshAria')" :title="$t('hbd.refreshAria')" :loading="loading" @click="load({ force: true })" />
        </template>
      </page-header>

      <empty-state
        v-if="loadError && !propsReady && !loading"
        icon="error_outline"
        :title="$t('hbd.unavailableTitle')"
        :message="loadError"
        :action-label="$t('common.retry')"
        action-icon="refresh"
        @action="load({ force: true })"
      />

      <skeleton v-else-if="showLoadingSkeleton" :rows="5" :label="$t('hbd.loadingData')" />

      <template v-else>
        <div v-if="loadError && !loading" class="hbd-warning" role="status">
          <q-icon name="warning" size="15px" aria-hidden="true" />
          {{ loadError }}
          <q-btn flat dense no-caps color="primary" :label="$t('common.retry')" @click="load({ force: true })" />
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
              <span class="hbd-state__fact"><strong>{{ redemptionHiveLabel }}</strong> {{ $t('hbd.hivePerHbd') }}</span>
              <span v-if="redemptionValueUsd !== null" class="hbd-state__fact"><strong>{{ redemptionValueLabel }}</strong> {{ $t('hbd.hiveValue') }}</span>
              <span class="hbd-state__fact"><strong>{{ marketRatioLabel }}</strong> {{ $t('hbd.debtRatio') }}</span>
              <span class="hbd-state__fact"><strong>{{ printRateLabel }}</strong> {{ $t('hbd.printRate') }}</span>
            </div>
          </div>
          <div class="hbd-state__actions">
            <q-btn no-caps unelevated color="primary" icon="local_fire_department" :label="$t('hbd.hbdStabilizer')" to="/hbdstabilizer" />
            <q-btn flat no-caps class="hbd-state__secondary" :label="$t('hbd.howItWorks')" @click="scrollToConditions" />
          </div>
        </section>

        <q-card flat bordered class="home-card home-panel hbd-gauge-card" id="hbd-conditions">
          <q-card-section class="home-panel__head">
            <div>
              <div class="home-eyebrow">{{ $t('hbd.debtRatio') }}</div>
              <h2 class="home-panel__title">{{ $t('hbd.distanceToHaircut') }}</h2>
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
              <span><i class="is-normal"></i>{{ $t('hbd.legendNormal', { limit: softLimit }) }}</span>
              <span><i class="is-warning"></i>{{ $t('hbd.legendHalted', { soft: softLimit, hard: hardLimit }) }}</span>
              <span><i class="is-danger"></i>{{ $t('hbd.legendHaircut', { hard: hardLimit }) }}</span>
            </div>
            <div class="hbd-gauge__markers">
              <span><i class="is-market"></i>{{ $t('hbd.legendMarketDebt', { ratio: marketRatioLabel }) }}</span>
              <span v-if="chainRatio !== null"><i class="is-chain"></i>{{ $t('hbd.legendChainCapped', { ratio: chainRatioLabel }) }}</span>
            </div>
            <p class="hbd-gauge__note">
              {{ $t('hbd.gaugeNote', { limit: hardLimit }) }}
            </p>
          </div>
        </q-card>

        <div class="ui-stat-grid hbd-stat-grid">
          <stat-card
            :label="$t('hbd.redeemsFor')"
            :value="redemptionHiveLabel"
            unit="HIVE"
            icon="swap_horiz"
            :status-label="redemptionStatusLabel"
            :status-color="redemptionStatusColor"
            :hint="redemptionHint"
          />
          <stat-card
            :label="$t('hbd.hbdDebtRatio')"
            :value="marketRatioLabel"
            icon="account_balance"
            :status-label="condition.state.label"
            :status-color="condition.state.color"
            :progress="debtProgress"
            :aria-label="$t('hbd.debtRatioAria', { ratio: marketRatioLabel })"
            :hint="$t('hbd.debtRatioHint', { cap: chainRatioLabel, limit: hardLimit })"
          />
          <stat-card
            :label="$t('hbd.printRate')"
            :value="printRateLabel"
            icon="print"
            :status-label="printStatusLabel"
            :status-color="printStatusColor"
            :hint="printHint"
          />
          <stat-card
            :label="$t('hbd.savingsApr')"
            :value="hbdAprLabel"
            icon="savings"
            :status-label="hbdApr === null ? $t('hbd.unavailable') : $t('hbd.paidInHbd')"
            :status-color="hbdApr === null ? 'grey' : 'green'"
            :hint="$t('hbd.savingsEarns', { amount: savingsAmountLabel, annual: formatAmount(projection.annual, 2) })"
          />
          <stat-card
            :label="$t('hbd.hbdSupply')"
            :value="formatCompactNumber(condition.debt.totalHbd, 2)"
            unit="HBD"
            icon="toll"
            :hint="$t('hbd.supplyHint', { debt: formatCompactNumber(condition.debt.debtHbd, 2), treasury: formatCompactNumber(condition.debt.treasuryHbd, 2) })"
          />
          <stat-card
            :label="$t('hbd.externalPrice')"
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
                <div class="home-eyebrow">{{ $t('hbd.redemptionEyebrow') }}</div>
                <h2 class="home-panel__title">{{ $t('hbd.haircutConditions') }}</h2>
              </div>
              <q-badge :color="condition.state.color" text-color="black">{{ condition.state.label }}</q-badge>
            </q-card-section>
            <div class="hbd-copy">
              <p>{{ conditionsIntro }}</p>
              <dl class="hbd-facts">
                <div class="hbd-facts__row">
                  <dt>{{ $t('hbd.witnessMedianUncorrected') }}</dt>
                  <dd>{{ witnessMedianLabel }}</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>{{ $t('hbd.haircutCutoff', { limit: hardLimit }) }}</dt>
                  <dd>{{ cutoffLabel }}</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>{{ $t('hbd.gapToCutoff') }}</dt>
                  <dd :class="{ 'is-warn': condition.haircutActive }">{{ gapToCutoffLabel }}</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>{{ $t('hbd.chainMedianCorrected') }}</dt>
                  <dd>{{ chainMedianLabel }}</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>{{ $t('hbd.chainCorrection') }}</dt>
                  <dd :class="{ 'is-warn': condition.haircutActive }">{{ correctionLabel }}</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>{{ $t('hbd.debtBearingHbd') }}</dt>
                  <dd>{{ formatCompactNumber(condition.debt.debtHbd, 2) }} HBD</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>{{ $t('hbd.hiveValueAtMedian') }}</dt>
                  <dd>{{ formatCompactNumber(condition.debt.hiveAsHbdAtWitness, 2) }} HBD</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>{{ $t('hbd.totalHbdSupply') }}</dt>
                  <dd>{{ formatCompactNumber(condition.debt.totalHbd, 2) }} HBD</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>{{ $t('hbd.internalHivePrice') }}</dt>
                  <dd>{{ internalHiveLabel }} HBD</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>{{ $t('hbd.internalHbdValue') }}</dt>
                  <dd>{{ internalHbdLabel }}</dd>
                </div>
              </dl>
              <p class="hbd-note">
                <q-icon name="info" size="14px" aria-hidden="true" />
                {{ $t('hbd.debtRatioFormula', { treasury: formatCompactNumber(condition.debt.treasuryHbd, 2), reference: internalHbdReference }) }}
              </p>
            </div>
            <q-card-section class="home-panel__footer">
              <span>{{ $t('hbd.footerMedianCompare') }}</span>
              <router-link to="/hbdstabilizer">{{ $t('hbd.hbdStabilizer') }}</router-link>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="home-card home-panel">
            <q-card-section class="home-panel__head">
              <div>
                <div class="home-eyebrow">{{ $t('hbd.impactEyebrow') }}</div>
                <h2 class="home-panel__title">{{ $t('hbd.whatThisMeans') }}</h2>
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
              <span>{{ $t('hbd.footerPeg') }}</span>
              <router-link to="/markets#hbd-tools">{{ $t('hbd.conversionCalculator') }}</router-link>
            </q-card-section>
          </q-card>
        </div>

        <div class="hbd-grid">
          <q-card flat bordered class="home-card home-panel">
            <q-card-section class="home-panel__head">
              <div>
                <div class="home-eyebrow">{{ $t('hbd.yieldEyebrow') }}</div>
                <h2 class="home-panel__title">{{ $t('hbd.hbdSavings') }}</h2>
              </div>
              <q-badge :color="hbdApr === null ? 'orange' : 'green'" text-color="black">{{ hbdApr === null ? $t('hbd.noYield') : $t('hbd.paidInHbd') }}</q-badge>
            </q-card-section>
            <div class="hbd-copy">
              <div class="hbd-apr">{{ hbdAprLabel }} <span>APR</span></div>
              <p>
                {{ $t('hbd.savingsRateBody') }}
              </p>
              <div class="hbd-planner">
                <label class="hbd-planner__label" for="hbd-savings-hypothetical">{{ $t('hbd.hypotheticalBalance') }}</label>
                <div class="hbd-planner__row">
                  <input
                    id="hbd-savings-hypothetical"
                    v-model="savingsHypothetical"
                    class="hbd-planner__input"
                    type="number"
                    inputmode="decimal"
                    min="0"
                    step="0.001"
                    :placeholder="$t('hbd.balancePlaceholder')"
                    aria-describedby="hbd-savings-mode"
                  >
                  <button
                    v-if="savingsHypothetical !== ''"
                    type="button"
                    class="hbd-planner__reset"
                    @click="savingsHypothetical = ''"
                  >
                    {{ $t('hbd.reset') }}
                  </button>
                </div>
                <div class="hbd-planner__chips" role="group" :aria-label="$t('hbd.scenarioAmountsAria')">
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
                  <dt>{{ $t('hbd.earns', { amount: savingsAmountLabel }) }}</dt>
                  <dd>{{ formatAmount(projection.annual, 2) }} HBD / year</dd>
                </div>
                <div class="hbd-facts__row">
                  <dt>{{ $t('hbd.monthlyEstimate') }}</dt>
                  <dd>{{ formatAmount(projection.monthly, 2) }} HBD</dd>
                </div>
                <div v-if="savingsValueUsd !== null" class="hbd-facts__row">
                  <dt>{{ $t('hbd.marketValueOfInterest') }}</dt>
                  <dd>{{ savingsValueLabel }}</dd>
                </div>
              </dl>
              <p v-if="condition.state.key === 'haircut'" class="hbd-note hbd-note--warn">
                <q-icon name="warning" size="14px" aria-hidden="true" />
                {{ $t('hbd.haircutInterestNote', { amount: savingsAmountLabel, principal: savingsPrincipalValueLabel, face: formatMoney(savingsAmount) }) }}
              </p>
              <p class="hbd-planner__disclaimer">
                {{ $t('hbd.projectionDisclaimer') }}
              </p>
              <router-link :to="walletLink" class="hbd-link">{{ $t('hbd.openWalletSavings') }}</router-link>
            </div>
            <q-card-section class="home-panel__footer">
              <span>{{ $t('hbd.footerInterest') }}</span>
              <router-link to="/markets#hbd-tools">{{ $t('hbd.aprTools') }}</router-link>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="home-card home-panel">
            <q-card-section class="home-panel__head">
              <div>
                <div class="home-eyebrow">{{ $t('hbd.getHbdEyebrow') }}</div>
                <h2 class="home-panel__title">{{ $t('hbd.whereToAcquire') }}</h2>
              </div>
            </q-card-section>
            <div class="hbd-get-grid">
              <div class="hbd-get-item">
                <h3>{{ $t('hbd.earnItTitle') }}</h3>
                <p v-if="printRate === 0">
                  {{ $t('hbd.earnHaltedBody') }}
                </p>
                <p v-else>
                  {{ $t('hbd.earnNormalBody') }}
                </p>
                <router-link to="/created">{{ $t('home.links.browse') }}</router-link>
              </div>
              <div class="hbd-get-item">
                <h3>{{ $t('hbd.tradeOnChainTitle') }}</h3>
                <p v-if="condition.state.key === 'haircut'">
                  {{ $t('hbd.tradeHaircutBody', { redemption: redemptionHiveLabel }) }}
                </p>
                <p v-else>
                  {{ $t('hbd.tradeNormalBody') }}
                </p>
                <router-link to="/market">{{ $t('hbd.internalMarket') }}</router-link>
                <router-link :to="walletLink">{{ $t('hbd.walletConversions') }}</router-link>
                <router-link to="/markets#hbd-tools">{{ $t('hbd.conversionCalculator') }}</router-link>
              </div>
            </div>
            <q-card-section class="home-panel__footer">
              <span>{{ $t('hbd.footerSources') }}</span>
              <span v-if="updatedLabel">{{ updatedLabel }}</span>
            </q-card-section>
          </q-card>
        </div>
      </template>
    </div>
  </q-page>
</template>

<script>
import { t } from 'src/i18n'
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
      if (this.condition.state.key === 'unknown') return t('hbd.unavailable')
      if (this.redemptionValueUsd === null) return this.condition.haircutActive ? t('hbd.statusHaircut') : t('hbd.statusAtMedian')
      if (Math.abs(this.redemptionDiscount) < 0.1) return t('hbd.statusAtPar')
      return t('hbd.statusVsDollar', { value: formatSignedPercent(-this.redemptionDiscount, 1) })
    },
    redemptionStatusColor () {
      if (this.redemptionValueUsd === null) return 'grey'
      if (this.redemptionDiscount > 2) return 'negative'
      if (this.redemptionDiscount > 0.25) return 'orange'
      return 'green'
    },
    redemptionHint () {
      if (this.condition.state.key === 'unknown') return t('hbd.hintWaiting')
      if (this.condition.haircutActive) {
        return t('hbd.hintHaircut', { value: this.witnessHivePerHbdLabel })
      }
      return t('hbd.hintMedian')
    },
    printRate () {
      return this.condition.printRate
    },
    printRateLabel () {
      return this.condition.printRateLabel
    },
    printStatusLabel () {
      if (this.printRate === null) return t('hbd.unavailable')
      if (this.printRate <= 0) return t('hbd.statusHalted')
      if (this.printRate >= 100) return t('hbd.statusFull')
      return t('hbd.statusReduced')
    },
    printStatusColor () {
      if (this.printRate === null) return 'grey'
      if (this.printRate <= 0) return 'orange'
      if (this.printRate >= 100) return 'green'
      return 'orange'
    },
    printHint () {
      if (this.printRate === null) return t('hbd.hintPrintUnavailable')
      if (this.printRate <= 0) return t('hbd.hintPrintHalted')
      return t('hbd.hintPrintShare')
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
        return t('hbd.modeAccount', { amount: formatAmount(this.savingsAmount, 2) })
      }
      if (this.savingsPlan.mode === 'custom') {
        return t('hbd.modeCustom', { amount: formatAmount(this.savingsAmount, 2) })
      }
      return t('hbd.modeIllustrative')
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
      return this.external?.hiveUsd ? t('hbd.referenceExternal') : t('hbd.referenceMedian')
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
      if (!this.external?.hbdUsd) return t('hbd.unavailable')
      return t('hbd.statusVsDollar', { value: formatSignedPercent((this.external.hbdUsd - 1) * 100, 1) })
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
        ? t('hbd.externalHintLive', { price: this.externalHiveLabel })
        : t('hbd.externalHintUnavailable')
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
      return t('hbd.gaugeAria', {
        market: this.marketRatioLabel,
        chain: this.chainRatioLabel,
        soft: this.softLimit,
        hard: this.hardLimit
      })
    },
    stateEyebrow () {
      switch (this.condition.state.key) {
        case 'haircut':
          return t('hbd.stateHaircutEyebrow')
        case 'printing-halted':
        case 'printing-reduced':
          return t('hbd.statePressureEyebrow')
        case 'normal':
          return t('hbd.stateNormalEyebrow')
        default:
          return t('hbd.stateUnknownEyebrow')
      }
    },
    stateTitle () {
      switch (this.condition.state.key) {
        case 'haircut':
          return t('hbd.stateHaircutTitle')
        case 'printing-halted':
          return t('hbd.stateHaltedTitle')
        case 'printing-reduced':
          return t('hbd.stateReducedTitle')
        case 'normal':
          return t('hbd.stateNormalTitle')
        default:
          return t('hbd.stateUnknownTitle')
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
        ? t('hbd.statePrintingUnavailable')
        : t('hbd.statePrintingAt', { rate: this.printRateLabel })
      switch (this.condition.state.key) {
        case 'haircut':
          return t('hbd.stateHaircutBody', {
            median: this.witnessMedianLabel,
            limit: this.hardLimit,
            cutoff: this.cutoffLabel,
            redemption: this.redemptionHiveLabel
          })
        case 'printing-halted':
          return t('hbd.stateHaltedBody', {
            ratio: this.marketRatioLabel,
            soft: this.softLimit,
            hard: this.hardLimit,
            distance: this.distanceToHardLabel
          })
        case 'printing-reduced':
          return t('hbd.stateReducedBody', {
            ratio: this.marketRatioLabel,
            rate: this.printRateLabel,
            hard: this.hardLimit,
            distance: this.distanceToHardLabel
          })
        case 'normal':
          return t('hbd.stateNormalBody', {
            median: this.witnessMedianLabel,
            hard: this.hardLimit,
            printing
          })
        default:
          return t('hbd.stateUnknownBody')
      }
    },
    conditionsIntro () {
      switch (this.condition.state.key) {
        case 'haircut':
          return t('hbd.conditionsHaircut', { hard: this.hardLimit })
        case 'printing-halted':
          return t('hbd.conditionsHalted', { soft: this.softLimit, hard: this.hardLimit, distance: this.distanceToHardLabel })
        case 'printing-reduced':
          return t('hbd.conditionsReduced', { soft: this.softLimit, hard: this.hardLimit, distance: this.distanceToHardLabel })
        case 'normal':
          return t('hbd.conditionsNormal')
        default:
          return t('hbd.conditionsUnknown', { hard: this.hardLimit })
      }
    },
    impactItems () {
      const key = this.condition.state.key
      if (key === 'haircut') {
        return [
          {
            icon: 'swap_horiz',
            title: t('hbd.impactHaircut1Title'),
            body: t('hbd.impactHaircut1Body', {
              redemption: this.redemptionHiveLabel,
              witness: this.witnessHivePerHbdLabel
            })
          },
          {
            icon: 'savings',
            title: t('hbd.impactHaircut2Title'),
            body: this.savingsPrincipalValueUsd === null
              ? t('hbd.impactHaircut2BodyNoMarket', { apr: this.hbdAprLabel })
              : t('hbd.impactHaircut2Body', {
                apr: this.hbdAprLabel,
                amount: this.savingsAmountLabel,
                value: this.savingsPrincipalValueLabel,
                face: formatMoney(this.savingsAmount)
              })
          },
          {
            icon: 'payments',
            title: t('hbd.impactHaircut3Title'),
            body: t('hbd.impactHaircut3Body')
          },
          {
            icon: 'local_fire_department',
            title: t('hbd.impactHaircut4Title'),
            body: t('hbd.impactHaircut4Body')
          }
        ]
      }
      if (key === 'printing-halted' || key === 'printing-reduced') {
        return [
          {
            icon: 'payments',
            title: t('hbd.impactRewardsTitle'),
            body: t('hbd.impactRewardsBody', {
              state: this.printRate === 0 ? t('hbd.printHaltedWord') : t('hbd.printReducedWord')
            })
          },
          {
            icon: 'swap_horiz',
            title: t('hbd.impactConversionsTitle'),
            body: t('hbd.impactConversionsBody', {
              hard: this.hardLimit,
              distance: this.distanceToHardLabel
            })
          },
          {
            icon: 'savings',
            title: t('hbd.impactSavingsTitle'),
            body: t('hbd.impactSavingsBody', { apr: this.hbdAprLabel })
          }
        ]
      }
      if (key === 'normal') {
        return [
          {
            icon: 'check_circle',
            title: t('hbd.impactNormal1Title'),
            body: t('hbd.impactNormal1Body', { median: this.witnessMedianLabel })
          },
          {
            icon: 'payments',
            title: t('hbd.impactNormal2Title'),
            body: t('hbd.impactNormal2Body', { rate: this.printRateLabel })
          },
          {
            icon: 'savings',
            title: t('hbd.impactNormal3Title'),
            body: t('hbd.impactSavingsBody', { apr: this.hbdAprLabel })
          }
        ]
      }
      return [
        {
          icon: 'help_outline',
          title: t('hbd.impactUnknownTitle'),
          body: t('hbd.impactUnknownBody')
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
      title: t('hbd.metaTitle'),
      description: t('hbd.metaDescription'),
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
          this.loadError = t('hbd.errorNoProps')
        } else if (feed.status === 'rejected' || median.status === 'rejected' || ticker.status === 'rejected') {
          this.loadError = t('hbd.errorPartial')
        } else {
          this.loadError = ''
        }
        this.lastUpdated = Date.now()
      } catch {
        this.loadError = t('hbd.errorLoad')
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
