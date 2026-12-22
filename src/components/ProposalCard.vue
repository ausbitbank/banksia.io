<template>
  <q-card flat bordered class="proposal-card">
    <q-card-section class="proposal-card__main">
      <div class="proposal-card__top">
        <div class="proposal-people">
          <q-avatar size="34px">
            <q-img :src="avatarUrl(p.creator)" :alt="'Avatar of @' + p.creator" />
          </q-avatar>
          <div class="proposal-people__names">
            <router-link :to="'/@' + p.creator" class="proposal-people__creator">@{{ p.creator }}</router-link>
            <span v-if="p.creator !== p.receiver" class="proposal-people__receiver">
              pays <router-link :to="'/@' + p.receiver">@{{ p.receiver }}</router-link>
            </span>
          </div>
        </div>
        <q-badge :color="statusBadge.color" class="proposal-badge" :label="statusBadge.label" />
      </div>

      <h3 class="proposal-card__title">
        <router-link :to="'/proposals/' + p.id">{{ p.subject }}</router-link>
        <span class="proposal-card__id">#{{ p.id }}</span>
      </h3>

      <div class="proposal-card__meta">
        <span class="proposal-card__meta-item">
          <q-icon name="date_range" size="16px" aria-hidden="true" />
          {{ formatDate(p.start_date) }} – {{ formatDate(p.end_date) }}
          <span class="proposal-card__muted">({{ totalDays }} days)</span>
        </span>
        <span class="proposal-card__meta-item proposal-card__permlink">
          <q-icon name="link" size="16px" aria-hidden="true" />
          <router-link :to="postLink">@{{ p.creator }}/{{ p.permlink }}</router-link>
        </span>
      </div>

      <div v-if="isReturnProposal" class="proposal-card__note">
        <q-icon name="undo" size="16px" aria-hidden="true" />
        <span>This is the return proposal. It sets the funding threshold — proposals below its vote level are not funded, and unallocated DHF returns to the DAO.</span>
      </div>

      <div v-if="isOutlier" class="proposal-card__note proposal-card__note--warning">
        <q-icon name="report_problem" size="16px" aria-hidden="true" />
        <span>This request is far above any plausible DHF grant. It stays visible but is excluded from totals and paid projections.</span>
      </div>

      <div v-if="isStabilizer && !isReturnProposal" class="proposal-card__note">
        <q-icon name="swap_horiz" size="16px" aria-hidden="true" />
        <span>
          This is a market operation, not a grant. It returns HBD and HIVE to @hive.fund;
          see <router-link to="/hbdstabilizer">the stabilizer page</router-link> for the net position.
        </span>
      </div>

      <div v-if="convertedHiveInfo" class="proposal-card__note">
        <q-icon name="currency_exchange" size="16px" aria-hidden="true" />
        <span>Under the DHF haircut the payout is converted to HIVE: {{ formatAsset(convertedHiveInfo) }} per day.</span>
      </div>

      <div class="proposal-card__stats">
        <template v-if="!isReturnProposal">
          <div class="proposal-stat">
            <span class="proposal-stat__label">Daily pay</span>
            <span class="proposal-stat__value">{{ isOutlier ? '—' : dailyPayLabel }}</span>
          </div>
          <div class="proposal-stat">
            <span class="proposal-stat__label">Requested total</span>
            <span class="proposal-stat__value">{{ requestedValue }}</span>
          </div>
          <div class="proposal-stat">
            <span class="proposal-stat__label">{{ paidLabel }}</span>
            <span class="proposal-stat__value">{{ paidValue }}</span>
            <span class="proposal-stat__hint">{{ paidHint }}</span>
          </div>
          <div class="proposal-stat">
            <span class="proposal-stat__label">Funded days</span>
            <span class="proposal-stat__value">{{ fundedDaysLabel }}</span>
          </div>
        </template>
        <div v-else class="proposal-stat">
          <span class="proposal-stat__label">Role</span>
          <span class="proposal-stat__value">Funding threshold</span>
        </div>
        <div v-if="isReturnProposal" class="proposal-stat">
          <span class="proposal-stat__label">Returned to fund</span>
          <span class="proposal-stat__value">{{ hasLedger ? ledgerPaidLabel(ledgerEntry) : '—' }}</span>
          <span class="proposal-stat__hint">{{ hasLedger ? 'Actual on-chain' : 'Ledger unavailable' }}</span>
        </div>
        <div class="proposal-stat">
          <span class="proposal-stat__label">Vote value</span>
          <span class="proposal-stat__value">{{ hpReady ? formatHp(voteHp) + ' HP' : '—' }}</span>
        </div>
      </div>

      <div class="proposal-support">
        <div class="proposal-support__head">
          <span>Support vs return proposal</span>
          <span>{{ hpReady ? formatProposalNumber(supportPercent, 1) + '%' : '—' }}</span>
        </div>
        <q-linear-progress
          :value="supportProgress"
          :color="statusBadge.color === 'grey' ? 'grey' : 'primary'"
          rounded
          size="8px"
          :aria-label="'Support relative to the return proposal: ' + formatProposalNumber(supportPercent, 1) + ' percent'"
        />
        <div class="proposal-support__target">
          <span>{{ hpReady ? formatHp(voteHp) : '—' }} / {{ hpReady ? formatHp(returnVotesHp) : '—' }} HP</span>
          <span class="proposal-card__muted">Return threshold</span>
        </div>
      </div>
    </q-card-section>

    <q-separator />

    <q-card-actions class="proposal-card__actions">
      <template v-if="loggedInUser">
        <q-btn
          v-if="voted"
          dense
          flat
          no-caps
          color="red"
          icon="thumb_down_off_alt"
          label="Unvote"
          :aria-label="'Remove your vote from proposal ' + p.id"
          @click="vote(false)"
        />
        <q-btn
          v-else
          dense
          flat
          no-caps
          color="green"
          icon="thumb_up_alt"
          label="Support"
          :aria-label="'Vote for proposal ' + p.id"
          @click="vote(true)"
        />
      </template>
      <div v-else class="proposal-card__login">
        <q-icon name="login" size="16px" aria-hidden="true" />
        <span>Log in via the account menu to vote</span>
      </div>
      <span class="proposal-card__keyhint">Requires your active key.</span>

      <q-space />

      <q-btn dense flat no-caps icon="open_in_new" label="Open post" :to="postLink" />
      <q-btn
        dense
        flat
        no-caps
        icon="launch"
        label="PeakD"
        type="a"
        :href="peakdLink"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="'View proposal ' + p.id + ' on PeakD (opens in a new tab)'"
      />
    </q-card-actions>
  </q-card>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import {
  convertedHive,
  dailyPayAsset,
  formatAsset,
  paidAsset,
  payoutAsset,
  voteValueHp,
  daysTotal,
  daysRemaining,
  toPayHbd,
  proposalPhase,
  isFunded,
  isOutlierProposal,
  isStabilizerProposal,
  proposalStatus,
  proposalVoteQueueItem,
  formatProposalNumber,
  formatHp,
  requestedTotal
} from 'src/services/proposals'
import { ledgerPaidLabel, ledgerTimestampLabel } from 'src/services/dhfLedger'
import { recordQueuedAction } from 'src/services/governance/governanceJournal'
import { hiveAvatarUrl } from 'src/utils/avatar'

export default {
  name: 'proposal-card',
  props: {
    p: { type: Object, required: true },
    returnProposalVotes: { type: Number, default: 0 },
    voted: { type: Boolean, default: false },
    ledgerAsOf: { type: String, default: '' }
  },
  emits: ['vote'],
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    ledgerEntry () {
      return this.p?._dhf || null
    },
    hasLedger () {
      return Boolean(this.ledgerEntry)
    },
    convertedHiveInfo () {
      return convertedHive(this.p)
    },
    requestedValue () {
      return this.isOutlier ? '—' : formatAsset(this.requested)
    },
    phase () {
      return proposalPhase(this.p)
    },
    isFundedNow () {
      return this.phase === 'active' && isFunded(this.p, this.returnProposalVotes)
    },
    isOutlier () {
      return isOutlierProposal(this.p)
    },
    isStabilizer () {
      return isStabilizerProposal(this.p)
    },
    fundedDays () {
      if (this.hasLedger) return Number(this.ledgerEntry.fundedDays) || 0
      if (this.isFundedNow) return this.daysElapsed
      return 0
    },
    daysElapsed () {
      const total = this.totalDays
      if (!total) return 0
      return Math.max(0, total - this.remainingDays)
    },
    fundedDaysLabel () {
      if (this.isOutlier) return '—'
      return formatProposalNumber(this.fundedDays, 1) + ' of ' + this.totalDays + ' days'
    },
    paidLabel () {
      return this.hasLedger ? 'Paid on-chain' : (this.isFundedNow ? 'Projected paid' : 'Paid on-chain')
    },
    paidValue () {
      if (this.isOutlier) return '—'
      if (this.hasLedger) return ledgerPaidLabel(this.ledgerEntry)
      if (this.isFundedNow) return formatAsset(this.projectedPaid)
      return this.phase === 'upcoming' ? 'Not yet funded' : 'Not funded'
    },
    paidHint () {
      if (this.isOutlier) return 'Unrealistic request'
      if (this.hasLedger) return this.ledgerDateLabel ? 'Through ' + this.ledgerDateLabel : 'Actual on-chain'
      if (this.isFundedNow) return 'Projection; ledger unavailable'
      return this.phase === 'upcoming' ? 'Payment window starts later' : 'Below the funding threshold'
    },
    ledgerDateLabel () {
      return ledgerTimestampLabel(this.ledgerAsOf)
    },
    globalProps () {
      return this.$hiveStore.globalProps
    },
    hpReady () {
      const props = this.globalProps
      return Boolean(props && props.total_vesting_shares && props.total_vesting_fund_hive)
    },
    payout () {
      return payoutAsset(this.p)
    },
    dailyPayLabel () {
      return formatAsset(dailyPayAsset(this.p))
    },
    totalDays () {
      return daysTotal(this.p)
    },
    remainingDays () {
      return daysRemaining(this.p)
    },
    requested () {
      return requestedTotal(this.p)
    },
    projectedPaid () {
      return paidAsset(this.p)
    },
    toPayAmount () {
      return toPayHbd(this.p)
    },
    voteHp () {
      return voteValueHp(this.p, this.globalProps)
    },
    returnVotesHp () {
      return voteValueHp({ total_votes: this.returnProposalVotes }, this.globalProps)
    },
    supportPercent () {
      if (!this.returnVotesHp) return 0
      return (this.voteHp / this.returnVotesHp) * 100
    },
    supportProgress () {
      if (!this.returnVotesHp) return 0
      return Math.min(1, this.voteHp / this.returnVotesHp)
    },
    statusBadge () {
      return proposalStatus(this.p, this.returnProposalVotes)
    },
    isReturnProposal () {
      return Number(this.p.id) === 0
    },
    postLink () {
      return '/@' + this.p.creator + '/' + this.p.permlink
    },
    peakdLink () {
      return 'https://peakd.com/me/proposals/' + this.p.id
    }
  },
  methods: {
    formatProposalNumber,
    formatAsset,
    formatHp,
    ledgerPaidLabel,
    avatarUrl (user) {
      return hiveAvatarUrl(user)
    },
    formatDate (timestamp) {
      return dayjs(timestamp).format('D MMM YYYY')
    },
    vote (approve) {
      if (!this.loggedInUser) {
        this.$q.notify({ type: 'warning', message: 'Log in via the account menu to vote on proposals.' })
        return
      }

      const proposalId = Number(this.p.id)
      if (!Number.isInteger(proposalId) || proposalId < 0) {
        this.$q.notify({ type: 'negative', message: 'Invalid proposal id' })
        return
      }

      // update_proposal_votes requires the active authority, not posting.
      this.$hiveStore.addToQueue(proposalVoteQueueItem(this.loggedInUser, proposalId, approve))
      recordQueuedAction(this.loggedInUser, {
        type: 'proposal-vote',
        summary: (approve ? 'Proposal support queued for #' : 'Proposal unvote queued for #') + proposalId + ' — ' + String(this.p.subject || '').trim(),
        meta: { proposalId, approve, subject: String(this.p.subject || '').trim() }
      })

      this.$emit('vote', { proposal: this.p, approve })
      this.$q.notify({
        type: approve ? 'positive' : 'info',
        message: (approve ? 'Vote' : 'Unvote') + ' queued for proposal ' + proposalId + '. Requires your active key.'
      })
    }
  }
}
</script>

<style scoped>
.proposal-card {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.proposal-card__main {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  flex: 1;
}

.proposal-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.proposal-people {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.proposal-people__names {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.proposal-people__creator {
  font-weight: 600;
}

.proposal-people__receiver {
  font-size: var(--fs-xs);
  color: var(--c-text-muted);
}

.proposal-badge {
  flex: none;
}

.proposal-card__title {
  margin: 0;
  font-size: var(--fs-base);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.proposal-card__id {
  display: inline-block;
  margin-left: var(--space-2);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  font-weight: 400;
  white-space: nowrap;
}

.proposal-card__meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--fs-sm);
  color: var(--c-text-soft);
}

.proposal-card__meta-item {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
}

.proposal-card__permlink {
  color: var(--c-text-subtle);
}

.proposal-card__permlink a {
  font-weight: 400;
  overflow-wrap: anywhere;
}

.proposal-card__muted {
  color: var(--c-text-faint);
}

.proposal-card__note {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  padding: var(--space-2) var(--space-3);
  border: 1px solid color-mix(in srgb, var(--c-accent) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-accent) 8%, transparent);
  color: var(--c-accent-soft);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.proposal-card__note--warning {
  border-color: color-mix(in srgb, var(--c-warning) 38%, transparent);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-warning);
}

.proposal-card__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
}

.proposal-stat {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding: var(--space-2);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.proposal-stat__label {
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--c-text-subtle);
}

.proposal-stat__value {
  font-size: var(--fs-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.proposal-stat__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.3;
}

.proposal-support {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.proposal-support__head,
.proposal-support__target {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  font-size: var(--fs-xs);
  color: var(--c-text-soft);
}

.proposal-support__target {
  color: var(--c-text-subtle);
}

.proposal-card__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.proposal-card__keyhint,
.proposal-card__login {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-2xs);
  color: var(--c-text-subtle);
}

.proposal-card__login {
  font-size: var(--fs-xs);
}

@media (max-width: 420px) {
  .proposal-card__stats {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
