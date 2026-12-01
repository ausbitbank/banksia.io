<template>
  <q-card v-if="report" id="recovery-key-age" flat bordered class="home-card recovery-key-age">
    <q-card-section>
      <div class="recovery-mini__head">
        <div>
          <div class="recovery-mini__eyebrow">Key age</div>
          <h2 class="recovery-mini__title">Rotation reminders</h2>
        </div>
        <q-badge :color="report.hasAttention ? 'orange-9' : 'green-9'" :text-color="report.hasAttention ? 'black' : 'white'" :label="report.hasAttention ? report.attention.length + ' to review' : 'No reminders'" />
      </div>

      <p class="recovery-mini__hint">
        Ages come from public authority history. These are recommendations only; Banksia never rotates a key automatically.
      </p>

      <div v-if="needsAttention" class="recovery-key-age__banner" role="status">
        <q-icon name="schedule" size="15px" aria-hidden="true" />
        <span>Some authorities have not changed for a long time. Review them or snooze the reminder.</span>
      </div>

      <ul class="recovery-key-age__list">
        <li v-for="row in report.rows" :key="row.id" class="recovery-key-age__row">
          <div class="recovery-key-age__top">
            <span class="recovery-key-age__label">{{ row.label }}</span>
            <q-badge :color="statusColor(row.status)" :text-color="row.status === 'review' || row.status === 'stale' ? 'black' : 'white'" :label="row.ageLabel" />
          </div>
          <div class="recovery-key-age__meta">
            <span v-if="row.changedAtIso">Changed {{ shortDate(row.changedAtIso) }}</span>
            <span v-else>Change time unknown</span>
            <router-link v-if="row.txId" :to="'/tx/' + row.txId">Transaction</router-link>
          </div>
          <p class="recovery-key-age__advice">{{ row.advice }}</p>
        </li>
      </ul>

      <div class="recovery-key-age__actions">
        <q-btn no-caps dense outline color="primary" icon="snooze" label="Snooze 30 days" :disable="!report.hasAttention" @click="snooze" />
        <q-btn no-caps dense flat color="primary" icon="task_alt" label="Mark reviewed" :disable="!report.hasAttention" @click="review" />
        <q-btn v-if="reminderActive" no-caps dense flat color="negative" icon="restart_alt" label="Clear reminder" @click="clear" />
      </div>
      <p class="recovery-mini__hint">
        Review every permission before deciding. Old keys are only a risk when you cannot account for their exposure.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import {
  clearKeyAgeReminder,
  dismissKeyAgeReminders,
  keyAgeNeedsAttention,
  keyAgeReport,
  loadKeyAgeReminder,
  markKeyAgeReviewed,
  snoozeKeyAgeReminders
} from 'src/services/keyAge'

export default {
  name: 'KeyAgeCard',
  props: {
    account: { type: Object, default: null },
    timeline: { type: Array, default: () => [] },
    witness: { type: Object, default: null },
    fingerprint: { type: Object, default: null }
  },
  data () {
    return {
      reminder: null,
      clock: Date.now()
    }
  },
  computed: {
    report () {
      if (!this.account?.name) return null
      return keyAgeReport({
        account: this.account,
        timeline: this.timeline,
        witness: this.witness,
        now: this.clock
      })
    },
    reminderActive () {
      return Boolean(this.reminder?.snoozedUntil || this.reminder?.dismissedFingerprint || this.reminder?.reviewedAt)
    },
    needsAttention () {
      return keyAgeNeedsAttention(this.report, this.reminder, {
        fingerprint: this.fingerprint?.hash || '',
        now: this.clock
      })
    }
  },
  watch: {
    'account.name': {
      immediate: true,
      handler () {
        this.loadReminder()
      }
    }
  },
  methods: {
    loadReminder () {
      this.reminder = this.account?.name ? loadKeyAgeReminder(this.account.name) : null
      this.clock = Date.now()
    },
    statusColor (status) {
      if (status === 'stale') return 'red-9'
      if (status === 'review') return 'orange-9'
      if (status === 'fresh') return 'green-9'
      return 'grey-7'
    },
    shortDate (iso) {
      const date = new Date(iso)
      return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : iso
    },
    snooze () {
      if (!this.account?.name) return
      snoozeKeyAgeReminders(this.account.name)
      this.loadReminder()
      this.$q.notify({ type: 'info', message: 'Key-age reminder snoozed for 30 days.' })
    },
    review () {
      if (!this.account?.name) return
      markKeyAgeReviewed(this.account.name, this.fingerprint?.hash || '')
      this.loadReminder()
      this.$q.notify({ type: 'positive', message: 'Authorities marked as reviewed.', caption: 'Nothing was rotated or broadcast.' })
    },
    clear () {
      if (!this.account?.name) return
      clearKeyAgeReminder(this.account.name)
      this.loadReminder()
      this.$q.notify({ type: 'info', message: 'Key-age reminder cleared.' })
    },
    dismissForCurrent () {
      if (!this.account?.name) return
      dismissKeyAgeReminders(this.account.name, this.fingerprint?.hash || '')
      this.loadReminder()
    }
  }
}
</script>

<style scoped>
.recovery-key-age {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.recovery-key-age__banner {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin-top: 0.5rem;
  padding: 0.4rem 0.5rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 32%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-key-age__list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin: 0.55rem 0 0;
  padding: 0;
  list-style: none;
}

.recovery-key-age__row {
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.recovery-key-age__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem;
}

.recovery-key-age__label {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.recovery-key-age__meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.1rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.recovery-key-age__meta a {
  color: var(--c-link);
  text-decoration: none;
}

.recovery-key-age__advice {
  margin: 0.2rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-key-age__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: 0.5rem;
}
</style>
