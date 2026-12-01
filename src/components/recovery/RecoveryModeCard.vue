<template>
  <q-card id="recovery-mode" flat bordered class="home-card recovery-mode-card" :class="{ 'recovery-mode-card--active': active }">
    <q-card-section>
      <div class="recovery-mini__head">
        <div>
          <div class="recovery-mini__eyebrow">Incident handling</div>
          <h2 class="recovery-mini__title">Recovery mode</h2>
        </div>
        <q-badge :color="active ? 'orange-9' : 'grey-7'" :text-color="active ? 'black' : 'white'" :label="active ? 'Active' : 'Off'" />
      </div>

      <p class="recovery-mini__hint">
        Pauses signing-queue auto-send and requires explicit review of every action while you investigate. Authority checks are unchanged.
      </p>

      <template v-if="!active">
        <q-input
          v-model.trim="note"
          dense
          outlined
          maxlength="200"
          label="What happened? (optional, stays on this device)"
          placeholder="e.g. unusual login alert"
        />
        <div class="recovery-mode-card__actions">
          <q-btn
            no-caps
            unelevated
            color="orange-9"
            text-color="black"
            icon="health_and_safety"
            label="Start recovery mode"
            :disable="!signedIn"
            @click="start"
          />
        </div>
        <p v-if="!signedIn" class="recovery-mini__hint">Sign in to start recovery mode for your account.</p>
      </template>

      <template v-else>
        <div class="recovery-mode-card__active" role="status">
          <strong>Auto-send is paused.</strong>
          <span v-if="mode?.startedAt">Started {{ when(mode.startedAt) }}</span>
          <span v-if="mode?.note">Note: {{ mode.note }}</span>
          <span>Open the signing queue and review each action before approving it in your wallet.</span>
        </div>
        <div class="recovery-mode-card__actions">
          <q-btn no-caps dense outline color="primary" icon="playlist_add_check" label="Open signing queue" @click="openQueue" />
          <q-btn no-caps dense flat color="negative" icon="power_settings_new" label="Exit recovery mode" @click="stop" />
        </div>
      </template>

      <p class="recovery-mini__hint">
        This is a browser-session flag for this account. It is not a chain operation and does not lock your account.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
export default {
  name: 'RecoveryModeCard',
  props: {
    signedIn: { type: String, default: '' }
  },
  data () {
    return {
      note: ''
    }
  },
  computed: {
    mode () {
      return this.$hiveStore.recoveryMode || null
    },
    active () {
      return Boolean(this.mode?.active)
    }
  },
  methods: {
    start () {
      if (!this.signedIn) return
      this.$hiveStore.startRecoveryMode(this.note)
      this.note = ''
      this.$q.notify({
        type: 'info',
        message: 'Recovery mode started.',
        caption: 'Queue auto-send is paused until you exit recovery mode.'
      })
    },
    stop () {
      this.$q.dialog({
        title: 'Exit recovery mode?',
        message: 'Auto-send becomes available again for new queue items. Only exit after the incident has been reviewed.',
        cancel: true,
        persistent: true
      }).onOk(() => {
        this.$hiveStore.endRecoveryMode()
        this.$q.notify({ type: 'info', message: 'Recovery mode ended.' })
      })
    },
    openQueue () {
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('banksia:open-queue'))
    },
    when (value) {
      const date = new Date(Number(value) || 0)
      return Number.isFinite(date.getTime()) ? date.toLocaleString() : ''
    }
  }
}
</script>

<style scoped>
.recovery-mode-card {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.recovery-mode-card--active {
  border-color: color-mix(in srgb, var(--c-warning) 40%, transparent);
  background: color-mix(in srgb, var(--c-warning) 4%, transparent);
}

.recovery-mode-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.55rem;
}

.recovery-mode-card__active {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  margin-top: 0.5rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 32%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-mode-card__active strong {
  color: var(--c-text);
}
</style>
