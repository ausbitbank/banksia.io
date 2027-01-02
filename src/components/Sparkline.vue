<template>
  <span class="sparkline-host">
    <svg
      class="sparkline"
      :class="{ 'sparkline--animated': animate, 'sparkline--fill': hasFill }"
      :width="width"
      :height="height"
      :viewBox="`0 0 ${width} ${height}`"
      preserveAspectRatio="none"
      role="img"
      :tabindex="hasNavigableData ? 0 : -1"
      :aria-label="chartLabel"
      @keydown="onKeydown"
      @click="onClick"
    >
      <title>{{ chartLabel }}</title>
      <desc v-if="hasNavigableData">
        {{ $t('sparkline.description') }}
      </desc>
      <defs v-if="hasFill">
        <linearGradient :id="gradientId" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="gradientColor" stop-opacity="0.32" />
          <stop offset="100%" :stop-color="gradientColor" stop-opacity="0" />
        </linearGradient>
        <clipPath :id="clipId">
          <rect x="0" y="0" :width="width" :height="height" />
        </clipPath>
      </defs>
      <g v-if="hasFill && animate" :clip-path="`url(#${clipId})`" class="sparkline__reveal">
        <path
          v-for="(line, index) in lines"
          :key="'fill-' + index"
          :d="line.area"
          :fill="`url(#${gradientId})`"
          stroke="none"
        />
      </g>
      <path
        v-for="(line, index) in lines"
        :key="index"
        :d="line.path"
        :stroke="line.stroke"
        fill="none"
        stroke-width="1.5"
        vector-effect="non-scaling-stroke"
        :class="{ 'sparkline__line': animate }"
        :style="animate ? `--spark-delay: ${index * 120}ms` : null"
      />
      <path
        v-if="lastPoint && animate"
        class="sparkline__dot"
        :cx="0"
        :cy="0"
        :transform="`translate(${lastPoint[0]} ${lastPoint[1]})`"
        r="2.2"
        :fill="lines[0]?.stroke"
      />
      <g v-if="selectedPoint" class="sparkline__selected" aria-hidden="true">
        <line
          :x1="selectedPoint.x"
          :x2="selectedPoint.x"
          y1="0"
          :y2="height"
          class="sparkline__selected-line"
        />
        <circle
          :cx="selectedPoint.x"
          :cy="selectedPoint.y"
          r="3"
          :fill="lines[0]?.stroke || stroke"
          class="sparkline__selected-dot"
        />
      </g>
    </svg>
    <span class="sr-only" role="status" aria-live="polite">{{ announcement }}</span>
    <details v-if="tableRows.length" class="sparkline-data">
      <summary>{{ $t('sparkline.dataTable') }}</summary>
      <div class="sparkline-data__panel">
        <table>
          <caption>{{ label || $t('sparkline.values') }}</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th v-for="(line, index) in normalizedSeries" :key="'head-' + index" scope="col">{{ line.name || $t('sparkline.seriesName', { number: index + 1 }) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in tableRows" :key="rowIndex" :class="{ 'is-selected': rowIndex === selectedIndex }">
              <th scope="row">{{ rowIndex + 1 }}</th>
              <td v-for="(value, seriesIndex) in row" :key="seriesIndex">{{ formatValue(value) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </span>
</template>

<script>
import { t } from 'src/i18n'
import {
  isChartNavigationKey,
  nearestIndexFromClientX,
  pointPositionLabel,
  stepPointIndex
} from 'src/utils/chartA11y'

let instance = 0

export default {
  name: 'Sparkline',
  props: {
    data: { type: Array, default: null },
    series: { type: Array, default: null },
    width: { type: [Number, String], default: 250 },
    height: { type: [Number, String], default: 60 },
    stroke: { type: String, default: '#54a5ff' },
    fill: { type: String, default: 'rgba(84, 165, 255, 0.2)' },
    /** Accessible name for the chart; describes what the line represents. */
    label: { type: String, default: '' },
    /** Draw the line left-to-right on mount and show a dot on the latest point. */
    animate: { type: Boolean, default: false }
  },
  data () {
    instance += 1
    return { uid: 'spark-' + instance, selectedIndex: -1 }
  },
  computed: {
    gradientId () {
      return this.uid + '-grad'
    },
    clipId () {
      return this.uid + '-clip'
    },
    hasFill () {
      return this.fill !== 'none'
    },
    gradientColor () {
      const first = this.normalizedSeries[0]
      return first?.stroke || this.stroke
    },
    normalizedSeries () {
      if (Array.isArray(this.series) && this.series.length) {
        return this.series.map((line) => ({
          name: line.name || '',
          values: (line.data || []).map(Number).filter(Number.isFinite),
          stroke: line.stroke || this.stroke
        }))
      }
      return [{
        name: '',
        values: (this.data || []).map(Number).filter(Number.isFinite),
        stroke: this.stroke
      }]
    },
    pointCount () {
      return this.normalizedSeries[0]?.values.length || 0
    },
    hasNavigableData () {
      return this.pointCount > 1
    },
    allValues () {
      return this.normalizedSeries.flatMap(line => line.values)
    },
    tableRows () {
      const rowCount = Math.max(0, ...this.normalizedSeries.map(line => line.values.length))
      const rows = []
      for (let index = 0; index < rowCount; index += 1) {
        rows.push(this.normalizedSeries.map(line => (
          Number.isFinite(line.values[index]) ? line.values[index] : ''
        )))
      }
      return rows
    },
    lines () {
      const width = Number(this.width)
      const height = Number(this.height)
      const pad = 2
      const all = this.allValues
      if (all.length < 2) return []

      const min = Math.min(...all)
      const max = Math.max(...all)
      const span = max - min || 1

      return this.normalizedSeries
        .filter(line => line.values.length > 1)
        .map(line => {
          const points = line.values.map((value, index) => {
            const x = pad + (index / (line.values.length - 1)) * (width - pad * 2)
            const y = height - pad - ((value - min) / span) * (height - pad * 2)
            return [x, y]
          })
          const path = points
            .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`)
            .join(' ')
          const area = `${path} L${points[points.length - 1][0].toFixed(2)},${height - pad} L${points[0][0].toFixed(2)},${height - pad} Z`
          return { path, area, stroke: line.stroke }
        })
    },
    lastPoint () {
      const line = this.lines[0]
      if (!line) return null
      const values = this.normalizedSeries[0].values
      const width = Number(this.width)
      const height = Number(this.height)
      const pad = 2
      const all = this.allValues
      const min = Math.min(...all)
      const max = Math.max(...all)
      const span = max - min || 1
      const value = values[values.length - 1]
      return [width - pad, height - pad - ((value - min) / span) * (height - pad * 2)]
    },
    pointXs () {
      const width = Number(this.width)
      const pad = 2
      const count = this.pointCount
      if (count < 2) return []
      return Array.from({ length: count }, (_, index) => (
        pad + (index / (count - 1)) * (width - pad * 2)
      ))
    },
    selectedPoint () {
      if (this.selectedIndex < 0 || this.selectedIndex >= this.pointCount) return null
      const all = this.allValues
      if (all.length < 2) return null
      const value = this.normalizedSeries[0].values[this.selectedIndex]
      if (!Number.isFinite(value)) return null
      const height = Number(this.height)
      const pad = 2
      const min = Math.min(...all)
      const max = Math.max(...all)
      const span = max - min || 1
      return {
        index: this.selectedIndex,
        value,
        x: this.pointXs[this.selectedIndex],
        y: height - pad - ((value - min) / span) * (height - pad * 2)
      }
    },
    chartLabel () {
      const base = this.label || t('sparkline.defaultLabel')
      const values = this.normalizedSeries[0]?.values || []
      if (!values.length) return t('sparkline.noData', { label: base })
      const min = Math.min(...this.allValues)
      const max = Math.max(...this.allValues)
      const latest = values[values.length - 1]
      const params = {
        label: base,
        count: values.length,
        latest: this.formatValue(latest),
        min: this.formatValue(min),
        max: this.formatValue(max)
      }
      let text = this.hasNavigableData
        ? t('sparkline.interactiveLabel', params)
        : t('sparkline.label', params)
      if (this.selectedPoint) {
        text += ' ' + t('sparkline.selectedSuffix', {
          position: pointPositionLabel(this.selectedIndex, this.pointCount),
          value: this.formatValue(this.selectedPoint.value)
        })
      } else if (this.hasNavigableData) {
        text += ' ' + t('sparkline.hintSuffix')
      }
      return text
    },
    announcement () {
      if (!this.selectedPoint) return ''
      return `${pointPositionLabel(this.selectedIndex, this.pointCount)}: ${this.formatValue(this.selectedPoint.value)}.`
    }
  },
  methods: {
    formatValue (value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      const rounded = Math.round(number * 10000) / 10000
      return String(rounded)
    },
    selectIndex (index) {
      if (!this.hasNavigableData) return
      if (!Number.isInteger(index) || index < 0 || index >= this.pointCount) return
      this.selectedIndex = index
    },
    onKeydown (event) {
      if (!this.hasNavigableData) return
      if (event.key === 'Escape') {
        if (this.selectedIndex >= 0) {
          this.selectedIndex = -1
          event.preventDefault()
        }
        return
      }
      if (!isChartNavigationKey(event.key)) return
      const next = stepPointIndex(this.selectedIndex, this.pointCount, event.key)
      if (next < 0) return
      event.preventDefault()
      this.selectedIndex = next
    },
    onClick (event) {
      if (!this.hasNavigableData || !event?.currentTarget) return
      const rect = event.currentTarget.getBoundingClientRect()
      const index = nearestIndexFromClientX(event.clientX, { ...rect, viewWidth: Number(this.width) }, this.pointXs)
      if (index >= 0) this.selectIndex(index)
    }
  }
}
</script>

<style scoped>
.sparkline-host {
  position: relative;
  display: inline-block;
  max-width: 100%;
  min-width: 0;
  vertical-align: middle;
  line-height: 0;
}

.sparkline-host > .sparkline {
  width: 100%;
}

.sparkline {
  display: block;
  max-width: 100%;
}

.sparkline:focus-visible {
  outline: 2px solid var(--c-primary, var(--primary));
  outline-offset: 2px;
  border-radius: 2px;
}

.sparkline__selected-line {
  stroke: color-mix(in srgb, currentColor 35%, transparent);
  stroke-width: 1;
  stroke-dasharray: 2 2;
  vector-effect: non-scaling-stroke;
}

.sparkline__selected-dot {
  stroke: var(--c-surface-1, var(--c-bg));
  stroke-width: 1.5;
}

.sparkline-data {
  position: relative;
  display: block;
  line-height: 1.3;
}

.sparkline-data > summary {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

.sparkline-data:focus-within > summary,
.sparkline-data[open] > summary {
  position: relative;
  display: inline-block;
  width: auto;
  height: auto;
  margin: 0.2rem 0 0;
  overflow: visible;
  clip-path: none;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
}

.sparkline-data__panel {
  position: absolute;
  z-index: 20;
  top: 100%;
  right: 0;
  max-width: min(320px, 80vw);
  max-height: 240px;
  overflow: auto;
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--c-border-subtle, var(--border-subtle));
  border-radius: var(--radius-sm, 6px);
  background: var(--c-surface-1, var(--c-bg));
  box-shadow: 0 6px 18px color-mix(in srgb, var(--c-text) 18%, transparent);
  line-height: 1.4;
}

.sparkline-data table {
  width: 100%;
  border-collapse: collapse;
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.sparkline-data caption {
  caption-side: top;
  padding-bottom: 0.25rem;
  color: var(--c-text-subtle);
  font-weight: 600;
  text-align: left;
}

.sparkline-data th,
.sparkline-data td {
  padding: 0.12rem 0.3rem;
  border-bottom: 1px solid color-mix(in srgb, var(--c-text) 8%, transparent);
  text-align: right;
  white-space: nowrap;
}

.sparkline-data th[scope='row'],
.sparkline-data thead th:first-child {
  text-align: left;
}

.sparkline-data tr.is-selected {
  color: var(--c-text);
  background: color-mix(in srgb, var(--c-primary) 12%, transparent);
}

.sparkline__line {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: sparkline-draw 900ms cubic-bezier(0.4, 0, 0.2, 1) var(--spark-delay, 0ms) forwards;
}

.sparkline__dot {
  opacity: 0;
  animation: sparkline-dot 240ms ease-out 820ms forwards;
}

@keyframes sparkline-draw {
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes sparkline-reveal {
  from {
    transform: scaleX(0);
    opacity: 0.2;
  }

  to {
    transform: scaleX(1);
    opacity: 1;
  }
}


@keyframes sparkline-dot {
  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sparkline__line,
  .sparkline__reveal,
  .sparkline__dot {
    animation: none;
    opacity: 1;
    stroke-dasharray: none;
  }
}
</style>
