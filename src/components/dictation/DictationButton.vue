<template>
  <div class="dictation-button">
    <q-btn
      flat
      dense
      round
      size="sm"
      :icon="listening ? 'stop' : 'mic'"
      :color="listening ? 'negative' : undefined"
      :aria-label="buttonLabel"
      :title="buttonLabel"
      :disable="disabled || dictationState.status === 'transcribing'"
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
      aria-label="Dictation settings"
      title="Dictation settings"
      :disable="disabled"
      @click="downloadOpen = true"
    />
    <span v-if="statusText" class="dictation-button__status" role="status" aria-live="polite">
      <span v-if="listening" class="dictation-button__level" :style="{ opacity: 0.25 + dictationState.level * 0.75 }" aria-hidden="true"></span>
      {{ statusText }}
    </span>

    <dictation-download-dialog
      v-model="downloadOpen"
      @downloaded="onDownloaded"
      @removed="onRemoved"
    />
  </div>
</template>

<script>
import { dictationController, dictationState } from 'src/services/dictation/controller'
import DictationDownloadDialog from 'components/dictation/DictationDownloadDialog.vue'

export default {
  name: 'DictationButton',
  components: { DictationDownloadDialog },
  props: {
    disabled: { type: Boolean, default: false }
  },
  emits: ['transcript', 'error', 'before-start'],
  data () {
    return {
      dictationState,
      downloadOpen: false
    }
  },
  computed: {
    listening () {
      return dictationState.status === 'requesting' || dictationState.status === 'listening'
    },
    statusText () {
      switch (dictationState.status) {
        case 'requesting': return 'Waiting for mic…'
        case 'listening': return 'Listening…'
        case 'transcribing': return 'Transcribing…'
        case 'downloading': return 'Downloading…'
        default: return ''
      }
    },
    buttonLabel () {
      if (this.listening) return 'Stop dictation'
      if (dictationState.status === 'transcribing') return 'Transcribing audio'
      return 'Dictate text'
    }
  },
  created () {
    // Cache-only check. This never starts a download.
    dictationController.refreshInstalled().catch(() => {})
  },
  beforeUnmount () {
    dictationController.dispose()
  },
  methods: {
    async toggle () {
      if (this.disabled) return
      if (this.listening) {
        dictationController.stop()
        return
      }
      if (dictationState.status === 'transcribing') return
      this.$emit('before-start')
      await this.begin()
    },
    async begin () {
      try {
        const installed = await dictationController.refreshInstalled()
        if (!installed?.installed) {
          this.downloadOpen = true
          return
        }
        const result = await dictationController.start()
        if (!result) return
        if (result.needsDownload) {
          this.downloadOpen = true
          return
        }
        if (result.empty) {
          this.notify('No speech was recognised. Try again and speak a little closer to the microphone.', 'warning')
          return
        }
        if (result.text) this.$emit('transcript', result.text)
      } catch (error) {
        this.notify(error?.message || 'Dictation could not start.', 'negative')
        this.$emit('error', error?.message || 'Dictation could not start.')
      }
    },
    onDownloaded () {
      this.downloadOpen = false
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
