<template>
  <div v-if="mode?.active" class="recovery-mode-banner" role="status" aria-live="polite">
    <q-icon name="health_and_safety" size="18px" aria-hidden="true" />
    <div class="recovery-mode-banner__text">
      <strong>{{ t('recovery.active') }}</strong>
      <span>{{ t('recovery.body') }}</span>
    </div>
    <div class="recovery-mode-banner__actions">
      <q-btn flat dense no-caps color="primary" icon="open_in_new" :label="t('recovery.console')" :to="consoleLink" />
      <q-btn flat dense no-caps color="negative" icon="power_settings_new" :label="t('recovery.exit')" @click="exit" />
    </div>
  </div>
</template>

<script>
import { t } from 'src/i18n'

export default {
  name: 'RecoveryModeBanner',
  computed: {
    mode () {
      return this.$hiveStore.recoveryMode || null
    },
    consoleLink () {
      const name = this.$hiveStore.user?.username
      return name ? '/recovery' : '/recovery'
    }
  },
  methods: {
    t (key, params) {
      return t(key, params)
    },
    exit () {
      this.$q.dialog({
        title: this.t('recovery.dialogTitle'),
        message: this.t('recovery.dialogBody'),
        cancel: true,
        persistent: true
      }).onOk(() => {
        this.$hiveStore.endRecoveryMode()
        this.$q.notify({
          type: 'info',
          message: this.t('recovery.ended'),
          caption: this.t('recovery.endedCaption'),
          icon: 'health_and_safety'
        })
      })
    }
  }
}
</script>

<style scoped>
.recovery-mode-banner {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin: 0.5rem auto 0;
  width: min(1240px, calc(100% - 2rem));
  padding: 0.5rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 40%, transparent);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-warning) 8%, var(--c-surface-1));
  color: var(--c-text-muted);
}

.recovery-mode-banner > .q-icon {
  flex: none;
  color: var(--c-warning);
}

.recovery-mode-banner__text {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  flex: 1;
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-mode-banner__text strong {
  color: var(--c-text);
  font-size: var(--fs-xs);
}

.recovery-mode-banner__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.2rem;
}

@media (max-width: 599px) {
  .recovery-mode-banner {
    align-items: flex-start;
    flex-wrap: wrap;
    width: calc(100% - 1rem);
  }

  .recovery-mode-banner__actions {
    width: 100%;
    padding-left: 1.5rem;
  }
}
</style>
