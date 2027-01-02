<template>
  <q-card flat bordered class="home-card home-panel market-chart">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ $t('marketPriceChart.eyebrow') }}</div>
        <h2 class="home-panel__title">HIVE / HBD</h2>
      </div>
      <div class="market-chart__controls">
        <div class="market-chart__segmented" role="group" :aria-label="$t('marketPriceChart.rangeAria')">
          <button
            v-for="option in ranges"
            :key="option.value"
            type="button"
            :class="{ 'is-active': rangeKey === option.value }"
            :aria-pressed="rangeKey === option.value"
            @click="setRange(option.value)"
          >{{ option.label }}</button>
        </div>
        <div class="market-chart__segmented" role="group" :aria-label="$t('marketPriceChart.styleAria')">
          <button type="button" :class="{ 'is-active': type === 'candles' }" :aria-pressed="type === 'candles'" @click="type = 'candles'">{{ $t('marketPriceChart.candlesStyle') }}</button>
          <button type="button" :class="{ 'is-active': type === 'line' }" :aria-pressed="type === 'line'" @click="type = 'line'">{{ $t('marketPriceChart.lineStyle') }}</button>
        </div>
        <button type="button" class="market-chart__reset" :disabled="!zoomed" @click="resetView">{{ $t('marketPriceChart.resetLabel') }}</button>
      </div>
    </q-card-section>

    <div class="market-chart__readout" aria-live="off">
      <template v-if="readout">
        <span>{{ readout.timeLabel }}</span>
        <span>O <strong>{{ formatPrice(readout.open) }}</strong></span>
        <span>H <strong>{{ formatPrice(readout.high) }}</strong></span>
        <span>L <strong>{{ formatPrice(readout.low) }}</strong></span>
        <span>C <strong>{{ formatPrice(readout.close) }}</strong></span>
        <span>Vol <strong>{{ formatAmount(readout.hive) }}</strong> HIVE</span>
      </template>
      <template v-else>
        <span>{{ lastLabel }}</span>
        <span>EMA 20 <strong>{{ formatPrice(emaNow) }}</strong></span>
        <span>{{ $t('marketPriceChart.zoomHint') }}</span>
      </template>
    </div>

    <div class="market-chart__wrap">
      <div v-if="loading && !candles.length" class="market-chart__skeleton">
        <q-skeleton v-for="i in 5" :key="i" type="text" height="22px" />
      </div>
      <div v-else-if="!candles.length" class="market-chart__empty">
        <q-icon name="show_chart" size="22px" aria-hidden="true" />
        <span>{{ $t('marketPriceChart.empty') }}</span>
      </div>
      <svg
        v-else
        class="market-chart__svg"
        :viewBox="'0 0 ' + width + ' ' + height"
        role="img"
        :aria-label="summaryLabel"
        @wheel.prevent="onWheel"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointerleave="onPointerLeave"
      >
        <defs>
          <linearGradient :id="'chartArea-' + uid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--c-link)" stop-opacity="0.22" />
            <stop offset="100%" stop-color="var(--c-link)" stop-opacity="0" />
          </linearGradient>
        </defs>

        <line
          v-for="tick in priceTicks"
          :key="'py-' + tick.value"
          class="market-chart__grid"
          :x1="plot.left"
          :x2="plot.right"
          :y1="tick.y"
          :y2="tick.y"
        />
        <text
          v-for="tick in priceTicks"
          :key="'pt-' + tick.value"
          class="market-chart__axis"
          :x="plot.right + 8"
          :y="tick.y + 4"
        >{{ formatPrice(tick.value) }}</text>

        <line
          v-for="tick in timeTicks"
          :key="'tx-' + tick.value"
          class="market-chart__grid market-chart__grid--vertical"
          :x1="tick.x"
          :x2="tick.x"
          :y1="plot.top"
          :y2="plot.priceBottom"
        />
        <text
          v-for="tick in timeTicks"
          :key="'tt-' + tick.value"
          class="market-chart__axis"
          :x="tick.x"
          :y="height - 8"
          text-anchor="middle"
        >{{ tick.label }}</text>

        <rect
          v-for="bar in volumeBars"
          :key="'v-' + bar.time"
          class="market-chart__volume"
          :class="bar.up ? 'is-up' : 'is-down'"
          :x="bar.x"
          :y="bar.y"
          :width="bar.width"
          :height="bar.height"
        />

        <template v-if="type === 'candles'">
          <g v-for="candle in geometry" :key="'c-' + candle.time">
            <line
              class="market-chart__wick"
              :class="candle.up ? 'is-up' : 'is-down'"
              :x1="candle.x + candle.width / 2"
              :x2="candle.x + candle.width / 2"
              :y1="candle.highY"
              :y2="candle.lowY"
            />
            <rect
              class="market-chart__body"
              :class="candle.up ? 'is-up' : 'is-down'"
              :x="candle.x"
              :y="candle.bodyY"
              :width="candle.width"
              :height="candle.bodyHeight"
              rx="1"
            />
          </g>
        </template>

        <template v-else>
          <path class="market-chart__area" :d="areaPath" :fill="'url(#chartArea-' + uid + ')'" />
          <path class="market-chart__line" :d="linePath" />
        </template>

        <path v-if="emaPath" class="market-chart__ema" :d="emaPath" />

        <g v-if="hoverPoint">
          <line
            class="market-chart__crosshair"
            :x1="hoverPoint.x"
            :x2="hoverPoint.x"
            :y1="plot.top"
            :y2="plot.priceBottom"
          />
          <line
            class="market-chart__crosshair"
            :x1="plot.left"
            :x2="plot.right"
            :y1="hoverPoint.y"
            :y2="hoverPoint.y"
          />
          <circle class="market-chart__hover-dot" :cx="hoverPoint.x" :cy="hoverPoint.y" r="3.5" />
        </g>

        <circle
          v-if="lastPoint"
          class="market-chart__pulse"
          :cx="lastPoint.x"
          :cy="lastPoint.y"
          r="4"
        />
      </svg>
    </div>

    <q-card-section class="home-panel__footer">
      <span>{{ $t('marketPriceChart.candlesCount', { range: rangeLabel, count: candles.length }) }}</span>
      <span>{{ spreadLabel }}</span>
    </q-card-section>
  </q-card>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import {
  emaSeries,
  formatAmount,
  formatPrice,
  tradeCandles
} from 'src/services/market/market'
import { t } from 'src/i18n'

let chartId = 0

export default {
  name: 'MarketPriceChart',
  props: {
    trades: { type: Array, default: () => [] },
    stats: { type: Object, default: () => ({}) },
    loading: { type: Boolean, default: false }
  },
  data () {
    const id = ++chartId
    return {
      uid: id,
      width: 820,
      height: 320,
      rangeKey: '24H',
      type: 'candles',
      viewStart: null,
      viewEnd: null,
      hoverIndex: null,
      dragging: false,
      dragStartX: 0,
      dragStartView: null,
      plot: { left: 10, right: 750, top: 16, priceBottom: 216, volumeTop: 230, volumeBottom: 270 }
    }
  },
  computed: {
    ranges () {
      return [
        { value: '1H', label: '1H', ms: 60 * 60 * 1000 },
        { value: '6H', label: '6H', ms: 6 * 60 * 60 * 1000 },
        { value: '24H', label: '24H', ms: 24 * 60 * 60 * 1000 },
        { value: 'ALL', label: t('marketPriceChart.rangeAll'), ms: 'all' }
      ]
    },
    rangeMs () {
      return this.ranges.find(range => range.value === this.rangeKey)?.ms || 24 * 60 * 60 * 1000
    },
    allCandles () {
      return tradeCandles(this.trades, { rangeMs: this.rangeMs })
    },
    dataStart () {
      return this.allCandles.length ? this.allCandles[0].time : 0
    },
    dataEnd () {
      return this.allCandles.length ? this.allCandles[this.allCandles.length - 1].time + 1 : 1
    },
    view () {
      const start = this.viewStart ?? this.dataStart
      const end = this.viewEnd ?? this.dataEnd
      return { start, end: Math.max(end, start + 1) }
    },
    zoomed () {
      return this.viewStart !== null || this.viewEnd !== null
    },
    candles () {
      if (!this.zoomed) return this.allCandles
      return this.allCandles.filter(candle => candle.time >= this.view.start && candle.time <= this.view.end)
    },
    candlesForEma () {
      return this.allCandles
    },
    emaAll () {
      return emaSeries(this.candlesForEma.map(candle => candle.close), 20)
    },
    emaNow () {
      return this.emaAll.length ? this.emaAll[this.emaAll.length - 1] : null
    },
    priceRange () {
      const rows = this.candles.length ? this.candles : this.allCandles
      if (!rows.length) return { min: 0, max: 1 }
      const min = Math.min(...rows.map(candle => candle.low))
      const max = Math.max(...rows.map(candle => candle.high))
      const span = max - min
      const pad = span > 0 ? span * 0.12 : max * 0.005
      return { min: Math.max(0, min - pad), max: max + pad }
    },
    geometry () {
      const span = this.view.end - this.view.start
      const width = this.plot.right - this.plot.left
      const priceSpan = this.priceRange.max - this.priceRange.min
      const step = this.candles.length > 1 ? width / (this.candles.length - 1) : width
      const bodyWidth = Math.max(2, Math.min(14, step * 0.62))
      return this.candles.map(candle => {
        const x = this.plot.left + ((candle.time - this.view.start) / span) * width
        const y = value => this.plot.priceBottom - ((value - this.priceRange.min) / priceSpan) * (this.plot.priceBottom - this.plot.top)
        const highY = y(candle.high)
        const lowY = y(candle.low)
        const openY = y(candle.open)
        const closeY = y(candle.close)
        return {
          ...candle,
          x: x - bodyWidth / 2,
          width: bodyWidth,
          highY,
          lowY,
          bodyY: Math.min(openY, closeY),
          bodyHeight: Math.max(1.5, Math.abs(closeY - openY)),
          up: candle.close >= candle.open
        }
      })
    },
    volumeMax () {
      return this.candles.reduce((max, candle) => Math.max(max, candle.hive), 0)
    },
    volumeBars () {
      const max = this.volumeMax
      if (!(max > 0)) return []
      return this.geometry.map(candle => {
        const height = ((candle.hive / max) * (this.plot.volumeBottom - this.plot.volumeTop)) || 1
        return {
          time: candle.time,
          x: candle.x,
          width: candle.width,
          y: this.plot.volumeBottom - height,
          height,
          up: candle.up
        }
      })
    },
    linePath () {
      if (!this.geometry.length) return ''
      return this.geometry.map((candle, index) => {
        const x = candle.x + candle.width / 2
        const y = this.plot.priceBottom - ((candle.close - this.priceRange.min) / (this.priceRange.max - this.priceRange.min)) * (this.plot.priceBottom - this.plot.top)
        return (index ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)
      }).join(' ')
    },
    areaPath () {
      if (!this.linePath) return ''
      return this.linePath + ' L' + (this.geometry[this.geometry.length - 1].x + this.geometry[this.geometry.length - 1].width / 2).toFixed(1) + ' ' + this.plot.priceBottom + ' L' + (this.geometry[0].x + this.geometry[0].width / 2).toFixed(1) + ' ' + this.plot.priceBottom + ' Z'
    },
    emaPath () {
      if (!this.emaAll.length) return ''
      const span = this.view.end - this.view.start
      const width = this.plot.right - this.plot.left
      const priceSpan = this.priceRange.max - this.priceRange.min
      const points = []
      this.allCandles.forEach((candle, index) => {
        if (candle.time < this.view.start || candle.time > this.view.end) return
        const value = this.emaAll[index]
        if (!Number.isFinite(value)) return
        const x = this.plot.left + ((candle.time - this.view.start) / span) * width
        const y = this.plot.priceBottom - ((value - this.priceRange.min) / priceSpan) * (this.plot.priceBottom - this.plot.top)
        points.push((points.length ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1))
      })
      return points.join(' ')
    },
    priceTicks () {
      const span = this.priceRange.max - this.priceRange.min
      return [0, 1, 2, 3].map(index => {
        const value = this.priceRange.min + span * (index / 3)
        return {
          value,
          y: this.plot.priceBottom - ((value - this.priceRange.min) / span) * (this.plot.priceBottom - this.plot.top)
        }
      })
    },
    timeTicks () {
      const span = this.view.end - this.view.start
      const width = this.plot.right - this.plot.left
      return [0, 1, 2, 3, 4].map(index => {
        const value = this.view.start + span * (index / 4)
        return {
          value,
          x: this.plot.left + width * (index / 4),
          label: this.formatTick(value, span)
        }
      })
    },
    lastPoint () {
      if (!this.geometry.length) return null
      const candle = this.geometry[this.geometry.length - 1]
      return {
        x: candle.x + candle.width / 2,
        y: this.plot.priceBottom - ((candle.close - this.priceRange.min) / (this.priceRange.max - this.priceRange.min)) * (this.plot.priceBottom - this.plot.top)
      }
    },
    hoverPoint () {
      if (this.hoverIndex === null || !this.geometry.length) return null
      const candle = this.geometry[this.hoverIndex]
      if (!candle) return null
      return {
        x: candle.x + candle.width / 2,
        y: this.plot.priceBottom - ((candle.close - this.priceRange.min) / (this.priceRange.max - this.priceRange.min)) * (this.plot.priceBottom - this.plot.top)
      }
    },
    readout () {
      if (this.hoverIndex === null) return null
      const candle = this.candles[this.hoverIndex]
      if (!candle) return null
      return {
        ...candle,
        timeLabel: this.formatCandleTime(candle.time)
      }
    },
    lastLabel () {
      const candle = this.candles[this.candles.length - 1]
      return candle ? t('marketPriceChart.last', { time: this.formatCandleTime(candle.time) }) : t('marketPriceChart.noTrades')
    },
    rangeLabel () {
      return this.ranges.find(range => range.value === this.rangeKey)?.label || this.rangeKey
    },
    spreadLabel () {
      return this.stats.spreadPercent === null || this.stats.spreadPercent === undefined
        ? t('marketPriceChart.spreadNone')
        : t('marketPriceChart.spread', { percent: this.stats.spreadPercent.toFixed(2) })
    },
    summaryLabel () {
      const last = this.candles[this.candles.length - 1]
      return last
        ? t('marketPriceChart.summary', { range: this.rangeLabel, price: formatPrice(last.close), count: this.candles.length })
        : t('marketPriceChart.summaryEmpty')
    }
  },
  watch: {
    rangeKey () {
      this.resetView()
    }
  },
  methods: {
    formatPrice,
    formatAmount,
    setRange (value) {
      this.rangeKey = value
    },
    resetView () {
      this.viewStart = null
      this.viewEnd = null
      this.hoverIndex = null
    },
    formatTick (value, span) {
      if (span > 36 * 60 * 60 * 1000) return dayjs.utc(value).format('D MMM')
      if (span > 6 * 60 * 60 * 1000) return dayjs.utc(value).format('HH:mm')
      return dayjs.utc(value).format('HH:mm')
    },
    formatCandleTime (value) {
      return dayjs.utc(value).format('D MMM HH:mm')
    },
    pointerX (event) {
      const rect = event.currentTarget.getBoundingClientRect()
      return ((event.clientX - rect.left) / rect.width) * this.width
    },
    pointerY (event) {
      const rect = event.currentTarget.getBoundingClientRect()
      return ((event.clientY - rect.top) / rect.height) * this.height
    },
    nearestIndex (x) {
      if (!this.geometry.length) return null
      let best = 0
      let bestDistance = Infinity
      this.geometry.forEach((candle, index) => {
        const centre = candle.x + candle.width / 2
        const distance = Math.abs(centre - x)
        if (distance < bestDistance) {
          best = index
          bestDistance = distance
        }
      })
      return best
    },
    onPointerDown (event) {
      if (!this.candles.length) return
      this.dragging = true
      this.dragStartX = this.pointerX(event)
      this.dragStartView = { start: this.view.start, end: this.view.end }
      if (event.currentTarget.setPointerCapture) event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove (event) {
      if (!this.candles.length) return
      if (this.dragging && this.dragStartView) {
        const span = this.dragStartView.end - this.dragStartView.start
        const width = this.plot.right - this.plot.left
        const shift = ((this.pointerX(event) - this.dragStartX) / width) * span
        this.setView(this.dragStartView.start - shift, this.dragStartView.end - shift)
        return
      }
      this.hoverIndex = this.nearestIndex(this.pointerX(event))
    },
    onPointerUp () {
      this.dragging = false
      this.dragStartView = null
    },
    onPointerLeave () {
      this.dragging = false
      this.dragStartView = null
      this.hoverIndex = null
    },
    onWheel (event) {
      if (!this.candles.length) return
      const cursorX = this.pointerX(event)
      const width = this.plot.right - this.plot.left
      const ratio = Math.min(1, Math.max(0, (cursorX - this.plot.left) / width))
      const span = this.view.end - this.view.start
      const factor = event.deltaY > 0 ? 1.3 : 0.77
      const nextSpan = Math.max(60 * 1000, Math.min(this.dataEnd - this.dataStart, span * factor))
      const cursorTime = this.view.start + span * ratio
      this.setView(cursorTime - nextSpan * ratio, cursorTime + nextSpan * (1 - ratio))
    },
    setView (start, end) {
      let nextStart = start
      let nextEnd = end
      if (nextEnd - nextStart >= this.dataEnd - this.dataStart) {
        this.viewStart = null
        this.viewEnd = null
        return
      }
      if (nextStart < this.dataStart) {
        nextEnd += this.dataStart - nextStart
        nextStart = this.dataStart
      }
      if (nextEnd > this.dataEnd) {
        nextStart -= nextEnd - this.dataEnd
        nextEnd = this.dataEnd
      }
      this.viewStart = Math.max(this.dataStart, nextStart)
      this.viewEnd = Math.min(this.dataEnd, nextEnd)
    }
  }
}
</script>

<style scoped>
.market-chart__controls {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.market-chart__segmented {
  display: flex;
  gap: 1px;
  padding: 1px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
}

.market-chart__segmented button,
.market-chart__reset {
  padding: 0.12rem 0.42rem;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
}

.market-chart__segmented button.is-active {
  background: var(--c-surface-1);
  color: var(--c-text);
}

.market-chart__reset {
  border: 1px solid var(--border-subtle);
}

.market-chart__reset:disabled {
  opacity: 0.4;
  cursor: default;
}

.market-chart__readout {
  display: flex;
  align-items: baseline;
  gap: 0.7rem;
  flex-wrap: wrap;
  padding: 0.35rem 0.65rem;
  border-bottom: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.market-chart__readout strong {
  color: var(--c-text-soft);
  font-weight: 600;
}

.market-chart__wrap {
  position: relative;
  padding: 0.4rem 0.5rem 0.2rem;
}

.market-chart__svg {
  display: block;
  width: 100%;
  height: auto;
  touch-action: none;
  cursor: crosshair;
}

.market-chart__grid {
  stroke: color-mix(in srgb, var(--c-text) 7%, transparent);
  stroke-width: 1;
}

.market-chart__grid--vertical {
  stroke-dasharray: 2 4;
}

.market-chart__axis {
  fill: var(--c-text-faint);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.market-chart__wick {
  stroke-width: 1.2;
}

.market-chart__body {
  stroke-width: 0;
}

.market-chart__volume {
  opacity: 0.32;
}

.market-chart__wick.is-up,
.market-chart__body.is-up,
.market-chart__volume.is-up {
  stroke: var(--c-positive);
  fill: var(--c-positive);
}

.market-chart__wick.is-down,
.market-chart__body.is-down,
.market-chart__volume.is-down {
  stroke: var(--c-negative);
  fill: var(--c-negative);
}

.market-chart__line {
  fill: none;
  stroke: var(--c-link);
  stroke-width: 1.6;
}

.market-chart__ema {
  fill: none;
  stroke: var(--c-warning);
  stroke-width: 1.2;
  stroke-dasharray: 3 3;
  opacity: 0.85;
}

.market-chart__crosshair {
  stroke: color-mix(in srgb, var(--c-text) 30%, transparent);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}

.market-chart__hover-dot {
  fill: var(--c-link);
  stroke: var(--c-bg);
  stroke-width: 1.5;
}

.market-chart__pulse {
  fill: var(--c-link);
  stroke: var(--c-bg);
  stroke-width: 1.5;
  animation: chartPulse 2s ease-out infinite;
  transform-box: fill-box;
  transform-origin: center;
}

@keyframes chartPulse {
  0% { opacity: 1; transform: scale(1); }
  70% { opacity: 0.35; transform: scale(2.4); }
  100% { opacity: 0; transform: scale(2.8); }
}

.market-chart__skeleton {
  display: flex;
  flex-direction: column;
  justify-content: space-around;
  gap: 0.4rem;
  min-height: 240px;
  padding: 0.8rem 0.6rem;
}

.market-chart__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 240px;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

@media (prefers-reduced-motion: reduce) {
  .market-chart__pulse {
    animation: none;
  }
}
</style>
