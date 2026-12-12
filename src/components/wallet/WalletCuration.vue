<template>
  <q-card flat bordered class="wallet-card wallet-curation">
    <q-card-section class="wallet-card__head">
      <div>
        <div class="wallet-eyebrow">Curation</div>
        <h2 :id="headingId" class="wallet-card__title">Curation rewards</h2>
        <p class="wallet-curation__sub">What your upvotes earned in the last {{ windowDays }} days.</p>
      </div>
      <div class="wallet-curation__actions">
        <router-link class="wallet-curation__link" :to="'/@' + username + '/upvotes?dir=given'">Upvotes given</router-link>
        <q-btn flat round dense icon="refresh" aria-label="Refresh curation rewards" title="Refresh curation rewards" :loading="loading" @click="$emit('refresh')" />
      </div>
    </q-card-section>

    <div v-if="tracker && tracker.hasData" class="wallet-curation__body">
      <div class="wallet-curation__stats">
        <div class="wallet-curation__stat">
          <span>Finalized</span>
          <strong>{{ hpLabel(tracker.finalized.rewardHp) }}</strong>
          <small>{{ usdLabel(tracker.finalized.rewardUsd) }} · {{ tracker.finalized.posts }} post{{ tracker.finalized.posts === 1 ? '' : 's' }}</small>
        </div>
        <div class="wallet-curation__stat wallet-curation__stat--pending">
          <span>Pending estimate</span>
          <strong>≈ {{ hpLabel(tracker.pending.estimateHp) }}</strong>
          <small>
            {{ pendingLabel }}
            <template v-if="tracker.pending.estimateUsd > 0"> · ≈ {{ usdLabel(tracker.pending.estimateUsd) }}</template>
          </small>
        </div>
        <div class="wallet-curation__stat">
          <span>Curation APR</span>
          <strong>{{ tracker.apr === null ? '—' : '~' + tracker.apr.toFixed(1) + '%' }}</strong>
          <small>Annualised estimate on effective HP</small>
        </div>
      </div>

      <div v-if="topPosts.length" class="wallet-curation__posts">
        <h3 class="wallet-curation__mini">Top rewarded posts</h3>
        <ul class="wallet-curation__list">
          <li v-for="post in topPosts" :key="post.target" class="wallet-curation__item">
            <router-link :to="'/@' + post.author + '/' + post.permlink" class="wallet-curation__post">
              {{ post.title }}
            </router-link>
            <span class="wallet-curation__post-meta">
              @{{ post.author }}
              <q-badge v-if="post.pending" color="orange-9" text-color="black">estimate</q-badge>
            </span>
            <span class="wallet-curation__post-value">
              {{ post.rewardHp > 0 ? hpLabel(post.rewardHp) : usdLabel(post.rewardUsd) }}
            </span>
          </li>
        </ul>
      </div>

      <p class="wallet-curation__note">
        Pending values are estimates from the sampled maturing votes: they use the post's current payout and your share of its votes, and change until payout. The total can be higher when not every maturing vote was sampled.
      </p>
      <p v-if="tracker.truncated || tracker.failed" class="wallet-curation__note">
        {{ tracker.truncated ? 'Curation history is a sample for this window.' : 'Some curation history could not be read.' }}
        <template v-if="tracker.failed"> {{ tracker.failed }}</template>
      </p>
    </div>

    <div v-else-if="loading" class="wallet-curation__state" role="status" aria-label="Loading curation rewards">
      <q-skeleton type="rect" height="58px" />
      <q-skeleton type="rect" height="58px" />
    </div>

    <div v-else-if="error" class="wallet-curation__state wallet-curation__state--error" role="alert">
      <q-icon name="error_outline" size="1.3em" aria-hidden="true" />
      <span>{{ error }}</span>
    </div>

    <div v-else class="wallet-curation__state">
      <q-icon name="volunteer_activism" size="1.3em" aria-hidden="true" />
      <span>
        No curation rewards in the last {{ windowDays }} days. Rewards appear here after the posts you upvoted pay out.
      </span>
    </div>
  </q-card>
</template>

<style scoped>
.wallet-card {
  overflow: hidden;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.wallet-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.wallet-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: 0.9rem 1rem 0.7rem;
  border-bottom: 1px solid var(--border-subtle);
}

.wallet-card__title {
  margin: 0.12rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.25;
}

.wallet-curation__sub {
  margin: 0.2rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.wallet-curation__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.wallet-curation__link {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.wallet-curation__link:hover {
  text-decoration: underline;
}

.wallet-curation__body {
  padding: 0.8rem 1rem 0.9rem;
}

.wallet-curation__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
}

.wallet-curation__stat {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.wallet-curation__stat span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.wallet-curation__stat strong {
  color: var(--c-text);
  font-size: var(--fs-md);
  font-variant-numeric: tabular-nums;
}

.wallet-curation__stat small {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.wallet-curation__stat--pending strong {
  color: var(--c-warning, var(--c-primary));
}

.wallet-curation__posts {
  margin-top: 0.85rem;
}

.wallet-curation__mini {
  margin: 0 0 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.wallet-curation__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.wallet-curation__item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.42rem 0;
  border-top: 1px solid var(--border-subtle);
}

.wallet-curation__item:first-child {
  border-top: 0;
}

.wallet-curation__post {
  min-width: 0;
  overflow: hidden;
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 500;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wallet-curation__post:hover {
  text-decoration: underline;
}

.wallet-curation__post-meta {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.wallet-curation__post-value {
  color: var(--c-positive);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  white-space: nowrap;
}

.wallet-curation__note {
  margin: 0.7rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.wallet-curation__state {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.85rem 1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.wallet-curation__state--error {
  flex-direction: row;
  align-items: center;
  color: var(--c-negative);
}

@media (max-width: 599px) {
  .wallet-curation__stats {
    grid-template-columns: 1fr;
  }

  .wallet-curation__item {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .wallet-curation__post-meta {
    grid-column: 1;
  }
}
</style>

<script>
import { formatUsd, tidyNumber } from 'src/services/wallet/wallet'

export default {
  name: 'WalletCuration',
  props: {
    headingId: { type: String, default: 'wallet-curation-title' },
    username: { type: String, required: true },
    tracker: { type: Object, default: null },
    loading: { type: Boolean, default: false },
    error: { type: String, default: '' },
    windowDays: { type: Number, default: 90 }
  },
  emits: ['refresh'],
  computed: {
    topPosts () {
      return Array.isArray(this.tracker?.topPosts) ? this.tracker.topPosts.slice(0, 5) : []
    },
    pendingLabel () {
      const pending = this.tracker?.pending
      if (!pending) return ''
      const count = Number(pending.count) || 0
      const candidates = Math.max(count, Number(pending.candidates) || 0)
      const votes = count === 1 ? 'vote' : 'votes'
      if (candidates > count) return count + ' of ' + candidates + ' maturing ' + votes
      return count + ' maturing ' + votes
    }
  },
  methods: {
    hpLabel (value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number <= 0) return '—'
      if (number < 0.001) return '<0.001 HP'
      return tidyNumber(number, 3) + ' HP'
    },
    usdLabel (value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number <= 0) return '—'
      return formatUsd(number, { digits: number < 1 ? 4 : 2 })
    }
  }
}
</script>
