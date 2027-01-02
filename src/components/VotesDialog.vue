<template>
  <q-card flat class="votes-dialog">
    <div class="votes-dialog__head">
      <div class="votes-dialog__intro">
        <div class="votes-dialog__eyebrow">{{ $t('votesDialog.eyebrow') }}</div>
        <h2 class="votes-dialog__title">{{ $t('votesDialog.title') }}</h2>
      </div>
      <q-btn flat dense round icon="close" :aria-label="$t('votesDialog.closeAria')" :title="$t('common.close')" v-close-popup class="votes-dialog__close" />
    </div>

    <div class="votes-dialog__summary" role="list">
      <div class="votes-summary votes-summary--up" role="listitem">
        <q-icon name="thumb_up_alt" size="17px" aria-hidden="true" />
        <strong>{{ tidyNumber(upvotesOnly.length) }}</strong>
        <span>{{ $t('votesDialog.upvotes', { count: upvotesOnly.length }) }}</span>
      </div>
      <div v-if="downvotesOnly.length > 0" class="votes-summary votes-summary--down" role="listitem">
        <q-icon name="thumb_down_alt" size="17px" aria-hidden="true" />
        <strong>{{ tidyNumber(downvotesOnly.length) }}</strong>
        <span>{{ $t('votesDialog.downvotes', { count: downvotesOnly.length }) }}</span>
      </div>
      <div v-if="unvotesOnly.length > 0" class="votes-summary votes-summary--muted" role="listitem">
        <q-icon name="remove_circle_outline" size="17px" aria-hidden="true" />
        <strong>{{ tidyNumber(unvotesOnly.length) }}</strong>
        <span>{{ $t('votesDialog.unvotes', { count: unvotesOnly.length }) }}</span>
      </div>
      <div v-if="upvoteTotals.count > 0" class="votes-summary votes-summary--up votes-summary--value" role="listitem">
        <q-icon name="monetization_on" size="17px" aria-hidden="true" />
        <strong>{{ summaryValueLabel(upvoteTotals, false) }}</strong>
        <span>{{ $t('votesDialog.upvoted') }}</span>
      </div>
      <div v-if="downvoteTotals.count > 0" class="votes-summary votes-summary--down votes-summary--value" role="listitem">
        <q-icon name="monetization_on" size="17px" aria-hidden="true" />
        <strong>{{ summaryValueLabel(downvoteTotals, true) }}</strong>
        <span>{{ $t('votesDialog.downvoted') }}</span>
      </div>
      <div v-if="valuationLoading && pricedVotes.length && upvoteTotals.count === 0 && downvoteTotals.count === 0" class="votes-summary votes-summary--muted" role="listitem" :title="$t('votesDialog.pricingTitle')">
        <q-spinner size="14px" color="primary" />
        <span>{{ $t('votesDialog.pricingVotes') }}</span>
      </div>
      <div v-if="totalRshares > 0" class="votes-summary votes-summary--muted" role="listitem" :title="$t('votesDialog.totalRsharesTitle')">
        <q-icon name="insights" size="17px" aria-hidden="true" />
        <strong>{{ compactNumber(totalRshares) }}</strong>
        <span>rshares</span>
      </div>
    </div>

    <div role="group" v-if="downvotesOnly.length" class="votes-dialog__context" :aria-label="$t('votesDialog.contextAria')">
      <span><strong>{{ context.distinctDown }}</strong> {{ $t('votesDialog.distinctDown', { count: context.distinctDown }) }}</span>
      <span><strong>{{ context.distinctUp }}</strong> {{ $t('votesDialog.distinctUp', { count: context.distinctUp }) }}</span>
      <span>{{ $t('votesDialog.topStakeShare') }} <strong>{{ context.stakeConcentration }}%</strong></span>
      <span>{{ $t('votesDialog.netDirection') }} <strong>{{ context.netDirection }}</strong></span>
    </div>

    <q-tabs
      v-model="view"
      dense
      no-caps
      align="left"
      active-color="primary"
      indicator-color="primary"
      class="votes-dialog__tabs"
      :aria-label="$t('votesDialog.viewAria')"
    >
      <q-tab name="influencers" icon="analytics" :label="$t('votesPage.topVoters')" />
      <q-tab name="table" icon="table_view" :label="$t('votesDialog.fullData')" />
    </q-tabs>

    <div v-if="view === 'influencers'" class="votes-dialog__body">
      <section v-if="biggestUpvotes.length" aria-labelledby="votes-top-up">
        <h3 id="votes-top-up" class="votes-dialog__section-title">{{ $t('votesDialog.largestUpvotes') }}</h3>
        <ul class="votes-grid">
          <li v-for="voter in biggestUpvotes" :key="voter.voter" class="votes-grid__item">
            <router-link :to="linkAccount(voter.voter)" class="votes-grid__link" :title="voterTitle(voter)">
              <q-avatar size="34px" class="votes-grid__avatar">
                <q-img :src="getHiveAvatarUrl(voter.voter)" :alt="$t('votesDialog.avatarAlt', { user: voter.voter })" />
              </q-avatar>
              <span class="votes-grid__name">@{{ voter.voter }}</span>
              <span class="votes-grid__meta">
                <span class="votes-grid__weight">{{ weightLabel(voter) }}</span>
                <span v-if="hasAmount(voter)" class="votes-grid__value" :class="valueTone(voter)">{{ amountPrimary(voter) }}</span>
              </span>
            </router-link>
          </li>
        </ul>
      </section>

      <section v-if="biggestDownvotes.length" aria-labelledby="votes-top-down">
        <h3 id="votes-top-down" class="votes-dialog__section-title">{{ $t('votesDialog.largestDownvotes') }}</h3>
        <ul class="votes-grid">
          <li v-for="voter in biggestDownvotes" :key="voter.voter" class="votes-grid__item">
            <router-link :to="linkAccount(voter.voter)" class="votes-grid__link votes-grid__link--down" :title="voterTitle(voter)">
              <q-avatar size="34px" class="votes-grid__avatar">
                <q-img :src="getHiveAvatarUrl(voter.voter)" :alt="$t('votesDialog.avatarAlt', { user: voter.voter })" />
              </q-avatar>
              <span class="votes-grid__name">@{{ voter.voter }}</span>
              <span class="votes-grid__meta">
                <span class="votes-grid__weight">{{ weightLabel(voter) }}</span>
                <span v-if="hasAmount(voter)" class="votes-grid__value" :class="valueTone(voter)">{{ amountPrimary(voter) }}</span>
              </span>
            </router-link>
          </li>
        </ul>
      </section>

      <div v-if="activeLoading" class="votes-dialog__empty" role="status">
        <q-spinner color="primary" size="20px" />
        <span>{{ $t('votesDialog.loadingVotes') }}</span>
      </div>
      <div v-else-if="activeError" class="votes-dialog__empty" role="alert">
        <q-icon name="cloud_off" size="22px" aria-hidden="true" />
        <span>{{ activeError }}</span>
        <q-btn flat dense no-caps color="primary" :label="$t('votesPage.retry')" @click="loadActiveVotes" />
      </div>

      <div v-if="!activeLoading && !activeError && !biggestUpvotes.length && !biggestDownvotes.length" class="votes-dialog__empty">
        <q-icon name="thumb_up_off_alt" size="22px" aria-hidden="true" />
        <span>{{ $t('votesDialog.noVotes') }}</span>
      </div>
    </div>

    <div v-else class="votes-dialog__table-wrap">
      <div v-if="activeLoading && pricedVotes.length" class="votes-dialog__inline-state" role="status">
        <q-spinner color="primary" size="16px" />
        <span>{{ $t('votesDialog.updatingVotes') }}</span>
      </div>
      <div v-else-if="activeError" class="votes-dialog__inline-state" role="alert">
        <q-icon name="cloud_off" size="18px" aria-hidden="true" />
        <span>{{ activeError }}</span>
        <q-btn flat dense no-caps color="primary" :label="$t('votesPage.retry')" @click="loadActiveVotes" />
      </div>
      <div v-if="valueLegend" class="votes-dialog__legend">
        <span>{{ valueLegend }}</span>
        <q-btn v-if="showValuationRetry" flat dense no-caps size="sm" color="primary" :label="$t('votesPage.retry')" @click="loadValuation" />
      </div>

      <q-table
        :rows="sortedVotes"
        :columns="voteColumns"
        row-key="voter"
        :rows-per-page-options="[0]"
        dense
        flat
        hide-bottom
        separator="horizontal"
        class="votes-dialog__table"
        :aria-label="$t('votesDialog.tableAria')"
      >
        <template #no-data>
          <div v-if="activeLoading" class="votes-dialog__empty votes-dialog__empty--table" role="status">
            <q-spinner color="primary" size="20px" />
            <span>{{ $t('votesDialog.loadingVotes') }}</span>
          </div>
          <div v-else-if="!activeError" class="votes-dialog__empty votes-dialog__empty--table">
            <q-icon name="thumb_up_off_alt" size="22px" aria-hidden="true" />
            <span>{{ $t('votesDialog.noVotes') }}</span>
          </div>
        </template>
        <template #body-cell-voter="props">
          <q-td :props="props">
            <router-link :to="linkAccount(props.row.voter)" class="votes-dialog__voter">@{{ props.row.voter }}</router-link>
          </q-td>
        </template>
        <template #body-cell-percent="props">
          <q-td :props="props" class="votes-dialog__num">{{ percentLabel(props.row.percent) }}</q-td>
        </template>
        <template #body-cell-value="props">
          <q-td :props="props" class="votes-dialog__num votes-dialog__value" :title="amountTitleText(props.row)">
            <span v-if="props.row.valueSource === 'signal'" class="votes-dialog__value-note">{{ $t('votesPage.payoutAfterPayout') }}</span>
            <template v-else-if="hasAmount(props.row)">
              <span class="votes-dialog__value-main" :class="valueTone(props.row)">{{ amountPrimary(props.row) }}</span>
              <span v-if="amountSecondary(props.row)" class="votes-dialog__value-sub">{{ amountSecondary(props.row) }}</span>
            </template>
            <span v-else class="votes-dialog__value-note">—</span>
          </q-td>
        </template>
        <template #body-cell-rshares="props">
          <q-td :props="props" class="votes-dialog__num" :title="props.row.rshares">{{ compactNumber(props.row.rshares) }}</q-td>
        </template>
        <template #body-cell-reputation="props">
          <q-td :props="props" class="votes-dialog__num">{{ reputationLabel(props.row.reputation) }}</q-td>
        </template>
        <template #body-cell-time="props">
          <q-td :props="props" :title="absoluteTime(props.row.time)">{{ relativeTime(props.row.time) }}</q-td>
        </template>
      </q-table>
    </div>
  </q-card>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import { formatNumber, t } from 'src/i18n'
import { formatReputation } from 'src/services/comments'
import { downvoteContext } from 'src/services/downvote/downvotes'
import { fetchActiveVotes } from 'src/services/account/accountDownvotes'
import { fetchMedianHistoryPrice, fetchRewardFund } from 'src/services/chain/chainData'
import { medianPrice } from 'src/services/network'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { normalizeVotes, postPayoutInfo, priceVotes, sumVoteValues } from 'src/services/voteBreakdown'
import { voteDirection } from 'src/utils/vote'

export default {
  name: 'votesDialog',
  data () {
    return {
      view: 'influencers',
      voteColumns: [
        { name: 'voter', label: t('votesPage.voter'), field: 'voter', sortable: true, align: 'left' },
        { name: 'percent', label: t('votesPage.weight'), field: 'percent', sortable: true, align: 'right' },
        { name: 'value', label: t('votesPage.value'), field: 'valueSort', sortable: true, align: 'right' },
        { name: 'rshares', label: 'Rshares', field: 'rshares', sortable: true, align: 'right' },
        { name: 'reputation', label: t('votesDialog.colReputation'), field: 'reputation', sortable: true, align: 'right' },
        { name: 'time', label: t('votesDialog.colWhen'), field: 'time', sortable: true, align: 'right' }
      ],
      activeVotes: [],
      activeLoaded: false,
      activeLoading: false,
      activeError: '',
      rewardFund: null,
      medianHistory: null,
      valuationLoading: false,
      valuationError: ''
    }
  },
  props: {
    // A post loaded from a partial cache/snapshot can arrive without vote
    // rows, so never require a populated array here.
    votes: { type: Array, required: false, default: () => [] },
    simple: { type: Boolean, required: false, default: false },
    author: { type: String, default: '' },
    permlink: { type: String, default: '' },
    // When supplied, each vote's value is its exact share of the post payout.
    post: { type: Object, required: false, default: null }
  },
  mounted () {
    if (this.needsVoteDetail && this.author && this.permlink) this.loadActiveVotes()
    this.loadValuation()
  },
  computed: {
    needsVoteDetail () {
      const votes = Array.isArray(this.votes) ? this.votes : []
      if (!votes.length) return true
      return votes.some(vote => {
        if (!vote || typeof vote !== 'object') return true
        const percent = vote.percent
        const hasPercent = percent !== undefined && percent !== null && percent !== '' && Number.isFinite(Number(percent))
        const time = vote.time
        const hasTime = (typeof time === 'string' && time.trim() !== '') ||
          (typeof time === 'number' && Number.isFinite(time) && time > 0)
        return !hasPercent || !hasTime
      })
    },
    hiveUsd () {
      return medianPrice(this.medianHistory).hiveUsd || 0
    },
    safeVotes () {
      return normalizeVotes(this.activeLoaded ? this.activeVotes : this.votes)
    },
    pricedVotes () {
      return priceVotes(this.safeVotes, {
        post: this.post,
        rewardFund: this.rewardFund,
        medianHistory: this.medianHistory
      })
    },
    hasPostShare () {
      return this.pricedVotes.some(vote => vote.valueSource === 'post' || vote.valueSource === 'signal')
    },
    voteValuesEstimated () {
      return this.pricedVotes.some(vote => vote.valueSource === 'estimate')
    },
    sortedVotes () {
      return [...this.pricedVotes].sort(this.sortByRshares)
    },
    upvotesOnly () { return this.pricedVotes.filter(v => voteDirection(v) === 1) },
    downvotesOnly () { return this.pricedVotes.filter(v => voteDirection(v) === -1) },
    unvotesOnly () { return this.pricedVotes.filter(v => voteDirection(v) === 0) },
    upvoteTotals () { return sumVoteValues(this.upvotesOnly) },
    downvoteTotals () { return sumVoteValues(this.downvotesOnly) },
    context () { return downvoteContext(this.pricedVotes) },
    totalRshares () {
      return this.upvotesOnly.reduce((sum, vote) => sum + (Number(vote.rshares) || 0), 0)
    },
    biggestUpvotes () {
      return [...this.upvotesOnly].sort(this.sortByRshares).slice(0, 10)
    },
    biggestDownvotes () {
      return [...this.downvotesOnly].sort(this.sortByRshares).slice(0, 10)
    },
    valueLegend () {
      if (!this.pricedVotes.length) return ''
      if (this.hasPostShare) {
        const info = postPayoutInfo(this.post)
        return this.$t(info.paid ? 'votesDialog.legendShareFinal' : 'votesDialog.legendSharePending', {
          amount: this.formatHbd(info.totalHbd)
        })
      }
      if (this.valuationLoading) return this.$t('votesDialog.legendEstimating')
      if (!this.voteValuesEstimated) return this.$t('votesDialog.legendUnavailable')
      if (this.hiveUsd <= 0) return this.$t('votesDialog.legendEstimatedNoPrice')
      return this.$t('votesDialog.legendEstimated')
    },
    showValuationRetry () {
      return !this.hasPostShare && !this.valuationLoading && !!this.valuationError
    }
  },
  methods: {
    async loadActiveVotes () {
      if (this.activeLoading) return
      this.activeLoading = true
      this.activeError = ''
      try {
        this.activeVotes = await fetchActiveVotes(this.author, this.permlink)
        this.activeLoaded = true
      } catch (error) {
        this.activeError = error?.message || this.$t('votesDialog.activeVotesError')
      } finally {
        this.activeLoading = false
      }
    },
    async loadValuation () {
      if (this.valuationLoading) return
      this.valuationLoading = true
      this.valuationError = ''
      try {
        const [fund, median] = await Promise.allSettled([
          fetchRewardFund('post'),
          fetchMedianHistoryPrice()
        ])
        if (fund.status === 'fulfilled') {
          this.rewardFund = fund.value || null
        } else {
          this.rewardFund = null
          this.valuationError = fund.reason?.message || this.$t('votesDialog.rewardFundError')
        }
        if (median.status === 'fulfilled') {
          this.medianHistory = median.value || null
        } else {
          this.medianHistory = null
          this.valuationError = this.valuationError || median.reason?.message || this.$t('votesDialog.priceFeedError')
        }
      } finally {
        this.valuationLoading = false
      }
    },
    sortByRshares (a, b) { return Math.abs(Number(b.rshares) || 0) - Math.abs(Number(a.rshares) || 0) },
    getHiveAvatarUrl (user) { return hiveAvatarUrl(user) },
    linkAccount (username) { return username ? '/@' + username : '/' },
    percentLabel (value) {
      const percent = Number(value)
      if (value === null || value === undefined || value === '' || !Number.isFinite(percent)) return '—'
      const scaled = percent / 100
      return (scaled > 0 ? '+' : '') + scaled + '%'
    },
    tidyNumber (value) {
      return formatNumber(Number(value || 0))
    },
    compactNumber (value) {
      const number = Number(value) || 0
      const sign = number < 0 ? '-' : ''
      const abs = Math.abs(number)
      if (abs >= 1e12) return sign + (abs / 1e12).toFixed(1) + 'T'
      if (abs >= 1e9) return sign + (abs / 1e9).toFixed(1) + 'B'
      if (abs >= 1e6) return sign + (abs / 1e6).toFixed(1) + 'M'
      if (abs >= 1e3) return sign + (abs / 1e3).toFixed(1) + 'K'
      return String(number)
    },
    weightLabel (vote) {
      const raw = vote && vote.percent !== undefined && vote.percent !== null && vote.percent !== '' ? Number(vote.percent) : NaN
      if (!Number.isFinite(raw)) return ''
      return this.percentLabel(raw)
    },
    relativeTime (value) {
      if (!value) return '—'
      return dayjs.utc(value).fromNow()
    },
    absoluteTime (value) {
      if (!value) return ''
      const time = dayjs.utc(value)
      if (!time.isValid()) return ''
      return time.format('YYYY-MM-DD HH:mm [UTC]')
    },
    reputationLabel (value) {
      // bridge/condenser expose reputation as an offset log score.
      const raw = Number(value)
      if (!Number.isFinite(raw) || raw === 0) return '—'
      return formatReputation(raw)
    },
    formatUsd (value, signed = true) {
      if (value === null || value === undefined) return '—'
      const number = Number(value)
      if (!Number.isFinite(number) || number === 0) return '—'
      const abs = Math.abs(number)
      const amount = abs >= 0.01 ? abs.toFixed(2) : abs >= 0.0001 ? abs.toFixed(4) : '<0.0001'
      const sign = signed ? (number < 0 ? '-' : '+') : ''
      return sign + '$' + amount
    },
    formatHive (value, signed = true) {
      if (value === null || value === undefined) return '—'
      const number = Number(value)
      if (!Number.isFinite(number) || number === 0) return '—'
      const abs = Math.abs(number)
      let amount
      if (abs >= 1000) amount = formatNumber(abs, { maximumFractionDigits: 0 })
      else if (abs >= 0.01) amount = abs.toFixed(2)
      else if (abs >= 0.0001) amount = abs.toFixed(4)
      else amount = '<0.0001'
      const sign = signed ? (number < 0 ? '-' : '+') : ''
      return sign + amount + ' HIVE'
    },
    formatHbd (value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number === 0) return '—'
      return number.toFixed(2) + ' HBD'
    },
    summaryValueLabel (totals, signed) {
      const parts = []
      if (totals.hive !== null) parts.push(this.formatHive(totals.hive, signed))
      if (totals.usd !== null) parts.push('(' + this.formatUsd(totals.usd, signed) + ')')
      if (!parts.length) return '—'
      return (this.voteValuesEstimated ? '≈ ' : '') + parts.join(' ')
    },
    hasAmount (vote) {
      const usd = vote?.valueUsd
      const hive = vote?.valueHive
      return (typeof usd === 'number' && Number.isFinite(usd) && usd !== 0) ||
        (typeof hive === 'number' && Number.isFinite(hive) && hive !== 0)
    },
    amountPrimary (vote) {
      if (!this.hasAmount(vote)) return '—'
      if (typeof vote.valueUsd === 'number' && Number.isFinite(vote.valueUsd) && vote.valueUsd !== 0) {
        return this.formatUsd(vote.valueUsd)
      }
      return this.formatHive(vote.valueHive)
    },
    amountSecondary (vote) {
      if (!this.hasAmount(vote)) return ''
      const usd = vote.valueUsd
      const hive = vote.valueHive
      if (typeof usd === 'number' && Number.isFinite(usd) && usd !== 0 &&
        typeof hive === 'number' && Number.isFinite(hive) && hive !== 0) {
        return this.formatHive(hive)
      }
      return ''
    },
    amountTitleText (vote) {
      if (vote?.valueSource === 'signal') return this.$t('votesDialog.titleSignal')
      if (!this.hasAmount(vote)) return ''
      const parts = []
      if (typeof vote.valueUsd === 'number' && Number.isFinite(vote.valueUsd) && vote.valueUsd !== 0) {
        parts.push(this.formatUsd(vote.valueUsd))
      }
      if (typeof vote.valueHive === 'number' && Number.isFinite(vote.valueHive) && vote.valueHive !== 0) {
        parts.push(this.formatHive(vote.valueHive))
      }
      let basis
      if (vote.valueSource === 'post') {
        const paid = postPayoutInfo(this.post).paid
        basis = paid ? this.$t('votesDialog.basisFinal') : this.$t('votesDialog.basisPending')
      } else {
        basis = this.$t('votesDialog.basisEstimated')
      }
      return parts.join(' ') + ' · ' + basis
    },
    valueTone (vote) {
      const value = this.hasAmount(vote)
        ? (vote.valueUsd ?? vote.valueHive)
        : vote?.rshares
      const number = Number(value)
      if (number < 0) return 'votes-dialog__tone--down'
      if (number > 0) return 'votes-dialog__tone--up'
      return ''
    },
    voterTitle (vote) {
      const parts = ['@' + vote.voter]
      const weight = this.weightLabel(vote)
      if (weight) parts.push(weight)
      const amount = this.amountTitleText(vote)
      if (amount) parts.push(amount)
      return parts.join(' · ')
    }
  }
}
</script>

<style scoped>
.votes-dialog {
  width: min(720px, 96vw);
  max-height: min(84vh, 780px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.votes-dialog__head,
.votes-dialog__summary,
.votes-dialog__context,
.votes-dialog__tabs {
  flex: 0 0 auto;
}

.votes-dialog__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-4) var(--space-2);
}

.votes-dialog__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.votes-dialog__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.25;
}

.votes-dialog__close {
  color: var(--c-text-subtle);
}

.votes-dialog__summary {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0 var(--space-4) var(--space-3);
}

.votes-summary {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.25rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.votes-summary strong {
  color: var(--c-text);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.votes-summary--up {
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  color: var(--c-positive);
}

.votes-summary--up .q-icon,
.votes-summary--up strong {
  color: var(--c-positive);
}

.votes-summary--down {
  border-color: color-mix(in srgb, var(--c-negative) 35%, transparent);
}

.votes-summary--down .q-icon,
.votes-summary--down strong {
  color: var(--c-negative);
}

.votes-summary--muted .q-icon {
  color: var(--c-text-faint);
}

.votes-summary--value strong {
  font-variant-numeric: tabular-nums;
}

.votes-summary--value span {
  color: var(--c-text-muted);
}

.votes-dialog__context {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.9rem;
  padding: 0.45rem 0.75rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.votes-dialog__context strong {
  color: var(--c-text);
}

.votes-dialog__tabs {
  padding: 0 var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
}

.votes-dialog__body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-4);
  overflow-y: auto;
}

.votes-dialog__section-title {
  margin: 0 0 var(--space-2);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.votes-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.votes-grid__link {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  padding: 0.35rem 0.5rem 0.35rem 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text);
  text-decoration: none;
}

.votes-grid__link:hover {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
  text-decoration: none;
}

.votes-grid__avatar {
  flex: none;
  border: 1px solid color-mix(in srgb, var(--c-text) 10%, transparent);
}

.votes-grid__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: inherit;
  font-size: var(--fs-xs);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.votes-grid__meta {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.05rem;
  line-height: 1.15;
}

.votes-grid__weight {
  flex: none;
  color: var(--c-positive);
  font-size: var(--fs-2xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.votes-grid__value {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.votes-grid__link--down .votes-grid__weight {
  color: var(--c-negative);
}

.votes-dialog__tone--up {
  color: var(--c-positive);
}

.votes-dialog__tone--down {
  color: var(--c-negative);
}

.votes-dialog__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  padding: var(--space-6) var(--space-4);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  text-align: center;
}

.votes-dialog__empty--table {
  width: 100%;
}

.votes-dialog__table-wrap {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

.votes-dialog__inline-state {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem var(--space-4);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.votes-dialog__legend {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem var(--space-4);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.votes-dialog__table {
  min-width: 560px;
  font-size: var(--fs-xs);
}

.votes-dialog__table :deep(.q-table__middle) {
  overflow: visible;
}

.votes-dialog__table :deep(thead tr th) {
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--c-surface-2);
}

.votes-dialog__voter {
  color: var(--c-link);
  text-decoration: none;
}

.votes-dialog__num {
  font-variant-numeric: tabular-nums;
}

.votes-dialog__value {
  white-space: nowrap;
  line-height: 1.25;
}

.votes-dialog__value-main,
.votes-dialog__value-sub {
  display: block;
}

.votes-dialog__value-main {
  font-weight: 600;
}

.votes-dialog__value-sub,
.votes-dialog__value-note {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}
</style>
