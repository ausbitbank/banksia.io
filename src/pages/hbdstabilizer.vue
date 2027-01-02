<template>
  <q-page class="stabilizer-page">
    <div class="stabilizer-shell">
      <page-header
        :eyebrow="$t('hbdstabilizer.eyebrow')"
        :title="$t('hbdstabilizer.title')"
        :live="!loading"
        :intro="$t('hbdstabilizer.intro')"
      >
        <template #actions>
          <q-btn no-caps outline color="primary" icon="attach_money" :label="$t('nav.links.hbd.title')" to="/hbd" />
          <q-btn flat round dense icon="refresh" :aria-label="$t('hbdstabilizer.refreshAria')" :title="$t('hbdstabilizer.refreshAria')" :loading="loading" @click="refreshAll" />
        </template>
      </page-header>

      <div v-if="loadError" class="stabilizer-warning" role="status">
        <q-icon name="warning" size="15px" aria-hidden="true" />
        {{ loadError }}
        <q-btn flat dense no-caps color="primary" :label="$t('hbdstabilizer.retry')" @click="refreshAll" />
      </div>

      <skeleton v-if="loading && accountRows.length === 0" :rows="5" :label="$t('hbdstabilizer.loading')" />

      <template v-else>
        <div class="ui-stat-grid">
          <stat-card :label="$t('hbdstabilizer.daoValue')" :value="daoValueLabel" icon="account_balance" :hint="$t('hbdstabilizer.daoValueHint')" />
          <stat-card :label="$t('hbdstabilizer.stabilizerHbd')" :value="stabilizerHbdLabel" unit="HBD" icon="attach_money" :hint="$t('hbdstabilizer.stabilizerHbdHint')" />
          <stat-card :label="$t('hbdstabilizer.openOrders')" :value="openOrderRows.length" icon="list_alt" :status-label="openOrderRows.length ? $t('hbdstabilizer.active') : $t('hbdstabilizer.none')" :status-color="openOrderRows.length ? 'orange' : 'green'" :hint="$t('hbdstabilizer.openOrdersHint')" />
          <stat-card
            :label="$t('hbdstabilizer.daoProposal')"
            :value="currentProposalLabel"
            icon="how_to_vote"
            :status-label="currentProposalStatus.label"
            :status-color="currentProposalStatus.color"
            :hint="currentProposalHint"
            :links="currentProposalLinks"
          />
          <stat-card :label="$t('hbdstabilizer.hiveMedianPrice')" :value="medianLabel" icon="price_change" :hint="$t('hbdstabilizer.hiveMedianHint')" />
        </div>

        <section class="stabilizer-section" aria-labelledby="stabilizer-accounts-title">
          <div class="stabilizer-section__head">
            <div>
              <div class="home-eyebrow">{{ $t('hbdstabilizer.treasuryEyebrow') }}</div>
              <h2 id="stabilizer-accounts-title" class="stabilizer-section__title">{{ $t('hbdstabilizer.accountsTitle') }}</h2>
            </div>
            <span class="stabilizer-section__hint">{{ $t('hbdstabilizer.accountsHint') }}</span>
          </div>
          <data-table
            :columns="accountColumns"
            :rows="accountRows"
            row-key="account"
            :caption="$t('hbdstabilizer.accountsCaption')"
            :loading="loading"
            :empty-message="$t('hbdstabilizer.accountsEmpty')"
          >
            <template #cell-account="{ row }">
              <router-link :to="'/@' + row.account" class="stabilizer-account-link">@{{ row.account }}</router-link>
            </template>
            <template #cell-hive="{ value }">{{ value }} HIVE</template>
            <template #cell-hbd="{ value }">{{ value }} HBD</template>
            <template #cell-hp="{ value }">{{ value }} HP</template>
            <template #cell-value="{ value }">{{ value }}</template>
            <template #footer>
              <span>{{ $t('hbdstabilizer.accountsFooter', { median: medianLabel }) }}</span>
            </template>
          </data-table>
        </section>

        <section class="stabilizer-section" aria-labelledby="stabilizer-proposal-title">
          <div class="stabilizer-section__head">
            <div>
              <div class="home-eyebrow">{{ $t('hbdstabilizer.daoEyebrow') }}</div>
              <h2 id="stabilizer-proposal-title" class="stabilizer-section__title">{{ $t('hbdstabilizer.proposalTitle') }}</h2>
            </div>
            <router-link to="/proposals" class="stabilizer-link">{{ $t('hbdstabilizer.allProposals') }}</router-link>
          </div>
          <data-table
            :columns="proposalColumns"
            :rows="proposalRows"
            row-key="id"
            :caption="$t('hbdstabilizer.proposalCaption')"
            :loading="loading"
            empty-icon="how_to_vote"
            :empty-message="$t('hbdstabilizer.proposalEmpty')"
          >
            <template #cell-proposal="{ row }">
              <router-link :to="'/proposals/' + row.id" class="stabilizer-account-link">{{ row.subject }}</router-link>
              <span class="stabilizer-proposal__id">#{{ row.id }}</span>
            </template>
            <template #cell-status="{ row }">
              <q-badge :color="row.statusColor" text-color="black">{{ row.status }}</q-badge>
            </template>
            <template #cell-daily="{ value }">{{ value }} HBD</template>
            <template #cell-support="{ row }">
              <span>{{ row.votesHpLabel }}</span>
              <span v-if="row.supportLabel" class="stabilizer-proposal__support">{{ row.supportLabel }}</span>
            </template>
            <template #footer>
              <span>{{ $t('hbdstabilizer.proposalFooterPrefix') }}<span v-if="returnProposalHpLabel"> {{ $t('hbdstabilizer.proposalFooterHp', { hp: returnProposalHpLabel }) }}</span>.</span>
            </template>
          </data-table>
        </section>

        <section class="stabilizer-section" aria-labelledby="stabilizer-orders-title">
          <div class="stabilizer-section__head">
            <div>
              <div class="home-eyebrow">{{ $t('hbdstabilizer.marketEyebrow') }}</div>
              <h2 id="stabilizer-orders-title" class="stabilizer-section__title">{{ $t('hbdstabilizer.openMarketOrders') }}</h2>
            </div>
            <router-link to="/market" class="stabilizer-link">{{ $t('nav.links.market.title') }}</router-link>
          </div>
          <data-table
            :columns="orderColumns"
            :rows="openOrderRows"
            row-key="id"
            :caption="$t('hbdstabilizer.ordersCaption')"
            :loading="loading"
            empty-icon="check_circle"
            :empty-message="$t('hbdstabilizer.ordersEmpty')"
          >
            <template #cell-side="{ value }">
              <span :class="value === 'buy' ? 'stabilizer-buy' : 'stabilizer-sell'">{{ value === 'buy' ? $t('hbdstabilizer.buyHive') : $t('hbdstabilizer.sellHive') }}</span>
            </template>
            <template #cell-amount="{ row }">{{ formatAmount(row.amount) }} {{ row.asset }}</template>
            <template #cell-receive="{ row }">{{ formatAmount(row.receive) }} {{ row.receiveAsset }}</template>
            <template #cell-price="{ value }">{{ formatPrice(value) }}</template>
            <template #cell-expiry="{ value }">{{ expiryLabel(value) }}</template>
          </data-table>
        </section>

        <section class="stabilizer-section" aria-labelledby="stabilizer-history-title">
          <div class="stabilizer-section__head">
            <div>
              <div class="home-eyebrow">{{ $t('hbdstabilizer.historyEyebrow') }}</div>
              <h2 id="stabilizer-history-title" class="stabilizer-section__title">{{ $t('hbdstabilizer.historyTitle') }}</h2>
            </div>
            <span class="stabilizer-section__hint">{{ $t('hbdstabilizer.historyHint') }}</span>
          </div>
          <q-card flat bordered class="home-card home-panel stabilizer-history">
            <div v-if="historyLoading && hiveTransactions.length === 0" class="stabilizer-history__loading">
              <q-skeleton type="text" v-for="i in 5" :key="i" />
            </div>
            <div v-else-if="hiveTransactions.length === 0" class="stabilizer-history__empty">
              <q-icon name="receipt_long" size="24px" color="grey" aria-hidden="true" />
              <span>{{ $t('hbdstabilizer.historyEmpty') }}</span>
            </div>
            <q-scroll-area v-else style="height: 420px; max-width: 100%">
              <account-operations :account-operations="hiveTransactions" />
            </q-scroll-area>
            <q-card-section class="home-panel__footer">
              <span>{{ $t('hbdstabilizer.historyFooter', { count: hiveTransactions.length }) }}<span v-if="updatedLabel"> · {{ updatedLabel }}</span></span>
              <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('hbdstabilizer.reloadHistory')" :loading="historyLoading" @click="loadHistory({ reset: true })" />
            </q-card-section>
          </q-card>
        </section>
      </template>
    </div>
  </q-page>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import VueTimers from 'src/mixins/timers.js'
import accountOperations from 'components/AccountOperations.vue'
import PageHeader from 'components/ui/PageHeader.vue'
import StatCard from 'components/ui/StatCard.vue'
import Skeleton from 'components/ui/Skeleton.vue'
import DataTable from 'components/ui/DataTable.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { fetchAccounts, fetchMedianHistoryPrice, fetchOpenOrders } from 'src/services/chain/chainData'
import { normalizeOpenOrders, formatAmount, formatPrice } from 'src/services/market/market'
import { medianPrice, parseAsset } from 'src/services/network'
import { vestToHive as vestToHiveValue } from 'src/services/wallet/wallet'
import {
  dailyPayHbd,
  daysRemaining,
  daysUntilStart,
  formatHbd,
  formatHp,
  formatProposalNumber,
  listProposals,
  proposalPhase,
  proposalStatus,
  voteValueHp
} from 'src/services/proposals'
import { estimatedUsdValue, stabilizerProposals } from 'src/services/stabilizer'
import { operations as op, makeBitMaskFilter } from 'src/services/hive/hiveOperations'
const stabilizerBitmask = makeBitMaskFilter([
  op.transfer,
  op.withdraw_vesting,
  op.interest,
  op.fill_convert_request,
  op.fill_order,
  op.limit_order_create,
  op.proposal_pay,
  op.convert
])

const ACCOUNTS = ['hive.fund', 'hbdstabilizer', 'hbd.funder']

export default {
  name: 'HbdStabilizerPage',
  components: { accountOperations, PageHeader, StatCard, Skeleton, DataTable },
  mixins: [VueTimers],
  timers: {
    refreshStabilizer: { time: 60000, autostart: true, repeat: true, immediate: true }
  },
  data () {
    return {
      accounts: [],
      openOrders: [],
      proposals: [],
      medianHistory: null,
      loading: true,
      loadError: '',
      historyLoading: false,
      hiveTransactions: [],
      accountHistoryPointer: -1,
      accountHistoryLimit: 100,
      bitmask: stabilizerBitmask,
      lastUpdated: null
    }
  },
  computed: {
    globalProps () {
      return this.$hiveStore.globalProps
    },
    medianHiveUsd () {
      return medianPrice(this.medianHistory).hiveUsd
    },
    medianLabel () {
      return this.medianHiveUsd > 0 ? '$' + this.medianHiveUsd.toFixed(4) : '—'
    },
    accountRows () {
      return ACCOUNTS.map(name => {
        const account = this.accounts.find(item => item?.name === name)
        if (!account) return null
        const hive = parseAsset(account.balance)
        const hbd = parseAsset(account.hbd_balance)
        const hp = vestToHiveValue(parseAsset(account.vesting_shares), this.globalProps)
        const valueUsd = estimatedUsdValue({ hive, hbd, hp, hiveUsd: this.medianHiveUsd })
        return {
          account: name,
          hive: hive.toFixed(3),
          hbd: hbd.toFixed(3),
          hp: hp.toFixed(3),
          valueUsd,
          value: '$' + valueUsd.toFixed(2)
        }
      }).filter(Boolean)
    },
    accountColumns () {
      return [
        { key: 'account', label: this.$t('hbdstabilizer.colAccount') },
        { key: 'hive', label: 'HIVE', align: 'right' },
        { key: 'hbd', label: 'HBD', align: 'right' },
        { key: 'hp', label: 'HP', align: 'right' },
        { key: 'value', label: this.$t('hbdstabilizer.colValue'), align: 'right' }
      ]
    },
    openOrderRows () {
      return normalizeOpenOrders(this.openOrders)
    },
    orderColumns () {
      return [
        { key: 'side', label: this.$t('hbdstabilizer.colSide') },
        { key: 'amount', label: this.$t('hbdstabilizer.colSell'), align: 'right' },
        { key: 'receive', label: this.$t('hbdstabilizer.colReceive'), align: 'right' },
        { key: 'price', label: this.$t('hbdstabilizer.colPrice'), align: 'right' },
        { key: 'expiry', label: this.$t('hbdstabilizer.colExpires'), align: 'right' }
      ]
    },
    returnProposalVotes () {
      const proposal = this.proposals.find(item => Number(item?.id) === 0)
      return proposal ? Number(proposal.total_votes) || 0 : 0
    },
    returnProposalHp () {
      return voteValueHp({ total_votes: this.returnProposalVotes }, this.globalProps)
    },
    returnProposalHpLabel () {
      return this.returnProposalHp > 0 ? formatHp(this.returnProposalHp) : ''
    },
    stabilizerProposalList () {
      return stabilizerProposals(this.proposals)
    },
    currentStabilizerProposal () {
      return this.stabilizerProposalList[0] || null
    },
    currentProposalStatus () {
      const proposal = this.currentStabilizerProposal
      return proposal ? proposalStatus(proposal, this.returnProposalVotes) : { label: this.$t('hbdstabilizer.none'), color: 'grey' }
    },
    currentProposalLabel () {
      return this.currentStabilizerProposal ? '#' + this.currentStabilizerProposal.id : '—'
    },
    currentProposalHint () {
      const proposal = this.currentStabilizerProposal
      if (!proposal) return this.$t('hbdstabilizer.proposalNotFound')
      const daily = formatHbd(dailyPayHbd(proposal))
      const phase = proposalPhase(proposal)
      if (phase === 'expired') return this.$t('hbdstabilizer.phaseExpired', { daily })
      if (phase === 'upcoming') {
        return this.$t('hbdstabilizer.phaseUpcoming', { daily, days: Math.ceil(daysUntilStart(proposal)) })
      }
      return this.$t('hbdstabilizer.phaseActive', { daily, days: daysRemaining(proposal) })
    },
    currentProposalLinks () {
      const proposal = this.currentStabilizerProposal
      return proposal ? [{ label: this.$t('hbdstabilizer.viewProposal'), to: '/proposals/' + proposal.id }] : []
    },
    proposalColumns () {
      return [
        { key: 'proposal', label: this.$t('hbdstabilizer.colProposal') },
        { key: 'status', label: this.$t('hbdstabilizer.colStatus') },
        { key: 'daily', label: this.$t('hbdstabilizer.colDaily'), align: 'right' },
        { key: 'support', label: this.$t('hbdstabilizer.colSupport'), align: 'right' },
        { key: 'remaining', label: this.$t('hbdstabilizer.colRemaining'), align: 'right' }
      ]
    },
    proposalRows () {
      const returnHp = this.returnProposalHp
      return this.stabilizerProposalList.map(proposal => {
        const status = proposalStatus(proposal, this.returnProposalVotes)
        const votesHp = voteValueHp(proposal, this.globalProps)
        const phase = proposalPhase(proposal)
        const supportPercent = returnHp > 0 ? (votesHp / returnHp) * 100 : null
        const remaining = phase === 'expired'
          ? this.$t('hbdstabilizer.expired')
          : phase === 'upcoming'
            ? this.$t('hbdstabilizer.startsInDays', { days: Math.ceil(daysUntilStart(proposal)) })
            : this.$t('hbdstabilizer.daysRemaining', { days: daysRemaining(proposal) })
        return {
          id: Number(proposal.id),
          subject: String(proposal.subject || '').trim() || this.$t('hbdstabilizer.proposalFallback', { id: proposal.id }),
          status: status.label,
          statusColor: status.color,
          daily: formatHbd(dailyPayHbd(proposal)),
          votesHpLabel: votesHp > 0 ? formatHp(votesHp) + ' HP' : '—',
          supportLabel: supportPercent === null
            ? ''
            : this.$t('hbdstabilizer.supportOfReturn', { percent: formatProposalNumber(supportPercent, 1) }),
          remaining
        }
      })
    },
    daoValueLabel () {
      const total = this.accountRows.reduce((sum, row) => sum + row.valueUsd, 0)
      return '$' + total.toFixed(2)
    },
    stabilizerHbdLabel () {
      const row = this.accountRows.find(item => item.account === 'hbdstabilizer')
      return row ? row.hbd : '—'
    },
    updatedLabel () {
      return this.lastUpdated ? dayjs.utc(this.lastUpdated).fromNow() : ''
    }
  },
  mounted () {
    setPageMeta({
      title: this.$t('hbdstabilizer.metaTitle'),
      description: this.$t('hbdstabilizer.metaDescription'),
      url: '/hbdstabilizer'
    })
    if (this.globalProps.empty) this.$hiveStore.getGlobalProps()
    this.loadHistory()
  },
  methods: {
    formatAmount,
    formatPrice,
    refreshStabilizer () {
      return this.load()
    },
    expiryLabel (value) {
      return value ? dayjs.utc(value).fromNow() : '—'
    },
    refreshAll () {
      this.load({ force: true })
      this.loadHistory({ reset: true })
    },
    async load ({ force = false } = {}) {
      this.loading = this.accountRows.length === 0
      this.loadError = ''
      const results = await Promise.allSettled([
        fetchAccounts(ACCOUNTS, { force }),
        fetchOpenOrders('hbdstabilizer', { force }),
        fetchMedianHistoryPrice({ force }),
        this.$hiveStore.getGlobalProps({ force }),
        listProposals({ status: 'all', force })
      ])

      if (results[0].status === 'fulfilled') this.accounts = results[0].value
      if (results[1].status === 'fulfilled') this.openOrders = results[1].value || []
      if (results[2].status === 'fulfilled') this.medianHistory = results[2].value
      if (results[4].status === 'fulfilled') this.proposals = results[4].value || []

      const failed = results.some(result => result.status === 'rejected')
      if (failed) this.loadError = this.$t('hbdstabilizer.loadError')
      this.lastUpdated = Date.now()
      this.loading = false
    },
    async loadHistory ({ reset = false } = {}) {
      if (this.historyLoading) return
      this.historyLoading = true
      if (reset) {
        this.hiveTransactions = []
        this.accountHistoryPointer = -1
      }
      try {
        const pointer = this.accountHistoryPointer
        const requestLimit = pointer >= 0
          ? Math.min(this.accountHistoryLimit, pointer + 1)
          : this.accountHistoryLimit
        const response = await this.$hive.api.callAsync(
          'call',
          ['condenser_api', 'get_account_history', ['hbdstabilizer', pointer, requestLimit, ...this.bitmask]]
        )
        if (Array.isArray(response) && response.length > 0) {
          this.accountHistoryPointer = parseInt(response[0][0]) - 1
          this.hiveTransactions = this.hiveTransactions.concat([...response].reverse())
        }
      } catch (error) {
        const sequence = error?.data?.stack?.[0]?.data?.sequence
        const message = error?.cause?.message || error?.message || ''
        if (sequence && message.includes('Could not find filtered operation in')) {
          this.accountHistoryPointer = sequence
        } else {
          console.error('Failed to load stabilizer history', error)
        }
      } finally {
        this.historyLoading = false
      }
    }
  }
}
</script>

<style scoped>
.stabilizer-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.stabilizer-shell {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.ui-stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 205px), 1fr));
  align-items: stretch;
  gap: var(--space-3);
}

.stabilizer-warning {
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

.stabilizer-section {
  margin-top: var(--space-5);
}

.stabilizer-section__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.stabilizer-section__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.stabilizer-section__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.stabilizer-link,
.stabilizer-account-link {
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.stabilizer-link:hover,
.stabilizer-account-link:hover {
  text-decoration: underline;
}

.stabilizer-proposal__id {
  margin-left: 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.stabilizer-proposal__support {
  display: block;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.stabilizer-buy {
  color: var(--c-positive);
  font-weight: 600;
}

.stabilizer-sell {
  color: var(--c-negative);
  font-weight: 600;
}

.stabilizer-history__loading,
.stabilizer-history__empty {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.8rem 1rem;
}

.stabilizer-history__empty {
  align-items: center;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

@media (max-width: 599px) {
  .stabilizer-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .stabilizer-section__hint {
    display: none;
  }
}
</style>
