<template>
  <li class="witness-row" :class="'witness-row--' + status">
    <div class="witness-row__rank" :title="rank ? $t('witnessRow.voteRank', { rank }) : $t('witnessRow.notRanked')">
      <span aria-hidden="true">#</span><span class="sr-only">{{ $t('witnessRow.rankSr') }} </span>{{ rank || '—' }}
    </div>

    <router-link :to="'/@' + witness.owner" class="witness-row__avatar" :aria-label="$t('witnessRow.viewProfile', { user: witness.owner })">
      <q-avatar size="38px">
        <q-img :src="avatarUrl" :alt="$t('witnessRow.avatarAlt', { user: witness.owner })" />
      </q-avatar>
    </router-link>

    <div class="witness-row__body">
      <div class="witness-row__title">
        <router-link :to="'/@' + witness.owner" class="witness-row__name">@{{ witness.owner }}</router-link>
        <q-badge v-if="rank && rank <= 21" color="green-9" text-color="white" class="witness-row__badge">{{ $t('witnessRow.consensus') }}</q-badge>
        <q-badge v-else class="witness-row__badge" color="blue-grey-8" text-color="white">{{ $t('witnessRow.backup') }}</q-badge>
        <q-badge
          class="witness-row__badge"
          :color="versionMismatch ? 'orange-9' : 'green-9'"
          :text-color="versionMismatch ? 'black' : 'white'"
          :title="versionMismatch ? $t('witnessRow.versionMismatchTitle') : $t('witnessRow.versionMatchTitle')"
        >
          v{{ witness.running_version || '?' }}
        </q-badge>
        <q-icon
          v-if="status !== 'ok'"
          :name="status === 'critical' ? 'error' : 'warning'"
          :color="status === 'critical' ? 'red' : 'orange'"
          size="18px"
          :aria-label="status === 'critical' ? $t('witnessRow.criticalWarningAria') : $t('witnessRow.warningAria')"
        />
      </div>

      <div class="witness-row__meta">
        <span :title="$t('witnessRow.approvalTitle', { votes: $formatNumber(Number(witness.votes || 0)) })">
          <q-icon name="how_to_vote" size="14px" aria-hidden="true" />
          {{ $t('witnessRow.votesCount', { hp: votesHp }) }}
        </span>
        <span :title="$t('witnessRow.missedTitle')">
          <q-icon name="block" size="14px" aria-hidden="true" />
          {{ $t('witnessRow.missed', { count: missedLabel }) }}
        </span>
        <span :title="$t('witnessRow.feedTitle')">
          <q-icon name="price_change" size="14px" aria-hidden="true" />
          {{ $t('witnessRow.feed', { age: feedAge }) }}
        </span>
        <span v-if="interestRate > 0">
          <q-icon name="savings" size="14px" aria-hidden="true" />
          HBD {{ interestRate.toFixed(2) }}%
        </span>
      </div>

      <ul v-if="warnings.length" class="witness-row__warnings">
        <li
          v-for="warning in warnings"
          :key="warning.id"
          class="witness-row__warning"
          :class="'witness-row__warning--' + warning.severity"
        >
          <q-icon :name="warning.icon" size="15px" aria-hidden="true" />
          <span><strong>{{ warning.label }}:</strong> {{ warning.detail }}</span>
        </li>
      </ul>

      <div v-if="votingBlocked" class="witness-row__proxy-note">
        <q-icon name="account_tree" size="15px" aria-hidden="true" />
        <span>{{ $t('witnessRow.proxyNote', { proxy }) }}</span>
      </div>
    </div>

    <div class="witness-row__actions">
      <q-btn
        v-if="loggedIn"
        dense
        no-caps
        :flat="voted"
        :outline="!voted"
        :color="voted ? 'red-9' : 'green-9'"
        :icon="voted ? 'remove_circle_outline' : 'how_to_vote'"
        :label="voted ? $t('witnessRow.unvote') : $t('witnessRow.vote')"
        :disable="votingBlocked"
        :title="voteTitle"
        :aria-label="voteAria"
        @click="$emit(voted ? 'unvote' : 'vote', witness)"
      >
        <q-badge class="witness-row__authority" color="orange-9" text-color="black">{{ $t('witnessRow.activeBadge') }}</q-badge>
      </q-btn>
      <span v-else class="witness-row__login-hint">{{ $t('witnessRow.loginToVote') }}</span>
      <q-btn
        dense
        flat
        round
        :icon="expanded ? 'expand_less' : 'expand_more'"
        :aria-expanded="expanded"
        :aria-controls="detailsId"
        :aria-label="detailsAria"
        :title="expanded ? $t('witnessRow.hideWitnessDetails') : $t('witnessRow.showWitnessDetails')"
        @click="$emit('toggle', witness)"
      />
    </div>

    <div v-show="expanded" :id="detailsId" class="witness-row__details">
      <dl class="witness-row__facts">
        <div>
          <dt>{{ $t('witnessRow.witnessUrl') }}</dt>
          <dd>
            <a v-if="safeUrl" :href="safeUrl" target="_blank" rel="noopener noreferrer">{{ prettyUrl }}</a>
            <span v-else>{{ witness.url || $t('witnessRow.notSet') }}</span>
          </dd>
        </div>
        <div>
          <dt>{{ $t('witnessRow.registered') }}</dt>
          <dd>{{ registeredLabel }}</dd>
        </div>
        <div>
          <dt>{{ $t('witnessRow.lastConfirmedBlock') }}</dt>
          <dd>{{ $formatNumber(Number(witness.last_confirmed_block_num || 0)) }}</dd>
        </div>
        <div>
          <dt>{{ $t('witnessRow.priceFeed') }}</dt>
          <dd>{{ feedRateLabel }}</dd>
        </div>
        <div>
          <dt>{{ $t('witnessRow.hardforkVote') }}</dt>
          <dd>v{{ witness.hardfork_version_vote || '—' }}</dd>
        </div>
        <div>
          <dt>{{ $t('witnessRow.hbdApr') }}</dt>
          <dd>{{ interestRate.toFixed(2) }}%</dd>
        </div>
      </dl>

      <div class="witness-row__links">
        <router-link :to="'/@' + witness.owner">{{ $t('witnessRow.profile') }}</router-link>
        <router-link :to="'/witness/' + witness.owner">{{ $t('witnessRow.witnessPage') }}</router-link>
        <router-link :to="'/@' + witness.owner + '/blog'">{{ $t('witnessRow.blog') }}</router-link>
        <router-link :to="'/@' + witness.owner + '/posts'">{{ $t('witnessRow.posts') }}</router-link>
        <router-link :to="'/@' + witness.owner + '/wallet'">{{ $t('witnessRow.wallet') }}</router-link>
        <router-link :to="'/witnesses?search=' + encodeURIComponent(witness.owner)">{{ $t('witnessRow.shareWitness') }}</router-link>
      </div>

      <json-viewer :data="witness" class="witness-row__json" tabindex="0" role="region" :aria-label="$t('witnessRow.rawDataAria', { user: witness.owner })" />
    </div>
  </li>
</template>

<style scoped>
.witness-row {
  display: grid;
  grid-template-columns: 2.4rem 40px minmax(0, 1fr) auto;
  align-items: start;
  gap: 0.65rem;
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 1%, transparent);
}

.witness-row:first-child {
  border-top: 0;
}

.witness-row--critical {
  box-shadow: inset 3px 0 0 color-mix(in srgb, var(--c-negative) 80%, transparent);
}

.witness-row--warning {
  box-shadow: inset 3px 0 0 color-mix(in srgb, var(--c-warning) 70%, transparent);
}

.witness-row__rank {
  padding-top: 0.45rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.witness-row__avatar {
  display: inline-flex;
  padding-top: 0.1rem;
}

.witness-row__body {
  min-width: 0;
}

.witness-row__title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  min-width: 0;
}

.witness-row__name {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.witness-row__name:hover {
  color: var(--c-link-hover);
}

.witness-row__badge {
  font-size: var(--fs-2xs);
}

.witness-row__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem 0.75rem;
  margin-top: 0.15rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.witness-row__meta span {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
}

.witness-row__warnings {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin: 0.4rem 0 0;
  padding: 0;
  list-style: none;
}

.witness-row__warning {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.witness-row__warning--critical {
  color: var(--c-negative);
}

.witness-row__warning--warning {
  color: var(--c-warning-soft);
}

.witness-row__warning--info {
  color: var(--c-text-subtle);
}

.witness-row__proxy-note {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin-top: 0.4rem;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.witness-row__actions {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  padding-top: 0.05rem;
}

.witness-row__authority {
  margin-left: 0.3rem;
  font-size: var(--fs-2xs);
}

.witness-row__login-hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.witness-row__details {
  grid-column: 1 / -1;
  min-width: 0;
  padding-top: 0.55rem;
  border-top: 1px dashed var(--border-subtle);
}

.witness-row__facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 165px), 1fr));
  gap: 0.4rem 0.75rem;
  margin: 0 0 0.5rem;
}

.witness-row__facts div {
  min-width: 0;
}

.witness-row__facts dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.witness-row__facts dd {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.witness-row__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.85rem;
  margin-bottom: 0.45rem;
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.witness-row__json {
  max-height: 260px;
  overflow: auto;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 0.35rem;
}

@media (max-width: 699px) {
  .witness-row {
    grid-template-columns: 1.7rem 34px minmax(0, 1fr);
    gap: 0.5rem;
    padding: 0.7rem 0.75rem;
  }

  .witness-row__actions {
    grid-column: 2 / -1;
    justify-content: flex-start;
    padding-top: 0.15rem;
  }

  .witness-row__rank {
    padding-top: 0.35rem;
    font-size: var(--fs-2xs);
  }
}
</style>

<script>
import { defineAsyncComponent } from 'vue'
const jsonViewer = defineAsyncComponent(() => import('components/JsonViewer.vue'))
import {
  formatHp,
  relativeTime,
  versionMatches,
  witnessVotesHp
} from 'src/services/witness/witnesses'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { formatNumber, t } from 'src/i18n'

export default {
  name: 'WitnessRow',
  components: { jsonViewer },
  props: {
    witness: { type: Object, required: true },
    rank: { type: Number, default: null },
    globalProps: { type: Object, default: null },
    hardforkVersion: { type: String, default: '' },
    warnings: { type: Array, default: () => [] },
    status: { type: String, default: 'ok' },
    voted: { type: Boolean, default: false },
    loggedIn: { type: Boolean, default: false },
    votingBlocked: { type: Boolean, default: false },
    proxy: { type: String, default: '' },
    expanded: { type: Boolean, default: false }
  },
  emits: ['vote', 'unvote', 'toggle'],
  computed: {
    avatarUrl () {
      return hiveAvatarUrl(this.witness.owner)
    },
    detailsId () {
      return 'witness-details-' + String(this.witness.owner || '').replace(/[^a-z0-9-]/gi, '-')
    },
    votesHp () {
      return formatHp(witnessVotesHp(this.witness.votes, this.globalProps))
    },
    missedLabel () {
      return formatNumber(Number(this.witness.total_missed || 0))
    },
    feedAge () {
      return relativeTime(this.witness.last_hbd_exchange_update)
    },
    interestRate () {
      return (Number(this.witness.props?.hbd_interest_rate) || 0) / 100
    },
    versionMismatch () {
      return !versionMatches(this.witness.running_version, this.hardforkVersion)
    },
    safeUrl () {
      const value = String(this.witness.url || '').trim()
      return /^https?:\/\//i.test(value) ? value : ''
    },
    prettyUrl () {
      return String(this.witness.url || '').replace(/^https?:\/\//, '').replace(/\/+$/, '')
    },
    registeredLabel () {
      if (!this.witness.created || this.witness.created === '1970-01-01T00:00:00') {
        return t('witnessRow.atLeastFiveYears')
      }
      return relativeTime(this.witness.created)
    },
    feedRateLabel () {
      const rate = this.witness.hbd_exchange_rate
      if (!rate) return '—'
      return t('witnessRow.perQuote', { base: rate.base, quote: rate.quote })
    },
    voteTitle () {
      if (this.votingBlocked) return t('witnessRow.clearProxyFirst')
      const action = this.voted ? t('witnessRow.removeVote') : t('witnessRow.voteForWitness')
      return t('witnessRow.activeKeyTitle', { action })
    },
    voteAria () {
      return this.voted
        ? t('witnessRow.unvoteAria', { user: this.witness.owner })
        : t('witnessRow.voteAria', { user: this.witness.owner })
    },
    detailsAria () {
      return this.expanded
        ? t('witnessRow.hideDetailsAria', { user: this.witness.owner })
        : t('witnessRow.showDetailsAria', { user: this.witness.owner })
    }
  }
}
</script>
