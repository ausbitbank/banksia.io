<template>
  <div class="node-compare">
    <div class="node-compare__scroll">
      <table class="node-compare__table">
        <caption class="node-compare__caption">
          {{ $t('nodeCompareTable.caption') }}
        </caption>
        <thead>
          <tr>
            <th scope="col">{{ $t('nodeCompareTable.column.node') }}</th>
            <th scope="col">{{ $t('nodeCompareTable.column.status') }}</th>
            <th scope="col">{{ $t('nodeCompareTable.column.typical') }}</th>
            <th scope="col">{{ $t('nodeCompareTable.column.now') }}</th>
            <th scope="col">{{ $t('nodeCompareTable.column.type') }}</th>
            <th scope="col">{{ $t('nodeCompareTable.column.head') }}</th>
            <th scope="col">{{ $t('nodeCompareTable.column.headAge') }}</th>
            <th scope="col">{{ $t('nodeCompareTable.column.version') }}</th>
            <th scope="col">{{ $t('nodeCompareTable.column.beacon') }}</th>
            <th scope="col">{{ $t('nodeCompareTable.column.uptime') }}</th>
            <th scope="col">{{ $t('nodeCompareTable.column.apps') }}</th>
            <th scope="col">{{ $t('nodeCompareTable.column.features') }}</th>
            <th scope="col"><span class="node-compare__sr">{{ $t('nodeCompareTable.column.actions') }}</span></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="node in nodes"
            :key="node.url"
            :class="[
              'node-compare__row',
              'node-compare__row--' + statusFor(node).key,
              { 'is-active': node.url === activeNode }
            ]"
          >
            <th scope="row" class="node-compare__name">
              <span class="node-compare__host">{{ prettyUrl(node.url) }}</span>
              <span class="node-compare__tags">
                <q-badge v-if="node.fallback" color="blue-grey-8" text-color="white">{{ $t('nodeCompareTable.tagFallback') }}</q-badge>
                <q-badge v-else color="grey-9" text-color="white">{{ $t('nodeCompareTable.tagWatch') }}</q-badge>
                <q-badge v-if="isPartialFeature(node)" color="orange-9" text-color="black" :title="$t('nodeCompareTable.limitedApi')">{{ $t('nodeCompareTable.tagPartial') }}</q-badge>
              </span>
            </th>
            <td>
              <span class="node-compare__status" :class="'is-' + statusFor(node).key">
                {{ statusFor(node).label }}
              </span>
            </td>
            <td class="num">{{ formatLatency(typicalFor(node)) }}</td>
            <td class="num">{{ node.ok ? formatLatency(node.latency) : '—' }}</td>
            <td>{{ node.nodeType || '—' }}</td>
            <td class="num">{{ node.ok ? formatCount(node.head) : '—' }}</td>
            <td class="num">{{ node.ok ? formatHeadAge(headAge(node.headTime)) : '—' }}</td>
            <td>
              <q-badge
                v-if="node.version"
                :color="versionState(node) === 'mismatch' ? 'orange-9' : 'green-9'"
                :text-color="versionState(node) === 'mismatch' ? 'black' : 'white'"
                :title="versionState(node) === 'mismatch' ? $t('nodeCompareTable.versionMismatch') : $t('nodeCompareTable.versionMatch')"
              >
                v{{ node.version }}
              </q-badge>
              <span v-else class="node-compare__muted">{{ node.versionMissing ? $t('nodeCompareTable.na') : '—' }}</span>
            </td>
            <td>
              <span v-if="node.beacon" class="node-compare__score" :class="'is-' + beaconStatusFor(node).key">
                {{ node.beacon.score }}<small>/100</small>
              </span>
              <span v-else class="node-compare__muted">—</span>
            </td>
            <td class="num">{{ node.beacon ? formatPercent(node.beacon.uptime, { digits: 0 }) : '—' }}</td>
            <td class="num">{{ node.beacon ? formatApps(node.beacon) : '—' }}</td>
            <td class="node-compare__features">
              <template v-if="node.beacon">
                <span
                  v-for="feature in node.beacon.features"
                  :key="feature"
                  class="node-compare__feature"
                  :title="featureLabel(feature)"
                >{{ featureLabel(feature) }}</span>
                <span v-if="!node.beacon.features.length" class="node-compare__muted">{{ $t('nodeCompareTable.none') }}</span>
              </template>
              <span v-else class="node-compare__muted">—</span>
            </td>
            <td class="node-compare__actions">
              <q-btn
                v-if="node.url !== activeNode"
                flat
                dense
                no-caps
                color="primary"
                :label="$t('nodeCompareTable.use')"
                :disable="!node.ok"
                :aria-label="$t('nodeCompareTable.useNodeAria', { node: prettyUrl(node.url) })"
                @click="$emit('use', node)"
              />
              <q-icon v-else name="star" color="primary" size="16px" :aria-label="$t('nodeCompareTable.activeNode')" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.node-compare__scroll {
  overflow-x: auto;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.node-compare__table {
  width: 100%;
  border-collapse: collapse;
  min-width: 960px;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
}

.node-compare__caption {
  caption-side: top;
  padding: 0.6rem 0.9rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-align: left;
}

.node-compare__table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 0.45rem 0.55rem;
  background: var(--c-surface-3);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-align: left;
  text-transform: uppercase;
  white-space: nowrap;
}

.node-compare__row th,
.node-compare__row td {
  padding: 0.5rem 0.55rem;
  border-top: 1px solid var(--border-subtle);
  vertical-align: top;
}

.node-compare__row--offline {
  box-shadow: inset 3px 0 0 color-mix(in srgb, var(--c-negative) 75%, transparent);
}

.node-compare__row--behind {
  box-shadow: inset 3px 0 0 color-mix(in srgb, var(--c-warning) 70%, transparent);
}

.node-compare__row.is-active {
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
}

.node-compare__name {
  font-weight: 400;
  text-align: left;
}

.node-compare__host {
  display: block;
  color: var(--c-text);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.node-compare__tags {
  display: inline-flex;
  gap: 0.25rem;
  margin-top: 0.2rem;
}

.node-compare__tags :deep(.q-badge) {
  font-size: var(--fs-2xs);
}

.node-compare__status {
  font-weight: 600;
  white-space: nowrap;
}

.node-compare__status.is-ok {
  color: var(--c-positive);
}

.node-compare__status.is-behind {
  color: var(--c-warning);
}

.node-compare__status.is-offline {
  color: var(--c-negative);
}

.node-compare__status.is-unknown {
  color: var(--c-text-subtle);
}

.node-compare__row .num {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.node-compare__muted {
  color: var(--c-text-faint);
}

.node-compare__score {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.node-compare__score small {
  color: var(--c-text-faint);
  font-weight: 400;
}

.node-compare__score.is-ok {
  color: var(--c-positive);
}

.node-compare__score.is-watch {
  color: var(--c-focus);
}

.node-compare__score.is-warning {
  color: var(--c-warning);
}

.node-compare__score.is-critical {
  color: var(--c-negative);
}

.node-compare__features {
  min-width: 150px;
  max-width: 240px;
}

.node-compare__feature {
  display: inline-block;
  margin: 0 0.2rem 0.2rem 0;
  padding: 0.05rem 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.node-compare__actions {
  text-align: right;
}

.node-compare__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>

<script>
import { formatPercent } from 'src/utils/format'
import {
  beaconStatus,
  formatCount,
  formatHeadAge,
  formatLatency,
  featureLabel,
  headAge,
  nodeStatus,
  versionStatus
} from 'src/services/network'
import { PARTIAL_FEATURE_NODES } from 'src/services/hive/hiveNodes'

export default {
  name: 'NodeCompareTable',
  props: {
    nodes: { type: Array, default: () => [] },
    activeNode: { type: String, default: '' },
    expectedVersion: { type: String, default: '' },
    typicalFor: { type: Function, default: node => node?.latency }
  },
  emits: ['use'],
  methods: {
    formatLatency,
    formatCount,
    formatPercent,
    formatHeadAge,
    featureLabel,
    headAge,
    statusFor (node) {
      return nodeStatus(node)
    },
    beaconStatusFor (node) {
      return beaconStatus(node.beacon)
    },
    versionState (node) {
      return versionStatus(node.version, this.expectedVersion)
    },
    isPartialFeature (node) {
      return PARTIAL_FEATURE_NODES.includes(node.url)
    },
    formatApps (beacon) {
      const total = Number(beacon.appsSuccess) + Number(beacon.appsFail)
      if (!total) return '—'
      return beacon.appsSuccess + '/' + total
    },
    prettyUrl (url) {
      return String(url || '').replace(/^https?:\/\//, '').replace(/\/+$/, '')
    }
  }
}
</script>
