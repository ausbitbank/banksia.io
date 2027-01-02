<template>
  <q-page class="net-page">
    <div class="net-shell witness-public">
      <header class="net-head">
        <div class="net-head__text">
          <div class="net-eyebrow">
            <q-icon name="how_to_vote" size="14px" aria-hidden="true" />
            {{ $t('witnessPublic.eyebrow') }}
          </div>
          <h1 class="net-head__title">@{{ username }}</h1>
          <p class="net-intro">
            {{ description || $t('witnessPublic.descriptionFallback') }}
          </p>
        </div>
        <div class="net-actions">
          <q-btn no-caps outline color="primary" icon="how_to_vote" :label="$t('witnessPublic.directory')" to="/witnesses" />
          <q-btn v-if="isOwner" no-caps outline color="primary" icon="tune" :label="$t('witnessPublic.manage')" to="/witness" />
          <q-btn flat round dense icon="refresh" :aria-label="$t('witnessPublic.refreshAria')" :title="$t('witnessPublic.refreshAria')" :loading="loading" @click="load" />
        </div>
      </header>

      <q-card v-if="loading && !witness" flat bordered class="witness-public__state">
        <q-skeleton type="rect" height="120px" />
        <q-skeleton type="rect" height="260px" class="q-mt-md" />
      </q-card>

      <q-card v-else-if="loadError" flat bordered class="net-state net-state--error">
        <q-icon name="error_outline" size="2em" aria-hidden="true" />
        <div>{{ loadError }}</div>
        <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('witnessPublic.retry')" @click="load" />
      </q-card>

      <template v-else-if="witness">
        <q-card flat bordered class="witness-public__banner" :class="'is-' + statusKey">
          <div class="witness-public__banner-body">
            <q-icon :name="statusIcon" :color="statusColor" size="26px" :aria-label="statusLabel" />
            <div>
              <h2 class="witness-public__banner-title">{{ statusLabel }}</h2>
              <p>
                <template v-if="witnessSigningDisabled">{{ $t('witnessPublic.signingDisabledNote') }}</template>
                <template v-else-if="!rankAvailable">{{ $t('witnessPublic.rankUnavailableNote') }}</template>
                <template v-else-if="rankInfo.inTopTwenty">{{ $t('witnessPublic.topTwentyNote') }}</template>
                <template v-else-if="rankInfo.inConsensus">{{ $t('witnessPublic.runnerUpNote') }}</template>
                <template v-else>{{ $t('witnessPublic.backupNote') }}</template>
              </p>
            </div>
            <span class="witness-public__banner-time">{{ $t('witnessPublic.updated', { time: updatedLabel }) }}</span>
          </div>
        </q-card>

        <div class="net-stat-grid">
          <health-stat-card
            :label="$t('witnessPublic.voteRank')"
            :value="rankAvailable && rankInfo.activeRank ? '#' + rankInfo.activeRank : '—'"
            icon="leaderboard"
            :status-label="rankAvailable ? (rankInfo.inTopTwenty ? $t('witnessPublic.statusElected') : (rankInfo.inConsensus ? $t('witnessPublic.statusRunnerUp') : $t('witnessPublic.statusBackup'))) : $t('witnessPublic.statusRankUnavailable')"
            :status-color="rankAvailable ? (rankInfo.inTopTwenty ? 'green' : (rankInfo.inConsensus ? 'orange' : 'blue-grey-9')) : 'grey'"
            :status-text-color="rankAvailable && !rankInfo.inTopTwenty && !rankInfo.inConsensus ? 'white' : 'black'"
            :hint="rankAvailable ? $t('witnessPublic.rankHint', { total: rankInfo.totalActive }) : $t('witnessPublic.rankHintUnavailable')"
          />
          <health-stat-card
            :label="$t('witnessPublic.approval')"
            :value="votesHp"
            icon="how_to_vote"
            :hint="rankAvailable ? (rankInfo.inTopTwenty ? $t('witnessPublic.approvalBuffer', { buffer: formatHp(rankInfo.bufferHp) }) : $t('witnessPublic.approvalGap', { gap: formatHp(rankInfo.gapHp) })) : $t('witnessPublic.approvalUnavailable')"
          />
          <health-stat-card
            :label="$t('witnessPublic.priceFeed')"
            :value="feed.label"
            icon="price_change"
            :status-label="feed.countsForMedian ? $t('witnessPublic.inMedian') : $t('witnessPublic.notInMedian')"
            :status-color="feed.color"
            :hint="feed.rate ? $t('witnessPublic.feedHint', { rate: feedRateLabel(feed.rate), age: feed.ageLabel }) : $t('witnessPublic.noFeed')"
          />
          <health-stat-card
            :label="$t('witnessPublic.version')"
            :value="'v' + (witness.running_version || '?')"
            icon="system_update"
            :status-label="versionStatus.label"
            :status-color="versionStatus.color"
            :hint="$t('witnessPublic.majority', { version: schedule?.majority_version || hardforkVersion || '—' })"
          />
          <health-stat-card
            :label="$t('witnessPublic.signing')"
            :value="production.status.label"
            icon="sensors"
            :status-label="production.disabled ? $t('witnessPublic.signingDisabled') : (production.scheduled ? $t('witnessPublic.signingScheduled') : $t('witnessPublic.signingStandby'))"
            :status-color="production.status.color"
            :status-text-color="production.status.color === 'negative' ? 'white' : 'black'"
            :hint="production.gapLabel"
          />
          <health-stat-card
            :label="$t('witnessPublic.directVoters')"
            :value="voterCount === null ? (voterLoading ? '…' : '—') : $formatNumber(voterCount) + (voterCountTruncated ? '+' : '')"
            icon="groups"
            :hint="voterCount === null ? $t('witnessPublic.voterCountUnavailable') : $t('witnessPublic.voterHint')"
          />
        </div>

        <section class="net-section" aria-labelledby="witness-public-signing-title">
          <div class="net-section__head">
            <div>
              <h2 id="witness-public-signing-title" class="net-section__title">{{ $t('witnessPublic.signingTitle') }}</h2>
              <span class="net-section__hint">{{ $t('witnessPublic.signingHint') }}</span>
            </div>
          </div>

          <q-card flat bordered class="witness-public__panel">
            <q-card-section>
              <dl class="witness-public__facts">
                <div><dt>{{ $t('witnessPublic.lastConfirmedBlock') }}</dt><dd>{{ production.lastConfirmedLabel }}</dd></div>
                <div><dt>{{ $t('witnessPublic.headGap') }}</dt><dd :class="production.gap > 60 ? 'is-warn' : ''">{{ production.gapLabel }}</dd></div>
                <div><dt>{{ $t('witnessPublic.currentProducer') }}</dt><dd>@{{ production.currentProducer || '—' }}</dd></div>
                <div><dt>{{ $t('witnessPublic.nextShuffle') }}</dt><dd>{{ production.nextShuffleIn ? $t('witnessPublic.nextShuffleIn', { count: production.nextShuffleIn }) : '—' }}</dd></div>
                <div><dt>{{ $t('witnessPublic.shufflePosition') }}</dt><dd>{{ production.schedulePosition ? $t('witnessPublic.slotOf', { position: production.schedulePosition, size: production.scheduleSize }) : $t('witnessPublic.notListed') }}</dd></div>
                <div><dt>{{ $t('witnessPublic.cumulativeMissed') }}</dt><dd>{{ $formatNumber(Number(witness.total_missed || 0)) }}</dd></div>
              </dl>
              <p class="witness-public__note">
                {{ $t('witnessPublic.cumulativeNote') }}
              </p>
            </q-card-section>
          </q-card>
        </section>

        <section class="net-section" aria-labelledby="witness-public-profile-title">
          <div class="net-section__head">
            <div>
              <h2 id="witness-public-profile-title" class="net-section__title">{{ $t('witnessPublic.profileTitle') }}</h2>
              <span class="net-section__hint">{{ $t('witnessPublic.profileHint') }}</span>
            </div>
          </div>

          <q-card flat bordered class="witness-public__panel">
            <q-card-section>
              <p v-if="description" class="witness-public__description">{{ description }}</p>
              <p v-else class="witness-public__note">{{ $t('witnessPublic.noDescription') }}</p>
              <dl class="witness-public__facts">
                <div>
                  <dt>{{ $t('witnessPublic.witnessUrl') }}</dt>
                  <dd>
                    <a v-if="safeWitnessUrl" :href="safeWitnessUrl" target="_blank" rel="noopener noreferrer">{{ prettyWitnessUrl }}</a>
                    <span v-else>{{ witness.url || $t('witnessPublic.notSet') }}</span>
                  </dd>
                </div>
                <div><dt>{{ $t('witnessPublic.witnessSince') }}</dt><dd>{{ registeredLabel }}</dd></div>
                <div><dt>{{ $t('witnessPublic.hardforkVote') }}</dt><dd>v{{ witness.hardfork_version_vote || '—' }}</dd></div>
                <div><dt>{{ $t('witnessPublic.lastFeedUpdate') }}</dt><dd>{{ feed.ageLabel }}</dd></div>
              </dl>
              <div class="witness-public__links">
                <router-link :to="'/@' + username">{{ $t('witnessPublic.linkProfile') }}</router-link>
                <router-link :to="'/@' + username + '/blog'">{{ $t('witnessPublic.linkBlog') }}</router-link>
                <router-link :to="'/@' + username + '/wallet'">{{ $t('witnessPublic.linkWallet') }}</router-link>
                <router-link :to="'/witnesses?search=' + encodeURIComponent(username)">{{ $t('witnessPublic.linkCompare') }}</router-link>
              </div>
            </q-card-section>
          </q-card>
        </section>

        <section class="net-section" aria-labelledby="witness-public-vote-title">
          <div class="net-section__head">
            <div>
              <h2 id="witness-public-vote-title" class="net-section__title">{{ $t('witnessPublic.supportTitle') }}</h2>
              <span class="net-section__hint">{{ $t('witnessPublic.supportHint') }}</span>
            </div>
            <q-btn flat dense no-caps color="primary" icon="link" :label="$t('userLogin.copyLink')" @click="copyLink" />
          </div>

          <q-card flat bordered class="witness-public__panel witness-public__vote">
            <q-card-section>
              <div class="witness-public__vote-row">
                <div>
                  <strong>{{ voted ? $t('witnessPublic.votedFor', { username }) : $t('witnessPublic.voteFor', { username }) }}</strong>
                  <span v-if="proxy">{{ $t('witnessPublic.proxyNote', { proxy }) }}</span>
                  <span v-else-if="!loggedInUser">{{ $t('witnessPublic.loginHint') }}</span>
                  <span v-else>{{ $t('witnessPublic.votePowerHint') }}</span>
                </div>
                <q-btn
                  v-if="!loggedInUser"
                  no-caps
                  color="primary"
                  icon="login"
                  :label="$t('witnessPublic.logInToVote')"
                  to="/start"
                />
                <q-btn
                  v-else
                  no-caps
                  :color="voted ? 'red-9' : 'green-9'"
                  :outline="!voted"
                  :icon="voted ? 'remove_circle_outline' : 'how_to_vote'"
                  :label="voted ? $t('witnessPublic.unvote') : $t('witnessPublic.vote')"
                  :disable="Boolean(proxy)"
                  @click="toggleVote"
                >
                  <q-badge class="witness-public__authority" color="orange-9" text-color="black">active</q-badge>
                </q-btn>
              </div>
              <div class="witness-public__share">
                <span>{{ $t('witnessPublic.share') }}</span>
                <a :href="'https://twitter.com/intent/tweet?text=' + encodeURIComponent(shareText) + '&url=' + encodeURIComponent(shareUrl)" target="_blank" rel="noopener noreferrer">X</a>
                <a :href="'https://hive.blog/@' + username" target="_blank" rel="noopener noreferrer">Hive</a>
                <router-link :to="ownerConsoleUrl" v-if="isOwner">{{ $t('witnessPublic.openControlPanel') }}</router-link>
              </div>
            </q-card-section>
          </q-card>
        </section>

        <section v-if="healthWarnings.length" class="net-section" aria-labelledby="witness-public-health-title">
          <div class="net-section__head">
            <div>
              <h2 id="witness-public-health-title" class="net-section__title">{{ $t('witnessPublic.healthTitle') }}</h2>
              <span class="net-section__hint">{{ $t('witnessPublic.healthHint') }}</span>
            </div>
          </div>
          <ul class="witness-public__warnings">
            <li v-for="warning in healthWarnings" :key="warning.id" :class="'is-' + warning.severity">
              <q-icon :name="warning.icon" size="16px" aria-hidden="true" />
              <span><strong>{{ warning.label }}:</strong> {{ warning.detail }}</span>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </q-page>
</template>

<style scoped>
.witness-public {
  min-width: 0;
}

.witness-public__state {
  padding: var(--space-5);
}

.witness-public__banner {
  overflow: hidden;
  margin-bottom: var(--space-4);
  border-color: color-mix(in srgb, var(--c-positive) 30%, transparent);
  background: color-mix(in srgb, var(--c-positive) 5%, transparent);
}

.witness-public__banner.is-warning {
  border-color: color-mix(in srgb, var(--c-warning) 35%, transparent);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
}

.witness-public__banner.is-critical {
  border-color: color-mix(in srgb, var(--c-negative) 40%, transparent);
  background: color-mix(in srgb, var(--c-negative) 6%, transparent);
}

.witness-public__banner-body {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  padding: 0.85rem 1rem;
}

.witness-public__banner-body > div {
  flex: 1;
  min-width: 0;
}

.witness-public__banner-title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.witness-public__banner-body p {
  margin: 0.2rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.witness-public__banner-time {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.witness-public__panel {
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-public__facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
  gap: var(--space-3);
  margin: 0;
}

.witness-public__facts div {
  min-width: 0;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-public__facts dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.witness-public__facts dd {
  margin: 0.1rem 0 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.witness-public__facts dd.is-warn { color: var(--c-warning-soft); }

.witness-public__facts a {
  color: var(--c-link);
  text-decoration: none;
}

.witness-public__note {
  margin: 0.65rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.witness-public__description {
  margin: 0 0 0.75rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
  white-space: pre-wrap;
}

.witness-public__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.85rem;
  margin-top: 0.75rem;
  font-size: var(--fs-xs);
  font-weight: 600;
}

.witness-public__links a {
  color: var(--c-link);
  text-decoration: none;
}

.witness-public__vote-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.witness-public__vote-row > div {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
}

.witness-public__vote-row strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.witness-public__vote-row span {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.witness-public__authority {
  margin-left: 0.3rem;
  font-size: var(--fs-2xs);
}

.witness-public__share {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
  margin-top: var(--space-3);
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.witness-public__share a {
  color: var(--c-link);
  text-decoration: none;
  font-weight: 600;
}

.witness-public__warnings {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.witness-public__warnings li {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.witness-public__warnings li.is-critical {
  border-color: color-mix(in srgb, var(--c-negative) 40%, transparent);
  color: var(--c-negative);
}

.witness-public__warnings li.is-warning {
  border-color: color-mix(in srgb, var(--c-warning) 40%, transparent);
  color: var(--c-warning-soft);
}

@media (max-width: 599px) {
  .witness-public__banner-body {
    flex-wrap: wrap;
  }

  .witness-public__banner-time {
    width: 100%;
  }
}
</style>

<script>
import HealthStatCard from 'components/health/HealthStatCard.vue'
import { copyToClipboard } from 'quasar'
import { setPageMeta, buildBreadcrumbList, BASE_URL, SITE_NAME } from 'src/utils/pageMeta'
import {
  fetchAccount,
  fetchMedianHistoryPrice,
  fetchWitnessByAccount,
  fetchWitnessSnapshot
} from 'src/services/chain/chainData'
import { fetchWitnessSchedule } from 'src/services/witness/witnessData'
import { fetchWitnessVoters } from 'src/services/witness/witnessVoters'
import {
  DISABLED_SIGNING_KEY,
  formatHp,
  relativeTime,
  witnessHealth,
  witnessVoteQueueItem,
  witnessVotesHp
} from 'src/services/witness/witnesses'
import { feedRateLabel, feedStatus, medianHbdPerHive } from 'src/services/witness/witnessFeed'
import {
  witnessProductionSummary,
  witnessRankInfo,
  witnessVersionStatus
} from 'src/services/witness/witnessControl'
import { parseAccountMetadata, profileFromMetadata } from 'src/services/account/accountMetadata'
import { recordQueuedAction } from 'src/services/governance/governanceJournal'
import { t } from 'src/i18n'

export default {
  name: 'WitnessPublic',
  components: { HealthStatCard },
  data () {
    return {
      username: String(this.$route.params.username || '').replace(/^@/, '').trim().toLowerCase(),
      witness: null,
      witnesses: [],
      rankAvailable: false,
      schedule: null,
      account: null,
      globalProps: null,
      headBlock: 0,
      hardforkVersion: '',
      medianPrice: null,
      loading: false,
      loadError: '',
      updatedAt: 0,
      requestToken: 0,
      voterCount: null,
      voterCountTruncated: false,
      voterLoading: false,
      voterToken: 0,
      optimisticVoted: null
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    isOwner () {
      return Boolean(this.loggedInUser) && this.loggedInUser === this.username
    },
    rankInfo () {
      return witnessRankInfo(this.witnesses, this.username, this.globalProps)
    },
    votesHp () {
      return this.witness ? formatHp(witnessVotesHp(this.witness.votes, this.globalProps)) : '—'
    },
    feed () {
      return feedStatus({
        witness: this.witness,
        median: medianHbdPerHive(this.medianPrice),
        now: this.updatedAt || Date.now(),
        rank: this.rankAvailable ? this.rankInfo.activeRank : null
      })
    },
    production () {
      return witnessProductionSummary({
        witness: this.witness,
        globalProps: this.globalProps,
        schedule: this.schedule,
        scheduled: this.rankAvailable && this.rankInfo.found ? this.rankInfo.activeRank <= 21 : false,
        now: this.updatedAt || Date.now()
      })
    },
    versionStatus () {
      return witnessVersionStatus({
        runningVersion: this.witness?.running_version,
        majorityVersion: this.schedule?.majority_version,
        hardforkVersion: this.hardforkVersion
      })
    },
    healthWarnings () {
      if (!this.witness) return []
      return witnessHealth(this.witness, {
        globalProps: this.globalProps,
        hardforkVersion: this.schedule?.majority_version || this.hardforkVersion,
        headBlock: this.headBlock,
        scheduled: this.rankAvailable && this.rankInfo.found ? this.rankInfo.activeRank <= 20 : false
      }).filter(warning => warning.severity !== 'info')
    },
    witnessSigningDisabled () {
      return this.witness?.signing_key === DISABLED_SIGNING_KEY
    },
    statusKey () {
      if (this.witnessSigningDisabled) return 'critical'
      if (!this.rankAvailable) return 'warning'
      if (this.healthWarnings.some(warning => warning.severity === 'critical')) return 'critical'
      if (this.healthWarnings.length) return 'warning'
      return 'ok'
    },
    statusLabel () {
      if (this.witnessSigningDisabled) return t('witnessPublic.statusSigningDisabled')
      if (!this.rankAvailable) return t('witnessPublic.statusWitness')
      if (this.rankInfo.inTopTwenty) return t('witnessPublic.statusElectedBlock')
      if (this.rankInfo.inConsensus) return t('witnessPublic.statusRunnerUpBlock')
      return t('witnessPublic.statusBackupBlock')
    },
    statusColor () {
      if (this.statusKey === 'critical') return 'red'
      if (this.statusKey === 'warning') return 'orange'
      return 'green'
    },
    statusIcon () {
      if (this.statusKey === 'critical') return 'error'
      if (this.statusKey === 'warning') return 'warning'
      return 'check_circle'
    },
    updatedLabel () {
      return this.updatedAt ? relativeTime(new Date(this.updatedAt).toISOString()) : '—'
    },
    description () {
      const parsed = parseAccountMetadata(this.account?.posting_json_metadata)
      return profileFromMetadata(parsed.value).witness_description || ''
    },
    safeWitnessUrl () {
      const value = String(this.witness?.url || '').trim()
      return /^https?:\/\//i.test(value) ? value : ''
    },
    prettyWitnessUrl () {
      return String(this.witness?.url || '').replace(/^https?:\/\//, '').replace(/\/+$/, '')
    },
    registeredLabel () {
      if (!this.witness?.created || this.witness.created === '1970-01-01T00:00:00') return t('witnessPublic.longStanding')
      return relativeTime(this.witness.created)
    },
    proxy () {
      return this.loggedInUser ? (this.$hiveStore.accounts[this.loggedInUser]?.proxy || '') : ''
    },
    voted () {
      if (this.optimisticVoted !== null) return this.optimisticVoted
      const votes = this.$hiveStore.accounts[this.loggedInUser]?.witness_votes
      return Array.isArray(votes) && votes.includes(this.username)
    },
    shareUrl () {
      if (typeof window === 'undefined') return '/witness/' + this.username
      return window.location.origin + '/witness/' + this.username
    },
    shareText () {
      return t('witnessPublic.shareText', {
        username: this.username,
        rank: this.rankAvailable ? (this.rankInfo.activeRank || '—') : '—',
        approval: this.votesHp
      })
    },
    ownerConsoleUrl () {
      return '/witness'
    }
  },
  watch: {
    '$route.params.username' (value) {
      const next = String(value || '').replace(/^@/, '').trim().toLowerCase()
      if (next && next !== this.username) {
        this.username = next
        this.load()
      }
    }
  },
  mounted () {
    this.load()
  },
  methods: {
    formatHp,
    feedRateLabel,
    async load () {
      if (!this.username) {
        this.loadError = t('witnessPublic.accountRequired')
        return
      }
      const token = ++this.requestToken
      this.loading = true
      this.loadError = ''
      this.voterToken += 1
      this.voterCount = null
      this.voterCountTruncated = false
      this.rankAvailable = false
      try {
        const results = await Promise.allSettled([
          fetchWitnessSnapshot(300),
          fetchWitnessByAccount(this.username, { force: true }),
          fetchWitnessSchedule(),
          fetchAccount(this.username),
          this.$hive.api.callAsync('condenser_api.get_hardfork_version', []),
          fetchMedianHistoryPrice(),
          this.loggedInUser ? this.$hiveStore.getAccount(this.loggedInUser) : Promise.resolve()
        ])
        if (token !== this.requestToken) return
        const [snapshotResult, witnessResult, scheduleResult, accountResult, hardforkResult, medianResult] = results

        const snapshot = snapshotResult.status === 'fulfilled' ? snapshotResult.value : null
        const witness = witnessResult.status === 'fulfilled' ? witnessResult.value : null
        if (!witness?.owner) {
          this.witness = null
          this.loadError = t('witnessPublic.notRegistered', { username: this.username })
          return
        }

        const list = snapshot?.witnesses?.length ? snapshot.witnesses : []
        if (!list.some(row => row.owner === witness.owner)) list.push(witness)
        this.witness = witness
        this.witnesses = list
        this.rankAvailable = Boolean(snapshot?.witnesses?.length)
        this.globalProps = snapshot?.globalProps || (this.$hiveStore.globalProps?.empty ? null : this.$hiveStore.globalProps) || null
        this.headBlock = snapshot?.headBlock || Number(this.globalProps?.head_block_number) || 0
        this.schedule = scheduleResult.status === 'fulfilled' ? scheduleResult.value : null
        this.account = accountResult.status === 'fulfilled' ? accountResult.value : null
        this.hardforkVersion = hardforkResult.status === 'fulfilled' ? (hardforkResult.value || '') : ''
        this.medianPrice = medianResult.status === 'fulfilled' ? medianResult.value : null
        this.optimisticVoted = null
        this.updatedAt = Date.now()
        this.loadVoterCount()

        const rank = witnessRankInfo(list, this.username, this.globalProps)
        const title = t('witnessPublic.metaTitle', { username: this.username, rank: rank.activeRank || '—' })
        const description = [
          rank.inTopTwenty ? t('witnessPublic.metaElected') : t('witnessPublic.metaBackup'),
          t('witnessPublic.metaApproval', { approval: formatHp(witnessVotesHp(witness.votes, this.globalProps)) }),
          t('witnessPublic.metaRunning', { version: witness.running_version || '?' }),
          t('witnessPublic.metaLastFeed', { time: relativeTime(witness.last_hbd_exchange_update) })
        ].join(' · ')
        const profileUrl = BASE_URL + '/witness/' + this.username
        setPageMeta({
          title,
          description,
          image: 'https://images.hive.blog/u/' + this.username + '/avatar',
          imageAlt: t('witnessPublic.imageAlt', { username: this.username }),
          url: profileUrl,
          type: 'profile',
          jsonLd: [
            {
              '@context': 'https://schema.org',
              '@type': 'ProfilePage',
              mainEntity: {
                '@type': 'Person',
                name: '@' + this.username,
                alternateName: this.username,
                identifier: this.username,
                url: profileUrl,
                description,
                image: 'https://images.hive.blog/u/' + this.username + '/avatar'
              },
              publisher: { '@type': 'Organization', name: SITE_NAME, url: BASE_URL }
            },
            buildBreadcrumbList([
              { name: t('common.home'), url: BASE_URL + '/' },
              { name: t('witnessPublic.witnessesBreadcrumb'), url: BASE_URL + '/witnesses' },
              { name: '@' + this.username, url: profileUrl }
            ])
          ]
        })
      } catch {
        if (token !== this.requestToken) return
        this.loadError = t('witnessPublic.loadError', { username: this.username })
      } finally {
        if (token === this.requestToken) this.loading = false
      }
    },
    async loadVoterCount () {
      if (!this.username) return
      const token = ++this.voterToken
      this.voterLoading = true
      try {
        const voters = await fetchWitnessVoters(this.username, { limit: 5000 })
        if (token !== this.voterToken) return
        this.voterCount = voters.length
        this.voterCountTruncated = voters.length >= 5000
      } catch {
        if (token !== this.voterToken) return
        this.voterCount = null
      } finally {
        if (token === this.voterToken) this.voterLoading = false
      }
    },
    toggleVote () {
      if (!this.loggedInUser) return
      if (this.proxy) {
        this.$q.notify({ type: 'warning', message: t('witnessPublic.proxyFirst', { proxy: this.proxy }) })
        return
      }
      const approve = !this.voted
      this.$hiveStore.addToQueue(witnessVoteQueueItem(this.loggedInUser, this.username, approve))
      this.optimisticVoted = approve
      recordQueuedAction(this.loggedInUser, {
        type: 'witness-vote',
        summary: approve
          ? t('witnessPublic.voteQueuedSummary', { username: this.username })
          : t('witnessPublic.unvoteQueuedSummary', { username: this.username }),
        meta: { witness: this.username, approve }
      })
      this.$q.notify({
        type: approve ? 'positive' : 'info',
        message: approve
          ? t('witnessPublic.voteQueued', { username: this.username })
          : t('witnessPublic.unvoteQueued', { username: this.username })
      })
    },
    copyLink () {
      copyToClipboard(this.shareUrl)
      this.$q.notify({ type: 'positive', message: t('witnessPublic.linkCopied') })
    }
  }
}
</script>
