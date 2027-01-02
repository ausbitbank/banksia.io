<template>
  <header class="net-head">
    <div class="net-head__text">
      <div class="net-eyebrow">
        <span class="home-live-dot" :class="{ 'is-live': !loading }" aria-hidden="true"></span>
        {{ $t('witnessHeader.governanceEyebrow') }}
      </div>
      <h1 class="net-head__title">{{ $t('witnessHeader.title') }}</h1>
      <p class="net-intro">
        {{ $t('witnessHeader.intro') }}
      </p>
    </div>

    <div class="net-actions">
      <q-btn
        v-if="loggedIn"
        no-caps
        outline
        :color="myVotesOnly ? 'orange' : 'primary'"
        :icon="myVotesOnly ? 'groups' : 'face'"
        :label="myVotesOnly ? $t('witnessHeader.showAllWitnesses') : $t('witnessHeader.myVotes')"
        :aria-pressed="myVotesOnly"
        @click="$emit('toggle-my-votes')"
      />
      <q-btn
        v-if="loggedIn"
        no-caps
        outline
        :color="proxy ? 'red' : 'primary'"
        icon="account_tree"
        :label="proxy ? $t('witnessHeader.proxyLabel', { proxy: proxy }) : $t('witnessHeader.votingProxy')"
        :aria-label="proxy ? $t('witnessHeader.proxyAria', { proxy: proxy }) : $t('witnessHeader.setProxyAria')"
        @click="$emit('manage-proxy')"
      />
      <q-btn
        no-caps
        outline
        color="primary"
        icon="tune"
        :label="$t('witnessHeader.witnessTools')"
        to="/witness"
      />
      <q-btn flat round dense icon="refresh" :aria-label="$t('witnessHeader.refreshWitnesses')" :title="$t('witnessHeader.refreshWitnesses')" :loading="loading" @click="$emit('refresh')" />
    </div>
  </header>

  <q-card flat bordered class="witness-overview home-card">
    <div class="witness-overview__stats">
      <div class="witness-overview__stat">
        <span class="net-eyebrow">{{ $t('witnessHeader.consensusSeats') }}</span>
        <strong>{{ consensusCount }}</strong>
        <span>{{ $t('witnessHeader.consensusDetail') }}</span>
      </div>
      <div class="witness-overview__stat">
        <span class="net-eyebrow">{{ $t('witnessHeader.listedWitnesses') }}</span>
        <strong>{{ $formatNumber(totalWitnesses) }}</strong>
        <span>{{ $t('witnessHeader.withWarnings', { count: warningCount }) }}</span>
      </div>
      <div class="witness-overview__stat">
        <span class="net-eyebrow">{{ $t('witnessHeader.myVotes') }}</span>
        <strong>{{ loggedIn ? myVotes + ' / ' + voteLimit : '—' }}</strong>
        <span v-if="proxy">{{ $t('witnessHeader.controlledByProxy', { proxy: proxy }) }}</span>
        <span v-else-if="loggedIn">{{ $t('witnessHeader.voteSlotsRemaining', { count: voteLimit - myVotes }) }}</span>
        <span v-else>{{ $t('witnessHeader.logInToVote') }}</span>
      </div>
      <div class="witness-overview__stat">
        <span class="net-eyebrow">{{ $t('witnessHeader.networkVersion') }}</span>
        <strong>v{{ hardforkVersion || '—' }}</strong>
        <span v-if="accountHp !== null">{{ $t('witnessHeader.votesCastDetail', { hp: accountHp, votes: myVotes }) }}</span>
        <span v-else>{{ $t('witnessHeader.consensusVersionNote') }}</span>
      </div>
    </div>
  </q-card>
</template>

<style scoped>
.witness-overview {
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-overview__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0;
}

.witness-overview__stat {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  padding: 0.85rem 1rem;
  border-left: 1px solid var(--border-subtle);
}

.witness-overview__stat:first-child {
  border-left: 0;
}

.witness-overview__stat strong {
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.witness-overview__stat > span:last-child {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

@media (max-width: 899px) {
  .witness-overview__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .witness-overview__stat:nth-child(3) {
    border-left: 0;
    border-top: 1px solid var(--border-subtle);
  }

  .witness-overview__stat:nth-child(4) {
    border-top: 1px solid var(--border-subtle);
  }
}

@media (max-width: 499px) {
  .witness-overview__stats {
    grid-template-columns: minmax(0, 1fr);
  }

  .witness-overview__stat,
  .witness-overview__stat:nth-child(3),
  .witness-overview__stat:nth-child(4) {
    border-left: 0;
    border-top: 1px solid var(--border-subtle);
  }

  .witness-overview__stat:first-child {
    border-top: 0;
  }
}
</style>

<script>
export default {
  name: 'WitnessHeader',
  props: {
    loggedIn: { type: Boolean, default: false },
    myVotesOnly: { type: Boolean, default: false },
    proxy: { type: String, default: '' },
    myVotes: { type: Number, default: 0 },
    voteLimit: { type: Number, default: 30 },
    totalWitnesses: { type: Number, default: 0 },
    warningCount: { type: Number, default: 0 },
    consensusCount: { type: Number, default: 21 },
    hardforkVersion: { type: String, default: '' },
    accountHp: { type: String, default: null },
    loading: { type: Boolean, default: false }
  },
  emits: ['refresh', 'toggle-my-votes', 'manage-proxy']
}
</script>
