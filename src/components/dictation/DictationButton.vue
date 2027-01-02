<template>
  <div class="dictation-button">
    <q-btn
      flat
      dense
      round
      size="sm"
      :icon="active ? 'stop' : 'mic'"
      :color="active ? 'negative' : undefined"
      :aria-label="buttonLabel"
      :title="buttonLabel"
      :disable="disabled || dictationState.status === 'requesting'"
      @click="toggle"
    />
    <q-btn
      v-if="dictationState.installed?.installed"
      class="dictation-button__manage"
      flat
      dense
      round
      size="sm"
      icon="tune"
      :aria-label="$t('dictationButton.settingsLabel')"
      :title="$t('dictationButton.settingsLabel')"
      :disable="disabled"
      @click="dictationState.downloadPrompt = true"
    />
    <span v-if="statusText" class="dictation-button__status" role="status" aria-live="polite">
      <span v-if="dictationState.status === 'listening'" class="dictation-button__level" :style="{ opacity: 0.25 + dictationState.level * 0.75 }" aria-hidden="true"></span>
      {{ statusText }}
    </span>

    <dictation-download-dialog
      v-model="dictationState.downloadPrompt"
      @downloaded="onDownloaded"
      @removed="onRemoved"
    />
  </div>
</template>

<script>
import { t } from 'src/i18n'
import { dictationController, dictationState } from 'src/services/dictation/controller'
import DictationDownloadDialog from 'components/dictation/DictationDownloadDialog.vue'

export default {
  name: 'DictationButton',
  components: { DictationDownloadDialog },
  props: {
    disabled: { type: Boolean, default: false }
  },
  emits: ['error', 'before-start'],
  data () {
    return {
      dictationState
    }
  },
  computed: {
    active () {
      return Boolean(dictationController.active)
    },
    statusText () {
      switch (dictationState.status) {
        case 'requesting': return t('dictationButton.waitingForMic')
        case 'listening': return t('dictationButton.listening')
        case 'transcribing': return t('dictationButton.transcribing')
        case 'paused': return t('dictationButton.paused')
        case 'downloading': return t('dictationButton.downloading')
        default: return ''
      }
    },
    buttonLabel () {
      if (this.active) return t('dictationButton.stopDictation')
      return t('dictationButton.startDictation')
    }
  },
  created () {
    // Cache-only check. This never starts a download.
    dictationController.refreshInstalled().catch(() => {})
  },
  methods: {
    async toggle () {
      if (this.disabled) return
      if (this.active) {
        dictationController.stop()
        return
      }
      await this.begin()
    },
    async begin () {
      this.$emit('before-start')
      try {
        const result = await dictationController.startSession()
        if (result?.needsDownload) dictationController.requestDownload()
      } catch (error) {
        const message = error?.message || t('dictationButton.couldNotStart')
        this.notify(message, 'negative')
        this.$emit('error', message)
      }
    },
    onDownloaded () {
      dictationState.downloadPrompt = false
      this.$nextTick(() => { this.begin() })
    },
    onRemoved () {
      dictationState.installed = null
    },
    notify (message, type) {
      this.$q?.notify?.({
        message,
        type,
        position: 'top',
        timeout: 5000
      })
    }
  }
}
</script>

<style scoped>
.dictation-button {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.dictation-button__status {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.dictation-button__level {
  display: inline-block;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--c-negative);
}

@media (max-width: 700px) {
  .dictation-button__status {
    display: none;
  }
}
</style>
