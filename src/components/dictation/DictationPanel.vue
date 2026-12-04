<template>
  <transition name="dictation-panel">
    <section
      v-if="visible"
      class="dictation-panel"
      role="region"
      aria-label="Dictation"
      aria-live="polite"
      :aria-keyshortcuts="'Control+Shift+D Meta+Shift+D'"
    >
      <header class="dictation-panel__head">
        <span class="dictation-panel__pulse" :class="'is-' + dictationState.status" aria-hidden="true"></span>
        <div class="dictation-panel__heading">
          <span class="dictation-panel__eyebrow">{{ modelLabel }} · {{ languageLabel }} · local</span>
          <span class="dictation-panel__title">{{ statusText }}</span>
        </div>
        <span class="dictation-panel__meta">{{ clock }} · {{ wordCount }} {{ wordCount === 1 ? 'word' : 'words' }}</span>
        <q-btn
          flat
          dense
          round
          size="sm"
          icon="close"
          aria-label="Stop dictation"
          title="Stop dictation (Esc)"
          @click="stop"
        />
      </header>

      <div class="dictation-panel__meter" aria-hidden="true">
        <span
          v-for="bar in bars"
          :key="bar"
          class="dictation-panel__bar"
          :style="{ transform: 'scaleY(' + levelFor(bar) + ')', opacity: 0.25 + dictationState.level * 0.75 }"
        ></span>
      </div>

      <p v-if="dictationState.error" class="dictation-panel__error" role="alert">
        {{ dictationState.error }}
      </p>

      <div v-else class="dictation-panel__live" :class="{ 'is-active': liveActive }">
        <template v-if="liveText">
          <p class="dictation-panel__live-text">
            {{ liveText }}<span v-if="liveActive" class="dictation-panel__caret" aria-hidden="true"></span>
          </p>
        </template>
        <p v-else-if="latestFinal" class="dictation-panel__live-text is-final">{{ latestFinal }}</p>
        <p v-else class="dictation-panel__hint">{{ hint }}</p>
      </div>
      <p class="dictation-panel__caption">
        <span v-if="liveActive" class="dictation-panel__live-badge">LIVE</span>
        {{ caption }}
      </p>

      <div class="dictation-panel__actions">
        <q-btn
          v-if="dictationState.status === 'error'"
          unelevated
          dense
          no-caps
          color="primary"
          icon="refresh"
          label="Try again"
          @click="retry"
        />
        <template v-else>
          <q-btn
            flat
            dense
            no-caps
            :icon="paused ? 'mic' : 'pause'"
            :label="paused ? 'Resume' : 'Pause'"
            :disable="dictationState.status === 'requesting'"
            @click="togglePause"
          />
          <q-btn flat dense no-caps icon="content_copy" label="Copy" :disable="!dictationState.transcript" @click="copy" />
          <q-btn flat dense no-caps color="negative" icon="stop" label="Stop" @click="stop" />
        </template>
      </div>

      <p class="dictation-panel__foot">
        <kbd>{{ shortcutLabel }}</kbd> start/stop · <kbd>Esc</kbd> stop · text is inserted when you pause.
      </p>

      <label class="dictation-panel__language-row">
        <span>Language</span>
        <select
          class="dictation-panel__language"
          :value="dictationState.language"
          aria-label="Dictation language"
          @change="changeLanguage"
        >
          <option v-for="language in languages" :key="language.value" :value="language.value">{{ language.label }}</option>
        </select>
      </label>
    </section>
  </transition>
</template>

<script>
import { dictationController, dictationState } from 'src/services/dictation/controller'
import { DICTATION_LANGUAGES, dictationLanguageLabel } from 'src/services/dictation/languages'
import { DICTATION_MODEL } from 'src/services/dictation/modelManifests'
import { countTranscriptWords } from 'src/services/dictation/cleanup'

const BARS = 28

export default {
  name: 'DictationPanel',
  data () {
    return {
      dictationState,
      bars: Array.from({ length: BARS }, (_, index) => index)
    }
  },
  computed: {
    visible () {
      return dictationState.panelOpen || dictationState.status === 'error'
    },
    paused () {
      return dictationState.status === 'paused'
    },
    modelLabel () {
      return DICTATION_MODEL.label
    },
    languageLabel () {
      return dictationLanguageLabel(dictationState.language)
    },
    languages () {
      return DICTATION_LANGUAGES
    },
    liveActive () {
      return Boolean(dictationState.liveActive)
    },
    liveText () {
      return String(dictationState.liveText || '')
    },
    latestFinal () {
      const segments = dictationState.segments || []
      return segments.length ? segments[segments.length - 1] : ''
    },
    statusText () {
      if (dictationState.modelLoading && dictationState.status !== 'error' && dictationState.status !== 'paused') {
        return 'Loading the speech model…'
      }
      switch (dictationState.status) {
        case 'requesting': return 'Waiting for the microphone…'
        case 'listening': return 'Listening live'
        case 'transcribing': return 'Finishing that phrase…'
        case 'paused': return 'Paused'
        case 'error': return 'Dictation stopped'
        default: return 'Ready'
      }
    },
    caption () {
      if (dictationState.error) return ''
      if (dictationState.modelLoading) return 'One-time load · the model runs in this tab'
      if (this.liveActive) return 'Previewing as you speak · inserted when you pause'
      if (dictationState.status === 'transcribing') return 'Final text appears at your cursor'
      if (this.paused) return 'Microphone off · session and text kept'
      if (dictationState.transcript) return 'Final text inserted at your cursor'
      return 'Speak naturally; short pauses never end the session'
    },
    hint () {
      if (dictationState.modelLoading) return 'Loading the speech model — the first load can take a few seconds.'
      if (this.paused) return 'Resume when you are ready.'
      return 'Start speaking — your words appear here live.'
    },
    clock () {
      const total = Math.max(0, Math.floor(Number(dictationState.elapsedMs) / 1000))
      const minutes = String(Math.floor(total / 60)).padStart(2, '0')
      const seconds = String(total % 60).padStart(2, '0')
      return minutes + ':' + seconds
    },
    wordCount () {
      const finalized = String(dictationState.transcript || '').trim()
      const live = String(dictationState.liveText || '').trim()
      return countTranscriptWords([finalized, live].filter(Boolean).join(' '))
    },
    shortcutLabel () {
      const mac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '')
      return mac ? '⌘⇧D' : 'Ctrl+Shift+D'
    }
  },
  mounted () {
    window.addEventListener('keydown', this.onKeydown)
  },
  beforeUnmount () {
    window.removeEventListener('keydown', this.onKeydown)
  },
  methods: {
    levelFor (index) {
      if (dictationState.status !== 'listening') return 0.12
      const distance = Math.abs(index - BARS / 2) / (BARS / 2)
      const wave = 0.35 + (1 - distance) * 0.65
      const energy = 0.12 + dictationState.level * 0.88
      return Math.max(0.08, Math.min(1, wave * energy))
    },
    onKeydown (event) {
      if (event.defaultPrevented) return
      const mod = event.ctrlKey || event.metaKey
      if (mod && event.shiftKey && String(event.key).toLowerCase() === 'd') {
        event.preventDefault()
        this.toggleSession()
        return
      }
      if (event.key === 'Escape' && this.visible && !document.querySelector('.q-dialog')) {
        event.preventDefault()
        this.stop()
      }
    },
    async toggleSession () {
      if (dictationController.active) {
        dictationController.stop()
        return
      }
      try {
        const result = await dictationController.startSession()
        if (result?.needsDownload) dictationController.requestDownload()
      } catch (error) {
        this.notify(error?.message || 'Dictation could not start.', 'negative')
      }
    },
    async togglePause () {
      try {
        if (this.paused) await dictationController.resume()
        else await dictationController.pause()
      } catch (error) {
        this.notify(error?.message || 'Dictation could not resume.', 'negative')
      }
    },
    async retry () {
      try {
        dictationState.panelOpen = true
        const result = await dictationController.startSession()
        if (result?.needsDownload) dictationController.requestDownload()
      } catch (error) {
        this.notify(error?.message || 'Dictation could not start.', 'negative')
      }
    },
    stop () {
      dictationController.stop()
    },
    changeLanguage (event) {
      dictationController.setLanguage(event?.target?.value)
    },
    async copy () {
      const text = String(dictationState.transcript || '').trim()
      if (!text) return
      try {
        await navigator.clipboard.writeText(text)
        this.notify('Dictation copied.', 'positive')
      } catch {
        this.notify('Could not copy the dictation.', 'negative')
      }
    },
    notify (message, type) {
      this.$q?.notify?.({ message, type, position: 'top', timeout: 4000 })
    }
  }
}
</script>

<style scoped>
.dictation-panel {
  width: 100%;
  margin: 0 0 var(--space-3);
  padding: var(--space-3);
  border: 1px solid color-mix(in srgb, var(--c-link) 24%, var(--border-subtle));
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-surface-1) 96%, transparent);
  box-shadow: var(--c-shadow-pop);
  color: var(--c-text);
}

.dictation-panel__head {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.dictation-panel__pulse {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--c-text-subtle);
}

.dictation-panel__pulse.is-listening {
  background: var(--c-negative);
  box-shadow: 0 0 0 0 color-mix(in srgb, var(--c-negative) 55%, transparent);
  animation: dictation-pulse 1.6s ease-out infinite;
}

.dictation-panel__pulse.is-transcribing,
.dictation-panel__pulse.is-requesting {
  background: var(--c-warning);
  animation: dictation-blink 1s ease-in-out infinite;
}

.dictation-panel__pulse.is-paused,
.dictation-panel__pulse.is-idle {
  background: var(--c-text-faint);
}

.dictation-panel__pulse.is-error {
  background: var(--c-negative);
}

.dictation-panel__heading {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dictation-panel__eyebrow {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.dictation-panel__title {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dictation-panel__meta {
  margin-left: auto;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dictation-panel__meter {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 26px;
  margin: var(--space-2) 0;
}

.dictation-panel__bar {
  flex: 1;
  height: 100%;
  min-width: 2px;
  border-radius: 2px;
  background: var(--c-link);
  transform-origin: center;
  transition: transform 90ms linear, opacity 120ms linear;
}

.dictation-panel__live {
  min-height: 3.6rem;
  padding: var(--space-2);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.dictation-panel__live.is-active {
  border-color: color-mix(in srgb, var(--c-link) 28%, transparent);
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
}

.dictation-panel__live-text {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.dictation-panel__live-text.is-final {
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.dictation-panel__caret {
  display: inline-block;
  width: 2px;
  height: 1.05em;
  margin-left: 2px;
  vertical-align: text-bottom;
  background: var(--c-link);
  animation: dictation-caret 1s steps(2, start) infinite;
}

.dictation-panel__hint,
.dictation-panel__error {
  margin: 0;
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.dictation-panel__hint {
  color: var(--c-text-muted);
}

.dictation-panel__error {
  color: var(--c-negative);
}

.dictation-panel__caption {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 1.2em;
  margin: var(--space-1) 0 var(--space-2);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.dictation-panel__live-badge {
  padding: 0.05rem 0.3rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--c-negative) 18%, transparent);
  color: var(--c-negative);
  font-weight: 700;
  letter-spacing: 0.08em;
}

.dictation-panel__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  align-items: center;
}

.dictation-panel__foot {
  margin: var(--space-2) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.dictation-panel__foot kbd {
  padding: 0.05rem 0.25rem;
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
  font: inherit;
}

.dictation-panel__language-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: var(--space-1);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.dictation-panel__language {
  flex: 1;
  min-width: 0;
  padding: 0.2rem 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  background: var(--c-surface-1);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-2xs);
}

@keyframes dictation-pulse {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--c-negative) 55%, transparent); }
  70% { box-shadow: 0 0 0 8px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
}

@keyframes dictation-blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

@keyframes dictation-caret {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}

.dictation-panel-enter-active,
.dictation-panel-leave-active {
  transition: opacity 160ms ease, transform 160ms ease;
}

.dictation-panel-enter-from,
.dictation-panel-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

@media (max-width: 600px) {
  .dictation-panel {
    padding: var(--space-2);
  }

  .dictation-panel__meta {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dictation-panel__pulse.is-listening,
  .dictation-panel__pulse.is-transcribing,
  .dictation-panel__pulse.is-requesting,
  .dictation-panel__caret {
    animation: none;
  }

  .dictation-panel__bar {
    transition: none;
  }
}
</style>
