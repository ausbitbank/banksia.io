<template>
  <div class="smartlock-device">
    <div class="smartlock-device__head">
      <div>
        <div class="home-eyebrow">This device</div>
        <h4 class="smartlock-device__title">SmartLock accounts</h4>
      </div>
      <q-badge v-if="summary" color="grey-7" :label="summary.count + ' stored'" />
    </div>

    <p class="smartlock-device__hint">
      Only which permissions exist is shown. The encrypted key blobs never leave this browser and are never displayed.
    </p>

    <q-banner v-if="error" rounded class="smartlock-device__error" role="alert">
      {{ error }}
    </q-banner>

    <p v-else-if="loading" class="smartlock-device__hint">Reading the local SmartLock store…</p>

    <div v-else-if="!summary?.count" class="smartlock-device__empty">
      <q-icon name="phonelink_lock" size="22px" aria-hidden="true" />
      <span>No SmartLock accounts are stored on this device.</span>
    </div>

    <ul v-else class="smartlock-device__list">
      <li v-for="row in summary.rows" :key="row.account" class="smartlock-device__row">
        <div class="smartlock-device__ident">
          <span class="smartlock-device__name">@{{ row.account }}</span>
          <span class="smartlock-device__session" :class="{ 'smartlock-device__session--open': row.unlocked }">
            <q-icon :name="row.unlocked ? 'lock_open' : 'lock'" size="12px" aria-hidden="true" />
            {{ sessionLabel(row) }}
          </span>
        </div>
        <div class="smartlock-device__perms">
          <q-badge v-for="label in row.permissionLabels" :key="label" color="grey-8" :label="label" />
          <span v-if="!row.permissionLabels.length" class="smartlock-device__muted">No permissions</span>
        </div>
        <div class="smartlock-device__actions">
          <q-btn
            flat
            dense
            no-caps
            size="sm"
            color="primary"
            icon="lock"
            label="Lock"
            :disable="!row.unlocked"
            :aria-label="'Lock SmartLock session for @' + row.account"
            @click="lock(row.account)"
          />
          <q-btn
            flat
            dense
            no-caps
            size="sm"
            color="negative"
            icon="delete_outline"
            label="Remove"
            :aria-label="'Remove SmartLock account @' + row.account + ' from this device'"
            @click="confirmRemove(row.account)"
          />
        </div>
      </li>
    </ul>

    <p v-if="summary?.hasAccounts" class="smartlock-device__hint">
      Removing an account deletes its encrypted key blob from this browser. It does not change anything on chain.
    </p>
  </div>
</template>

<script>
import { smartlockSessionLabel } from 'src/services/smartlockAudit'

export default {
  name: 'SmartLockDeviceCard',
  data () {
    return {
      summary: null,
      loading: false,
      error: ''
    }
  },
  mounted () {
    this.reload()
  },
  methods: {
    sessionLabel (row) {
      return smartlockSessionLabel(row)
    },
    async loadSmartlock () {
      const module = await import('components/smartlock/index.js')
      return module.default
    },
    async reload () {
      this.loading = true
      this.error = ''
      try {
        const smartlock = await this.loadSmartlock()
        this.summary = smartlock.deviceAccounts({
          timeoutMs: this.timeoutMs()
        })
      } catch (error) {
        this.error = error?.message || 'Could not read the local SmartLock store.'
      } finally {
        this.loading = false
      }
    },
    timeoutMs () {
      const minutes = Number(this.$hiveStore?.user?.settings?.smartlockSessionMinutes)
      return (Number.isFinite(minutes) && minutes > 0 ? minutes : 15) * 60 * 1000
    },
    async lock (account) {
      try {
        const smartlock = await this.loadSmartlock()
        await smartlock.lockAccount(account)
        this.$q.notify({ type: 'info', message: 'Locked @' + account + ' on this device.' })
        await this.reload()
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not lock the account.' })
      }
    },
    confirmRemove (account) {
      this.$q.dialog({
        title: 'Remove @' + account + ' from SmartLock?',
        message: 'This deletes the encrypted key blob from this browser. It does not change anything on chain, but you will need the key to import the account again.',
        cancel: true,
        persistent: true
      }).onOk(async () => {
        try {
          const smartlock = await this.loadSmartlock()
          await smartlock.removeAccount(account)
          this.$q.notify({ type: 'info', message: 'Removed @' + account + ' from this device.' })
          await this.reload()
        } catch (error) {
          this.$q.notify({ type: 'negative', message: error?.message || 'Could not remove the account.' })
        }
      })
    }
  }
}
</script>

<style scoped>
.smartlock-device {
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
}

.smartlock-device__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.smartlock-device__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.smartlock-device__hint {
  margin: 0.45rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.smartlock-device__error {
  margin-top: 0.5rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 32%, transparent);
  background: color-mix(in srgb, var(--c-negative) 5%, transparent);
  color: var(--c-negative-soft);
  font-size: var(--fs-2xs);
}

.smartlock-device__empty {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.6rem;
  padding: 0.55rem 0.6rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.smartlock-device__list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin: 0.6rem 0 0;
  padding: 0;
  list-style: none;
}

.smartlock-device__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.2rem 0.6rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.smartlock-device__ident {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  flex-wrap: wrap;
  min-width: 0;
}

.smartlock-device__name {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.smartlock-device__session {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.smartlock-device__session--open {
  color: var(--c-positive);
}

.smartlock-device__perms {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
  grid-column: 1;
}

.smartlock-device__muted {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.smartlock-device__actions {
  grid-row: 1 / span 2;
  grid-column: 2;
  display: flex;
  align-items: center;
  gap: 0.15rem;
}

@media (max-width: 599px) {
  .smartlock-device__row {
    grid-template-columns: minmax(0, 1fr);
  }

  .smartlock-device__actions {
    grid-row: auto;
    grid-column: 1;
    justify-content: flex-end;
  }
}
</style>
