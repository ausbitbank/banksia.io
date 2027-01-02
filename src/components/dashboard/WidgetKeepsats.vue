<template>
  <div class="dw-sats">
    <q-card-section class="home-panel__head dw-sats__head">
      <div>
        <div class="home-eyebrow">{{ $t('widgetKeepsats.eyebrow') }}</div>
        <h2 class="home-panel__title">
          <template v-if="accountName">{{ $t('widgetKeepsats.accountSats', { account: accountName }) }}</template>
          <template v-else>{{ $t('widgetKeepsats.title') }}</template>
        </h2>
      </div>
      <q-btn
        v-if="connected"
        flat
        dense
        round
        icon="refresh"
        :aria-label="$t('widgetKeepsats.refreshAria')"
        :title="$t('widgetKeepsats.refreshAria')"
        :loading="loading"
        @click="load"
      />
    </q-card-section>

    <dashboard-widget-state
      v-if="!targetAccount"
      state="guest"
      :guest-title="$t('widgetKeepsats.guestTitle')"
      :guest-text="$t('widgetKeepsats.guestText')"
    />

    <dashboard-widget-state
      v-else-if="state === 'loading'"
      state="loading"
    />

    <dashboard-widget-state
      v-else-if="state === 'error'"
      state="error"
      :error="error"
      @retry="load"
    />

    <template v-else>
      <p v-if="state === 'stale' && error" class="dw-sats__notice" role="status">
        <q-icon name="cloud_off" size="16px" aria-hidden="true" />
        <span>{{ error }}</span>
      </p>

      <template v-if="!connected">
        <q-card-section class="dw-sats__connect">
          <q-icon name="lock_open" size="22px" aria-hidden="true" />
          <div>
            <strong>{{ $t('widgetKeepsats.noSession') }}</strong>
            <span>{{ expired || sessionExpired ? $t('widgetKeepsats.sessionExpired') : $t('widgetKeepsats.connectHint') }}</span>
          </div>
        </q-card-section>
        <q-card-section class="home-panel__footer dw-sats__footer">
          <router-link :to="walletPath">{{ $t('widgetKeepsats.connectInWallet') }}</router-link>
          <span>{{ $t('widgetKeepsats.noActiveKey') }}</span>
        </q-card-section>
      </template>

      <template v-else>
        <q-card-section class="dw-sats__balance">
          <strong>{{ formatSats(data?.netSats || 0) }}</strong>
          <span v-if="fiatLabel" class="dw-sats__fiat">{{ fiatLabel }}</span>
          <span v-if="data?.inProgressSats" class="dw-sats__pending">
            <q-icon name="pending" size="14px" aria-hidden="true" />
            {{ $t('widgetKeepsats.inFlight', { amount: formatSats(data.inProgressSats) }) }}
          </span>
        </q-card-section>

        <q-card-section class="dw-sats__meta">
          <span>{{ $t('widgetKeepsats.sessionExpires', { time: expiresLabel }) }}</span>
          <span v-if="lastActivityLabel">{{ $t('widgetKeepsats.lastActivity', { time: lastActivityLabel }) }}</span>
        </q-card-section>

        <p class="dw-sats__note">
          {{ $t('widgetKeepsats.note') }}
        </p>

        <q-card-section class="home-panel__footer dw-sats__footer">
          <router-link :to="walletPath">{{ $t('widgetKeepsats.manageInWallet') }}</router-link>
          <span>{{ $t('widgetKeepsats.readOnlySession') }}</span>
        </q-card-section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.dw-sats {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dw-sats__head {
  align-items: flex-start;
}

.dw-sats__notice {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin: 0;
  padding: 0.45rem 1rem 0;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.dw-sats__connect {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.dw-sats__connect .q-icon {
  color: var(--c-text-faint);
  flex: none;
}

.dw-sats__connect strong {
  display: block;
  color: var(--c-text);
}

.dw-sats__connect span {
  display: block;
}

.dw-sats__balance {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding-top: 0.2rem;
  padding-bottom: 0.2rem;
}

.dw-sats__balance strong {
  color: var(--c-text);
  font-size: var(--fs-xl);
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
}

.dw-sats__fiat {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.dw-sats__pending {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
}

.dw-sats__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.9rem;
  padding-top: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.dw-sats__note {
  margin: 0;
  padding: 0 1rem 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.dw-sats__footer {
  align-items: center;
  flex-wrap: wrap;
  gap: 0.6rem;
}

@media (max-width: 599px) {
  .dw-sats__balance,
  .dw-sats__meta {
    padding-left: 0.7rem;
    padding-right: 0.7rem;
  }

  .dw-sats__note {
    padding-left: 0.7rem;
    padding-right: 0.7rem;
  }
}
</style>

<script>
import DashboardWidgetState from 'components/dashboard/DashboardWidgetState.vue'
import { formatSats } from 'src/services/lightning'
import { getAuthSession, isAuthExpired, loadKeepsats } from 'src/services/v4vappAuth'
import { formatDate, t } from 'src/i18n'

export default {
  name: 'WidgetKeepsats',
  components: { DashboardWidgetState },
  data () {
    return {
      auth: null,
      data: null,
      loading: false,
      loaded: false,
      error: '',
      sessionExpired: false,
      nowTick: Date.now(),
      loadRequest: 0,
      clockTimer: null
    }
  },
  computed: {
    targetAccount () {
      return String(this.$hiveStore?.user?.username || '').replace(/^@/, '').trim().toLowerCase()
    },
    accountName () {
      return this.targetAccount
    },
    walletPath () {
      return '/@' + this.accountName + '/wallet'
    },
    connected () {
      return Boolean(this.auth && !this.expired)
    },
    expired () {
      return Boolean(this.auth && this.auth.expiresAt <= this.nowTick)
    },
    expiresLabel () {
      if (!this.auth?.expiresAt) return '—'
      return formatDate(this.auth.expiresAt, { hour: '2-digit', minute: '2-digit' })
    },
    lastActivityLabel () {
      if (!this.data?.lastAt) return ''
      const date = new Date(this.data.lastAt)
      return Number.isNaN(date.getTime())
        ? String(this.data.lastAt)
        : formatDate(date, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    },
    fiatLabel () {
      if (!this.data) return ''
      const parts = []
      if (this.data.netHbd) parts.push(Number(this.data.netHbd).toFixed(3) + ' HBD')
      if (this.data.netUsd) parts.push('$' + Number(this.data.netUsd).toFixed(2))
      if (this.data.netHive) parts.push(Number(this.data.netHive).toFixed(3) + ' HIVE')
      return parts.length ? '≈ ' + parts.join(' · ') : ''
    },
    state () {
      if (!this.targetAccount) return 'guest'
      if (this.loading && !this.data) return 'loading'
      if (this.error) return this.data && this.loaded ? 'stale' : 'error'
      if (this.loaded) return 'ready'
      return 'loading'
    }
  },
  watch: {
    targetAccount () {
      this.reset()
      this.refreshSession()
      if (this.connected) this.load()
      else this.loaded = true
    }
  },
  mounted () {
    this.startClock()
    this.refreshSession()
    if (typeof window !== 'undefined') window.addEventListener('focus', this.refreshOnFocus)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.refreshOnVisibility)
    if (!this.targetAccount) {
      this.loaded = true
      return
    }
    if (this.connected) this.load()
    else this.loaded = true
  },
  beforeUnmount () {
    this.loadRequest += 1
    if (typeof window !== 'undefined') window.removeEventListener('focus', this.refreshOnFocus)
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.refreshOnVisibility)
    this.stopClock()
    this.loading = false
  },
  methods: {
    formatSats,
    startClock () {
      this.stopClock()
      this.nowTick = Date.now()
      this.clockTimer = setInterval(() => {
        this.nowTick = Date.now()
      }, 30000)
    },
    stopClock () {
      if (this.clockTimer) {
        clearInterval(this.clockTimer)
        this.clockTimer = null
      }
    },
    refreshSession () {
      this.auth = getAuthSession(this.targetAccount)
      this.nowTick = Date.now()
      if (this.connected) this.sessionExpired = false
    },
    refreshOnFocus () {
      this.refreshSession()
      if (this.targetAccount && this.connected && !this.data && !this.loading) this.load()
    },
    refreshOnVisibility () {
      if (document.visibilityState === 'visible') this.refreshOnFocus()
    },
    reset () {
      this.loadRequest += 1
      this.auth = null
      this.data = null
      this.error = ''
      this.sessionExpired = false
      this.loading = false
      this.loaded = false
    },
    async load () {
      const account = this.targetAccount
      const token = ++this.loadRequest
      if (!account) {
        this.loading = false
        return
      }
      this.refreshSession()
      if (!this.connected) {
        this.data = null
        this.error = ''
        this.loading = false
        this.loaded = true
        return
      }
      this.loading = true
      this.error = ''
      try {
        const data = await loadKeepsats(account)
        if (token !== this.loadRequest || this.targetAccount !== account) return
        this.data = data
        this.loaded = true
        this.error = ''
        this.sessionExpired = false
        this.nowTick = Date.now()
      } catch (error) {
        if (token !== this.loadRequest || this.targetAccount !== account) return
        this.loaded = true
        if (isAuthExpired(error)) {
          this.auth = null
          this.data = null
          this.error = ''
          this.sessionExpired = true
        } else {
          this.error = error?.message || t('widgetKeepsats.loadFailed')
        }
      } finally {
        if (token === this.loadRequest && this.targetAccount === account) this.loading = false
      }
    }
  }
}
</script>
