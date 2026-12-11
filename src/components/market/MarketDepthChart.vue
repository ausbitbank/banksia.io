<template>
  <q-card flat bordered class="home-card home-panel market-depth-chart">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">Liquidity</div>
        <h2 class="home-panel__title">Depth chart</h2>
      </div>
      <div class="market-depth-chart__controls">
        <div class="market-depth-chart__segmented" role="group" aria-label="Depth window">
          <button
            v-for="option in windows"
            :key="option.value"
            type="button"
            :class="{ 'is-active': windowKey === option.value }"
            :aria-pressed="windowKey === option.value"
            @click="windowKey = option.value"
          >{{ option.label }}</button>
        </div>
        <button
          type="button"
          class="market-depth-chart__toggle"
          :class="{ 'is-active': useLogPrice }"
          :aria-pressed="useLogPrice"
          @click="logPrice = !logPrice"
        >Log price</button>
        <button
          type="button"
          class="market-depth-chart__toggle"
          :class="{ 'is-active': logDepth }"
          :aria-pressed="logDepth"
          @click="logDepth = !logDepth"
        >Log depth</button>
      </div>
    </q-card-section>

    <div class="market-depth-chart__readout">
      <template v-if="hover">
        <span :class="hover.side === 'buy' ? 'is-ask' : 'is-bid'">{{ hover.side === 'buy' ? 'Ask' : 'Bid' }}</span>
        <span>{{ formatPrice(hover.price) }} HBD</span>
        <span>Cumulative <strong>{{ formatAmount(hover.cumulativeHive) }}</strong> HIVE</span>
      </template>
      <template v-else>
        <span>{{ windowLabel }} · click a level to use its price</span>
        <span>{{ asks.length }} asks / {{ bids.length }} bids</span>
      </template>
    </div>

    <div class="market-depth-chart__wrap">
      <div v-if="loading && !hasBook" class="market-depth-chart__skeleton">
        <q-skeleton v-for="i in 4" :key="i" type="text" height="20px" />
      </div>
      <div v-else-if="!hasBook" class="market-depth-chart__empty">
        <q-icon name="water" size="22px" aria-hidden="true" />
        <span>The order book is empty.</span>
      </div>
      <svg
        v-else
        class="market-depth-chart__svg"
        :viewBox="'0 0 ' + width + ' ' + height"
        role="img"
        :aria-label="summaryLabel"
        @mousemove="onMove"
        @mouseleave="hover = null"
        @click="onClick"
      >
        <line
          v-for="tick in depthTicks"
          :key="'dy-' + tick.value"
          class="market-depth-chart__grid"
          :x1="plot.left"
          :x2="plot.right"
          :y1="tick.y"
          :y2="tick.y"
        />
        <text
          v-for="tick in depthTicks"
          :key="'dt-' + tick.value"
          class="market-depth-chart__axis"
          :x="plot.left - 6"
          :y="tick.y + 3"
          text-anchor="end"
        >{{ formatAmount(tick.value, 0) }}</text>

        <line
          v-for="tick in priceTicks"
          :key="'px-' + tick.value"
          class="market-depth-chart__grid market-depth-chart__grid--vertical"
          :x1="tick.x"
          :x2="tick.x"
          :y1="plot.top"
          :y2="plot.bottom"
        />
        <text
          v-for="tick in priceTicks"
          :key="'pt-' + tick.value"
          class="market-depth-chart__axis"
          :x="tick.x"
          :y="height - 8"
          text-anchor="middle"
        >{{ formatPrice(tick.value) }}</text>

        <path class="market-depth-chart__area is-bid" :d="bidsArea" />
        <path class="market-depth-chart__area is-ask" :d="asksArea" />
        <path class="market-depth-chart__step is-bid" :d="bidsPath" />
        <path class="market-depth-chart__step is-ask" :d="asksPath" />

        <line
          class="market-depth-chart__mid"
          :x1="midX"
          :x2="midX"
          :y1="plot.top"
          :y2="plot.bottom"
        />
        <text
          class="market-depth-chart__axis market-depth-chart__mid-label"
          :x="midX"
          :y="plot.top + 8"
          text-anchor="middle"
        >{{ formatPrice(mid) }}</text>

        <g v-if="hover">
          <line
            class="market-depth-chart__crosshair"
            :x1="hover.x"
            :x2="hover.x"
            :y1="plot.top"
            :y2="plot.bottom"
          />
          <circle
            class="market-depth-chart__dot"
            :class="hover.side === 'buy' ? 'is-ask' : 'is-bid'"
            :cx="hover.x"
            :cy="hover.y"
            r="3.5"
          />
        </g>
      </svg>
    </div>

    <q-card-section class="home-panel__footer">
      <span>{{ windowLabel }} · {{ rangeLabel }}</span>
      <span>{{ spreadLabel }}</span>
    </q-card-section>
  </q-card>
</template>

<script>
import {
  formatAmount,
  formatPrice,
  numberOrNull
} from 'src/services/market/market'

export default {
  name: 'MarketDepthChart',
  props: {
    book: { type: Object, default: () => ({ asks: [], bids: [] }) },
    stats: { type: Object, default: () => ({}) },
    loading: { type: Boolean, default: false }
  },
  emits: ['select'],
  data () {
    return {
      width: 820,
      height: 280,
      windowKey: '5',
      logPrice: false,
      logDepth: false,
      hover: null,
      windows: [
        { value: '2', label: '±2%', pct: 2 },
        { value: '5', label: '±5%', pct: 5 },
        { value: '10', label: '±10%', pct: 10 },
        { value: 'full', label: 'Full book', pct: null }
      ],
      plot: { left: 48, right: 806, top: 18, bottom: 250 }
    }
  },
  computed: {
    mid () {
      return numberOrNull(this.stats.mid) || numberOrNull(this.stats.latest) || 0
    },
    pct () {
      return this.windows.find(window => window.value === this.windowKey)?.pct ?? null
    },
    useLogPrice () {
      return this.logPrice || this.windowKey === 'full'
    },
    hasBook () {
      return this.book.asks.length > 0 || this.book.bids.length > 0
    },
    asks () {
      if (!this.mid) return []
      return this.book.asks
        .filter(level => this.pct === null || level.price <= this.mid * (1 + this.pct / 100))
        .slice(0, this.pct === null ? 500 : 120)
    },
    bids () {
      if (!this.mid) return []
      return this.book.bids
        .filter(level => this.pct === null || level.price >= this.mid * (1 - this.pct / 100))
        .slice(0, this.pct === null ? 500 : 120)
    },
    priceBounds () {
      const prices = [this.mid, ...this.asks.map(level => level.price), ...this.bids.map(level => level.price)]
        .filter(price => price > 0)
      if (!prices.length) return { min: 0, max: 1 }
      const min = Math.min(...prices)
      const max = Math.max(...prices)
      if (min === max) return { min: min * 0.99, max: max * 1.01 }
      return { min, max }
    },
    maxDepth () {
      const lastAsk = this.asks.length ? this.asks[this.asks.length - 1].cumulativeHive : 0
      const lastBid = this.bids.length ? this.bids[this.bids.length - 1].cumulativeHive : 0
      return Math.max(lastAsk, lastBid, 1)
    },
    xScale () {
      const min = this.priceBounds.min
      const max = this.priceBounds.max
      const left = this.plot.left
      const right = this.plot.right
      if (this.useLogPrice) {
        const logMin = Math.log10(Math.max(min, 1e-9))
        const logMax = Math.log10(Math.max(max, 1e-9))
        const span = logMax - logMin || 1
        return price => left + ((Math.log10(Math.max(price, 1e-9)) - logMin) / span) * (right - left)
      }
      const span = max - min || 1
      return price => left + ((price - min) / span) * (right - left)
    },
    yScale () {
      const top = this.plot.top
      const bottom = this.plot.bottom
      const max = this.maxDepth
      if (this.logDepth) {
        const logMax = Math.log10(Math.max(max, 1))
        return value => bottom - (Math.log10(Math.max(value, 1)) / logMax) * (bottom - top)
      }
      return value => bottom - (value / max) * (bottom - top)
    },
    midX () {
      return this.xScale(this.mid)
    },
    asksPath () {
      return this.stepPath(this.asks)
    },
    bidsPath () {
      return this.stepPath(this.bids)
    },
    asksArea () {
      return this.areaPath(this.asksPath, this.asks)
    },
    bidsArea () {
      return this.areaPath(this.bidsPath, this.bids)
    },
    depthTicks () {
      const values = this.logDepth
        ? [...[1, 10, 100, 1000].filter(value => value < this.maxDepth), this.maxDepth]
        : [0, this.maxDepth / 3, (this.maxDepth * 2) / 3, this.maxDepth]
      return values.map(value => ({ value, y: this.yScale(value) }))
    },
    priceTicks () {
      const min = this.priceBounds.min
      const max = this.priceBounds.max
      const values = this.useLogPrice
        ? [0, 1, 2, 3, 4].map(index => 10 ** (Math.log10(min) + (Math.log10(max) - Math.log10(min)) * (index / 4)))
        : [0, 1, 2, 3, 4].map(index => min + (max - min) * (index / 4))
      return values.map(value => ({ value, x: this.xScale(value) }))
    },
    rangeLabel () {
      return formatPrice(this.priceBounds.min) + ' – ' + formatPrice(this.priceBounds.max) + ' HBD'
    },
    spreadLabel () {
      return this.stats.spreadPercent === null || this.stats.spreadPercent === undefined
        ? 'Spread —'
        : 'Spread ' + this.stats.spreadPercent.toFixed(2) + '%'
    },
    windowLabel () {
      return this.windows.find(window => window.value === this.windowKey)?.label || this.windowKey
    },
    summaryLabel () {
      return 'Order book depth chart, ' + this.windowLabel + ', ' + this.asks.length + ' asks and ' + this.bids.length + ' bids, mid ' + formatPrice(this.mid) + ' HBD per HIVE.'
    }
  },
  methods: {
    formatPrice,
    formatAmount,
    stepPath (levels) {
      if (!levels.length) return ''
      const midX = this.midX
      const y0 = this.plot.bottom
      let d = 'M' + midX.toFixed(1) + ' ' + y0.toFixed(1)
      let previous = 0
      for (const level of levels) {
        const x = this.xScale(level.price)
        d += ' L' + x.toFixed(1) + ' ' + this.yScale(previous).toFixed(1)
        d += ' L' + x.toFixed(1) + ' ' + this.yScale(level.cumulativeHive).toFixed(1)
        previous = level.cumulativeHive
      }
      return d
    },
    areaPath (path, levels) {
      if (!path || !levels.length) return ''
      const last = levels[levels.length - 1]
      const lastX = this.xScale(last.price)
      return path + ' L' + lastX.toFixed(1) + ' ' + this.plot.bottom + ' L' + this.midX.toFixed(1) + ' ' + this.plot.bottom + ' Z'
    },
    onMove (event) {
      if (!this.hasBook) return
      const rect = event.currentTarget.getBoundingClientRect()
      const x = ((event.clientX - rect.left) / rect.width) * this.width
      const asks = this.asks.map(level => ({ ...level, side: 'buy', x: this.xScale(level.price) }))
      const bids = this.bids.map(level => ({ ...level, side: 'sell', x: this.xScale(level.price) }))
      const rows = [...asks, ...bids]
      if (!rows.length) return
      let best = rows[0]
      let distance = Math.abs(best.x - x)
      for (const row of rows) {
        const next = Math.abs(row.x - x)
        if (next < distance) {
          best = row
          distance = next
        }
      }
      this.hover = {
        ...best,
        y: this.yScale(best.cumulativeHive)
      }
    },
    onClick () {
      if (!this.hover) return
      this.$emit('select', { price: this.hover.price, side: this.hover.side })
    }
  }
}
</script>

<style scoped>
.market-depth-chart__controls {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.market-depth-chart__segmented {
  display: flex;
  gap: 1px;
  padding: 1px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
}

.market-depth-chart__segmented button,
.market-depth-chart__toggle {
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

.market-depth-chart__segmented button.is-active,
.market-depth-chart__toggle.is-active {
  background: var(--c-surface-1);
  color: var(--c-text);
}

.market-depth-chart__toggle {
  border: 1px solid var(--border-subtle);
}

.market-depth-chart__readout {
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

.market-depth-chart__readout strong {
  color: var(--c-text-soft);
  font-weight: 600;
}

.market-depth-chart__readout .is-ask {
  color: var(--c-negative);
}

.market-depth-chart__readout .is-bid {
  color: var(--c-positive);
}

.market-depth-chart__wrap {
  padding: 0.4rem 0.5rem 0.2rem;
}

.market-depth-chart__svg {
  display: block;
  width: 100%;
  height: auto;
  cursor: crosshair;
}

.market-depth-chart__grid {
  stroke: color-mix(in srgb, var(--c-text) 7%, transparent);
  stroke-width: 1;
}

.market-depth-chart__grid--vertical {
  stroke-dasharray: 2 4;
}

.market-depth-chart__axis {
  fill: var(--c-text-faint);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.market-depth-chart__mid-label {
  fill: var(--c-text-subtle);
  font-weight: 600;
}

.market-depth-chart__step {
  fill: none;
  stroke-width: 1.6;
}

.market-depth-chart__step.is-ask {
  stroke: var(--c-negative);
}

.market-depth-chart__step.is-bid {
  stroke: var(--c-positive);
}

.market-depth-chart__area {
  opacity: 0.12;
}

.market-depth-chart__area.is-ask {
  fill: var(--c-negative);
}

.market-depth-chart__area.is-bid {
  fill: var(--c-positive);
}

.market-depth-chart__mid {
  stroke: color-mix(in srgb, var(--c-text) 32%, transparent);
  stroke-width: 1;
  stroke-dasharray: 4 4;
}

.market-depth-chart__crosshair {
  stroke: color-mix(in srgb, var(--c-text) 32%, transparent);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}

.market-depth-chart__dot {
  stroke: var(--c-bg);
  stroke-width: 1.5;
}

.market-depth-chart__dot.is-ask {
  fill: var(--c-negative);
}

.market-depth-chart__dot.is-bid {
  fill: var(--c-positive);
}

.market-depth-chart__skeleton {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.8rem 0.6rem;
}

.market-depth-chart__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 200px;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}
</style>
