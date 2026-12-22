<template>
  <q-page class="net-page">
    <div class="net-shell witness-public">
      <header class="net-head">
        <div class="net-head__text">
          <div class="net-eyebrow">
            <q-icon name="how_to_vote" size="14px" aria-hidden="true" />
            Hive witness
          </div>
          <h1 class="net-head__title">@{{ username }}</h1>
          <p class="net-intro">
            {{ description || 'A Hive block producer. Review signing, price feed, version and voter support before you vote.' }}
          </p>
        </div>
        <div class="net-actions">
          <q-btn no-caps outline color="primary" icon="how_to_vote" label="Witness directory" to="/witnesses" />
          <q-btn v-if="isOwner" no-caps outline color="primary" icon="tune" label="Manage witness" to="/witness" />
          <q-btn flat round dense icon="refresh" aria-label="Refresh witness profile" title="Refresh witness profile" :loading="loading" @click="load" />
        </div>
      </header>

      <q-card v-if="loading && !witness" flat bordered class="witness-public__state">
        <q-skeleton type="rect" height="120px" />
        <q-skeleton type="rect" height="260px" class="q-mt-md" />
      </q-card>

      <q-card v-else-if="loadError" flat bordered class="net-state net-state--error">
        <q-icon name="error_outline" size="2em" aria-hidden="true" />
        <div>{{ loadError }}</div>
        <q-btn flat dense no-caps color="primary" icon="refresh" label="Retry" @click="load" />
      </q-card>

      <template v-else-if="witness">
        <q-card flat bordered class="witness-public__banner" :class="'is-' + statusKey">
          <div class="witness-public__banner-body">
            <q-icon :name="statusIcon" :color="statusColor" size="26px" :aria-label="statusLabel" />
            <div>
              <h2 class="witness-public__banner-title">{{ statusLabel }}</h2>
              <p>
                <template v-if="witnessSigningDisabled">This witness is not signing blocks. The null signing key is published on chain.</template>
                <template v-else-if="!rankAvailable">Rank data is unavailable right now. Signing and feed status are still read from the chain.</template>
                <template v-else-if="rankInfo.inTopTwenty">Currently elected in the top 20 by community approval.</template>
                <template v-else-if="rankInfo.inConsensus">Currently the consensus runner-up, one step outside the elected top 20.</template>
                <template v-else>Currently a backup witness outside the top 20.</template>
              </p>
            </div>
            <span class="witness-public__banner-time">Updated {{ updatedLabel }}</span>
          </div>
        </q-card>

        <div class="net-stat-grid">
          <health-stat-card
            label="Vote rank"
            :value="rankAvailable && rankInfo.activeRank ? '#' + rankInfo.activeRank : '—'"
            icon="leaderboard"
            :status-label="rankAvailable ? (rankInfo.inTopTwenty ? 'Elected' : (rankInfo.inConsensus ? 'Runner-up' : 'Backup')) : 'Rank unavailable'"
            :status-color="rankAvailable ? (rankInfo.inTopTwenty ? 'green' : (rankInfo.inConsensus ? 'orange' : 'blue-grey-9')) : 'grey'"
            :status-text-color="rankAvailable && !rankInfo.inTopTwenty && !rankInfo.inConsensus ? 'white' : 'black'"
            :hint="rankAvailable ? 'Active rank of ' + rankInfo.totalActive + ' active witnesses' : 'The ranked witness list is unavailable right now'"
          />
          <health-stat-card
            label="Approval"
            :value="votesHp"
            icon="how_to_vote"
            :hint="rankAvailable ? (rankInfo.inTopTwenty ? 'Buffer ' + formatHp(rankInfo.bufferHp) + ' above #20' : 'Gap ' + formatHp(rankInfo.gapHp) + ' to #20') : 'Approval from the witness row; cutoff unavailable'"
          />
          <health-stat-card
            label="Price feed"
            :value="feed.label"
            icon="price_change"
            :status-label="feed.countsForMedian ? 'In median' : 'Not in median'"
            :status-color="feed.color"
            :hint="feed.rate ? feedRateLabel(feed.rate) + ' · ' + feed.ageLabel : 'No feed published'"
          />
          <health-stat-card
            label="Version"
            :value="'v' + (witness.running_version || '?')"
            icon="system_update"
            :status-label="versionStatus.label"
            :status-color="versionStatus.color"
            :hint="'Majority v' + (schedule?.majority_version || hardforkVersion || '—')"
          />
          <health-stat-card
            label="Signing"
            :value="production.status.label"
            icon="sensors"
            :status-label="production.disabled ? 'Disabled' : (production.scheduled ? 'Scheduled' : 'Standby')"
            :status-color="production.status.color"
            :status-text-color="production.status.color === 'negative' ? 'white' : 'black'"
            :hint="production.gapLabel"
          />
          <health-stat-card
            label="Direct voters"
            :value="voterCount === null ? (voterLoading ? '…' : '—') : voterCount.toLocaleString('en-US') + (voterCountTruncated ? '+' : '')"
            icon="groups"
            :hint="voterCount === null ? 'Voter count unavailable' : 'Direct voter accounts; approval includes proxies'"
          />
        </div>

        <section class="net-section" aria-labelledby="witness-public-signing-title">
          <div class="net-section__head">
            <div>
              <h2 id="witness-public-signing-title" class="net-section__title">Signing and schedule</h2>
              <span class="net-section__hint">Current chain state, not a local estimate</span>
            </div>
          </div>

          <q-card flat bordered class="witness-public__panel">
            <q-card-section>
              <dl class="witness-public__facts">
                <div><dt>Last confirmed block</dt><dd>{{ production.lastConfirmedLabel }}</dd></div>
                <div><dt>Head gap</dt><dd :class="production.gap > 60 ? 'is-warn' : ''">{{ production.gapLabel }}</dd></div>
                <div><dt>Current producer</dt><dd>@{{ production.currentProducer || '—' }}</dd></div>
                <div><dt>Next shuffle</dt><dd>{{ production.nextShuffleIn ? 'in ' + production.nextShuffleIn + ' blocks' : '—' }}</dd></div>
                <div><dt>Shuffle position</dt><dd>{{ production.schedulePosition ? 'slot ' + production.schedulePosition + ' of ' + production.scheduleSize : 'not listed' }}</dd></div>
                <div><dt>Cumulative missed</dt><dd>{{ Number(witness.total_missed || 0).toLocaleString('en-US') }}</dd></div>
              </dl>
              <p class="witness-public__note">
                Cumulative missed blocks are lifetime context. A backup witness with an old last-confirmed block
                is not necessarily missing a slot.
              </p>
            </q-card-section>
          </q-card>
        </section>

        <section class="net-section" aria-labelledby="witness-public-profile-title">
          <div class="net-section__head">
            <div>
              <h2 id="witness-public-profile-title" class="net-section__title">Witness profile</h2>
              <span class="net-section__hint">Public information published by the account</span>
            </div>
          </div>

          <q-card flat bordered class="witness-public__panel">
            <q-card-section>
              <p v-if="description" class="witness-public__description">{{ description }}</p>
              <p v-else class="witness-public__note">This witness has not published a description.</p>
              <dl class="witness-public__facts">
                <div>
                  <dt>Witness URL</dt>
                  <dd>
                    <a v-if="safeWitnessUrl" :href="safeWitnessUrl" target="_blank" rel="noopener noreferrer">{{ prettyWitnessUrl }}</a>
                    <span v-else>{{ witness.url || 'Not set' }}</span>
                  </dd>
                </div>
                <div><dt>Witness since</dt><dd>{{ registeredLabel }}</dd></div>
                <div><dt>Hardfork vote</dt><dd>v{{ witness.hardfork_version_vote || '—' }}</dd></div>
                <div><dt>Last feed update</dt><dd>{{ feed.ageLabel }}</dd></div>
              </dl>
              <div class="witness-public__links">
                <router-link :to="'/@' + username">Profile</router-link>
                <router-link :to="'/@' + username + '/blog'">Blog</router-link>
                <router-link :to="'/@' + username + '/wallet'">Wallet</router-link>
                <router-link :to="'/witnesses?search=' + encodeURIComponent(username)">Compare witnesses</router-link>
              </div>
            </q-card-section>
          </q-card>
        </section>

        <section class="net-section" aria-labelledby="witness-public-vote-title">
          <div class="net-section__head">
            <div>
              <h2 id="witness-public-vote-title" class="net-section__title">Support this witness</h2>
              <span class="net-section__hint">Witness votes use the active key and count the voter's full effective HP</span>
            </div>
            <q-btn flat dense no-caps color="primary" icon="link" label="Copy link" @click="copyLink" />
          </div>

          <q-card flat bordered class="witness-public__panel witness-public__vote">
            <q-card-section>
              <div class="witness-public__vote-row">
                <div>
                  <strong>{{ voted ? 'You voted for @' + username : 'Vote for @' + username }}</strong>
                  <span v-if="proxy">Your votes are controlled by proxy @{{ proxy }}. Clear the proxy on the witness directory first.</span>
                  <span v-else-if="!loggedInUser">Log in to vote with your account's active key.</span>
                  <span v-else>Your vote carries your full effective Hive Power.</span>
                </div>
                <q-btn
                  v-if="!loggedInUser"
                  no-caps
                  color="primary"
                  icon="login"
                  label="Log in to vote"
                  to="/start"
                />
                <q-btn
                  v-else
                  no-caps
                  :color="voted ? 'red-9' : 'green-9'"
                  :outline="!voted"
                  :icon="voted ? 'remove_circle_outline' : 'how_to_vote'"
                  :label="voted ? 'Unvote' : 'Vote'"
                  :disable="Boolean(proxy)"
                  @click="toggleVote"
                >
                  <q-badge class="witness-public__authority" color="orange-9" text-color="black">active</q-badge>
                </q-btn>
              </div>
              <div class="witness-public__share">
                <span>Share:</span>
                <a :href="'https://twitter.com/intent/tweet?text=' + encodeURIComponent(shareText) + '&url=' + encodeURIComponent(shareUrl)" target="_blank" rel="noopener noreferrer">X</a>
                <a :href="'https://hive.blog/@' + username" target="_blank" rel="noopener noreferrer">Hive</a>
                <router-link :to="ownerConsoleUrl" v-if="isOwner">Open control panel</router-link>
              </div>
            </q-card-section>
          </q-card>
        </section>

        <section v-if="healthWarnings.length" class="net-section" aria-labelledby="witness-public-health-title">
          <div class="net-section__head">
            <div>
              <h2 id="witness-public-health-title" class="net-section__title">Health signals</h2>
              <span class="net-section__hint">Descriptive checks from the current witness row</span>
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
      if (this.witnessSigningDisabled) return 'Signing disabled'
      if (!this.rankAvailable) return 'Witness status'
      if (this.rankInfo.inTopTwenty) return 'Elected block producer'
      if (this.rankInfo.inConsensus) return 'Consensus runner-up'
      return 'Backup witness'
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
      if (!this.witness?.created || this.witness.created === '1970-01-01T00:00:00') return 'Long-standing witness'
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
      return 'I support @' + this.username + ' as a Hive witness. Rank #' + (this.rankAvailable ? (this.rankInfo.activeRank || '—') : '—') + ', approval ' + this.votesHp + '.'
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
        this.loadError = 'A witness account name is required.'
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
          this.loadError = '@' + this.username + ' is not a registered witness.'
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
        const title = '@' + this.username + ' — Hive witness #' + (rank.activeRank || '—')
        const description = [
          rank.inTopTwenty ? 'Elected witness' : 'Backup witness',
          formatHp(witnessVotesHp(witness.votes, this.globalProps)) + ' approval',
          'running v' + (witness.running_version || '?'),
          'last feed ' + relativeTime(witness.last_hbd_exchange_update)
        ].join(' · ')
        const profileUrl = BASE_URL + '/witness/' + this.username
        setPageMeta({
          title,
          description,
          image: 'https://images.hive.blog/u/' + this.username + '/avatar',
          imageAlt: 'Profile picture of @' + this.username,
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
              { name: 'Home', url: BASE_URL + '/' },
              { name: 'Witnesses', url: BASE_URL + '/witnesses' },
              { name: '@' + this.username, url: profileUrl }
            ])
          ]
        })
      } catch {
        if (token !== this.requestToken) return
        this.loadError = 'Could not load @' + this.username + ' right now.'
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
        this.$q.notify({ type: 'warning', message: 'Your votes are controlled by proxy @' + this.proxy + '. Clear the proxy first.' })
        return
      }
      const approve = !this.voted
      this.$hiveStore.addToQueue(witnessVoteQueueItem(this.loggedInUser, this.username, approve))
      this.optimisticVoted = approve
      recordQueuedAction(this.loggedInUser, {
        type: 'witness-vote',
        summary: (approve ? 'Witness vote queued for @' : 'Witness unvote queued for @') + this.username,
        meta: { witness: this.username, approve }
      })
      this.$q.notify({
        type: approve ? 'positive' : 'info',
        message: (approve ? 'Vote for @' : 'Unvote for @') + this.username + ' queued. Requires your active key.'
      })
    },
    copyLink () {
      copyToClipboard(this.shareUrl)
      this.$q.notify({ type: 'positive', message: 'Witness link copied' })
    }
  }
}
</script>
