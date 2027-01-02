<template>
  <q-card flat bordered class="renewal-center">
    <q-card-section class="renewal-center__body">
      <div class="renewal-center__head">
        <div>
          <div class="renewal-center__eyebrow">{{ $t('governanceRenewalCenter.eyebrow') }}</div>
          <h2 class="renewal-center__title">{{ $t('governanceRenewalCenter.title') }}</h2>
          <p class="renewal-center__intro">
            {{ $t('governanceRenewalCenter.intro') }}
          </p>
        </div>
        <q-badge :color="stateColor" :text-color="stateColor === 'blue-grey-9' ? 'white' : 'black'" :label="stateLabel" />
      </div>

      <div v-if="!account" class="renewal-center__state">
        <q-icon name="login" size="18px" aria-hidden="true" />
        <span>{{ $t('governanceRenewalCenter.loginPrompt') }}</span>
      </div>

      <template v-else>
        <div v-if="status.warnings.length" class="renewal-center__warnings" role="status">
          <div
            v-for="warning in status.warnings"
            :key="warning.id"
            class="renewal-center__warning"
            :class="'is-' + warning.severity"
          >
            <q-icon :name="warning.severity === 'critical' ? 'error_outline' : 'info_outline'" size="16px" aria-hidden="true" />
            <span>{{ warning.message }}</span>
          </div>
        </div>

        <div class="renewal-center__ballots">
          <div class="renewal-center__ballot">
            <div class="renewal-center__ballot-head">
              <div>
                <span class="renewal-center__eyebrow">{{ $t('governanceRenewalCenter.witnessBallot') }}</span>
                <strong>{{ $t('governanceRenewalCenter.witnessVotes', { count: status.witness.count }) }}</strong>
              </div>
              <q-badge color="blue-grey-9" text-color="white">{{ status.witness.count }}</q-badge>
            </div>
            <p class="renewal-center__copy">{{ status.copy.witnessSummary }}</p>
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="how_to_vote"
              :label="witnessButtonLabel"
              :disable="!status.witness.operation.available"
              @click="queueWitnessRenewal"
            />
            <span v-if="!status.witness.operation.available" class="renewal-center__reason">
              {{ status.witness.operation.reason }}
            </span>
            <span v-else class="renewal-center__reason">
              {{ $t('governanceRenewalCenter.witnessRenewNote') }}
            </span>
          </div>

          <div class="renewal-center__ballot">
            <div class="renewal-center__ballot-head">
              <div>
                <span class="renewal-center__eyebrow">{{ $t('governanceRenewalCenter.proposalBallot') }}</span>
                <strong v-if="status.proposals.available">{{ $t('governanceRenewalCenter.activeVotes', { count: status.proposals.activeIds.length }) }}</strong>
                <strong v-else>{{ $t('governanceRenewalCenter.unavailable') }}</strong>
              </div>
              <q-badge color="blue-grey-9" text-color="white">{{ status.proposals.activeIds.length }}</q-badge>
            </div>
            <p class="renewal-center__copy">{{ status.copy.proposalSummary }}</p>
            <p v-if="status.proposals.dormantIds.length" class="renewal-center__reason">
              {{ $t('governanceRenewalCenter.dormantVotes', { count: status.proposals.dormantIds.length }) }}
            </p>
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="how_to_vote"
              :label="proposalButtonLabel"
              :disable="!status.proposals.operation.available"
              @click="queueProposalRenewal"
            />
            <span v-if="!status.proposals.operation.available" class="renewal-center__reason">
              {{ status.proposals.operation.reason }}
            </span>
            <span v-else class="renewal-center__reason">
              {{ $t('governanceRenewalCenter.proposalRenewNote') }}
            </span>
          </div>
        </div>

        <div class="renewal-center__footer">
          <div class="renewal-center__expiry">
            <q-icon name="schedule" size="16px" aria-hidden="true" />
            <span v-if="status.expiryKnown">
              {{ $t('governanceRenewalCenter.currentExpiry', { date: expiryLabel }) }}<template v-if="status.daysLeft !== null"> · {{ $t('governanceRenewalCenter.daysLeft', { count: status.daysLeft }) }}</template>
            </span>
            <span v-else>{{ $t('governanceRenewalCenter.noExpiry') }}</span>
          </div>
          <q-btn
            flat
            no-caps
            dense
            color="primary"
            icon="event"
            :label="$t('governanceRenewalCenter.downloadIcs')"
            :disable="!status.expiryKnown"
            @click="downloadReminder"
          />
        </div>
        <p class="renewal-center__note">
          {{ $t('governanceRenewalCenter.note') }}
        </p>
      </template>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.renewal-center {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.renewal-center__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 0.9rem 1rem;
}

.renewal-center__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.renewal-center__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.renewal-center__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-weight: 600;
}

.renewal-center__intro,
.renewal-center__copy,
.renewal-center__note {
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.renewal-center__state {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.renewal-center__warnings {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.renewal-center__warning {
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

.renewal-center__warning.is-warning,
.renewal-center__warning.is-critical {
  border-color: color-mix(in srgb, var(--c-warning) 40%, transparent);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-warning-soft);
}

.renewal-center__ballots {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: var(--space-2);
}

.renewal-center__ballot {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.45rem;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.renewal-center__ballot-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
}

.renewal-center__ballot-head strong {
  display: block;
  margin-top: 0.1rem;
  color: var(--c-text);
  font-size: var(--fs-base);
}

.renewal-center__reason {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.renewal-center__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding-top: 0.45rem;
  border-top: 1px solid var(--border-subtle);
}

.renewal-center__expiry {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.renewal-center__note {
  margin-top: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}
</style>

<script>
import dayjs from 'src/utils/dayjs'
import {
  buildRenewalIcs,
  renewalIcsFileName,
  renewalStatus
} from 'src/services/governance/governanceRenewal'
import { recordGovernanceVoteSnapshot } from 'src/services/governance/governanceVoteReminder'
import { recordQueuedAction } from 'src/services/governance/governanceJournal'

export default {
  name: 'GovernanceRenewalCenter',
  props: {
    account: { type: Object, default: null },
    proposals: { type: Array, default: null },
    votedProposalIds: { type: [Set, Array], default: null }
  },
  emits: ['renewed'],
  data () {
    return {
      now: Date.now()
    }
  },
  computed: {
    status () {
      return renewalStatus({
        account: this.account,
        proposals: this.proposals,
        votedProposalIds: this.votedProposalIds,
        now: this.now
      })
    },
    stateLabel () {
      if (!this.account) return this.$t('governanceRenewalCenter.state.signedOut')
      if (this.status.state === 'expired') return this.$t('governanceRenewalCenter.state.expired')
      if (this.status.state === 'expiring') return this.$t('governanceRenewalCenter.state.expiresIn', { count: this.status.daysLeft })
      if (this.status.expiryKnown) return this.$t('governanceRenewalCenter.state.tracked')
      return this.$t('governanceRenewalCenter.state.noExpiry')
    },
    stateColor () {
      if (this.status.state === 'expired') return 'red'
      if (this.status.state === 'expiring') return 'orange'
      if (this.status.expiryKnown) return 'green'
      return 'blue-grey-9'
    },
    expiryLabel () {
      if (!this.status.expiresAt) return '—'
      return dayjs.utc(this.status.expiresAt).format('D MMM YYYY, HH:mm UTC')
    },
    witnessButtonLabel () {
      const count = this.status.witness.operation.count
      if (!count) return this.$t('governanceRenewalCenter.queueWitness')
      return this.$t('governanceRenewalCenter.queueWitnessCount', { count })
    },
    proposalButtonLabel () {
      const count = this.status.proposals.operation.count
      if (!count) return this.$t('governanceRenewalCenter.queueProposal')
      return this.$t('governanceRenewalCenter.queueProposalCount', { count })
    }
  },
  watch: {
    account: {
      immediate: true,
      handler (value) {
        if (value) recordGovernanceVoteSnapshot(value, { now: Date.now() })
        this.refresh()
      }
    },
    proposals () {
      this.refresh()
    },
    votedProposalIds () {
      this.refresh()
    }
  },
  methods: {
    refresh () {
      this.now = Date.now()
    },
    logRenewal (summary, meta) {
      if (!this.account?.name) return
      recordQueuedAction(this.account.name, {
        type: 'renewal',
        summary,
        meta
      })
    },
    queueWitnessRenewal () {
      const operation = this.status.witness.operation
      if (!operation.available) {
        this.$q.notify({ type: 'warning', message: operation.reason || this.$t('governanceRenewalCenter.noWitnessVotes') })
        return
      }
      for (const item of operation.items) this.$hiveStore.addToQueue(item)
      this.logRenewal(this.$t('governanceRenewalCenter.witnessQueuedLog', { count: operation.count }), {
        ballot: 'witness',
        count: operation.count
      })
      this.$q.notify({
        type: 'positive',
        message: this.$t('governanceRenewalCenter.witnessQueuedNotify', { count: operation.count })
      })
      this.$emit('renewed', { ballot: 'witness', count: operation.count })
    },
    queueProposalRenewal () {
      const operation = this.status.proposals.operation
      if (!operation.available || !operation.item) {
        this.$q.notify({ type: 'warning', message: operation.reason || this.$t('governanceRenewalCenter.noProposalVotes') })
        return
      }
      this.$hiveStore.addToQueue(operation.item)
      this.logRenewal(this.$t('governanceRenewalCenter.proposalQueuedLog', { count: operation.count }), {
        ballot: 'proposals',
        proposals: operation.ids,
        count: operation.count
      })
      this.$q.notify({
        type: 'positive',
        message: this.$t('governanceRenewalCenter.proposalQueuedNotify', { count: operation.count })
      })
      this.$emit('renewed', { ballot: 'proposals', count: operation.count })
    },
    downloadReminder () {
      const text = buildRenewalIcs(this.status, { now: Date.now() })
      if (!text) {
        this.$q.notify({ type: 'warning', message: this.$t('governanceRenewalCenter.noExpiryDate') })
        return
      }
      if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') {
        this.$q.notify({ type: 'warning', message: this.$t('governanceRenewalCenter.calendarUnavailable') })
        return
      }
      const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = renewalIcsFileName(this.account?.name)
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      setTimeout(() => URL.revokeObjectURL(url), 0)
      this.$q.notify({ type: 'positive', message: this.$t('governanceRenewalCenter.calendarDownloaded') })
    }
  }
}
</script>
