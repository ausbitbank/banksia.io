<template>
  <q-card flat bordered class="security-card device-lockdown-card">
    <q-card-section>
      <div class="security-card__head">
        <div>
          <div class="security-card__eyebrow">{{ $t('deviceLockdownCard.eyebrow') }}</div>
          <h3 class="security-card__title">{{ $t('deviceLockdownCard.title') }}</h3>
        </div>
        <q-icon name="phonelink_lock" size="1.5rem" color="negative" />
      </div>

      <p class="security-card__hint">
        {{ $t('deviceLockdownCard.hint') }}
      </p>

      <q-checkbox
        v-model="pauseRecoveryMode"
        dense
        :disable="busy || !signedIn"
        :label="$t('deviceLockdownCard.recoveryLabel')"
      />
      <p v-if="!signedIn && pauseRecoveryMode === false" class="security-card__hint">
        {{ $t('deviceLockdownCard.signInHint') }}
      </p>

      <div class="q-mt-sm">
        <q-btn
          unelevated
          no-caps
          color="negative"
          text-color="white"
          icon="lock"
          :label="$t('deviceLockdownCard.lockNow')"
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
import { t } from 'src/i18n'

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
        title: t('deviceLockdownCard.dialogTitle'),
        message: t('deviceLockdownCard.dialogMessage'),
        ok: { label: t('deviceLockdownCard.dialogOk'), color: 'negative', unelevated: true },
        cancel: { label: t('common.cancel'), flat: true },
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
          note: t('deviceLockdownCard.recoveryModeNote')
        })
        this.outcomes = result.outcomes
        this.pauseRecoveryMode = false
        this.$q.notify({
          type: result.ok ? 'positive' : 'warning',
          message: result.ok ? t('deviceLockdownCard.notifyLocked') : t('deviceLockdownCard.notifyIssues')
        })
      } catch (error) {
        this.outcomes = [{
          id: 'device',
          label: t('deviceLockdownCard.outcomeLabel'),
          ok: false,
          detail: error?.message || t('deviceLockdownCard.outcomeFallbackDetail')
        }]
      } finally {
        this.busy = false
      }
    }
  }
}
</script>
