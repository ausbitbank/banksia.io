<template>
  <div
    class="data-notice"
    :class="'data-notice--' + variant"
    :role="variant === 'error' ? 'alert' : 'status'"
    :aria-live="variant === 'error' ? 'assertive' : 'polite'"
  >
    <q-icon :name="icon" size="17px" aria-hidden="true" />
    <span class="data-notice__text"><slot>{{ message }}</slot></span>
    <span v-if="updatedLabel" class="data-notice__age">· {{ updatedLabel }}</span>
    <q-btn
      v-if="actionLabel"
      flat
      dense
      no-caps
      :label="actionLabel"
      :icon="actionIcon || undefined"
      class="data-notice__action"
      @click="$emit('action')"
    />
  </div>
</template>

<script>
import { formatRelativeTime, t } from 'src/i18n'

const ICONS = {
  stale: 'history',
  offline: 'cloud_off',
  error: 'error_outline',
  info: 'info'
}

export default {
  name: 'DataNotice',
  props: {
    variant: { type: String, default: 'stale' },
    message: { type: String, default: '' },
    updatedAt: { type: [Number, Date, String], default: null },
    actionLabel: { type: String, default: '' },
    actionIcon: { type: String, default: '' }
  },
  emits: ['action'],
  computed: {
    icon () {
      return ICONS[this.variant] || ICONS.info
    },
    updatedLabel () {
      if (!this.updatedAt) return ''
      return t('dataNotice.saved', { time: formatRelativeTime(this.updatedAt) })
    }
  }
}
</script>

<style scoped>
.data-notice {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

/* The `*-soft` tokens are background tints. Used as text on a tinted surface
   they fall below AA in the light themes, so notices use the full semantic
   colour and keep the soft value only for the wash behind it. */
.data-notice--stale {
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  border-color: color-mix(in srgb, var(--c-warning) 28%, transparent);
  color: var(--c-warning);
}

.data-notice--offline {
  background: color-mix(in srgb, var(--c-text-subtle) 8%, transparent);
  border-color: color-mix(in srgb, var(--c-text-subtle) 28%, transparent);
  color: var(--c-text-muted);
}

.data-notice--error {
  background: color-mix(in srgb, var(--c-negative) 8%, transparent);
  border-color: color-mix(in srgb, var(--c-negative) 30%, transparent);
  color: var(--c-negative);
}

.data-notice--info {
  background: color-mix(in srgb, var(--c-link) 7%, transparent);
  border-color: color-mix(in srgb, var(--c-link) 24%, transparent);
  color: var(--c-link);
}

.data-notice__text {
  min-width: 0;
}

.data-notice__age {
  color: var(--c-text-subtle);
  white-space: nowrap;
}

.data-notice__action {
  margin-left: auto;
  color: var(--c-link);
  font-weight: 600;
}
</style>
