<template>
  <q-card id="recovery-mode" flat bordered class="home-card recovery-mode-card" :class="{ 'recovery-mode-card--active': active }">
    <q-card-section>
      <div class="recovery-mini__head">
        <div>
          <div class="recovery-mini__eyebrow">{{ $t('recoveryModeCard.eyebrow') }}</div>
          <h2 class="recovery-mini__title">{{ $t('recoveryModeCard.title') }}</h2>
        </div>
        <q-badge :color="active ? 'orange-9' : 'grey-7'" :text-color="active ? 'black' : 'white'" :label="active ? $t('recoveryModeCard.active') : $t('recoveryModeCard.off')" />
      </div>

      <p class="recovery-mini__hint">
        {{ $t('recoveryModeCard.intro') }}
      </p>

      <template v-if="!active">
        <q-input
          v-model.trim="note"
          dense
          outlined
          maxlength="200"
          :label="$t('recoveryModeCard.noteLabel')"
          :placeholder="$t('recoveryModeCard.notePlaceholder')"
        />
        <div class="recovery-mode-card__actions">
          <q-btn
            no-caps
            unelevated
            color="orange-9"
            text-color="black"
            icon="health_and_safety"
            :label="$t('recoveryModeCard.start')"
            :disable="!signedIn"
            @click="start"
          />
        </div>
        <p v-if="!signedIn" class="recovery-mini__hint">{{ $t('recoveryModeCard.signInHint') }}</p>
      </template>

      <template v-else>
        <div class="recovery-mode-card__active" role="status">
          <strong>{{ $t('recoveryModeCard.paused') }}</strong>
          <span v-if="mode?.startedAt">{{ $t('recoveryModeCard.started', { when: when(mode.startedAt) }) }}</span>
          <span v-if="mode?.note">{{ $t('recoveryModeCard.note', { note: mode.note }) }}</span>
          <span>{{ $t('recoveryModeCard.reviewHint') }}</span>
        </div>
        <div class="recovery-mode-card__actions">
          <q-btn no-caps dense outline color="primary" icon="playlist_add_check" :label="$t('recoveryModeCard.openQueue')" @click="openQueue" />
          <q-btn no-caps dense flat color="negative" icon="power_settings_new" :label="$t('recovery.exit')" @click="stop" />
        </div>
      </template>

      <p class="recovery-mini__hint">
        {{ $t('recoveryModeCard.sessionHint') }}
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import { formatDate } from 'src/i18n'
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
        message: this.$t('recoveryModeCard.startedToast'),
        caption: this.$t('recoveryModeCard.startedCaption')
      })
    },
    stop () {
      this.$q.dialog({
        title: this.$t('recovery.dialogTitle'),
        message: this.$t('recoveryModeCard.dialogMessage'),
        cancel: true,
        persistent: true
      }).onOk(() => {
        this.$hiveStore.endRecoveryMode()
        this.$q.notify({ type: 'info', message: this.$t('recovery.ended') })
      })
    },
    openQueue () {
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('banksia:open-queue'))
    },
    when (value) {
      const date = new Date(Number(value) || 0)
      return Number.isFinite(date.getTime()) ? formatDate(date) : ''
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
