<template>
  <div class="magi-panel">
    <q-card flat bordered class="magi-panel__card">
      <q-card-section class="magi-panel__head">
        <div>
          <div class="magi-panel__eyebrow">{{ $t('magiNetworkPanel.eyebrow') }}</div>
          <h3 class="magi-panel__title">{{ $t('magiNetworkPanel.title') }}</h3>
          <p class="magi-panel__hint">
            {{ $t('magiNetworkPanel.hint') }}
          </p>
        </div>
        <div class="magi-panel__actions">
          <q-btn flat dense round icon="refresh" :aria-label="$t('magiNetworkPanel.refreshAria')" :title="$t('magiNetworkPanel.refreshAria')" :loading="loading" @click="load(true)" />
          <q-btn flat dense no-caps icon="code" :label="$t('magiNetworkPanel.contracts')" to="/magi" />
        </div>
      </q-card-section>

      <div v-if="node" class="magi-panel__stats">
        <div>
          <span>{{ $t('magiNetworkPanel.epoch') }}</span>
          <strong>{{ node.epoch ? formatCount(node.epoch) : '—' }}</strong>
        </div>
        <div>
          <span>{{ $t('magiNetworkPanel.consensus') }}</span>
          <strong>{{ node.consensusVersion || '—' }}</strong>
          <small>{{ node.consensusLine || $t('magiNetworkPanel.lineUnavailable') }}</small>
        </div>
        <div>
          <span>{{ $t('magiNetworkPanel.lastProcessed') }}</span>
          <strong>{{ formatCount(node.head) }}</strong>
          <small>{{ $t('magiNetworkPanel.hiveBlockHeight') }}</small>
        </div>
        <div>
          <span>{{ $t('magiNetworkPanel.processing') }}</span>
          <strong :class="node.processingSuspended ? 'is-warn' : 'is-ok'">
            {{ node.processingSuspended ? $t('magiNetworkPanel.suspended') : $t('magiNetworkPanel.running') }}
          </strong>
          <small>{{ node.version ? $t('magiNetworkPanel.nodeVersion', { version: node.version }) : $t('magiNetworkPanel.versionUnavailable') }}</small>
        </div>
      </div>

      <q-banner v-if="error" rounded class="magi-panel__banner">
        <template #avatar><q-icon name="cloud_off" aria-hidden="true" /></template>
        {{ error }}
        <template #action><q-btn flat no-caps color="primary" :label="$t('common.retry')" @click="load(true)" /></template>
      </q-banner>

      <data-table
        :columns="columns"
        :rows="witnessRows"
        row-key="account"
        :caption="$t('magiNetworkPanel.tableCaption')"
        :loading="loading || (!nodeReady && checking)"
        empty-icon="how_to_vote"
        :empty-message="nodeReady
          ? $t('magiNetworkPanel.emptyNoWitnesses')
          : (checking ? $t('magiNetworkPanel.emptyProbing') : $t('magiNetworkPanel.emptyNoNode'))"
      >
        <template #cell-account="{ value }">{{ value }}</template>
        <template #cell-enabled="{ row }">
          <q-badge :color="row.enabled ? 'green-9' : 'grey-8'" text-color="white">
            {{ row.enabled ? $t('magiNetworkPanel.enabled') : $t('magiNetworkPanel.disabled') }}
          </q-badge>
        </template>
        <template #cell-delegation="{ row }">
          <span class="magi-panel__muted">{{ row.delegationMode || '—' }}</span>
        </template>
        <template #cell-version="{ row }">
          <span class="magi-panel__version">{{ row.versionId || '—' }}</span>
          <small v-if="row.gitCommit" class="magi-panel__muted">{{ row.gitCommit.slice(0, 8) }}</small>
        </template>
        <template #cell-height="{ value }">{{ formatCount(value) }}</template>
        <template #cell-peer="{ row }">
          <span class="magi-panel__peer" :title="row.peerId">{{ shortPeer(row.peerId) }}</span>
        </template>
        <template #footer>
          <div class="magi-panel__footer">
            <span>{{ $t('magiNetworkPanel.registeredWitnesses', { count: witnessRows.length }) }}<span v-if="node?.url"> · {{ prettyUrl(node.url) }}</span></span>
            <router-link to="/witnesses" class="magi-panel__link">{{ $t('magiNetworkPanel.hiveWitnesses') }}</router-link>
          </div>
        </template>
      </data-table>
    </q-card>
  </div>
</template>

<style scoped>
.magi-panel__card {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.magi-panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.magi-panel__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.magi-panel__title {
  margin: 0.2rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.magi-panel__hint {
  max-width: 70ch;
  margin: 0.25rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.magi-panel__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.magi-panel__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.5rem;
  padding: 0 0.9rem 0.8rem;
}

.magi-panel__stats > div {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.magi-panel__stats span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.magi-panel__stats strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.magi-panel__stats strong.is-ok {
  color: var(--c-positive);
}

.magi-panel__stats strong.is-warn {
  color: var(--c-warning);
}

.magi-panel__stats small {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.magi-panel__banner {
  margin: 0 0.9rem 0.8rem;
}

.magi-panel__muted {
  color: var(--c-text-faint);
}

.magi-panel__version {
  display: block;
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
}

.magi-panel__peer {
  color: var(--c-text-muted);
  font-family: monospace;
  font-size: var(--fs-2xs);
}

.magi-panel__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.magi-panel__link {
  color: var(--c-link);
  font-weight: 600;
  text-decoration: none;
}

.magi-panel__link:hover {
  text-decoration: underline;
}

@media (max-width: 799px) {
  .magi-panel__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 399px) {
  .magi-panel__stats {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<script>
import DataTable from 'components/ui/DataTable.vue'
import { formatCount } from 'src/services/network'
import { fetchMagiWitnesses } from 'src/services/magi'

export default {
  name: 'MagiNetworkPanel',
  components: { DataTable },
  props: {
    node: { type: Object, default: null },
    nodes: { type: Array, default: () => [] },
    checking: { type: Boolean, default: false }
  },
  data () {
    return {
      witnesses: [],
      loading: false,
      error: ''
    }
  },
  computed: {
    nodeReady () {
      return Boolean(this.node?.url && this.node?.head)
    },
    witnessRows () {
      return this.witnesses
        .slice()
        .sort((a, b) => Number(b.height) - Number(a.height))
    },
    columns () {
      return [
        { key: 'account', label: this.$t('magiNetworkPanel.column.witness') },
        { key: 'enabled', label: this.$t('magiNetworkPanel.column.state') },
        { key: 'delegation', label: this.$t('magiNetworkPanel.column.delegation') },
        { key: 'version', label: this.$t('magiNetworkPanel.column.version') },
        { key: 'height', label: this.$t('magiNetworkPanel.column.height'), align: 'right' },
        { key: 'peer', label: this.$t('magiNetworkPanel.column.peer') }
      ]
    }
  },
  watch: {
    'node.url' () {
      this.load()
    },
    'node.head' () {
      this.load()
    }
  },
  mounted () {
    this.load()
  },
  methods: {
    formatCount,
    prettyUrl (url) {
      return String(url || '').replace(/^https?:\/\//, '').replace(/\/+$/, '')
    },
    shortPeer (peerId) {
      const value = String(peerId || '')
      return value ? value.slice(0, 10) + '…' + value.slice(-6) : '—'
    },
    async load (force = false) {
      if (!this.nodeReady) {
        this.witnesses = []
        this.error = ''
        return
      }
      if (this.loading) return
      this.loading = true
      this.error = ''
      try {
        this.witnesses = await fetchMagiWitnesses(this.node.head, {
          endpoint: this.node.url,
          force
        })
      } catch {
        this.witnesses = []
        this.error = this.$t('magiNetworkPanel.errorUnavailable')
      } finally {
        this.loading = false
      }
    }
  }
}
</script>
