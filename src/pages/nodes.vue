<template>
  <q-page class="net-page">
    <div class="net-shell">
      <header class="net-head">
        <div class="net-head__text">
          <div class="net-eyebrow">
            <span class="home-live-dot" :class="{ 'is-live': !currentState.loading && summary.healthyCount }" aria-hidden="true"></span>
            {{ $t('nodesPage.infrastructure') }} · {{ $t(activeConfig.eyebrowKey) }}
          </div>
          <h1 class="net-head__title">{{ $t(activeConfig.titleKey) }}</h1>
          <p class="net-intro">{{ $t(activeConfig.introKey) }}</p>
        </div>
        <div class="net-actions">
          <q-btn-toggle
            v-model="activeNetwork"
            no-caps
            dense
            outline
            toggle-color="primary"
            :options="networkOptions"
            :aria-label="$t('nodesPage.networkAria')"
            @update:model-value="switchNetwork"
          />
          <q-btn no-caps outline color="primary" icon="bolt" :label="$t('nodesPage.autoSelectFastest')" :disable="!summary.fastest" @click="selectFastest" />
          <q-spinner v-if="currentState.loading" size="1.2rem" color="primary" aria-hidden="true" />
          <q-btn flat round dense icon="refresh" :aria-label="$t('nodesPage.recheckAllAria', { network: activeConfig.label })" :title="$t('nodesPage.recheckAllAria', { network: activeConfig.label })" @click="checkNetwork(activeNetwork, { force: true })" />
        </div>
      </header>

      <div class="net-stat-grid">
        <health-stat-card
          v-for="card in statCards"
          :key="card.label"
          v-bind="card"
        />
      </div>

      <section class="net-section" aria-labelledby="node-status-title">
        <div class="net-section__head">
          <div>
            <h2 id="node-status-title" class="net-section__title">{{ $t('nodesPage.statusTitle') }}</h2>
            <span class="net-section__hint">
              {{ $t('nodesPage.statusHint', { samples: maxSamples }) }}
            </span>
          </div>
          <span v-if="summary.fastest" class="net-chip net-chip--ok">
            <q-icon name="bolt" size="14px" aria-hidden="true" />
            {{ $t('nodesPage.fastestChip', { url: prettyUrl(summary.fastest.url) }) }}
          </span>
        </div>

        <div class="node-toolbar">
          <q-input
            v-model="search"
            dense
            outlined
            clearable
            :placeholder="$t('nodesPage.filterPlaceholder')"
            :aria-label="$t('nodesPage.filterAria')"
            class="node-toolbar__search"
          >
            <template #prepend>
              <q-icon name="search" size="18px" aria-hidden="true" />
            </template>
          </q-input>
          <q-select
            v-model="filter"
            dense
            outlined
            emit-value
            map-options
            :options="filterOptions"
            :label="$t('nodesPage.showLabel')"
            class="node-toolbar__select"
          />
          <q-select
            v-model="sortKey"
            dense
            outlined
            emit-value
            map-options
            :options="sortOptions"
            :label="$t('nodesPage.sortByLabel')"
            class="node-toolbar__select"
          />
          <q-btn
            flat
            dense
            no-caps
            :icon="sortDirection === 'asc' ? 'arrow_upward' : 'arrow_downward'"
            :label="sortDirection === 'asc' ? $t('nodesPage.ascending') : $t('nodesPage.descending')"
            :aria-label="$t('nodesPage.toggleSortAria')"
            @click="sortDirection = sortDirection === 'asc' ? 'desc' : 'asc'"
          />
          <q-toggle
            v-if="hasWatched"
            v-model="prefs.includeWatched"
            :label="$t('nodesPage.includeWatched')"
            color="primary"
            @update:model-value="savePrefs"
          />
        </div>

        <q-card v-if="currentState.loading && !nodes.length" flat bordered class="nodes-list-card">
          <div v-for="i in 4" :key="i" class="node-skeleton">
            <q-skeleton type="circle" size="20px" />
            <div class="node-skeleton__body">
              <q-skeleton type="text" width="42%" />
              <q-skeleton type="text" width="65%" />
            </div>
          </div>
        </q-card>

        <q-card v-else-if="!visibleNodes.length" flat bordered class="net-state">
          <q-icon name="dns" size="2em" color="grey" aria-hidden="true" />
          <div>{{ nodes.length ? $t('nodesPage.noMatch') : $t('nodesPage.noConfigured', { network: activeConfig.label }) }}</div>
          <q-btn v-if="!nodes.length" flat dense no-caps color="primary" icon="refresh" :label="$t('nodesPage.probeNodes')" @click="checkNetwork(activeNetwork, { force: true })" />
        </q-card>

        <node-compare-table
          v-else-if="view === 'compare' && activeNetwork === 'hive'"
          :nodes="visibleNodes"
          :active-node="activeNode"
          :expected-version="expectedVersion"
          :typical-for="typicalFor"
          @use="useNode"
        />

        <node-layer2-compare-table
          v-else-if="view === 'compare'"
          :network="activeNetwork"
          :nodes="visibleNodes"
          :active-node="activeNode"
          :expected-version="expectedVersion"
          :typical-for="typicalFor"
          @use="useNode"
        />

        <q-card v-else flat bordered class="nodes-list-card">
          <ul class="nodes-list">
            <node-status-row
              v-for="node in visibleNodes"
              :key="node.url"
              :node="node"
              :network="activeNetwork"
              :active="node.url === activeNode"
              :expected-version="expectedVersion"
              :samples="samplesFor(node.url)"
              @use="useNode"
            />
          </ul>
        </q-card>
      </section>

      <section class="net-section" aria-labelledby="node-features-title">
        <div class="net-section__head">
          <div>
            <h2 id="node-features-title" class="net-section__title">{{ infoTitle }}</h2>
            <span class="net-section__hint">{{ infoHint }}</span>
          </div>
        </div>

        <node-feature-coverage
          v-if="activeNetwork === 'hive'"
          :matrix="features"
          :nodes="beaconEntries"
          :active-node="activeNode"
        />

        <q-card v-else-if="activeNetwork === 'hiveEngine'" flat bordered class="node-prefs">
          <q-card-section class="node-prefs__body">
            <div class="layer2-stat-grid">
              <div>
                <span>{{ $t('nodesPage.sidechainHead') }}</span>
                <strong>{{ formatCount(headBlock) }}</strong>
                <small>{{ $t('nodesPage.healthyHosts', { count: summary.healthyCount }) }}</small>
              </div>
              <div>
                <span>{{ $t('nodesPage.hiveBlock') }}</span>
                <strong>{{ hiveEngineInfo.hiveHead ? formatCount(hiveEngineInfo.hiveHead) : '—' }}</strong>
                <small>{{ hiveEngineInfo.hiveLag === null ? $t('nodesPage.lagUnavailable') : $t('nodesPage.blocksBehindBest', { count: hiveEngineInfo.hiveLag }) }}</small>
              </div>
              <div>
                <span>{{ $t('nodesPage.chain') }}</span>
                <strong>{{ hiveEngineInfo.chainIds.length ? hiveEngineInfo.chainIds.join(', ') : '—' }}</strong>
                <small>{{ $t('nodesPage.lightNodes', { count: hiveEngineInfo.lightCount }) }}</small>
              </div>
              <div>
                <span>{{ $t('nodesPage.versions') }}</span>
                <strong>{{ versionLabel }}</strong>
                <small>{{ hiveEngineInfo.lastVerified ? $t('nodesPage.verifiedBlock', { block: formatCount(hiveEngineInfo.lastVerified) }) : $t('nodesPage.noVerifiedBlock') }}</small>
              </div>
            </div>
            <p class="layer2-note">
              {{ $t('nodesPage.hiveEngineNoteBefore') }} <code>getStatus</code> {{ $t('nodesPage.hiveEngineNoteAfter') }}
            </p>
          </q-card-section>
        </q-card>

        <magi-network-panel
          v-else
          :node="magiInfo.node"
          :nodes="nodes"
          :checking="currentState.loading"
        />
      </section>

      <section class="net-section" aria-labelledby="node-failover-title">
        <div class="net-section__head">
          <div>
            <h2 id="node-failover-title" class="net-section__title">{{ $t('nodesPage.failoverTitle') }}</h2>
            <span class="net-section__hint">{{ $t('nodesPage.failoverHint', { network: activeConfig.label }) }}</span>
          </div>
        </div>

        <q-card flat bordered class="node-prefs">
          <q-card-section class="node-prefs__body">
            <div class="node-prefs__row">
              <q-toggle
                v-model="prefs.autoFailover"
                :label="$t('nodesPage.autoFailover')"
                color="primary"
                @update:model-value="savePrefs"
              />
              <p>
                {{ $t('nodesPage.autoFailoverHint', { network: activeConfig.label }) }}
              </p>
            </div>
            <div class="node-prefs__row">
              <q-toggle
                v-model="prefs.autoSelectFastest"
                :label="$t('nodesPage.autoSelectFastestNode')"
                color="primary"
                @update:model-value="savePrefs"
              />
              <p>
                {{ $t('nodesPage.autoSelectFastestHint') }}
              </p>
            </div>
            <div v-if="activeNetwork === 'hive'" class="node-prefs__row">
              <q-toggle
                v-model="prefs.requireFeatures"
                :label="$t('nodesPage.requireFeatures')"
                color="primary"
                @update:model-value="savePrefs"
              />
              <p>
                {{ $t('nodesPage.requireFeaturesHint') }}
              </p>
            </div>
            <div class="node-prefs__status">
              <q-icon :name="activeNodeHealthy ? 'check_circle' : 'warning'" :color="activeNodeHealthy ? 'green' : 'orange'" size="18px" aria-hidden="true" />
              <span>
                {{ $t('nodesPage.activeNodeLabel', { network: activeConfig.label }) }} <strong>{{ prettyUrl(activeNode) }}</strong>
                {{ activeNodeHealthy ? $t('nodesPage.nodeResponding') : $t('nodesPage.nodeUnhealthy') }}
              </span>
              <q-btn
                v-if="!activeNodeHealthy && summary.fastest"
                flat
                dense
                no-caps
                color="primary"
                icon="swap_horiz"
                :label="$t('nodesPage.switchTo', { url: prettyUrl(summary.fastest.url) })"
                @click="useNode(summary.fastest)"
              />
            </div>
          </q-card-section>
        </q-card>
      </section>

      <section class="net-section" aria-labelledby="nft-tracker-title">
        <div class="net-section__head">
          <div>
            <h2 id="nft-tracker-title" class="net-section__title">{{ $t('nodesPage.nftTrackerTitle') }}</h2>
            <span class="net-section__hint">
              {{ $t('nodesPage.nftTrackerHint') }}
            </span>
          </div>
        </div>

        <nft-tracker-panel />
      </section>
    </div>
  </q-page>
</template>

<style scoped>
.nodes-list-card {
  overflow: hidden;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.nodes-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.node-skeleton {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.75rem 0.9rem;
  border-top: 1px solid var(--border-subtle);
}

.node-skeleton:first-child {
  border-top: 0;
}

.node-skeleton__body {
  flex: 1;
  min-width: 0;
}

.node-toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.node-toolbar__search {
  flex: 1 1 220px;
  min-width: 160px;
}

.node-toolbar__select {
  flex: 0 0 180px;
  max-width: 100%;
}

.node-prefs {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.node-prefs__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.node-prefs__row {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.node-prefs__row p {
  flex: 1 1 320px;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.node-prefs__status {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  padding-top: 0.55rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.node-prefs__status strong {
  color: var(--c-text);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.layer2-stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.5rem;
}

.layer2-stat-grid > div {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.layer2-stat-grid span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.layer2-stat-grid strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.layer2-stat-grid small {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.layer2-note {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.layer2-note code {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

@media (max-width: 799px) {
  .layer2-stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 599px) {
  .node-toolbar {
    gap: 0.5rem;
  }

  .node-toolbar__select {
    flex: 1 1 140px;
  }

  .layer2-stat-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<script>
import HealthStatCard from 'components/health/HealthStatCard.vue'
import NodeStatusRow from 'components/nodes/NodeStatusRow.vue'
import NodeCompareTable from 'components/nodes/NodeCompareTable.vue'
import NodeLayer2CompareTable from 'components/nodes/NodeLayer2CompareTable.vue'
import NodeFeatureCoverage from 'components/nodes/NodeFeatureCoverage.vue'
import MagiNetworkPanel from 'components/nodes/MagiNetworkPanel.vue'
import NftTrackerPanel from 'components/nft/NftTrackerPanel.vue'
import {
  DEFAULT_HIVE_ENGINE_NODE,
  DEFAULT_HIVE_NODE,
  DEFAULT_MAGI_NODE,
  HIVE_API_NODES,
  HIVE_ENGINE_NODES,
  MAGI_NODES,
  WATCHED_HIVE_ENGINE_NODES,
  WATCHED_HIVE_NODES
} from 'src/services/hive/hiveNodes'
import { probeHiveNodeFull, setHiveNode, typicalLatency } from 'src/services/hive/hive'
import { probeHiveEngineNode, setHiveEngineNode } from 'src/services/hive/hiveEngine'
import { probeMagiNode, setMagiEndpoint } from 'src/services/magi'
import { fetchBeaconNodes } from 'src/services/beacon'
import {
  LAYER2_SORT_OPTIONS,
  NODE_FILTER_OPTIONS,
  NODE_SORT_OPTIONS,
  attachBeacon,
  featureMatrix,
  filterNodes,
  formatCount,
  formatLatency,
  minimumScore,
  pickFastestHealthy,
  sortNodes,
  summarizeNodes,
  withDeadline,
  withHeadLag
} from 'src/services/network'
import {
  MAX_SAMPLES,
  loadNodeHistory,
  loadNodePrefs,
  recordSamples,
  saveNodeHistory,
  saveNodePrefs
} from 'src/services/nodeHistory'
import { formatDate, t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import VueTimers from 'src/mixins/timers.js'

const BEACON_FULL_REFRESH_MS = 5 * 60 * 1000
const STALE_CHECK_MS = 60 * 1000
// Probe results are normally capped by each client's own fetch timeout. This
// is the outer safety net that keeps the table from spinning forever when a
// request outlives it (stalled preflight, frozen background tab).
const PROBE_DEADLINE_MS = 8000

const NETWORKS = [
  {
    id: 'hive',
    label: 'Hive L1',
    eyebrowKey: 'nodesPage.layer1',
    icon: 'link',
    titleKey: 'nodesPage.networkHiveTitle',
    introKey: 'nodesPage.networkHiveIntro',
    settingsKey: 'apiNode',
    defaultNode: DEFAULT_HIVE_NODE,
    known: HIVE_API_NODES,
    watched: WATCHED_HIVE_NODES,
    probe: probeHiveNodeFull
  },
  {
    id: 'hiveEngine',
    label: 'Hive-Engine',
    eyebrowKey: 'nodesPage.layer2',
    icon: 'token',
    titleKey: 'nodesPage.networkHiveEngineTitle',
    introKey: 'nodesPage.networkHiveEngineIntro',
    settingsKey: 'heApiNode',
    defaultNode: DEFAULT_HIVE_ENGINE_NODE,
    known: HIVE_ENGINE_NODES,
    watched: WATCHED_HIVE_ENGINE_NODES,
    probe: probeHiveEngineNode
  },
  {
    id: 'magi',
    label: 'Magi',
    eyebrowKey: 'nodesPage.layer2',
    icon: 'hub',
    titleKey: 'nodesPage.networkMagiTitle',
    introKey: 'nodesPage.networkMagiIntro',
    settingsKey: 'magiApiNode',
    defaultNode: DEFAULT_MAGI_NODE,
    known: MAGI_NODES,
    watched: [],
    probe: probeMagiNode
  }
]

function emptyNetworkState () {
  return {
    nodes: [],
    loading: false,
    runId: 0,
    lastChecked: null,
    expectedVersion: '',
    beaconMap: {},
    beaconCheckedAt: null,
    beaconLoading: false
  }
}

function modeOf (values) {
  const counts = new Map()
  for (const value of values.filter(Boolean)) {
    counts.set(value, (counts.get(value) || 0) + 1)
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1])
  return sorted[0]?.[0] || ''
}

export default {
  name: 'Nodes',
  components: {
    HealthStatCard,
    NodeStatusRow,
    NodeCompareTable,
    NodeLayer2CompareTable,
    NodeFeatureCoverage,
    MagiNetworkPanel,
    NftTrackerPanel
  },
  mixins: [VueTimers],
  timers: {
    autoCheck: { time: 30000, autostart: true, repeat: true, immediate: false, isSwitchTab: false }
  },
  data () {
    const states = {}
    for (const network of NETWORKS) states[network.id] = emptyNetworkState()
    const requested = this.$route?.query?.network
    return {
      activeNetwork: ['hive', 'hiveEngine', 'magi'].includes(requested) ? requested : 'hive',
      states,
      history: {},
      prefs: loadNodePrefs(),
      maxSamples: MAX_SAMPLES,
      view: 'cards',
      search: '',
      filter: 'all',
      sortKey: 'latency',
      sortDirection: 'asc'
    }
  },
  computed: {
    filterOptions () {
      return NODE_FILTER_OPTIONS.map(option => ({
        ...option,
        label: t('nodesPage.filter' + option.value.charAt(0).toUpperCase() + option.value.slice(1))
      }))
    },
    networkOptions () {
      return NETWORKS.map(network => ({
        label: network.label,
        value: network.id,
        icon: network.icon
      }))
    },
    activeConfig () {
      return NETWORKS.find(network => network.id === this.activeNetwork) || NETWORKS[0]
    },
    currentState () {
      return this.states[this.activeNetwork] || emptyNetworkState()
    },
    nodes () {
      return this.currentState.nodes
    },
    activeNode () {
      return this.configuredNode(this.activeNetwork)
    },
    activeNodeInfo () {
      return this.nodes.find(node => node.url === this.activeNode) || null
    },
    sortOptions () {
      const options = this.activeNetwork === 'hive' ? NODE_SORT_OPTIONS : LAYER2_SORT_OPTIONS
      return options.map(option => ({
        ...option,
        label: t('nodesPage.sort' + option.value.charAt(0).toUpperCase() + option.value.slice(1))
      }))
    },
    hasWatched () {
      return Boolean(this.activeConfig.watched?.length)
    },
    summary () {
      return summarizeNodes(this.nodes)
    },
    beacon () {
      return this.activeNetwork === 'hive' && this.nodes.some(node => node.beacon)
    },
    minimumScoreLabel () {
      const score = minimumScore(this.nodes)
      return score === null ? '—' : score + ' / 100'
    },
    beaconEntries () {
      return this.nodes.filter(node => node.beacon).map(node => node.beacon)
    },
    features () {
      return featureMatrix(this.beaconEntries)
    },
    expectedVersion () {
      if (this.activeNetwork === 'hive') return this.currentState.expectedVersion || ''
      return modeOf(this.nodes.filter(node => node.ok).map(node => node.version))
    },
    visibleNodes () {
      const search = this.search.trim().toLowerCase()
      let list = filterNodes(this.nodes, this.filter)
      if (search) {
        list = list.filter(node => this.nodeSearchText(node).includes(search))
      }
      return sortNodes(list, this.sortKey, this.sortDirection, { typicalOf: this.typicalFor })
    },
    headBlock () {
      return this.nodes.reduce((best, node) => node.ok ? Math.max(best, Number(node.head) || 0) : best, 0)
    },
    versionLabel () {
      if (!this.summary.versions.length) return '—'
      return this.summary.versions
        .slice()
        .sort((a, b) => b.count - a.count)
        .slice(0, 2)
        .map(item => (this.activeNetwork === 'hive' ? 'v' : '') + item.version + ' ×' + item.count)
        .join(' · ')
    },
    activeNodeHealthy () {
      const node = this.activeNodeInfo
      return Boolean(node?.ok && (Number(node.lag) || 0) <= 2)
    },
    lastCheckedLabel () {
      if (this.currentState.loading && !this.currentState.lastChecked) return t('nodesPage.checkingNodes')
      if (!this.currentState.lastChecked) return t('nodesPage.notCheckedYet')
      return t('nodesPage.checkedAt', {
        time: formatDate(this.currentState.lastChecked, { hour: '2-digit', minute: '2-digit' })
      })
    },
    hiveEngineInfo () {
      const healthy = this.nodes.filter(node => node.ok)
      const hiveHeads = healthy.map(node => Number(node.hiveHead) || 0).filter(Boolean)
      const hiveHead = hiveHeads.length ? Math.max(...hiveHeads) : 0
      const lag = hiveHead
        ? Math.max(...hiveHeads.map(head => Math.max(0, hiveHead - head)))
        : null
      const verified = healthy.map(node => Number(node.lastVerifiedBlock) || 0).filter(Boolean)
      return {
        chainIds: [...new Set(healthy.map(node => node.chainId).filter(Boolean))],
        lightCount: healthy.filter(node => node.lightNode).length,
        hiveHead,
        hiveLag: lag,
        lastVerified: verified.length ? Math.max(...verified) : 0
      }
    },
    magiInfo () {
      const healthy = this.nodes.filter(node => node.ok)
      const epochs = healthy.map(node => Number(node.epoch) || 0).filter(Boolean)
      const consensus = modeOf(healthy.map(node => node.consensusVersion))
      return {
        epoch: epochs.length ? Math.max(...epochs) : null,
        consensus,
        suspended: healthy.some(node => node.processingSuspended),
        node: this.activeNodeInfo?.ok ? this.activeNodeInfo : (this.summary.fastest || null)
      }
    },
    infoTitle () {
      if (this.activeNetwork === 'hive') return t('nodesPage.infoTitleHive')
      if (this.activeNetwork === 'hiveEngine') return t('nodesPage.infoTitleHiveEngine')
      return t('nodesPage.infoTitleMagi')
    },
    infoHint () {
      if (this.activeNetwork === 'hive') return t('nodesPage.infoHintHive')
      if (this.activeNetwork === 'hiveEngine') return t('nodesPage.infoHintHiveEngine')
      return t('nodesPage.infoHintMagi')
    },
    statCards () {
      const summary = this.summary
      const cards = [
        {
          label: t('nodesPage.healthyNodes'),
          value: summary.healthyCount + ' / ' + summary.total,
          icon: 'dns',
          statusLabel: summary.unreachableCount ? t('nodesPage.degraded') : t('nodesPage.allHealthy'),
          statusColor: summary.unreachableCount ? 'orange' : 'green',
          progress: summary.total ? summary.healthyCount / summary.total : 0,
          'aria-label': t('nodesPage.healthAria', {
            healthy: summary.healthyCount,
            total: summary.total,
            network: this.activeConfig.label
          }),
          hint: this.lastCheckedLabel
        },
        {
          label: t('nodesPage.fastestResponse'),
          value: summary.fastest ? formatLatency(summary.fastest.latency) : '—',
          icon: 'speed',
          hint: summary.fastest ? this.prettyUrl(summary.fastest.url) : t('nodesPage.noHealthyResponded')
        },
        {
          label: t('nodesPage.averageLatency'),
          value: formatLatency(summary.averageLatency),
          icon: 'timeline',
          hint: t('nodesPage.acrossHealthyNodes', { count: summary.healthyCount })
        },
        {
          label: t('nodesPage.worstHeadLag'),
          value: summary.maxLag === null ? '—' : t('nodesPage.blocksCount', { count: summary.maxLag }),
          icon: 'view_stream',
          statusLabel: summary.maxLag > 2 ? t('nodesPage.behind') : t('nodesPage.synced'),
          statusColor: summary.maxLag > 2 ? 'orange' : 'green',
          hint: this.headBlock ? t('nodesPage.highestHead', { block: formatCount(this.headBlock) }) : t('nodesPage.headUnavailable')
        },
        {
          label: t('nodesPage.nodeVersions'),
          value: this.versionLabel,
          icon: 'memory',
          hint: t('nodesPage.nodeVersionsHint', {
            version: this.expectedVersion || '—',
            active: this.prettyUrl(this.activeNode)
          })
        }
      ]

      if (this.activeNetwork === 'hive') {
        cards.push({
          label: t('nodesPage.beaconReliability'),
          value: this.beacon ? this.minimumScoreLabel : '—',
          icon: 'radar',
          statusLabel: this.beacon ? t('nodesPage.monitored') : t('common.offline'),
          statusColor: this.beacon ? 'green' : 'grey',
          hint: this.beacon ? t('nodesPage.beaconHintOnline') : t('nodesPage.beaconHintOffline')
        })
      } else if (this.activeNetwork === 'hiveEngine') {
        cards.push({
          label: t('nodesPage.hiveBlock'),
          value: this.hiveEngineInfo.hiveHead ? formatCount(this.hiveEngineInfo.hiveHead) : '—',
          icon: 'link',
          statusLabel: this.hiveEngineInfo.hiveLag === null ? t('nodesPage.unknown') : (this.hiveEngineInfo.hiveLag > 2 ? t('nodesPage.behind') : t('nodesPage.synced')),
          statusColor: this.hiveEngineInfo.hiveLag > 2 ? 'orange' : 'green',
          hint: this.hiveEngineInfo.hiveLag === null ? t('nodesPage.noHostReportedBlock') : t('nodesPage.worstHostLag', { count: this.hiveEngineInfo.hiveLag })
        })
      } else {
        cards.push({
          label: t('nodesPage.magiEpoch'),
          value: this.magiInfo.epoch ? formatCount(this.magiInfo.epoch) : '—',
          icon: 'hub',
          statusLabel: this.magiInfo.suspended ? t('nodesPage.suspended') : t('nodesPage.running'),
          statusColor: this.magiInfo.suspended ? 'orange' : 'green',
          hint: this.magiInfo.consensus ? t('nodesPage.consensusVersion', { version: this.magiInfo.consensus }) : t('nodesPage.consensusUnavailable')
        })
      }

      return cards
    }
  },
  mounted () {
    this.updatePageMeta()
    this.history = loadNodeHistory()
    for (const network of NETWORKS) this.checkNetwork(network.id)
    this.loadBeacon()
    this.loadHiveChainVersion()
  },
  methods: {
    formatCount,
    formatLatency,
    networkConfig (id) {
      return NETWORKS.find(network => network.id === id) || NETWORKS[0]
    },
    configuredNode (id) {
      const config = this.networkConfig(id)
      const settings = this.$hiveStore.user.settings || {}
      const value = settings[config.settingsKey] || config.defaultNode
      return id === 'hiveEngine' ? String(value).replace(/\/+$/, '') : value
    },
    prettyUrl (url) {
      return String(url || '').replace(/^https?:\/\//, '').replace(/\/+$/, '')
    },
    updatePageMeta () {
      const config = this.activeConfig
      setPageMeta({
        title: t('nodesPage.metaTitle', { title: t(config.titleKey) }),
        description: t('nodesPage.metaDescription', { network: config.label }),
        url: '/nodes'
      })
    },
    switchNetwork (id) {
      const state = this.states[id]
      if (id !== 'hive' && this.sortKey === 'score') this.sortKey = 'latency'
      this.updatePageMeta()
      if (state && (!state.nodes.length || Date.now() - (state.lastChecked || 0) > STALE_CHECK_MS)) {
        this.checkNetwork(id)
      }
    },
    autoCheck () {
      this.checkNetwork(this.activeNetwork)
    },
    samplesFor (url) {
      return Array.isArray(this.history[url]) ? this.history[url] : []
    },
    typicalFor (node) {
      if (!node) return null
      return typicalLatency(this.samplesFor(node.url), node.latency)
    },
    nodeSearchText (node) {
      return [
        node.url,
        node.version,
        node.versionId,
        node.chainId,
        node.consensusVersion,
        node.consensusLine,
        node.gitCommit,
        ...(node.beacon?.features || [])
      ].filter(Boolean).join(' ').toLowerCase()
    },
    probeList (id) {
      const config = this.networkConfig(id)
      const watched = this.prefs.includeWatched ? config.watched : []
      return [...new Set([this.configuredNode(id), ...config.known, ...watched].filter(Boolean))]
    },
    async loadHiveChainVersion () {
      try {
        const config = await this.$hive.api.callAsync('condenser_api.get_config', [])
        this.states.hive.expectedVersion = config?.HIVE_BLOCKCHAIN_VERSION || ''
      } catch {
        this.states.hive.expectedVersion = ''
      }
    },
    async loadBeacon () {
      const state = this.states.hive
      if (state.beaconLoading) return
      state.beaconLoading = true
      try {
        const result = await fetchBeaconNodes()
        state.beaconMap = result.nodes
        state.beaconCheckedAt = result.ok ? result.fetchedAt : null
        state.nodes = attachBeacon(state.nodes, state.beaconMap)
        if (result.ok) this.applyAutomaticSelection('hive', state.nodes)
      } finally {
        state.beaconLoading = false
      }
    },
    async checkNetwork (id, { force = false } = {}) {
      const config = this.networkConfig(id)
      const state = this.states[id]
      if (!state) return
      // A manual re-check may supersede an in-flight run: a probe that stalls
      // must not make the refresh button a no-op. Each run carries a
      // generation id, so late results from the old run are ignored.
      if (state.loading && !force) return
      const runId = (state.runId || 0) + 1
      state.runId = runId
      state.loading = true
      try {
        const urls = this.probeList(id)
        const results = await Promise.all(urls.map(url => {
          const probe = config.probe(url).catch(error => ({
            url,
            ok: false,
            latency: Infinity,
            error: error?.message || t('nodesPage.unreachable')
          }))
          return withDeadline(probe, PROBE_DEADLINE_MS, () => ({
            url,
            ok: false,
            latency: Infinity,
            error: t('nodesPage.timedOut')
          }))
        }))
        if (state.runId !== runId) return
        const tagged = results.map(node => ({
          ...node,
          kind: id,
          fallback: config.known.includes(node.url)
        }))
        state.nodes = withHeadLag(tagged)
        this.history = recordSamples(this.history, state.nodes)
        saveNodeHistory(this.history)
        state.lastChecked = Date.now()
        if (id === 'hive' && state.beaconMap && Object.keys(state.beaconMap).length) {
          state.nodes = attachBeacon(state.nodes, state.beaconMap)
        }
        this.applyAutomaticSelection(id, state.nodes)
        if (id === 'hive' && (!state.beaconCheckedAt || Date.now() - state.beaconCheckedAt > BEACON_FULL_REFRESH_MS)) {
          this.loadBeacon()
        }
      } finally {
        if (state.runId === runId) state.loading = false
      }
    },
    candidateNodes (id, nodes) {
      const active = this.configuredNode(id)
      let candidates = nodes.filter(node => node.ok && (node.fallback || node.url === active))
      if (id === 'hive' && this.prefs.requireFeatures) {
        candidates = candidates.filter(node => {
          const features = node.beacon?.features || []
          return features.includes('get_account_history') && features.includes('broadcast')
        })
      }
      return candidates
    },
    applyAutomaticSelection (id, nodes) {
      const active = this.configuredNode(id)
      const fastest = pickFastestHealthy(this.candidateNodes(id, nodes))
      if (this.prefs.autoSelectFastest && fastest && fastest.url !== active) {
        this.applyNode(id, fastest, t('nodesPage.notifyAutoSelected', { network: this.networkConfig(id).label }))
        return
      }
      if (!this.prefs.autoFailover) return
      const current = nodes.find(node => node.url === active)
      if (current?.ok && (Number(current.lag) || 0) <= 3) return
      if (fastest) this.applyNode(id, fastest, t('nodesPage.notifyFailover', { network: this.networkConfig(id).label }))
    },
    useNode (node) {
      if (!node?.ok) return
      this.applyNode(this.activeNetwork, node, t('nodesPage.notifyUsing', { url: this.prettyUrl(node.url) }))
    },
    selectFastest () {
      const fastest = pickFastestHealthy(this.candidateNodes(this.activeNetwork, this.nodes))
      if (!fastest) {
        this.$q.notify({ type: 'warning', message: t('nodesPage.noHealthyNodeAvailable') })
        return
      }
      this.applyNode(this.activeNetwork, fastest, t('nodesPage.notifySelectedFastest', { network: this.activeConfig.label }))
    },
    applyNode (id, node, message) {
      if (!node?.url) return
      const config = this.networkConfig(id)
      const settings = { ...(this.$hiveStore.user.settings || {}) }
      settings[config.settingsKey] = node.url
      this.$hiveStore.updateSettings(settings)
      if (id === 'hive') setHiveNode(node.url)
      else if (id === 'hiveEngine') setHiveEngineNode(node.url)
      else if (id === 'magi') setMagiEndpoint(node.url)
      this.$q.notify({ type: 'positive', message })
    },
    savePrefs () {
      saveNodePrefs(this.prefs)
    }
  }
}
</script>
