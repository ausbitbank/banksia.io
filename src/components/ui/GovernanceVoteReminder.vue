<template>
  <transition enter-active-class="animated fadeInUp" leave-active-class="animated fadeOutDown">
    <aside
      v-if="notice"
      class="vote-reminder"
      role="status"
      aria-live="polite"
      aria-labelledby="vote-reminder-title"
    >
      <q-icon name="how_to_vote" size="20px" aria-hidden="true" />
      <div class="vote-reminder__text">
        <strong id="vote-reminder-title">{{ copy.title }}</strong>
        <span>{{ copy.body }}</span>
      </div>
      <div class="vote-reminder__actions">
        <q-btn
          unelevated
          dense
          no-caps
          color="primary"
          :label="t('governance.voteReminder.action')"
          @click="review"
        />
        <q-btn
          flat
          dense
          round
          icon="close"
          :aria-label="t('governance.voteReminder.dismiss')"
          :title="t('governance.voteReminder.dismiss')"
          @click="dismiss"
        />
      </div>
    </aside>
  </transition>
</template>

<script>
import { formatDate, t } from 'src/i18n'
import {
  governanceVoteReminder,
  recordGovernanceVoteSnapshot
} from 'src/services/governance/governanceVoteReminder'

const DISMISS_KEY_PREFIX = 'banksiaGovernanceVoteReminderDismissed:'

export default {
  name: 'GovernanceVoteReminder',
  data () {
    return {
      notice: null,
      requestedFor: ''
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    account () {
      return this.$hiveStore.accounts[this.loggedInUser] || null
    },
    copy () {
      if (!this.notice) return null
      if (this.notice.state === 'expired') {
        return {
          title: t('governance.voteReminder.expiredTitle'),
          body: t('governance.voteReminder.expiredBody', {
            date: formatDate(this.notice.expiresAt, { dateStyle: 'medium' })
          })
        }
      }
      return {
        title: t('governance.voteReminder.expiringTitle'),
        body: t('governance.voteReminder.expiringBody', { count: this.notice.daysLeft })
      }
    }
  },
  watch: {
    loggedInUser () {
      this.notice = null
      this.requestedFor = ''
      this.refresh()
    },
    account () {
      this.refresh()
    }
  },
  mounted () {
    this.refresh()
  },
  methods: {
    t (key, params) {
      return t(key, params)
    },
    dismissKey (notice = this.notice) {
      if (!notice) return ''
      return DISMISS_KEY_PREFIX + String(this.loggedInUser || '').toLowerCase() + ':' + notice.expiresAt
    },
    isDismissed (notice) {
      const key = this.dismissKey(notice)
      if (!key) return false
      return this.$q.sessionStorage.getItem(key) === true
    },
    refresh () {
      const user = this.loggedInUser
      if (!user) {
        this.notice = null
        return
      }

      const account = this.account
      if (!account) {
        if (this.requestedFor !== user) {
          this.requestedFor = user
          this.$hiveStore.getAccount(user)
        }
        this.notice = null
        return
      }

      const now = Date.now()
      recordGovernanceVoteSnapshot(account, { now })
      const reminder = governanceVoteReminder(account, { now })
      const next = reminder.state === 'none' ? null : reminder
      this.notice = next && !this.isDismissed(next) ? next : null
    },
    dismiss () {
      const notice = this.notice
      if (!notice) return
      const key = this.dismissKey(notice)
      if (key) this.$q.sessionStorage.set(key, true)
      this.notice = null
    },
    review () {
      this.dismiss()
      this.$router.push('/witnesses').catch(() => {})
    }
  }
}
</script>

<style scoped>
.vote-reminder {
  position: fixed;
  left: max(16px, env(safe-area-inset-left));
  bottom: max(18px, env(safe-area-inset-bottom));
  z-index: 2550;
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  width: min(430px, calc(100% - 2rem));
  padding: 0.7rem 0.75rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 40%, transparent);
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
  color: var(--c-text);
  box-shadow: var(--shadow-pop);
}

.vote-reminder > .q-icon {
  flex: none;
  margin-top: 0.1rem;
  color: var(--c-warning);
}

.vote-reminder__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.vote-reminder__text strong {
  color: var(--c-text);
  font-size: var(--fs-xs);
}

.vote-reminder__text span {
  color: var(--c-text-subtle);
}

.vote-reminder__actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.15rem;
}

@media (max-width: 599px) {
  .vote-reminder {
    right: max(16px, env(safe-area-inset-right));
    width: auto;
    flex-wrap: wrap;
  }

  .vote-reminder__actions {
    width: 100%;
    justify-content: flex-end;
    padding-left: 1.9rem;
  }
}
</style>
