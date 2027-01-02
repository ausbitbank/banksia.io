<template>
  <q-card flat bordered class="ballot-compare">
    <q-card-section class="ballot-compare__body">
      <div class="ballot-compare__head">
        <div>
          <div class="ballot-compare__eyebrow">{{ $t('witnessBallotCompare.eyebrow') }}</div>
          <h2 class="ballot-compare__title">{{ $t('witnessBallotCompare.title') }}</h2>
          <p class="ballot-compare__intro">
            {{ $t('witnessBallotCompare.intro') }}
          </p>
        </div>
      </div>

      <div class="ballot-compare__controls">
        <q-btn-toggle
          v-model="mode"
          no-caps
          unelevated
          dense
          toggle-color="primary"
          color="blue-grey-10"
          text-color="blue-grey-3"
          :options="modeOptions"
          :aria-label="$t('witnessBallotCompare.targetAria')"
        />
        <template v-if="mode === 'account'">
          <q-input
            v-model="targetName"
            outlined
            dense
            :label="$t('witnessBallotCompare.accountLabel')"
            :hint="$t('witnessBallotCompare.accountHint')"
            class="ballot-compare__input"
            @keyup.enter="loadTarget"
          />
          <q-btn
            unelevated
            dense
            no-caps
            color="primary"
            icon="search"
            :label="$t('witnessBallotCompare.loadBallot')"
            :loading="targetLoading"
            @click="loadTarget"
          />
        </template>
      </div>

      <div v-if="proxy" class="ballot-compare__notice" role="status">
        <q-icon name="account_tree" size="16px" aria-hidden="true" />
        <span>
          {{ $t('witnessBallotCompare.proxyNotice', { proxy }) }}
        </span>
      </div>

      <div v-if="mode === 'account' && !targetAccount && !targetError" class="ballot-compare__empty">
        {{ $t('witnessBallotCompare.emptyPrompt') }}
      </div>
      <div v-else-if="targetError" class="ballot-compare__notice is-warning" role="alert">
        <q-icon name="info_outline" size="16px" aria-hidden="true" />
        <span>{{ targetError }}</span>
      </div>

      <template v-else-if="comparison">
        <div class="ballot-compare__stats" role="group" :aria-label="$t('witnessBallotCompare.statsAria')">
          <div class="ballot-compare__stat">
            <span>{{ $t('witnessBallotCompare.shared') }}</span>
            <strong>{{ comparison.slots.shared }}</strong>
            <small>{{ $t('witnessBallotCompare.inBoth') }}</small>
          </div>
          <div class="ballot-compare__stat">
            <span>{{ $t('witnessBallotCompare.onlyYou') }}</span>
            <strong>{{ comparison.slots.onlyMine }}</strong>
            <small>{{ $t('witnessBallotCompare.slotsUsed', { count: comparison.myVotes.length }) }}</small>
          </div>
          <div class="ballot-compare__stat">
            <span>{{ $t('witnessBallotCompare.onlyTarget', { target: targetShortLabel }) }}</span>
            <strong>{{ comparison.slots.onlyTarget }}</strong>
            <small>{{ $t('witnessBallotCompare.slotsUsed', { count: comparison.targetVotes.length }) }}</small>
          </div>
          <div class="ballot-compare__stat">
            <span>{{ $t('witnessBallotCompare.emptySlots') }}</span>
            <strong>{{ comparison.slots.emptyForMe }}</strong>
            <small>{{ $t('witnessBallotCompare.emptyInBoth', { count: comparison.slots.emptyInBoth }) }}</small>
          </div>
        </div>

        <div v-if="comparison.warnings.length" class="ballot-compare__warnings" role="status">
          <div v-for="warning in comparison.warnings" :key="warning" class="ballot-compare__warning">
            <q-icon name="warning" size="15px" aria-hidden="true" />
            <span>{{ warning }}</span>
          </div>
        </div>

        <div class="ballot-compare__sections">
          <section aria-labelledby="compare-shared-title">
            <h3 id="compare-shared-title" class="ballot-compare__section-title">{{ $t('witnessBallotCompare.sharedHeading', { count: comparison.shared.length }) }}</h3>
            <p v-if="!comparison.rows.shared.length" class="ballot-compare__empty">{{ $t('witnessBallotCompare.noShared') }}</p>
            <ul v-else class="ballot-compare__list">
              <li v-for="row in comparison.rows.shared" :key="row.owner">
                <router-link :to="'/@' + row.owner">@{{ row.owner }}</router-link>
                <span v-if="row.missing" class="ballot-compare__badge is-warning">{{ $t('witnessBallotCompare.notInDirectory') }}</span>
                <span v-for="label in row.labels" :key="label" class="ballot-compare__badge is-warning">{{ label }}</span>
              </li>
            </ul>
          </section>

          <section aria-labelledby="compare-mine-title">
            <h3 id="compare-mine-title" class="ballot-compare__section-title">{{ $t('witnessBallotCompare.onlyMineHeading', { count: comparison.onlyMine.length }) }}</h3>
            <p v-if="!comparison.rows.onlyMine.length" class="ballot-compare__empty">{{ $t('witnessBallotCompare.nothingMine') }}</p>
            <ul v-else class="ballot-compare__list">
              <li v-for="row in comparison.rows.onlyMine" :key="row.owner">
                <router-link :to="'/@' + row.owner">@{{ row.owner }}</router-link>
                <span v-if="row.missing" class="ballot-compare__badge is-warning">{{ $t('witnessBallotCompare.notInDirectory') }}</span>
                <span v-for="label in row.labels" :key="label" class="ballot-compare__badge is-warning">{{ label }}</span>
              </li>
            </ul>
          </section>

          <section aria-labelledby="compare-target-title">
            <h3 id="compare-target-title" class="ballot-compare__section-title">{{ $t('witnessBallotCompare.onlyTargetHeading', { target: targetShortLabel, count: comparison.onlyTarget.length }) }}</h3>
            <p v-if="!comparison.rows.onlyTarget.length" class="ballot-compare__empty">{{ $t('witnessBallotCompare.noAdditions') }}</p>
            <ul v-else class="ballot-compare__list">
              <li v-for="row in comparison.rows.onlyTarget" :key="row.owner" class="ballot-compare__row">
                <template v-if="canQueue">
                  <q-checkbox
                    dense
                    :model-value="selected.includes(row.owner)"
                    :label="'@' + row.owner"
                    :aria-label="$t('witnessBallotCompare.selectAria', { owner: row.owner })"
                    class="ballot-compare__checkbox"
                    @update:model-value="toggleSelection(row.owner, $event)"
                  />
                </template>
                <router-link v-else :to="'/@' + row.owner">@{{ row.owner }}</router-link>
                <span v-if="row.missing" class="ballot-compare__badge is-warning">{{ $t('witnessBallotCompare.notInDirectory') }}</span>
                <span v-for="label in row.labels" :key="label" class="ballot-compare__badge is-warning">{{ label }}</span>
              </li>
            </ul>
          </section>
        </div>

        <div class="ballot-compare__actions">
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="add_task"
            :label="queueLabel"
            :disable="!canQueue || !plan.items.length"
            @click="queueSelected"
          />
          <span v-if="proxy" class="ballot-compare__hint">{{ $t('witnessBallotCompare.clearProxyHint', { proxy }) }}</span>
          <span v-else-if="!username" class="ballot-compare__hint">{{ $t('witnessBallotCompare.loginHint') }}</span>
          <span v-else-if="comparison.myVotes.length >= comparison.slots.total" class="ballot-compare__hint">
            {{ $t('witnessBallotCompare.ballotFull') }}
          </span>
          <span v-else class="ballot-compare__hint">
            {{ $t('witnessBallotCompare.selectedQueuedHint') }} {{ $t('witnessBallotCompare.slotsLeft', { count: plan.slotsLeft }) }}
          </span>
        </div>
        <div v-if="plan.skippedOverLimit.length" class="ballot-compare__notice is-warning" role="status">
          <q-icon name="info_outline" size="16px" aria-hidden="true" />
          <span>{{ $t('witnessBallotCompare.skippedOverLimit', { count: plan.skippedOverLimit.length }) }}</span>
        </div>
      </template>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.ballot-compare {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.ballot-compare__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 0.9rem 1rem;
}

.ballot-compare__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.ballot-compare__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-weight: 600;
}

.ballot-compare__intro {
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.ballot-compare__controls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.ballot-compare__input {
  flex: 1 1 200px;
  min-width: 180px;
}

.ballot-compare__notice {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  padding: 0.5rem 0.65rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 30%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 7%, transparent);
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.ballot-compare__notice.is-warning {
  border-color: color-mix(in srgb, var(--c-warning) 38%, transparent);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-warning-soft);
}

.ballot-compare__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr));
  gap: var(--space-2);
}

.ballot-compare__stat {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.5rem 0.6rem;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.ballot-compare__stat span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.ballot-compare__stat strong {
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-variant-numeric: tabular-nums;
}

.ballot-compare__stat small {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.ballot-compare__warnings {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.ballot-compare__warning {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.ballot-compare__sections {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
  gap: var(--space-2);
}

.ballot-compare__section-title {
  margin: 0 0 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.ballot-compare__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.ballot-compare__list li {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
}

.ballot-compare__list a {
  color: var(--c-link);
  text-decoration: none;
}

.ballot-compare__list a:hover {
  text-decoration: underline;
}

.ballot-compare__badge {
  padding: 0.05rem 0.35rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-warning) 14%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
}

.ballot-compare__checkbox {
  font-size: var(--fs-xs);
}

.ballot-compare__empty,
.ballot-compare__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.ballot-compare__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding-top: 0.5rem;
  border-top: 1px solid var(--border-subtle);
}

@media (max-width: 499px) {
  .ballot-compare__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

<script>
import { fetchAccount } from 'src/services/chain/chainData'
import {
  compareWitnessBallots,
  consensusWitnessBallot,
  normalizeWitnessBallot,
  planWitnessAdditions
} from 'src/services/governance/witnessBallotCompare'
import { recordQueuedAction } from 'src/services/governance/governanceJournal'
import { t } from 'src/i18n'

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/

function normName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

export default {
  name: 'WitnessBallotCompare',
  props: {
    username: { type: String, default: '' },
    myVotes: { type: Array, default: () => [] },
    witnesses: { type: Array, default: () => [] },
    globalProps: { type: Object, default: null },
    hardforkVersion: { type: String, default: '' },
    headBlock: { type: [Number, String], default: null },
    proxy: { type: String, default: '' },
    allowQueue: { type: Boolean, default: true }
  },
  emits: ['queued'],
  data () {
    return {
      mode: 'consensus',
      targetName: '',
      targetAccount: null,
      targetLoading: false,
      targetError: '',
      selected: [],
      localMyVotes: normalizeWitnessBallot(this.myVotes)
    }
  },
  computed: {
    modeOptions () {
      return [
        { label: t('witnessBallotCompare.modeConsensus'), value: 'consensus' },
        { label: t('witnessBallotCompare.modeAccount'), value: 'account' }
      ]
    },
    normalizedTarget () {
      return normName(this.targetName)
    },
    targetVotes () {
      if (this.mode === 'consensus') return consensusWitnessBallot(this.witnesses, 20)
      if (!this.targetAccount) return []
      return normalizeWitnessBallot(this.targetAccount.witness_votes)
    },
    targetLabel () {
      if (this.mode === 'consensus') return t('witnessBallotCompare.modeConsensus')
      return this.normalizedTarget ? '@' + this.normalizedTarget : t('witnessBallotCompare.targetAccount')
    },
    targetShortLabel () {
      if (this.mode === 'consensus') return t('witnessBallotCompare.top20Short')
      return this.normalizedTarget ? '@' + this.normalizedTarget : t('witnessBallotCompare.targetShort')
    },
    hasTarget () {
      if (this.mode === 'consensus') return this.witnesses.length > 0
      return Boolean(this.targetAccount)
    },
    comparison () {
      if (!this.hasTarget) return null
      return compareWitnessBallots({
        myVotes: this.localMyVotes,
        targetVotes: this.targetVotes,
        witnesses: this.witnesses,
        targetLabel: this.targetLabel,
        globalProps: this.globalProps,
        hardforkVersion: this.hardforkVersion,
        headBlock: this.headBlock
      })
    },
    canQueue () {
      return Boolean(this.allowQueue && this.username && !this.proxy)
    },
    plan () {
      return planWitnessAdditions({
        myVotes: this.localMyVotes,
        targetVotes: this.targetVotes,
        selected: this.selected,
        username: this.username
      })
    },
    queueLabel () {
      const count = this.plan.items.length
      if (!count) return t('witnessBallotCompare.queueSelected')
      return t('witnessBallotCompare.queueAdditions', { count })
    }
  },
  watch: {
    myVotes: {
      deep: true,
      handler (value) {
        const next = normalizeWitnessBallot(value)
        // Keep optimistic additions already queued from this panel visible even
        // when the parent has not refreshed the account yet.
        for (const owner of this.localMyVotes) {
          if (!next.includes(owner) && this.queuedOwners.has(owner)) next.push(owner)
        }
        this.localMyVotes = normalizeWitnessBallot(next)
      }
    },
    proxy () {
      if (this.proxy) this.selected = []
    },
    mode () {
      this.selected = []
      this.targetError = ''
    },
    targetName () {
      if (this.mode === 'account') {
        this.targetAccount = null
        this.targetError = ''
        this.selected = []
      }
    }
  },
  created () {
    this.queuedOwners = new Set()
  },
  methods: {
    async loadTarget () {
      const name = this.normalizedTarget
      if (!name) {
        this.targetError = t('witnessBallotCompare.enterAccount')
        this.targetAccount = null
        return
      }
      if (!ACCOUNT_RE.test(name)) {
        this.targetError = t('witnessBallotCompare.invalidAccount')
        this.targetAccount = null
        return
      }
      this.targetLoading = true
      this.targetError = ''
      try {
        const account = await fetchAccount(name, { force: true })
        if (this.normalizedTarget !== name) return
        if (!account) {
          this.targetAccount = null
          this.targetError = t('witnessBallotCompare.notFound', { name })
          return
        }
        this.targetAccount = account
        this.selected = []
      } catch {
        if (this.normalizedTarget !== name) return
        this.targetAccount = null
        this.targetError = t('witnessBallotCompare.loadError', { name })
      } finally {
        if (this.normalizedTarget === name) this.targetLoading = false
      }
    },
    toggleSelection (owner, checked) {
      if (checked) {
        if (!this.selected.includes(owner)) this.selected = [...this.selected, owner]
      } else {
        this.selected = this.selected.filter(item => item !== owner)
      }
    },
    queueSelected () {
      if (!this.canQueue) {
        this.$q.notify({ type: 'warning', message: this.proxy ? t('witnessBallotCompare.proxyFirst', { proxy: this.proxy }) : t('witnessBallotCompare.loginToAdd') })
        return
      }
      const plan = this.plan
      if (!plan.items.length) {
        this.$q.notify({ type: 'warning', message: t('witnessBallotCompare.selectAtLeastOne') })
        return
      }
      for (const item of plan.items) this.$hiveStore.addToQueue(item)
      for (const owner of plan.owners) {
        this.queuedOwners.add(owner)
        recordQueuedAction(this.username, {
          type: 'witness-vote',
          summary: t('witnessBallotCompare.queuedSummary', { owner }),
          meta: { witness: owner, approve: true, source: 'ballot-compare' }
        })
      }
      this.localMyVotes = normalizeWitnessBallot([...this.localMyVotes, ...plan.owners])
      this.selected = []
      this.$q.notify({
        type: 'positive',
        message: t('witnessBallotCompare.queuedNotify', { count: plan.owners.length })
      })
      this.$emit('queued', { owners: plan.owners, items: plan.items })
    }
  }
}
</script>
