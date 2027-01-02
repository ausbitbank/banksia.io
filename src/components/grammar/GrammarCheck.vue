<template>
  <div class="grammar-check">
    <q-btn
      flat
      dense
      round
      size="sm"
      icon="spellcheck"
      :aria-label="$t('grammarCheck.title')"
      :title="$t('grammarCheck.titleTooltip')"
      :disable="disabled"
      @click="toggle"
    >
      <q-badge
        v-if="enabled && lints.length"
        floating
        rounded
        color="warning"
        text-color="black"
      >{{ lints.length }}</q-badge>
    </q-btn>

    <q-menu
      v-model="open"
      anchor="bottom right"
      self="top right"
      :offset="[0, 6]"
      class="grammar-menu"
      no-parent-event
    >
      <div class="grammar-panel" role="region" :aria-label="$t('grammarCheck.title')">
        <div class="grammar-panel__head">
          <div>
            <div class="grammar-panel__eyebrow">{{ $t('grammarCheck.eyebrow') }}</div>
            <div class="grammar-panel__title">{{ $t('grammarCheck.locale') }}</div>
          </div>
          <q-btn flat dense round icon="close" :aria-label="$t('grammarCheck.closeAria')" :title="$t('common.close')" @click="open = false" />
        </div>

        <div v-if="status === 'loading'" class="grammar-panel__empty">
          <q-spinner size="16px" />
          <span>{{ $t('grammarCheck.checking') }}</span>
        </div>
        <div v-else-if="status === 'error'" class="grammar-panel__error" role="alert">
          <p>{{ error }}</p>
          <q-btn flat dense no-caps :label="$t('common.retry')" @click="runCheck" />
        </div>
        <div v-else-if="!lints.length" class="grammar-panel__empty">
          <q-icon name="check_circle" size="18px" aria-hidden="true" />
          <span>{{ $t('grammarCheck.noIssues') }}</span>
        </div>
        <ul v-else class="grammar-panel__list">
          <li v-for="(lint, index) in lints" :key="lint.start + '-' + lint.end + '-' + index" class="grammar-panel__item">
            <button type="button" class="grammar-panel__problem" @click="select(lint)">
              <span class="grammar-panel__problem-text">{{ lint.problem }}</span>
              <span class="grammar-panel__message">{{ lint.message }}</span>
            </button>
            <div v-if="lint.suggestions.length" class="grammar-panel__suggestions">
              <q-btn
                v-for="(suggestion, suggestionIndex) in lint.suggestions.slice(0, 3)"
                :key="suggestionIndex"
                flat
                dense
                no-caps
                size="sm"
                color="primary"
                :label="suggestionLabel(suggestion)"
                @click="apply(lint, suggestion)"
              />
            </div>
          </li>
        </ul>

        <div class="grammar-panel__foot">
          <q-btn flat dense no-caps :label="$t('grammarCheck.recheck')" :disable="status === 'loading'" @click="runCheck" />
          <q-btn flat dense no-caps color="negative" :label="$t('grammarCheck.turnOff')" @click="disable" />
        </div>
      </div>
    </q-menu>

    <q-dialog v-model="confirmOpen">
      <q-card class="grammar-consent" role="document" aria-labelledby="grammar-consent-title">
        <q-card-section class="grammar-consent__body">
          <div class="grammar-consent__eyebrow">{{ $t('grammarCheck.localEyebrow') }}</div>
          <h2 id="grammar-consent-title" class="grammar-consent__title">{{ $t('grammarCheck.consentTitle') }}</h2>
          <p class="grammar-consent__copy">
            {{ $t('grammarCheck.consentBody1') }}
          </p>
          <p class="grammar-consent__copy">
            {{ $t('grammarCheck.consentBody2') }}
          </p>
          <div class="grammar-consent__actions">
            <q-btn flat no-caps :label="$t('grammarCheck.notNow')" @click="confirmOpen = false" />
            <q-btn unelevated no-caps color="primary" :label="$t('grammarCheck.enable')" @click="enable" />
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>
  </div>
</template>

<script>
import { t } from 'src/i18n'
import { grammarController } from 'src/services/grammar/controller'

const STORAGE_KEY = 'banksia.grammar.enabled'

export default {
  name: 'GrammarCheck',
  props: {
    text: { type: String, default: '' },
    disabled: { type: Boolean, default: false }
  },
  emits: ['apply', 'select', 'lints'],
  data () {
    return {
      enabled: false,
      open: false,
      confirmOpen: false,
      status: 'idle',
      lints: [],
      error: '',
      timer: null,
      seq: 0
    }
  },
  watch: {
    text () {
      if (!this.enabled || this.disabled) return
      // Do not leave a suggestion clickable against text that has since moved.
      this.lints = []
      this.$emit('lints', [])
      this.status = 'loading'
      this.scheduleCheck()
    },
    disabled (value) {
      this.open = false
      if (value) {
        this.lints = []
        this.$emit('lints', [])
        this.status = 'idle'
      } else if (this.enabled) {
        this.scheduleCheck()
      }
    }
  },
  created () {
    try {
      this.enabled = localStorage.getItem(STORAGE_KEY) === '1'
    } catch {
      this.enabled = false
    }
  },
  mounted () {
    // Coming back from preview remounts the toolbar; refresh the inline
    // highlights without waiting for the next keystroke.
    if (this.enabled && !this.disabled) this.runCheck()
  },
  beforeUnmount () {
    if (this.timer) clearTimeout(this.timer)
    this.seq += 1
    this.$emit('lints', [])
  },
  methods: {
    toggle () {
      if (this.disabled) return
      if (!this.enabled) {
        this.confirmOpen = true
        return
      }
      this.open = !this.open
      if (this.open && this.status === 'idle') this.runCheck()
    },
    enable () {
      this.enabled = true
      this.confirmOpen = false
      this.open = true
      try { localStorage.setItem(STORAGE_KEY, '1') } catch {}
      this.runCheck()
    },
    disable () {
      this.enabled = false
      this.open = false
      this.seq += 1
      if (this.timer) {
        clearTimeout(this.timer)
        this.timer = null
      }
      this.lints = []
      this.$emit('lints', [])
      this.status = 'idle'
      this.error = ''
      try { localStorage.removeItem(STORAGE_KEY) } catch {}
      grammarController.dispose()
    },
    scheduleCheck () {
      if (this.timer) clearTimeout(this.timer)
      this.timer = setTimeout(() => {
        this.timer = null
        this.runCheck()
      }, 700)
    },
    async runCheck () {
      if (!this.enabled || this.disabled) return
      const text = String(this.text || '')
      if (!text.trim()) {
        this.lints = []
        this.$emit('lints', [])
        this.status = 'ready'
        this.error = ''
        return
      }
      const seq = ++this.seq
      this.status = 'loading'
      this.error = ''
      try {
        const lints = await grammarController.check(text)
        if (seq !== this.seq) return
        this.lints = Array.isArray(lints) ? lints : []
        this.$emit('lints', this.lints)
        this.status = 'ready'
      } catch (error) {
        if (seq !== this.seq) return
        this.lints = []
        this.$emit('lints', [])
        this.status = 'error'
        this.error = error?.message || t('grammarCheck.startFailed')
      }
    },
    apply (lint, suggestion) {
      if (!lint || !suggestion) return
      this.$emit('apply', {
        start: lint.start,
        end: lint.end,
        replacement: suggestion.replacement
      })
      this.lints = this.lints.filter(entry => entry !== lint)
      this.$emit('lints', this.lints)
    },
    select (lint) {
      if (!lint) return
      this.$emit('select', { start: lint.start, end: lint.end })
    },
    suggestionLabel (suggestion) {
      const replacement = String(suggestion?.replacement ?? '').trim()
      if (!replacement) return t('grammarCheck.remove')
      const short = replacement.length > 32 ? replacement.slice(0, 31) + '…' : replacement
      return t('grammarCheck.applySuggestion', { suggestion: short })
    }
  }
}
</script>

<style scoped>
.grammar-panel {
  width: min(390px, 92vw);
  max-height: 60vh;
  overflow-y: auto;
  padding: var(--space-3);
  background: var(--c-surface-1);
  color: var(--c-text);
}

.grammar-panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--border-subtle);
}

.grammar-panel__eyebrow {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.grammar-panel__title {
  margin-top: 0.1rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.grammar-panel__empty {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: var(--space-3) 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.grammar-panel__error {
  margin: var(--space-3) 0;
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.grammar-panel__error p {
  margin: 0 0 0.25rem;
}

.grammar-panel__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.grammar-panel__item {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--border-subtle);
}

.grammar-panel__problem {
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.grammar-panel__problem:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 2px;
  border-radius: 4px;
}

.grammar-panel__problem-text {
  color: var(--c-warning);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: underline dotted;
}

.grammar-panel__message {
  display: block;
  margin-top: 0.15rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.grammar-panel__suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.15rem;
  margin-top: 0.25rem;
}

.grammar-panel__foot {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  padding-top: var(--space-2);
}

.grammar-consent {
  width: min(440px, 94vw);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
  color: var(--c-text);
}

.grammar-consent__body {
  padding: var(--space-4);
}

.grammar-consent__eyebrow {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.grammar-consent__title {
  margin: 0.15rem 0 0.5rem;
  font-size: var(--fs-lg);
  font-weight: 600;
}

.grammar-consent__copy {
  margin: 0 0 var(--space-2);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.grammar-consent__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-3);
}
</style>
