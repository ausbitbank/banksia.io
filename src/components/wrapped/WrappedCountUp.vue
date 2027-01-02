<template>
  <span class="wrapped-countup">{{ text }}</span>
</template>

<script>
import { formatNumber } from 'src/i18n'

export default {
  name: 'WrappedCountUp',
  props: {
    value: { type: Number, default: 0 },
    formatter: { type: Function, default: null },
    duration: { type: Number, default: 900 },
    decimals: { type: Number, default: 0 }
  },
  data () {
    return {
      display: 0,
      frame: 0,
      startedAt: 0,
      from: 0,
      target: 0
    }
  },
  computed: {
    text () {
      return this.format(this.display)
    }
  },
  watch: {
    value: {
      immediate: true,
      handler (next) {
        this.animate(Number(next) || 0)
      }
    }
  },
  beforeUnmount () {
    this.cancel()
  },
  methods: {
    cancel () {
      if (this.frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.frame)
      this.frame = 0
    },
    prefersReducedMotion () {
      return typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    },
    format (number) {
      if (this.formatter) return this.formatter(number)
      const value = Number(number) || 0
      return formatNumber(value, {
        minimumFractionDigits: this.decimals,
        maximumFractionDigits: this.decimals
      })
    },
    animate (next) {
      const target = Number.isFinite(next) ? next : 0
      this.cancel()
      if (
        this.prefersReducedMotion() ||
        typeof requestAnimationFrame !== 'function' ||
        typeof performance === 'undefined' ||
        this.duration <= 0
      ) {
        this.display = target
        this.target = target
        return
      }
      this.from = this.display
      this.target = target
      this.startedAt = performance.now()
      const step = now => {
        const elapsed = Math.min(1, Math.max(0, (now - this.startedAt) / this.duration))
        const eased = 1 - Math.pow(1 - elapsed, 3)
        this.display = this.from + (this.target - this.from) * eased
        if (elapsed < 1) {
          this.frame = requestAnimationFrame(step)
        } else {
          this.display = this.target
          this.frame = 0
        }
      }
      this.frame = requestAnimationFrame(step)
    }
  }
}
</script>

<style scoped>
.wrapped-countup {
  display: inline-block;
  font-variant-numeric: tabular-nums;
}
</style>
