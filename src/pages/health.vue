<template>
  <q-page class="net-page">
    <div class="net-shell">
      <header class="net-head">
        <div class="net-head__text">
          <div class="net-eyebrow">
            <span class="home-live-dot" :class="{ 'is-live': !loading && propsReady }" aria-hidden="true"></span>
            {{ $t('healthPage.eyebrow') }}
          </div>
          <h1 class="net-head__title">{{ $t('healthPage.title') }}</h1>
          <p class="net-intro">
            {{ $t('healthPage.intro') }}
          </p>
        </div>
        <div class="net-actions">
          <q-btn no-caps outline color="primary" icon="how_to_vote" :label="$t('healthPage.witnesses')" to="/witnesses" />
          <q-btn no-caps outline color="primary" icon="dns" :label="$t('healthPage.apiNodes')" to="/nodes" />
          <q-btn flat round dense icon="refresh" :aria-label="$t('healthPage.refreshAria')" :title="$t('healthPage.refreshAria')" :loading="loading" @click="refresh" />
        </div>
      </header>

      <div v-if="staleAt" class="health-notice">
        <data-notice
          variant="stale"
          :message="offline ? $t('healthPage.offlineSnapshot') : $t('healthPage.partialSnapshot')"
          :updated-at="staleAt"
          :action-label="$t('healthPage.retry')"
          @action="load"
        />
      </div>

      <q-card v-if="loading && !propsReady" flat bordered class="health-loading">
        <q-skeleton type="rect" height="90px" />
        <q-skeleton type="rect" height="140px" class="q-mt-md" />
        <q-skeleton type="rect" height="280px" class="q-mt-md" />
      </q-card>

      <q-card v-else-if="loadError && !propsReady" flat bordered class="net-state net-state--error">
        <q-icon name="error_outline" size="2em" aria-hidden="true" />
        <div>{{ loadError }}</div>
        <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('healthPage.retry')" @click="load" />
      </q-card>

      <template v-else>
        <q-card flat bordered class="health-banner" :class="'health-banner--' + overall">
          <div class="health-banner__body">
            <q-icon
              :name="overall === 'healthy' ? 'check_circle' : 'warning'"
              :color="overallStatusColor(overall)"
              size="26px"
              :aria-label="overallStatusLabel(overall)"
            />
            <div class="health-banner__text">
              <h2 class="health-banner__title">{{ overallStatusLabel(overall) }}</h2>
              <p v-if="alerts.length">{{ alerts.join(' · ') }}</p>
              <p v-else>{{ $t('healthPage.allHealthy') }}</p>
            </div>
            <span class="health-banner__time">
              <q-icon name="schedule" size="14px" aria-hidden="true" />
              {{ lastUpdatedLabel }}
            </span>
          </div>
        </q-card>

        <section class="net-section" aria-labelledby="network-overview-title">
          <div class="net-section__head">
            <div>
              <h2 id="network-overview-title" class="net-section__title">{{ $t('healthPage.overviewTitle') }}</h2>
              <span class="net-section__hint">{{ $t('healthPage.overviewHint') }}</span>
            </div>
          </div>

          <div class="net-stat-grid">
            <health-stat-card
              :label="$t('healthPage.witnessParticipation')"
              :value="formatPercent(participation, { digits: 1 })"
              icon="how_to_vote"
              :status-label="participationStat.label"
              :status-color="participationStat.color"
              :progress="participation / 100"
              :aria-label="$t('healthPage.witnessParticipationAria', { percent: formatPercent(participation, { digits: 1 }) })"
              :hint="participationHint"
            />
            <health-stat-card
              :label="$t('healthPage.hbdDebtRatio')"
              :value="debt.ratio === null ? '—' : formatPercent(debt.ratio, { digits: 2 })"
              icon="account_balance"
              :status-label="debt.status.label"
              :status-color="debt.status.color"
              :progress="debt.ratio === null ? null : debt.ratio / debt.hardLimit"
              :aria-label="debt.ratio === null ? $t('healthPage.hbdDebtRatioAriaUnavailable') : $t('healthPage.hbdDebtRatioAria', { value: formatPercent(debt.ratio, { digits: 2 }) })"
              :hint="debtHint"
            />
            <health-stat-card
              :label="$t('healthPage.hiveMedianPrice')"
              :value="witnessMedian.label"
              icon="price_change"
              :status-label="priceStatus.label"
              :status-color="priceStatus.color"
              :hint="medianHint"
            />
            <health-stat-card
              :label="$t('healthPage.resourcePool')"
              :value="formatCount(pool.vestingFundHive, 0)"
              unit="HIVE"
              icon="savings"
              :hint="poolHint"
            />
            <health-stat-card
              :label="$t('healthPage.hardforkStatus')"
              :value="'v' + (versions.consensusVersion || '—')"
              icon="upgrade"
              :status-label="versions.requiredWitnesses ? $t('healthPage.requiredWitnesses', { count: versions.requiredWitnesses }) : ''"
              status-color="green"
              :hint="$t('healthPage.consensusVersionHint', { version: versions.hardforkVersion || '—' })"
            />
            <health-stat-card
              :label="$t('healthPage.chainVersion')"
              :value="'v' + (versions.blockchainVersion || '—')"
              icon="memory"
              :status-label="versionDriftLabel"
              :status-color="versionDrift ? 'orange' : 'green'"
              :hint="$t('healthPage.nodeBuildHint', { version: versions.consensusVersion || '—' })"
            />
          </div>
        </section>

        <section class="net-section" aria-labelledby="witness-participation-title">
          <div class="net-section__head">
            <div>
              <h2 id="witness-participation-title" class="net-section__title">{{ $t('healthPage.witnessParticipation') }}</h2>
              <span class="net-section__hint">
                {{ $t('healthPage.scheduledRound', { count: scheduledWitnesses.length, warnings: witnessSummary.warning + witnessSummary.critical }) }}
              </span>
            </div>
            <router-link to="/witnesses" class="health-link">{{ $t('healthPage.openWitnessDirectory') }}</router-link>
          </div>

          <witness-health-list :rows="witnessRows" :global-props="globalProps" />
        </section>

        <section class="net-section" aria-labelledby="chain-state-title">
          <div class="net-section__head">
            <div>
              <h2 id="chain-state-title" class="net-section__title">{{ $t('healthPage.chainState') }}</h2>
              <span class="net-section__hint">{{ $t('healthPage.chainStateHint') }}</span>
            </div>
            <span v-if="headBlock" class="health-link health-link--plain">{{ $t('healthPage.headBlockShort', { block: formatCount(headBlock) }) }}</span>
          </div>

          <q-card flat bordered class="health-chain">
            <dl class="health-chain__facts">
              <div>
                <dt>{{ $t('healthPage.headBlock') }}</dt>
                <dd>
                  <router-link :to="'/b/' + headBlock">{{ formatCount(headBlock) }}</router-link>
                </dd>
              </div>
              <div>
                <dt>{{ $t('healthPage.lastIrreversible') }}</dt>
                <dd>
                  <router-link :to="'/b/' + irreversible">{{ formatCount(irreversible) }}</router-link>
                  <small v-if="headBehind">{{ $t('healthPage.behindHead', { count: headBehind }) }}</small>
                </dd>
              </div>
              <div>
                <dt>{{ $t('healthPage.accounts') }}</dt>
                <dd>{{ formatCount(accountCount) }}</dd>
              </div>
              <div>
                <dt>{{ $t('healthPage.hbdPrintRate') }}</dt>
                <dd>{{ formatPercent(printRate, { digits: 2 }) }}</dd>
              </div>
              <div>
                <dt>{{ $t('healthPage.hbdSavingsApr') }}</dt>
                <dd>{{ formatPercent(interestRate, { digits: 2 }) }}</dd>
              </div>
              <div>
                <dt>{{ $t('healthPage.blockInterval') }}</dt>
                <dd>{{ $t('healthPage.blockIntervalValue', { seconds: versions.blockInterval }) }}</dd>
              </div>
              <div>
                <dt>{{ $t('healthPage.medianRangeLabel') }}</dt>
                <dd>{{ medianRange }}</dd>
              </div>
              <div>
                <dt>{{ $t('healthPage.witnessVotes') }}</dt>
                <dd>{{ $t('healthPage.witnessVotesValue', { healthy: witnessSummary.ok, critical: witnessSummary.critical }) }}</dd>
              </div>
            </dl>

            <div class="health-chain__blocks">
              <span class="net-eyebrow">{{ $t('healthPage.latestIrreversibleBlocks') }}</span>
              <nav class="health-chain__block-links" :aria-label="$t('healthPage.latestIrreversibleBlocks')">
                <router-link v-for="block in latestBlocks" :key="block" :to="'/b/' + block">{{ formatCount(block) }}</router-link>
              </nav>
            </div>
          </q-card>
        </section>

        <section class="net-section" aria-labelledby="api-latency-title">
          <div class="net-section__head">
            <div>
              <h2 id="api-latency-title" class="net-section__title">{{ $t('healthPage.apiLatency') }}</h2>
              <span class="net-section__hint">{{ $t('healthPage.apiLatencyHint') }}</span>
            </div>
          </div>
          <health-node-summary ref="nodeSummary" @summary="nodeSummary = $event" />
        </section>

        <section class="net-section" aria-labelledby="lightning-bridge-title">
          <div class="net-section__head">
            <div>
              <h2 id="lightning-bridge-title" class="net-section__title">{{ $t('healthPage.lightningBridge') }}</h2>
              <span class="net-section__hint">
                {{ $t('healthPage.lightningBridgeHint') }}
              </span>
            </div>
            <q-btn
              flat
              dense
              no-caps
              color="primary"
              icon="refresh"
              :label="$t('healthPage.checkBridge')"
              :loading="bridgeLoading"
              @click="loadBridge(true)"
            />
          </div>

          <q-card flat bordered class="health-bridge">
            <div class="health-bridge__head">
              <q-icon :name="bridgeIcon" size="22px" :color="bridgeColor" aria-hidden="true" />
              <div class="health-bridge__text">
                <div class="health-bridge__state">{{ bridgeStateLabel }}</div>
                <p class="health-bridge__note">{{ bridgeStateNote }}</p>
              </div>
              <span v-if="bridgeCheckedAt" class="health-bridge__time">
                <q-icon name="schedule" size="13px" aria-hidden="true" />
                {{ bridgeCheckedLabel }}
              </span>
            </div>

            <dl v-if="bridge" class="health-bridge__facts">
              <div>
                <dt>{{ $t('healthPage.bridgeApiVersion') }}</dt>
                <dd>{{ bridge.version || '—' }}</dd>
              </div>
              <div>
                <dt>{{ $t('healthPage.bridgeMessage') }}</dt>
                <dd>{{ bridge.message || '—' }}</dd>
              </div>
              <div>
                <dt>LND</dt>
                <dd>{{ bridgeLndLabel }}</dd>
              </div>
              <div>
                <dt>{{ $t('healthPage.bridgeConversionFee') }}</dt>
                <dd>{{ bridgeFeeLabel }}</dd>
              </div>
              <div>
                <dt>{{ $t('healthPage.bridgeInvoiceRange') }}</dt>
                <dd>{{ bridgeRangeLabel }}</dd>
              </div>
              <div>
                <dt>{{ $t('healthPage.bridgePriceQuote') }}</dt>
                <dd>{{ bridgeQuoteLabel }}</dd>
              </div>
            </dl>
            <div v-else class="health-bridge__empty">
              {{ bridgeEmptyLabel }}
            </div>
          </q-card>
        </section>
      </template>
    </div>
  </q-page>
</template>

<style scoped>
.health-loading {
  padding: var(--space-4);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.health-notice {
  margin-bottom: var(--space-3);
}

.health-banner {
  overflow: hidden;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-positive) 7%, transparent);
}

.health-banner--warning {
  border-color: color-mix(in srgb, var(--c-warning) 35%, transparent);
  background: color-mix(in srgb, var(--c-warning) 7%, transparent);
}

.health-banner--critical {
  border-color: color-mix(in srgb, var(--c-negative) 40%, transparent);
  background: color-mix(in srgb, var(--c-negative) 7%, transparent);
}

.health-banner--watch {
  border-color: color-mix(in srgb, var(--c-warning) 35%, transparent);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
}

.health-banner__body {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: 0.85rem 1rem;
}

.health-banner__text {
  flex: 1;
  min-width: 0;
}

.health-banner__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.health-banner__text p {
  margin: 0.15rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.health-banner__time {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.health-link {
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.health-link:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.health-link--plain {
  color: var(--c-text-subtle);
  font-weight: 500;
}

.health-chain {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.health-chain__facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
  gap: 0;
  margin: 0;
}

.health-chain__facts > div {
  min-width: 0;
  padding: 0.7rem 0.85rem;
  border-left: 1px solid var(--border-subtle);
  border-top: 1px solid var(--border-subtle);
}

.health-chain__facts > div:nth-child(-n + 4) {
  border-top: 0;
}

.health-chain__facts > div:nth-child(4n + 1) {
  border-left: 0;
}

.health-chain__facts dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.health-chain__facts dd {
  display: flex;
  flex-direction: column;
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.health-chain__facts dd a {
  color: var(--c-link);
  text-decoration: none;
}

.health-chain__facts dd a:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.health-chain__facts dd small {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 400;
}

.health-chain__blocks {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.75rem 0.85rem;
  border-top: 1px solid var(--border-subtle);
}

.health-chain__block-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem 0.7rem;
  font-size: var(--fs-xs);
  font-weight: 600;
}

.health-chain__block-links a {
  color: var(--c-text-muted);
  text-decoration: none;
}

.health-chain__block-links a:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.health-bridge {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.health-bridge__head {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  padding: 0.8rem 0.9rem;
}

.health-bridge__text {
  flex: 1;
  min-width: 0;
}

.health-bridge__state {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.health-bridge__note {
  margin: 0.15rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.health-bridge__time {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.health-bridge__facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
  gap: 0;
  margin: 0;
  border-top: 1px solid var(--border-subtle);
}

.health-bridge__facts > div {
  min-width: 0;
  padding: 0.6rem 0.85rem;
  border-left: 1px solid var(--border-subtle);
}

.health-bridge__facts > div:first-child {
  border-left: 0;
}

.health-bridge__facts dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.health-bridge__facts dd {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.health-bridge__empty {
  padding: 0.7rem 0.9rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

@media (max-width: 1023px) {
  .health-chain__facts > div:nth-child(-n + 4) {
    border-top: 1px solid var(--border-subtle);
  }

  .health-chain__facts > div:nth-child(3n + 1) {
    border-left: 0;
  }

  .health-chain__facts > div:nth-child(-n + 3) {
    border-top: 0;
  }
}

@media (max-width: 699px) {
  .health-banner__body {
    flex-wrap: wrap;
  }

  .health-banner__time {
    width: 100%;
  }

  .health-bridge__head {
    flex-wrap: wrap;
  }

  .health-bridge__time {
    width: 100%;
  }

  .health-chain__facts > div {
    border-left: 0 !important;
    border-top: 1px solid var(--border-subtle) !important;
  }

  .health-chain__facts > div:first-child {
    border-top: 0 !important;
  }
}
</style>

<script>
import HealthStatCard from 'components/health/HealthStatCard.vue'
import WitnessHealthList from 'components/health/WitnessHealthList.vue'
import HealthNodeSummary from 'components/health/HealthNodeSummary.vue'
import DataNotice from 'components/ui/DataNotice.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { fetchAccounts, fetchGlobalProps, fetchWitnessesByVote } from 'src/services/chain/chainData'
import { loadSnapshot, saveSnapshot } from 'src/services/snapshots'
import { BRIDGE_STATES, bridgeFeePolicy, probeBridge } from 'src/services/v4vapp'
import {
  chainVersions,
  formatCount,
  medianPrice,
  overallStatus,
  overallStatusColor,
  overallStatusLabel,
  participationRate,
  participationStatus,
  resourcePool,
  versionStatus
} from 'src/services/network'
import { hbdCondition } from 'src/services/hbdPeg'
import { formatDate, formatNumber, t } from 'src/i18n'
import {
  SCHEDULED_WITNESSES,
  aggregateWitnessHealth,
  formatHp,
  formatPercent,
  relativeTime,
  witnessHealth,
  witnessStatus,
  witnessVotesHp
} from 'src/services/witness/witnesses'

function settledValue (result, fallback = null) {
  return result.status === 'fulfilled' ? result.value : fallback
}

const SNAPSHOT_KEY = 'health:summary'

export default {
  name: 'Health',
  components: { HealthStatCard, WitnessHealthList, HealthNodeSummary, DataNotice },
  data () {
    return {
      props: null,
      medianHistory: null,
      feedHistory: null,
      config: {},
      schedule: null,
      hardforkVersion: '',
      daoAccount: null,
      accountCount: null,
      rankedWitnesses: [],
      nodeSummary: null,
      bridge: null,
      bridgeState: BRIDGE_STATES.UNKNOWN,
      bridgeError: '',
      bridgeLoading: false,
      bridgeCheckedAt: 0,
      loading: true,
      loadError: '',
      lastUpdated: null,
      staleAt: null
    }
  },
  computed: {
    offline () {
      return this.$online ? !this.$online.online : (typeof navigator !== 'undefined' && navigator.onLine === false)
    },
    globalProps () {
      return this.props && !this.props.empty ? this.props : this.$hiveStore.globalProps
    },
    propsReady () {
      const props = this.globalProps
      return Boolean(props && props.current_supply && props.current_hbd_supply && props.participation_count !== undefined)
    },
    headBlock () {
      return Number(this.globalProps?.head_block_number) || 0
    },
    irreversible () {
      return Number(this.globalProps?.last_irreversible_block_num) || 0
    },
    headBehind () {
      return this.headBlock && this.irreversible ? Math.max(0, this.headBlock - this.irreversible) : 0
    },
    participation () {
      return participationRate(this.globalProps?.participation_count)
    },
    participationStat () {
      return participationStatus(this.participation)
    },
    participationHint () {
      const count = Number(this.globalProps?.participation_count) || 0
      return t('healthPage.participationHint', { count: formatNumber(count) })
    },
    median () {
      return medianPrice(this.medianHistory)
    },
    witnessMedian () {
      const price = this.feedHistory?.market_median_history
      if (!price) return this.median
      return medianPrice({ current_median_history: price })
    },
    medianHint () {
      if (!this.witnessMedian.hiveUsd) return t('healthPage.witnessMedianUnavailable')
      return t('healthPage.medianHint', {
        price: this.witnessMedian.hiveUsd.toFixed(4),
        chain: this.median.label
      })
    },
    medianRange () {
      const history = this.feedHistory
      if (!history?.current_min_history || !history?.current_max_history) return '—'
      const min = medianPrice({ current_median_history: history.current_min_history }).hiveUsd
      const max = medianPrice({ current_median_history: history.current_max_history }).hiveUsd
      return '$' + min.toFixed(4) + '–$' + max.toFixed(4)
    },
    condition () {
      return hbdCondition({
        feed: this.feedHistory,
        median: this.medianHistory,
        globalProps: this.globalProps,
        treasuryHbd: this.daoAccount?.hbd_balance
      })
    },
    debt () {
      const debt = this.condition.debt
      return {
        hbd: debt.debtHbd,
        hiveAsHbd: debt.hiveAsHbdAtWitness,
        ratio: debt.marketRatio,
        status: this.condition.haircutActive
          ? { key: 'critical', label: t('healthPage.haircutActive'), color: 'negative' }
          : debt.marketStatus,
        hardLimit: debt.hardLimit,
        softLimit: debt.softLimit
      }
    },
    debtHint () {
      return t('healthPage.debtHint', {
        hbd: formatCount(this.debt.hbd, 0),
        hive: formatCount(this.debt.hiveAsHbd, 0)
      })
    },
    priceStatus () {
      if (!this.witnessMedian.hiveUsd) return { label: t('healthPage.unavailable'), color: 'grey' }
      if (this.condition.haircutActive) return { label: t('healthPage.haircutActive'), color: 'negative' }
      return this.debt.ratio !== null && this.debt.ratio >= 20
        ? { label: t('healthPage.debtPressure'), color: 'orange' }
        : { label: t('healthPage.pegFeedLive'), color: 'green' }
    },
    pool () {
      return resourcePool(this.globalProps, this.schedule)
    },
    poolHint () {
      const base = t('healthPage.poolHint', {
        vests: formatCount(this.pool.vestingShares / 1e9, 1),
        hp: formatCount(this.pool.hpPerMvest, 0)
      })
      return this.pool.subsidyPool
        ? base + ' · ' + t('healthPage.subsidyPool', { amount: formatCount(this.pool.subsidyPool.pool, 0) })
        : base
    },
    versions () {
      return chainVersions(this.config, this.schedule?.majority_version, this.hardforkVersion)
    },
    versionDrift () {
      return versionStatus(this.versions.blockchainVersion, this.versions.consensusVersion) === 'mismatch'
    },
    versionDriftLabel () {
      if (!this.versions.blockchainVersion || !this.versions.consensusVersion) return t('healthPage.versionUnknown')
      return this.versionDrift ? t('healthPage.versionDrift') : t('healthPage.versionMatches')
    },
    scheduledWitnesses () {
      return Array.isArray(this.schedule?.current_shuffled_witnesses) ? this.schedule.current_shuffled_witnesses : []
    },
    witnessRows () {
      return this.scheduledWitnesses.map((owner, index) => {
        const witness = this.rankedWitnesses.find(item => item.owner === owner)
        if (!witness) {
          return {
            owner,
            rank: index + 1,
            scheduled: true,
            running_version: '',
            votesHp: '—',
            missed: '—',
            feedAge: '—',
            health: [],
            status: 'ok',
            primaryWarnings: []
          }
        }
        const rank = this.rankedWitnesses.findIndex(item => item.owner === owner) + 1
        const health = witnessHealth(witness, {
          globalProps: this.globalProps,
          hardforkVersion: this.versions.consensusVersion,
          headBlock: this.headBlock,
          scheduled: rank > 0 && rank <= SCHEDULED_WITNESSES
        })
        return {
          ...witness,
          rank,
          scheduled: true,
          votesHp: formatHp(witnessVotesHp(witness.votes, this.globalProps)),
          missed: formatNumber(Number(witness.total_missed || 0)),
          feedAge: relativeTime(witness.last_hbd_exchange_update),
          health,
          status: witnessStatus(health),
          primaryWarnings: health.filter(item => item.severity !== 'info')
        }
      })
    },
    witnessSummary () {
      return aggregateWitnessHealth(this.witnessRows, {
        globalProps: this.globalProps,
        hardforkVersion: this.versions.consensusVersion,
        headBlock: this.headBlock
      })
    },
    printRate () {
      return (Number(this.globalProps?.hbd_print_rate) || 0) / 100
    },
    interestRate () {
      return (Number(this.globalProps?.hbd_interest_rate) || 0) / 100
    },
    latestBlocks () {
      const start = this.irreversible
      return start > 0 && start < 10 ** 15
        ? Array.from({ length: 10 }, (_, index) => start - index).filter(block => block > 0)
        : []
    },
    overall () {
      const levels = [
        this.participationStat.key === 'unknown' ? null : this.participationStat.key,
        this.debt.ratio === null ? null : this.debt.status.key,
        this.witnessSummary.critical ? 'critical' : (this.witnessSummary.warning ? 'warning' : null),
        this.nodeSummary?.unreachableCount ? 'warning' : null,
        this.versionDrift ? 'watch' : null
      ]
      return overallStatus(levels)
    },
    alerts () {
      const list = []
      if (this.participationStat.key === 'warning' || this.participationStat.key === 'critical') {
        list.push(t('healthPage.alertParticipation', {
          percent: formatPercent(this.participation, { digits: 1 })
        }))
      }
      if (this.debt.ratio !== null && this.debt.status.key !== 'ok') {
        list.push(t('healthPage.alertDebtRatio', {
          ratio: formatPercent(this.debt.ratio, { digits: 2 }),
          status: this.debt.status.label.toLowerCase()
        }))
      }
      if (this.witnessSummary.critical) {
        list.push(t('healthPage.alertWitnessCritical', { count: this.witnessSummary.critical }))
      } else if (this.witnessSummary.warning) {
        list.push(t('healthPage.alertWitnessWarning', { count: this.witnessSummary.warning }))
      }
      if (this.nodeSummary?.unreachableCount) {
        list.push(t('healthPage.alertNodesUnreachable', { count: this.nodeSummary.unreachableCount }))
      }
      if (this.versionDrift) {
        list.push(t('healthPage.alertVersionDrift', {
          node: this.versions.blockchainVersion,
          consensus: this.versions.consensusVersion
        }))
      }
      return list
    },
    lastUpdatedLabel () {
      if (!this.lastUpdated) return t('healthPage.notUpdated')
      return t('healthPage.updatedAt', {
        time: formatDate(this.lastUpdated, { hour: '2-digit', minute: '2-digit' })
      })
    },
    bridgeStateLabel () {
      if (this.bridgeState === BRIDGE_STATES.AVAILABLE) return t('healthPage.bridgeReachable')
      if (this.bridgeState === BRIDGE_STATES.DEGRADED) return t('healthPage.bridgeDegraded')
      if (this.bridgeState === BRIDGE_STATES.OFFLINE) return t('healthPage.bridgeOffline')
      if (this.bridgeState === BRIDGE_STATES.TIMEOUT) return t('healthPage.bridgeTimeout')
      if (this.bridgeState === BRIDGE_STATES.BLOCKED) return t('healthPage.bridgeBlocked')
      if (this.bridgeState === BRIDGE_STATES.UNAUTHORIZED) return t('healthPage.bridgeUnauthorized')
      return t('healthPage.bridgeUnknown')
    },
    bridgeStateNote () {
      if (this.bridgeState === BRIDGE_STATES.AVAILABLE) {
        return t('healthPage.bridgeNoteAvailable')
      }
      if (this.bridgeState === BRIDGE_STATES.DEGRADED) {
        return t('healthPage.bridgeNoteDegraded')
      }
      if (this.bridgeState === BRIDGE_STATES.OFFLINE) {
        return t('healthPage.bridgeNoteOffline')
      }
      if (this.bridgeState === BRIDGE_STATES.TIMEOUT) {
        return t('healthPage.bridgeNoteTimeout')
      }
      if (this.bridgeState === BRIDGE_STATES.BLOCKED) {
        return t('healthPage.bridgeNoteBlocked')
      }
      if (this.bridgeState === BRIDGE_STATES.UNAUTHORIZED) {
        return t('healthPage.bridgeNoteUnauthorized')
      }
      return t('healthPage.bridgeNoteUnknown')
    },
    bridgeIcon () {
      if (this.bridgeState === BRIDGE_STATES.AVAILABLE) return 'check_circle'
      if (this.bridgeState === BRIDGE_STATES.OFFLINE) return 'wifi_off'
      if (this.bridgeState === BRIDGE_STATES.BLOCKED) return 'shield'
      if (this.bridgeState === BRIDGE_STATES.UNAUTHORIZED) return 'lock'
      if (this.bridgeState === BRIDGE_STATES.UNKNOWN) return 'schedule'
      return 'warning'
    },
    bridgeColor () {
      if (this.bridgeState === BRIDGE_STATES.AVAILABLE) return 'green'
      if (this.bridgeState === BRIDGE_STATES.UNKNOWN) return 'grey'
      return 'orange'
    },
    bridgeCheckedLabel () {
      if (!this.bridgeCheckedAt) return ''
      return t('healthPage.bridgeCheckedAt', {
        time: formatDate(this.bridgeCheckedAt, { hour: '2-digit', minute: '2-digit' })
      })
    },
    bridgeEmptyLabel () {
      if (this.bridgeState === BRIDGE_STATES.UNKNOWN) {
        return this.bridgeError || t('healthPage.bridgeNotChecked')
      }
      return t('healthPage.bridgeValuesPending')
    },
    bridgeFeeLabel () {
      const policy = this.bridge ? bridgeFeePolicy(this.bridge) : null
      if (!policy) return '—'
      const percentLabel = (Math.round(policy.percent * 1000) / 10) + '%'
      const fixedLabel = t('healthPage.feeFixedSats', {
        amount: formatNumber(Number(policy.fixed))
      })
      return percentLabel + ' + ' + fixedLabel
    },
    bridgeRangeLabel () {
      const policy = this.bridge ? bridgeFeePolicy(this.bridge) : null
      if (!policy) return '—'
      return t('healthPage.feeRangeSats', {
        min: formatNumber(Number(policy.minSats)),
        max: formatNumber(Number(policy.maxSats))
      })
    },
    bridgeLndLabel () {
      const connection = this.bridge?.lnd_connection
      const onward = this.bridge?.onward_response?.state
      if (!connection && !onward) return '—'
      return [connection, onward].filter(Boolean).join(' · ')
    },
    bridgeQuoteLabel () {
      const config = this.bridge?.config?.min_max
      if (!config) return '—'
      const age = Number(config.quote_age_s)
      const stale = config.stale === true
      if (!Number.isFinite(age)) return stale ? t('healthPage.stale') : '—'
      return stale
        ? t('healthPage.quoteAgeStale', { seconds: Math.round(age) })
        : t('healthPage.quoteAgeFresh', { seconds: Math.round(age) })
    }
  },
  mounted () {
    setPageMeta({
      title: t('healthPage.metaTitle'),
      description: t('healthPage.metaDescription'),
      url: '/health'
    })
    this.load()
    this.loadBridge(false)
  },
  methods: {
    formatCount,
    formatPercent,
    overallStatusColor,
    overallStatusLabel,
    async loadBridge (force = true) {
      this.bridgeLoading = true
      try {
        const result = await probeBridge({ force })
        this.bridge = result.status
        this.bridgeState = result.state
        this.bridgeError = result.status ? '' : result.error
        this.bridgeCheckedAt = result.at
      } finally {
        this.bridgeLoading = false
      }
    },
    async load () {
      this.loading = true
      this.loadError = ''
      try {
        const [props, median, feed, config, schedule, hardfork, accounts, count, witnesses] = await Promise.allSettled([
          // The head and the witness rows feed the same missed-block check, so
          // both must be read fresh together; mixing cached generations makes
          // healthy consensus witnesses look like they missed blocks.
          fetchGlobalProps({ force: true }),
          this.$hive.api.getCurrentMedianHistoryPriceAsync(),
          this.$hive.api.callAsync('condenser_api.get_feed_history', []),
          this.$hive.api.callAsync('condenser_api.get_config', []),
          this.$hive.api.callAsync('condenser_api.get_witness_schedule', []),
          this.$hive.api.callAsync('condenser_api.get_hardfork_version', []),
          fetchAccounts(['hive.fund']),
          this.$hive.api.getAccountCountAsync(),
          fetchWitnessesByVote(200, { force: true })
        ])

        this.props = settledValue(props, this.globalProps)
        if (this.props && !this.props.empty) this.$hiveStore.updateGlobalProps(this.props)
        this.medianHistory = settledValue(median)
        this.feedHistory = settledValue(feed)
        this.config = settledValue(config, {}) || {}
        this.schedule = settledValue(schedule)
        this.hardforkVersion = settledValue(hardfork, '') || ''
        const dao = settledValue(accounts, [])
        this.daoAccount = Array.isArray(dao) ? dao[0] || null : null
        this.accountCount = settledValue(count)
        this.rankedWitnesses = settledValue(witnesses, []) || []

        const failedChecks = [props, median, feed, config, schedule, hardfork, accounts, count, witnesses]
          .filter(result => result.status === 'rejected').length

        if (this.propsReady) {
          if (failedChecks > 0) {
            this.staleAt = this.lastUpdated || Date.now()
          } else {
            this.staleAt = null
          }
          this.lastUpdated = Date.now()
          this.saveSnapshot()
        } else if (this.restoreSnapshot()) {
          this.loadError = ''
        } else {
          this.loadError = t('healthPage.loadErrorProps')
        }
      } catch {
        if (!this.restoreSnapshot()) {
          this.loadError = t('healthPage.loadError')
          this.$q.notify({ type: 'negative', message: t('healthPage.loadNotify') })
        }
      } finally {
        this.loading = false
      }
    },
    saveSnapshot () {
      saveSnapshot(SNAPSHOT_KEY, {
        props: this.props,
        medianHistory: this.medianHistory,
        feedHistory: this.feedHistory,
        config: this.config,
        schedule: this.schedule,
        hardforkVersion: this.hardforkVersion,
        daoAccount: this.daoAccount,
        accountCount: this.accountCount,
        rankedWitnesses: this.rankedWitnesses,
        lastUpdated: this.lastUpdated
      })
    },
    restoreSnapshot () {
      const snapshot = loadSnapshot(SNAPSHOT_KEY)
      const data = snapshot?.data
      if (!data?.props) return false
      this.props = data.props
      this.medianHistory = data.medianHistory || null
      this.feedHistory = data.feedHistory || null
      this.config = data.config || {}
      this.schedule = data.schedule || null
      this.hardforkVersion = data.hardforkVersion || ''
      this.daoAccount = data.daoAccount || null
      this.accountCount = data.accountCount ?? null
      this.rankedWitnesses = Array.isArray(data.rankedWitnesses) ? data.rankedWitnesses : []
      this.lastUpdated = Number(data.lastUpdated) || snapshot.savedAt
      this.staleAt = this.lastUpdated
      return true
    },
    refresh () {
      this.load()
      this.loadBridge(true)
      this.$refs.nodeSummary?.load()
    }
  }
}
</script>
