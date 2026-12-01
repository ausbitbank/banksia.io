<template>
  <q-card id="recovery-notifications" flat bordered class="home-card recovery-notify">
    <q-card-section>
      <div class="recovery-mini__head">
        <div>
          <div class="recovery-mini__eyebrow">Notifications</div>
          <h2 class="recovery-mini__title">Recovery alerts</h2>
        </div>
        <q-badge :color="state?.alerts?.length ? 'orange-9' : 'grey-7'" :text-color="state?.alerts?.length ? 'black' : 'white'" :label="(state?.alerts?.length || 0) + ' alert' + (state?.alerts?.length === 1 ? '' : 's')" />
      </div>

      <p class="recovery-mini__hint">
        Opt in to a browser notification when a new recovery request appears or the public authority fingerprint changes. In-app alerts are always kept locally.
      </p>

      <div v-if="!supported" class="recovery-notify__status recovery-notify__status--muted">
        <q-icon name="notifications_off" size="14px" aria-hidden="true" />
        <span>This browser does not support notifications. The in-app list still works.</span>
      </div>

      <div v-else class="recovery-notify__toggle">
        <q-toggle
          :model-value="enabled"
          color="primary"
          :disable="busy || !monitoringAllowed"
          :label="enabled ? 'Browser notifications on' : 'Browser notifications off'"
          @update:model-value="setEnabled"
        />
        <span class="recovery-notify__permission">Permission: {{ permission }}</span>
        <q-btn v-if="enabled && permission === 'granted'" flat dense no-caps size="sm" color="primary" icon="notifications_active" label="Test" @click="test" />
      </div>

      <div v-if="!monitoringAllowed" class="recovery-notify__status recovery-notify__status--muted">
        <q-icon name="person_off" size="14px" aria-hidden="true" />
        <span>Sign in as @{{ account }} to enable background checks and notifications. The in-app list still shows what this visit found.</span>
      </div>

      <div v-if="enabled && permission === 'denied'" class="recovery-notify__status recovery-notify__status--warn" role="status">
        <q-icon name="notifications_paused" size="14px" aria-hidden="true" />
        <span>Permission was denied in this browser. Allow notifications in site settings, or keep using the in-app list.</span>
      </div>

      <div v-if="state?.alerts?.length" class="recovery-notify__list">
        <div v-for="alert in recentAlerts" :key="alert.id + alert.key" class="recovery-notify__alert">
          <div class="recovery-notify__alert-head">
            <q-badge :color="alert.severity === 'critical' ? 'red-9' : 'orange-9'" text-color="white" :label="alert.severity === 'critical' ? 'Critical' : 'Warning'" />
            <span>{{ alert.title }}</span>
            <time :datetime="new Date(alert.at).toISOString()">{{ when(alert.at) }}</time>
          </div>
          <p>{{ alert.message }}</p>
        </div>
      </div>
      <p v-else class="recovery-mini__hint">
        No local alerts yet. Alerts appear here after a check finds a new recovery request or a changed authority fingerprint.
      </p>

      <div class="recovery-notify__actions">
        <q-btn v-if="state?.alerts?.length" flat dense no-caps color="negative" icon="clear_all" label="Clear alerts" @click="clear" />
        <q-btn flat dense no-caps color="primary" icon="refresh" label="Check now" :loading="checking" @click="checkNow" />
      </div>

      <p class="recovery-mini__hint">
        No key material and no private account data is used. Nothing is sent to a Banksia server, and alerts stay on this device.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import {
  appendSecurityAlerts,
  clearSecurityAlerts,
  deliverSecurityNotification,
  detectSecurityAlerts,
  loadSecurityNotificationState,
  recordSecurityCheck,
  recoveryRequestAlertKey,
  requestSecurityNotificationPermission,
  saveSecurityNotificationPrefs,
  securityNotificationSupport
} from 'src/services/securityNotifications'

const VISIBLE_INTERVAL_MS = 2 * 60 * 1000
const HIDDEN_INTERVAL_MS = 5 * 60 * 1000

export default {
  name: 'SecurityNotificationsCard',
  props: {
    account: { type: String, default: '' },
    signedIn: { type: String, default: '' },
    fingerprint: { type: String, default: '' },
    baseline: { type: Object, default: null },
    request: { type: Object, default: null }
  },
  emits: ['refresh'],
  data () {
    return {
      state: null,
      enabled: false,
      permission: 'default',
      supported: false,
      busy: false,
      checking: false,
      pollTimer: null,
      scheduleTimer: null
    }
  },
  computed: {
    monitoringAllowed () {
      const signedIn = String(this.signedIn || '').trim().replace(/^@/, '').toLowerCase()
      const account = String(this.account || '').trim().replace(/^@/, '').toLowerCase()
      return Boolean(account && signedIn && signedIn === account)
    },
    recentAlerts () {
      return [...(this.state?.alerts || [])].sort((a, b) => Number(b.at) - Number(a.at)).slice(0, 8)
    }
  },
  watch: {
    account: {
      immediate: true,
      handler () {
        this.load()
      }
    },
    signedIn () {
      if (!this.monitoringAllowed) this.stopPoll()
      else this.schedulePoll()
      this.scheduleEvaluate()
    },
    fingerprint () {
      this.scheduleEvaluate()
    },
    request: {
      deep: true,
      handler () {
        this.scheduleEvaluate()
      }
    }
  },
  mounted () {
    this.refreshSupport()
    document.addEventListener('visibilitychange', this.onVisibility)
    this.schedulePoll()
  },
  beforeUnmount () {
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.stopPoll()
    if (this.scheduleTimer) clearTimeout(this.scheduleTimer)
  },
  methods: {
    refreshSupport () {
      const support = securityNotificationSupport()
      this.supported = support.supported
      this.permission = support.permission
    },
    load () {
      this.refreshSupport()
      if (!this.account) {
        this.state = null
        this.enabled = false
        return
      }
      this.state = loadSecurityNotificationState(this.account)
      this.enabled = Boolean(this.state?.enabled)
      this.scheduleEvaluate()
    },
    scheduleEvaluate () {
      if (this.scheduleTimer) clearTimeout(this.scheduleTimer)
      this.scheduleTimer = setTimeout(() => {
        this.scheduleTimer = null
        this.evaluate()
      }, 300)
    },
    evaluate ({ deliver = true } = {}) {
      if (!this.account) return
      const previous = loadSecurityNotificationState(this.account)
      const alerts = detectSecurityAlerts({
        account: this.account,
        fingerprint: this.fingerprint,
        baseline: this.baseline,
        request: this.request,
        previous
      })
      if (alerts.length) {
        appendSecurityAlerts(this.account, alerts)
        if (deliver && this.enabled && this.permission === 'granted' && this.monitoringAllowed) {
          const visibility = document.hidden ? 'hidden' : 'visible'
          for (const alert of alerts) {
            deliverSecurityNotification(alert, {
              enabled: this.enabled,
              permission: this.permission,
              visibility
            })
          }
        }
      }
      recordSecurityCheck(this.account, {
        fingerprint: this.fingerprint,
        requestKey: recoveryRequestAlertKey(this.request)
      })
      this.state = loadSecurityNotificationState(this.account)
    },
    async setEnabled (value) {
      if (!this.account) return
      if (value && !this.monitoringAllowed) {
        this.$q.notify({ type: 'info', message: 'Sign in as @' + this.account + ' to enable notifications.' })
        return
      }
      this.busy = true
      try {
        if (!value) {
          saveSecurityNotificationPrefs(this.account, { enabled: false })
          this.enabled = false
          this.state = loadSecurityNotificationState(this.account)
          return
        }
        const permission = await requestSecurityNotificationPermission()
        this.permission = permission
        if (permission !== 'granted') {
          saveSecurityNotificationPrefs(this.account, { enabled: false })
          this.enabled = false
          this.$q.notify({
            type: 'info',
            message: 'Browser notifications are not allowed.',
            caption: 'In-app recovery alerts remain available on this page.'
          })
          return
        }
        saveSecurityNotificationPrefs(this.account, { enabled: true })
        this.enabled = true
        this.state = loadSecurityNotificationState(this.account)
        this.$q.notify({ type: 'positive', message: 'Recovery notifications enabled.', caption: 'A visible tab shows alerts in-app; the browser notification is used while this tab is hidden.' })
      } finally {
        this.busy = false
      }
    },
    test () {
      const delivered = deliverSecurityNotification({
        id: 'test',
        key: String(Date.now()),
        title: 'Banksia recovery alerts are on',
        message: 'This is a local test. No account data was sent anywhere.'
      }, {
        enabled: this.enabled,
        permission: this.permission,
        force: true
      })
      this.$q.notify({
        type: delivered ? 'positive' : 'negative',
        message: delivered ? 'Test notification sent.' : 'The browser blocked the test notification.'
      })
    },
    clear () {
      if (!this.account) return
      clearSecurityAlerts(this.account)
      this.state = loadSecurityNotificationState(this.account)
    },
    async checkNow () {
      this.checking = true
      try {
        this.$emit('refresh')
      } finally {
        // The parent reload updates the props; evaluation follows the watcher.
        setTimeout(() => { this.checking = false }, 800)
      }
    },
    onVisibility () {
      this.evaluate()
      this.schedulePoll()
    },
    stopPoll () {
      if (this.pollTimer) clearTimeout(this.pollTimer)
      this.pollTimer = null
    },
    schedulePoll () {
      this.stopPoll()
      if (!this.account || !this.monitoringAllowed) return
      const interval = document.hidden ? HIDDEN_INTERVAL_MS : VISIBLE_INTERVAL_MS
      this.pollTimer = setTimeout(() => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          this.schedulePoll()
          return
        }
        this.$emit('refresh')
        this.schedulePoll()
      }, interval)
    },
    when (value) {
      const date = new Date(Number(value) || 0)
      return Number.isFinite(date.getTime()) ? date.toLocaleString() : ''
    }
  }
}
</script>

<style scoped>
.recovery-notify {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.recovery-notify__toggle {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.4rem;
}

.recovery-notify__permission {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.recovery-notify__status {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin-top: 0.45rem;
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-notify__status--warn {
  border-color: color-mix(in srgb, var(--c-warning) 32%, transparent);
  background: color-mix(in srgb, var(--c-warning) 5%, transparent);
  color: var(--c-warning-soft);
}

.recovery-notify__list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-top: 0.55rem;
}

.recovery-notify__alert {
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.recovery-notify__alert-head {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  color: var(--c-text);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.recovery-notify__alert-head time {
  margin-left: auto;
  color: var(--c-text-faint);
  font-weight: 400;
}

.recovery-notify__alert p {
  margin: 0.15rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-notify__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: 0.5rem;
}
</style>
