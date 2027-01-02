<template>
  <section
    v-if="comparison && comparison.ok"
    class="wrapped-compare"
    aria-labelledby="wrapped-compare-title"
  >
    <header class="wrapped-compare__head">
      <p class="wrapped-compare__eyebrow">Year over year</p>
      <h3 id="wrapped-compare-title" class="wrapped-compare__title">
        {{ comparison.before.year }} → {{ comparison.after.year }}
      </h3>
      <p class="wrapped-compare__lead">
        @{{ comparison.after.author }} compared from saved snapshots. Earlier year is the baseline.
      </p>
    </header>

    <ul v-if="comparison.warnings.length" class="wrapped-compare__warnings" role="note">
      <li v-for="warning in comparison.warnings" :key="warning">
        <q-icon name="info" size="14px" aria-hidden="true" />
        <span>{{ warning }}</span>
      </li>
    </ul>

    <div class="wrapped-compare__scroll">
      <table class="wrapped-compare__table">
        <caption>
          @{{ comparison.after.author }} metrics for {{ comparison.before.year }} and {{ comparison.after.year }}
        </caption>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col">{{ comparison.before.year }}</th>
            <th scope="col">{{ comparison.after.year }}</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in comparison.rows" :key="row.key">
            <th scope="row">{{ row.label }}</th>
            <td class="wrapped-compare__value">{{ formatValue(row, row.before) }}</td>
            <td class="wrapped-compare__value">{{ formatValue(row, row.after) }}</td>
            <td class="wrapped-compare__value" :class="'is-' + row.direction">
              <span class="wrapped-compare__direction">{{ directionLabel(row) }}:</span>
              {{ formatDelta(row) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p class="wrapped-compare__source">
      Sources: {{ comparison.before.year }} — {{ comparison.before.sourceLabel }};
      {{ comparison.after.year }} — {{ comparison.after.sourceLabel }}.
    </p>
  </section>
</template>

<script>
import { formatNumber as formatLocaleNumber } from 'src/i18n'

function formatNumber (value, digits = 0) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '0'
  return formatLocaleNumber(parsed, { maximumFractionDigits: digits })
}

export default {
  name: 'WrappedComparison',
  props: {
    comparison: {
      type: Object,
      required: true
    }
  },
  methods: {
    formatValue (row, value) {
      const parsed = Number(value) || 0
      if (row.unit === 'count' || row.unit === 'days') {
        return formatNumber(parsed, 0) + (row.unit === 'days' ? (Math.abs(parsed) === 1 ? ' day' : ' days') : '')
      }
      const digits = Math.abs(parsed) >= 100 ? 0 : 2
      const sign = row.key === 'hpGrown' && parsed > 0 ? '+' : ''
      return sign + formatNumber(parsed, digits) + ' ' + row.unit
    },
    formatDelta (row) {
      const delta = Number(row.delta) || 0
      if (!delta) return 'No change'
      const prefix = delta > 0 ? '+' : '-'
      const magnitude = Math.abs(delta)
      const digits = row.unit === 'count' || row.unit === 'days' ? (Number.isInteger(magnitude) ? 0 : 1) : (magnitude >= 100 ? 0 : 2)
      const text = prefix + formatNumber(magnitude, digits) + (row.unit === 'count' || row.unit === 'days' ? '' : ' ' + row.unit)
      if (row.percent === null || row.percent === undefined) return text
      const percentSign = row.percent > 0 ? '+' : ''
      return text + ' (' + percentSign + formatNumber(row.percent, 1) + '%)'
    },
    directionLabel (row) {
      if (row.direction === 'up') return 'Increased'
      if (row.direction === 'down') return 'Decreased'
      return 'Unchanged'
    }
  }
}
</script>

<style scoped>
.wrapped-compare {
  padding: 1rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.wrapped-compare__eyebrow {
  margin: 0;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}

.wrapped-compare__title {
  margin: 0.25rem 0 0.35rem;
  font-size: var(--fs-lg);
}

.wrapped-compare__lead {
  margin: 0 0 0.75rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.wrapped-compare__warnings {
  display: grid;
  gap: 0.35rem;
  margin: 0 0 0.75rem;
  padding: 0.6rem 0.7rem;
  list-style: none;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-warning) 12%, transparent);
  color: var(--c-text);
  font-size: var(--fs-xs);
}

.wrapped-compare__warnings li {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
}

.wrapped-compare__warnings .q-icon {
  margin-top: 0.1rem;
  flex: none;
}

.wrapped-compare__scroll {
  overflow-x: auto;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}

.wrapped-compare__table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.wrapped-compare__table caption {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.wrapped-compare__table th,
.wrapped-compare__table td {
  padding: 0.5rem 0.65rem;
  border-bottom: 1px solid var(--border-subtle);
  text-align: left;
  vertical-align: top;
}

.wrapped-compare__table thead th {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.wrapped-compare__table tbody th {
  font-weight: 600;
}

.wrapped-compare__table tbody tr:last-child th,
.wrapped-compare__table tbody tr:last-child td {
  border-bottom: 0;
}

.wrapped-compare__value {
  white-space: nowrap;
}

.wrapped-compare__direction {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

.wrapped-compare__value.is-up {
  color: var(--c-positive);
}

.wrapped-compare__value.is-down {
  color: var(--c-negative);
}

.wrapped-compare__source {
  margin: 0.65rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}
</style>
