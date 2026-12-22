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
          :loading="refreshing"
          :disable="loading || refreshing"
          @click="refresh"
        />
        <router-link to="/health" class="home-panel__link">Health</router-link>
      </div>
    </q-card-section>

    <p v-if="loadError && stats" class="row items-center q-gutter-xs text-warning text-caption q-px-md q-pt-sm" role="status">
      <q-icon name="cloud_off" size="15px" aria-hidden="true" />
      <span>{{ loadError }}</span>
      <q-btn flat dense no-caps color="primary" icon="refresh" label="Retry" @click="reload({ force: true })" />
    </p>

    <q-card-section v-if="loading && !stats" class="dw-network__grid">
      <q-skeleton v-for="i in 4" :key="i" type="rect" height="52px" />
    </q-card-section>

    <q-card-section v-else-if="loadError && !stats" class="home-panel__state">
      <q-icon name="cloud_off" size="22px" color="orange" aria-hidden="true" />
      <span>{{ loadError }}</span>
      <q-btn flat dense no-caps color="primary" icon="refresh" label="Retry" @click="reload({ force: true })" />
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
          <span class="dw-network__hint">{{ participationLabelText }}</span>
        </div>
        <div class="dw-network__stat">
          <span class="dw-network__label">Staked HIVE</span>
          <span class="dw-network__value">{{ formatCount(stats.stakedHive) }} HP</span>
          <span class="dw-network__hint">{{ formatCount(stats.hiveSupply) }} HIVE supply</span>
        </div>
        <div class="dw-network__stat">
          <span class="dw-network__label">HBD debt ratio</span>
          <span class="dw-network__value">{{ stats.debtLabel }}</span>
          <span class="dw-network__hint">{{ stats.haircutActive ? 'Haircut active' : 'soft 20% · hard 30%' }}</span>
        </div>
      </div>

      <q-card-section class="home-panel__footer">
        <span>{{ aprLabel }} HBD savings APR</span>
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
import { fetchAccount, fetchFeedHistory, fetchGlobalProps } from 'src/services/chain/chainData'
import { formatCount } from 'src/services/network'
import { hbdCondition } from 'src/services/hbdPeg'
import { networkStats } from 'src/services/dashboard/dashboardWidgets'
import { loadSnapshot, saveSnapshot } from 'src/services/snapshots'
import { getHomeSnapshot, whenHomeSnapshot } from 'src/services/home/homeSnapshot'

const SNAPSHOT_KEY = 'home:network-stats'

function hasUsableFeed (feed) {
  return Boolean(feed?.market_median_history && feed?.current_median_history)
}

function hasTreasuryBalance (value) {
  return value !== null && value !== undefined && String(value).trim() !== ''
}

function participationStatusLabel (key) {
  switch (key) {
    case 'ok':
      return 'Healthy'
    case 'warning':
      return 'Degraded'
    case 'critical':
      return 'Critical'
    default:
      return 'Unknown'
  }
}

export default {
  name: 'WidgetNetworkStats',
  data () {
    return {
      stats: null,
      loading: true,
      refreshing: false,
      loadError: '',
      updatedAt: 0,
      requestToken: 0
    }
  },
  computed: {
    participationLabelText () {
      return this.stats ? participationStatusLabel(this.stats.participationStatus) : 'Unknown'
    },
    aprLabel () {
      const apr = Number(this.stats?.hbdSavingsApr)
      return Number.isFinite(apr) ? apr.toFixed(1) + '%' : '—'
    },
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
  beforeUnmount () {
    this.requestToken += 1
  },
  methods: {
    applySnapshot (snapshot) {
      const section = snapshot?.network
      if (!section?.props || section.props.empty ||
        !hasUsableFeed(section.feed) || !hasTreasuryBalance(section.treasuryHbd)) return false
      this.stats = this.buildStats({
        props: section.props,
        feed: section.feed,
        treasuryHbd: section.treasuryHbd
      })
      this.updatedAt = Number(snapshot.generatedAt) || 0
      this.loading = false
      return true
    },
    buildStats ({ props, feed, treasuryHbd }) {
      const condition = hbdCondition({ feed, globalProps: props, treasuryHbd })
      return networkStats(props, {
        medianHiveUsd: condition.witnessMedian || 0,
        treasuryHbd,
        haircutActive: condition.haircutActive
      })
    },
    formatCount,
    refresh () {
      this.reload({ force: true })
    },
    async reload ({ force = false } = {}) {
      const token = ++this.requestToken
      this.loading = !this.stats
      this.refreshing = Boolean(this.stats)
      this.loadError = ''
      try {
        const [props, feed, fund] = await Promise.all([
          fetchGlobalProps({ force }),
          fetchFeedHistory({ force }),
          fetchAccount('hive.fund', { force })
        ])
        if (token !== this.requestToken) return
        if (!props || props.empty) throw new Error('Global properties unavailable')
        if (!hasUsableFeed(feed)) throw new Error('HBD feed history unavailable')
        if (!hasTreasuryBalance(fund?.hbd_balance)) throw new Error('Hive fund balance unavailable')
        const treasuryHbd = fund.hbd_balance
        this.stats = this.buildStats({ props, feed, treasuryHbd })
        this.updatedAt = Date.now()
        saveSnapshot(SNAPSHOT_KEY, { props, feed, treasuryHbd, savedAt: Date.now() })
      } catch (error) {
        if (token !== this.requestToken) return
        console.error('Failed to load network stats', error)
        if (this.stats) {
          this.loadError = 'Refresh failed — showing the last good numbers.'
        } else if (!this.restoreSnapshot()) {
          this.loadError = 'Network stats are unavailable right now.'
        }
      } finally {
        if (token === this.requestToken) {
          this.loading = false
          this.refreshing = false
        }
      }
    },
    restoreSnapshot () {
      const snapshot = loadSnapshot(SNAPSHOT_KEY)
      const data = snapshot?.data
      if (!data?.props || !hasUsableFeed(data.feed) || !hasTreasuryBalance(data.treasuryHbd)) return false
      this.stats = this.buildStats({
        props: data.props,
        feed: data.feed,
        treasuryHbd: data.treasuryHbd
      })
      this.updatedAt = snapshot.savedAt
      this.loadError = 'Showing saved network stats.'
      return true
    }
  }
}
</script>
