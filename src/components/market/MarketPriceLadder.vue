<template>
  <div class="price-ladder" :class="{ 'price-ladder--disabled': disabled }">
    <div class="price-ladder__scale" aria-hidden="true">
      <span>{{ formatPrice(min) }}</span>
      <span class="price-ladder__scale-unit">{{ unitLabelText }}</span>
      <span>{{ formatPrice(max) }}</span>
    </div>

    <div class="price-ladder__track-wrap">
      <input
        class="price-ladder__input"
        type="range"
        :min="min"
        :max="max"
        :step="step"
        :value="modelValue"
        :disabled="disabled"
        :aria-label="ariaLabelText"
        :aria-valuetext="valueLabel"
        @input="onInput"
      >
      <div class="price-ladder__track" aria-hidden="true">
        <div
          v-if="band"
          class="price-ladder__band"
          :style="bandStyle"
        ></div>
        <span
          v-for="marker in markers"
          :key="marker.key || marker.label"
          class="price-ladder__marker"
          :class="'is-' + (marker.tone || 'neutral')"
          :style="markerStyle(marker.value)"
          :title="marker.label"
        ></span>
        <span class="price-ladder__thumb" :class="{ 'is-beyond': beyond }" :style="thumbStyle"></span>
      </div>
    </div>

    <div class="price-ladder__legend">
      <span
        v-for="marker in markers"
        :key="'legend-' + (marker.key || marker.label)"
        class="price-ladder__legend-item"
      >
        <span class="price-ladder__dot" :class="'is-' + (marker.tone || 'neutral')"></span>
        {{ marker.label }}
      </span>
    </div>
  </div>
</template>

<script>
import { t } from 'src/i18n'
import { formatPrice } from 'src/services/market/market'

export default {
  name: 'MarketPriceLadder',
  props: {
    modelValue: { type: Number, default: 0 },
    min: { type: Number, default: 0 },
    max: { type: Number, default: 1 },
    step: { type: Number, default: 0.0001 },
    markers: { type: Array, default: () => [] },
    band: { type: Object, default: null },
    disabled: { type: Boolean, default: false },
    unitLabel: { type: String, default: '' },
    ariaLabel: { type: String, default: '' }
  },
  emits: ['update:model-value'],
  computed: {
    unitLabelText () {
      return this.unitLabel || t('marketPriceLadder.unitLabel')
    },
    ariaLabelText () {
      return this.ariaLabel || t('marketPriceLadder.ariaLabel')
    },
    valueLabel () {
      return formatPrice(this.modelValue) + ' ' + this.unitLabelText
    },
    bandStyle () {
      if (!this.band || !(this.max > this.min)) return null
      const start = this.percent(Math.min(this.band.low, this.band.high))
      const end = this.percent(Math.max(this.band.low, this.band.high))
      return { left: start + '%', width: (end - start) + '%' }
    },
    beyond () {
      return this.modelValue > this.max || this.modelValue < this.min
    },
    thumbStyle () {
      return { left: this.percent(this.modelValue) + '%' }
    }
  },
  methods: {
    formatPrice,
    percent (value) {
      const span = this.max - this.min
      if (!(span > 0)) return 0
      return Math.max(0, Math.min(100, ((Number(value) - this.min) / span) * 100))
    },
    markerStyle (value) {
      return { left: this.percent(value) + '%' }
    },
    onInput (event) {
      const value = Number(event.target.value)
      if (Number.isFinite(value)) this.$emit('update:model-value', value)
    }
  }
}
</script>

<style scoped>
.price-ladder {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.price-ladder--disabled {
  opacity: 0.55;
}

.price-ladder__scale {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.price-ladder__scale-unit {
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.price-ladder__track-wrap {
  position: relative;
  height: 34px;
  display: flex;
  align-items: center;
}

.price-ladder__input {
  position: absolute;
  inset: 0;
  width: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
  z-index: 2;
}

.price-ladder__input:disabled {
  cursor: default;
}

.price-ladder__track {
  position: relative;
  width: 100%;
  height: 8px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 9%, transparent);
  pointer-events: none;
}

.price-ladder__band {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 18%, transparent);
  border-left: 1px solid color-mix(in srgb, var(--c-link) 45%, transparent);
  border-right: 1px solid color-mix(in srgb, var(--c-link) 45%, transparent);
}

.price-ladder__marker {
  position: absolute;
  top: -5px;
  width: 2px;
  height: 18px;
  margin-left: -1px;
  background: var(--c-text-faint);
  opacity: 0.7;
}

.price-ladder__marker.is-positive,
.price-ladder__dot.is-positive {
  background: var(--c-positive);
}

.price-ladder__marker.is-warning,
.price-ladder__dot.is-warning {
  background: var(--c-warning);
}

.price-ladder__marker.is-negative,
.price-ladder__dot.is-negative {
  background: var(--c-negative);
}

.price-ladder__marker.is-info,
.price-ladder__dot.is-info {
  background: var(--c-info);
}

.price-ladder__thumb.is-beyond {
  background: var(--c-warning);
}

.price-ladder__thumb {
  position: absolute;
  top: 50%;
  width: 18px;
  height: 18px;
  margin-left: -9px;
  border-radius: 50%;
  border: 2px solid var(--c-bg);
  background: var(--c-primary-soft);
  transform: translateY(-50%);
  box-shadow: var(--shadow-sm);
  transition: box-shadow 150ms ease-out;
}

.price-ladder__input:focus-visible + .price-ladder__track .price-ladder__thumb {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--c-focus) 65%, transparent);
}

.price-ladder__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.price-ladder__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
}

.price-ladder__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--c-text-faint);
}
</style>
