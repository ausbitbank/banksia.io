<template>
  <q-page class="net-page">
    <div class="net-shell">
      <witness-header
        :logged-in="Boolean(loggedInUser)"
        :my-votes-only="myVotesOnly"
        :proxy="votingProxy"
        :my-votes="votedNames.size"
        :vote-limit="30"
        :total-witnesses="witnesses.length"
        :warning-count="healthSummary.warning + healthSummary.critical"
        :consensus-count="21"
        :hardfork-version="hardforkVersion"
        :account-hp="accountHp"
        :loading="loading"
        @refresh="loadWitnesses"
        @toggle-my-votes="toggleMyVotes"
        @manage-proxy="openProxy"
      />

      <witness-filters
        v-model:search="search"
        v-model:sort="sort"
        v-model:direction="direction"
        v-model:my-votes-only="myVotesOnly"
        v-model:warnings-only="warningsOnly"
        :logged-in="Boolean(loggedInUser)"
        :visible-count="filteredWitnesses.length"
        :total-count="witnessRows.length"
        :warning-count="healthSummary.warning + healthSummary.critical"
        @clear="clearFilters"
      />

      <nav class="witness-jump" :aria-label="$t('witnessesPage.pageSections')">
        <a href="#witness-directory">{{ $t('witnessesPage.navDirectory') }}</a>
        <a href="#witness-analytics">{{ $t('witnessesPage.navAnalytics') }}</a>
        <a href="#witness-voter-segments">{{ $t('witnessesPage.navVoterSegments') }}</a>
        <a href="#witness-renewals">{{ $t('witnessesPage.navRenewals') }}</a>
        <a href="#witness-compare">{{ $t('witnessesPage.navCompare') }}</a>
        <a href="#witness-journal">{{ $t('witnessesPage.navJournal') }}</a>
        <a href="#witness-calculator">{{ $t('witnessesPage.navCalculator') }}</a>
      </nav>

      <section id="witness-directory" class="net-section" aria-labelledby="witness-list-title">
        <div class="net-section__head">
          <div>
            <h2 id="witness-list-title" class="net-section__title">
              {{ myVotesOnly ? $t('witnessesPage.myVotesTitle') : $t('witnessesPage.directoryTitle') }}
            </h2>
            <span class="net-section__hint">
              {{ $t('witnessesPage.directoryHint') }}
            </span>
          </div>
          <q-btn
            v-if="loggedInUser"
            flat
            dense
            no-caps
            color="primary"
            icon="tune"
            :label="$t('witnessesPage.editSettings')"
            to="/witness"
          />
        </div>

        <q-card v-if="loading" flat bordered class="witness-list-card">
          <div v-for="i in 8" :key="i" class="witness-skeleton">
            <q-skeleton type="circle" size="38px" />
            <div class="witness-skeleton__body">
              <q-skeleton type="text" width="38%" />
              <q-skeleton type="text" width="62%" />
            </div>
          </div>
        </q-card>

        <q-card v-else-if="loadError" flat bordered class="net-state net-state--error">
          <q-icon name="error_outline" size="2em" aria-hidden="true" />
          <div>{{ loadError }}</div>
          <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('common.retry')" @click="loadWitnesses" />
        </q-card>

        <q-card v-else-if="!filteredWitnesses.length" flat bordered class="net-state">
          <q-icon name="search_off" size="2em" color="grey" aria-hidden="true" />
          <div v-if="myVotesOnly && !votedNames.size">{{ $t('witnessesPage.noVotesYet') }}</div>
          <div v-else-if="warningsOnly">{{ $t('witnessesPage.noHealthMatch') }}</div>
          <div v-else>{{ $t('witnessesPage.noMatch', { search }) }}</div>
          <q-btn flat dense no-caps color="primary" icon="clear" :label="$t('witnessesPage.clearFilters')" @click="clearFilters" />
        </q-card>

        <q-card v-else flat bordered class="witness-list-card">
          <ul class="witness-list">
            <witness-row
              v-for="witness in visibleWitnesses"
              :key="witness.owner"
              :witness="witness"
              :rank="witness.rank"
              :global-props="globalProps"
              :hardfork-version="hardforkVersion"
              :warnings="witness.health"
              :status="witness.status"
              :voted="votedNames.has(witness.owner)"
              :logged-in="Boolean(loggedInUser)"
              :voting-blocked="Boolean(votingProxy)"
              :proxy="votingProxy"
              :expanded="Boolean(expanded[witness.owner])"
              @vote="toggleVote"
              @unvote="toggleVote"
              @toggle="toggleDetails"
            />
          </ul>
          <div v-if="visibleWitnesses.length < filteredWitnesses.length" class="witness-list__more">
            <span>{{ $t('witnessesPage.showingCount', { visible: visibleWitnesses.length, total: filteredWitnesses.length }) }}</span>
            <q-btn
              outline
              no-caps
              color="primary"
              icon="expand_more"
              :label="$t('witnessesPage.showMore', { count: Math.min(pageSize, filteredWitnesses.length - visibleWitnesses.length) })"
              @click="showMoreWitnesses"
            />
          </div>
        </q-card>
      </section>

      <witness-analytics
        id="witness-analytics"
        :witnesses="witnessRows"
        :global-props="globalProps"
        :hardfork-version="hardforkVersion"
      />

      <section id="witness-renewals" class="net-section" aria-labelledby="witness-renewals-title">
        <div class="net-section__head">
          <div>
            <h2 id="witness-renewals-title" class="net-section__title">{{ $t('witnessesPage.renewalCenterTitle') }}</h2>
            <span class="net-section__hint">{{ $t('witnessesPage.renewalCenterHint') }}</span>
          </div>
        </div>
        <governance-renewal-center
          :account="account"
          :proposals="governanceProposals"
          :voted-proposal-ids="governanceVotedIds"
          @renewed="onRenewalQueued"
        />
      </section>

      <section id="witness-compare" class="net-section" aria-labelledby="witness-compare-title">
        <div class="net-section__head">
          <div>
            <h2 id="witness-compare-title" class="net-section__title">{{ $t('witnessesPage.compareTitle') }}</h2>
            <span class="net-section__hint">{{ $t('witnessesPage.compareHint') }}</span>
          </div>
        </div>
        <witness-ballot-compare
          :username="loggedInUser"
          :my-votes="[...votedNames]"
          :witnesses="witnessRows"
          :global-props="globalProps"
          :hardfork-version="hardforkVersion"
          :head-block="headBlock"
          :proxy="votingProxy"
          @queued="onCompareQueued"
        />
      </section>

      <section id="witness-journal" class="net-section" aria-labelledby="witness-journal-title">
        <div class="net-section__head">
          <div>
            <h2 id="witness-journal-title" class="net-section__title">{{ $t('witnessesPage.journalTitle') }}</h2>
            <span class="net-section__hint">{{ $t('witnessesPage.journalHint') }}</span>
          </div>
        </div>
        <governance-journal :account="loggedInUser || account" />
      </section>

      <section id="witness-calculator" class="net-section" aria-labelledby="witness-calculator-title">
        <div class="net-section__head">
          <div>
            <h2 id="witness-calculator-title" class="net-section__title">{{ $t('witnessesPage.calculatorTitle') }}</h2>
            <span class="net-section__hint">{{ $t('witnessesPage.calculatorHint') }}</span>
          </div>
        </div>
        <witness-vote-calculator
          :account="votingAccount"
          :global-props="globalProps"
          :witnesses="witnessRows"
          :proxy="votingProxy"
        />
      </section>
    </div>

    <q-dialog v-model="proxyDialog">
      <q-card class="witness-proxy-dialog">
        <q-card-section>
          <h2 class="text-h6 q-my-none">{{ $t('witnessesPage.proxyTitle') }}</h2>
          <p class="witness-proxy-dialog__intro">
            {{ $t('witnessesPage.proxyIntro') }}
          </p>
          <q-input
            v-model="newProxy"
            outlined
            dense
            :label="$t('witnessesPage.proxyAccountLabel')"
            :hint="$t('witnessesPage.proxyAccountHint')"
            :error="Boolean(proxyError)"
            :error-message="proxyError"
            autofocus
            @keyup.enter="setProxy"
          >
            <template #prepend>
              <q-icon name="alternate_email" aria-hidden="true" />
            </template>
          </q-input>
          <div class="witness-proxy-dialog__authority">
            <q-badge color="orange-9" text-color="black">{{ $t('witnessesPage.proxyActiveBadge') }}</q-badge>
            <span>{{ $t('witnessesPage.proxyAuthorityHint') }}</span>
          </div>

          <div v-if="newProxy" class="witness-proxy-preview">
            <div class="witness-proxy-preview__head">
              <span>{{ $t('witnessesPage.previewTitle') }}</span>
              <q-btn
                flat
                dense
                no-caps
                size="sm"
                color="primary"
                icon="search"
                :label="$t('witnessesPage.previewButton')"
                :loading="proxyPreviewLoading"
                @click="previewProxyBallot"
              />
            </div>
            <div v-if="proxyPreviewError" class="witness-proxy-preview__notice is-warning" role="alert">
              {{ proxyPreviewError }}
            </div>
            <div v-else-if="proxyPreview" class="witness-proxy-preview__body" role="status">
              <p class="witness-proxy-preview__line">
                <strong>{{ $t('witnessesPage.witnessBallotLabel') }}</strong>
                <template v-if="proxyPreview.witness.available">
                  {{ $t('witnessesPage.previewWitnessSummary', { count: proxyPreview.witness.total, overlap: proxyPreview.witness.overlap.length, onlyProxy: proxyPreview.witness.onlyProxy.length }) }}
                  <template v-if="proxyPreview.witness.dormant.length">
                    {{ $t('witnessesPage.previewWitnessDormant', { count: proxyPreview.witness.dormant.length, names: proxyPreview.witness.dormant.map(item => '@' + item.name).join(', ') }) }}
                  </template>
                </template>
                <template v-else>
                  {{ $t('witnessesPage.previewWitnessUnavailable') }}
                </template>
              </p>
              <p class="witness-proxy-preview__line">
                <strong>{{ $t('witnessesPage.proposalBallotLabel') }}</strong>
                <template v-if="proxyPreview.proposals.available">
                  {{ $t('witnessesPage.previewProposalTotal', { count: proxyPreview.proposals.total }) }}
                  <template v-if="proxyPreview.proposals.listAvailable">
                    {{ $t('witnessesPage.previewProposalSummary', { overlap: proxyPreview.proposals.overlap.length, onlyProxy: proxyPreview.proposals.onlyProxy.length }) }}
                    <template v-if="proxyPreview.proposals.dormant.length">
                      {{ $t('witnessesPage.previewProposalDormant', { count: proxyPreview.proposals.dormant.length }) }}
                    </template>
                  </template>
                  <template v-else>
                    {{ $t('witnessesPage.previewProposalPartial') }}
                  </template>
                </template>
                <template v-else>
                  <template v-if="proxyPreview.proposals.reason">{{ $t('witnessesPage.previewProposalUnavailableReason', { reason: proxyPreview.proposals.reason }) }}</template>
                  <template v-else>{{ $t('witnessesPage.previewProposalUnavailable') }}</template>
                </template>
              </p>
              <ul v-if="proxyPreview.warnings.length" class="witness-proxy-preview__warnings">
                <li v-for="warning in proxyPreview.warnings" :key="warning">{{ warning }}</li>
              </ul>
              <q-checkbox
                v-model="proxyConfirm"
                dense
                :label="$t('witnessesPage.proxyConfirmLabel', { proxy: proxyPreview.proxy })"
              />
              <p class="witness-proxy-preview__hint">
                {{ $t('witnessesPage.proxyConfirmHint') }}
              </p>
            </div>
            <div v-else class="witness-proxy-preview__notice">
              {{ $t('witnessesPage.proxyFetchHint', { proxy: newProxy.replace(/^@/, '') }) }}
            </div>
          </div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn v-if="votingProxy" flat no-caps color="red" icon="link_off" :label="$t('witnessesPage.clearProxy')" @click="setProxy('')" />
          <q-btn flat no-caps :label="$t('common.cancel')" v-close-popup />
          <q-btn
            no-caps
            color="primary"
            icon="check"
            :label="proxyActionLabel"
            :disable="proxyActionDisabled"
            :loading="proxyPreviewLoading"
            @click="setProxy"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<style scoped>
.witness-jump {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.witness-jump a {
  padding: 0.28rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.witness-jump a:hover,
.witness-jump a:focus-visible {
  color: var(--c-text);
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.witness-list-card {
  overflow: hidden;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.witness-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.witness-list__more {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding: 0.6rem 0.9rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.witness-skeleton {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.8rem 0.95rem;
  border-top: 1px solid var(--border-subtle);
}

.witness-skeleton:first-child {
  border-top: 0;
}

.witness-skeleton__body {
  flex: 1;
  min-width: 0;
}

.witness-proxy-dialog {
  width: 100%;
  max-width: 460px;
  border-radius: var(--radius-card);
}

.witness-proxy-dialog__intro {
  margin: 0.4rem 0 0.8rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.witness-proxy-dialog__authority {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.65rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.witness-proxy-preview {
  margin-top: 0.75rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-proxy-preview__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.witness-proxy-preview__body {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-top: 0.35rem;
}

.witness-proxy-preview__line {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.witness-proxy-preview__notice,
.witness-proxy-preview__hint {
  margin: 0.35rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.witness-proxy-preview__notice.is-warning {
  color: var(--c-warning-soft);
}

.witness-proxy-preview__warnings {
  margin: 0;
  padding-left: 1rem;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>

<style>
#witness-directory,
#witness-analytics,
#witness-voter-segments,
#witness-renewals,
#witness-compare,
#witness-journal,
#witness-calculator {
  scroll-margin-top: 84px;
}
</style>

<script>
import { t } from 'src/i18n'
import WitnessHeader from 'components/witness/WitnessHeader.vue'
import WitnessFilters from 'components/witness/WitnessFilters.vue'
import WitnessRow from 'components/witness/WitnessRow.vue'
import WitnessVoteCalculator from 'components/witness/WitnessVoteCalculator.vue'
import WitnessAnalytics from 'components/witness/WitnessAnalytics.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { fetchAccount, fetchWitnessByAccount, fetchWitnessSnapshot } from 'src/services/chain/chainData'
import GovernanceRenewalCenter from 'components/governance/GovernanceRenewalCenter.vue'
import WitnessBallotCompare from 'components/governance/WitnessBallotCompare.vue'
import GovernanceJournal from 'components/governance/GovernanceJournal.vue'
import { analyzeProxyBallots } from 'src/services/governance/proxyBallot'
import { recordQueuedAction } from 'src/services/governance/governanceJournal'
import { getVoterVoteIds, listProposals } from 'src/services/proposals'
import {
  accountVoteWeight,
  aggregateWitnessHealth,
  filterWitnesses,
  formatHp,
  SCHEDULED_WITNESSES,
  sortWitnesses,
  validateProxy,
  witnessHealth,
  witnessProxyQueueItem,
  witnessStatus,
  witnessVoteQueueItem,
  MAX_WITNESS_VOTES
} from 'src/services/witness/witnesses'

export default {
  name: 'Witnesses',
  components: {
    WitnessHeader,
    WitnessFilters,
    WitnessRow,
    WitnessVoteCalculator,
    WitnessAnalytics,
    GovernanceRenewalCenter,
    WitnessBallotCompare,
    GovernanceJournal
  },
  data () {
    const query = this.$route?.query || {}
    const sortOptions = ['rank', 'votes', 'missed', 'pricefeed', 'version', 'name', 'warnings']
    return {
      witnesses: [],
      rankMap: new Map(),
      hardforkVersion: '',
      // The head that came with this witness list. Health must never compare
      // these rows with a head from a different read.
      headBlock: 0,
      loading: true,
      loadError: '',
      search: typeof query.search === 'string' ? query.search : '',
      sort: sortOptions.includes(query.sort) ? query.sort : 'rank',
      direction: query.direction === 'desc' ? 'desc' : 'asc',
      myVotesOnly: query.myVotes === '1',
      warningsOnly: query.warnings === '1',
      expanded: {},
      visibleLimit: 60,
      pageSize: 60,
      optimisticVotes: null,
      optimisticProxy: null,
      proxyDialog: false,
      newProxy: '',
      proxyError: '',
      proxyPreview: null,
      proxyPreviewLoading: false,
      proxyPreviewError: '',
      proxyConfirm: false,
      governanceProposals: null,
      governanceVotedIds: null
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    globalProps () {
      return this.$hiveStore.globalProps
    },
    account () {
      return this.loggedInUser ? this.$hiveStore.accounts[this.loggedInUser] : undefined
    },
    votingProxy () {
      if (!this.loggedInUser) return ''
      if (this.optimisticProxy !== null) return this.optimisticProxy
      return this.account?.proxy || ''
    },
    votingAccount () {
      if (!this.loggedInUser) return null
      if (this.votingProxy) {
        return this.$hiveStore.accounts[this.votingProxy] || { name: this.votingProxy, witness_votes: [] }
      }
      return this.account || null
    },
    votedNames () {
      if (this.optimisticVotes) return this.optimisticVotes
      return new Set(Array.isArray(this.votingAccount?.witness_votes) ? this.votingAccount.witness_votes : [])
    },
    witnessRows () {
      return this.witnesses.map(witness => {
        const rank = this.rankMap.get(witness.owner) || null
        const health = witnessHealth(witness, {
          globalProps: this.globalProps,
          hardforkVersion: this.hardforkVersion,
          headBlock: this.headBlock,
          scheduled: rank !== null ? rank <= SCHEDULED_WITNESSES : false
        })
        return {
          ...witness,
          rank,
          health,
          status: witnessStatus(health),
          warningCount: health.filter(item => item.severity !== 'info').length
        }
      })
    },
    healthSummary () {
      return aggregateWitnessHealth(this.witnessRows, {
        globalProps: this.globalProps,
        hardforkVersion: this.hardforkVersion
      })
    },
    filteredWitnesses () {
      const rows = filterWitnesses(this.witnessRows, {
        search: this.search,
        myVotesOnly: this.myVotesOnly,
        warningsOnly: this.warningsOnly,
        votedNames: this.votedNames
      })
      return sortWitnesses(rows, this.sort, this.direction)
    },
    visibleWitnesses () {
      return this.filteredWitnesses.slice(0, this.visibleLimit)
    },
    accountHp () {
      if (!this.votingAccount) return null
      return formatHp(accountVoteWeight(this.votingAccount, this.globalProps).hp)
    },
    proxyPreviewReady () {
      if (!this.newProxy && !this.votingProxy) return true
      if (!this.newProxy && this.votingProxy) return true
      const name = String(this.newProxy || '').trim().replace(/^@/, '').toLowerCase()
      return Boolean(this.proxyPreview && this.proxyPreview.proxy === name)
    },
    proxyActionLabel () {
      if (!this.newProxy) return t('common.save')
      return this.proxyPreviewReady ? t('witnessesPage.confirmProxy') : t('witnessesPage.previewFirst')
    },
    proxyActionDisabled () {
      if (this.proxyError) return true
      if (!this.newProxy) return false
      return !this.proxyPreviewReady || !this.proxyConfirm
    }
  },
  watch: {
    loggedInUser () {
      // A login/logout must drop the previous account's optimistic votes and
      // proxy, then load the new identity's account and proxy rows.
      this.optimisticVotes = null
      this.optimisticProxy = null
      this.loadGovernanceBallots()
      this.loadVotingAccounts()
        .then(() => this.ensureVotedWitnesses())
        .catch(() => {})
    },
    search (value) {
      this.visibleLimit = this.pageSize
      this.syncQuery()
      if (value && this.myVotesOnly) this.myVotesOnly = false
    },
    sort () {
      this.visibleLimit = this.pageSize
      this.syncQuery()
    },
    direction () {
      this.visibleLimit = this.pageSize
      this.syncQuery()
    },
    myVotesOnly () {
      this.visibleLimit = this.pageSize
      this.syncQuery()
    },
    warningsOnly () {
      this.visibleLimit = this.pageSize
      this.syncQuery()
    },
    '$route.query.search' (value) {
      const next = typeof value === 'string' ? value : ''
      if (next !== this.search) this.search = next
    },
    newProxy () {
      this.proxyPreview = null
      this.proxyPreviewError = ''
      this.proxyConfirm = false
      this.proxyError = ''
    }
  },
  mounted () {
    setPageMeta({
      title: t('witnessesPage.metaTitle'),
      description: t('witnessesPage.metaDescription'),
      url: '/witnesses'
    })
    this.loadGovernanceBallots()
    this.loadWitnesses()
  },
  methods: {
    async loadGovernanceBallots () {
      if (!this.loggedInUser) {
        this.governanceProposals = null
        this.governanceVotedIds = null
        return
      }
      try {
        const [proposals, voted] = await Promise.all([
          listProposals(),
          getVoterVoteIds(this.loggedInUser).catch(() => null)
        ])
        this.governanceProposals = Array.isArray(proposals) ? proposals : []
        this.governanceVotedIds = voted ? [...voted] : null
      } catch {
        this.governanceProposals = null
        this.governanceVotedIds = null
      }
    },
    async loadWitnesses () {
      this.loading = true
      this.loadError = ''
      try {
        // Health needs the witness rows and the head from the same read. Two
        // separate cache lookups (or a store head from an earlier page) can
        // otherwise flag every top witness as having missed blocks.
        const [snapshot, hardforkVersion] = await Promise.all([
          fetchWitnessSnapshot(200),
          this.$hive.api.callAsync('condenser_api.get_hardfork_version', []).catch(() => '')
        ])

        const list = snapshot.witnesses
        this.headBlock = snapshot.headBlock
        if (snapshot.globalProps) this.$hiveStore.updateGlobalProps(snapshot.globalProps)
        this.witnesses = list
        this.rankMap = new Map(list.map((witness, index) => [witness.owner, index + 1]))
        this.hardforkVersion = hardforkVersion || ''

        await this.loadVotingAccounts()
        await this.ensureVotedWitnesses()
      } catch {
        this.loadError = t('witnessesPage.loadError')
        this.$q.notify({ type: 'negative', message: t('witnessesPage.loadFailed') })
      } finally {
        this.loading = false
      }
    },
    async loadVotingAccounts () {
      if (!this.loggedInUser) return
      if (this.account === undefined) await this.$hiveStore.getAccount(this.loggedInUser)
      const proxy = this.account?.proxy
      if (proxy && this.$hiveStore.accounts[proxy] === undefined) {
        await this.$hiveStore.getAccount(proxy)
      }
    },
    async ensureVotedWitnesses () {
      const known = new Set(this.witnesses.map(witness => witness.owner))
      const missing = [...this.votedNames].filter(owner => !known.has(owner))
      if (!missing.length) return

      const results = await Promise.allSettled(
        missing.map(owner => fetchWitnessByAccount(owner))
      )
      const extras = results
        .filter(result => result.status === 'fulfilled' && result.value?.owner)
        .map(result => result.value)
      if (extras.length) this.witnesses = this.witnesses.concat(extras)
    },
    toggleDetails (witness) {
      this.expanded = { ...this.expanded, [witness.owner]: !this.expanded[witness.owner] }
    },
    showMoreWitnesses () {
      this.visibleLimit += this.pageSize
    },
    toggleVote (witness) {
      if (!this.loggedInUser) {
        this.$q.notify({ type: 'warning', message: t('witnessesPage.loginToVote') })
        return
      }
      if (this.votingProxy) {
        this.$q.notify({ type: 'warning', message: t('witnessesPage.votesControlledByProxy', { proxy: this.votingProxy }) })
        return
      }

      const approve = !this.votedNames.has(witness.owner)
      if (approve && this.votedNames.size >= MAX_WITNESS_VOTES) {
        this.$q.notify({ type: 'negative', message: t('witnessesPage.voteLimitReached') })
        return
      }

      this.$hiveStore.addToQueue(witnessVoteQueueItem(this.loggedInUser, witness.owner, approve))
      const next = new Set(this.votedNames)
      if (approve) next.add(witness.owner)
      else next.delete(witness.owner)
      this.optimisticVotes = next
      recordQueuedAction(this.loggedInUser, {
        type: 'witness-vote',
        summary: approve
          ? t('witnessesPage.voteQueuedSummary', { account: witness.owner })
          : t('witnessesPage.unvoteQueuedSummary', { account: witness.owner }),
        meta: { witness: witness.owner, approve }
      })

      this.$q.notify({
        type: approve ? 'positive' : 'info',
        message: approve
          ? t('witnessesPage.voteQueuedToast', { account: witness.owner })
          : t('witnessesPage.unvoteQueuedToast', { account: witness.owner })
      })
    },
    openProxy () {
      this.newProxy = this.votingProxy
      this.proxyError = ''
      this.proxyPreview = null
      this.proxyPreviewError = ''
      this.proxyConfirm = false
      this.proxyDialog = true
    },
    async previewProxyBallot () {
      const result = validateProxy(this.newProxy, this.loggedInUser)
      if (!result.valid) {
        this.proxyError = result.error
        return
      }
      this.proxyPreviewLoading = true
      this.proxyPreviewError = ''
      this.proxyConfirm = false
      this.proxyPreview = null
      const name = result.value
      try {
        if (!this.governanceProposals) await this.loadGovernanceBallots()
        const [proxyAccount, proxyProposalIds] = await Promise.all([
          fetchAccount(name, { force: true }).catch(() => null),
          getVoterVoteIds(name, { force: true }).catch(() => null)
        ])
        if (String(this.newProxy || '').trim().replace(/^@/, '').toLowerCase() !== name) return
        if (!proxyAccount) {
          this.proxyPreviewError = t('witnessesPage.proxyNotFound', { name })
          return
        }
        this.proxyPreview = analyzeProxyBallots({
          proxy: name,
          proxyAccount,
          proxyProposalIds: proxyProposalIds ? [...proxyProposalIds] : null,
          proposals: this.governanceProposals,
          witnesses: this.witnessRows,
          myWitnessVotes: [...this.votedNames],
          myProposalIds: this.governanceVotedIds,
          healthOptions: {
            globalProps: this.globalProps,
            hardforkVersion: this.hardforkVersion,
            headBlock: this.headBlock
          }
        })
      } catch {
        this.proxyPreviewError = t('witnessesPage.proxyLoadError', { name })
      } finally {
        this.proxyPreviewLoading = false
      }
    },
    async setProxy (value) {
      const isClear = value === ''
      const proxyValue = typeof value === 'string' ? value : this.newProxy
      const result = validateProxy(isClear ? '' : proxyValue, this.loggedInUser)
      if (!result.valid) {
        this.proxyError = result.error
        return
      }
      if (result.value) {
        if (!this.proxyPreviewReady) {
          await this.previewProxyBallot()
          return
        }
        if (!this.proxyConfirm) {
          this.$q.notify({ type: 'warning', message: t('witnessesPage.proxyReviewRequired') })
          return
        }
      }

      this.$hiveStore.addToQueue(witnessProxyQueueItem(this.loggedInUser, result.value))
      this.optimisticProxy = result.value
      if (result.value && this.$hiveStore.accounts[result.value] === undefined) {
        this.$hiveStore.getAccount(result.value)
      }
      this.optimisticVotes = null
      this.proxyDialog = false
      this.proxyError = ''
      recordQueuedAction(this.loggedInUser, {
        type: 'proxy-change',
        summary: result.value
          ? t('witnessesPage.proxySetSummary', { account: result.value })
          : t('witnessesPage.proxyClearedSummary'),
        meta: { proxy: result.value }
      })
      this.$q.notify({
        type: result.value ? 'positive' : 'info',
        message: result.value
          ? t('witnessesPage.proxyQueuedToast', { account: result.value })
          : t('witnessesPage.proxyRemovalQueuedToast')
      })
    },
    onCompareQueued ({ owners }) {
      if (!owners?.length) return
      const next = new Set(this.votedNames)
      for (const owner of owners) next.add(owner)
      this.optimisticVotes = next
    },
    onRenewalQueued () {
      this.$q.notify({ type: 'info', message: t('witnessesPage.renewalQueuedToast') })
    },
    clearFilters () {
      this.search = ''
      this.myVotesOnly = false
      this.warningsOnly = false
    },
    syncQuery () {
      const query = { ...this.$route.query }
      if (this.search) query.search = this.search
      else delete query.search
      if (this.sort !== 'rank') query.sort = this.sort
      else delete query.sort
      if (this.direction !== 'asc') query.direction = this.direction
      else delete query.direction
      if (this.myVotesOnly) query.myVotes = '1'
      else delete query.myVotes
      if (this.warningsOnly) query.warnings = '1'
      else delete query.warnings
      this.$router.replace({ query }).catch(() => {})
    },
    toggleMyVotes () {
      this.myVotesOnly = !this.myVotesOnly
      this.syncQuery()
    }
  }
}
</script>
