<template>
  <section class="reader-menu__section reader-menu__listen">
    <div class="reader-menu__label">{{ $t('readerListen.label') }}</div>
    <div class="reader-menu__listen-row">
      <q-btn
        class="reader-menu__listen-btn"
        outline
        no-caps
        :icon="speechIcon"
        :label="speechLabel"
        :disable="listenDisabled"
        @click="toggleSpeech"
      />
    </div>
    <p
      v-if="speechStatus"
      class="reader-menu__status"
      :class="{ 'reader-menu__status--error': ttsState.status === 'error' || ttsState.status === 'unavailable' || Boolean(ttsState.error) }"
      role="status"
      aria-live="polite"
    >
      {{ speechStatus }}
    </p>
    <q-btn
      v-if="ttsState.status === 'unavailable' && ttsState.providerId === 'system'"
      flat
      dense
      no-caps
      :label="$t('subscribePage.checkAgainButton')"
      @click="retryVoices"
    />
    <p v-if="!text" class="reader-menu__hint">{{ $t('readerListen.noText') }}</p>
    <p v-else-if="ttsState.providerId === 'system' && ttsState.status === 'idle'" class="reader-menu__hint">
      {{ $t('readerListen.browserVoiceHint') }}
    </p>
    <p v-if="ttsState.status === 'speaking'" class="reader-menu__hint">
      {{ $t('readerListen.noSoundHint') }}
    </p>
    <div v-if="text" class="reader-menu__follow">
      <q-toggle
        :model-value="readerPrefs.ttsFollow"
        dense
        size="sm"
        :label="$t('readerListen.followAlong')"
        @update:model-value="setFollow"
      />
      <p class="reader-menu__hint">
        {{ $t('readerListen.followHint') }}
      </p>
      <p v-if="ttsState.providerId !== 'system'" class="reader-menu__hint">
        {{ $t('readerListen.localEngineHint') }}
      </p>
    </div>
    <tts-engine-picker />
  </section>
</template>

<script>
import { ttsController, ttsState } from 'src/services/tts/controller'
import { speechReader } from 'src/services/tts/reading'
import { resumeTtsFollow, ttsPlaybackState } from 'src/services/tts/runtime'
import { readerPrefs, setReaderPref } from 'src/services/readerPrefs'
import { speechUnavailableReason } from 'src/utils/speech'
import TtsEnginePicker from 'components/tts/TtsEnginePicker.vue'
import { t } from 'src/i18n'

export default {
  name: 'ReaderListen',
  components: { TtsEnginePicker },
  props: {
    text: { type: String, default: '' },
    postKey: { type: String, default: '' },
    language: { type: String, default: '' }
  },
  data () {
    return { ttsController, ttsState, readerPrefs, ttsPlaybackState }
  },
  computed: {
    speaking () {
      return this.ttsState.status === 'speaking'
    },
    unavailableReason () {
      return speechUnavailableReason(this.ttsState.systemSupported, this.ttsState.systemVoices)
    },
    speechIcon () {
      if (this.ttsState.status === 'unavailable') return 'volume_off'
      if (this.speaking) return 'stop'
      if (this.ttsState.status === 'preparing' || this.ttsState.status === 'downloading') return 'hourglass_empty'
      return 'play_arrow'
    },
    speechLabel () {
      if (this.ttsState.status === 'unavailable') return t('readerListen.speechUnavailable')
      if (this.speaking) return t('readerListen.stopListening')
      if (this.ttsState.status === 'preparing') return t('readerListen.preparingVoice')
      if (this.ttsState.status === 'downloading') return t('readerListen.downloadingVoice')
      return t('readerListen.listenToPost')
    },
    listenDisabled () {
      if (!this.text) return true
      if (this.ttsState.status === 'preparing' || this.ttsState.status === 'downloading') return true
      if (this.ttsState.providerId === 'system' && !this.ttsState.systemVoices.length) return true
      return false
    },
    speechStatus () {
      if (this.ttsState.status === 'unavailable') return this.ttsState.error || this.unavailableReason
      if (this.ttsState.status === 'downloading') return this.ttsState.progressText || t('readerListen.downloadingEngine')
      if (this.ttsState.status === 'preparing') return this.ttsState.progressText || t('readerListen.preparingVoiceProgress')
      if (this.ttsState.status === 'speaking') return t('readerListen.readingAloud')
      if (this.ttsState.status === 'error') return this.ttsState.error
      if (this.ttsState.error) return this.ttsState.error
      if (this.ttsState.warming) return t('readerListen.gettingVoiceReady')
      return ''
    }
  },
  watch: {
    postKey () {
      ttsController.stop()
      speechReader.clear()
    },
    text () {
      if (this.ttsState.status !== 'idle') ttsController.stop()
      speechReader.clear()
    }
  },
  created () {
    ttsController.syncFromPrefs()
    ttsController.refreshVoices()
    ttsController.warm()
  },
  beforeUnmount () {
    if (this.ttsState.status === 'idle') speechReader.clear()
  },
  methods: {
    setFollow (value) {
      setReaderPref('ttsFollow', Boolean(value))
      if (value) resumeTtsFollow()
    },
    retryVoices () {
      ttsController.refreshVoices({ retry: true })
      this.$q.notify({ type: 'info', message: t('readerListen.checkingVoice'), timeout: 1800 })
    },
    async toggleSpeech () {
      if (this.speaking || this.ttsState.status === 'preparing') {
        ttsController.stop()
        speechReader.clear()
        return
      }
      if (!this.text) return
      resumeTtsFollow()
      try {
        const result = await ttsController.speak(this.text, {
          language: this.language,
          onProgress: progress => {
            speechReader.show(progress.start, progress.end, {
              follow: this.readerPrefs.ttsFollow && !this.ttsPlaybackState.followPaused
            })
          }
        })
        if (result?.needsDownload) {
          this.$q.notify({
            type: 'info',
            message: t('readerListen.downloadEngineHint'),
            timeout: 3000
          })
        }
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: error?.message || t('readerListen.startError'),
          timeout: 6000
        })
      } finally {
        speechReader.clear()
      }
    }
  }
}
</script>

<style scoped>
.reader-menu__listen-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.reader-menu__listen-btn.q-btn {
  flex: 1 1 170px;
}

.reader-menu__status {
  margin: 0.3rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.reader-menu__status--error {
  color: var(--c-warning);
}

.reader-menu__hint {
  margin: 0.3rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.reader-menu__follow {
  padding: 0.15rem 0 0.35rem;
}

.reader-menu__follow :deep(.q-toggle__label) {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}
</style>
