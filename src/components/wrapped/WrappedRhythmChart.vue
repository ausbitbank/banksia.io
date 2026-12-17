<template>
  <div class="wrapped-rhythm" role="img" :aria-label="chartLabel">
    <div class="wrapped-rhythm__bars">
      <div
        v-for="(row, index) in rows"
        :key="row.month"
        class="wrapped-rhythm__month"
        :style="{ '--bar-index': index }"
        :title="row.title"
      >
        <div class="wrapped-rhythm__stack">
          <span
            v-if="row.writingHeight > 0"
            class="wrapped-rhythm__bar wrapped-rhythm__bar--writing"
            :style="{ height: row.writingHeight + '%' }"
          ></span>
          <span
            v-if="row.votesHeight > 0"
            class="wrapped-rhythm__bar wrapped-rhythm__bar--votes"
            :style="{ height: row.votesHeight + '%' }"
          ></span>
        </div>
        <span class="wrapped-rhythm__label">{{ row.label }}</span>
      </div>
    </div>
    <div class="wrapped-rhythm__legend">
      <span><i class="wrapped-rhythm__swatch wrapped-rhythm__swatch--writing" aria-hidden="true"></i>Posts &amp; comments</span>
      <span><i class="wrapped-rhythm__swatch wrapped-rhythm__swatch--votes" aria-hidden="true"></i>Votes cast</span>
    </div>
  </div>
</template>

<script>
export default {
  name: 'WrappedRhythmChart',
  props: {
    monthly: { type: Array, default: () => [] },
    year: { type: [Number, String], default: '' }
  },
  computed: {
    rows () {
      const source = Array.isArray(this.monthly) ? this.monthly : []
      const writing = source.map(row => (Number(row.posts) || 0) + (Number(row.comments) || 0))
      const votes = source.map(row => Number(row.votes) || 0)
      const maxWriting = Math.max(1, ...writing)
      const maxVotes = Math.max(1, ...votes)
      return source.map((row, index) => {
        const posts = Number(row.posts) || 0
        const comments = Number(row.comments) || 0
        const voteCount = votes[index]
        return {
          month: row.month || index + 1,
          label: row.label || '',
          title: `${row.label || index + 1}: ${posts} posts, ${comments} comments, ${voteCount} votes`,
          writingHeight: Math.round((writing[index] / maxWriting) * 100),
          votesHeight: Math.round((voteCount / maxVotes) * 100)
        }
      })
    },
    chartLabel () {
      const active = this.rows.filter(row => row.writingHeight > 0 || row.votesHeight > 0)
      if (!active.length) return 'No monthly activity recorded.'
      return `Monthly activity for ${this.year}: ` +
        active.map(row => `${row.label} ${row.title.split(': ')[1]}`).join('; ')
    }
  }
}
</script>

<style scoped>
.wrapped-rhythm {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.wrapped-rhythm__bars {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  align-items: end;
  gap: 0.35rem;
  min-height: 170px;
  padding: 0.75rem 0.5rem 0;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background-color: color-mix(in srgb, var(--c-surface-2) 70%, transparent);
  background-image:
    linear-gradient(to top, var(--c-border-subtle) 1px, transparent 1px),
    radial-gradient(90% 70% at 50% 100%, color-mix(in srgb, var(--chapter-accent, var(--c-primary)) 14%, transparent), transparent 70%);
  background-size: 100% 25%, 100% 100%;
}

.wrapped-rhythm__month {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 0.4rem;
  min-width: 0;
  height: 100%;
  border-radius: var(--radius-sm, 6px);
}

.wrapped-rhythm__stack {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 2px;
  width: 100%;
  height: 130px;
}

.wrapped-rhythm__bar {
  display: block;
  min-height: 2px;
  border-radius: 4px 4px 1px 1px;
  transform-origin: bottom;
  animation: wrapped-bar-rise 620ms cubic-bezier(0.2, 0, 0, 1) both;
  animation-delay: calc(var(--bar-index) * 45ms + 120ms);
  transition: height 240ms ease, filter 140ms ease-out;
}

.wrapped-rhythm__bar--writing {
  width: 38%;
  background: linear-gradient(180deg, var(--chapter-accent, var(--c-link)), var(--chapter-accent-2, var(--c-primary)));
}

.wrapped-rhythm__bar--votes {
  width: 26%;
  background: color-mix(in srgb, var(--c-warning) 70%, transparent);
}

.wrapped-rhythm__month:hover .wrapped-rhythm__bar {
  filter: brightness(1.25) saturate(1.1);
}

.wrapped-rhythm__month:hover .wrapped-rhythm__label {
  color: var(--c-text);
}

.wrapped-rhythm__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.02em;
  transition: color 140ms ease-out;
}

.wrapped-rhythm__legend {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.wrapped-rhythm__legend span {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.wrapped-rhythm__swatch {
  display: inline-block;
  width: 0.65rem;
  height: 0.65rem;
  border-radius: 3px;
}

.wrapped-rhythm__swatch--writing {
  background: var(--chapter-accent, var(--c-link));
}

.wrapped-rhythm__swatch--votes {
  background: var(--c-warning);
}

@keyframes wrapped-bar-rise {
  from {
    opacity: 0.35;
    transform: scaleY(0);
  }
  to {
    opacity: 1;
    transform: scaleY(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .wrapped-rhythm__bar {
    animation: none;
    transition: none;
  }

  .wrapped-rhythm__label {
    transition: none;
  }
}
</style>
