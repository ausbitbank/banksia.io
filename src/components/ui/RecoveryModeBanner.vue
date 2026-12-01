<template>
  <div v-if="mode?.active" class="recovery-mode-banner" role="status" aria-live="polite">
    <q-icon name="health_and_safety" size="18px" aria-hidden="true" />
    <div class="recovery-mode-banner__text">
      <strong>Recovery mode is active</strong>
      <span>Auto-send is paused and every queued action needs explicit review. Do not change keys until you have finished the review.</span>
    </div>
    <div class="recovery-mode-banner__actions">
      <q-btn flat dense no-caps color="primary" icon="open_in_new" label="Recovery console" :to="consoleLink" />
      <q-btn flat dense no-caps color="negative" icon="power_settings_new" label="Exit recovery mode" @click="exit" />
    </div>
  </div>
</template>

<script>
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
    exit () {
      this.$q.dialog({
        title: 'Exit recovery mode?',
        message: 'Auto-send will be available again for new queue items. Only exit after the incident has been reviewed and the account is secured.',
        cancel: true,
        persistent: true
      }).onOk(() => {
        this.$hiveStore.endRecoveryMode()
        this.$q.notify({
          type: 'info',
          message: 'Recovery mode ended.',
          caption: 'Queued actions and authority checks are unchanged.',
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
