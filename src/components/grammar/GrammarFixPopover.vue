<template>
  <teleport to="body">
    <div
      v-if="lint"
      class="grammar-fix"
      role="dialog"
      :aria-label="$t('grammarFixPopover.dialogAria')"
      :style="{ left: left + 'px', top: top + 'px' }"
    >
      <div class="grammar-fix__head">
        <span class="grammar-fix__problem">{{ lint.problem }}</span>
        <q-btn flat dense round size="sm" icon="close" :aria-label="$t('grammarFixPopover.dismissAria')" :title="$t('grammarFixPopover.dismiss')" @click="$emit('dismiss')" />
      </div>
      <p class="grammar-fix__message">{{ lint.message }}</p>
      <div v-if="lint.suggestions && lint.suggestions.length" class="grammar-fix__actions">
        <q-btn
          v-for="(suggestion, index) in lint.suggestions.slice(0, 3)"
          :key="index"
          unelevated
          dense
          no-caps
          color="primary"
          :label="label(suggestion)"
          @click="$emit('apply', suggestion)"
        />
      </div>
      <p v-else class="grammar-fix__empty">{{ $t('grammarFixPopover.empty') }}</p>
    </div>
  </teleport>
</template>

<script>
import { t } from 'src/i18n'

export default {
  name: 'GrammarFixPopover',
  props: {
    lint: { type: Object, default: null },
    left: { type: Number, default: 16 },
    top: { type: Number, default: 80 }
  },
  emits: ['apply', 'dismiss'],
  methods: {
    label (suggestion) {
      const replacement = String(suggestion?.replacement ?? '').trim()
      if (!replacement) return t('common.remove')
      return replacement.length > 28 ? replacement.slice(0, 27) + '…' : replacement
    }
  }
}
</script>

<style scoped>
.grammar-fix {
  position: fixed;
  z-index: 7000;
  width: min(320px, calc(100vw - 1rem));
  padding: var(--space-2) var(--space-3);
  border: 1px solid color-mix(in srgb, var(--c-warning) 34%, var(--border-subtle));
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
  box-shadow: var(--c-shadow-pop);
  color: var(--c-text);
}

.grammar-fix__head {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.grammar-fix__problem {
  flex: 1;
  color: var(--c-warning);
  font-size: var(--fs-xs);
  font-weight: 700;
  text-decoration: underline dotted;
}

.grammar-fix__message {
  margin: 0.2rem 0 var(--space-2);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.grammar-fix__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.grammar-fix__empty {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}
</style>
