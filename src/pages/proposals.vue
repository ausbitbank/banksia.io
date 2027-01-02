<template>
  <q-page class="proposals-page">
    <div class="proposals-wrap">
      <header class="proposals-header">
        <h1 class="page-title">{{ $t('proposals.pageTitle') }}</h1>
        <p class="page-intro">
          {{ $t('proposals.introBefore') }}
          <router-link to="/@hive.fund">@hive.fund</router-link>{{ $t('proposals.introAfter') }}
        </p>
      </header>

      <section class="funding-stats" :aria-label="$t('proposals.fundingSummaryAria')">
        <div class="funding-stat">
          <div class="funding-stat__label">{{ $t('proposals.paidToProjects') }}</div>
          <div class="funding-stat__value">
              {{ ledgerReady ? formatCompactHbd(ledger.totals.grantsHbd) : '—' }} <span>HBD</span>
              <template v-if="ledgerReady && ledger.totals.grantsHive > 0">
                + {{ formatCompactHbd(ledger.totals.grantsHive) }} <span>HIVE</span>
              </template>
          </div>
          <div class="funding-stat__hint">
            <template v-if="ledgerReady">{{ $t('proposals.fundedSince', { count: ledger.totals.fundedProposals, year: ledgerStartYear }) }}</template>
            <template v-else>{{ $t('proposals.ledgerUnavailable') }}</template>
          </div>
        </div>
        <div class="funding-stat">
          <div class="funding-stat__label">{{ $t('proposals.dailyGrants') }}</div>
          <div class="funding-stat__value">
            {{ loading ? '—' : formatHbd(summary.dailyFunded) }} <span>HBD</span>
            <template v-if="summary.dailyFundedHive > 0">+ {{ formatHbd(summary.dailyFundedHive) }} <span>HIVE</span></template>
          </div>
          <div class="funding-stat__hint">{{ $t('proposals.acrossActiveGrants') }}</div>
          <div class="funding-stat__bar" aria-hidden="true">
            <span class="funding-stat__bar-fill" :style="{ width: grantUtilization + '%' }" />
          </div>
          <div class="funding-stat__hint">
            {{ $t('proposals.utilizationHint', { percent: grantUtilizationLabel, cap: formatHbd(summary.maxDailyBudget) }) }}
          </div>
        </div>
        <div class="funding-stat">
          <div class="funding-stat__label">{{ $t('proposals.fundBalance') }}</div>
          <div class="funding-stat__value">{{ fundAccountReady ? formatHbd(summary.totalBudget) : '—' }} <span>HBD</span></div>
          <div class="funding-stat__hint">{{ $t('proposals.fundBalanceHint') }}</div>
        </div>
        <div class="funding-stat">
          <div class="funding-stat__label">{{ $t('proposals.stabilizer') }}</div>
          <div class="funding-stat__value">{{ loading ? '—' : formatHbd(summary.hbdStabilizerDaily) }} <span>HBD/day</span></div>
          <div class="funding-stat__hint">
            <template v-if="ledgerReady">
              {{ formatCompactHbd(ledger.totals.stabilizerHbd) }} HBD
              <template v-if="ledger.totals.stabilizerHive > 0">+ {{ formatCompactHbd(ledger.totals.stabilizerHive) }} HIVE</template>
              {{ $t('proposals.returnedSince', { year: ledgerStartYear }) }}
              <router-link to="/hbdstabilizer">{{ $t('proposals.netPosition') }}</router-link>
            </template>
            <template v-else>{{ $t('proposals.dailyToStabilizer') }}</template>
          </div>
        </div>
      </section>

      <div v-if="ledgerReady" class="proposals-ledger-note">
        <q-icon name="database" size="14px" aria-hidden="true" />
        <span>
          {{ $t('proposals.ledgerSnapshot', { label: ledgerGeneratedLabel }) }} ·
          {{ formatCompactHbd(ledger.totals.grantsHbd) }} HBD
          <template v-if="ledger.totals.grantsHive > 0">+ {{ formatCompactHbd(ledger.totals.grantsHive) }} HIVE</template>
          {{ $t('proposals.ledgerPaidToProjects') }} ·
          {{ $t('proposals.ledgerAllocatedStabilizer', { amount: formatCompactHbd(ledger.totals.stabilizerHbd) }) }} ·
          {{ $t('proposals.ledgerData') }} <a :href="ledgerCredit.url" target="_blank" rel="noopener noreferrer">HafSQL</a>
          {{ $t('proposals.ledgerBy') }} <router-link to="/@mahdiyari">@mahdiyari</router-link> ·
          <router-link :to="{ path: '/proposals', query: { search: 'mahdiyari' } }">{{ $t('proposals.seeDhfProposals') }}</router-link>
        </span>
      </div>
      <div v-else-if="ledgerError" class="proposals-ledger-note proposals-ledger-note--warning">
        <q-icon name="info_outline" size="14px" aria-hidden="true" />
        <span>{{ ledgerError }} {{ $t('proposals.ledgerFallback') }}</span>
      </div>

      <div class="proposals-viewbar">
        <q-btn-toggle
          v-model="view"
          no-caps
          unelevated
          toggle-color="primary"
          color="blue-grey-10"
          text-color="blue-grey-3"
          :options="viewOptions"
          class="proposals-viewbar__toggle"
          :aria-label="$t('proposals.viewToggleAria')"
        />
        <span class="proposals-viewbar__hint">
          <template v-if="view === 'proposals'">{{ $t('proposals.viewProposalsHint') }}</template>
          <template v-else>{{ $t('proposals.viewInsightsHint') }}</template>
        </span>
      </div>

      <q-card v-if="view === 'insights' && loading" flat bordered class="proposals-state">
        <q-spinner-puff color="primary" size="2.4em" :aria-label="$t('proposals.loadingInsightsAria')" />
        <div class="q-mt-sm text-caption">{{ $t('proposals.loadingInsights') }}</div>
      </q-card>
      <q-card v-else-if="view === 'insights' && loadError" flat bordered class="proposals-state proposals-state--error">
        <q-icon name="error_outline" size="2em" color="orange" aria-hidden="true" />
        <div class="q-mt-sm">{{ loadError }}</div>
        <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('proposals.retry')" class="q-mt-sm" @click="load" />
      </q-card>

      <proposal-analytics
        v-if="view === 'insights' && !loading && !loadError && proposals.length"
        :proposals="proposals"
        :global-props="globalProps"
        :return-votes="returnProposalVotes"
        :summary="summary"
        :ledger="ledger"
        :ledger-loading="ledgerLoading"
        :ledger-error="ledgerError"
        @select-receiver="onSelectReceiver"
        @select-category="onSelectCategory"
      />

      <template v-if="view === 'proposals'">
      <section v-if="!loading && !loadError && proposals.length" class="proposals-governance" :aria-label="$t('proposals.governanceAria')">
        <div class="proposals-snapshot">
          <div class="proposals-snapshot__head">
            <div>
              <h2 class="section-title">{{ $t('proposals.thresholdSnapshotTitle') }}</h2>
              <p class="proposal-section__note">{{ $t('proposals.thresholdSnapshotNote') }}</p>
            </div>
            <q-select
              v-model="selectedSnapshotId"
              dense
              outlined
              emit-value
              map-options
              :options="snapshotOptions"
              class="proposals-snapshot__select"
              :label="$t('proposals.proposalLabel')"
              :aria-label="$t('proposals.proposalSelectAria')"
            />
          </div>
          <proposal-threshold-panel
            v-if="snapshotProposal"
            :proposal="snapshotProposal"
            :return-votes="returnProposalVotes"
            :voted="isVoted(snapshotProposal.id)"
          />
        </div>

        <governance-renewal-center
          :account="votingAccount"
          :proposals="proposals"
          :voted-proposal-ids="votedProposalIds"
          @renewed="onRenewalQueued"
        />

        <governance-journal v-if="loggedInUser" :account="votingAccount || loggedInUser" />
      </section>

      <q-card flat bordered class="proposals-controls" id="proposal-list">
        <q-tabs
          v-model="tab"
          dense
          align="left"
          narrow-indicator
          class="proposals-tabs"
          active-color="primary"
          indicator-color="primary"
          mobile-arrows
          :aria-label="$t('proposals.filterAria')"
        >
          <q-tab name="all" :label="$t('proposals.tabAll')" />
          <q-tab name="active" :label="$t('proposals.tabActive')" />
          <q-tab name="upcoming" :label="$t('proposals.tabUpcoming')" />
          <q-tab name="expired" :label="$t('proposals.tabExpired')" />
          <q-tab v-if="loggedInUser" name="voted" :label="$t('proposals.tabVoted')" />
        </q-tabs>

        <q-card-section class="q-pt-none">
          <div class="row q-col-gutter-md items-center">
            <div class="col-12 col-sm-5 col-md-4">
              <q-select
                v-model="sort"
                :options="sortOptions"
                emit-value
                map-options
                outlined
                dense
                :label="$t('proposals.sortLabel')"
                options-dense
              />
            </div>
            <div class="col-12 col-sm-7 col-md-8">
              <q-input
                v-model="search"
                outlined
                dense
                clearable
                :label="$t('proposals.searchLabel')"
                :aria-label="$t('proposals.searchLabel')"
              >
                <template #prepend>
                  <q-icon name="search" aria-hidden="true" />
                </template>
              </q-input>
            </div>
          </div>
        </q-card-section>
      </q-card>

      <div v-if="receiver || category" class="proposals-filters" role="group" :aria-label="$t('proposals.activeFiltersAria')">
        <q-chip
          v-if="receiver"
          removable
          dense
          color="blue-grey-9"
          text-color="white"
          icon="person"
          @remove="clearReceiverFilter"
        >
          {{ $t('proposals.receiverChip', { receiver }) }}
        </q-chip>
        <q-chip
          v-if="category"
          removable
          dense
          color="blue-grey-9"
          text-color="white"
          icon="sell"
          @remove="clearCategoryFilter"
        >
          {{ $t('proposals.categoryChip', { category }) }}
        </q-chip>
        <q-btn flat dense no-caps color="primary" icon="clear_all" :label="$t('proposals.clearFilters')" @click="clearFilters" />
      </div>

      <div class="proposals-count" aria-live="polite">
        <template v-if="!loading && !loadError">
          {{ $t('proposals.showingCount', { shown: renderedProposalCount, total: visibleProposals.length }) }}
          <span v-if="returnProposalVotes > 0 && hpReady">{{ $t('proposals.returnThreshold', { hp: formatHp(returnVotesHp) }) }}</span>
        </template>
      </div>

      <div v-if="loading" class="proposals-state">
        <q-spinner-puff color="primary" size="2.4em" :aria-label="$t('proposals.loadingProposalsAria')" />
        <div class="q-mt-sm text-caption">{{ $t('proposals.loadingProposals') }}</div>
      </div>

      <q-card v-else-if="loadError" flat bordered class="proposals-state proposals-state--error">
        <q-icon name="error_outline" size="2em" color="orange" aria-hidden="true" />
        <div class="q-mt-sm">{{ loadError }}</div>
        <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('proposals.retry')" class="q-mt-sm" @click="load" />
      </q-card>

      <q-card v-else-if="visibleProposals.length === 0" flat bordered class="proposals-state">
        <q-icon name="search_off" size="2em" color="grey" aria-hidden="true" />
        <div class="q-mt-sm">
          {{ tab === 'voted' ? $t('proposals.noVotedProposals') : $t('proposals.noMatchingProposals') }}
        </div>
        <q-btn
          v-if="search || tab !== 'all'"
          flat
          dense
          no-caps
          color="primary"
          icon="clear"
          :label="$t('proposals.clearFilters')"
          class="q-mt-sm"
          @click="clearFilters"
        />
      </q-card>

      <template v-else>
        <section v-if="fundedProposals.length" class="proposal-section" aria-labelledby="funded-heading">
          <h2 id="funded-heading" class="section-title proposal-section__title">{{ $t('proposals.fundedTitle') }}</h2>
          <p class="proposal-section__note">
            {{ $t('proposals.fundedNote') }}
            <span v-if="returnProposalVotes > 0">{{ $t('proposals.fundedReturnNote') }}</span>
          </p>
          <div class="proposal-grid">
            <proposal-card
              v-for="proposal in fundedProposals"
              :key="proposal.id"
              :p="proposal"
              :return-proposal-votes="returnProposalVotes"
              :ledger-as-of="ledgerDataThrough"
              :voted="isVoted(proposal.id)"
              @vote="onVote"
            />
          </div>
        </section>

        <section v-if="otherProposals.length" class="proposal-section" aria-labelledby="other-heading">
          <h2 id="other-heading" class="section-title proposal-section__title">{{ $t('proposals.otherTitle') }}</h2>
          <p class="proposal-section__note">{{ $t('proposals.otherNote') }}</p>
          <div class="proposal-grid">
            <proposal-card
              v-for="proposal in otherProposals"
              :key="proposal.id"
              :p="proposal"
              :return-proposal-votes="returnProposalVotes"
              :ledger-as-of="ledgerDataThrough"
              :voted="isVoted(proposal.id)"
              @vote="onVote"
            />
          </div>
        </section>

        <section v-if="expiredProposals.length" class="proposal-section" aria-labelledby="expired-heading">
          <h2 id="expired-heading" class="section-title proposal-section__title">{{ $t('proposals.expiredTitle') }}</h2>
          <p class="proposal-section__note">{{ $t('proposals.expiredNote') }}</p>
          <infinite-scroll
            :can-load="tab === 'expired' && expiredLimit < expiredProposals.length"
            @load="expiredLimit += 24"
          >
            <div class="proposal-grid">
              <proposal-card
                v-for="proposal in expiredVisible"
                :key="proposal.id"
                :p="proposal"
                :return-proposal-votes="returnProposalVotes"
                :ledger-as-of="ledgerDataThrough"
                :voted="isVoted(proposal.id)"
                @vote="onVote"
              />
            </div>
          </infinite-scroll>
          <div v-if="tab !== 'expired'" class="proposal-section__more">
            <q-btn
              flat
              no-caps
              color="primary"
              icon="history"
              :label="$t('proposals.viewAllExpired', { count: expiredProposals.length })"
              @click="tab = 'expired'"
            />
          </div>
        </section>
      </template>
      </template>
    </div>
  </q-page>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import ProposalCard from 'components/ProposalCard.vue'
import ProposalAnalytics from 'components/proposal/ProposalAnalytics.vue'
import ProposalThresholdPanel from 'components/governance/ProposalThresholdPanel.vue'
import GovernanceRenewalCenter from 'components/governance/GovernanceRenewalCenter.vue'
import GovernanceJournal from 'components/governance/GovernanceJournal.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { t } from 'src/i18n'
import {
  listProposals,
  getVoterVoteIds,
  fundingSummary,
  filterProposals,
  sortProposals,
  proposalPhase,
  assetAmount,
  voteValueHp,
  formatHbd,
  formatHp,
  formatProposalNumber
} from 'src/services/proposals'
import {
  formatCompactHbd,
  ledgerSnapshotLabel,
  loadDhfLedger,
  mergeLedgerIntoProposals
} from 'src/services/dhfLedger'

const VALID_TABS = ['all', 'active', 'upcoming', 'expired', 'voted']
const VALID_SORTS = ['votes', 'daily', 'request', 'paid', 'newest', 'ending']

export default {
  name: 'Proposals',
  components: {
    ProposalCard,
    ProposalAnalytics,
    ProposalThresholdPanel,
    GovernanceRenewalCenter,
    GovernanceJournal,
    infiniteScroll: defineAsyncComponent(() => import('components/ui/InfiniteScroll.vue'))
  },
  data () {
    const query = this.$route?.query || {}
    return {
      proposals: [],
      votedIds: new Set(),
      voterVotesFor: null,
      snapshotProposalId: null,
      loading: true,
      loadError: null,
      view: query.view === 'insights' ? 'insights' : 'proposals',
      tab: VALID_TABS.includes(query.tab) ? query.tab : 'all',
      sort: VALID_SORTS.includes(query.sort) ? query.sort : 'votes',
      search: typeof query.search === 'string' ? query.search : '',
      receiver: typeof query.receiver === 'string' ? query.receiver.replace(/^@/, '') : '',
      category: typeof query.category === 'string' ? query.category : '',
      ledger: null,
      ledgerLoading: true,
      ledgerError: '',
      expiredLimit: 24,
      loadToken: 0,
      sortOptions: [
        { label: t('proposals.sortMostVotes'), value: 'votes' },
        { label: t('proposals.sortHighestDaily'), value: 'daily' },
        { label: t('proposals.sortLargestRequest'), value: 'request' },
        { label: t('proposals.sortMostPaid'), value: 'paid' },
        { label: t('proposals.sortNewest'), value: 'newest' },
        { label: t('proposals.sortEndingSoon'), value: 'ending' }
      ],
      viewOptions: [
        { label: t('proposals.viewProposals'), value: 'proposals' },
        { label: t('proposals.viewInsights'), value: 'insights' }
      ],
      queryTimer: null
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    votingAccount () {
      return this.loggedInUser ? this.$hiveStore.accounts[this.loggedInUser] || null : null
    },
    votedProposalIds () {
      return this.votedIds instanceof Set ? [...this.votedIds] : []
    },
    snapshotCandidates () {
      const current = this.proposals.filter(proposal => {
        if (Number(proposal.id) === 0) return true
        const phase = proposalPhase(proposal)
        return phase === 'active' || phase === 'upcoming'
      })
      const ranked = current
        .filter(proposal => Number(proposal.id) !== 0)
        .sort((a, b) => (Number(b.total_votes) || 0) - (Number(a.total_votes) || 0))
      const returnProposal = current.find(proposal => Number(proposal.id) === 0)
      return returnProposal ? [...ranked, returnProposal] : ranked
    },
    snapshotOptions () {
      return this.snapshotCandidates.map(proposal => {
        const id = Number(proposal.id)
        const subject = String(proposal.subject || '').trim()
        const short = subject.length > 64 ? subject.slice(0, 61) + '…' : subject
        return {
          label: (id === 0 ? t('proposals.returnProposal') : t('proposals.numberedProposal', { id, subject: short })),
          value: id
        }
      })
    },
    selectedSnapshotId: {
      get () {
        if (this.snapshotOptions.some(option => option.value === Number(this.snapshotProposalId))) {
          return Number(this.snapshotProposalId)
        }
        return this.snapshotOptions.length ? this.snapshotOptions[0].value : null
      },
      set (value) {
        this.snapshotProposalId = Number(value)
      }
    },
    snapshotProposal () {
      return this.snapshotCandidates.find(proposal => Number(proposal.id) === Number(this.selectedSnapshotId)) || null
    },
    globalProps () {
      return this.$hiveStore.globalProps
    },
    hpReady () {
      const props = this.globalProps
      return Boolean(props && props.total_vesting_shares && props.total_vesting_fund_hive)
    },
    daoAccount () {
      return this.$hiveStore.accounts['hive.fund']
    },
    fundAccountReady () {
      return this.daoAccount !== undefined
    },
    fundHbdBalance () {
      return assetAmount(this.daoAccount?.hbd_balance)
    },
    returnProposalVotes () {
      const proposal = this.proposals.find(item => Number(item.id) === 0)
      return proposal ? Number(proposal.total_votes) || 0 : 0
    },
    returnVotesHp () {
      return voteValueHp({ total_votes: this.returnProposalVotes }, this.globalProps)
    },
    summary () {
      return fundingSummary(this.proposals, this.globalProps, {
        fundHbdBalance: this.fundHbdBalance,
        returnVotes: this.returnProposalVotes
      })
    },
    ledgerReady () {
      return Boolean(this.ledger?.totals)
    },
    ledgerStartYear () {
      return String(this.ledger?.period?.from || '2020').slice(0, 4)
    },
    ledgerGeneratedLabel () {
      return ledgerSnapshotLabel(this.ledger) || t('proposals.unknown')
    },
    ledgerDataThrough () {
      return this.ledger?.dataThrough || this.ledger?.watermark?.paidAt || this.ledger?.generatedAt || ''
    },
    ledgerCredit () {
      return this.ledger?.credit || {
        url: 'https://mahdiyari.gitlab.io/hafsql/',
        proposals: '/proposals?search=mahdiyari'
      }
    },
    grantUtilization () {
      const max = Number(this.summary.maxDailyBudget) || 0
      if (!max) return 0
      return Math.min(100, (Number(this.summary.dailyFunded) || 0) / max * 100)
    },
    grantUtilizationLabel () {
      return formatProposalNumber(this.grantUtilization, 1) + '%'
    },
    proposalsWithLedger () {
      return mergeLedgerIntoProposals(this.proposals, this.ledger)
    },
    categoryProposalSet () {
      if (!this.category || !this.ledger) return null
      return new Set(
        this.ledger.byProposal
          .filter(row => row.category === this.category)
          .map(row => Number(row.id))
      )
    },
    visibleProposals () {
      const filtered = filterProposals(this.proposalsWithLedger, {
        tab: this.tab,
        search: this.search,
        votedIds: this.votedIds,
        receiver: this.receiver,
        proposalIdSet: this.categoryProposalSet
      })
      return sortProposals(filtered, this.sort)
    },
    currentProposals () {
      return this.visibleProposals.filter(proposal => proposalPhase(proposal) !== 'expired')
    },
    fundedProposals () {
      return this.currentProposals.filter(proposal => {
        if (Number(proposal.id) === 0) return true
        return proposalPhase(proposal) === 'active' &&
          Number(proposal.total_votes) >= this.returnProposalVotes
      })
    },
    otherProposals () {
      return this.currentProposals.filter(proposal => {
        if (Number(proposal.id) === 0) return false
        return proposalPhase(proposal) !== 'active' ||
          Number(proposal.total_votes) < this.returnProposalVotes
      })
    },
    expiredProposals () {
      return this.visibleProposals.filter(proposal => proposalPhase(proposal) === 'expired')
    },
    expiredVisible () {
      const limit = this.tab === 'expired' ? this.expiredLimit : 12
      return this.expiredProposals.slice(0, limit)
    },
    renderedProposalCount () {
      return this.currentProposals.length + this.expiredVisible.length
    }
  },
  watch: {
    loggedInUser (username) {
      if (username) {
        this.loadVoterVotes(username)
      } else {
        this.votedIds = new Set()
        this.voterVotesFor = null
        if (this.tab === 'voted') this.tab = 'all'
      }
    },
    tab () {
      this.expiredLimit = 24
      this.syncQuery()
    },
    sort () {
      this.syncQuery()
    },
    search () {
      this.syncQuery()
    },
    view () {
      this.syncQuery()
    },
    receiver () {
      this.syncQuery()
    },
    category () {
      this.syncQuery()
    },
    '$route.query': {
      deep: true,
      handler (query) {
        const view = query.view === 'insights' ? 'insights' : 'proposals'
        const tab = VALID_TABS.includes(query.tab) ? query.tab : 'all'
        const sort = VALID_SORTS.includes(query.sort) ? query.sort : 'votes'
        const search = typeof query.search === 'string' ? query.search : ''
        const receiver = typeof query.receiver === 'string' ? query.receiver.replace(/^@/, '') : ''
        const category = typeof query.category === 'string' ? query.category : ''
        if (view !== this.view) this.view = view
        if (tab !== this.tab) this.tab = tab
        if (sort !== this.sort) this.sort = sort
        if (search !== this.search) this.search = search
        if (receiver !== this.receiver) this.receiver = receiver
        if (category !== this.category) this.category = category
      }
    }
  },
  mounted () {
    setPageMeta({
      title: t('proposals.metaTitle'),
      description: t('proposals.metaDescription'),
      url: this.$route.path
    })

    if (this.daoAccount === undefined) this.$hiveStore.getAccount('hive.fund')
    if (this.globalProps.empty) this.$hiveStore.getGlobalProps()
    if (!this.loggedInUser && this.tab === 'voted') this.tab = 'all'

    this.load()
    this.loadLedger()
  },
  beforeUnmount () {
    if (this.queryTimer) clearTimeout(this.queryTimer)
  },
  methods: {
    formatHbd,
    formatHp,
    formatCompactHbd,
    formatProposalNumber,
    async loadLedger () {
      this.ledgerLoading = true
      this.ledgerError = ''
      const ledger = await loadDhfLedger().catch(() => null)
      if (ledger) {
        this.ledger = ledger
      } else {
        this.ledgerError = t('proposals.ledgerError')
      }
      this.ledgerLoading = false
    },
    scrollToList () {
      this.$nextTick(() => {
        const target = document.getElementById('proposal-list')
        if (target && typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
      })
    },
    onSelectReceiver (account) {
      const name = String(account || '').trim().replace(/^@/, '')
      if (!name) return
      this.receiver = name
      this.category = ''
      this.tab = 'all'
      this.search = ''
      this.view = 'proposals'
      this.scrollToList()
    },
    onSelectCategory (category) {
      if (!category) return
      this.category = category
      this.receiver = ''
      this.tab = 'all'
      this.search = ''
      this.view = 'proposals'
      this.scrollToList()
    },
    clearReceiverFilter () {
      this.receiver = ''
    },
    clearCategoryFilter () {
      this.category = ''
    },
    async load () {
      const token = ++this.loadToken
      this.loading = true
      this.loadError = null
      const username = this.loggedInUser

      try {
        const needsAccount = Boolean(username && !this.$hiveStore.accounts[username])
        const [proposals, votedIds] = await Promise.all([
          listProposals(),
          username ? getVoterVoteIds(username).catch(() => new Set()) : Promise.resolve(new Set()),
          needsAccount ? this.$hiveStore.getAccount(username).catch(() => null) : Promise.resolve(null)
        ])
        // A login change while the reads were pending must not paint the
        // previous account's vote set (or its loading state) onto the new one.
        if (token !== this.loadToken || username !== this.loggedInUser) return
        this.proposals = proposals
        this.votedIds = votedIds
        this.voterVotesFor = username || null
      } catch {
        if (token !== this.loadToken) return
        this.loadError = t('proposals.loadError')
        this.$q.notify({ type: 'negative', message: t('proposals.loadErrorToast') })
      } finally {
        if (token === this.loadToken) this.loading = false
      }
    },
    async loadVoterVotes (username) {
      if (this.voterVotesFor === username) return
      try {
        const ids = await getVoterVoteIds(username)
        if (this.loggedInUser !== username) return
        this.votedIds = ids
        this.voterVotesFor = username
      } catch {
        // Voting still works without the initial voted state; the queue is the
        // source of truth for newly queued votes.
      }
    },
    isVoted (id) {
      return this.votedIds.has(Number(id))
    },
    onVote ({ proposal, approve }) {
      const next = new Set(this.votedIds)
      const id = Number(proposal.id)
      if (approve) next.add(id)
      else next.delete(id)
      this.votedIds = next
    },
    onRenewalQueued () {
      this.$q.notify({ type: 'info', message: t('proposals.renewalQueued') })
    },
    clearFilters () {
      this.tab = 'all'
      this.search = ''
      this.receiver = ''
      this.category = ''
    },
    syncQuery () {
      if (this.queryTimer) clearTimeout(this.queryTimer)
      this.queryTimer = setTimeout(() => {
        const query = { ...this.$route.query }
        if (this.view !== 'proposals') query.view = this.view
        else delete query.view
        if (this.tab !== 'all') query.tab = this.tab
        else delete query.tab
        if (this.sort !== 'votes') query.sort = this.sort
        else delete query.sort
        if (this.search) query.search = this.search
        else delete query.search
        if (this.receiver) query.receiver = this.receiver
        else delete query.receiver
        if (this.category) query.category = this.category
        else delete query.category

        this.$router.replace({ query }).catch(() => {})
      }, 250)
    }
  }
}
</script>

<style scoped>
.proposals-page {
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.proposals-wrap {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
}

.proposals-governance {
  display: grid;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.proposals-snapshot__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.proposals-snapshot__select {
  min-width: 240px;
  max-width: 100%;
}

.proposals-header {
  text-align: center;
  margin-bottom: var(--space-5);
}

.funding-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}

.funding-stat {
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  min-width: 0;
}

.funding-stat__label {
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--c-text-subtle);
}

.funding-stat__value {
  font-size: var(--fs-lg);
  font-weight: 600;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.funding-stat__bar {
  height: 5px;
  margin: 0.35rem 0 0.3rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 7%, transparent);
  overflow: hidden;
}

.funding-stat__bar-fill {
  display: block;
  min-width: 2px;
  height: 100%;
  border-radius: inherit;
  background: var(--c-link);
}

.proposals-ledger-note {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  margin: calc(var(--space-2) * -1) 0 var(--space-3);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-align: center;
  flex-wrap: wrap;
}

.proposals-ledger-note a {
  color: var(--c-link);
}

.proposals-ledger-note--warning {
  color: var(--c-warning);
}

.proposals-viewbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.proposals-viewbar__toggle {
  flex: none;
}

.proposals-viewbar__hint {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.proposals-filters {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin: calc(var(--space-1) * -1) 0 var(--space-3);
}

.funding-stat__value span {
  font-size: var(--fs-xs);
  font-weight: 400;
  color: var(--c-text-muted);
}

.funding-stat__hint {
  font-size: var(--fs-2xs);
  color: var(--c-text-faint);
}

.proposals-controls {
  margin-bottom: var(--space-2);
}

.proposals-tabs {
  border-bottom: 1px solid var(--border-subtle);
}

.proposals-count {
  min-height: 1.4em;
  margin: var(--space-2) 0 var(--space-4);
  font-size: var(--fs-xs);
  color: var(--c-text-subtle);
  text-align: center;
}

.proposals-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-6) var(--space-4);
  text-align: center;
  color: var(--c-text-muted);
}

.proposals-state--error {
  color: var(--c-warning);
}

.proposal-section {
  margin-top: var(--space-5);
}

.proposal-section__title {
  justify-content: flex-start;
  padding-left: 0;
  padding-right: 0;
  margin-bottom: var(--space-1);
}

.proposal-section__note {
  margin: 0 0 var(--space-3);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.proposal-section__more {
  display: flex;
  justify-content: center;
  margin-top: var(--space-4);
}

.proposal-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
  gap: var(--space-4);
  align-items: stretch;
}

@media (max-width: 1000px) {
  .funding-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .proposals-page {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .funding-stats {
    grid-template-columns: minmax(0, 1fr);
  }

  .proposals-viewbar {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
