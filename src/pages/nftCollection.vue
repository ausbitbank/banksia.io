<template>
  <q-page class="nft-col-page">
    <div class="nft-col-shell">
      <page-header
        :eyebrow="$t('nftCollection.eyebrow')"
        :title="displayTitle"
        :intro="pageIntro"
      >
        <template #meta>
          <div class="nft-col-identity">
            <nft-collection-glyph :type="collectionVisual" size="md" />
            <div class="nft-col-identity__text">
              <span class="nft-col-identity__path">{{ creator }}/{{ symbol }}</span>
              <div
                v-if="loadedBreakdown.total"
                class="nft-col-identity__breakdown"
                role="group"
                :aria-label="$t('nftCollection.breakdownAria')"
              >
                <span class="nft-col-identity__snapshot">
                  {{ $t('nftCollection.loadedSnapshot', { count: loadedBreakdown.total }) }}
                  {{ $t('nftCollection.loadedSnapshotNote') }}
                </span>
                <span
                  v-for="item in loadedBreakdown.types"
                  :key="'type-' + item.label"
                  class="nft-chip"
                >
                  {{ item.label }} <span class="nft-chip__count">{{ item.count }}</span>
                </span>
                <span
                  v-for="item in loadedBreakdown.rarities"
                  :key="'rarity-' + item.label"
                  class="nft-chip nft-chip--rarity"
                >
                  <nft-rarity-tag :value="item.label" />
                  <span class="nft-chip__count">{{ item.count }}</span>
                </span>
              </div>
            </div>
          </div>
        </template>
        <template #actions>
          <q-btn
            no-caps
            flat
            color="primary"
            icon="arrow_back"
            :label="$t('nftCollection.allCollections')"
            to="/nfts"
          />
          <q-btn
            no-caps
            outline
            color="primary"
            icon="refresh"
            :label="$t('nftCollection.refresh')"
            :loading="loading || metadataLoading"
            @click="refresh"
          />
        </template>
      </page-header>

      <div v-if="sync" class="nft-sync" role="status">
        <q-icon name="sync" size="16px" aria-hidden="true" />
        <span>
          {{ $t('nftCollection.syncIndexedBy') }}
          <template v-if="syncBlockNum">
            {{ $t('nftCollection.syncLastBlock') }}
            <router-link :to="'/b/' + syncBlockNum" class="nft-link">
              #{{ formatBlock(syncBlockNum) }}
            </router-link>
          </template>
          <template v-else>
            {{ $t('nftCollection.syncLastBlockPlain', { block: sync.last_block_num }) }}
          </template>
          <template v-if="syncTimeLabel"> {{ $t('nftCollection.syncAt', { time: syncTimeLabel }) }}</template>
        </span>
      </div>

      <section class="nft-col-meta" :aria-label="$t('nftCollection.metadataAria')">
        <q-card v-if="metadata" flat bordered class="nft-meta-card">
          <q-card-section class="nft-meta-grid">
            <div class="nft-meta-item">
              <span class="nft-meta-label">{{ $t('nftCollection.metaName') }}</span>
              <span class="nft-meta-value">{{ metadataName || $t('nftCollection.noDisplayName') }}</span>
            </div>
            <div class="nft-meta-item">
              <span class="nft-meta-label">{{ $t('nftCollection.metaCreator') }}</span>
              <span class="nft-meta-value">
                <router-link
                  :to="accountPath(metadataCreator || creator)"
                  class="nft-link"
                >
                  @{{ metadataCreator || creator }}
                </router-link>
              </span>
            </div>
            <div class="nft-meta-item">
              <span class="nft-meta-label">{{ $t('nftCollection.metaSymbol') }}</span>
              <span class="nft-meta-value">
                <code class="nft-meta-code">{{ metadataSymbol || symbol }}</code>
              </span>
            </div>
            <div class="nft-meta-item">
              <span class="nft-meta-label">{{ $t('nftCollection.metaOwner') }}</span>
              <span class="nft-meta-value">
                <router-link
                  v-if="metadataOwner"
                  :to="accountPath(metadataOwner)"
                  class="nft-link"
                >
                  @{{ metadataOwner }}
                </router-link>
                <span v-else class="nft-meta-muted">{{ $t('nftCollection.unavailable') }}</span>
              </span>
            </div>
            <div class="nft-meta-item">
              <span class="nft-meta-label">{{ $t('nftCollection.metaUpdated') }}</span>
              <span class="nft-meta-value">{{ metadataUpdatedLabel }}</span>
            </div>
            <div class="nft-meta-item nft-meta-item--wide">
              <span class="nft-meta-label">{{ $t('nftCollection.metaIssuers', { count: metadataIssuers.length }) }}</span>
              <span v-if="metadataIssuers.length" class="nft-meta-issuers">
                <router-link
                  v-for="(issuer, index) in metadataIssuers"
                  :key="issuer + '-' + index"
                  :to="accountPath(issuer)"
                  class="nft-meta-issuer nft-link"
                >
                  @{{ issuer }}
                </router-link>
              </span>
              <span v-else class="nft-meta-value nft-meta-muted">{{ $t('nftCollection.noneListed') }}</span>
            </div>
          </q-card-section>
        </q-card>

        <div
          v-else-if="metadataLoading"
          class="nft-meta-loading"
          role="status"
          :aria-label="$t('nftCollection.loadingMetadata')"
        >
          <q-skeleton type="text" width="32%" />
          <q-skeleton type="text" width="58%" />
        </div>

        <q-banner v-else-if="metadataError" rounded class="nft-meta-notice" role="status">
          <template #avatar>
            <q-icon name="info" aria-hidden="true" />
          </template>
          {{ $t('nftCollection.metadataErrorBanner', { error: metadataError }) }}
        </q-banner>

        <q-banner v-else-if="metadataMissing" rounded class="nft-meta-notice" role="status">
          <template #avatar>
            <q-icon name="info" aria-hidden="true" />
          </template>
          {{ $t('nftCollection.missingBanner', { collection: creator + '/' + symbol, where: metadataComplete ? $t('nftCollection.missingInTracker') : $t('nftCollection.missingInLoaded') }) }}
        </q-banner>
      </section>

      <q-card flat bordered class="nft-filter">
        <q-card-section class="nft-filter__body">
          <div class="nft-filter__row">
            <q-input
              v-model="tagInput"
              dense
              outlined
              clearable
              class="nft-filter__input"
              :label="$t('nftCollection.tagFilter')"
              placeholder="hero,wolf|rare"
              :aria-label="$t('nftCollection.tagFilterAria')"
              @keyup.enter="applyTagFilter"
            >
              <template #prepend>
                <q-icon name="label" size="18px" aria-hidden="true" />
              </template>
            </q-input>
            <div class="nft-filter__actions">
              <q-btn
                no-caps
                unelevated
                color="primary"
                icon="filter_alt"
                :label="$t('nftCollection.apply')"
                :disable="loading || loadingMore"
                @click="applyTagFilter"
              />
              <q-btn
                no-caps
                flat
                color="primary"
                icon="clear"
                :label="$t('nftCollection.clear')"
                :disable="!appliedTag && !hasTagInput"
                @click="clearTagFilter"
              />
            </div>
            <q-toggle
              v-model="hideBurned"
              dense
              color="primary"
              :label="$t('nftCollection.hideBurned')"
              class="nft-filter__toggle"
            />
          </div>
          <p class="nft-filter__hint">
            {{ $t('nftCollection.filterHintLead') }} <code>hero,wolf</code> {{ $t('nftCollection.filterHintRequires') }}
            <code>hero|wolf</code> {{ $t('nftCollection.filterHintTail') }}
            <template v-if="appliedTag"> {{ $t('nftCollection.activeFilter') }} <code>{{ appliedTag }}</code>.</template>
            <template v-if="hideBurned && burnedLoadedCount">
              {{ $t('nftCollection.hidingBurned', { count: burnedLoadedCount, loaded: instances.length }) }}
            </template>
          </p>
        </q-card-section>
      </q-card>

      <section class="nft-instances" aria-labelledby="nft-instances-title">
        <div class="nft-instances__head">
          <div>
            <div class="home-eyebrow">{{ $t('nftCollection.instancesEyebrow') }}</div>
            <h2 id="nft-instances-title" class="nft-instances__title">{{ $t('nftCollection.instancesTitle') }}</h2>
          </div>
          <span class="nft-instances__summary">
            <template v-if="instances.length">
              {{ $t('nftCollection.showingInstances', { visible: visibleInstances.length, loaded: instances.length, count: instances.length }) }}<template v-if="hideBurned && burnedLoadedCount"> {{ $t('nftCollection.burnedHidden', { count: burnedLoadedCount }) }}</template>.
            </template>
            <template v-else>
              {{ $t('nftCollection.noTotalEndpoint') }}
            </template>
          </span>
        </div>

        <q-banner v-if="error && !instances.length" rounded class="nft-banner" role="alert">
          <template #avatar>
            <q-icon name="error_outline" aria-hidden="true" />
          </template>
          {{ $t('nftCollection.loadInstancesError', { error }) }}
          <template #action>
            <q-btn
              flat
              no-caps
              color="primary"
              :label="$t('nftCollection.retry')"
              :loading="loading"
              @click="refresh"
            />
          </template>
        </q-banner>

        <skeleton
          v-else-if="loading && !instances.length"
          :rows="5"
          :label="$t('nftCollection.loadingInstances')"
        />

        <empty-state
          v-else-if="!loading && !error && !visibleInstances.length"
          icon="inventory_2"
          :title="emptyTitle"
          :message="emptyMessage"
          :action-label="emptyActionLabel"
          :action-icon="emptyActionIcon"
          @action="handleEmptyAction"
        />

        <template v-else-if="visibleInstances.length">
          <div class="nft-instance-list">
            <nft-instance-card
              v-for="instance in visibleInstances"
              :key="instance.id"
              :instance="instance"
              :collection="collectionContext"
            />
          </div>
          <div class="nft-more">
            <div v-if="loadMoreError" class="nft-inline-error" role="alert">
              {{ $t('nftCollection.loadMoreError', { error: loadMoreError }) }}
            </div>
            <q-btn
              v-if="hasMore && !pageCapReached"
              no-caps
              outline
              color="primary"
              icon="expand_more"
              :label="loadMoreError ? $t('nftCollection.retryLoadMore') : $t('nftCollection.loadMoreInstances')"
              :loading="loadingMore"
              :disable="loadingMore"
              @click="loadInstances({ reset: false })"
            />
            <p v-if="pageCapReached" class="nft-note">
              {{ $t('nftCollection.pageCapNote', { pages: capPages, rows: capRows }) }}
            </p>
            <p v-else-if="!hasMore && !loadMoreError" class="nft-note">
              {{ $t('nftCollection.allLoadedNote') }}
            </p>
          </div>
        </template>
      </section>

      <p class="nft-note nft-note--footer">
        {{ $t('nftCollection.footerNote') }}
      </p>
    </div>
  </q-page>
</template>

<script>
import PageHeader from 'components/ui/PageHeader.vue'
import Skeleton from 'components/ui/Skeleton.vue'
import EmptyState from 'components/ui/EmptyState.vue'
import NftInstanceCard from 'components/nft/NftInstanceCard.vue'
import NftCollectionGlyph from 'components/nft/NftCollectionGlyph.vue'
import NftRarityTag from 'components/nft/NftRarityTag.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import dayjs from 'src/utils/dayjs'
import { fetchAllNftTypes } from 'src/services/hive/nftHoldings'
import { fetchNftInstances, fetchNftSyncStatus } from 'src/services/hive/nftTracker'
import { nftTypePath } from 'src/services/hive/nftProtocol'
import { summarizeNftAttributes } from 'src/services/hive/nftAttributes'
import { formatNumber, t } from 'src/i18n'

const PAGE_SIZE = 24
const MAX_PAGES = 20

function textValue (value) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

function formatUtc (value) {
  if (value === null || value === undefined || value === '') return ''
  const parsed = dayjs.utc(value)
  return parsed.isValid() ? parsed.format('D MMM YYYY, HH:mm') + ' UTC' : ''
}

function isBurnedInstance (instance) {
  return textValue(instance?.holder) === 'null'
}

export default {
  name: 'NftCollectionPage',
  components: {
    PageHeader,
    Skeleton,
    EmptyState,
    NftInstanceCard,
    NftCollectionGlyph,
    NftRarityTag
  },
  data () {
    return {
      metadata: null,
      metadataLoading: true,
      metadataError: '',
      metadataMissing: false,
      metadataComplete: false,
      instances: [],
      loading: true,
      loadingMore: false,
      error: '',
      loadMoreError: '',
      hasMore: true,
      pageCapReached: false,
      pagesLoaded: 0,
      lastId: null,
      tagInput: '',
      appliedTag: '',
      hideBurned: false,
      sync: null
    }
  },
  computed: {
    creator () {
      return textValue(this.$route?.params?.creator)
    },
    symbol () {
      return textValue(this.$route?.params?.symbol)
    },
    routeKey () {
      return JSON.stringify([this.creator, this.symbol])
    },
    displayTitle () {
      if (this.metadataName) return this.metadataName
      if (this.creator && this.symbol) return this.creator + '/' + this.symbol
      return t('nftCollection.titleFallback')
    },
    pageIntro () {
      const label = this.creator && this.symbol
        ? this.creator + '/' + this.symbol
        : t('nftCollection.thisCollection')
      return t('nftCollection.pageIntro', { label })
    },
    metadataCreator () {
      return textValue(this.metadata?.creator)
    },
    metadataSymbol () {
      return textValue(this.metadata?.symbol)
    },
    metadataName () {
      return textValue(this.metadata?.name)
    },
    metadataOwner () {
      return textValue(this.metadata?.owner)
    },
    metadataIssuers () {
      const list = this.metadata?.authorized_issuers ?? this.metadata?.issuers
      if (!Array.isArray(list)) return []
      return list.map(value => textValue(value)).filter(Boolean)
    },
    metadataUpdatedLabel () {
      return formatUtc(this.metadata?.updated_at) || t('nftCollection.updatedUnavailable')
    },
    collectionContext () {
      return {
        creator: this.creator,
        symbol: this.symbol,
        name: this.metadataName
      }
    },
    collectionVisual () {
      return {
        creator: this.creator,
        symbol: this.symbol,
        name: this.metadataName || this.displayTitle
      }
    },
    loadedBreakdown () {
      return summarizeNftAttributes(this.instances)
    },
    hasTagInput () {
      return Boolean(String(this.tagInput || '').trim())
    },
    burnedLoadedCount () {
      return this.instances.filter(isBurnedInstance).length
    },
    visibleInstances () {
      if (!this.hideBurned) return this.instances
      return this.instances.filter((instance) => !isBurnedInstance(instance))
    },
    emptyTitle () {
      if (this.instances.length && this.hideBurned) return t('nftCollection.emptyBurnedTitle')
      return this.appliedTag ? t('nftCollection.emptyTagTitle') : t('nftCollection.emptyTitle')
    },
    emptyMessage () {
      if (this.instances.length && this.hideBurned) {
        return t('nftCollection.emptyBurnedMessage', { count: this.instances.length })
      }
      const label = this.creator + '/' + this.symbol
      if (this.appliedTag) {
        return t('nftCollection.emptyTagMessage', { collection: label, tags: this.appliedTag })
      }
      return t('nftCollection.emptyCollectionMessage', { collection: label })
    },
    emptyActionLabel () {
      return this.instances.length && this.hideBurned
        ? t('nftCollection.showBurned')
        : t('nftCollection.refresh')
    },
    emptyActionIcon () {
      return this.instances.length && this.hideBurned ? 'visibility' : 'refresh'
    },
    syncBlockNum () {
      const num = Number(this.sync?.last_block_num)
      return Number.isFinite(num) && num > 0 ? num : null
    },
    syncTimeLabel () {
      return formatUtc(this.sync?.last_block_time)
    },
    capPages () {
      return MAX_PAGES
    },
    capRows () {
      return MAX_PAGES * PAGE_SIZE
    }
  },
  watch: {
    routeKey () {
      this.loadRoute()
    }
  },
  created () {
    this.metadataController = null
    this.instancesController = null
    this.syncController = null
  },
  mounted () {
    this.loadRoute()
  },
  beforeUnmount () {
    if (this.metadataController) this.metadataController.abort()
    if (this.instancesController) this.instancesController.abort()
    if (this.syncController) this.syncController.abort()
    this.metadataController = null
    this.instancesController = null
    this.syncController = null
  },
  methods: {
    accountPath (account) {
      return '/@' + encodeURIComponent(String(account ?? ''))
    },
    formatBlock (num) {
      return formatNumber(Number(num))
    },
    updatePageMeta () {
      if (!this.creator || !this.symbol) {
        setPageMeta({
          title: t('nftCollection.metaFallbackTitle'),
          description: t('nftCollection.metaFallbackDescription'),
          url: '/nfts'
        })
        return
      }
      const label = this.metadataName
        ? this.metadataName + ' · ' + this.creator + '/' + this.symbol
        : this.creator + '/' + this.symbol
      setPageMeta({
        title: t('nftCollection.metaTitle', { label }),
        description: t('nftCollection.metaDescription', { label }),
        url: nftTypePath(this.creator, this.symbol)
      })
    },
    loadRoute () {
      if (this.metadataController) this.metadataController.abort()
      if (this.instancesController) this.instancesController.abort()
      if (this.syncController) this.syncController.abort()
      this.metadataController = null
      this.instancesController = null
      this.syncController = null

      this.metadata = null
      this.metadataLoading = true
      this.metadataError = ''
      this.metadataMissing = false
      this.metadataComplete = false
      this.instances = []
      this.loading = true
      this.loadingMore = false
      this.error = ''
      this.loadMoreError = ''
      this.hasMore = true
      this.pageCapReached = false
      this.pagesLoaded = 0
      this.lastId = null
      this.tagInput = ''
      this.appliedTag = ''
      this.hideBurned = false
      this.sync = null

      this.updatePageMeta()

      if (!this.creator || !this.symbol) {
        this.metadataLoading = false
        this.loading = false
        this.hasMore = false
        this.error = t('nftCollection.missingRoute')
        return
      }

      this.loadMetadata()
      this.loadInstances({ reset: true })
      this.loadSync()
    },
    refresh () {
      if (!this.creator || !this.symbol) return
      this.loadMetadata({ force: true })
      this.loadInstances({ reset: true, force: true })
      this.loadSync({ force: true })
    },
    async loadSync ({ force = false } = {}) {
      if (this.syncController) this.syncController.abort()
      const controller = new AbortController()
      this.syncController = controller
      const result = await fetchNftSyncStatus({ force, signal: controller.signal })
      if (controller !== this.syncController || controller.signal.aborted || result.aborted) return
      this.sync = result.ok && result.data ? result.data : null
    },
    async loadMetadata ({ force = false } = {}) {
      const creator = this.creator
      const symbol = this.symbol
      if (!creator || !symbol) return

      if (this.metadataController) this.metadataController.abort()
      const controller = new AbortController()
      this.metadataController = controller
      this.metadataLoading = true

      const result = await fetchAllNftTypes({ force, signal: controller.signal })
      if (controller !== this.metadataController || controller.signal.aborted || result.aborted) return

      this.metadataLoading = false
      if (!result.ok) {
        this.metadata = null
        this.metadataMissing = false
        this.metadataComplete = false
        this.metadataError = result.error || t('nftCollection.trackerRequestFailed')
        return
      }

      const types = Array.isArray(result.types) ? result.types : []
      const match = types.find((row) => row &&
        textValue(row.creator) === creator &&
        textValue(row.symbol) === symbol)
      this.metadata = match || null
      this.metadataComplete = Boolean(result.complete)
      if (match) {
        this.metadataMissing = false
        this.metadataError = ''
      } else {
        this.metadataMissing = true
        this.metadataError = result.complete
          ? ''
          : (result.error
              ? t('nftCollection.trackerListIncomplete', { error: result.error })
              : t('nftCollection.metadataNotFound'))
      }
      this.updatePageMeta()
    },
    async loadInstances ({ reset = false, force = false } = {}) {
      const creator = this.creator
      const symbol = this.symbol
      if (!creator || !symbol) return
      if (!reset && (this.loading || this.loadingMore || !this.hasMore || this.pageCapReached)) return

      if (reset) {
        if (this.instancesController) this.instancesController.abort()
        this.instancesController = new AbortController()
        this.loading = true
        this.loadingMore = false
        this.error = ''
        this.loadMoreError = ''
        this.instances = []
        this.lastId = null
        this.pagesLoaded = 0
        this.hasMore = true
        this.pageCapReached = false
      } else {
        if (!this.instancesController) this.instancesController = new AbortController()
        this.loadingMore = true
        this.loadMoreError = ''
      }

      const controller = this.instancesController
      const previousLastId = reset ? null : this.lastId
      const result = await fetchNftInstances(creator, symbol, {
        count: PAGE_SIZE,
        lastId: reset ? undefined : this.lastId,
        tags: this.appliedTag || undefined,
        force: force && reset,
        signal: controller.signal
      })

      if (controller !== this.instancesController || controller.signal.aborted || result.aborted) return

      if (reset) this.loading = false
      else this.loadingMore = false

      if (!result.ok) {
        const message = result.error || t('nftCollection.trackerRequestFailed')
        if (reset) this.error = message
        else this.loadMoreError = message
        return
      }

      const page = Array.isArray(result.data) ? result.data : []
      if (reset) this.instances = page.slice()
      else this.instances.push(...page)
      this.pagesLoaded += 1

      const lastItem = page.length ? page[page.length - 1] : null
      const nextLastId = lastItem?.id ?? null
      this.lastId = nextLastId
      const fullPage = page.length === PAGE_SIZE
      const hasCursor = nextLastId !== null && nextLastId !== undefined
      const repeatedCursor = fullPage && hasCursor &&
        previousLastId !== null && previousLastId !== undefined &&
        String(nextLastId) === String(previousLastId)

      if (repeatedCursor) {
        this.hasMore = false
        this.loadMoreError = t('nftCollection.repeatedCursor')
      } else {
        this.hasMore = fullPage && hasCursor
      }
      this.pageCapReached = this.hasMore && this.pagesLoaded >= MAX_PAGES
    },
    applyTagFilter () {
      this.appliedTag = String(this.tagInput || '').trim()
      return this.loadInstances({ reset: true })
    },
    clearTagFilter () {
      this.tagInput = ''
      this.appliedTag = ''
      return this.loadInstances({ reset: true })
    },
    handleEmptyAction () {
      if (this.instances.length && this.hideBurned) {
        this.hideBurned = false
        return
      }
      this.refresh()
    }
  }
}
</script>

<style scoped>
.nft-col-page {
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.nft-col-shell {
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

.nft-col-identity {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: nowrap;
  margin-top: var(--space-3);
  min-width: 0;
}

.nft-col-identity__text {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  flex: 1 1 auto;
  min-width: 0;
}

.nft-col-identity__path {
  color: var(--c-text-soft);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.nft-col-identity__breakdown {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
}

.nft-col-identity__snapshot {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.nft-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.1rem 0.45rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  font-weight: 600;
  line-height: 1.5;
}

.nft-chip--rarity {
  padding: 0;
  border: 0;
  background: transparent;
}

.nft-chip__count {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.nft-meta-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: var(--space-3) var(--space-4);
  padding: var(--space-4);
}

.nft-meta-item {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
}

.nft-meta-item--wide {
  grid-column: 1 / -1;
}

.nft-meta-label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.nft-meta-value {
  color: var(--c-text);
  font-size: var(--fs-sm);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.nft-meta-muted {
  color: var(--c-text-faint);
}

.nft-meta-code {
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
}

.nft-meta-issuers {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.nft-meta-issuer {
  padding: 0.1rem 0.45rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  font-size: var(--fs-xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.nft-meta-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-lg);
  background: var(--c-card);
}

.nft-meta-notice {
  background: color-mix(in srgb, var(--c-info) 10%, var(--c-card));
  color: var(--c-text);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.nft-filter__body {
  padding: var(--space-3) var(--space-4);
}

.nft-filter__row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.nft-filter__input {
  flex: 1 1 260px;
  max-width: 420px;
}

.nft-filter__actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.nft-filter__toggle {
  margin-left: auto;
}

.nft-filter__hint {
  margin: var(--space-2) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.55;
}

.nft-filter__hint code {
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
}

.nft-instances {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.nft-instances__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.nft-instances__title {
  margin: 0.15rem 0 0;
  color: var(--c-text);
  font-size: var(--font-h3);
  font-weight: 600;
  line-height: 1.3;
}

.nft-instances__summary {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.nft-instance-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
  gap: var(--space-3);
  align-items: start;
}

.nft-banner {
  background: color-mix(in srgb, var(--c-negative) 10%, var(--c-card));
  color: var(--c-text);
  font-size: var(--fs-sm);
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
  .nft-col-page {
    padding: var(--space-4) var(--space-3) var(--space-5);
  }

  .nft-filter__input {
    max-width: none;
    flex-basis: 100%;
  }

  .nft-filter__toggle {
    margin-left: 0;
  }
}
</style>
