<template>
  <div class="expiry-picker">
    <span class="expiry-picker__label">{{ label }}</span>
    <div class="expiry-picker__options" role="group" :aria-label="label">
      <button
        v-for="preset in presets"
        :key="preset.value"
        type="button"
        :class="{ 'is-active': modelValue === preset.value }"
        :aria-pressed="modelValue === preset.value"
        @click="$emit('update:model-value', preset.value)"
      >{{ preset.short }}</button>
    </div>
  </div>
</template>

<script>
import { t } from 'src/i18n'
import { EXPIRY_PRESETS } from 'src/services/market/market'

export default {
  name: 'MarketExpiryPicker',
  props: {
    modelValue: { type: Number, default: 86400 },
    label: { type: String, default: () => t('marketExpiryPicker.label') },
    presets: { type: Array, default: () => EXPIRY_PRESETS }
  },
  emits: ['update:model-value']
}
</script>

<style scoped>
.expiry-picker {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.expiry-picker__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.expiry-picker__options {
  display: flex;
  gap: 2px;
}

.expiry-picker__options button {
  padding: 0.12rem 0.4rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.expiry-picker__options button:hover {
  color: var(--c-text);
}

.expiry-picker__options button.is-active {
  border-color: color-mix(in srgb, var(--c-link) 50%, transparent);
  background: color-mix(in srgb, var(--c-link) 9%, transparent);
  color: var(--c-text);
}
</style>
