<template>
  <q-card flat bordered class="security-card hiveauth-sessions-card">
    <q-card-section>
      <div class="security-card__head">
        <div>
          <div class="security-card__eyebrow">HiveAuth</div>
          <h3 class="security-card__title">HiveAuth sessions on this browser</h3>
        </div>
        <q-btn flat dense round icon="refresh" aria-label="Refresh HiveAuth sessions" @click="reload" />
      </div>

      <p class="security-card__hint">
        Session metadata stays in this tab only. HiveAuth relay tokens and signing keys are never shown here.
      </p>

      <div v-if="!sessions.length" class="security-card__empty" role="status">
        No HiveAuth sessions are stored on this browser.
      </div>
      <q-list v-else dense separator>
        <q-item v-for="session in sessions" :key="session.account" class="hiveauth-session-row">
          <q-item-section avatar>
            <q-icon name="phonelink_lock" :color="session.status === 'active' ? 'positive' : session.status === 'stored' ? 'warning' : 'grey-6'" />
          </q-item-section>
          <q-item-section>
            <q-item-label>@{{ session.account }}</q-item-label>
            <q-item-label caption>
              Host: {{ session.host || 'Unknown host' }} ·
              {{ expiryLabel(session) }}
            </q-item-label>
          </q-item-section>
          <q-item-section side>
            <q-badge :color="statusColor(session.status)" :label="statusLabel(session.status)" />
            <q-btn
              flat
              dense
              no-caps
              color="negative"
              icon="link_off"
              label="Revoke account"
              class="q-mt-xs"
              @click="revoke(session)"
            />
          </q-item-section>
        </q-item>
      </q-list>
      <p class="security-card__hint">
        Revoking clears the local HiveAuth session for that account. It does not sign or broadcast an account update.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import { clearSession, listSessions } from 'src/services/hiveauth/session'

export default {
  name: 'HiveAuthSessionsCard',
  data () {
    return {
      sessions: []
    }
  },
  mounted () {
    this.reload()
    if (typeof window !== 'undefined') window.addEventListener('storage', this.onStorage)
  },
  beforeUnmount () {
    if (typeof window !== 'undefined') window.removeEventListener('storage', this.onStorage)
  },
  methods: {
    reload () {
      this.sessions = listSessions()
    },
    onStorage (event) {
      if (!event?.key || String(event.key).startsWith('hiveauth:')) this.reload()
    },
    statusLabel (status) {
      if (status === 'active') return 'Signing in this tab'
      if (status === 'stored') return 'Re-approval needed'
      return 'Expired'
    },
    statusColor (status) {
      if (status === 'active') return 'positive'
      if (status === 'stored') return 'warning'
      return 'grey-7'
    },
    expiryLabel (session) {
      if (!session.expire) return 'No expiry metadata'
      const date = new Date(Number(session.expire))
      if (!Number.isFinite(date.getTime())) return 'Unknown expiry'
      if (session.status === 'expired') return 'Expired ' + date.toLocaleString()
      return 'Expires ' + date.toLocaleString()
    },
    revoke (session) {
      this.$q.dialog({
        title: 'Revoke HiveAuth session?',
        message: 'Clear the local HiveAuth session for @' + session.account + ' on this browser? The phone wallet will need to approve HiveAuth again.',
        ok: { label: 'Revoke', color: 'negative', unelevated: true },
        cancel: { label: 'Keep', flat: true },
        persistent: true
      }).onOk(() => {
        clearSession(session.account)
        this.reload()
        this.$q.notify({ type: 'info', message: 'Revoked the local HiveAuth session for @' + session.account + '.' })
      })
    }
  }
}
</script>
