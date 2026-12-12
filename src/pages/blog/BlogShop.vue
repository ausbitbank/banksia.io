<template>
  <div class="shop-page">
    <header class="shop-head">
      <p class="shop-kicker"><router-link to="/">← {{ blog.title }}</router-link></p>
      <h1 class="shop-title">{{ title }}</h1>
      <p v-if="description" class="shop-description">{{ description }}</p>
      <p v-if="cartCount" class="shop-cart">
        <a :href="cartUrl">View cart ({{ cartCount }})</a>
      </p>
      <p class="shop-note">
        Products are ordinary Hive posts using the Hive Open Market metadata.
        Payment opens on banksia.io as a direct Hive transfer — Banksia takes no
        platform cut and there is no escrow or buyer protection.
      </p>
    </header>

    <div role="status" v-if="loading" class="shop-grid" aria-busy="true" aria-label="Loading shop">
      <div v-for="n in 4" :key="n" class="shop-skeleton"></div>
    </div>

    <div v-else-if="error" class="shop-state" role="alert">
      <h2>Shop unavailable</h2>
      <p>{{ error }}</p>
      <q-btn outline no-caps color="primary" label="Try again" @click="retry" />
    </div>

    <div v-else-if="!enabled" class="shop-state">
      <h2>Shop is not enabled</h2>
      <p v-if="blog.canEdit">Enable it in <a :href="blog.settingsUrl">blog settings</a>.</p>
      <p v-else>The blog owner has not enabled the shop yet.</p>
    </div>

    <template v-else>
      <section class="shop-controls" aria-label="Shop filters">
        <div class="shop-control">
          <label class="shop-control__label" for="shop-search">Search products</label>
          <input
            id="shop-search"
            v-model="search"
            class="shop-control__input"
            type="search"
            autocomplete="off"
            placeholder="Titles, descriptions and tags"
          />
        </div>

        <div class="shop-control shop-control--sort">
          <label class="shop-control__label" for="shop-sort">Sort by</label>
          <select id="shop-sort" v-model="sortValue" class="shop-control__input">
            <option value="newest">Newest</option>
            <option value="price-asc">Price: low to high (per currency)</option>
            <option value="price-desc">Price: high to low (per currency)</option>
          </select>
        </div>

        <label class="shop-control__check" for="shop-sold-out">
          <input id="shop-sold-out" v-model="soldOutValue" type="checkbox" />
          Show inactive and out-of-stock
        </label>
      </section>

      <div v-if="tagOptions.length" class="shop-tags" role="group" aria-label="Filter by tag">
        <button
          type="button"
          class="shop-chip"
          :aria-pressed="activeTag === ''"
          @click="setTag('')"
        >
          All
        </button>
        <button
          v-for="option in tagOptions"
          :key="option.tag"
          type="button"
          class="shop-chip"
          :aria-pressed="activeTag === option.tag"
          @click="setTag(option.tag)"
        >
          #{{ option.tag }}
          <span class="shop-chip__count">
            {{ option.count }}{{ nextCursor ? ' loaded' : '' }}
          </span>
        </button>
      </div>

      <p class="shop-results" role="status">{{ resultsLabel }}</p>
      <p v-if="priceSortPartial" class="shop-results shop-results--note">
        Price sorting loaded the first {{ products.length }} products. Refine the
        search or tag filter, or load more, to sort the rest.
      </p>
      <p v-if="priceSortMixed" class="shop-results shop-results--note">
        Price sorting groups HBD and HIVE separately. Currencies are not converted.
      </p>

      <div v-if="!products.length" class="shop-state">
        <h2>No products yet</h2>
        <p v-if="blog.canEdit">
          Add a product with the
          <a :href="blog.apexUrl + '/compose'">Product panel in the composer</a>.
          Use the shop settings to choose which products appear here.
        </p>
        <p v-else>
          The blog owner has not added products yet. Check back later, or follow
          the blog to see new posts.
        </p>
        <p v-if="!blog.canEdit">
          Already paid for something? Check it in
          <a href="https://banksia.io/orders">your orders on Banksia</a>.
        </p>
      </div>

      <div v-else-if="!sortedProducts.length" class="shop-state">
        <h2>No matching products</h2>
        <p>Try a different search or tag filter.</p>
        <q-btn outline no-caps color="primary" label="Clear filters" @click="clearFilters" />
      </div>

      <div v-else class="shop-grid" :class="layoutClass">
        <article
          v-for="product in sortedProducts"
          :key="product.author + '/' + product.permlink"
          class="shop-item"
        >
          <router-link
            :to="productPath(product)"
            class="shop-item__media"
            :aria-label="'View ' + product.title"
          >
            <blog-image
              v-if="product.image"
              :src="product.image"
              alt=""
              :resize-width="640"
              :resize-widths="[320, 480, 640, 800]"
              sizes="(max-width: 599px) 100vw, (max-width: 1024px) 50vw, 320px"
            />
            <span v-else class="shop-item__placeholder" aria-hidden="true">{{ product.title.slice(0, 1) }}</span>
          </router-link>
          <div class="shop-item__body">
            <div class="shop-item__price">{{ product.priceLabel }}</div>
            <h2 class="shop-item__title">
              <router-link :to="productPath(product)">{{ product.title }}</router-link>
            </h2>
            <p class="shop-item__meta">
              <span class="shop-item__seller">
                Sold by
                <a :href="sellerUrl(product)" target="_blank" rel="noopener noreferrer">@{{ product.author }}</a>
              </span>
              <span aria-hidden="true">·</span>
              <span :class="'shop-item__status shop-item__status--' + product.status">{{ product.statusLabel }}</span>
              <template v-if="product.subscription">
                <span aria-hidden="true">·</span>
                <span>Recurring {{ recurrenceLabel(product) }}</span>
              </template>
              <template v-if="isMembership(product)">
                <span aria-hidden="true">·</span>
                <span class="shop-item__membership">Membership</span>
              </template>
            </p>
            <ul v-if="product.tags && product.tags.length" class="shop-item__tags" aria-label="Product tags">
              <li v-for="tag in product.tags" :key="tag">#{{ tag }}</li>
            </ul>
            <div class="shop-item__actions">
              <a
                v-if="isPurchasable(product)"
                :href="buyUrl(product)"
                class="shop-item__buy"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ buyLabel(product) }}
              </a>
              <span v-else class="shop-item__unavailable">{{ product.statusLabel }}</span>
              <button
                v-if="isPurchasable(product) && !isMembership(product)"
                type="button"
                class="shop-item__cart"
                @click="addToCart(product)"
              >
                Add to cart
              </button>
              <router-link :to="productPath(product)" class="shop-item__read">View product</router-link>
              <span
                v-if="addedKey === productKey(product)"
                class="shop-item__cart-note"
                role="status"
              >
                Added.
                <a :href="cartUrl">View cart</a>
              </span>
            </div>
          </div>
        </article>
      </div>

      <div v-if="products.length && nextCursor" class="shop-more">
        <q-btn
          v-if="!loadMoreError"
          outline
          no-caps
          color="primary"
          :loading="loadingMore"
          :label="loadingMore ? 'Loading…' : 'Load more products'"
          @click="loadMore"
        />
        <div v-else class="shop-more__error" role="alert">
          <p>{{ loadMoreError }}</p>
          <q-btn outline no-caps color="primary" label="Retry loading more" @click="loadMore" />
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.shop-page {
  max-width: 100%;
}

.shop-head {
  max-width: 720px;
  margin-bottom: 1.75rem;
}

.shop-kicker {
  margin: 0 0 0.8rem;
  font-size: var(--fs-xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.shop-kicker a {
  color: var(--c-text-muted);
  text-decoration: none;
}

.shop-kicker a:hover {
  color: var(--c-link);
}

.shop-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.8rem, 4vw, 2.6rem);
  line-height: 1.1;
}

.shop-description {
  margin: 0.65rem 0 0;
  color: var(--c-text-muted);
  line-height: 1.65;
}

.shop-cart {
  margin: 0.65rem 0 0;
  font-size: var(--fs-sm);
  font-weight: 600;
}

.shop-cart a {
  color: var(--c-link);
}

.shop-note {
  margin: 0.9rem 0 0;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--c-border);
  border-radius: 10px;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.shop-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.75rem 1rem;
  margin-bottom: 0.9rem;
}

.shop-control {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  min-width: 220px;
  flex: 1 1 240px;
}

.shop-control--sort {
  flex: 0 1 190px;
  min-width: 170px;
}

.shop-control__label {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 600;
  letter-spacing: 0.02em;
}

.shop-control__input {
  width: 100%;
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-surface);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-sm);
}

.shop-control__input:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 1px;
}

.shop-control__check {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  cursor: pointer;
}

.shop-control__check input {
  width: 1rem;
  height: 1rem;
  accent-color: var(--c-primary);
}

.shop-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-bottom: 0.9rem;
}

.shop-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.25rem 0.6rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  background: var(--c-surface);
  color: var(--c-text-muted);
  font: inherit;
  font-size: var(--fs-xs);
  cursor: pointer;
}

.shop-chip[aria-pressed='true'] {
  border-color: var(--c-primary);
  background: var(--c-primary);
  color: var(--c-on-primary);
}

.shop-chip:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 2px;
}

.shop-chip__count {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.shop-chip[aria-pressed='true'] .shop-chip__count {
  color: var(--c-on-primary);
}

.shop-results {
  margin: 0 0 0.75rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.shop-results--note {
  margin-top: -0.45rem;
}

.shop-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 1rem;
}

.shop-grid--list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.shop-item {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  background: var(--c-surface);
}

.shop-grid--list .shop-item {
  flex-direction: row;
}

.shop-item__media {
  display: block;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  background: var(--c-surface-2);
}

.shop-grid--list .shop-item__media {
  flex: 0 0 240px;
  width: 240px;
  aspect-ratio: auto;
  min-height: 180px;
}

.shop-item__media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.shop-item__placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: var(--c-text-faint);
  font-family: var(--font-display);
  font-size: 3rem;
}

.shop-item__body {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.9rem 1rem 1rem;
  flex: 1;
  min-width: 0;
}

.shop-item__price {
  color: var(--c-primary);
  font-size: var(--fs-sm);
  font-weight: 700;
  letter-spacing: 0.02em;
}

.shop-item__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-md);
  line-height: 1.3;
}

.shop-item__title a {
  color: var(--c-text);
  text-decoration: none;
}

.shop-item__title a:hover {
  color: var(--c-link);
}

.shop-item__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.shop-item__status--1 { color: var(--c-positive); }
.shop-item__status--2 { color: var(--c-text-muted); }
.shop-item__status--3 { color: var(--c-warning); }

.shop-item__membership {
  color: var(--c-primary);
  font-weight: 700;
}

.shop-item__seller a {
  color: var(--c-link);
  text-decoration: underline;
  text-underline-offset: 0.15em;
}

.shop-item__seller a:hover {
  text-decoration: underline;
}

.shop-item__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.shop-item__actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-top: auto;
  padding-top: 0.55rem;
}

.shop-item__buy {
  display: inline-flex;
  align-items: center;
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.shop-item__buy:hover {
  filter: brightness(1.06);
}

.shop-item__cart {
  padding: 0.35rem 0.7rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  background: var(--c-surface);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-xs);
  font-weight: 600;
  cursor: pointer;
}

.shop-item__cart:hover {
  border-color: var(--c-primary);
  color: var(--c-link);
}

.shop-item__cart:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 2px;
}

.shop-item__cart-note {
  color: var(--c-positive);
  font-size: var(--fs-xs);
}

.shop-item__cart-note a {
  color: var(--c-link);
}

.shop-item__unavailable {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.shop-item__read {
  color: var(--c-link);
  font-size: var(--fs-xs);
}

.shop-more {
  display: flex;
  justify-content: center;
  margin-top: 1.25rem;
}

.shop-more__error {
  width: 100%;
  max-width: 520px;
  padding: 0.85rem 1rem;
  border: 1px solid var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  color: var(--c-text-muted);
  text-align: center;
}

.shop-more__error p {
  margin: 0 0 0.6rem;
}

.shop-state {
  padding: 1.5rem;
  border: 1px dashed var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  color: var(--c-text-muted);
}

.shop-state h2 {
  margin: 0 0 0.35rem;
  color: var(--c-text);
  font-family: var(--font-display);
  font-size: var(--fs-lg);
}

.shop-state p {
  margin: 0 0 0.8rem;
  max-width: 68ch;
  line-height: 1.6;
}

.shop-state a {
  color: var(--c-link);
}

.shop-state code {
  padding: 0.05rem 0.25rem;
  border-radius: 4px;
  background: var(--c-surface-2);
  color: var(--c-text);
}

.shop-skeleton {
  aspect-ratio: 4 / 3;
  border-radius: var(--skin-radius-card, 12px);
  background: var(--c-surface-2);
  animation: shop-pulse 1.4s ease-in-out infinite;
}

@keyframes shop-pulse {
  0%, 100% { opacity: 0.5; }
  50% { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .shop-skeleton { animation: none; }
}

@media (max-width: 640px) {
  .shop-grid--list .shop-item {
    flex-direction: column;
  }

  .shop-grid--list .shop-item__media {
    flex: none;
    width: 100%;
    aspect-ratio: 4 / 3;
    min-height: 0;
  }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { isPurchasable } from 'src/services/hive/hiveMarket'
import { listProducts } from 'src/services/hive/hiveMarket'
import { blogProductPath } from 'src/services/blog/blogProductPath'
import { isMembershipProduct, membershipSubscribeUrl } from 'src/services/shop/shopMembership'
import { recurrenceLabel as recurrencePhrase } from 'src/services/shop/shopFormat'
import { serializeCheckoutItems } from 'src/services/shop/shopCart'
import { useBlogStore } from 'src/stores/blog'
import { useCartStore } from 'src/stores/cart'
import BlogImage from 'src/components/blog/BlogImage.vue'

const PAGE_SIZE = 24
const MAX_JSON_LD_ITEMS = 50
const MAX_FILTER_TAGS = 6
const MAX_SHOP_AUTHORS = 20
const SEARCH_DEBOUNCE_MS = 300
const PRICE_SORT_MAX_PAGES = 10
const PRICE_SORT_MAX_PRODUCTS = 240
const CART_NOTICE_MS = 4000
const SORT_VALUES = ['newest', 'price-asc', 'price-desc']

function productTime (product) {
  const value = String((product && product.created) || '')
  if (!value) return 0
  const parsed = Date.parse(/Z$/.test(value) ? value : value + 'Z')
  return Number.isNaN(parsed) ? 0 : parsed
}

function queryString (value) {
  const item = Array.isArray(value) ? value[0] : value
  return typeof item === 'string' ? item : ''
}

function normalizeTagValue (value) {
  return queryString(value).trim().replace(/^#/, '').toLowerCase()
}

function queriesEqual (left, right) {
  const a = left || {}
  const b = right || {}
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const key of keys) {
    if (queryString(a[key]) !== queryString(b[key])) return false
  }
  return true
}

export default {
  name: 'BlogShop',
  components: { BlogImage },
  data () {
    return {
      products: [],
      nextCursor: null,
      loading: true,
      error: '',
      loadingMore: false,
      loadMoreError: '',
      search: '',
      appliedSearch: '',
      activeTag: '',
      sortPref: null,
      soldOutPref: null,
      requestId: 0,
      searchTimer: null,
      cartNoticeTimer: null,
      addedKey: '',
      applyingRoute: false,
      writingQuery: false
    }
  },
  computed: {
    blog () {
      return useBlogStore()
    },
    cart () {
      return useCartStore()
    },
    cartCount () {
      return this.cart.count
    },
    // Blog hosts have their own route table and no apex cart route. Carry the
    // local cart to the apex origin, exactly like the product page does.
    cartUrl () {
      const serialized = serializeCheckoutItems(this.cart.items)
      return 'https://banksia.io/cart' + (serialized ? '?items=' + serialized : '')
    },
    shop () {
      return this.blog.shop
    },
    settingsReady () {
      return Boolean(this.blog.settings)
    },
    enabled () {
      return Boolean(this.shop.enabled)
    },
    title () {
      return this.shop.title || 'Shop'
    },
    description () {
      return this.shop.description || ''
    },
    layout () {
      return this.shop.layout === 'list' ? 'list' : 'grid'
    },
    layoutClass () {
      return 'shop-grid--' + this.layout
    },
    sortValue: {
      get () {
        return this.sortPref || this.shop.sort || 'newest'
      },
      set (value) {
        this.sortPref = SORT_VALUES.includes(value) ? value : 'newest'
      }
    },
    soldOutValue: {
      get () {
        if (this.soldOutPref !== null) return this.soldOutPref
        // Buyable products come first by default. Only an explicit on-chain
        // `showSoldOut: true` opts into inactive/out-of-stock rows.
        return this.shop.showSoldOut === true
      },
      set (value) {
        this.soldOutPref = Boolean(value)
      }
    },
    shopTags () {
      const tags = Array.isArray(this.shop.tags) && this.shop.tags.length
        ? this.shop.tags
        : (this.shop.tag ? [this.shop.tag] : [])
      const seen = new Set()
      const out = []
      for (const value of tags) {
        const tag = normalizeTagValue(value)
        if (!tag || seen.has(tag)) continue
        seen.add(tag)
        out.push(tag)
        if (out.length >= MAX_FILTER_TAGS) break
      }
      return out
    },
    sourceAuthors () {
      const settingsAuthors = Array.isArray(this.blog.settings?.authors)
        ? this.blog.settings.authors
        : []
      const seen = new Set()
      const out = []
      for (const value of [this.blog.accountName, ...settingsAuthors]) {
        const author = String(value || '').trim().replace(/^@/, '').toLowerCase()
        if (!author || seen.has(author)) continue
        seen.add(author)
        out.push(author)
        if (out.length >= MAX_SHOP_AUTHORS) break
      }
      return out
    },
    featuredKeys () {
      const featured = Array.isArray(this.shop.featured) ? this.shop.featured : []
      return featured.map(key => String(key || '').toLowerCase())
    },
    loadKey () {
      // Reload when the tenant, its settings, the source or any server-side
      // filter changes. Search is debounced into `appliedSearch`.
      return [
        this.settingsReady,
        this.enabled,
        this.blog.accountName || '',
        this.shop.source || '',
        this.shopTags.join(','),
        this.shop.tag || '',
        this.sourceAuthors.join(','),
        this.featuredKeys.join(','),
        this.appliedSearch,
        this.activeTag,
        this.sortValue,
        this.soldOutValue,
        this.blog.error || ''
      ].join('|')
    },
    tagOptions () {
      const counts = new Map()
      for (const product of this.products) {
        const tags = Array.isArray(product.tags) ? product.tags : []
        for (const tag of tags) {
          if (!tag) continue
          counts.set(tag, (counts.get(tag) || 0) + 1)
        }
      }
      return [...counts.entries()]
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        .map(([tag, count]) => ({ tag, count }))
    },
    filteredProducts () {
      // The server already filtered the catalogue. Keep a defensive local pass
      // so a featured product that does not match the active query is hidden.
      const query = this.appliedSearch.trim().toLowerCase()
      let items = this.products
      // A source tag is already applied by the catalogue query. Do not require
      // the product's metadata tags to repeat it; HOM products commonly use the
      // parent tag alone.
      const activeIsSourceTag = this.shop.source === 'tag' && this.shopTags.includes(this.activeTag)
      if (this.activeTag && !activeIsSourceTag) {
        items = items.filter(product =>
          Array.isArray(product.tags) && product.tags.includes(this.activeTag)
        )
      }
      if (query) {
        items = items.filter(product => {
          const tags = Array.isArray(product.tags) ? product.tags : []
          const haystack = [product.title, product.body, ...tags].join(' ').toLowerCase()
          return haystack.includes(query)
        })
      }
      return items
    },
    priceSortActive () {
      return this.sortValue === 'price-asc' || this.sortValue === 'price-desc'
    },
    priceSortMixed () {
      if (!this.priceSortActive) return false
      const tickers = new Set(this.filteredProducts.map(product => product.ticker).filter(Boolean))
      return tickers.size > 1
    },
    priceSortPartial () {
      return this.priceSortActive && Boolean(this.nextCursor)
    },
    sortedProducts () {
      const items = this.filteredProducts.slice()
      const featured = this.featuredKeys
      const rank = (product) => {
        const index = featured.indexOf(
          String(product.author).toLowerCase() + '/' + String(product.permlink).toLowerCase()
        )
        return index === -1 ? Number.MAX_SAFE_INTEGER : index
      }
      const byNewest = (left, right) => productTime(right) - productTime(left)

      if (this.priceSortActive) {
        const direction = this.sortValue === 'price-asc' ? 1 : -1
        return items.sort((left, right) => {
          // HBD and HIVE have no fixed exchange rate here. Comparing raw
          // numbers across tickers would claim 3 HIVE is cheaper than 5 HBD;
          // group currencies first and sort by price only within a ticker.
          const ticker = String(left.ticker || '').localeCompare(String(right.ticker || ''))
          if (ticker) return ticker
          const difference = (Number(left.price) - Number(right.price)) * direction
          if (difference) return difference
          return byNewest(left, right)
        })
      }

      return items.sort((left, right) => rank(left) - rank(right) || byNewest(left, right))
    },
    resultsLabel () {
      const total = this.products.length
      const shown = this.sortedProducts.length
      const noun = total === 1 ? 'product' : 'products'
      // Loaded-only counts are never presented as full-catalogue totals.
      if (this.nextCursor) {
        if (shown === total) return total + ' ' + noun + ' loaded'
        return shown + ' of ' + total + ' loaded ' + noun
      }
      if (shown === total) return total + ' ' + noun
      return shown + ' of ' + total + ' ' + noun
    }
  },
  watch: {
    '$route.query' () {
      this.applyRoute()
    },
    loadKey: 'load',
    search () {
      this.onSearchInput()
    },
    activeTag () {
      if (!this.applyingRoute) this.syncQuery()
    },
    sortValue () {
      if (!this.applyingRoute) this.syncQuery()
    },
    soldOutValue () {
      if (!this.applyingRoute) this.syncQuery()
    }
  },
  created () {
    this.applyRoute()
    this.load()
  },
  beforeUnmount () {
    if (this.searchTimer) clearTimeout(this.searchTimer)
    if (this.cartNoticeTimer) clearTimeout(this.cartNoticeTimer)
  },
  methods: {
    isPurchasable,
    productKey (product) {
      return String((product && product.author) || '').toLowerCase() + '/' +
        String((product && product.permlink) || '')
    },
    marketQuery (options = {}) {
      const params = {
        limit: PAGE_SIZE,
        includeInactive: this.soldOutValue
      }
      const source = this.shop.source
      if (source === 'tag') {
        // Keep the configured source tags and add the selected chip. The API
        // treats multiple tags as an OR; the local defensive filter narrows the
        // result to the active chip. Dropping the source tags here would let a
        // chip escape the shop's configured catalogue.
        const tags = this.shopTags.slice()
        if (this.activeTag && !tags.includes(this.activeTag)) tags.push(this.activeTag)
        if (tags.length) params.tags = tags
        else if (this.blog.accountName) params.author = this.blog.accountName
      } else if (source === 'authors') {
        params.authors = this.sourceAuthors
        if (this.activeTag) params.tags = [this.activeTag]
      } else {
        if (this.blog.accountName) params.author = this.blog.accountName
        if (this.activeTag) params.tags = [this.activeTag]
      }
      if (this.appliedSearch) params.search = this.appliedSearch
      // Featured products are curated for the default listing. A search or tag
      // filter should not pull unrelated rows into the results.
      if (this.featuredKeys.length && !this.activeTag && !this.appliedSearch) {
        params.featured = this.shop.featured
      }
      return { ...params, ...options }
    },
    applyPage (page) {
      this.products = page && Array.isArray(page.items) ? page.items.filter(Boolean) : []
      this.nextCursor = page && page.nextCursor ? page.nextCursor : null
    },
    appendPage (page) {
      const items = page && Array.isArray(page.items) ? page.items.filter(Boolean) : []
      const known = new Set(this.products.map(product => this.productKey(product)))
      for (const product of items) {
        const key = this.productKey(product)
        if (known.has(key)) continue
        known.add(key)
        this.products.push(product)
      }
      this.nextCursor = page && page.nextCursor ? page.nextCursor : null
    },
    async fillForPriceSort (requestId) {
      // Price is chain-side only, so the API cannot sort by it. Walk a bounded
      // number of extra pages before sorting and tell the reader when the
      // catalogue is only partially loaded.
      this.loadingMore = true
      let pages = 1
      try {
        while (
          requestId === this.requestId &&
          this.nextCursor &&
          pages < PRICE_SORT_MAX_PAGES &&
          this.products.length < PRICE_SORT_MAX_PRODUCTS
        ) {
          const page = await listProducts(this.marketQuery({ cursor: this.nextCursor }))
          if (requestId !== this.requestId) return
          this.appendPage(page)
          pages += 1
          if (!page || !page.nextCursor) break
        }
      } catch (error) {
        if (requestId === this.requestId) {
          this.loadMoreError = error && error.message
            ? error.message
            : 'More products could not be loaded.'
        }
      } finally {
        if (requestId === this.requestId) this.loadingMore = false
      }
    },
    async load () {
      const requestId = ++this.requestId
      this.error = ''
      this.loadMoreError = ''
      this.loadingMore = false
      this.addedKey = ''
      this.products = []
      this.nextCursor = null

      if (!this.blog.accountName) {
        if (this.blog.loading) {
          this.loading = true
          return
        }
        this.loading = false
        this.error = this.blog.error || 'This host is not a Banksia blog.'
        return
      }

      if (!this.settingsReady) {
        if (this.blog.loading) {
          this.loading = true
          return
        }
        this.loading = false
        this.error = this.blog.error || 'The blog settings could not be loaded.'
        return
      }

      if (!this.enabled) {
        this.loading = false
        this.updateMeta()
        return
      }

      this.loading = true
      try {
        const page = await listProducts(this.marketQuery())
        if (requestId !== this.requestId) return
        this.applyPage(page)
        this.loading = false
        this.updateMeta()
        if (this.priceSortActive && this.nextCursor) {
          await this.fillForPriceSort(requestId)
        }
      } catch (error) {
        if (requestId !== this.requestId) return
        this.error = error && error.message ? error.message : 'The shop could not be loaded.'
      } finally {
        if (requestId === this.requestId) this.loading = false
      }
    },
    async loadMore () {
      if (!this.nextCursor || this.loadingMore || this.loading) return
      this.loadingMore = true
      this.loadMoreError = ''
      const requestId = this.requestId
      try {
        const page = await listProducts(this.marketQuery({ cursor: this.nextCursor }))
        if (requestId !== this.requestId) return
        this.appendPage(page)
        this.updateMeta()
      } catch (error) {
        if (requestId !== this.requestId) return
        this.loadMoreError = error && error.message
          ? error.message
          : 'More products could not be loaded.'
      } finally {
        if (requestId === this.requestId) this.loadingMore = false
      }
    },
    retry () {
      if (!this.settingsReady) return this.blog.load()
      return this.load()
    },
    setTag (value) {
      // A chip click is a deliberate filter change: flush any pending search
      // debounce so the reload uses the text currently in the box.
      if (this.searchTimer) {
        clearTimeout(this.searchTimer)
        this.searchTimer = null
      }
      this.appliedSearch = this.search.trim()
      const next = normalizeTagValue(value)
      this.activeTag = this.activeTag === next ? '' : next
    },
    addToCart (product) {
      if (!isPurchasable(product) || this.isMembership(product)) return
      const added = this.cart.add({
        author: product.author,
        permlink: product.permlink,
        quantity: 1
      })
      if (!added) return
      this.addedKey = this.productKey(product)
      if (this.cartNoticeTimer) clearTimeout(this.cartNoticeTimer)
      this.cartNoticeTimer = setTimeout(() => {
        this.cartNoticeTimer = null
        if (this.addedKey === this.productKey(product)) this.addedKey = ''
      }, CART_NOTICE_MS)
    },
    applyRoute () {
      if (this.writingQuery) return
      const query = this.$route.query || {}
      const search = queryString(query.q)
      const tag = normalizeTagValue(query.tag)
      const rawSort = queryString(query.sort)
      const sort = SORT_VALUES.includes(rawSort) ? rawSort : null
      const rawSoldOut = queryString(query.soldout)
      const soldOut = rawSoldOut === '1' || rawSoldOut === 'true'
        ? true
        : (rawSoldOut === '0' || rawSoldOut === 'false' ? false : null)
      this.applyingRoute = true
      this.search = search
      this.appliedSearch = search.trim()
      this.activeTag = tag
      this.sortPref = sort
      this.soldOutPref = soldOut
      this.applyingRoute = false
    },
    syncQuery () {
      if (!this.$router || this.applyingRoute || this.writingQuery) return
      const query = { ...this.$route.query }
      const set = (key, value) => {
        if (!value) delete query[key]
        else query[key] = value
      }
      set('q', this.search.trim())
      set('tag', this.activeTag)
      const defaultSort = this.shop.sort || 'newest'
      set('sort', this.sortValue === defaultSort ? '' : this.sortValue)
      const defaultSoldOut = this.shop.showSoldOut === true
      if (this.soldOutValue === defaultSoldOut) delete query.soldout
      else query.soldout = this.soldOutValue ? '1' : '0'
      if (queriesEqual(this.$route.query, query)) return
      this.writingQuery = true
      const done = () => { this.writingQuery = false }
      try {
        const result = this.$router.replace({ query })
        if (result && typeof result.then === 'function') result.then(done, done)
        else done()
      } catch {
        done()
      }
    },
    onSearchInput () {
      if (this.applyingRoute) return
      this.syncQuery()
      if (this.searchTimer) clearTimeout(this.searchTimer)
      this.searchTimer = setTimeout(() => {
        this.searchTimer = null
        this.appliedSearch = this.search.trim()
      }, SEARCH_DEBOUNCE_MS)
    },
    clearFilters () {
      if (this.searchTimer) {
        clearTimeout(this.searchTimer)
        this.searchTimer = null
      }
      this.applyingRoute = true
      this.search = ''
      this.appliedSearch = ''
      this.activeTag = ''
      this.applyingRoute = false
      this.syncQuery()
    },
    productPath (product) {
      return blogProductPath(product.permlink, product.author, this.blog.accountName)
    },
    payUrl (product) {
      const reference = encodeURIComponent(product.author + '/' + product.permlink)
      return 'https://banksia.io/pay?product=' + reference + '&quantity=1'
    },
    sellerUrl (product) {
      return 'https://banksia.io/@' + encodeURIComponent(product.author)
    },
    isMembership (product) {
      return isMembershipProduct(product)
    },
    membershipUrl (product) {
      return membershipSubscribeUrl(product, { absolute: true })
    },
    buyUrl (product) {
      return this.isMembership(product) ? this.membershipUrl(product) : this.payUrl(product)
    },
    recurrenceLabel (product) {
      return recurrencePhrase(product && product.recurrenceHours)
    },
    buyLabel (product) {
      if (this.isMembership(product)) return 'Subscribe (membership)'
      if (!product.subscription) return 'Buy on Banksia'
      return 'Subscribe (' + this.recurrenceLabel(product) + ')'
    },
    updateMeta () {
      if (typeof window === 'undefined') return
      const origin = window.location.origin
      const first = this.products[0]
      const image = first && first.image ? first.image : this.blog.ogImage
      const items = this.enabled
        ? this.products.slice(0, MAX_JSON_LD_ITEMS).map((product, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            item: {
              '@type': 'Product',
              name: product.title,
              url: origin + this.productPath(product)
            }
          }))
        : []
      setPageMeta({
        title: this.title + ' — ' + this.blog.title,
        description: this.description || ('Products from @' + this.blog.accountName + ' on Hive.'),
        image,
        url: '/shop',
        type: 'website',
        baseUrl: origin,
        siteName: this.blog.title,
        noindex: !this.blog.claimed,
        jsonLd: this.enabled
          ? {
              '@context': 'https://schema.org',
              '@type': 'CollectionPage',
              name: this.title,
              description: this.description || undefined,
              url: origin + '/shop',
              mainEntity: {
                '@type': 'ItemList',
                numberOfItems: items.length,
                itemListElement: items
              }
            }
          : null
      })
    }
  }
}
</script>
