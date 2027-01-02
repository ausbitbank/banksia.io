<template>
  <section
    v-if="definition"
    :id="anchorId"
    class="poll-card home-card"
    :class="{ 'poll-card--ended': ended, 'poll-card--compact': compact }"
    aria-labelledby="poll-card-title"
  >
    <header class="poll-card__head">
      <div class="poll-card__eyebrow">
        <q-icon name="how_to_vote" size="15px" aria-hidden="true" />
        <span>{{ $t('pollCard.eyebrow') }}</span>
      </div>
      <h2 id="poll-card-title" class="poll-card__question" dir="auto">{{ definition.question }}</h2>
      <p class="poll-card__meta">
        <span v-if="ended" class="poll-card__status poll-card__status--ended">{{ $t('pollCard.ended') }}</span>
        <span v-else-if="closesLabel" class="poll-card__status">{{ closesLabel }}</span>
        <span>{{ definition.interpretation === 'tokens' ? tokenWeightLabel : $t('pollCard.oneAccountOneVote') }}</span>
        <template v-if="resultsVisible">
          <span aria-hidden="true">·</span>
          <span>{{ voterLabel }}</span>
        </template>
      </p>
    </header>

    <ul class="poll-card__choices" :aria-label="definition.question">
      <li v-for="choice in rows" :key="choice.num" class="poll-card__choice">
        <button
          type="button"
          class="poll-choice"
          :class="{
            'poll-choice--picked': isSelected(choice.num),
            'poll-choice--winner': resultsVisible && choice.share > 0 && choice.share === topShare,
            'poll-choice--static': !canSelect
          }"
          :aria-pressed="isSelected(choice.num)"
          :disabled="!canSelect"
          @click="toggleChoice(choice.num)"
        >
          <span v-if="resultsVisible" class="poll-choice__bar" :style="{ width: shareWidth(choice) }" aria-hidden="true" />
          <span class="poll-choice__marker" aria-hidden="true">
            <q-icon v-if="isSelected(choice.num)" :name="multiSelect ? 'check_box' : 'radio_button_checked'" size="18px" />
            <q-icon v-else :name="multiSelect ? 'check_box_outline_blank' : 'radio_button_unchecked'" size="18px" />
          </span>
          <span class="poll-choice__text" dir="auto">{{ choice.text }}</span>
          <span v-if="resultsVisible" class="poll-choice__meta">
            <span class="poll-choice__share">{{ sharePercent(choice) }}%</span>
            <span class="poll-choice__count">{{ amountLabel(choice) }}</span>
          </span>
        </button>
      </li>
    </ul>

    <div v-if="resultsHiddenNote" class="poll-card__note">
      <q-icon name="visibility_off" size="14px" aria-hidden="true" />
      <span>{{ resultsHiddenNote }}</span>
    </div>

    <div v-if="unavailableNote" class="poll-card__note poll-card__note--warn" role="status">
      <q-icon name="cloud_off" size="14px" aria-hidden="true" />
      <span>{{ unavailableNote }}</span>
    </div>

    <footer class="poll-card__foot">
      <template v-if="canSelect">
        <q-btn
          unelevated
          no-caps
          color="primary"
          :label="hasVote ? $t('pollCard.updateVote') : $t('pollCard.vote')"
          :disable="!dirty || submitting"
          :loading="submitting"
          @click="submitVote(selection)"
        />
        <q-btn
          v-if="hasVote && definition.allowVoteChanges"
          flat
          no-caps
          :label="$t('pollCard.removeVote')"
          :disable="submitting"
          @click="submitVote([])"
        />
      </template>
      <span v-else-if="voteReason" class="poll-card__locked">{{ voteReason }}</span>
      <q-btn
        flat
        dense
        no-caps
        size="sm"
        icon="refresh"
        :label="$t('pollCard.refresh')"
        :loading="loading"
        class="poll-card__refresh"
        @click="loadDetail(true)"
      />
    </footer>
  </section>
</template>

<script>
import { formatNumber, t } from 'src/i18n'
import { pollWhileVisible } from 'src/services/polling'
import {
  buildPollVoteOperation,
  fetchPollResult,
  invalidatePollResult,
  pollVoteEligibility,
  pollVoterChoices,
  readPollDefinition,
  tallyPollResult
} from 'src/services/polls'

const REFRESH_MS = 20000

function formatDuration (ms) {
  if (ms <= 0) return ''
  const minutes = Math.ceil(ms / 60000)
  if (minutes < 60) return t('pollCard.durationMinutes', { count: minutes })
  const hours = Math.ceil(minutes / 60)
  if (hours < 48) return t('pollCard.durationHours', { count: hours })
  return t('pollCard.durationDays', { count: Math.ceil(hours / 24) })
}

export default {
  name: 'PollCard',
  props: {
    // The Hive post the poll belongs to: `author` and `permlink` are used for
    // the results lookup and the legacy vote identity.
    post: { type: Object, default: null },
    // Parsed `json_metadata`. When omitted it is read from `post`.
    metadata: { type: Object, default: null },
    // Anchor id so a post badge can link straight to the card.
    anchorId: { type: String, default: 'post-poll' },
    // Short-form and peek contexts use the tighter spacing.
    compact: { type: Boolean, default: false }
  },
  data () {
    return {
      nowMs: Date.now(),
      detail: null,
      loading: false,
      loadError: false,
      selection: [],
      submitting: false,
      timer: null,
      clock: null
    }
  },
  computed: {
    definition () {
      return readPollDefinition(this.metadata || (this.post && this.post.json_metadata))
    },
    author () {
      return String((this.post && this.post.author) || '')
    },
    permlink () {
      return String((this.post && this.post.permlink) || '')
    },
    loggedInUser () {
      return String((this.$hiveStore && this.$hiveStore.user && this.$hiveStore.user.username) || '')
    },
    privacyOff () {
      const settings = (this.$hiveStore && this.$hiveStore.user && this.$hiveStore.user.settings) || {}
      return settings.pollsRemoteResults === false
    },
    tally () {
      return tallyPollResult(this.detail, this.definition)
    },
    ended () {
      if (this.tally.ended) return true
      const endTime = this.definition && this.definition.endTime
      return Boolean(endTime && this.nowMs >= endTime)
    },
    rows () {
      if (this.detail && this.tally.choices.length) return this.tally.choices
      const choices = (this.definition && this.definition.choices) || []
      return choices.map((text, index) => ({ num: index + 1, text, amount: 0, share: 0 }))
    },
    topShare () {
      return this.tally.choices.reduce((max, choice) => Math.max(max, choice.share), 0)
    },
    multiSelect () {
      return Boolean(this.definition && this.definition.maxChoices > 1)
    },
    myChoices () {
      return pollVoterChoices(this.tally.voters, this.loggedInUser)
    },
    hasVote () {
      return this.myChoices.length > 0
    },
    resultsVisible () {
      if (this.privacyOff || !this.detail || this.loadError) return false
      if (this.definition && this.definition.hideResultsUntilVoted) return this.hasVote || this.ended
      return true
    },
    resultsHiddenNote () {
      if (this.privacyOff) {
        return t('pollCard.privacyOffNote')
      }
      if (this.detail && !this.resultsVisible && !this.ended) {
        return t('pollCard.hiddenUntilVote')
      }
      return ''
    },
    unavailableNote () {
      return this.loadError && !this.detail
        ? t('pollCard.unavailableNote')
        : ''
    },
    eligibility () {
      return pollVoteEligibility({
        definition: this.definition,
        account: this.loggedInUser,
        now: this.nowMs,
        hasVote: this.hasVote,
        ended: this.ended
      })
    },
    canSelect () {
      return Boolean(this.eligibility.canVote) && !this.ended
    },
    voteReason () {
      if (this.ended) return ''
      return this.eligibility.reason
    },
    dirty () {
      return this.selection.slice().sort().join(',') !== this.myChoices.slice().sort().join(',')
    },
    closesLabel () {
      const endTime = this.definition && this.definition.endTime
      if (!endTime) return ''
      return t('pollCard.closesIn', { duration: formatDuration(endTime - this.nowMs) })
    },
    tokenWeightLabel () {
      const token = (this.definition && this.definition.token) || 'HIVE:HP'
      return t('pollCard.tokenWeighted', { token })
    },
    voterLabel () {
      const count = this.tally.totalVoters
      return this.tally.interpretation === 'tokens'
        ? t('pollCard.votersWeighted', { count, amount: this.formatAmount(this.tally.totalAmount) })
        : t('pollCard.voters', { count })
    }
  },
  watch: {
    myChoices: {
      immediate: true,
      handler () {
        if (this.submitting) return
        this.selection = this.myChoices.slice(0, this.definition ? this.definition.maxChoices : 1)
      }
    }
  },
  mounted () {
    this.loadDetail(false)
    this.clock = setInterval(() => {
      this.nowMs = Date.now()
    }, 30000)
    this.timer = pollWhileVisible(() => this.refresh(), REFRESH_MS, { immediate: false })
    this.timer.start()
  },
  beforeUnmount () {
    if (this.timer) this.timer.stop()
    if (this.clock) clearInterval(this.clock)
  },
  methods: {
    isSelected (num) {
      return this.selection.includes(num)
    },
    toggleChoice (num) {
      if (!this.canSelect) return
      const max = this.definition ? this.definition.maxChoices : 1
      if (max <= 1) {
        this.selection = this.selection.includes(num) ? [] : [num]
        return
      }
      if (this.selection.includes(num)) {
        this.selection = this.selection.filter(item => item !== num)
        return
      }
      if (this.selection.length >= max) {
        this.selection = [...this.selection.slice(1), num]
        return
      }
      this.selection = [...this.selection, num]
    },
    sharePercent (choice) {
      return Math.round((choice.share || 0) * 100)
    },
    shareWidth (choice) {
      return this.sharePercent(choice) + '%'
    },
    formatAmount (amount) {
      const value = Number(amount) || 0
      const label = this.tally.interpretation === 'tokens'
        ? String(this.tally.token || '').split(':').pop()
        : ''
      if (value >= 1000) return formatNumber(Math.round(value)) + (label ? ' ' + label : '')
      return formatNumber(Math.round(value * 100) / 100) + (label ? ' ' + label : '')
    },
    amountLabel (choice) {
      return this.formatAmount(choice.amount)
    },
    async loadDetail (force) {
      if (this.privacyOff || !this.author || !this.permlink) return
      this.loading = true
      const detail = await fetchPollResult(this.author, this.permlink, { force })
      this.loading = false
      if (detail) {
        this.detail = detail
        this.loadError = false
      } else if (!this.detail) {
        this.loadError = true
      }
      this.nowMs = Date.now()
    },
    refresh () {
      if (this.ended) return
      return this.loadDetail(false)
    },
    async submitVote (choices) {
      if (!this.loggedInUser) {
        this.$q.notify({ type: 'negative', message: t('pollCard.loginToVote') })
        return
      }
      const pollId = (this.detail && this.detail.poll_trx_id) || (this.author + '/' + this.permlink)
      let operation
      try {
        operation = buildPollVoteOperation({ account: this.loggedInUser, pollId, choices })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error.message })
        return
      }
      this.submitting = true
      try {
        this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
        this.selection = choices.slice()
        invalidatePollResult(this.author, this.permlink)
        this.$q.notify({
          message: choices.length ? t('pollCard.voteQueued') : t('pollCard.voteRemovalQueued'),
          caption: t('pollCard.queueCaption'),
          icon: 'how_to_vote'
        })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error.message || t('pollCard.queueFailed') })
      } finally {
        this.submitting = false
      }
    }
  }
}
</script>

<style scoped>
.poll-card {
  margin: 1rem 0;
  padding: 1rem 1.1rem 0.9rem;
}

.poll-card__head {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.poll-card__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.poll-card__question {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-weight: 650;
  line-height: 1.3;
}

.poll-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.15rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.poll-card__status {
  color: var(--c-text-soft);
  font-weight: 600;
}

.poll-card__status--ended {
  color: var(--c-warning);
}

.poll-card__choices {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin: 0.85rem 0 0;
  padding: 0;
  list-style: none;
}

.poll-choice {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.55rem 0.65rem;
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-surface-1);
  color: var(--c-text);
  font-size: var(--fs-sm);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.poll-choice:hover:not(:disabled) {
  border-color: var(--c-link);
}

.poll-choice:disabled {
  cursor: default;
}

.poll-choice--picked {
  border-color: var(--c-link);
  background: color-mix(in srgb, var(--c-link) 8%, var(--c-surface-1));
}

.poll-choice--winner .poll-choice__share {
  color: var(--c-text);
  font-weight: 700;
}

.poll-choice__bar {
  position: absolute;
  inset: 0 auto 0 0;
  z-index: 0;
  width: 0;
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  transition: width 0.35s ease;
}

.poll-choice__marker,
.poll-choice__text,
.poll-choice__meta {
  position: relative;
  z-index: 1;
}

.poll-choice__marker {
  display: inline-flex;
  flex: none;
  color: var(--c-link);
}

.poll-choice__text {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}

.poll-choice__meta {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.05rem;
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
}

.poll-choice__share {
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.poll-choice__count {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.poll-card__note {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.7rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.poll-card__note--warn {
  color: var(--c-warning);
}

.poll-card__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.85rem;
}

.poll-card__locked {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.poll-card__refresh {
  margin-left: auto;
}

.poll-card--compact {
  margin: 0.6rem 0;
  padding: 0.75rem 0.85rem;
}

.poll-card--compact .poll-card__question {
  font-size: var(--fs-md);
}

@media (max-width: 599px) {
  .poll-card {
    padding: 0.8rem 0.85rem;
  }

  .poll-card__question {
    font-size: var(--fs-md);
  }
}
</style>
