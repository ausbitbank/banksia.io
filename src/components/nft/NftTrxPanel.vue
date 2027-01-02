<template>
  <section v-if="hasNftOperations" class="nft-trx" aria-labelledby="nft-trx-title">
    <div class="nft-trx__head">
      <div class="nft-trx__head-text">
        <div class="nft-trx__eyebrow">{{ $t('nftTrxPanel.eyebrow') }}</div>
        <h2 id="nft-trx-title" class="nft-trx__title">{{ $t('nftTrxPanel.title') }}</h2>
        <p class="nft-trx__hint">
          {{ $t('nftTrxPanel.hint') }}
        </p>
      </div>
      <q-btn
        flat
        dense
        no-caps
        icon="refresh"
        :label="$t('nftTrxPanel.refresh')"
        :loading="loading"
        :aria-label="$t('nftTrxPanel.refreshAria')"
        @click="load(true)"
      />
    </div>

    <div v-if="!loading && bothFailed" class="nft-trx__state" role="alert">
      <q-icon name="cloud_off" size="1.8em" aria-hidden="true" />
      <div class="nft-trx__state-text">
        <div class="nft-trx__state-title">{{ $t('nftTrxPanel.loadErrorTitle') }}</div>
        <p class="nft-trx__state-detail">
          {{ $t('nftTrxPanel.loadErrorDetail') }}
        </p>
      </div>
      <q-btn outline no-caps color="primary" icon="refresh" :label="$t('nftTrxPanel.retry')" @click="load(true)" />
    </div>

    <div v-else-if="loading" class="nft-trx__loading" role="status" aria-busy="true" :aria-label="$t('nftTrxPanel.loadingAria')">
      <div class="nft-trx__loading-block">
        <q-skeleton type="text" width="170px" />
        <q-skeleton type="rect" height="46px" />
        <q-skeleton type="rect" height="46px" />
      </div>
      <div class="nft-trx__loading-block">
        <q-skeleton type="text" width="250px" />
        <q-skeleton type="rect" height="64px" />
        <q-skeleton type="rect" height="64px" />
      </div>
    </div>

    <template v-else>
      <div v-if="partialWarning" class="nft-trx__warning" role="status">
        <q-icon name="info_outline" size="16px" aria-hidden="true" />
        <span>{{ partialWarning }}</span>
      </div>

      <section class="nft-trx__section" aria-labelledby="nft-trx-results-title">
        <div class="nft-trx__section-head">
          <h3 id="nft-trx-results-title" class="nft-trx__section-title">{{ $t('nftTrxPanel.indexingResults') }}</h3>
          <q-badge v-if="!resultsError" color="blue-grey-9">{{ results.length }}</q-badge>
        </div>

        <div v-if="resultsError" class="nft-trx__section-error">
          <q-icon name="warning_amber" size="16px" aria-hidden="true" />
          <span>{{ $t('nftTrxPanel.indexingResultsError', { error: resultsError }) }}</span>
        </div>
        <p v-else-if="!results.length" class="nft-trx__empty">
          {{ $t('nftTrxPanel.noIndexingResults') }}
        </p>
        <div v-else class="nft-trx__rows">
          <div
            v-for="(row, index) in results"
            :key="row.id ?? index"
            class="nft-trx__row"
          >
            <div class="nft-trx__row-line">
              <q-badge color="deep-purple">{{ row.action || $t('nftTrxPanel.unknownAction') }}</q-badge>
              <router-link
                v-if="resultSymbolLink(row)"
                :to="resultSymbolLink(row)"
                class="nft-trx__symbol"
              >
                {{ row.symbol }}
              </router-link>
              <span v-else class="nft-trx__symbol">{{ row.symbol || $t('nftTrxPanel.unknownSymbol') }}</span>
              <span v-if="row.account" class="nft-trx__muted">
                {{ $t('nftTrxPanel.byAuthor') }} <router-link :to="'/@' + row.account">@{{ row.account }}</router-link>
              </span>
              <q-badge v-if="row.success" color="positive">{{ $t('nftTrxPanel.success') }}</q-badge>
              <q-badge v-else color="negative">{{ $t('nftTrxPanel.failed') }}</q-badge>
            </div>
            <div v-if="!row.success" class="nft-trx__row-error">
              {{ row.error_message || $t('nftTrxPanel.noErrorMessage') }}
            </div>
          </div>
        </div>
      </section>

      <section class="nft-trx__section" aria-labelledby="nft-trx-instances-title">
        <div class="nft-trx__section-head">
          <h3 id="nft-trx-instances-title" class="nft-trx__section-title">{{ $t('nftTrxPanel.instancesTitle') }}</h3>
          <q-badge v-if="!instancesError" color="blue-grey-9">{{ instanceRows.length }}</q-badge>
        </div>
        <p class="nft-trx__section-hint">
          {{ $t('nftTrxPanel.instancesHint') }}
        </p>

        <div v-if="instancesError" class="nft-trx__section-error">
          <q-icon name="warning_amber" size="16px" aria-hidden="true" />
          <span>{{ $t('nftTrxPanel.instancesError', { error: instancesError }) }}</span>
        </div>
        <p v-else-if="!instanceRows.length" class="nft-trx__empty">
          {{ $t('nftTrxPanel.noInstances') }}
        </p>
        <div v-else class="nft-trx__rows">
          <div
            v-for="row in instanceRows"
            :key="row.key"
            class="nft-trx__row"
            :class="{ 'nft-trx__row--with-media': rowMediaUrl(row) }"
          >
            <figure v-if="rowMediaUrl(row)" class="nft-trx__media">
              <img
                :src="rowMediaUrl(row)"
                :alt="row.media.alt"
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
                @error="onMediaError(row)"
              >
            </figure>
            <div class="nft-trx__row-body">
            <div class="nft-trx__row-line">
              <span class="nft-trx__label">{{ $t('nftTrxPanel.holderLabel') }}</span>
              <template v-if="isBurned(row)">
                <q-badge color="red-9">{{ $t('nftTrxPanel.burned') }}</q-badge>
                <span class="nft-trx__muted">{{ $t('nftTrxPanel.holderIsNull') }} <code>null</code></span>
              </template>
              <router-link v-else-if="row.holder" :to="'/@' + row.holder">@{{ row.holder }}</router-link>
              <span v-else class="nft-trx__muted">{{ $t('nftTrxPanel.unknownHolder') }}</span>

              <q-badge v-if="row.soulbound" color="deep-purple" outline :title="$t('nftTrxPanel.soulboundTitle')">
                {{ $t('nftTrxPanel.soulbound') }}
              </q-badge>

              <router-link
                v-if="instanceCollectionLink(row)"
                :to="instanceCollectionLink(row)"
                class="nft-trx__symbol"
              >
                {{ row.creator }}/{{ row.symbol }}
              </router-link>
              <span v-else-if="row.symbol" class="nft-trx__symbol">{{ row.symbol }}</span>
            </div>

            <div v-if="row.tags.length" class="nft-trx__row-line">
              <span class="nft-trx__label">{{ $t('nftTrxPanel.tags') }}</span>
              <span class="nft-trx__tags">
                <q-badge v-for="tag in row.tags" :key="tag" color="blue-grey-8" outline>{{ tag }}</q-badge>
              </span>
            </div>

            <div class="nft-trx__row-line">
              <span class="nft-trx__label">{{ $t('nftTrxPanel.idLabel') }}</span>
              <code class="nft-trx__id">{{ row.id || $t('nftTrxPanel.unknownId') }}</code>
              <router-link
                v-if="row.decodedId && row.decodedId.blockNum"
                :to="'/b/' + row.decodedId.blockNum"
                class="nft-trx__block-link"
              >
                {{ $t('nftTrxPanel.blockNumber', { block: row.decodedId.blockNum }) }}
              </router-link>
              <span v-else class="nft-trx__muted">{{ $t('nftTrxPanel.blockUnknown') }}</span>
            </div>

            <div class="nft-trx__data">
              <span class="nft-trx__label">{{ $t('nftTrxPanel.dataLabel') }}</span>
              <div v-if="!row.parsed.ok" class="nft-trx__data-invalid">
                {{ $t('nftTrxPanel.notValidJson') }} <code>{{ previewText(row.parsed.value) }}</code>
              </div>
              <template v-else-if="row.parsed.pretty">
                <div class="nft-trx__data-head">
                  <code class="nft-trx__data-preview">{{ previewText(row.parsed.pretty) }}</code>
                  <q-btn
                    flat
                    dense
                    no-caps
                    size="sm"
                    :icon="isDataOpen(row) ? 'expand_less' : 'data_object'"
                    :label="isDataOpen(row) ? $t('nftTrxPanel.hidePretty') : $t('nftTrxPanel.pretty')"
                    :aria-expanded="isDataOpen(row) ? 'true' : 'false'"
                    :aria-label="$t('nftTrxPanel.toggleDataAria', { id: row.id || row.key })"
                    @click="toggleData(row)"
                  />
                </div>
                <pre v-if="isDataOpen(row)" class="nft-trx__data-json">{{ row.parsed.pretty }}</pre>
              </template>
              <span v-else class="nft-trx__muted">{{ $t('nftTrxPanel.noData') }}</span>
            </div>
            </div>
          </div>
        </div>
      </section>
    </template>
  </section>
</template>

<script>
import { t } from 'src/i18n'
import {
  decodeNftInstanceId,
  nftTypePath,
  normalizeNftTags,
  parseNftInstanceData,
  splitNftSymbol
} from 'src/services/hive/nftProtocol'
import { fetchNftInstancesByTrx, fetchNftTrxResults } from 'src/services/hive/nftTracker'
import { resolveNftMedia } from 'src/services/hive/nftMedia'

export default {
  name: 'nft-trx-panel',
  props: {
    txId: { type: String, required: true },
    operations: { type: Array, required: true }
  },
  data () {
    return {
      loading: true,
      results: [],
      instances: [],
      resultsError: null,
      instancesError: null,
      dataOpen: {},
      failedMedia: {}
    }
  },
  computed: {
    hasNftOperations () {
      return Array.isArray(this.operations) && this.operations.some(operation =>
        Array.isArray(operation) && operation[0] === 'custom_json' && operation[1]?.id === 'NFT'
      )
    },
    bothFailed () {
      return Boolean(this.resultsError && this.instancesError)
    },
    partialWarning () {
      if (this.resultsError && !this.instancesError) {
        return t('nftTrxPanel.partialResultsError')
      }
      if (this.instancesError && !this.resultsError) {
        return t('nftTrxPanel.partialInstancesError')
      }
      return ''
    },
    instanceRows () {
      return this.instances.map((instance, index) => {
        const creator = instance?.creator == null ? '' : String(instance.creator)
        const symbol = instance?.symbol == null ? '' : String(instance.symbol)
        return {
          key: instance?.id == null ? 'instance-' + index : String(instance.id),
          id: instance?.id == null ? '' : String(instance.id),
          holder: instance?.holder == null ? '' : String(instance.holder),
          creator,
          symbol,
          soulbound: Boolean(instance?.soulbound),
          tags: normalizeNftTags(instance?.tags),
          parsed: parseNftInstanceData(instance?.data),
          decodedId: decodeNftInstanceId(instance?.id),
          media: resolveNftMedia(instance, { creator, symbol })
        }
      })
    }
  },
  watch: {
    txId () {
      if (this.hasNftOperations) this.load()
      else this.reset()
    },
    hasNftOperations (value) {
      if (value) this.load()
      else this.reset()
    }
  },
  created () {
    this.controller = null
  },
  mounted () {
    if (this.hasNftOperations) this.load()
    else this.loading = false
  },
  beforeUnmount () {
    this.controller?.abort()
    this.controller = null
  },
  methods: {
    reset () {
      this.controller?.abort()
      this.controller = null
      this.loading = false
      this.results = []
      this.instances = []
      this.resultsError = null
      this.instancesError = null
      this.dataOpen = {}
      this.failedMedia = {}
    },
    async load (force = false) {
      const txId = String(this.txId || '')
      this.controller?.abort()
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
      this.controller = controller
      const signal = controller?.signal

      this.loading = true
      this.resultsError = null
      this.instancesError = null
      this.dataOpen = {}
      this.failedMedia = {}

      let resultsRes
      let instancesRes
      try {
        [resultsRes, instancesRes] = await Promise.all([
          fetchNftTrxResults(txId, { signal, force }),
          fetchNftInstancesByTrx(txId, { signal, force })
        ])
      } catch (error) {
        const message = error?.message || t('nftTrxPanel.requestFailed')
        resultsRes = { ok: false, error: message }
        instancesRes = { ok: false, error: message }
      }

      if (this.controller !== controller || signal?.aborted) return

      this.results = resultsRes?.ok && Array.isArray(resultsRes.data) ? resultsRes.data : []
      this.resultsError = resultsRes?.ok ? null : (resultsRes?.error || t('nftTrxPanel.indexingResultsFailed'))
      this.instances = instancesRes?.ok && Array.isArray(instancesRes.data) ? instancesRes.data : []
      this.instancesError = instancesRes?.ok ? null : (instancesRes?.error || t('nftTrxPanel.instancesFailed'))
      this.loading = false
    },
    resultSymbolLink (row) {
      const parts = splitNftSymbol(row?.symbol)
      if (!parts.creator || !parts.symbol) return null
      return nftTypePath(parts.creator, parts.symbol)
    },
    instanceCollectionLink (row) {
      if (!row?.creator || !row?.symbol) return null
      return nftTypePath(row.creator, row.symbol)
    },
    isBurned (row) {
      return row?.holder === 'null'
    },
    rowMediaUrl (row) {
      if (!row?.media?.url) return ''
      return this.failedMedia[row.key] ? '' : row.media.url
    },
    onMediaError (row) {
      if (!row?.key) return
      this.failedMedia = { ...this.failedMedia, [row.key]: true }
    },
    previewText (value) {
      const flat = String(value ?? '').replace(/\s+/g, ' ').trim()
      return flat.length > 120 ? flat.slice(0, 119) + '…' : flat
    },
    isDataOpen (row) {
      return Boolean(this.dataOpen[row?.key])
    },
    toggleData (row) {
      if (!row?.key) return
      this.dataOpen = { ...this.dataOpen, [row.key]: !this.dataOpen[row.key] }
    }
  }
}
</script>

<style scoped>
.nft-trx {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-4);
  padding: 0.85rem 0.9rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.nft-trx__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.nft-trx__head-text {
  min-width: 0;
}

.nft-trx__eyebrow {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.nft-trx__title {
  margin: 0.2rem 0 0.25rem;
  font-size: var(--fs-lg);
  font-weight: 600;
}

.nft-trx__hint {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.nft-trx__state {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-muted);
}

.nft-trx__state-text {
  flex: 1;
  min-width: 12rem;
}

.nft-trx__state-title {
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.nft-trx__state-detail {
  margin: 0.25rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.nft-trx__loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.nft-trx__loading-block {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.nft-trx__warning {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.nft-trx__section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.nft-trx__section-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.nft-trx__section-title {
  margin: 0;
  font-size: var(--fs-base);
  font-weight: 600;
}

.nft-trx__section-hint {
  margin: -0.2rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.nft-trx__section-error {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.nft-trx__empty {
  margin: 0;
  padding: var(--space-2) 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.nft-trx__rows {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.nft-trx__row {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.nft-trx__row--with-media {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  align-items: start;
  gap: 0.6rem;
}

.nft-trx__row-body {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

.nft-trx__media {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  margin: 0;
  padding: 4px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 10%, var(--c-surface-2));
  overflow: hidden;
}

.nft-trx__media img {
  display: block;
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.nft-trx__row-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem 0.45rem;
  min-width: 0;
  font-size: var(--fs-sm);
}

.nft-trx__row-error {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.nft-trx__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.nft-trx__muted {
  color: var(--c-text-subtle);
}

.nft-trx__symbol {
  font-family: monospace;
  font-size: var(--fs-2xs);
}

.nft-trx__tags {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.2rem;
}

.nft-trx__id {
  color: var(--c-text-muted);
  font-family: monospace;
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.nft-trx__data {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.nft-trx__data-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
  min-width: 0;
}

.nft-trx__data-preview {
  min-width: 0;
  color: var(--c-text-muted);
  font-family: monospace;
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.nft-trx__data-json {
  max-height: 22rem;
  margin: 0;
  padding: 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-shadow) 18%, transparent);
  color: var(--c-text-soft);
  font-family: monospace;
  font-size: var(--fs-2xs);
  line-height: 1.5;
  overflow-x: auto;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.nft-trx__data-invalid {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}
</style>
