<template>
  <q-btn
    class="reader-tools__trigger"
    flat
    dense
    no-caps
    icon="format_size"
    :aria-label="'Reading settings and listen'"
    title="Reading settings and listen"
  >
    <span class="reader-tools__label gt-xs">Reading</span>
    <q-menu anchor="bottom right" self="top right" :offset="[0, 6]">
      <q-card class="reader-menu">
        <div class="reader-menu__head">
          <q-icon name="format_size" size="18px" aria-hidden="true" />
          <span>Reading</span>
        </div>

        <section class="reader-menu__section">
          <div class="reader-menu__label">Text size</div>
          <div class="reader-menu__choices" role="group" aria-label="Text size">
            <button
              v-for="option in fontSizes"
              :key="option.value"
              type="button"
              class="reader-menu__choice"
              :class="{ 'is-active': readerPrefs.fontSize === option.value }"
              :aria-pressed="readerPrefs.fontSize === option.value ? 'true' : 'false'"
              @click="setPref('fontSize', option.value)"
            >{{ option.label }}</button>
          </div>
        </section>

        <section class="reader-menu__section">
          <div class="reader-menu__label">Line spacing</div>
          <div class="reader-menu__choices" role="group" aria-label="Line spacing">
            <button
              v-for="option in lineHeights"
              :key="option.value"
              type="button"
              class="reader-menu__choice"
              :class="{ 'is-active': readerPrefs.lineHeight === option.value }"
              :aria-pressed="readerPrefs.lineHeight === option.value ? 'true' : 'false'"
              @click="setPref('lineHeight', option.value)"
            >{{ option.label }}</button>
          </div>
        </section>

        <section class="reader-menu__section">
          <div class="reader-menu__label">Reading width</div>
          <div class="reader-menu__choices" role="group" aria-label="Reading width">
            <button
              v-for="option in measures"
              :key="option.value"
              type="button"
              class="reader-menu__choice"
              :class="{ 'is-active': readerPrefs.measure === option.value }"
              :aria-pressed="readerPrefs.measure === option.value ? 'true' : 'false'"
              :disabled="isMobile"
              @click="setPref('measure', option.value)"
            >{{ option.label }}</button>
          </div>
          <p v-if="isMobile" class="reader-menu__hint">Width follows the screen on phones.</p>
        </section>

        <section class="reader-menu__section reader-menu__listen">
          <div class="reader-menu__label">Listen</div>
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
            <div class="reader-menu__rates" role="group" aria-label="Speech speed">
              <button
                v-for="option in speechRates"
                :key="option.value"
                type="button"
                class="reader-menu__choice reader-menu__choice--small"
                :class="{ 'is-active': readerPrefs.speechRate === option.value }"
                :aria-pressed="readerPrefs.speechRate === option.value ? 'true' : 'false'"
                @click="setPref('speechRate', option.value)"
              >{{ option.label }}</button>
            </div>
          </div>
          <p v-if="speechStatus" class="reader-menu__status" :class="{ 'reader-menu__status--error': speechState === 'error' || speechState === 'unavailable' }" role="status">
            {{ speechStatus }}
          </p>
          <q-btn
            v-if="speechState === 'unavailable'"
            flat
            dense
            no-caps
            label="Check again"
            @click="retryVoices"
          />
          <p v-if="!text" class="reader-menu__hint">There is no text to read yet.</p>
          <p v-else-if="speechState === 'idle'" class="reader-menu__hint">
            Uses the voice installed in your browser or system.
          </p>
          <p v-if="speechState === 'speaking'" class="reader-menu__hint">
            If you hear nothing, check your system voice and volume.
          </p>
        </section>

        <section v-if="highlightItems.length" class="reader-menu__section reader-menu__highlights">
          <div class="reader-menu__label">
            Highlights
            <span class="reader-menu__count">{{ highlightItems.length }}</span>
          </div>
          <ul class="reader-menu__highlight-list">
            <li v-for="item in highlightItems" :key="item.id" class="reader-menu__highlight">
              <button type="button" class="reader-menu__highlight-text" @click="showHighlight(item.id)">
                “{{ snippet(item.text) }}”
              </button>
              <q-btn
                flat
                dense
                round
                size="sm"
                icon="delete_outline"
                aria-label="Remove highlight"
                title="Remove highlight"
                @click="removeHighlight(item.id)"
              />
            </li>
          </ul>
        </section>

        <div class="reader-menu__foot">
          <q-btn flat dense no-caps label="Reset reading settings" @click="reset" />
        </div>
      </q-card>
    </q-menu>
  </q-btn>
</template>

<script>
import {
  FONT_SIZE_OPTIONS,
  LINE_HEIGHT_OPTIONS,
  MEASURE_OPTIONS,
  SPEECH_RATE_OPTIONS,
  readerPrefs,
  resetReaderPrefs,
  setReaderPref
} from 'src/services/readerPrefs'
import {
  highlightScope,
  highlightState,
  removeHighlight,
  setHighlightScope
} from 'src/services/highlights'
import {
  selectSpeechVoice,
  speechChunks,
  speechUnavailableReason
} from 'src/utils/speech'

export default {
  name: 'ReaderTools',
  props: {
    postKey: { type: String, default: '' },
    text: { type: String, default: '' }
  },
  emits: ['highlights-changed', 'show-highlight'],
  data () {
    return {
      fontSizes: FONT_SIZE_OPTIONS,
      lineHeights: LINE_HEIGHT_OPTIONS,
      measures: MEASURE_OPTIONS,
      speechRates: SPEECH_RATE_OPTIONS,
      readerPrefs,
      speechSupported: typeof window !== 'undefined' &&
        typeof window.speechSynthesis !== 'undefined' &&
        typeof window.SpeechSynthesisUtterance !== 'undefined',
      speechState: 'idle',
      speechError: '',
      voices: [],
      utterance: null,
      chunks: [],
      chunkIndex: 0,
      voiceTimer: null,
      startTimer: null,
      speakTimer: null
    }
  },
  computed: {
    isMobile () {
      return this.$q.screen.lt.sm
    },
    highlightItems () {
      if (highlightState.scope !== highlightScope(this.postKey)) return []
      return highlightState.items
    },
    speaking () {
      return this.speechState === 'speaking'
    },
    unavailableReason () {
      return speechUnavailableReason(this.speechSupported, this.voices)
    },
    speechIcon () {
      if (this.speechState === 'unavailable') return 'volume_off'
      return this.speaking ? 'stop' : 'play_arrow'
    },
    speechLabel () {
      if (this.speechState === 'unavailable') return 'Speech unavailable'
      if (this.speaking) return 'Stop listening'
      if (this.speechState === 'loading') return 'Preparing voice…'
      return 'Listen to this post'
    },
    listenDisabled () {
      return !this.text || !this.speechSupported ||
        this.speechState === 'loading' || this.speechState === 'unavailable'
    },
    speechStatus () {
      if (this.speechState === 'unavailable') return this.unavailableReason
      if (this.speechState === 'loading') return 'Preparing the voice…'
      if (this.speechState === 'speaking') return 'Reading aloud'
      if (this.speechState === 'error') return this.speechError
      return ''
    }
  },
  watch: {
    postKey () {
      setHighlightScope(this.postKey)
      this.stopSpeech()
    },
    text () {
      if (this.speechState !== 'idle') this.stopSpeech()
    }
  },
  created () {
    setHighlightScope(this.postKey)
    this.voicesHandler = () => {
      const voices = window.speechSynthesis.getVoices()
      if (!voices.length) return
      this.voices = voices
      if (this.speechState === 'loading' || this.speechState === 'unavailable') {
        this.speechState = 'idle'
        this.speechError = ''
      }
    }
    if (this.speechSupported) {
      window.speechSynthesis.addEventListener?.('voiceschanged', this.voicesHandler)
      this.initVoices()
    } else {
      this.speechState = 'unavailable'
    }
  },
  beforeUnmount () {
    this.stopSpeech()
    if (this.speechSupported) {
      window.speechSynthesis.removeEventListener?.('voiceschanged', this.voicesHandler)
    }
    clearTimeout(this.voiceTimer)
  },
  methods: {
    setPref (key, value) {
      setReaderPref(key, value)
    },
    reset () {
      resetReaderPrefs()
    },
    snippet (text) {
      const clean = String(text || '').replace(/\s+/g, ' ').trim()
      return clean.length > 90 ? clean.slice(0, 87).trimEnd() + '…' : clean
    },
    initVoices () {
      if (!this.speechSupported) {
        this.speechState = 'unavailable'
        return
      }
      this.voices = window.speechSynthesis.getVoices()
      if (this.voices.length) {
        this.speechState = 'idle'
        this.speechError = ''
        return
      }
      this.speechState = 'loading'
      this.speechError = ''
      clearTimeout(this.voiceTimer)
      this.voiceTimer = setTimeout(() => {
        this.voices = window.speechSynthesis.getVoices()
        if (this.voices.length) {
          this.speechState = 'idle'
          return
        }
        if (this.speechState !== 'speaking') {
          this.speechState = 'unavailable'
          this.speechError = speechUnavailableReason(this.speechSupported, this.voices)
        }
      }, 1800)
    },
    retryVoices () {
      this.initVoices()
      this.$q.notify({ type: 'info', message: 'Checking for a speech voice…', timeout: 1800 })
    },
    clearSpeechTimers () {
      if (this.voiceTimer) {
        clearTimeout(this.voiceTimer)
        this.voiceTimer = null
      }
      if (this.startTimer) {
        clearTimeout(this.startTimer)
        this.startTimer = null
      }
      if (this.speakTimer) {
        clearTimeout(this.speakTimer)
        this.speakTimer = null
      }
    },
    toggleSpeech () {
      if (this.speaking) {
        this.stopSpeech()
        return
      }
      if (!this.text) return
      if (!this.speechSupported) {
        this.speechState = 'unavailable'
        this.speechError = speechUnavailableReason(false, this.voices)
        return
      }
      if (!this.voices.length) {
        this.initVoices()
        this.$q.notify({
          type: 'negative',
          message: this.unavailableReason || 'No speech voice is available.',
          timeout: 6000
        })
        return
      }
      const chunks = speechChunks(this.text)
      if (!chunks.length) return
      this.clearSpeechTimers()
      window.speechSynthesis.cancel()
      this.chunks = chunks
      this.chunkIndex = 0
      this.speechState = 'loading'
      this.speechError = ''
      this.$nextTick(() => this.speakNext())
    },
    speakNext () {
      if (this.speechState !== 'loading' && this.speechState !== 'speaking') return
      if (this.chunkIndex >= this.chunks.length) {
        this.speechState = 'idle'
        this.utterance = null
        return
      }
      const lang = (typeof document !== 'undefined' && document.documentElement.lang) || 'en'
      const utterance = new window.SpeechSynthesisUtterance(this.chunks[this.chunkIndex])
      utterance.rate = Number(readerPrefs.speechRate) || 1
      utterance.lang = lang
      const voice = selectSpeechVoice(this.voices, lang)
      if (voice) utterance.voice = voice
      utterance.onstart = () => {
        if (this.speechState !== 'loading' && this.speechState !== 'speaking') return
        if (this.startTimer) {
          clearTimeout(this.startTimer)
          this.startTimer = null
        }
        this.speechState = 'speaking'
      }
      utterance.onend = () => {
        if (this.startTimer) {
          clearTimeout(this.startTimer)
          this.startTimer = null
        }
        if (this.speechState !== 'speaking') return
        this.chunkIndex += 1
        this.speakNext()
      }
      utterance.onerror = event => {
        if (this.startTimer) {
          clearTimeout(this.startTimer)
          this.startTimer = null
        }
        if (this.speechState === 'idle') return
        this.speechState = 'error'
        this.utterance = null
        this.speechError = event?.error === 'not-allowed'
          ? 'The browser blocked speech. Allow audio for this site and try again.'
          : 'The browser could not play the speech voice. Check your system voice and volume.'
      }
      this.utterance = utterance
      this.startTimer = setTimeout(() => {
        this.startTimer = null
        if (this.speechState !== 'loading') return
        window.speechSynthesis.cancel()
        this.speechState = 'error'
        this.utterance = null
        this.speechError = 'The browser did not start the voice. Check that a system voice is installed and the tab is not muted.'
      }, 2500)
      try {
        // Chrome can ignore a speak() issued in the same task as cancel().
        window.speechSynthesis.cancel()
        window.speechSynthesis.resume?.()
        this.speakTimer = setTimeout(() => {
          this.speakTimer = null
          if (this.speechState !== 'loading' || this.utterance !== utterance) return
          try {
            window.speechSynthesis.speak(utterance)
          } catch {
            this.speechState = 'error'
            this.utterance = null
            this.speechError = 'The browser could not start speech synthesis.'
          }
        }, 60)
      } catch {
        this.speechState = 'error'
        this.utterance = null
        this.speechError = 'The browser could not start speech synthesis.'
      }
    },
    stopSpeech () {
      this.clearSpeechTimers()
      if (this.speechSupported) window.speechSynthesis.cancel()
      this.speechState = this.voices.length || !this.speechSupported ? 'idle' : 'unavailable'
      if (!this.speechSupported) this.speechState = 'unavailable'
      this.utterance = null
      this.chunks = []
      this.chunkIndex = 0
    },
    removeHighlight (id) {
      if (!removeHighlight(this.postKey, id)) return
      this.$emit('highlights-changed')
    },
    showHighlight (id) {
      this.$emit('show-highlight', id)
    }
  }
}
</script>

<style scoped>
.reader-tools__trigger.q-btn {
  min-height: 30px;
  padding: 0 8px;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.reader-tools__trigger.q-btn:hover {
  background: color-mix(in srgb, var(--c-link) 9%, transparent);
  color: var(--c-link-hover);
}

.reader-menu {
  width: min(330px, 92vw);
  max-height: min(70vh, 560px);
  overflow-y: auto;
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
  color: var(--c-text);
}

.reader-menu__head {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--border-subtle);
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.reader-menu__section {
  padding: var(--space-2) 0;
  border-bottom: 1px solid color-mix(in srgb, var(--c-text) 6%, transparent);
}

.reader-menu__label {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-bottom: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.reader-menu__count {
  padding: 0 0.3rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
  color: var(--c-text-muted);
  letter-spacing: 0;
}

.reader-menu__choices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.reader-menu__choice {
  padding: 0.2rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-muted);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
}

.reader-menu__choice:hover,
.reader-menu__choice:focus-visible {
  border-color: color-mix(in srgb, var(--c-link) 34%, transparent);
  color: var(--c-link-hover);
}

.reader-menu__choice.is-active {
  border-color: color-mix(in srgb, var(--c-link) 42%, transparent);
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-link-hover);
}

.reader-menu__choice:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.reader-menu__choice--small {
  padding: 0.12rem 0.3rem;
}

.reader-menu__listen-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.reader-menu__listen-btn.q-btn {
  flex: 1 1 170px;
}

.reader-menu__rates {
  display: flex;
  gap: 0.2rem;
}

.reader-menu__hint,
.reader-menu__status {
  margin: 0.3rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.reader-menu__status--error {
  color: var(--c-warning);
}

.reader-menu__status:empty {
  display: none;
}

.reader-menu__highlights {
  border-bottom: 0;
}

.reader-menu__highlight-list {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  max-height: 150px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.reader-menu__highlight {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.reader-menu__highlight-text {
  flex: 1;
  min-width: 0;
  padding: 0.25rem 0.4rem;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-text-muted);
  font: inherit;
  font-size: var(--fs-2xs);
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
}

.reader-menu__highlight-text:hover,
.reader-menu__highlight-text:focus-visible {
  border-color: color-mix(in srgb, var(--c-warning) 30%, transparent);
  color: var(--c-text);
}

.reader-menu__foot {
  display: flex;
  justify-content: flex-end;
  padding-top: var(--space-2);
}
</style>
