<template>
  <q-page class="nft-page">
    <div class="nft-shell">
      <page-header
        :eyebrow="$t('nfts.eyebrow')"
        :title="$t('nfts.title')"
        :intro="$t('nfts.intro')"
      >
        <template #actions>
          <q-btn
            no-caps
            outline
            color="primary"
            icon="refresh"
            :label="$t('nfts.refresh')"
            :loading="loading || loadingMore"
            @click="refresh"
          />
        </template>
      </page-header>

      <div v-if="sync" class="nft-sync" role="status">
        <q-icon name="sync" size="16px" aria-hidden="true" />
        <span>
          {{ $t('nfts.indexedBy') }}
          <template v-if="syncBlockNum">
            {{ $t('nfts.lastIndexedBlock') }}
            <router-link :to="'/b/' + syncBlockNum" class="nft-link">
              #{{ formatBlock(syncBlockNum) }}
            </router-link>
          </template>
          <template v-else>
            {{ $t('nfts.lastIndexedBlockPlain', { block: sync.last_block_num }) }}
          </template>
          <template v-if="syncTimeLabel"> {{ $t('nfts.atTime', { time: syncTimeLabel }) }}</template>
        </span>
      </div>

      <q-card flat bordered class="nft-toolbar">
        <q-card-section class="nft-toolbar__body">
          <q-input
            v-model="search"
            dense
            outlined
            clearable
            debounce="150"
            class="nft-toolbar__search"
            :label="$t('nfts.filterLabel')"
            :placeholder="$t('nfts.filterPlaceholder')"
            :aria-label="$t('nfts.filterAria')"
          >
            <template #prepend>
              <q-icon name="search" size="18px" aria-hidden="true" />
            </template>
          </q-input>
          <span class="nft-toolbar__hint">
            <template v-if="searchQuery">
              {{ $t('nfts.showingFiltered', { count: types.length, filtered: filteredTypes.length }) }}
            </template>
            <template v-else>
              {{ $t('nfts.collectionsLoaded', { count: types.length }) }}
            </template>
            {{ $t('nfts.filteringHint') }}
          </span>
        </q-card-section>
      </q-card>

      <q-banner v-if="error && !types.length" rounded class="nft-banner" role="alert">
        <template #avatar>
          <q-icon name="error_outline" aria-hidden="true" />
        </template>
        {{ $t('nfts.loadError', { error }) }}
        <template #action>
          <q-btn
            flat
            no-caps
            color="primary"
            :label="$t('common.retry')"
            :loading="loading"
            @click="refresh"
          />
        </template>
      </q-banner>

      <skeleton
        v-if="loading && !types.length"
        :rows="6"
        :label="$t('nfts.loadingCollections')"
      />

      <empty-state
        v-else-if="!loading && !error && !types.length"
        icon="category"
        :title="$t('nfts.emptyTitle')"
        :message="$t('nfts.emptyMessage')"
        :action-label="$t('nfts.refresh')"
        action-icon="refresh"
        @action="refresh"
      />

      <empty-state
        v-else-if="types.length && !filteredTypes.length"
        icon="search_off"
        :title="$t('nfts.noMatchTitle')"
        :message="noMatchMessage"
        :action-label="$t('nfts.clearFilter')"
        action-icon="clear"
        @action="clearSearch"
      />

      <div v-else-if="types.length" class="nft-grid" role="group" :aria-label="$t('nfts.title')">
        <nft-collection-card
          v-for="type in filteredTypes"
          :key="typeKey(type)"
          :type="type"
        />
      </div>

      <div v-if="types.length && (hasMore || loadingMore || loadMoreError || pageCapReached)" class="nft-more">
        <div v-if="loadMoreError" class="nft-inline-error" role="alert">
          {{ $t('nfts.loadMoreError', { error: loadMoreError }) }}
        </div>
        <q-btn
          v-if="hasMore && !pageCapReached"
          no-caps
          outline
          color="primary"
          icon="expand_more"
          :label="loadMoreError ? $t('nfts.retryLoadMore') : $t('nfts.loadMore')"
          :loading="loadingMore"
          :disable="loadingMore"
          @click="loadTypes({ reset: false })"
        />
        <p v-if="pageCapReached" class="nft-note">
          {{ $t('nfts.pageCapNote', { pages: capPages, rows: capRows }) }}
        </p>
        <p
          v-else-if="!hasMore && !loadMoreError && !loading"
          class="nft-note"
        >
          {{ $t('nfts.allLoaded', { count: types.length }) }}
        </p>
      </div>

      <p class="nft-note nft-note--footer">
        {{ $t('nfts.footerNote') }}
      </p>
    </div>
  </q-page>
</template>

<script>
import { formatNumber, t } from 'src/i18n'
import PageHeader from 'components/ui/PageHeader.vue'
import Skeleton from 'components/ui/Skeleton.vue'
import EmptyState from 'components/ui/EmptyState.vue'
import NftCollectionCard from 'components/nft/NftCollectionCard.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import dayjs from 'src/utils/dayjs'
import { fetchNftSyncStatus, fetchNftTypes } from 'src/services/hive/nftTracker'

const PAGE_SIZE = 24
const MAX_PAGES = 20

function formatUtc (value) {
  if (value === null || value === undefined || value === '') return ''
  const parsed = dayjs.utc(value)
  return parsed.isValid() ? parsed.format('D MMM YYYY, HH:mm') + ' UTC' : ''
}

export default {
  name: 'NftsPage',
  components: {
    PageHeader,
    Skeleton,
    EmptyState,
    NftCollectionCard
  },
  data () {
    return {
      types: [],
      search: '',
      loading: true,
      loadingMore: false,
      error: '',
      loadMoreError: '',
      hasMore: true,
      pageCapReached: false,
      pagesLoaded: 0,
      lastId: null,
      sync: null
    }
  },
  computed: {
    searchQuery () {
      return String(this.search || '').trim().toLowerCase()
    },
    filteredTypes () {
      const query = this.searchQuery
      if (!query) return this.types
      return this.types.filter((type) => {
        if (!type) return false
        return [type.creator, type.symbol, type.name]
          .some((value) => String(value ?? '').toLowerCase().includes(query))
      })
    },
    syncBlockNum () {
      const num = Number(this.sync?.last_block_num)
      return Number.isFinite(num) && num > 0 ? num : null
    },
    syncTimeLabel () {
      return formatUtc(this.sync?.last_block_time)
    },
    noMatchMessage () {
      return t('nfts.noMatchMessage', {
        count: this.types.length,
        query: String(this.search || '').trim()
      })
    },
    capPages () {
      return MAX_PAGES
    },
    capRows () {
      return MAX_PAGES * PAGE_SIZE
    }
  },
  created () {
    this.typesController = null
    this.syncController = null
  },
  mounted () {
    setPageMeta({
      title: t('nfts.metaTitle'),
      description: t('nfts.metaDescription'),
      url: '/nfts'
    })
    this.loadTypes({ reset: true })
    this.loadSync()
  },
  beforeUnmount () {
    if (this.typesController) this.typesController.abort()
    if (this.syncController) this.syncController.abort()
    this.typesController = null
    this.syncController = null
  },
  methods: {
    typeKey (type) {
      if (type?.id !== null && type?.id !== undefined) return 'id-' + String(type.id)
      return String(type?.creator ?? '') + '/' + String(type?.symbol ?? '')
    },
    formatBlock (num) {
      return formatNumber(Number(num))
    },
    clearSearch () {
      this.search = ''
    },
    refresh () {
      this.loadSync({ force: true })
      return this.loadTypes({ reset: true, force: true })
    },
    async loadSync ({ force = false } = {}) {
      if (this.syncController) this.syncController.abort()
      const controller = new AbortController()
      this.syncController = controller
      const result = await fetchNftSyncStatus({ force, signal: controller.signal })
      if (controller !== this.syncController || controller.signal.aborted || result.aborted) return
      this.sync = result.ok && result.data ? result.data : null
    },
    async loadTypes ({ reset = false, force = false } = {}) {
      if (!reset && (this.loading || this.loadingMore || !this.hasMore || this.pageCapReached)) return

      if (reset) {
        if (this.typesController) this.typesController.abort()
        this.typesController = new AbortController()
        this.loading = true
        this.loadingMore = false
        this.error = ''
        this.loadMoreError = ''
        this.types = []
        this.lastId = null
        this.pagesLoaded = 0
        this.hasMore = true
        this.pageCapReached = false
      } else {
        if (!this.typesController) this.typesController = new AbortController()
        this.loadingMore = true
        this.loadMoreError = ''
      }

      const controller = this.typesController
      const previousLastId = reset ? null : this.lastId
      const result = await fetchNftTypes({
        count: PAGE_SIZE,
        lastId: reset ? undefined : this.lastId,
        force: force && reset,
        signal: controller.signal
      })

      if (controller !== this.typesController || controller.signal.aborted || result.aborted) return

      if (reset) this.loading = false
      else this.loadingMore = false

      if (!result.ok) {
        const message = result.error || t('nfts.trackerFailed')
        if (reset) this.error = message
        else this.loadMoreError = message
        return
      }

      const page = Array.isArray(result.data) ? result.data : []
      if (reset) this.types = page.slice()
      else this.types.push(...page)
      this.pagesLoaded += 1

      const lastItem = page.length ? page[page.length - 1] : null
      const nextLastId = lastItem?.id ?? null
      this.lastId = nextLastId
      const fullPage = page.length === PAGE_SIZE
      const hasCursor = nextLastId !== null && nextLastId !== undefined
      const repeatedCursor = fullPage && hasCursor && previousLastId !== null && previousLastId !== undefined &&
        String(nextLastId) === String(previousLastId)

      if (repeatedCursor) {
        this.hasMore = false
        this.loadMoreError = t('nfts.repeatedCursor')
      } else {
        this.hasMore = fullPage && hasCursor
      }
      this.pageCapReached = this.hasMore && this.pagesLoaded >= MAX_PAGES
    }
  }
}
</script>

<style scoped>
.nft-page {
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.nft-shell {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
}

.nft-sync {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-overlay-weak);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.nft-link {
  color: var(--c-link);
  text-decoration: none;
}

.nft-link:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.nft-toolbar__body {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: var(--space-3) var(--space-4);
}

.nft-toolbar__search {
  flex: 1 1 280px;
  max-width: 420px;
}

.nft-toolbar__hint {
  flex: 1 1 260px;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.nft-banner {
  background: color-mix(in srgb, var(--c-negative) 10%, var(--c-card));
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.nft-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(265px, 1fr));
  gap: var(--space-3);
}

.nft-more {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) 0;
}

.nft-inline-error {
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: 1px solid color-mix(in srgb, var(--c-negative) 35%, transparent);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-negative) 8%, var(--c-card));
  color: var(--c-text);
  font-size: var(--fs-xs);
  text-align: center;
}

.nft-note {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.55;
  text-align: center;
  max-width: 680px;
}

.nft-note--footer {
  text-align: left;
  max-width: none;
  padding-top: var(--space-2);
  border-top: 1px solid var(--c-border-subtle);
}

@media (max-width: 599px) {
  .nft-page {
    padding: var(--space-4) var(--space-3) var(--space-5);
  }

  .nft-toolbar__body {
    align-items: stretch;
  }

  .nft-toolbar__search {
    max-width: none;
  }
}
</style>
