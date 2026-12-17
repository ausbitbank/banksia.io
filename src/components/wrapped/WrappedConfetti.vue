<template>
  <div v-if="pieces.length" class="wrapped-confetti" aria-hidden="true">
    <span
      v-for="(piece, index) in pieces"
      :key="index"
      class="wrapped-confetti__piece"
      :class="'is-' + piece.tone"
      :style="piece.style"
    ></span>
  </div>
</template>

<script>
const TONES = ['primary', 'link', 'warning', 'positive', 'secondary']

function seededRandom (seed) {
  let state = Math.abs(Number(seed) || 1) % 2147483647
  if (state <= 0) state += 2147483646
  return () => {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }
}

export default {
  name: 'WrappedConfetti',
  props: {
    count: { type: Number, default: 56 },
    seed: { type: Number, default: 7 }
  },
  computed: {
    pieces () {
      if (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        return []
      }
      const random = seededRandom(this.seed)
      const list = []
      for (let index = 0; index < this.count; index++) {
        const size = 6 + random() * 8
        const tone = TONES[Math.floor(random() * TONES.length)]
        list.push({
          tone,
          style: {
            left: (random() * 100).toFixed(1) + '%',
            width: size.toFixed(1) + 'px',
            height: (size * (0.45 + random() * 0.9)).toFixed(1) + 'px',
            '--confetti-delay': (random() * 0.45).toFixed(2) + 's',
            '--confetti-dur': (1.8 + random() * 1.4).toFixed(2) + 's',
            '--confetti-drift': ((random() - 0.5) * 240).toFixed(0) + 'px',
            '--confetti-spin': ((random() > 0.5 ? 1 : -1) * (360 + random() * 720)).toFixed(0) + 'deg'
          }
        })
      }
      return list
    }
  }
}
</script>

<style scoped>
.wrapped-confetti {
  position: absolute;
  inset: 0;
  z-index: 4;
  overflow: hidden;
  pointer-events: none;
}

.wrapped-confetti__piece {
  position: absolute;
  top: -24px;
  display: block;
  border-radius: 2px;
  opacity: 0;
  background: var(--confetti-color);
  will-change: transform, opacity;
  animation: wrapped-confetti-fall var(--confetti-dur) cubic-bezier(0.2, 0.6, 0.35, 1) var(--confetti-delay) both;
}

.wrapped-confetti__piece.is-primary {
  --confetti-color: var(--c-primary-soft);
}

.wrapped-confetti__piece.is-link {
  --confetti-color: var(--c-link);
}

.wrapped-confetti__piece.is-warning {
  --confetti-color: var(--c-warning);
}

.wrapped-confetti__piece.is-positive {
  --confetti-color: var(--c-positive);
}

.wrapped-confetti__piece.is-secondary {
  --confetti-color: var(--c-secondary);
}

@keyframes wrapped-confetti-fall {
  0% {
    opacity: 0;
    transform: translate3d(0, -24px, 0) rotate(0deg) scale(0.7);
  }
  12% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translate3d(var(--confetti-drift), 620px, 0) rotate(var(--confetti-spin)) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .wrapped-confetti {
    display: none;
  }
}
</style>
