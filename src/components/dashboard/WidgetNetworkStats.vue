<template>
  <div class="dw-network">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">Network</div>
        <h2 class="home-panel__title">Network stats</h2>
      </div>
      <div class="home-panel__actions">
        <q-btn
          flat
          dense
          round
          icon="refresh"
          aria-label="Refresh network stats"
          title="Refresh network stats"
          :loading="loading"
          @click="refresh"
        />
        <router-link to="/health" class="home-panel__link">Health</router-link>
      </div>
    </q-card-section>

    <p v-if="loadError && stats" class="row items-center q-gutter-xs text-warning text-caption q-px-md q-pt-sm" role="status">
      <q-icon name="cloud_off" size="15px" aria-hidden="true" />
      <span>{{ loadError }}</span>
    </p>

    <q-card-section v-if="loading && !stats" class="dw-network__grid">
      <q-skeleton v-for="i in 4" :key="i" type="rect" height="52px" />
    </q-card-section>

    <q-card-section v-else-if="loadError && !stats" class="home-panel__state">
      <q-icon name="cloud_off" size="22px" color="orange" aria-hidden="true" />
      <span>{{ loadError }}</span>
      <q-btn flat dense no-caps color="primary" icon="refresh" label="Retry" @click="reload" />
    </q-card-section>

    <template v-else-if="stats">
      <div class="dw-network__grid">
        <div class="dw-network__stat">
          <span class="dw-network__label">Head block</span>
          <router-link v-if="stats.headBlock" :to="'/b/' + stats.headBlock" class="dw-network__value">
            {{ formatCount(stats.headBlock) }}
          </router-link>
          <span v-else class="dw-network__value">—</span>
        </div>
        <div class="dw-network__stat">
          <span class="dw-network__label">Witness participation</span>
          <span class="dw-network__value">{{ stats.participationLabel }}</span>
          <span class="dw-network__hint">{{ stats.participationStatus }}</span>
        </div>
        <div class="dw-network__stat">
          <span class="dw-network__label">Staked HIVE</span>
          <span class="dw-network__value">{{ formatCount(stats.stakedHive) }} HP</span>
          <span class="dw-network__hint">{{ formatCount(stats.hiveSupply) }} HIVE supply</span>
        </div>
        <div class="dw-network__stat">
          <span class="dw-network__label">HBD debt ratio</span>
          <span class="dw-network__value">{{ stats.debtLabel }}</span>
          <span class="dw-network__hint">soft 20% · hard 30%</span>
        </div>
      </div>

      <q-card-section class="home-panel__footer">
        <span>{{ stats.hbdSavingsApr }}% HBD savings APR</span>
        <span>{{ updatedLabel }}</span>
      </q-card-section>
    </template>
  </div>
</template>

<style scoped>
.dw-network__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.4rem;
  padding: 0.7rem 1rem 0.2rem;
}

.dw-network__stat {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.dw-network__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.dw-network__value {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-decoration: none;
}

a.dw-network__value:hover {
  color: var(--c-link-hover);
}

.dw-network__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: capitalize;
}

@media (max-width: 799px) {
  .dw-network__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

<script>
import { fetchGlobalProps, fetchMedianHistoryPrice } from 'src/services/chainData'
import { formatCount, medianPrice } from 'src/services/network'
import { networkStats } from 'src/services/dashboardWidgets'
import { loadSnapshot, saveSnapshot } from 'src/services/snapshots'
import { getHomeSnapshot, whenHomeSnapshot } from 'src/services/homeSnapshot'

const SNAPSHOT_KEY = 'home:network-stats'

export default {
  name: 'WidgetNetworkStats',
  data () {
    return {
      stats: null,
      loading: true,
      loadError: '',
      updatedAt: 0
    }
  },
  computed: {
    updatedLabel () {
      if (!this.updatedAt) return 'Updating…'
      return 'Updated ' + new Date(this.updatedAt).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit'
      })
    }
  },
  created () {
    if (this.applySnapshot(getHomeSnapshot())) return
    whenHomeSnapshot({ timeoutMs: 400 }).then(snapshot => {
      if (!this.stats) this.applySnapshot(snapshot)
    })
  },
  mounted () {
    this.reload()
  },
  methods: {
    applySnapshot (snapshot) {
      const section = snapshot?.network
      if (!section?.props) return false
      this.stats = networkStats(section.props, { medianHiveUsd: medianPrice(section.median).hiveUsd })
      this.updatedAt = Number(snapshot.generatedAt) || 0
      this.loading = false
      return true
    },
    formatCount,
    refresh () {
      this.reload({ force: true })
    },
    async reload ({ force = false } = {}) {
      this.loading = !this.stats
      this.loadError = ''
      try {
        const [props, median] = await Promise.all([
          fetchGlobalProps({ force }),
          fetchMedianHistoryPrice().catch(() => null)
        ])
        if (!props || props.empty) throw new Error('Global properties unavailable')
        this.stats = networkStats(props, { medianHiveUsd: medianPrice(median).hiveUsd })
        this.updatedAt = Date.now()
        saveSnapshot(SNAPSHOT_KEY, { props, median, savedAt: Date.now() })
      } catch (error) {
        console.error('Failed to load network stats', error)
        if (this.stats) {
          this.loadError = 'Refresh failed — showing the last good numbers.'
        } else if (!this.restoreSnapshot()) {
          this.loadError = 'Network stats are unavailable right now.'
        }
      } finally {
        this.loading = false
      }
    },
    restoreSnapshot () {
      const snapshot = loadSnapshot(SNAPSHOT_KEY)
      const data = snapshot?.data
      if (!data?.props) return false
      this.stats = networkStats(data.props, { medianHiveUsd: medianPrice(data.median).hiveUsd })
      this.updatedAt = snapshot.savedAt
      this.loadError = 'Showing saved network stats.'
      return true
    }
  }
}
</script>
