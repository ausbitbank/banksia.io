<template>
  <teleport to="body">
    <div v-if="active" class="reader-playback" role="region" :aria-label="$t('readerPlaybackBar.regionAria')">
      <span class="reader-playback__state" role="status" aria-live="polite">{{ statusLabel }}</span>
      <q-btn
        v-if="showResume"
        class="reader-playback__btn"
        flat
        dense
        no-caps
        icon="my_location"
        :label="$t('readerPlaybackBar.resumeFollow')"
        @click="resume"
      />
      <q-btn
        class="reader-playback__btn"
        unelevated
        dense
        no-caps
        color="negative"
        icon="stop"
        :label="$t('readerPlaybackBar.stop')"
        :aria-label="$t('readerPlaybackBar.stopAria')"
        @click="stop"
      />
    </div>
  </teleport>
</template>

<script>
import { t } from 'src/i18n'
import { readerPrefs } from 'src/services/readerPrefs'
import { speechReader } from 'src/services/tts/reading'
import {
  pauseTtsFollow,
  resumeTtsFollow,
  stopActiveTts,
  ttsPlaybackState
} from 'src/services/tts/runtime'

const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'])

export default {
  name: 'ReaderPlaybackBar',
  data () {
    return {
      readerPrefs,
      ttsPlaybackState
    }
  },
  computed: {
    active () {
      return this.ttsPlaybackState.status === 'preparing' || this.ttsPlaybackState.status === 'speaking'
    },
    statusLabel () {
      return this.ttsPlaybackState.status === 'preparing' ? t('readerPlaybackBar.preparing') : t('readerPlaybackBar.readingAloud')
    },
    showResume () {
      return this.active && this.readerPrefs.ttsFollow && this.ttsPlaybackState.followPaused
    }
  },
  watch: {
    active (value) {
      if (!value) resumeTtsFollow()
    }
  },
  mounted () {
    window.addEventListener('keydown', this.onKeydown)
    window.addEventListener('wheel', this.onUserScroll, { passive: true })
    window.addEventListener('touchmove', this.onUserScroll, { passive: true })
    window.addEventListener('scroll', this.onUserScroll, { passive: true })
  },
  beforeUnmount () {
    window.removeEventListener('keydown', this.onKeydown)
    window.removeEventListener('wheel', this.onUserScroll)
    window.removeEventListener('touchmove', this.onUserScroll)
    window.removeEventListener('scroll', this.onUserScroll)
  },
  methods: {
    stop () {
      stopActiveTts()
      speechReader.clear()
    },
    resume () {
      resumeTtsFollow()
    },
    onKeydown (event) {
      if (!this.active) return
      if (event.key === 'Escape') {
        event.preventDefault()
        this.stop()
        return
      }
      if (this.readerPrefs.ttsFollow && SCROLL_KEYS.has(event.key)) pauseTtsFollow()
    },
    onUserScroll (event) {
      if (!this.active || !this.readerPrefs.ttsFollow) return
      if (event?.type === 'scroll' && speechReader.isAutoScrolling()) return
      pauseTtsFollow()
    }
  }
}
</script>

<style scoped>
.reader-playback {
  position: fixed;
  left: 50%;
  bottom: calc(14px + env(safe-area-inset-bottom, 0px));
  z-index: 2800;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100vw - 24px);
  padding: 6px 8px 6px 14px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--c-surface-1);
  box-shadow: var(--shadow-pop);
  color: var(--c-text);
  font-size: var(--fs-xs);
  transform: translateX(-50%);
}

.reader-playback__state {
  color: var(--c-text-muted);
  font-weight: 600;
  white-space: nowrap;
}

.reader-playback__btn.q-btn {
  min-height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

:global(body:has(.analytics-consent)) .reader-playback {
  bottom: calc(124px + env(safe-area-inset-bottom, 0px));
}

@media (max-width: 599px) {
  .reader-playback {
    right: 12px;
    left: 12px;
    justify-content: space-between;
    max-width: none;
    transform: none;
  }

  .reader-playback__state {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
