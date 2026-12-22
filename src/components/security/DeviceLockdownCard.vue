<template>
  <q-card flat bordered class="security-card device-lockdown-card">
    <q-card-section>
      <div class="security-card__head">
        <div>
          <div class="security-card__eyebrow">This browser only</div>
          <h3 class="security-card__title">Lock this device</h3>
        </div>
        <q-icon name="phonelink_lock" size="1.5rem" color="negative" />
      </div>

      <p class="security-card__hint">
        One panic action for this browser: lock SmartLock accounts, revoke HiveAuth sessions, drop decrypted Vault plaintext, and optionally pause normal signing with recovery mode. It never signs or broadcasts a chain operation.
      </p>

      <q-checkbox
        v-model="pauseRecoveryMode"
        dense
        :disable="busy || !signedIn"
        label="Also start recovery mode (pause normal signing while investigating)"
      />
      <p v-if="!signedIn && pauseRecoveryMode === false" class="security-card__hint">
        Sign in to include recovery mode. The other local locks still work.
      </p>

      <div class="q-mt-sm">
        <q-btn
          unelevated
          no-caps
          color="negative"
          text-color="white"
          icon="lock"
          label="Lock this device now"
          :loading="busy"
          @click="confirmLock"
        />
      </div>

      <q-list v-if="outcomes.length" dense separator class="q-mt-md" aria-live="polite">
        <q-item v-for="row in outcomes" :key="row.id">
          <q-item-section avatar>
            <q-icon :name="row.ok ? 'check_circle' : 'error'" :color="row.ok ? 'positive' : 'negative'" />
          </q-item-section>
          <q-item-section>
            <q-item-label>{{ row.label }}</q-item-label>
            <q-item-label caption>{{ row.detail }}</q-item-label>
          </q-item-section>
        </q-item>
      </q-list>
    </q-card-section>
  </q-card>
</template>

<script>
import { lockDownDevice } from 'src/services/security/deviceLockdown'

export default {
  name: 'DeviceLockdownCard',
  data () {
    return {
      pauseRecoveryMode: false,
      busy: false,
      outcomes: []
    }
  },
  computed: {
    signedIn () {
      return Boolean(this.$hiveStore?.user?.username)
    }
  },
  methods: {
    confirmLock () {
      if (this.busy) return
      this.$q.dialog({
        title: 'Lock this device?',
        message: 'This immediately locks local SmartLock sessions, removes HiveAuth sessions and decrypted Vault data from this browser, and optionally starts recovery mode. It does not change your Hive keys on-chain. Continue?',
        ok: { label: 'Lock device', color: 'negative', unelevated: true },
        cancel: { label: 'Cancel', flat: true },
        persistent: true
      }).onOk(() => this.runLock())
    },
    async runLock () {
      this.busy = true
      try {
        const [{ default: smartlock }, { useVaultStore }] = await Promise.all([
          import('src/components/smartlock/index.js'),
          import('src/stores/vault')
        ])
        const result = await lockDownDevice({
          smartlock,
          vault: useVaultStore(),
          hiveStore: this.$hiveStore,
          pauseRecoveryMode: this.pauseRecoveryMode,
          note: 'Device lock: local panic action'
        })
        this.outcomes = result.outcomes
        this.pauseRecoveryMode = false
        this.$q.notify({
          type: result.ok ? 'positive' : 'warning',
          message: result.ok ? 'Local device data locked.' : 'Device lock finished with some issues. Review each subsystem below.'
        })
      } catch (error) {
        this.outcomes = [{
          id: 'device',
          label: 'Device lock',
          ok: false,
          detail: error?.message || 'The device lock action could not run.'
        }]
      } finally {
        this.busy = false
      }
    }
  }
}
</script>
