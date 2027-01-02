<template>
  <q-btn
    class="reader-tools__trigger"
    flat
    dense
    no-caps
    icon="format_size"
    :aria-label="$t('readerTools.settingsAria')"
    :title="$t('readerTools.settingsAria')"
  >
    <span class="reader-tools__label gt-xs">{{ $t('readerTools.title') }}</span>
    <q-menu anchor="bottom right" self="top right" :offset="[0, 6]">
      <q-card class="reader-menu">
        <div class="reader-menu__head">
          <q-icon name="format_size" size="18px" aria-hidden="true" />
          <span>{{ $t('readerTools.title') }}</span>
        </div>

        <section class="reader-menu__section">
          <div class="reader-menu__label">{{ $t('readerTools.textSize') }}</div>
          <div class="reader-menu__choices" role="group" :aria-label="$t('readerTools.textSize')">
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
          <div class="reader-menu__label">{{ $t('readerTools.lineSpacing') }}</div>
          <div class="reader-menu__choices" role="group" :aria-label="$t('readerTools.lineSpacing')">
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
          <div class="reader-menu__label">{{ $t('readerTools.readingWidth') }}</div>
          <div class="reader-menu__choices" role="group" :aria-label="$t('readerTools.readingWidth')">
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
          <p v-if="isMobile" class="reader-menu__hint">{{ $t('readerTools.widthMobileHint') }}</p>
        </section>

        <reader-listen :text="text" :post-key="postKey" :language="language" />

        <section v-if="highlightItems.length" class="reader-menu__section reader-menu__highlights">
          <div class="reader-menu__label">
            {{ $t('readerTools.highlights') }}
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
                :aria-label="$t('readerTools.removeHighlight')"
                :title="$t('readerTools.removeHighlight')"
                @click="removeHighlight(item.id)"
              />
            </li>
          </ul>
        </section>

        <div class="reader-menu__foot">
          <q-btn flat dense no-caps :label="$t('readerTools.resetSettings')" @click="reset" />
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
import { defineAsyncComponent } from 'vue'
import { stopActiveTts } from 'src/services/tts/runtime'

const ReaderListen = defineAsyncComponent(() => import('components/tts/ReaderListen.vue'))

export default {
  name: 'ReaderTools',
  components: { ReaderListen },
  props: {
    postKey: { type: String, default: '' },
    text: { type: String, default: '' },
    language: { type: String, default: '' }
  },
  emits: ['highlights-changed', 'show-highlight'],
  data () {
    return {
      fontSizes: FONT_SIZE_OPTIONS,
      lineHeights: LINE_HEIGHT_OPTIONS,
      measures: MEASURE_OPTIONS,
      speechRates: SPEECH_RATE_OPTIONS,
      readerPrefs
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
  },
  watch: {
    postKey () {
      setHighlightScope(this.postKey)
    }
  },
  created () {
    setHighlightScope(this.postKey)
  },
  beforeUnmount () {
    stopActiveTts()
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
  width: min(360px, 94vw);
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
