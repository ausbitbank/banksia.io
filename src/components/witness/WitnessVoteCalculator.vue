<template>
  <q-card flat bordered class="vote-calculator">
    <q-card-section class="vote-calculator__body">
      <div class="vote-calculator__intro">
        <p>
          {{ $t('witnessVoteCalculator.intro') }}
        </p>
        <span v-if="proxy" class="net-chip net-chip--warning">
          <q-icon name="account_tree" size="14px" aria-hidden="true" />
          {{ $t('witnessVoteCalculator.usingProxy', { proxy }) }}
        </span>
      </div>

      <div class="vote-calculator__inputs">
        <q-input
          v-model.number="hp"
          type="number"
          min="0"
          outlined
          dense
          :label="$t('witnessVoteCalculator.voteWeightLabel')"
          suffix="HP"
          inputmode="decimal"
          :aria-label="$t('witnessVoteCalculator.voteWeightAria')"
        />
        <q-btn
          v-if="accountHp > 0"
          flat
          no-caps
          dense
          color="primary"
          icon="person"
          :label="$t('witnessVoteCalculator.useMyHp', { hp: formatHp(accountHp) })"
          @click="useAccountHp"
        />
        <q-select
          v-model="selectedOwner"
          :options="witnessOptions"
          emit-value
          map-options
          outlined
          dense
          options-dense
          :label="$t('witnessVoteCalculator.witnessToModel')"
          :aria-label="$t('witnessVoteCalculator.witnessToModelAria')"
        />
      </div>

      <div class="vote-calculator__results">
        <div class="vote-calculator__result">
          <span>{{ $t('witnessVoteCalculator.yourVoteWeight') }}</span>
          <strong>{{ formatHp(hp) }}</strong>
          <small>{{ $t('witnessVoteCalculator.ofNetworkHp', { percent: percentOfNetwork }) }}</small>
        </div>
        <div class="vote-calculator__result">
          <span>{{ $t('witnessVoteCalculator.voteSlots') }}</span>
          <strong>{{ weight.votesUsed }} / 30</strong>
          <small>{{ $t('witnessVoteCalculator.remaining', { count: weight.votesLeft }) }}</small>
        </div>
        <div class="vote-calculator__result">
          <span>{{ $t('witnessVoteCalculator.top20Cutoff') }}</span>
          <strong>{{ formatHp(cutoffHp) }}</strong>
          <small>{{ $t('witnessVoteCalculator.twentiethWitness') }}</small>
        </div>
        <div class="vote-calculator__result">
          <span>{{ $t('witnessVoteCalculator.selectedWitness') }}</span>
          <strong v-if="impact">{{ formatHp(impact.afterHp) }}</strong>
          <strong v-else>—</strong>
          <small v-if="impact">
            {{ $t('witnessVoteCalculator.nowRank', { current: formatHp(impact.currentHp), rank: impact.currentRank || '—' }) }}
          </small>
          <small v-else>{{ $t('witnessVoteCalculator.chooseWitness') }}</small>
        </div>
      </div>

      <div v-if="impact && effectiveHp > 0" class="vote-calculator__outcome" :class="{ 'is-in': impact.entersTopTwenty }">
        <q-icon :name="impact.entersTopTwenty ? 'check_circle' : 'trending_up'" size="18px" aria-hidden="true" />
        <span v-if="impact.entersTopTwenty">
          {{ $t('witnessVoteCalculator.entersTopTwenty', { owner: impact.owner, rank: impact.projectedRank }) }}
        </span>
        <span v-else>
          {{ $t('witnessVoteCalculator.projectedRank', { owner: impact.owner, rank: impact.projectedRank }) }}
          <template v-if="impact.gapHp > 0">
            {{ $t('witnessVoteCalculator.needsMoreApproval', { hp: formatHp(impact.gapHp) }) }}
          </template>
          <template v-else>
            {{ $t('witnessVoteCalculator.alreadyAboveCutoff') }}
          </template>
        </span>
      </div>
      <div v-else-if="impact && effectiveHp <= 0" class="vote-calculator__outcome">
        <q-icon name="info" size="18px" aria-hidden="true" />
        <span>{{ $t('witnessVoteCalculator.enterWeight', { owner: impact.owner }) }}</span>
      </div>

      <p class="vote-calculator__note">
        {{ $t('witnessVoteCalculator.note') }}
      </p>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.vote-calculator {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.vote-calculator__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 0.9rem 1rem;
}

.vote-calculator__intro {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.35rem;
}

.vote-calculator__intro p {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.vote-calculator__inputs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.vote-calculator__inputs > :first-child {
  flex: 0 1 150px;
  min-width: 130px;
}

.vote-calculator__inputs > :last-child {
  flex: 1 1 220px;
  min-width: 0;
}

.vote-calculator__results {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-2);
}

.vote-calculator__result {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  padding: 0.55rem 0.65rem;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.vote-calculator__result > span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.vote-calculator__result strong {
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.vote-calculator__result small {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.vote-calculator__outcome {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 7%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.vote-calculator__outcome.is-in {
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  background: color-mix(in srgb, var(--c-positive) 8%, transparent);
  color: var(--c-positive);
}

.vote-calculator__note {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

@media (max-width: 799px) {
  .vote-calculator__results {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 499px) {
  .vote-calculator__results {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<script>
import {
  accountVoteWeight,
  formatHp,
  topTwentyCutoffHp,
  voteImpact
} from 'src/services/witness/witnesses'

export default {
  name: 'WitnessVoteCalculator',
  props: {
    account: { type: Object, default: null },
    globalProps: { type: Object, default: null },
    witnesses: { type: Array, default: () => [] },
    proxy: { type: String, default: '' },
    defaultOwner: { type: String, default: '' }
  },
  data () {
    return {
      hp: null,
      selectedOwner: ''
    }
  },
  computed: {
    weight () {
      return accountVoteWeight(this.account, this.globalProps)
    },
    accountHp () {
      return Math.round(this.weight.hp * 100) / 100
    },
    effectiveHp () {
      if (this.hp === null || this.hp === undefined || this.hp === '') return 0
      return Math.max(0, Number(this.hp) || 0)
    },
    percentOfNetwork () {
      if (!this.weight.networkHp) return '—'
      return ((this.effectiveHp / this.weight.networkHp) * 100).toFixed(5) + '%'
    },
    witnessOptions () {
      const list = this.witnesses
        .filter(witness => witness?.owner)
        .slice(0, 120)
      const preferred = this.defaultOwner
      if (preferred && !list.some(witness => witness.owner === preferred)) {
        const own = this.witnesses.find(witness => witness?.owner === preferred)
        if (own) list.unshift(own)
      }
      return list.map(witness => ({
        label: '@' + witness.owner + (witness.rank ? ' · #' + witness.rank : ''),
        value: witness.owner
      }))
    },
    cutoffHp () {
      return topTwentyCutoffHp(this.witnesses, this.globalProps)
    },
    impact () {
      if (!this.selectedOwner) return null
      return voteImpact(this.witnesses, this.selectedOwner, this.effectiveHp, this.globalProps)
    }
  },
  watch: {
    accountHp: {
      immediate: true,
      handler (value) {
        if ((this.hp === null || this.hp === undefined) && value > 0) this.hp = value
      }
    },
    witnesses: {
      immediate: true,
      handler (list) {
        const preferred = this.defaultOwner
        if (preferred && list.some(witness => witness.owner === preferred)) {
          this.selectedOwner = preferred
          return
        }
        if (!this.selectedOwner && list.length) this.selectedOwner = list[0].owner
      }
    }
  },
  methods: {
    formatHp,
    useAccountHp () {
      this.hp = this.accountHp
    }
  }
}
</script>
