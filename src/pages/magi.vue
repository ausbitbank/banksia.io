<template>
  <q-page class="magi-page">
    <div class="magi-shell">
      <page-header
        :eyebrow="$t('magi.eyebrow')"
        :title="$t('magi.title')"
        :live="!loading"
        :intro="$t('magi.intro')"
      >
        <template #actions>
          <q-btn no-caps outline color="primary" icon="dns" :label="$t('magi.magiNodes')" to="/nodes?network=magi" />
          <q-btn flat round dense icon="refresh" :aria-label="$t('magi.refreshAria')" :title="$t('magi.refreshAria')" :loading="loading" @click="refresh" />
        </template>
      </page-header>

      <q-card flat bordered class="magi-search">
        <q-card-section class="magi-search__body">
          <div class="magi-search__row">
            <q-input
              v-model.trim="contractInput"
              dense
              outlined
              clearable
              :label="$t('magi.contractIdLabel')"
              :placeholder="$t('magi.contractIdPlaceholder')"
              :aria-label="$t('magi.contractIdAria')"
              class="magi-search__input"
              @keyup.enter="openContract"
            >
              <template #prepend><q-icon name="search" size="18px" aria-hidden="true" /></template>
            </q-input>
            <q-btn unelevated no-caps color="primary" icon="travel_explore" :label="$t('magi.loadContract')" :disable="!contractInput" @click="openContract" />
          </div>
          <p class="magi-search__hint">
            {{ $t('magi.tipBefore') }} <router-link to="/nodes?network=magi">{{ $t('magi.tipLink') }}</router-link>
            {{ $t('magi.tipMid') }} <code>vsc1</code>.
          </p>
        </q-card-section>
      </q-card>

      <q-banner v-if="error" rounded class="magi-banner" role="alert">
        <template #avatar><q-icon name="error_outline" aria-hidden="true" /></template>
        {{ error }}
        <template #action><q-btn flat no-caps color="primary" :label="$t('magi.retry')" @click="refresh" /></template>
      </q-banner>

      <skeleton v-if="loading && !contract" :rows="6" :label="$t('magi.loadingContract')" />

      <template v-else-if="contract">
        <div class="ui-stat-grid">
          <stat-card :label="$t('magi.statContract')" :value="contract.name || $t('magi.unnamed')" icon="description" :hint="shortId(contract.id)" />
          <stat-card :label="$t('magi.runtime')" :value="contract.runtime || '—'" icon="memory" :hint="contract.owner || $t('magi.ownerUnavailable')" />
          <stat-card :label="$t('magi.created')" :value="formatCount(contract.creation_height)" icon="add_box" :hint="contract.creation_ts ? timeLabel(contract.creation_ts) : $t('magi.creationUnavailable')" />
          <stat-card :label="$t('magi.pendingUpdates')" :value="pending.length" icon="pending_actions" :status-label="pending.length ? $t('magi.queued') : $t('magi.none')" :status-color="pending.length ? 'orange' : 'green'" :hint="$t('magi.pendingHint')" />
        </div>

        <section class="magi-section" aria-labelledby="magi-contract-title">
          <div class="magi-section__head">
            <div>
              <div class="home-eyebrow">{{ $t('magi.contractEyebrow') }}</div>
              <h2 id="magi-contract-title" class="magi-section__title">{{ contract.name || $t('magi.unnamedContract') }}</h2>
            </div>
            <a :href="explorerUrl" target="_blank" rel="noopener noreferrer" class="magi-link">
              {{ $t('magi.openInExplorer') }} <q-icon name="open_in_new" size="13px" aria-hidden="true" />
            </a>
          </div>

          <q-card flat bordered class="home-card home-panel magi-card">
            <q-card-section class="magi-meta">
              <div><span>{{ $t('magi.metaId') }}</span><strong>{{ contract.id }}</strong></div>
              <div><span>{{ $t('magi.metaOwner') }}</span><strong>{{ contract.owner || '—' }}</strong></div>
              <div><span>{{ $t('magi.metaCreator') }}</span><strong>{{ contract.creator || '—' }}</strong></div>
              <div><span>{{ $t('magi.metaCodeCid') }}</span><strong>{{ contract.code || '—' }}</strong></div>
              <div><span>{{ $t('magi.metaActivation') }}</span><strong>{{ formatCount(contract.activation_height) }}</strong></div>
              <div><span>{{ $t('magi.metaProposer') }}</span><strong>{{ contract.proposer || '—' }}</strong></div>
            </q-card-section>
            <q-card-section v-if="contract.description" class="magi-description">
              {{ contract.description }}
            </q-card-section>
          </q-card>
        </section>

        <section class="magi-section" aria-labelledby="magi-state-title">
          <div class="magi-section__head">
            <div>
              <div class="home-eyebrow">{{ $t('magi.readOnlyEyebrow') }}</div>
              <h2 id="magi-state-title" class="magi-section__title">{{ $t('magi.stateReaderTitle') }}</h2>
            </div>
            <span class="magi-section__hint">{{ $t('magi.stateReaderHint') }}</span>
          </div>

          <q-card flat bordered class="magi-card">
            <q-card-section class="magi-form">
              <q-input
                v-model.trim="stateKey"
                dense
                outlined
                :label="$t('magi.stateKeyLabel')"
                :placeholder="$t('magi.stateKeyPlaceholder')"
                :aria-label="$t('magi.stateKeyLabel')"
                @keyup.enter="readState"
              />
              <q-btn unelevated no-caps color="primary" icon="search" :label="$t('magi.readState')" :loading="stateLoading" :disable="!stateKey" @click="readState" />
            </q-card-section>
            <div v-if="stateError" class="magi-inline-error">{{ stateError }}</div>
            <pre v-if="stateValue" class="magi-json">{{ stateValue }}</pre>
          </q-card>
        </section>

        <section class="magi-section" aria-labelledby="magi-sim-title">
          <div class="magi-section__head">
            <div>
              <div class="home-eyebrow">{{ $t('magi.readOnlyEyebrow') }}</div>
              <h2 id="magi-sim-title" class="magi-section__title">{{ $t('magi.simTitle') }}</h2>
            </div>
            <span class="magi-section__hint">{{ $t('magi.simHint') }}</span>
          </div>

          <q-card flat bordered class="magi-card">
            <q-card-section class="magi-sim-grid">
              <q-input v-model.trim="action" dense outlined :label="$t('magi.actionLabel')" :placeholder="$t('magi.actionPlaceholder')" :aria-label="$t('magi.actionAria')" />
              <q-input v-model.trim="payload" dense outlined :label="$t('magi.payloadLabel')" :placeholder="$t('magi.payloadPlaceholder')" :aria-label="$t('magi.payloadAria')" />
              <q-input v-model.trim="simAccount" dense outlined :label="$t('magi.accountLabel')" :aria-label="$t('magi.accountAria')" />
              <q-select v-model="keyType" :options="keyTypeOptions" emit-value map-options dense outlined :label="$t('magi.authorityLabel')" :aria-label="$t('magi.authorityAria')" />
              <q-input v-model.number="rcLimit" dense outlined type="number" :label="$t('magi.rcLimitLabel')" :aria-label="$t('magi.rcLimitAria')" />
              <q-btn unelevated no-caps color="primary" icon="play_arrow" :label="$t('magi.simulate')" :loading="simLoading" :disable="!action" @click="simulate" />
            </q-card-section>
            <div v-if="simError" class="magi-inline-error">{{ simError }}</div>
            <pre v-if="simValue" class="magi-json">{{ simValue }}</pre>
          </q-card>
        </section>

        <section v-if="pending.length" class="magi-section" aria-labelledby="magi-pending-title">
          <div class="magi-section__head">
            <div>
              <div class="home-eyebrow">{{ $t('magi.timelockEyebrow') }}</div>
              <h2 id="magi-pending-title" class="magi-section__title">{{ $t('magi.pendingUpdatesTitle') }}</h2>
            </div>
          </div>
          <data-table
            :columns="pendingColumns"
            :rows="pending"
            row-key="tx_id"
            :caption="$t('magi.pendingTableCaption')"
            :empty-message="$t('magi.pendingEmpty')"
          >
            <template #cell-activation_height="{ value }">{{ formatCount(value) }}</template>
            <template #cell-activation_ts="{ value }">{{ value ? timeLabel(value) : '—' }}</template>
          </data-table>
        </section>

        <section class="magi-section" aria-labelledby="magi-outputs-title">
          <div class="magi-section__head">
            <div>
              <div class="home-eyebrow">{{ $t('magi.executionEyebrow') }}</div>
              <h2 id="magi-outputs-title" class="magi-section__title">{{ $t('magi.recentOutputsTitle') }}</h2>
            </div>
            <span class="magi-section__hint">{{ $t('magi.outputsCount', { count: outputs.length }) }}</span>
          </div>
          <data-table
            :columns="outputColumns"
            :rows="outputRows"
            row-key="id"
            :caption="$t('magi.outputsCaption')"
            empty-icon="play_circle"
            :empty-message="$t('magi.noOutputs')"
          >
            <template #cell-block_height="{ value }">{{ formatCount(value) }}</template>
            <template #cell-result="{ row }">
              <q-badge :color="row.ok ? 'green-9' : 'red-9'" text-color="white">{{ row.ok ? $t('magi.ok') : $t('magi.error') }}</q-badge>
              <span class="magi-output-ret">{{ row.ret }}</span>
            </template>
          </data-table>
        </section>
      </template>

      <section v-else-if="!loading" class="magi-section" aria-labelledby="magi-recent-title">
        <div class="magi-section__head">
          <div>
            <div class="home-eyebrow">{{ $t('magi.directoryEyebrow') }}</div>
            <h2 id="magi-recent-title" class="magi-section__title">{{ $t('magi.recentTitle') }}</h2>
          </div>
          <span class="magi-section__hint">{{ $t('magi.recentHint') }}</span>
        </div>
        <data-table
          :columns="recentColumns"
          :rows="recentRows"
          row-key="id"
          :caption="$t('magi.recentTableCaption')"
          :loading="recentLoading"
          :empty-message="$t('magi.recentUnavailable')"
        >
          <template #cell-id="{ row }">
            <router-link :to="{ name: 'magi', query: { contract: row.id } }" class="magi-contract-link">{{ shortId(row.id) }}</router-link>
          </template>
          <template #cell-name="{ row }">
            <router-link :to="{ name: 'magi', query: { contract: row.id } }" class="magi-contract-link">{{ row.name || $t('magi.unnamed') }}</router-link>
          </template>
          <template #cell-creation_height="{ value }">{{ formatCount(value) }}</template>
        </data-table>
      </section>
    </div>
  </q-page>
</template>

<style scoped>
.magi-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.magi-shell {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.ui-stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 205px), 1fr));
  align-items: stretch;
  gap: var(--space-3);
}

.magi-search {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.magi-search__body {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.magi-search__row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.magi-search__input {
  flex: 1 1 320px;
  min-width: 200px;
}

.magi-search__hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.magi-search__hint a {
  color: var(--c-link);
  text-decoration: none;
}

.magi-search__hint code {
  color: var(--c-text-muted);
}

.magi-banner {
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-warning-soft);
}

.magi-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.magi-section__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.magi-section__title {
  margin: 0.15rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.magi-section__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.magi-card {
  overflow: hidden;
}

.magi-meta {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
}

.magi-meta > div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.magi-meta span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.magi-meta strong {
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.magi-description {
  padding-top: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.magi-form {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.magi-form .q-input {
  flex: 1 1 280px;
  min-width: 200px;
}

.magi-sim-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
  align-items: center;
}

.magi-sim-grid .q-btn {
  grid-column: 1 / -1;
  justify-self: start;
}

.magi-inline-error {
  margin: 0 0.9rem 0.6rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
}

.magi-json {
  margin: 0;
  padding: 0.75rem 0.9rem;
  overflow-x: auto;
  border-top: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-shadow) 18%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.magi-link {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-decoration: none;
}

.magi-link:hover {
  text-decoration: underline;
}

.magi-contract-link {
  color: var(--c-link);
  font-weight: 600;
  text-decoration: none;
}

.magi-contract-link:hover {
  text-decoration: underline;
}

.magi-output-ret {
  display: block;
  margin-top: 0.15rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

@media (max-width: 799px) {
  .magi-meta,
  .magi-sim-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 599px) {
  .magi-shell {
    padding: var(--space-3) 0.7rem var(--space-5);
  }

  .magi-meta,
  .magi-sim-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<script>
import dayjs from 'src/utils/dayjs'
import PageHeader from 'components/ui/PageHeader.vue'
import StatCard from 'components/ui/StatCard.vue'
import Skeleton from 'components/ui/Skeleton.vue'
import DataTable from 'components/ui/DataTable.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { t } from 'src/i18n'
import { formatCount } from 'src/services/network'
import {
  fetchMagiContract,
  fetchMagiContractState,
  fetchRecentMagiContracts,
  simulateMagiContractCall
} from 'src/services/magi'

function shortId (id) {
  const value = String(id || '')
  return value.length > 18 ? value.slice(0, 10) + '…' + value.slice(-6) : value
}

export default {
  name: 'MagiContracts',
  components: { PageHeader, StatCard, Skeleton, DataTable },
  data () {
    return {
      contractInput: String(this.$route.query.contract || ''),
      contract: null,
      pending: [],
      outputs: [],
      recent: [],
      loading: false,
      recentLoading: false,
      error: '',
      stateKey: '',
      stateValue: '',
      stateError: '',
      stateLoading: false,
      action: 'dumpEnv',
      payload: '',
      simAccount: this.$hiveStore.user.username ? 'hive:' + this.$hiveStore.user.username : 'hive:vsc.dao',
      keyType: 'posting',
      keyTypeOptions: [
        { label: t('magi.posting'), value: 'posting' },
        { label: t('magi.active'), value: 'active' }
      ],
      rcLimit: 300,
      simValue: '',
      simError: '',
      simLoading: false
    }
  },
  computed: {
    pendingColumns () {
      return [
        { key: 'tx_id', label: t('magi.colTransaction') },
        { key: 'proposer', label: t('magi.colProposer') },
        { key: 'activation_height', label: t('magi.colActivates'), align: 'right' },
        { key: 'activation_ts', label: t('magi.colEstimated'), align: 'right' }
      ]
    },
    outputColumns () {
      return [
        { key: 'block_height', label: t('magi.colBlock'), align: 'right' },
        { key: 'timestamp', label: t('magi.colTime') },
        { key: 'result', label: t('magi.colResult') }
      ]
    },
    outputRows () {
      return this.outputs.map(output => {
        const result = output.results?.[0] || {}
        return {
          id: output.id,
          block_height: output.block_height,
          timestamp: output.timestamp,
          ok: result.ok !== false,
          ret: result.ret || t('magi.noReturnValue')
        }
      })
    },
    recentColumns () {
      return [
        { key: 'id', label: t('magi.colContract') },
        { key: 'name', label: t('magi.colName') },
        { key: 'owner', label: t('magi.colOwner') },
        { key: 'runtime', label: t('magi.colRuntime') },
        { key: 'creation_height', label: t('magi.colCreated'), align: 'right' }
      ]
    },
    recentRows () {
      return this.recent.map(contract => ({ ...contract }))
    },
    explorerUrl () {
      return 'https://vsc.techcoderx.com/contract/' + encodeURIComponent(this.contract?.id || '')
    }
  },
  watch: {
    '$route.query.contract' (value) {
      const id = String(value || '')
      this.contractInput = id
      if (id) this.loadContract(id)
    }
  },
  mounted () {
    setPageMeta({
      title: t('magi.metaTitle'),
      description: t('magi.metaDescription'),
      url: '/magi'
    })
    if (this.contractInput) {
      this.loadContract(this.contractInput)
    } else {
      this.loadRecent()
    }
  },
  methods: {
    formatCount,
    shortId,
    timeLabel (timestamp) {
      return timestamp ? dayjs.utc(timestamp).fromNow() : '—'
    },
    async refresh () {
      if (this.contractInput) return this.loadContract(this.contractInput, true)
      return this.loadRecent(true)
    },
    openContract () {
      const id = this.contractInput.trim()
      if (!id) return
      if (this.$route.query.contract === id) {
        this.loadContract(id)
      } else {
        this.$router.replace({ name: 'magi', query: { contract: id } })
      }
    },
    async loadContract (id, force = false) {
      const contractId = String(id || '').trim()
      if (!contractId || this.loading) return
      this.loading = true
      this.error = ''
      this.contract = null
      this.pending = []
      this.outputs = []
      this.stateValue = ''
      this.stateError = ''
      this.simValue = ''
      this.simError = ''
      try {
        const data = await fetchMagiContract(contractId, { outputLimit: 25, force })
        if (!data?.contract) {
          this.error = t('magi.notFound', { id: shortId(contractId) })
          this.loadRecent(true)
          return
        }
        this.contract = data.contract
        this.pending = data.pending || []
        this.outputs = data.outputs || []
      } catch {
        this.error = t('magi.unavailable')
      } finally {
        this.loading = false
      }
    },
    async loadRecent (force = false) {
      if (this.recentLoading) return
      this.recentLoading = true
      try {
        const data = await fetchRecentMagiContracts(12, { force })
        this.recent = data?.contracts || []
      } catch {
        this.recent = []
      } finally {
        this.recentLoading = false
      }
    },
    async readState () {
      const keys = this.stateKey.split(',').map(key => key.trim()).filter(Boolean)
      if (!this.contract?.id || !keys.length) return
      this.stateLoading = true
      this.stateError = ''
      this.stateValue = ''
      try {
        const data = await fetchMagiContractState(this.contract.id, keys, { force: true })
        this.stateValue = JSON.stringify(data?.state || {}, null, 2)
      } catch (error) {
        this.stateError = error?.message || t('magi.stateReadFailed')
      } finally {
        this.stateLoading = false
      }
    },
    async simulate () {
      if (!this.contract?.id || !this.action) return
      this.simLoading = true
      this.simError = ''
      this.simValue = ''
      try {
        const data = await simulateMagiContractCall({
          contractId: this.contract.id,
          action: this.action,
          payload: this.payload,
          rcLimit: this.rcLimit,
          account: this.simAccount,
          keyType: this.keyType
        }, { force: true })
        this.simValue = JSON.stringify(data?.result || {}, null, 2)
      } catch (error) {
        this.simError = error?.message || t('magi.simulationFailed')
      } finally {
        this.simLoading = false
      }
    }
  }
}
</script>
