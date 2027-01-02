<template>
  <div class="wrapped-rhythm" role="group" :aria-label="chartLabel">
    <div class="wrapped-rhythm__bars">
      <button
        v-for="(row, index) in rows"
        :key="row.month"
        type="button"
        class="wrapped-rhythm__month"
        :class="{ 'is-selected': selectedIndex === index }"
        :style="{ '--bar-index': index }"
        :title="row.title"
        :aria-label="row.ariaLabel"
        :aria-pressed="selectedIndex === index"
        :tabindex="monthTabindex(index)"
        @click="selectIndex(index)"
        @focus="selectIndex(index)"
        @keydown="onMonthKeydown($event, index)"
      >
        <span class="wrapped-rhythm__stack" aria-hidden="true">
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
        </span>
        <span class="wrapped-rhythm__label" aria-hidden="true">{{ row.label }}</span>
      </button>
    </div>
    <p class="wrapped-rhythm__readout" role="status" aria-live="polite">
      <template v-if="selectedRow">
        <strong>{{ selectedRow.label }}</strong>
        · {{ $t('wrappedRhythmChart.postsCount', { count: selectedRow.posts }) }}
        · {{ $t('wrappedRhythmChart.commentsCount', { count: selectedRow.comments }) }}
        · {{ $t('wrappedRhythmChart.votesCount', { count: selectedRow.votes }) }}
      </template>
      <template v-else>
        {{ $t('wrappedRhythmChart.hint') }}
      </template>
    </p>
    <div class="wrapped-rhythm__legend">
      <span><i class="wrapped-rhythm__swatch wrapped-rhythm__swatch--writing" aria-hidden="true"></i>{{ $t('wrappedRhythmChart.legendWriting') }}</span>
      <span><i class="wrapped-rhythm__swatch wrapped-rhythm__swatch--votes" aria-hidden="true"></i>{{ $t('wrappedRhythmChart.legendVotes') }}</span>
    </div>
    <details v-if="rows.length" class="wrapped-rhythm__details">
      <summary>{{ $t('wrappedRhythmChart.dataTable') }}</summary>
      <div class="wrapped-rhythm__table-scroll" role="region" :aria-label="$t('wrappedRhythmChart.activityValuesAria')" tabindex="0">
        <table class="wrapped-rhythm__table">
          <caption>{{ year ? $t('wrappedRhythmChart.monthlyActivityYear', { year }) : $t('wrappedRhythmChart.monthlyActivity') }}</caption>
          <thead>
            <tr>
              <th scope="col">{{ $t('wrappedRhythmChart.monthColumn') }}</th>
              <th scope="col">{{ $t('wrappedRhythmChart.postsColumn') }}</th>
              <th scope="col">{{ $t('wrappedRhythmChart.commentsColumn') }}</th>
              <th scope="col">{{ $t('wrappedRhythmChart.votesColumn') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, index) in rows"
              :key="'table-' + row.month"
              :class="{ 'is-selected': selectedIndex === index }"
            >
              <th scope="row">{{ row.label }}</th>
              <td>{{ row.posts }}</td>
              <td>{{ row.comments }}</td>
              <td>{{ row.votes }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </div>
</template>

<script>
import { t } from 'src/i18n'
import { isChartNavigationKey, stepPointIndex } from 'src/utils/chartA11y'

export default {
  name: 'WrappedRhythmChart',
  props: {
    monthly: { type: Array, default: () => [] },
    year: { type: [Number, String], default: '' }
  },
  data () {
    return { selectedIndex: -1 }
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
        const label = row.label || String(row.month || index + 1)
        const values = t('wrappedRhythmChart.rowValues', { posts, comments, votes: voteCount })
        return {
          month: row.month || index + 1,
          label,
          posts,
          comments,
          votes: voteCount,
          title: t('wrappedRhythmChart.rowTitle', { month: row.label || index + 1, values }),
          ariaLabel: t('wrappedRhythmChart.rowAriaLabel', { label, posts, comments, votes: voteCount }),
          writingHeight: Math.round((writing[index] / maxWriting) * 100),
          votesHeight: Math.round((voteCount / maxVotes) * 100)
        }
      })
    },
    selectedRow () {
      if (this.selectedIndex < 0 || this.selectedIndex >= this.rows.length) return null
      return this.rows[this.selectedIndex]
    },
    chartLabel () {
      const active = this.rows.filter(row => row.writingHeight > 0 || row.votesHeight > 0)
      if (!active.length) return t('wrappedRhythmChart.noActivity')
      const series = active
        .map(row => `${row.label} ` + t('wrappedRhythmChart.rowValues', { posts: row.posts, comments: row.comments, votes: row.votes }))
        .join('; ')
      return t('wrappedRhythmChart.chartSummary', { year: this.year, series })
    }
  },
  watch: {
    rows (next) {
      if (this.selectedIndex >= next.length) this.selectedIndex = -1
    }
  },
  methods: {
    monthTabindex (index) {
      if (this.selectedIndex >= 0) return this.selectedIndex === index ? 0 : -1
      return index === 0 && !this.selectedRow ? 0 : -1
    },
    selectIndex (index) {
      if (!Number.isInteger(index) || index < 0 || index >= this.rows.length) return
      this.selectedIndex = index
    },
    focusIndex (index, { focus = true } = {}) {
      this.selectIndex(index)
      if (!focus) return
      this.$nextTick(() => {
        const buttons = this.$el?.querySelectorAll('.wrapped-rhythm__month')
        const button = buttons?.[index]
        if (button && typeof button.focus === 'function') button.focus()
      })
    },
    onMonthKeydown (event, index) {
      if (!this.rows.length) return
      if (event.key === 'Escape') {
        if (this.selectedIndex >= 0) {
          this.selectedIndex = -1
          event.preventDefault()
        }
        return
      }
      if (!isChartNavigationKey(event.key)) return
      const next = stepPointIndex(index < 0 ? this.selectedIndex : index, this.rows.length, event.key)
      if (next < 0) return
      event.preventDefault()
      this.focusIndex(next)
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
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm, 6px);
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.wrapped-rhythm__month:focus-visible {
  outline: 2px solid var(--chapter-accent, var(--c-primary));
  outline-offset: 2px;
}

.wrapped-rhythm__month.is-selected,
.wrapped-rhythm__month[aria-pressed='true'] {
  background: color-mix(in srgb, var(--chapter-accent, var(--c-primary)) 12%, transparent);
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

.wrapped-rhythm__month:hover .wrapped-rhythm__bar,
.wrapped-rhythm__month.is-selected .wrapped-rhythm__bar {
  filter: brightness(1.25) saturate(1.1);
}

.wrapped-rhythm__month:hover .wrapped-rhythm__label,
.wrapped-rhythm__month.is-selected .wrapped-rhythm__label {
  color: var(--c-text);
}

.wrapped-rhythm__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.02em;
  transition: color 140ms ease-out;
}

.wrapped-rhythm__readout {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.wrapped-rhythm__readout strong {
  color: var(--c-text);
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

.wrapped-rhythm__details {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.wrapped-rhythm__details > summary {
  width: fit-content;
  color: var(--c-text-soft);
  font-weight: 600;
  cursor: pointer;
}

.wrapped-rhythm__details > summary:focus-visible {
  outline: 2px solid var(--chapter-accent, var(--c-primary));
  outline-offset: 2px;
  border-radius: 3px;
}

.wrapped-rhythm__table-scroll {
  max-height: 240px;
  margin-top: 0.4rem;
  overflow: auto;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm, 6px);
}

.wrapped-rhythm__table {
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}

.wrapped-rhythm__table caption {
  padding: 0.35rem 0.5rem;
  color: var(--c-text-faint);
  text-align: left;
}

.wrapped-rhythm__table th,
.wrapped-rhythm__table td {
  padding: 0.22rem 0.45rem;
  border-bottom: 1px solid color-mix(in srgb, var(--c-text) 8%, transparent);
  text-align: right;
  white-space: nowrap;
}

.wrapped-rhythm__table th[scope='row'],
.wrapped-rhythm__table thead th:first-child {
  text-align: left;
}

.wrapped-rhythm__table tr.is-selected {
  background: color-mix(in srgb, var(--chapter-accent, var(--c-primary)) 12%, transparent);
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
