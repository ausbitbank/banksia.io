<template>
  <q-card v-if="snapshot" flat bordered class="threshold-panel">
    <q-card-section class="threshold-panel__body">
      <div class="threshold-panel__head">
        <div>
          <div class="threshold-panel__eyebrow">Threshold gap</div>
          <h3 class="threshold-panel__title">
            {{ snapshot.isReturnProposal ? 'Return proposal threshold' : 'Support vs return proposal' }}
          </h3>
        </div>
        <q-badge
          v-if="!snapshot.isReturnProposal"
          :color="snapshot.funded ? 'green' : 'orange'"
          :text-color="snapshot.funded ? 'white' : 'black'"
          :label="snapshot.funded ? 'Funded' : 'Below threshold'"
        />
      </div>

      <div v-if="!snapshot.hpReady" class="threshold-panel__muted">
        Chain vesting properties are still loading; the HP gap is unavailable right now.
      </div>

      <template v-else>
        <div class="threshold-panel__stats">
          <div class="threshold-panel__stat">
            <span>Current support</span>
            <strong>{{ formatHp(snapshot.supportHp) }}</strong>
          </div>
          <div v-if="!snapshot.isReturnProposal" class="threshold-panel__stat">
            <span>Return threshold</span>
            <strong>{{ snapshot.thresholdAvailable ? formatHp(snapshot.thresholdHp) : '—' }}</strong>
          </div>
          <div v-if="!snapshot.isReturnProposal" class="threshold-panel__stat" :class="{ 'is-gap': snapshot.gapHp > 0 }">
            <span>Gap in HP</span>
            <strong>{{ snapshot.thresholdAvailable ? formatHp(snapshot.gapHp) : '—' }}</strong>
          </div>
        </div>

        <template v-if="!snapshot.isReturnProposal">
          <q-linear-progress
            :value="snapshot.progress"
            color="primary"
            rounded
            size="8px"
            :aria-label="'Support relative to return proposal: ' + formatNumber(snapshot.supportPercent) + ' percent'"
          />
          <div class="threshold-panel__meta">
            <span v-if="snapshot.thresholdAvailable">
              {{ snapshot.supportPercent === null ? '—' : formatNumber(snapshot.supportPercent) + '%' }} of the return proposal threshold
            </span>
            <span v-else>The return proposal threshold is unavailable right now.</span>
          </div>

          <div v-if="snapshot.effect.available" class="threshold-panel__effect" :class="{ 'is-positive': snapshot.effect.crossesThreshold, 'is-negative': snapshot.effect.dropsBelowThreshold }">
            <q-icon :name="effectIcon" size="17px" aria-hidden="true" />
            <span>
              <template v-if="snapshot.effect.voted">
                Removing your {{ formatHp(snapshot.effect.voteWeightHp) }} vote would leave
                {{ formatHp(snapshot.effect.supportAfterHp) }} support and a
                {{ formatHp(snapshot.effect.gapAfterHp) }} gap.
                <template v-if="snapshot.effect.dropsBelowThreshold">The proposal would drop below the threshold.</template>
              </template>
              <template v-else>
                Your vote adds {{ formatHp(snapshot.effect.voteWeightHp) }}:
                support becomes {{ formatHp(snapshot.effect.supportAfterHp) }} and the gap
                {{ snapshot.effect.gapAfterHp > 0 ? 'becomes ' + formatHp(snapshot.effect.gapAfterHp) : 'closes' }}.
                <template v-if="snapshot.effect.crossesThreshold">This vote would cross the funding threshold.</template>
              </template>
            </span>
          </div>
          <div v-else-if="snapshot.effect.reason === 'signed-out'" class="threshold-panel__muted">
            Log in via the account menu to see how your vote would change this gap.
          </div>
          <div v-else-if="snapshot.effect.reason === 'proxy'" class="threshold-panel__muted">
            Your account uses proxy @{{ snapshot.effect.proxy }}. Direct votes are not counted while a proxy is set,
            so your vote impact is not shown here.
          </div>
          <div v-else-if="snapshot.effect.reason === 'zero-weight'" class="threshold-panel__muted">
            This account has no effective HP available to add to proposal support.
          </div>
        </template>
        <div v-else class="threshold-panel__muted">
          The return proposal itself is the funding line. Every other proposal is compared with its
          {{ formatHp(snapshot.supportHp) }} support.
        </div>
      </template>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.threshold-panel {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.threshold-panel__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0.75rem 0.85rem;
}

.threshold-panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.threshold-panel__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.threshold-panel__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.threshold-panel__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 120px), 1fr));
  gap: var(--space-2);
}

.threshold-panel__stat {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  padding: 0.5rem 0.6rem;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.threshold-panel__stat span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.threshold-panel__stat strong {
  color: var(--c-text);
  font-size: var(--fs-base);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.threshold-panel__stat.is-gap strong {
  color: var(--c-warning-soft);
}

.threshold-panel__meta,
.threshold-panel__muted {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.threshold-panel__effect {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  padding: 0.5rem 0.65rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 28%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.threshold-panel__effect.is-positive {
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  background: color-mix(in srgb, var(--c-positive) 8%, transparent);
  color: var(--c-positive);
}

.threshold-panel__effect.is-negative {
  border-color: color-mix(in srgb, var(--c-warning) 35%, transparent);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-warning-soft);
}
</style>

<script>
import { proposalThresholdSnapshot } from 'src/services/governance/proposalThreshold'
import { formatHp } from 'src/services/witness/witnesses'

export default {
  name: 'ProposalThresholdPanel',
  props: {
    proposal: { type: Object, default: null },
    returnVotes: { type: Number, default: 0 },
    voted: { type: Boolean, default: false }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    account () {
      return this.loggedInUser ? this.$hiveStore.accounts[this.loggedInUser] || null : null
    },
    globalProps () {
      return this.$hiveStore.globalProps
    },
    snapshot () {
      return proposalThresholdSnapshot({
        proposal: this.proposal,
        returnVotes: this.returnVotes,
        globalProps: this.globalProps,
        account: this.account,
        voted: this.voted
      })
    },
    effectIcon () {
      if (this.snapshot?.effect?.crossesThreshold) return 'check_circle'
      if (this.snapshot?.effect?.dropsBelowThreshold) return 'warning'
      return 'how_to_vote'
    }
  },
  methods: {
    formatHp,
    formatNumber (value) {
      if (value === null || value === undefined) return '—'
      const number = Number(value)
      return Number.isFinite(number) ? number.toFixed(1) : '—'
    }
  }
}
</script>
