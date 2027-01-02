<template>
  <transition name="dictation-panel">
    <section
      v-if="visible"
      class="dictation-panel"
      role="region"
      :aria-label="$t('dictationPanel.regionAria')"
      aria-live="polite"
      :aria-keyshortcuts="'Control+Shift+D Meta+Shift+D'"
    >
      <header class="dictation-panel__head">
        <span class="dictation-panel__pulse" :class="'is-' + dictationState.status" aria-hidden="true"></span>
        <div class="dictation-panel__heading">
          <span class="dictation-panel__eyebrow">{{ $t('dictationPanel.eyebrow') }}</span>
          <span class="dictation-panel__title">{{ statusText }}</span>
        </div>
        <span class="dictation-panel__meta">{{ clock }} · {{ $t('dictationPanel.wordCount', { count: wordCount }) }}</span>
        <q-btn
          flat
          dense
          round
          size="sm"
          icon="close"
          :aria-label="$t('dictationPanel.stopDictation')"
          :title="$t('dictationPanel.stopTitle')"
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
        <span v-if="liveActive" class="dictation-panel__live-badge">{{ $t('dictationPanel.liveBadge') }}</span>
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
          :label="$t('common.retry')"
          @click="retry"
        />
        <template v-else>
          <q-btn
            flat
            dense
            no-caps
            :icon="paused ? 'mic' : 'pause'"
            :label="paused ? $t('dictationPanel.resume') : $t('dictationPanel.pause')"
            :disable="dictationState.status === 'requesting'"
            @click="togglePause"
          />
          <q-btn flat dense no-caps icon="content_copy" :label="$t('dictationPanel.copy')" :disable="!dictationState.transcript" @click="copy" />
          <q-btn flat dense no-caps color="negative" icon="stop" :label="$t('dictationPanel.stop')" @click="stop" />
        </template>
      </div>

      <p class="dictation-panel__foot">
        <kbd>{{ shortcutLabel }}</kbd> {{ $t('dictationPanel.footStartStop') }} · <kbd>Esc</kbd> {{ $t('dictationPanel.footStop') }} · {{ $t('dictationPanel.footInsertHint') }}
      </p>
    </section>
  </transition>
</template>

<script>
import { t } from 'src/i18n'
import { dictationController, dictationState } from 'src/services/dictation/controller'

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
        return t('dictationPanel.statusLoadingModel')
      }
      switch (dictationState.status) {
        case 'requesting': return t('dictationPanel.statusRequesting')
        case 'listening': return t('dictationPanel.statusListening')
        case 'transcribing': return t('dictationPanel.statusTranscribing')
        case 'paused': return t('dictationPanel.statusPaused')
        case 'error': return t('dictationPanel.statusStopped')
        default: return t('dictationPanel.statusReady')
      }
    },
    caption () {
      if (dictationState.error) return ''
      if (dictationState.modelLoading) return t('dictationPanel.captionModelLoading')
      if (this.liveActive) return t('dictationPanel.captionLive')
      if (dictationState.status === 'transcribing') return t('dictationPanel.captionTranscribing')
      if (this.paused) return t('dictationPanel.captionPaused')
      if (dictationState.transcript) return t('dictationPanel.captionFinal')
      return t('dictationPanel.captionIdle')
    },
    hint () {
      if (dictationState.modelLoading) return t('dictationPanel.hintLoading')
      if (this.paused) return t('dictationPanel.hintPaused')
      return t('dictationPanel.hintIdle')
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
      const text = [finalized, live].filter(Boolean).join(' ')
      return text ? text.split(/\s+/).length : 0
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
        this.notify(error?.message || t('dictationPanel.couldNotStart'), 'negative')
      }
    },
    async togglePause () {
      try {
        if (this.paused) await dictationController.resume()
        else await dictationController.pause()
      } catch (error) {
        this.notify(error?.message || t('dictationPanel.couldNotResume'), 'negative')
      }
    },
    async retry () {
      try {
        dictationState.panelOpen = true
        const result = await dictationController.startSession()
        if (result?.needsDownload) dictationController.requestDownload()
      } catch (error) {
        this.notify(error?.message || t('dictationPanel.couldNotStart'), 'negative')
      }
    },
    stop () {
      dictationController.stop()
    },
    async copy () {
      const text = String(dictationState.transcript || '').trim()
      if (!text) return
      try {
        await navigator.clipboard.writeText(text)
        this.notify(t('dictationPanel.copied'), 'positive')
      } catch {
        this.notify(t('dictationPanel.copyFailed'), 'negative')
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
