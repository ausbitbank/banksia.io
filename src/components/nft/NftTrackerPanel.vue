<template>
  <q-card flat bordered class="tracker-panel">
    <q-card-section class="tracker-panel__body">
      <div class="tracker-panel__head">
        <p class="tracker-panel__note">
          {{ $t('nftTrackerPanel.noteBefore') }} <code>/nft-tracker-api</code> {{ $t('nftTrackerPanel.noteAfter') }}
        </p>
        <div class="tracker-panel__actions">
          <q-btn
            no-caps
            outline
            color="primary"
            icon="radar"
            :label="checked ? $t('nftTrackerPanel.retry') : $t('nftTrackerPanel.checkHosts')"
            :loading="loading"
            :disable="loading"
            @click="checkHosts"
          />
          <q-btn
            flat
            dense
            no-caps
            color="primary"
            to="/nfts"
            :label="$t('nftTrackerPanel.browseCollections')"
            icon-right="arrow_forward"
          />
        </div>
      </div>

      <div v-if="loading" class="tracker-state tracker-state--loading" role="status">
        <q-spinner size="1.2rem" color="primary" aria-hidden="true" />
        <span>{{ $t('nftTrackerPanel.checkingHosts') }}</span>
      </div>

      <div v-else-if="error" class="tracker-state tracker-state--error" role="alert">
        <q-icon name="error_outline" size="1.4em" color="orange" aria-hidden="true" />
        <span>{{ error }}</span>
        <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('nftTrackerPanel.retry')" @click="checkHosts" />
      </div>

      <div v-else-if="!checked" class="tracker-state">
        <q-icon name="radar" size="1.4em" color="grey" aria-hidden="true" />
        <span>{{ $t('nftTrackerPanel.notChecked') }}</span>
      </div>

      <div v-else-if="!rows.length" class="tracker-state">
        <q-icon name="cloud_off" size="1.4em" color="grey" aria-hidden="true" />
        <span>{{ $t('nftTrackerPanel.noHostsResponded') }}</span>
        <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('nftTrackerPanel.retry')" @click="checkHosts" />
      </div>

      <template v-else>
        <div class="tracker-summary">
          <span class="tracker-chip" :class="respondedCount ? 'tracker-chip--ok' : 'tracker-chip--warn'">
            {{ $t('nftTrackerPanel.hostsResponded', { responded: respondedCount, total: rows.length }) }}
          </span>
          <span class="tracker-summary__note">
            {{ $t('nftTrackerPanel.lagNote') }}
          </span>
        </div>

        <div class="tracker-table-wrap">
          <table class="tracker-table">
            <thead>
              <tr>
                <th scope="col">{{ $t('nftTrackerPanel.colHost') }}</th>
                <th scope="col">{{ $t('nftTrackerPanel.colStatus') }}</th>
                <th scope="col">{{ $t('nftTrackerPanel.colVersion') }}</th>
                <th scope="col">{{ $t('nftTrackerPanel.colLastBlock') }}</th>
                <th scope="col">{{ $t('nftTrackerPanel.colLag') }}</th>
                <th scope="col">{{ $t('nftTrackerPanel.colLastTime') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.host">
                <td class="tracker-table__host">{{ prettyHost(row.host) }}</td>
                <td>
                  <span class="tracker-status" :class="row.ok ? 'tracker-status--ok' : 'tracker-status--fail'">
                    <q-icon :name="row.ok ? 'check_circle' : 'cancel'" size="14px" aria-hidden="true" />
                    {{ row.ok ? $t('nftTrackerPanel.statusOk') : $t('nftTrackerPanel.statusFail') }}
                  </span>
                </td>
                <td>
                  <span v-if="row.versionOk">{{ shortVersion(row) }}</span>
                  <span v-else class="tracker-error">{{ row.versionError || $t('nftTrackerPanel.unavailable') }}</span>
                </td>
                <td>
                  <span v-if="row.syncOk">{{ formatCount(row.lastBlockNum) }}</span>
                  <span v-else class="tracker-error">{{ row.syncError || $t('nftTrackerPanel.unavailable') }}</span>
                </td>
                <td>
                  <span v-if="row.syncOk">{{ lagLabel(row) }}</span>
                  <span v-else class="tracker-muted">—</span>
                </td>
                <td>
                  <span v-if="row.syncOk">{{ formatTime(row.lastBlockTime) }}</span>
                  <span v-else class="tracker-muted">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.tracker-panel {
  overflow: hidden;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.tracker-panel__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.tracker-panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.tracker-panel__note {
  flex: 1 1 320px;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.tracker-panel__note code {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.tracker-panel__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.tracker-state {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.tracker-state--error {
  color: var(--c-text);
}

.tracker-summary {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.tracker-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  font-size: var(--fs-2xs);
  font-weight: 600;
  border: 1px solid transparent;
}

.tracker-chip--ok {
  color: var(--c-positive);
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  background: color-mix(in srgb, var(--c-positive) 10%, transparent);
}

.tracker-chip--warn {
  color: var(--c-warning);
  border-color: color-mix(in srgb, var(--c-warning) 35%, transparent);
  background: color-mix(in srgb, var(--c-warning) 10%, transparent);
}

.tracker-summary__note {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.tracker-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.tracker-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-xs);
}

.tracker-table th {
  padding: 0.5rem 0.65rem;
  text-align: left;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
  border-bottom: 1px solid var(--border-subtle);
}

.tracker-table td {
  padding: 0.55rem 0.65rem;
  vertical-align: top;
  color: var(--c-text);
  border-top: 1px solid var(--border-subtle);
  overflow-wrap: anywhere;
}

.tracker-table tbody tr:first-child td {
  border-top: 0;
}

.tracker-table__host {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: var(--fs-2xs);
}

.tracker-status {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-weight: 600;
  white-space: nowrap;
}

.tracker-status--ok {
  color: var(--c-positive);
}

.tracker-status--fail {
  color: var(--c-warning);
}

.tracker-error {
  color: var(--c-warning);
}

.tracker-muted {
  color: var(--c-text-faint);
}
</style>

<script>
import { formatDate, t } from 'src/i18n'
import { formatCount } from 'src/services/network'
import {
  NFT_TRACKER_TIMEOUT_MS,
  fetchNftSyncStatus,
  fetchNftVersion,
  resolveNftTrackerHosts
} from 'src/services/hive/nftTracker'

// Keep host probes bounded so a slow or dead host cannot fan out into eight
// simultaneous requests per endpoint.
const PROBE_CONCURRENCY = 2
const VERSION_MAX_CHARS = 12

export default {
  name: 'NftTrackerPanel',
  data () {
    return {
      loading: false,
      checked: false,
      error: '',
      rows: [],
      runId: 0,
      controller: null
    }
  },
  computed: {
    respondedCount () {
      return this.rows.filter(row => row.ok).length
    },
    maxBlock () {
      let best = null
      for (const row of this.rows) {
        if (!row.syncOk || !Number.isFinite(row.lastBlockNum)) continue
        best = best === null ? row.lastBlockNum : Math.max(best, row.lastBlockNum)
      }
      return best
    }
  },
  beforeUnmount () {
    this.runId += 1
    if (this.controller) {
      this.controller.abort()
      this.controller = null
    }
  },
  methods: {
    formatCount,
    prettyHost (host) {
      return String(host || '').replace(/^https?:\/\//, '').replace(/\/+$/, '')
    },
    shortVersion (row) {
      const value = String(row.version ?? '').replace(/^"|"$/g, '').trim()
      if (!value) return '—'
      return value.length > VERSION_MAX_CHARS ? value.slice(0, VERSION_MAX_CHARS) + '…' : value
    },
    formatTime (value) {
      if (!value) return '—'
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return String(value)
      return formatDate(date, {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
    },
    lagLabel (row) {
      if (this.maxBlock === null || !Number.isFinite(row.lastBlockNum)) return '—'
      const lag = this.maxBlock - row.lastBlockNum
      if (lag <= 0) return t('nftTrackerPanel.aheadAtTip')
      return t('nftTrackerPanel.lagBehind', { count: formatCount(lag) })
    },
    async probeHost (host, signal) {
      const options = {
        hosts: [host],
        cache: false,
        timeoutMs: NFT_TRACKER_TIMEOUT_MS,
        signal
      }
      const [versionResult, syncResult] = await Promise.all([
        fetchNftVersion(options),
        fetchNftSyncStatus(options)
      ])
      if (versionResult.aborted && syncResult.aborted) return null
      const versionOk = Boolean(versionResult.ok)
      const syncOk = Boolean(syncResult.ok)
      const syncData = syncOk ? syncResult.data : null
      return {
        host,
        ok: versionOk || syncOk,
        versionOk,
        version: versionOk ? versionResult.data : '',
        versionError: versionOk ? '' : (versionResult.error || t('nftTrackerPanel.unavailable')),
        syncOk,
        syncError: syncOk ? '' : (syncResult.error || t('nftTrackerPanel.unavailable')),
        lastBlockNum: syncOk ? Number(syncData?.last_block_num) : null,
        lastBlockTime: syncOk ? (syncData?.last_block_time || '') : ''
      }
    },
    async checkHosts () {
      if (this.loading) return
      const runId = this.runId + 1
      this.runId = runId
      if (this.controller) this.controller.abort()
      const controller = new AbortController()
      this.controller = controller
      this.loading = true
      this.checked = false
      this.error = ''
      this.rows = []

      try {
        let hosts = []
        try {
          const resolved = await resolveNftTrackerHosts({ force: true })
          hosts = Array.isArray(resolved) ? resolved : []
        } catch {
          hosts = []
        }
        if (this.runId !== runId) return
        hosts = [...new Set(hosts.filter(host => typeof host === 'string' && host.trim()))]
        if (!hosts.length) {
          this.error = t('nftTrackerPanel.noHostsAdvertised')
          return
        }

        const results = new Array(hosts.length).fill(null)
        let cursor = 0
        const workers = Array.from({ length: Math.min(PROBE_CONCURRENCY, hosts.length) }, async () => {
          while (cursor < hosts.length) {
            const index = cursor
            cursor += 1
            const row = await this.probeHost(hosts[index], controller.signal)
            if (this.runId !== runId) return
            results[index] = row
            this.rows = results.filter(Boolean)
          }
        })
        await Promise.all(workers)
        if (this.runId !== runId) return
        this.rows = results.filter(Boolean)
      } catch {
        if (this.runId === runId) {
          this.error = t('nftTrackerPanel.checkError')
        }
      } finally {
        if (this.runId === runId) {
          this.loading = false
          this.checked = true
          this.controller = null
        }
      }
    }
  }
}
</script>
