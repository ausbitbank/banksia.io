<template>
  <q-card ref="root" flat bordered class="nft-account" :class="variantClass">
    <q-card-section class="nft-account__body">
      <div v-if="variant !== 'wallet'" class="nft-account__head">
        <div>
          <div class="nft-account__eyebrow">{{ $t('accountNftsCard.eyebrow') }}</div>
          <h2 :id="headingId || undefined" class="nft-account__title">{{ $t('accountNftsCard.title') }}</h2>
        </div>
      </div>

      <div v-if="loading && !summary" class="nft-account__state" role="status">
        <q-spinner-puff color="primary" size="1.4em" />
        <span>{{ $t('accountNftsCard.checking') }}</span>
      </div>

      <div v-else-if="error" class="nft-account__state nft-account__state--error" role="status">
        <q-icon name="cloud_off" size="16px" aria-hidden="true" />
        <span>{{ $t('accountNftsCard.checkFailed') }}</span>
        <q-btn flat dense no-caps color="primary" :label="$t('accountNftsCard.retry')" @click="load(true)" />
      </div>

      <template v-else-if="summary">
        <p class="nft-account__summary">{{ summaryText }}</p>

        <ul v-if="topCollections.length" class="nft-account__collections">
          <li v-for="entry in topCollections" :key="entry.type.creator + '/' + entry.type.symbol">
            <router-link :to="collectionPath(entry.type)" class="nft-account__collection">
              <nft-collection-glyph :type="entry.type" size="sm" />
              <span class="nft-account__collection-text">
                <span class="nft-account__collection-name">{{ collectionLabel(entry.type) }}</span>
                <span class="nft-account__collection-meta">
                  {{ entry.type.creator }}/{{ entry.type.symbol }} · {{ $t('accountNftsCard.indexedCount', { count: entry.instances.length }) }}
                </span>
              </span>
            </router-link>
          </li>
        </ul>

        <p v-if="summary.failed > 0" class="nft-account__caveat">
          {{ $t('accountNftsCard.incompleteCaveat') }}
        </p>

        <div class="nft-account__footer">
          <router-link :to="inventoryPath" class="nft-account__all">{{ $t('accountNftsCard.viewAll') }}</router-link>
          <q-btn
            flat
            dense
            round
            icon="refresh"
            :aria-label="$t('accountNftsCard.refresh')"
            :title="$t('accountNftsCard.refresh')"
            :loading="loading"
            @click="load(true)"
          />
        </div>
      </template>

      <div v-else class="nft-account__state">
        <span>{{ $t('accountNftsCard.loadHint') }}</span>
        <q-btn outline dense no-caps color="primary" icon="token" :label="$t('accountNftsCard.load')" @click="load(true)" />
      </div>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.nft-account {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.nft-account--wallet {
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.nft-account__body {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.nft-account__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.nft-account__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.nft-account__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.25;
}

.nft-account__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  text-align: center;
}

.nft-account__state--error {
  color: var(--c-text-faint);
}

.nft-account__summary {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.nft-account__collections {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.nft-account__collection {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
  color: var(--c-text);
  text-decoration: none;
}

.nft-account__collection:hover {
  border-color: var(--c-link);
}

.nft-account__collection-text {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.nft-account__collection-name {
  font-size: var(--fs-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.nft-account__collection-meta {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.nft-account__caveat {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.nft-account__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.15rem;
}

.nft-account__all {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-decoration: none;
}

.nft-account__all:hover {
  text-decoration: underline;
}
</style>

<script>
import { t } from 'src/i18n'
import { collectNftHoldings } from 'src/services/hive/nftHoldings'
import { nftInventoryPath, nftTypePath } from 'src/services/hive/nftProtocol'
import NftCollectionGlyph from 'components/nft/NftCollectionGlyph.vue'

export default {
  name: 'AccountNftsCard',
  components: {
    NftCollectionGlyph
  },
  props: {
    username: { type: String, required: true },
    variant: { type: String, default: 'card' },
    headingId: { type: String, default: '' }
  },
  data () {
    return {
      summary: null,
      loading: false,
      error: '',
      controller: null,
      observer: null,
      requestId: 0
    }
  },
  computed: {
    variantClass () {
      if (this.variant === 'sidebar') return 'account-card nft-account--sidebar'
      if (this.variant === 'wallet') return 'nft-account--wallet'
      return 'nft-account--card'
    },
    inventoryPath () {
      return nftInventoryPath(this.username)
    },
    topCollections () {
      if (!this.summary || !Array.isArray(this.summary.collections)) return []
      return this.summary.collections.slice(0, 3)
    },
    summaryText () {
      const summary = this.summary
      if (!summary) return ''
      const count = summary.tokenCount
      const collections = summary.collections.length
      const tokens = t('accountNftsCard.indexedTokenCount', { count })
      const groups = t('accountNftsCard.indexedCollectionCount', { count: collections })
      const parts = []
      if (count === 0 && summary.failed === 0) {
        parts.push(t('accountNftsCard.noTokens'))
      } else {
        parts.push(t('accountNftsCard.tokensAcross', { tokens, groups }))
      }
      if (summary.failed > 0) {
        parts.push(t('accountNftsCard.failedCollections', { failed: summary.failed, total: summary.total }))
      }
      if (summary.typesComplete === false) {
        parts.push(t('accountNftsCard.cappedCoverage'))
      }
      return parts.join(' ')
    }
  },
  watch: {
    username () {
      this.abort()
      this.summary = null
      this.error = ''
      this.loading = false
      this.disconnectObserver()
      if (this.$refs.root) this.observe()
    }
  },
  mounted () {
    this.observe()
  },
  beforeUnmount () {
    this.requestId += 1
    this.disconnectObserver()
    this.abort()
  },
  methods: {
    collectionLabel (type) {
      const name = type && typeof type.name === 'string' ? type.name.trim() : ''
      if (name) return name
      return (type && type.symbol) || t('accountNftsCard.collection')
    },
    collectionPath (type) {
      return nftTypePath(type.creator, type.symbol)
    },
    observe () {
      if (typeof IntersectionObserver === 'undefined') return
      const target = this.$refs.root && (this.$refs.root.$el || this.$refs.root)
      if (!target || this.observer) return
      this.observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return
        this.disconnectObserver()
        this.load()
      }, { rootMargin: '200px' })
      this.observer.observe(target)
    },
    disconnectObserver () {
      if (!this.observer) return
      this.observer.disconnect()
      this.observer = null
    },
    abort () {
      if (!this.controller) return
      this.controller.abort()
      this.controller = null
    },
    async load (force = false) {
      if (this.loading) return
      const username = String(this.username || '').trim()
      if (!username) {
        this.summary = null
        this.error = t('accountNftsCard.noAccount')
        return
      }
      this.disconnectObserver()
      this.abort()
      const requestId = ++this.requestId
      const controller = new AbortController()
      this.controller = controller
      this.loading = true
      this.error = ''
      try {
        const result = await collectNftHoldings(username, {
          limitPerType: 5,
          maxPagesPerType: 1,
          concurrency: 4,
          force: Boolean(force),
          signal: controller.signal
        })
        if (requestId !== this.requestId || result.aborted || controller.signal.aborted) return
        if (!result.ok) {
          this.summary = null
          this.error = t('accountNftsCard.checkFailed')
          return
        }
        this.summary = {
          collections: Array.isArray(result.collections) ? result.collections : [],
          tokenCount: Number(result.tokenCount) || 0,
          failed: Number(result.failed) || 0,
          total: Number(result.total) || 0,
          typesComplete: result.typesComplete !== false
        }
      } catch {
        if (requestId === this.requestId && !controller.signal.aborted) {
          this.summary = null
          this.error = t('accountNftsCard.checkFailed')
        }
      } finally {
        if (requestId === this.requestId) {
          this.loading = false
          if (this.controller === controller) this.controller = null
        }
      }
    }
  }
}
</script>
