<template>
  <section class="dhf-insights" aria-labelledby="dhf-insights-title">
    <header class="dhf-insights__head">
      <div>
        <div class="dhf-eyebrow">{{ $t('proposalAnalytics.eyebrow') }}</div>
        <h2 id="dhf-insights-title" class="dhf-insights__title">{{ $t('proposalAnalytics.title') }}</h2>
        <p class="dhf-insights__hint">
          {{ $t('proposalAnalytics.hintBeforeCode') }} <code>proposal_pay</code> {{ $t('proposalAnalytics.hintAfterCode') }}
          <span v-if="dataThroughLabel">{{ $t('proposalAnalytics.dataThrough', { date: dataThroughLabel }) }}</span>
          <span v-if="snapshotLabel"> {{ $t('proposalAnalytics.snapshotGenerated', { date: snapshotLabel }) }}</span>.
        </p>
        <p class="dhf-credit">
          {{ $t('proposalAnalytics.creditData') }} <a :href="credit.url" target="_blank" rel="noopener noreferrer">HafSQL</a>
          {{ $t('proposalAnalytics.creditBy') }} <router-link to="/@mahdiyari">@mahdiyari</router-link>.
          {{ $t('proposalAnalytics.creditFunded') }}
          <router-link :to="credit.proposals">{{ $t('proposalAnalytics.creditSeeProposals') }}</router-link>.
        </p>
      </div>
      <div class="dhf-insights__badges">
        <q-badge color="blue-grey-9">{{ $t('proposalAnalytics.proposalsBadge', { count: analytics.totalProposals }) }}</q-badge>
        <a v-if="ledgerReady" class="dhf-insights__download" :href="ledgerUrl" download>ledger.json</a>
      </div>
    </header>

    <div v-if="ledgerError" class="dhf-notice" role="status">
      <q-icon name="info_outline" size="16px" aria-hidden="true" />
      <span>
        {{ $t('proposalAnalytics.ledgerErrorNotice') }}
      </span>
    </div>

    <div v-if="ledgerReady" class="dhf-headline" role="group" :aria-label="$t('proposalAnalytics.headlineAria')">
      <div class="dhf-headline__stat">
        <span class="dhf-headline__label">{{ $t('proposalAnalytics.paidToProjects') }}</span>
        <span class="dhf-headline__value">
          {{ formatCompactHbd(totals.grantsHbd) }} <small>HBD</small>
          <template v-if="totals.grantsHive > 0">+ {{ formatCompactHbd(totals.grantsHive) }} <small>HIVE</small></template>
        </span>
        <span class="dhf-headline__hint">
          {{ formatHbd(totals.grantsHbd) }} HBD<template v-if="totals.grantsHive > 0"> + {{ formatHbd(totals.grantsHive) }} HIVE</template>
          {{ $t('proposalAnalytics.paidSince', { date: periodFrom }) }}
        </span>
      </div>
      <div class="dhf-headline__stat">
        <span class="dhf-headline__label">{{ $t('proposalAnalytics.fundedProposals') }}</span>
        <span class="dhf-headline__value">{{ formatProposalNumber(totals.fundedProposals, 0) }}</span>
        <span class="dhf-headline__hint">{{ $t('proposalAnalytics.ofEverCreated', { count: formatProposalNumber(totals.proposalsCreated, 0) }) }}</span>
      </div>
      <div class="dhf-headline__stat">
        <span class="dhf-headline__label">{{ $t('proposalAnalytics.receivingAccounts') }}</span>
        <span class="dhf-headline__value">{{ formatProposalNumber(totals.receivers, 0) }}</span>
        <span class="dhf-headline__hint">{{ $t('proposalAnalytics.distinctGrantReceivers') }}</span>
      </div>
      <div class="dhf-headline__stat">
        <span class="dhf-headline__label">{{ $t('proposalAnalytics.top10Share') }}</span>
        <span class="dhf-headline__value">{{ percent(concentration.top10Share) }}</span>
        <span class="dhf-headline__hint">{{ $t('proposalAnalytics.top10ShareHint') }}</span>
      </div>
    </div>

    <div class="dhf-grid">
      <q-card flat bordered class="dhf-card dhf-card--annual">
        <q-card-section>
          <div class="dhf-card__head">
            <div>
              <div class="dhf-eyebrow">{{ $t('proposalAnalytics.grantsByYear') }}</div>
              <h3 class="dhf-card__title">{{ $t('proposalAnalytics.annualSpend') }}</h3>
            </div>
            <span class="dhf-card__meta">HBD</span>
          </div>

          <div
            v-if="ledgerReady"
            class="dhf-year-bars"
            role="group"
            :aria-label="$t('proposalAnalytics.yearBarsAria', { from: periodFrom, to: periodTo })"
          >
            <div v-for="row in yearSeries" :key="row.year" class="dhf-year">
              <div class="dhf-year__value">{{ formatCompactHbd(row.paidHbd, 1) }}</div>
              <div class="dhf-year__track">
                <div
                  class="dhf-year__fill"
                  :class="{ 'dhf-year__fill--current': row.year === currentYear }"
                  :style="{ height: barHeight(row.paidHbd, yearPeak) }"
                />
              </div>
              <div class="dhf-year__label">{{ row.year }}</div>
            </div>
          </div>
          <div v-else class="dhf-placeholder">{{ $t('proposalAnalytics.ledgerUnavailable') }}</div>

          <p class="dhf-footnote">
            <template v-if="ledgerReady">
              {{ $t('proposalAnalytics.yearPeakNote', {
                peak: formatCompactHbd(peakYear.paidHbd),
                year: currentYearLabel,
                current: formatCompactHbd(currentYearRow.paidHbd)
              }) }}
            </template>
            <template v-else>{{ $t('proposalAnalytics.yearlyTotalsRequireLedger') }}</template>
          </p>
        </q-card-section>
      </q-card>

      <q-card flat bordered class="dhf-card dhf-card--recipients">
        <q-card-section>
          <div class="dhf-card__head">
            <div>
              <div class="dhf-eyebrow">{{ $t('proposalAnalytics.largestRecipients') }}</div>
              <h3 class="dhf-card__title">{{ $t('proposalAnalytics.whereGrantsLanded') }}</h3>
            </div>
            <span class="dhf-card__meta">{{ $t('proposalAnalytics.metaActual') }}</span>
          </div>

          <ol v-if="ledgerReady" class="dhf-recipients">
            <li v-for="(row, index) in topReceivers" :key="row.account">
              <button
                type="button"
                class="dhf-recipient"
                :aria-label="recipientAria(row)"
                @click="$emit('select-receiver', row.account)"
              >
                <span class="dhf-recipient__rank">{{ index + 1 }}</span>
                <span class="dhf-recipient__body">
                  <span class="dhf-recipient__top">
                    <span class="dhf-recipient__name">@{{ row.account }}</span>
                    <span class="dhf-recipient__amount">
                      {{ formatCompactHbd(row.paidHbd) }} HBD
                      <template v-if="row.paidHive > 0">+ {{ formatCompactHbd(row.paidHive) }} HIVE</template>
                    </span>
                  </span>
                  <span class="dhf-recipient__track" aria-hidden="true">
                    <span class="dhf-recipient__fill" :style="{ width: shareWidth(row.share, topShareMax) }" />
                  </span>
                </span>
                <span class="dhf-recipient__share">{{ percent(row.share) }}</span>
              </button>
            </li>
          </ol>
          <div v-else class="dhf-placeholder">{{ $t('proposalAnalytics.ledgerUnavailable') }}</div>

          <p class="dhf-footnote">
            <template v-if="ledgerReady">
              {{ $t('proposalAnalytics.top10Note', { percent: percent(concentration.top10Share) }) }}
            </template>
          </p>
        </q-card-section>
      </q-card>

      <q-card flat bordered class="dhf-card dhf-card--requested">
        <q-card-section>
          <div class="dhf-eyebrow">{{ $t('proposalAnalytics.requestedVsPaid') }}</div>
          <h3 class="dhf-card__title">{{ $t('proposalAnalytics.onlyPartOfAsk') }}</h3>

          <div class="dhf-paidbar" aria-hidden="true">
            <span class="dhf-paidbar__fill" :style="{ width: paidShareWidth }" />
          </div>
          <div class="dhf-paidbar__labels">
            <span>{{ $t('proposalAnalytics.percentPaid', { percent: percent(paidShare) }) }}</span>
            <span>{{ $t('proposalAnalytics.amountRequested', { amount: formatCompactHbd(requestedTotal) }) }}</span>
          </div>

          <dl class="dhf-pairs">
            <div>
              <dt>{{ $t('proposalAnalytics.requestedList') }}</dt>
              <dd>{{ formatCompactHbd(requestedTotal) }} HBD</dd>
            </div>
            <div>
              <dt>{{ $t('proposalAnalytics.paidOnchain') }}</dt>
              <dd>{{ formatCompactHbd(totals.grantsHbd) }} HBD</dd>
            </div>
            <div>
              <dt>{{ $t('proposalAnalytics.everCreated') }}</dt>
              <dd>{{ formatProposalNumber(totals.proposalsCreated, 0) }}</dd>
            </div>
            <div>
              <dt>{{ $t('proposalAnalytics.everFunded') }}</dt>
              <dd>{{ formatProposalNumber(totals.fundedProposals, 0) }}</dd>
            </div>
          </dl>

          <ol class="dhf-funnel" :aria-label="$t('proposalAnalytics.fundingFunnelAria')">
            <li v-for="step in funnel" :key="step.label">
              <span>{{ step.label }}</span>
              <b>{{ step.value }}</b>
            </li>
          </ol>

          <p class="dhf-footnote">
            {{ $t('proposalAnalytics.requestedNote') }}
          </p>
        </q-card-section>
      </q-card>

      <q-card flat bordered class="dhf-card dhf-card--categories">
        <q-card-section>
          <div class="dhf-card__head">
            <div>
              <div class="dhf-eyebrow">{{ $t('proposalAnalytics.editorialCategories') }}</div>
              <h3 class="dhf-card__title">{{ $t('proposalAnalytics.buildVsPromote') }}</h3>
            </div>
            <span class="dhf-card__meta">{{ $t('proposalAnalytics.metaActualHbd') }}</span>
          </div>

          <div
            v-if="ledgerReady"
            class="dhf-stack"
            role="img"
            :aria-label="$t('proposalAnalytics.categoryAria', { summary: categorySummary })"
          >
            <span
              v-for="(row, index) in categoryRows"
              :key="row.category"
              class="dhf-stack__segment"
              :class="'dhf-cat--' + (index % 11)"
              :style="{ width: categoryWidth(row.share) }"
              :title="$t('proposalAnalytics.categoryTooltip', { category: row.category, percent: percent(row.share) })"
            />
          </div>

          <ul v-if="ledgerReady" class="dhf-legend">
            <li v-for="(row, index) in categoryRows" :key="row.category">
              <span class="dhf-legend__dot" :class="'dhf-cat--' + (index % 11)" aria-hidden="true" />
              <button type="button" class="dhf-legend__name" @click="$emit('select-category', row.category)">
                {{ row.category }}
              </button>
              <b>{{ percent(row.share) }}</b>
              <span class="dhf-legend__amount">{{ formatCompactHbd(row.paidHbd) }}</span>
            </li>
          </ul>
          <div v-else class="dhf-placeholder">{{ $t('proposalAnalytics.ledgerUnavailable') }}</div>

          <p class="dhf-footnote">
            {{ $t('proposalAnalytics.categoriesNote', { build: percent(buildShare), promote: percent(promoteShare), charity: percent(charityShare) }) }}
          </p>
        </q-card-section>
      </q-card>

      <q-card flat bordered class="dhf-card dhf-card--outlook">
        <q-card-section>
          <div class="dhf-card__head">
            <div>
              <div class="dhf-eyebrow">{{ $t('proposalAnalytics.currentOutlook') }}</div>
              <h3 class="dhf-card__title">{{ $t('proposalAnalytics.dailyCommitments') }}</h3>
            </div>
            <span class="dhf-card__meta">{{ $t('proposalAnalytics.metaProjected') }}</span>
          </div>

          <div class="dhf-metric">
            <span class="dhf-metric__value">{{ formatHbd(analytics.dailyCommitted) }}</span>
            <span class="dhf-metric__unit">HBD/day</span>
          </div>
          <div class="dhf-metric__hint">
            {{ $t('proposalAnalytics.fundedGrantsAcross', { count: analytics.fundedCount }) }}
          </div>

          <dl class="dhf-pairs">
            <div>
              <dt>{{ $t('proposalAnalytics.next30Days') }}</dt>
              <dd>{{ formatCompactHbd(analytics.projectedThirtyDays) }} HBD</dd>
            </div>
            <div>
              <dt>{{ $t('proposalAnalytics.next90Days') }}</dt>
              <dd>{{ formatCompactHbd(analytics.projectedNinetyDays) }} HBD</dd>
            </div>
            <div>
              <dt>{{ $t('proposalAnalytics.remainingCommitments') }}</dt>
              <dd>{{ formatCompactHbd(analytics.remainingCommitted) }} HBD</dd>
            </div>
            <div>
              <dt>{{ $t('proposalAnalytics.nominalWindowValue') }}</dt>
              <dd>{{ formatCompactHbd(analytics.projectedPaid) }} HBD</dd>
            </div>
          </dl>

          <div
            class="dhf-month-bars"
            role="group"
            :aria-label="$t('proposalAnalytics.monthBarsAria', { count: monthlyBars.length })"
          >
            <div v-for="month in monthlyBars" :key="month.start" class="dhf-month">
              <div class="dhf-month__value">{{ formatCompactHbd(month.total) }}</div>
              <div class="dhf-month__track">
                <div class="dhf-month__fill" :style="{ height: barHeight(month.total, monthPeak) }" />
              </div>
              <div class="dhf-month__label">{{ month.label }}</div>
            </div>
          </div>

          <div class="dhf-unfunded">
            <q-icon name="info_outline" size="15px" aria-hidden="true" />
            <span>{{ $t('proposalAnalytics.unfundedNote', { amount: formatHbd(analytics.dailyUnfunded) }) }}</span>
          </div>

          <p class="dhf-footnote">
            {{ $t('proposalAnalytics.outlookNote') }}
          </p>
        </q-card-section>
      </q-card>

      <q-card flat bordered class="dhf-card dhf-card--budget">
        <q-card-section>
          <div class="dhf-eyebrow">{{ $t('proposalAnalytics.budgetAndStabilizer') }}</div>
          <h3 class="dhf-card__title">{{ $t('proposalAnalytics.mostOfCapReturns') }}</h3>

          <div class="dhf-budget" role="img" :aria-label="budgetAria">
            <span class="dhf-budget__grants" :style="{ width: budget.grantsPct + '%' }" />
            <span class="dhf-budget__stabilizer" :style="{ width: budget.stabilizerPct + '%' }" />
            <span class="dhf-budget__return" :style="{ width: budget.returnPct + '%' }" />
          </div>

          <ul class="dhf-legend dhf-legend--budget">
            <li>
              <span class="dhf-legend__dot dhf-legend__dot--grants" aria-hidden="true" />
              <span class="dhf-legend__name">{{ $t('proposalAnalytics.legendGrants') }}</span>
              <b>{{ percent(budget.grantShare) }}</b>
              <span class="dhf-legend__amount">{{ $t('proposalAnalytics.perDay', { amount: formatHbd(budget.grantsDaily) }) }}</span>
            </li>
            <li>
              <span class="dhf-legend__dot dhf-legend__dot--stabilizer" aria-hidden="true" />
              <span class="dhf-legend__name">{{ $t('proposalAnalytics.legendStabilizer') }}</span>
              <b>{{ percent(budget.stabilizerShare) }}</b>
              <span class="dhf-legend__amount">{{ $t('proposalAnalytics.perDay', { amount: formatHbd(budget.stabilizerDaily) }) }}</span>
            </li>
            <li>
              <span class="dhf-legend__dot dhf-legend__dot--return" aria-hidden="true" />
              <span class="dhf-legend__name">{{ $t('proposalAnalytics.legendReturnsToFund') }}</span>
              <b>{{ percent(budget.returnShare) }}</b>
              <span class="dhf-legend__amount">{{ $t('proposalAnalytics.perDay', { amount: formatHbd(budget.returnDaily) }) }}</span>
            </li>
          </ul>

          <dl class="dhf-pairs">
            <div>
              <dt>{{ $t('proposalAnalytics.dailyCap') }}</dt>
              <dd>{{ budget.maxDaily ? formatHbd(budget.maxDaily) + ' HBD' : '—' }}</dd>
            </div>
            <div>
              <dt>{{ $t('proposalAnalytics.governanceThreshold') }}</dt>
              <dd>{{ formatHp(analytics.returnHp) }} HP</dd>
            </div>
            <div>
              <dt>{{ $t('proposalAnalytics.stabilizerLifetime') }}</dt>
              <dd>{{ $t('proposalAnalytics.stabilizerIn', { amount: formatCompactHbd(totals.stabilizerHbd) }) }}</dd>
            </div>
            <div>
              <dt>{{ $t('proposalAnalytics.returnedByStabilizer') }}</dt>
              <dd>{{ formatCompactHbd(stabilizer.returnedHbd) }} HBD</dd>
            </div>
            <div>
              <dt>{{ $t('proposalAnalytics.returnedToFundLifetime') }}</dt>
              <dd>{{ formatCompactHbd(totals.returnProposalHbd) }} HBD</dd>
            </div>
          </dl>

          <p class="dhf-footnote">
            {{ $t('proposalAnalytics.stabilizerNoteBefore', { amount: formatCompactHbd(stabilizer.returnedHive) }) }}
            <router-link to="/hbdstabilizer">{{ $t('proposalAnalytics.stabilizerPageLink') }}</router-link>
            {{ $t('proposalAnalytics.stabilizerNoteAfter') }}
          </p>
        </q-card-section>
      </q-card>
    </div>

    <footer class="dhf-method">
      <p>
        <strong>{{ $t('proposalAnalytics.methodTitle') }}</strong>
        {{ $t('proposalAnalytics.methodSource') }} <a :href="credit.url" target="_blank" rel="noopener noreferrer">HafSQL</a>
        {{ $t('proposalAnalytics.creditBy') }} <router-link to="/@mahdiyari">@mahdiyari</router-link>,
        <code>proposal_pay</code> {{ $t('proposalAnalytics.methodVirtualOps', { period: periodLabel }) }}.
        {{ $t('proposalAnalytics.methodExclusions') }}
        {{ $t('proposalAnalytics.methodDefinitions') }}
        <template v-if="totals.proposalsCreated">{{ $t('proposalAnalytics.methodRemovedProposals') }}</template>
        <span v-if="snapshotLabel">{{ $t('proposalAnalytics.methodSnapshot', { date: snapshotLabel }) }}</span>
        <a :href="ledgerUrl" download>{{ $t('proposalAnalytics.downloadLedger') }}</a>.
      </p>
    </footer>
  </section>
</template>

<script>
import {
  DHF_LEDGER_CREDIT,
  ledgerCategoryRows,
  ledgerConcentration,
  ledgerDataThroughLabel,
  ledgerSnapshotLabel,
  ledgerTopReceivers,
  ledgerYearSeries,
  formatCompactHbd,
  DHF_LEDGER_URL
} from 'src/services/dhfLedger'
import { proposalFundingAnalytics } from 'src/services/governance/governance'
import { formatHbd, formatHp, formatProposalNumber } from 'src/services/proposals'
import { formatNumber } from 'src/i18n'

// Mirrors the community ledger review's "development & infrastructure" bucket:
// front-ends, wallets, Layer 2, core and infrastructure. Games and anti-abuse
// are shown separately rather than folded into build spend.
const BUILD_CATEGORIES = new Set([
  'Core blockchain & HAF',
  'Front-ends & social apps',
  'Wallets, keys & auth',
  'Layer 2 & payments',
  'Infrastructure, APIs & data'
])

export default {
  name: 'ProposalAnalytics',
  props: {
    proposals: { type: Array, default: () => [] },
    globalProps: { type: Object, default: null },
    returnVotes: { type: Number, default: 0 },
    summary: { type: Object, default: () => ({}) },
    ledger: { type: Object, default: null },
    ledgerLoading: { type: Boolean, default: false },
    ledgerError: { type: String, default: '' }
  },
  emits: ['select-receiver', 'select-category'],
  computed: {
    analytics () {
      return proposalFundingAnalytics(this.proposals, this.globalProps, {
        returnVotes: this.returnVotes
      })
    },
    ledgerReady () {
      return Boolean(this.ledger?.totals)
    },
    totals () {
      return this.ledger?.totals || {
        grantsHbd: 0,
        grantsHive: 0,
        fundedProposals: 0,
        receivers: 0,
        proposalsCreated: 0,
        stabilizerHbd: 0,
        stabilizerHive: 0,
        returnProposalHbd: 0,
        returnProposalHive: 0
      }
    },
    stabilizer () {
      return this.ledger?.stabilizer || { returnedHbd: 0, returnedHive: 0 }
    },
    snapshotLabel () {
      return ledgerSnapshotLabel(this.ledger)
    },
    dataThroughLabel () {
      return ledgerDataThroughLabel(this.ledger)
    },
    credit () {
      return this.ledger?.credit || DHF_LEDGER_CREDIT
    },
    ledgerUrl () {
      return DHF_LEDGER_URL
    },
    periodFrom () {
      return this.ledger?.period?.from || '2020'
    },
    periodTo () {
      return this.ledger?.period?.to || ''
    },
    periodLabel () {
      if (!this.ledgerReady) return this.$t('proposalAnalytics.periodUnavailable')
      return this.periodFrom + ' – ' + this.periodTo
    },
    currentYear () {
      return new Date().getUTCFullYear()
    },
    currentYearLabel () {
      return this.$t('proposalAnalytics.ytd', { year: this.currentYear })
    },
    yearSeries () {
      return ledgerYearSeries(this.ledger)
    },
    yearPeak () {
      return this.yearSeries.reduce((max, row) => Math.max(max, row.paidHbd), 0)
    },
    peakYear () {
      return this.yearSeries.reduce((best, row) => row.paidHbd > best.paidHbd ? row : best, { year: 0, paidHbd: 0 })
    },
    currentYearRow () {
      return this.yearSeries.find(row => row.year === this.currentYear) || { year: this.currentYear, paidHbd: 0 }
    },
    topReceivers () {
      return ledgerTopReceivers(this.ledger, 8)
    },
    concentration () {
      return ledgerConcentration(this.ledger?.byReceiver || [], 10)
    },
    topShareMax () {
      return this.topReceivers.reduce((max, row) => Math.max(max, Number(row.share) || 0), 0)
    },
    categoryRows () {
      return ledgerCategoryRows(this.ledger)
    },
    categorySummary () {
      return this.categoryRows.map(row => row.category + ' ' + this.percent(row.share)).join(', ')
    },
    buildShare () {
      return this.shareOfCategories(BUILD_CATEGORIES)
    },
    promoteShare () {
      return this.shareOfCategories(new Set(['Marketing & promotion']))
    },
    charityShare () {
      return this.shareOfCategories(new Set(['Charity']))
    },
    requestedTotal () {
      return this.analytics.requestedTotalHbd || 0
    },
    paidShare () {
      return this.requestedTotal > 0 ? this.totals.grantsHbd / this.requestedTotal : 0
    },
    paidShareWidth () {
      return Math.min(100, Math.max(0, this.paidShare * 100)) + '%'
    },
    funnel () {
      return [
        { label: this.$t('proposalAnalytics.everCreated'), value: this.formatProposalNumber(this.totals.proposalsCreated, 0) },
        { label: this.$t('proposalAnalytics.everFunded'), value: this.formatProposalNumber(this.totals.fundedProposals, 0) },
        { label: this.$t('proposalAnalytics.activeNow'), value: this.formatProposalNumber(this.analytics.activeGrantCount, 0) },
        { label: this.$t('proposalAnalytics.fundedNow'), value: this.formatProposalNumber(this.analytics.fundedCount, 0) }
      ]
    },
    budget () {
      const maxDaily = Number(this.summary?.maxDailyBudget) || 0
      const grantsDaily = Number(this.summary?.dailyFunded) || this.analytics.dailyCommitted || 0
      const stabilizerDaily = Number(this.summary?.hbdStabilizerDaily) || this.analytics.dailyStabilizer || 0
      const returnDaily = Math.max(0, maxDaily - grantsDaily - stabilizerDaily)
      const total = maxDaily || 1
      return {
        maxDaily,
        grantsDaily,
        stabilizerDaily,
        returnDaily,
        grantShare: maxDaily ? grantsDaily / total : 0,
        stabilizerShare: maxDaily ? stabilizerDaily / total : 0,
        returnShare: maxDaily ? returnDaily / total : 0,
        grantsPct: maxDaily ? Math.min(100, grantsDaily / total * 100) : 0,
        stabilizerPct: maxDaily ? Math.min(100, stabilizerDaily / total * 100) : 0,
        returnPct: maxDaily ? Math.min(100, returnDaily / total * 100) : 0
      }
    },
    budgetAria () {
      if (!this.budget.maxDaily) return this.$t('proposalAnalytics.budgetUnavailable')
      return this.$t('proposalAnalytics.budgetAria', {
        grants: this.percent(this.budget.grantShare),
        stabilizer: this.percent(this.budget.stabilizerShare),
        returned: this.percent(this.budget.returnShare)
      })
    },
    monthlyBars () {
      return this.analytics.monthlyOutlook.slice(0, 6)
    },
    monthPeak () {
      return this.monthlyBars.reduce((max, month) => Math.max(max, month.total), 0)
    }
  },
  methods: {
    formatHbd,
    formatHp,
    formatProposalNumber,
    formatCompactHbd,
    recipientAria (row) {
      if (row.paidHive > 0) {
        return this.$t('proposalAnalytics.recipientAriaWithHive', {
          account: row.account,
          hbd: formatHbd(row.paidHbd),
          hive: formatHbd(row.paidHive)
        })
      }
      return this.$t('proposalAnalytics.recipientAria', {
        account: row.account,
        hbd: formatHbd(row.paidHbd)
      })
    },
    percent (value) {
      const number = (Number(value) || 0) * 100
      return formatNumber(number, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1
      }) + '%'
    },
    barHeight (value, peak) {
      if (!peak) return '2px'
      return Math.max(3, Math.round((value / peak) * 100)) + '%'
    },
    shareWidth (value, max = 1) {
      if (!max) return '2%'
      return Math.max(2, Math.round((Number(value) || 0) / max * 100)) + '%'
    },
    categoryWidth (value) {
      return Math.max(0, Number(value) || 0) * 100 + '%'
    },
    shareOfCategories (set) {
      const total = this.totals.grantsHbd || 0
      if (!total) return 0
      const sum = this.categoryRows
        .filter(row => set.has(row.category))
        .reduce((acc, row) => acc + row.paidHbd, 0)
      return sum / total
    }
  }
}
</script>

<style scoped>
.dhf-insights {
  margin: 0 0 var(--space-5);
}

.dhf-insights__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.dhf-insights__badges {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.dhf-insights__download {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.dhf-insights__download:hover {
  text-decoration: underline;
}

.dhf-insights__title {
  margin: 0.12rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
}

.dhf-insights__hint {
  margin: 0.3rem 0 0;
  max-width: 70ch;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.dhf-credit {
  margin: 0.35rem 0 0;
  max-width: 70ch;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.dhf-credit a {
  color: var(--c-link);
}

.dhf-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.dhf-notice {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
  margin-bottom: var(--space-3);
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.dhf-headline {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.dhf-headline__stat {
  display: flex;
  flex-direction: column;
  gap: 0.18rem;
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  min-width: 0;
}

.dhf-headline__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.dhf-headline__value {
  color: var(--c-text);
  font-size: var(--fs-xl);
  font-weight: 600;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.dhf-headline__value small {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 400;
}

.dhf-headline__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.dhf-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: var(--space-3);
}

.dhf-card {
  min-width: 0;
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.dhf-card--annual,
.dhf-card--outlook {
  grid-column: span 7;
}

.dhf-card--recipients,
.dhf-card--budget {
  grid-column: span 5;
}

.dhf-card--requested {
  grid-column: span 5;
}

.dhf-card--categories {
  grid-column: span 7;
}

.dhf-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.dhf-card__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.dhf-card__meta {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.dhf-year-bars {
  display: flex;
  align-items: flex-end;
  gap: 0.35rem;
  height: 170px;
  margin-top: var(--space-3);
  padding-top: var(--space-2);
}

.dhf-year {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  min-width: 0;
  height: 100%;
}

.dhf-year__value,
.dhf-month__value {
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dhf-year__track {
  display: flex;
  flex: 1;
  align-items: flex-end;
  width: 100%;
  min-height: 60px;
  border-radius: 3px 3px 0 0;
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.dhf-year__fill {
  width: 100%;
  border-radius: 3px 3px 0 0;
  background: linear-gradient(180deg, var(--c-link), var(--c-info));
}

.dhf-year__fill--current {
  background: linear-gradient(180deg, var(--c-accent), var(--c-link));
}

.dhf-year__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.dhf-recipients {
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}

.dhf-recipients li + li {
  border-top: 1px solid var(--border-subtle);
}

.dhf-recipient {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.42rem 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font: inherit;
}

.dhf-recipient:hover .dhf-recipient__name,
.dhf-recipient:focus-visible .dhf-recipient__name {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.dhf-recipient__rank {
  flex: none;
  width: 1.2rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.dhf-recipient__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.22rem;
  min-width: 0;
}

.dhf-recipient__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--fs-xs);
}

.dhf-recipient__name {
  color: var(--c-link);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.dhf-recipient__amount {
  color: var(--c-text-soft);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dhf-recipient__track {
  display: block;
  width: 100%;
  height: 5px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 6%, transparent);
  overflow: hidden;
}

.dhf-recipient__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--c-link);
}

.dhf-recipient__share {
  flex: none;
  width: 3.2rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.dhf-paidbar {
  height: 12px;
  margin-top: var(--space-3);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 7%, transparent);
  overflow: hidden;
}

.dhf-paidbar__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--c-link), var(--c-info));
}

.dhf-paidbar__labels {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: 0.25rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.dhf-pairs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem 0.8rem;
  margin: var(--space-3) 0 0;
}

.dhf-pairs dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.dhf-pairs dd {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.dhf-funnel {
  display: flex;
  align-items: stretch;
  gap: 1px;
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.dhf-funnel li {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.35rem 0.45rem;
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  min-width: 0;
}

.dhf-funnel b {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}

.dhf-stack {
  display: flex;
  height: 16px;
  margin-top: var(--space-3);
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
}

.dhf-stack__segment {
  display: block;
  height: 100%;
  min-width: 1px;
}

.dhf-legend {
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}

.dhf-legend li {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.24rem 0;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
}

.dhf-legend li:first-child {
  border-top: 0;
}

.dhf-legend__dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
}

.dhf-legend__name {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--c-text-soft);
  font: inherit;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.dhf-legend__name:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.dhf-legend b {
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}

.dhf-legend__amount {
  width: 4.4rem;
  color: var(--c-text-faint);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.dhf-legend--budget .dhf-legend__dot {
  border-radius: 50%;
}

.dhf-legend__dot--grants {
  background: var(--c-link);
}

.dhf-legend__dot--stabilizer {
  background: var(--c-accent);
}

.dhf-legend__dot--return {
  background: color-mix(in srgb, var(--c-text) 28%, transparent);
}

.dhf-cat--0 { background: var(--c-link); }
.dhf-cat--1 { background: var(--c-info); }
.dhf-cat--2 { background: var(--c-accent); }
.dhf-cat--3 { background: var(--c-positive); }
.dhf-cat--4 { background: color-mix(in srgb, var(--c-link) 62%, var(--c-text)); }
.dhf-cat--5 { background: color-mix(in srgb, var(--c-info) 55%, var(--c-text)); }
.dhf-cat--6 { background: color-mix(in srgb, var(--c-accent) 55%, var(--c-text)); }
.dhf-cat--7 { background: color-mix(in srgb, var(--c-text) 32%, transparent); }
.dhf-cat--8 { background: color-mix(in srgb, var(--c-positive) 55%, var(--c-text)); }
.dhf-cat--9 { background: color-mix(in srgb, var(--c-link) 32%, var(--c-text)); }
.dhf-cat--10 { background: color-mix(in srgb, var(--c-warning) 55%, var(--c-text)); }

.dhf-metric {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin: 0.55rem 0 0;
}

.dhf-metric__value {
  color: var(--c-text);
  font-size: var(--fs-xl);
  font-weight: 600;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.dhf-metric__unit {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.dhf-metric__hint {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.dhf-month-bars {
  display: flex;
  align-items: flex-end;
  gap: 0.3rem;
  height: 120px;
  margin-top: var(--space-3);
  padding-top: var(--space-2);
}

.dhf-month {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: 0.18rem;
  min-width: 0;
  height: 100%;
}

.dhf-month__track {
  display: flex;
  flex: 1;
  align-items: flex-end;
  width: 100%;
  min-height: 40px;
  border-radius: 3px 3px 0 0;
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.dhf-month__fill {
  width: 100%;
  border-radius: 3px 3px 0 0;
  background: linear-gradient(180deg, var(--c-link), var(--c-info));
}

.dhf-month__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.dhf-unfunded {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin-top: var(--space-3);
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.dhf-budget {
  display: flex;
  height: 14px;
  margin-top: var(--space-3);
  border-radius: var(--radius-pill);
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
}

.dhf-budget__grants {
  display: block;
  height: 100%;
  background: var(--c-link);
}

.dhf-budget__stabilizer {
  display: block;
  height: 100%;
  background: var(--c-accent);
}

.dhf-budget__return {
  display: block;
  height: 100%;
  background: color-mix(in srgb, var(--c-text) 24%, transparent);
}

.dhf-footnote {
  margin: 0.55rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.dhf-placeholder {
  padding: var(--space-4) 0;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.dhf-method {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.55;
}

.dhf-method p {
  margin: 0;
}

.dhf-method a {
  color: var(--c-link);
}

@media (max-width: 900px) {
  .dhf-headline {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .dhf-card--annual,
  .dhf-card--outlook,
  .dhf-card--recipients,
  .dhf-card--budget,
  .dhf-card--requested,
  .dhf-card--categories {
    grid-column: span 12;
  }
}

@media (max-width: 599px) {
  .dhf-headline {
    grid-template-columns: minmax(0, 1fr);
  }

  .dhf-year-bars,
  .dhf-month-bars {
    height: 140px;
  }

  .dhf-year__value,
  .dhf-month__value {
    font-size: 0.62rem;
  }

  .dhf-year__label,
  .dhf-month__label {
    font-size: 0.62rem;
  }

  .dhf-funnel {
    flex-wrap: wrap;
  }

  .dhf-funnel li {
    flex: 1 1 45%;
  }
}
</style>
