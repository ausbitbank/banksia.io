<template>
  <q-card flat bordered class="security-card hiveauth-sessions-card">
    <q-card-section>
      <div class="security-card__head">
        <div>
          <div class="security-card__eyebrow">{{ $t('hiveAuthSessionsCard.eyebrow') }}</div>
          <h3 class="security-card__title">{{ $t('hiveAuthSessionsCard.title') }}</h3>
        </div>
        <q-btn flat dense round icon="refresh" :aria-label="$t('hiveAuthSessionsCard.refreshAria')" @click="reload" />
      </div>

      <p class="security-card__hint">
        {{ $t('hiveAuthSessionsCard.hint') }}
      </p>

      <div v-if="!sessions.length" class="security-card__empty" role="status">
        {{ $t('hiveAuthSessionsCard.empty') }}
      </div>
      <q-list v-else dense separator>
        <q-item v-for="session in sessions" :key="session.account" class="hiveauth-session-row">
          <q-item-section avatar>
            <q-icon name="phonelink_lock" :color="session.status === 'active' ? 'positive' : session.status === 'stored' ? 'warning' : 'grey-6'" />
          </q-item-section>
          <q-item-section>
            <q-item-label>@{{ session.account }}</q-item-label>
            <q-item-label caption>
              {{ $t('hiveAuthSessionsCard.host', { host: session.host || $t('hiveAuthSessionsCard.unknownHost') }) }} ·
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
              :label="$t('hiveAuthSessionsCard.revokeAccount')"
              class="q-mt-xs"
              @click="revoke(session)"
            />
          </q-item-section>
        </q-item>
      </q-list>
      <p class="security-card__hint">
        {{ $t('hiveAuthSessionsCard.revokeHint') }}
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import { clearSession, listSessions } from 'src/services/hiveauth/session'
import { formatDate, t } from 'src/i18n'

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
      if (status === 'active') return t('hiveAuthSessionsCard.statusActive')
      if (status === 'stored') return t('hiveAuthSessionsCard.statusStored')
      return t('subscriptionsPage.statusExpired')
    },
    statusColor (status) {
      if (status === 'active') return 'positive'
      if (status === 'stored') return 'warning'
      return 'grey-7'
    },
    expiryLabel (session) {
      if (!session.expire) return t('hiveAuthSessionsCard.noExpiry')
      const date = new Date(Number(session.expire))
      if (!Number.isFinite(date.getTime())) return t('hiveAuthSessionsCard.unknownExpiry')
      if (session.status === 'expired') return t('hiveAuthSessionsCard.expiredAt', { date: formatDate(date) })
      return t('hiveAuthSessionsCard.expiresAt', { date: formatDate(date) })
    },
    revoke (session) {
      this.$q.dialog({
        title: t('hiveAuthSessionsCard.dialogTitle'),
        message: t('hiveAuthSessionsCard.dialogMessage', { account: session.account }),
        ok: { label: t('devicesPage.revoke'), color: 'negative', unelevated: true },
        cancel: { label: t('hiveAuthSessionsCard.keep'), flat: true },
        persistent: true
      }).onOk(() => {
        clearSession(session.account)
        this.reload()
        this.$q.notify({ type: 'info', message: t('hiveAuthSessionsCard.revokedNotice', { account: session.account }) })
      })
    }
  }
}
</script>
