<template>
  <q-page class="nft-inventory">
    <div class="nft-inventory__shell">
      <header class="nft-inventory__head">
        <div class="nft-inventory__head-copy">
          <div class="nft-inventory__eyebrow">Hive NFT tracker</div>
          <h1 class="nft-inventory__title">@{{ username }} collectibles</h1>
          <p class="nft-inventory__lede">
            Tokens indexed by the Hive NFT tracker for this account. The tracker only knows its own
            protocol, so other NFT systems are not included here.
          </p>
        </div>
        <q-btn
          outline
          no-caps
          color="primary"
          icon="refresh"
          label="Refresh"
          aria-label="Refresh indexed collectibles"
          :loading="loading"
          :disable="loading"
          @click="load({ force: true })"
        />
      </header>

      <q-card v-if="error && !loading" flat bordered class="nft-inventory__state">
        <q-icon name="cloud_off" size="2.2em" color="orange" aria-hidden="true" />
        <h2 class="nft-inventory__state-title">Could not check collectibles</h2>
        <p>{{ error }}</p>
        <q-btn unelevated no-caps color="primary" icon="refresh" label="Retry" @click="load({ force: true })" />
      </q-card>

      <div v-else-if="loading" class="nft-inventory__progress" role="status">
        <q-spinner-puff color="primary" size="2em" />
        <span v-if="progressTotal > 0">Checked {{ progressChecked }} of {{ progressTotal }} collections…</span>
        <span v-else>Checking indexed collections…</span>
      </div>

      <template v-else-if="loaded">
        <section v-if="summaryLine || failed > 0 || typesComplete === false || hasCappedCollections" class="nft-inventory__summary" aria-label="Indexed holdings summary">
          <p v-if="summaryLine" class="nft-inventory__summary-line">{{ summaryLine }}</p>

          <p v-if="!typesComplete" class="nft-inventory__caveat">
            The tracker returned more collections than this page checks in one pass, so coverage is partial.
          </p>

          <div v-if="failed > 0" class="nft-inventory__notice" role="status">
            <q-icon name="warning" size="16px" aria-hidden="true" />
            <span>Could not check {{ failed }} of {{ total }} collections. This list may be incomplete.</span>
            <q-btn flat dense no-caps color="primary" label="Retry" @click="load({ force: true })" />
          </div>

          <p v-if="hasCappedCollections" class="nft-inventory__caveat">
            Some collections have more indexed tokens than this page loads. Open a collection to browse more.
          </p>
        </section>

        <div v-if="collections.length === 0" class="nft-inventory__empty">
          <q-icon name="inbox" size="1.5em" aria-hidden="true" />
          <p>{{ emptyText }}</p>
        </div>

        <section
          v-for="(collection, index) in collections"
          :key="collection.type.creator + '/' + collection.type.symbol"
          class="nft-inventory__collection"
          :aria-labelledby="collectionHeadingId(index)"
        >
          <header class="nft-inventory__collection-head">
            <div class="nft-inventory__collection-title-row">
              <nft-collection-glyph :type="collection.type" size="sm" />
              <div class="nft-inventory__collection-copy">
                <h2 :id="collectionHeadingId(index)" class="nft-inventory__collection-title">
                  {{ collectionLabel(collection.type) }}
                </h2>
                <p class="nft-inventory__collection-meta">
                  <router-link :to="collectionPath(collection.type)" class="nft-inventory__collection-link">
                    {{ collection.type.creator }}/{{ collection.type.symbol }}
                  </router-link>
                  <span> · {{ instanceCountLabel(collection.instances.length) }} indexed by the Hive NFT tracker</span>
                </p>
              </div>
            </div>
            <router-link :to="collectionPath(collection.type)" class="nft-inventory__collection-open">
              Open collection
            </router-link>
          </header>

          <div class="nft-inventory__grid">
            <nft-instance-card
              v-for="instance in collection.instances"
              :key="instance.id"
              :instance="instance"
              :collection="collection.type"
            />
          </div>

          <p v-if="collection.hasMore" class="nft-inventory__more">
            <router-link :to="collectionPath(collection.type)">More tokens in this collection</router-link>
          </p>
        </section>
      </template>
    </div>
  </q-page>
</template>

<style scoped>
.nft-inventory {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.nft-inventory__shell {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: var(--space-4);
}

.nft-inventory__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.nft-inventory__head-copy {
  min-width: 0;
}

.nft-inventory__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.nft-inventory__title {
  margin: 0.15rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-weight: 600;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.nft-inventory__lede {
  max-width: 72ch;
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.nft-inventory__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  padding: var(--space-6);
  text-align: center;
}

.nft-inventory__state-title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.nft-inventory__state p {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.nft-inventory__progress {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: var(--space-5);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.nft-inventory__summary {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.nft-inventory__summary-line {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.nft-inventory__caveat {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.nft-inventory__notice {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.nft-inventory__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  padding: var(--space-5);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  text-align: center;
}

.nft-inventory__empty p {
  margin: 0;
}

.nft-inventory__collection {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.nft-inventory__collection-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.nft-inventory__collection-title-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.nft-inventory__collection-copy {
  min-width: 0;
}

.nft-inventory__collection-title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.nft-inventory__collection-meta {
  margin: 0.15rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.nft-inventory__collection-link {
  color: var(--c-link);
}

.nft-inventory__collection-link:hover {
  text-decoration: underline;
}

.nft-inventory__collection-open {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-decoration: none;
}

.nft-inventory__collection-open:hover {
  text-decoration: underline;
}

.nft-inventory__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: var(--space-3);
  min-width: 0;
}

.nft-inventory__more {
  margin: 0;
  font-size: var(--fs-xs);
  font-weight: 600;
}

.nft-inventory__more a {
  color: var(--c-link);
  text-decoration: none;
}

.nft-inventory__more a:hover {
  text-decoration: underline;
}

@media (max-width: 599px) {
  .nft-inventory__shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .nft-inventory__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<script>
import { collectNftHoldings } from 'src/services/hive/nftHoldings'
import { nftInventoryPath, nftTypePath } from 'src/services/hive/nftProtocol'
import { setPageMeta } from 'src/utils/pageMeta'
import NftInstanceCard from 'components/nft/NftInstanceCard.vue'
import NftCollectionGlyph from 'components/nft/NftCollectionGlyph.vue'

export default {
  name: 'accountNfts',
  components: {
    NftInstanceCard,
    NftCollectionGlyph
  },
  data () {
    return {
      username: this.$route.params.username || '',
      collections: [],
      tokenCount: 0,
      checked: 0,
      total: 0,
      failed: 0,
      typesComplete: true,
      progressChecked: 0,
      progressTotal: 0,
      loading: false,
      loaded: false,
      error: '',
      controller: null,
      requestId: 0
    }
  },
  computed: {
    summaryLine () {
      if (!this.loaded) return ''
      if (this.tokenCount === 0) return ''
      const tokens = this.tokenCount === 1 ? '1 indexed token' : this.tokenCount + ' indexed tokens'
      const collections = this.collections.length === 1
        ? '1 indexed collection'
        : this.collections.length + ' indexed collections'
      return tokens + ' across ' + collections + '.'
    },
    emptyText () {
      if (this.failed > 0) return 'No indexed tokens were found in the collections that could be checked.'
      return 'No indexed tokens were found for @' + this.username + ' in the Hive NFT tracker.'
    },
    hasCappedCollections () {
      return this.collections.some(entry => entry.hasMore)
    }
  },
  watch: {
    '$route.params.username' (value) {
      const next = value || ''
      if (next === this.username) return
      this.username = next
      this.updateMeta()
      this.load()
    }
  },
  created () {
    this.updateMeta()
    this.load()
  },
  beforeUnmount () {
    this.requestId += 1
    this.abort()
  },
  methods: {
    collectionLabel (type) {
      const name = type && typeof type.name === 'string' ? type.name.trim() : ''
      if (name) return name
      return (type && type.symbol) || 'Collection'
    },
    collectionPath (type) {
      return nftTypePath(type.creator, type.symbol)
    },
    collectionHeadingId (index) {
      return 'nft-collection-' + index
    },
    instanceCountLabel (count) {
      return count === 1 ? '1 token' : count + ' tokens'
    },
    updateMeta () {
      const username = String(this.username || '').trim()
      if (!username) {
        setPageMeta({
          title: 'Collectibles — indexed by the Hive NFT tracker',
          description: 'Read indexed Hive NFT tokens from the Hive NFT tracker.',
          url: '/nfts'
        })
        return
      }
      setPageMeta({
        title: '@' + username + ' collectibles — indexed by the Hive NFT tracker',
        description: 'Indexed Hive NFT tokens held by @' + username + ', read from the Hive NFT tracker.',
        url: nftInventoryPath(username)
      })
    },
    abort () {
      if (!this.controller) return
      this.controller.abort()
      this.controller = null
    },
    async load ({ force = false } = {}) {
      this.abort()
      const requestId = ++this.requestId
      const username = String(this.username || '').trim()
      this.error = ''
      this.loaded = false
      this.collections = []
      this.tokenCount = 0
      this.checked = 0
      this.total = 0
      this.failed = 0
      this.typesComplete = true
      this.progressChecked = 0
      this.progressTotal = 0
      if (!username) {
        this.loading = false
        this.error = 'No account was specified.'
        return
      }
      const controller = new AbortController()
      this.controller = controller
      this.loading = true
      try {
        const result = await collectNftHoldings(username, {
          limitPerType: 50,
          maxPagesPerType: 5,
          concurrency: 4,
          force: Boolean(force),
          signal: controller.signal,
          onProgress: ({ checked, total }) => {
            if (requestId !== this.requestId) return
            this.progressChecked = Number(checked) || 0
            this.progressTotal = Number(total) || 0
          }
        })
        if (requestId !== this.requestId || result.aborted || controller.signal.aborted) return
        if (!result.ok) {
          this.error = 'Could not check indexed collectibles from the Hive NFT tracker right now.'
          return
        }
        this.collections = Array.isArray(result.collections) ? result.collections : []
        this.tokenCount = Number(result.tokenCount) || 0
        this.checked = Number(result.checked) || 0
        this.total = Number(result.total) || 0
        this.failed = Number(result.failed) || 0
        this.typesComplete = result.typesComplete !== false
        this.loaded = true
      } catch {
        if (requestId === this.requestId && !controller.signal.aborted) {
          this.error = 'Could not check indexed collectibles from the Hive NFT tracker right now.'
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
