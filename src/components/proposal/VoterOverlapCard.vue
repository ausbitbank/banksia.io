<template>
  <q-card v-if="proposalId !== 0" flat bordered class="voter-overlap">
    <q-card-section>
      <div class="voter-overlap__head">
        <h2 class="voter-overlap__title">{{ $t('voterOverlapCard.title') }}</h2>
        <q-badge v-if="!loading && !error" color="blue-grey-9">{{ $t('voterOverlapCard.shared', { count: overlap.sharedCount }) }}</q-badge>
      </div>

      <div v-if="loading" class="voter-overlap__state">
        <q-spinner-puff color="primary" size="1.6em" :aria-label="$t('voterOverlapCard.loadingAria')" />
        <span>{{ $t('voterOverlapCard.comparing') }}</span>
      </div>

      <div v-else-if="error" class="voter-overlap__state">
        <q-icon name="info_outline" size="16px" aria-hidden="true" />
        <span>{{ error }}</span>
      </div>

      <template v-else>
        <p class="voter-overlap__lead">
          <strong>{{ formatPercent(overlap.overlapOfA * 100) }}</strong>
          {{ $t('voterOverlapCard.leadAfterPercent', { count: $formatNumber(overlap.countA) }) }}
        </p>

        <dl class="voter-overlap__pairs">
          <div>
            <dt>{{ $t('voterOverlapCard.sharedVoters') }}</dt>
            <dd>{{ $formatNumber(overlap.sharedCount) }}</dd>
          </div>
          <div>
            <dt>{{ $t('voterOverlapCard.jaccard') }}</dt>
            <dd>{{ formatPercent(overlap.jaccard * 100) }}</dd>
          </div>
          <div>
            <dt>{{ $t('voterOverlapCard.returnVoters') }}</dt>
            <dd>{{ $formatNumber(overlap.countB) }}</dd>
          </div>
          <div>
            <dt>{{ $t('voterOverlapCard.onlyThisProposal') }}</dt>
            <dd>{{ $formatNumber(overlap.onlyACount) }}</dd>
          </div>
        </dl>

        <div role="group" v-if="overlap.shared.length" class="voter-overlap__avatars" :aria-label="$t('voterOverlapCard.avatarsAria')">
          <router-link
            v-for="voter in overlap.shared.slice(0, 12)"
            :key="voter"
            :to="'/@' + voter"
            :title="'@' + voter"
            :aria-label="$t('voterOverlapCard.viewSharedVoterAria', { voter })"
          >
            <q-avatar size="26px">
              <q-img :src="avatarUrl(voter)" :alt="$t('voterOverlapCard.avatarAlt', { voter })" />
            </q-avatar>
          </router-link>
          <span v-if="overlap.shared.length > 12" class="voter-overlap__more">{{ $t('voterOverlapCard.more', { count: overlap.shared.length - 12 }) }}</span>
        </div>

        <p class="voter-overlap__note">
          {{ $t('voterOverlapCard.note') }}
        </p>
      </template>
    </q-card-section>
  </q-card>
</template>

<script>
import { listProposalVotes } from 'src/services/proposals'
import { voteOverlap } from 'src/services/governance/governance'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { t } from 'src/i18n'

export default {
  name: 'VoterOverlapCard',
  props: {
    proposalId: { type: Number, default: 0 },
    votes: { type: Array, default: () => [] }
  },
  data () {
    return {
      returnVotes: [],
      loading: false,
      error: ''
    }
  },
  computed: {
    overlap () {
      return voteOverlap(this.votes, this.returnVotes)
    }
  },
  watch: {
    proposalId: {
      immediate: true,
      handler () {
        this.load()
      }
    }
  },
  methods: {
    avatarUrl (user) {
      return hiveAvatarUrl(user)
    },
    formatPercent (value) {
      const number = Number(value)
      return Number.isFinite(number) ? number.toFixed(1) + '%' : '—'
    },
    async load () {
      const id = Number(this.proposalId)
      this.returnVotes = []
      this.error = ''
      if (!Number.isInteger(id) || id === 0) return

      this.loading = true
      try {
        this.returnVotes = await listProposalVotes(0, { limit: 1000 })
      } catch {
        this.error = t('voterOverlapCard.loadError')
        this.returnVotes = []
      } finally {
        this.loading = false
      }
    }
  }
}
</script>

<style scoped>
.voter-overlap__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: 0.35rem;
}

.voter-overlap__title {
  margin: 0;
  font-size: var(--fs-base);
  font-weight: 600;
}

.voter-overlap__state {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.voter-overlap__lead {
  margin: 0.2rem 0 0.55rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.voter-overlap__lead strong {
  color: var(--c-link-hover);
}

.voter-overlap__pairs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem 0.7rem;
  margin: 0;
}

.voter-overlap__pairs dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.voter-overlap__pairs dd {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.voter-overlap__avatars {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-top: 0.6rem;
}

.voter-overlap__more {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.voter-overlap__note {
  margin: 0.55rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>
