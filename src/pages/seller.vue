<template>
  <q-page class="seller-page">
    <div class="seller-shell">
      <header class="seller-head">
        <p class="seller-kicker">Hive Open Market</p>
        <h1 class="seller-title">Seller dashboard</h1>
        <p class="seller-note">
          Your products and recent sales are read from your public Hive account.
          There is no server-side order storage: Banksia never holds funds, takes
          no platform fee, and this page never broadcasts a transaction.
        </p>
      </header>

      <div v-if="!signedIn" class="seller-state">
        <q-icon name="login" size="28px" class="seller-state__icon" />
        <h2>Sign in to manage your shop</h2>
        <p>
          Sign in with the account that sells products. This page reads your
          products and order history from the Hive blockchain.
        </p>
        <div class="seller-state__actions">
          <q-btn unelevated no-caps color="primary" icon="login" label="Sign in" @click="signIn" />
          <q-btn outline no-caps color="primary" label="Browse products" to="/blogs" />
        </div>
      </div>

      <template v-else>
        <div class="seller-actions">
          <q-btn unelevated no-caps color="primary" icon="add" label="Add a product" to="/compose" />
          <q-btn outline no-caps color="primary" icon="tune" label="Shop settings" to="/customise/blog" />
          <q-btn
            outline
            no-caps
            color="primary"
            icon="storefront"
            label="Open shop"
            :href="shopUrl"
            target="_blank"
            rel="noopener noreferrer"
          />
        </div>

        <q-banner v-if="productsError" rounded class="seller-banner seller-banner--error" role="alert">
          <template #avatar><q-icon name="warning" /></template>
          <div class="seller-banner__body">
            <span>{{ productsError }}</span>
            <q-btn flat no-caps color="primary" label="Try again" @click="loadProducts()" />
          </div>
        </q-banner>

        <q-banner v-if="salesError" rounded class="seller-banner seller-banner--warning" role="status">
          <template #avatar><q-icon name="info" /></template>
          <div class="seller-banner__body">
            <span>{{ salesError }}</span>
            <q-btn flat no-caps color="primary" label="Retry sales" @click="loadSales()" />
          </div>
        </q-banner>

        <section class="seller-card" aria-labelledby="seller-sales-title">
          <div class="seller-card__head">
            <h2 id="seller-sales-title" class="seller-card__title">Recent sales</h2>
            <router-link to="/orders" class="seller-link">All orders</router-link>
          </div>

          <p v-if="salesLoading" class="seller-muted" role="status">Loading recent sales…</p>
          <template v-else-if="!salesError">
            <p class="seller-muted">
              From the latest {{ salesWindowLabel }} history rows. HBD and HIVE
              totals stay separate and are never combined.
            </p>
            <div class="seller-stats">
              <div class="seller-stat">
                <span class="seller-stat__label">Sales</span>
                <strong class="seller-stat__value">{{ salesSummary.saleCount }}</strong>
              </div>
              <div v-for="total in salesSummary.salesTotals" :key="total.ticker" class="seller-stat">
                <span class="seller-stat__label">{{ total.ticker }} total</span>
                <strong class="seller-stat__value seller-stat__value--amount">{{ total.label }}</strong>
              </div>
              <div v-if="!salesSummary.salesTotals.length" class="seller-stat">
                <span class="seller-stat__label">Totals</span>
                <strong class="seller-stat__value seller-stat__value--muted">None yet</strong>
              </div>
            </div>
          </template>
        </section>

        <section class="seller-card" aria-labelledby="seller-product-sales-title">
          <div class="seller-card__head">
            <h2 id="seller-product-sales-title" class="seller-card__title">Sales by product</h2>
            <span class="seller-muted">
              {{ salesWindowLabelText }}
            </span>
          </div>
          <p class="seller-muted">
            From the latest {{ salesWindowLabel }} history rows. HBD and HIVE
            units and revenue stay separate and are never combined.
          </p>

          <div class="seller-windows" role="group" aria-label="Sales window">
            <button
              v-for="option in salesWindows"
              :key="option.value"
              type="button"
              class="seller-window"
              :class="{ 'is-active': salesWindow === option.value }"
              :aria-pressed="salesWindow === option.value ? 'true' : 'false'"
              @click="salesWindow = option.value"
            >
              {{ option.label }}
            </button>
          </div>

          <p v-if="salesLoading" class="seller-muted" role="status">Loading sales…</p>
          <div v-else-if="salesError" class="seller-state seller-state--compact" role="alert">
            <h3>Sales could not be loaded</h3>
            <p>{{ salesError }}</p>
            <q-btn flat no-caps color="primary" label="Retry sales" @click="loadSales()" />
          </div>
          <div v-else-if="!productSales.length" class="seller-state seller-state--compact">
            <h3>No sales in this window</h3>
            <p v-if="salesWindow !== 'all'">
              No product sales were found in the selected window. Try a wider window
              or the full loaded history.
            </p>
            <p v-else>No product sales were found in the loaded order history.</p>
            <q-btn
              v-if="salesWindow !== 'all'"
              flat
              no-caps
              color="primary"
              label="Show all loaded history"
              @click="salesWindow = 'all'"
            />
          </div>
          <div v-else class="seller-table-wrap">
            <table class="seller-breakdown">
              <caption class="seller-breakdown__caption">
                Units and revenue per product in the {{ salesWindowLabelText.toLowerCase() }}, by currency.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Currency</th>
                  <th scope="col">Units</th>
                  <th scope="col">Revenue</th>
                </tr>
              </thead>
              <tbody>
                <template v-for="group in productSales" :key="group.key">
                  <tr v-for="currency in group.currencies" :key="group.key + '/' + currency.ticker">
                    <th scope="row">{{ productSalesTitle(group) }}</th>
                    <td>{{ currency.ticker }}</td>
                    <td>{{ currency.units }}</td>
                    <td>{{ currency.revenueLabel }}</td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>
        </section>

        <section class="seller-card" aria-labelledby="seller-products-title">
          <div class="seller-card__head">
            <h2 id="seller-products-title" class="seller-card__title">Products</h2>
            <span class="seller-muted">{{ products.length }} {{ products.length === 1 ? 'listing' : 'listings' }}</span>
          </div>

          <div v-if="productsLoading" class="seller-list" role="status" aria-busy="true" aria-label="Loading products">
            <q-card v-for="n in 3" :key="n" flat bordered class="seller-skeleton">
              <q-skeleton type="rect" height="18px" width="55%" />
              <q-skeleton type="rect" height="12px" width="80%" class="q-mt-md" />
              <q-skeleton type="rect" height="12px" width="35%" class="q-mt-sm" />
            </q-card>
          </div>

          <div v-else-if="!products.length && !productsError" class="seller-state seller-state--compact">
            <h3>No products yet</h3>
            <p>
              Add your first Hive Open Market product, then share the product link
              from your shop page. Buyers pay you directly in HBD or HIVE.
            </p>
            <q-btn flat no-caps color="primary" label="Add a product" to="/compose" />
          </div>

          <ul v-else-if="products.length" class="seller-list">
            <li
              v-for="product in products"
              :key="product.author + '/' + product.permlink"
              class="seller-product"
            >
              <div class="seller-product__main">
                <h3 class="seller-product__title">
                  <a :href="productUrl(product)" target="_blank" rel="noopener noreferrer">{{ product.title }}</a>
                </h3>
                <p class="seller-product__meta">
                  <span class="seller-price">{{ product.priceLabel }}</span>
                  <span aria-hidden="true">·</span>
                  <span :class="'seller-status seller-status--' + product.status">{{ product.statusLabel }}</span>
                  <template v-if="product.subscription">
                    <span aria-hidden="true">·</span>
                    <span>Recurring {{ recurrenceLabel(product) }}</span>
                  </template>
                </p>
                <p class="seller-product__dates">
                  <template v-if="product.created">
                    Created <time :datetime="product.created">{{ formatDate(product.created) }}</time>
                  </template>
                  <template v-if="updatedOf(product)">
                    <span v-if="product.created" aria-hidden="true"> · </span>
                    Updated <time :datetime="updatedOf(product)">{{ formatDate(updatedOf(product)) }}</time>
                  </template>
                </p>
                <p v-if="product.tags && product.tags.length" class="seller-product__tags">
                  <span v-for="tag in product.tags" :key="tag">#{{ tag }}</span>
                </p>
              </div>
              <div class="seller-product__actions">
                <q-btn
                  flat
                  dense
                  no-caps
                  icon="edit"
                  label="Edit"
                  :to="editPath(product)"
                />
                <q-btn
                  flat
                  dense
                  no-caps
                  icon="open_in_new"
                  label="View"
                  :href="productUrl(product)"
                  target="_blank"
                  rel="noopener noreferrer"
                />
              </div>
            </li>
          </ul>

          <div v-if="nextCursor" class="seller-more">
            <q-btn
              outline
              no-caps
              color="primary"
              label="Load more"
              :loading="loadingMore"
              :disable="loadingMore || productsLoading"
              @click="loadProducts({ more: true })"
            />
          </div>
        </section>
      </template>
    </div>
  </q-page>
</template>

<style scoped>
.seller-page {
  background: var(--c-bg);
}

.seller-shell {
  max-width: 900px;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
}

.seller-head {
  max-width: 720px;
}

.seller-kicker {
  margin: 0 0 0.35rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.seller-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.8rem, 4vw, 2.4rem);
  line-height: 1.1;
}

.seller-note {
  margin: 0.6rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.65;
}

.seller-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 1.1rem 0 0.25rem;
}

.seller-state {
  padding: 2rem 1.25rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: var(--c-surface);
  text-align: center;
}

.seller-state__icon {
  color: var(--c-text-muted);
}

.seller-state__actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.seller-state h2 {
  margin: 0.6rem 0 0;
  font-size: var(--fs-md);
}

.seller-state h3 {
  margin: 0;
  font-size: var(--fs-base);
}

.seller-state p {
  max-width: 50ch;
  margin: 0.45rem auto 1rem;
  color: var(--c-text-muted);
  line-height: 1.6;
}

.seller-state--compact {
  padding: 1.4rem 1rem;
  text-align: left;
}

.seller-state--compact p {
  margin-left: 0;
  margin-right: 0;
}

.seller-card {
  margin: 1rem 0 0;
  padding: 1rem 1.1rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: var(--c-surface);
}

.seller-card__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.6rem 1rem;
  flex-wrap: wrap;
}

.seller-card__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-md);
}

.seller-link {
  color: var(--c-link);
  font-size: var(--fs-sm);
}

.seller-muted {
  margin: 0.4rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.seller-windows {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.75rem;
}

.seller-window {
  padding: 0.3rem 0.7rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  background: transparent;
  color: var(--c-text-muted);
  font-family: inherit;
  font-size: var(--fs-xs);
  cursor: pointer;
}

.seller-window.is-active {
  border-color: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 12%, transparent);
  color: var(--c-link);
  font-weight: 600;
}

.seller-table-wrap {
  overflow-x: auto;
  margin-top: 0.8rem;
}

.seller-breakdown {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-sm);
}

.seller-breakdown__caption {
  caption-side: bottom;
  padding-top: 0.5rem;
  text-align: left;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.seller-breakdown th,
.seller-breakdown td {
  padding: 0.5rem 0.6rem;
  border-bottom: 1px solid var(--c-border-subtle);
  text-align: left;
  vertical-align: top;
}

.seller-breakdown thead th {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.seller-breakdown tbody th {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.seller-breakdown td:nth-child(3),
.seller-breakdown td:nth-child(4) {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.seller-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-top: 0.75rem;
}

.seller-stat {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 8rem;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
}

.seller-stat__label {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.seller-stat__value {
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

.seller-stat__value--amount {
  font-size: var(--fs-base);
  white-space: nowrap;
}

.seller-stat__value--muted {
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.seller-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0.9rem 0 0;
  padding: 0;
  list-style: none;
}

.seller-product {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.9rem 1rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: var(--c-surface);
}

.seller-product__main {
  flex: 1;
  min-width: 0;
}

.seller-product__title {
  margin: 0;
  font-size: var(--fs-base);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.seller-product__title a {
  color: var(--c-text);
  text-decoration: none;
}

.seller-product__title a:hover {
  color: var(--c-link);
}

.seller-product__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.45rem;
  margin: 0.35rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.seller-price {
  color: var(--c-primary);
  font-weight: 700;
}

.seller-status--1 { color: var(--c-positive); }
.seller-status--2 { color: var(--c-text-muted); }
.seller-status--3 { color: var(--c-warning); }

.seller-product__dates {
  margin: 0.3rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.seller-product__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.4rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.seller-product__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.25rem;
  flex: none;
}

.seller-more {
  display: flex;
  justify-content: center;
  margin-top: 0.9rem;
}

.seller-skeleton {
  padding: 0.9rem 1rem;
  border-color: var(--c-border);
  background: var(--c-surface);
}

.seller-banner {
  margin: 0.9rem 0 0;
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
  color: var(--c-text);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.seller-banner--error {
  border-color: var(--c-negative);
}

.seller-banner--warning {
  border-color: var(--c-warning);
}

.seller-banner__body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  flex-wrap: wrap;
}

@media (max-width: 599px) {
  .seller-shell {
    padding: 1.25rem 0.75rem 3rem;
  }

  .seller-product {
    flex-direction: column;
    gap: 0.5rem;
  }

  .seller-product__actions {
    align-items: center;
  }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { formatNumber } from 'src/i18n'
import { openLogin } from 'src/utils/openLogin'
import { BLOG_APEX_URL } from 'src/config/blog'
import { blogBaseUrl } from 'src/services/blog/blogHost'
import { parseTimestampMs } from 'src/utils/primitives'
import { listProducts } from 'src/services/hive/hiveMarket'
import { loadAccountOrders, summarizeOrders } from 'src/services/shop/shopHistory'
import { formatOrderDate, formatRecurrence, parseAmount, productKey } from 'src/services/shop/shopOrders'

const PRODUCT_LIMIT = 50
const SALES_PAGES = 2
const SALES_ROWS = 1000
const DAY_MS = 24 * 60 * 60 * 1000
const SALES_WINDOWS = [
  { value: '30d', label: '30 days', days: 30 },
  { value: '90d', label: '90 days', days: 90 },
  { value: 'all', label: 'All loaded', days: 0 }
]

function groupSalesByProduct (orders, { window = '30d', now = Date.now() } = {}) {
  const sales = Array.isArray(orders && orders.sales) ? orders.sales : []
  const windowDef = SALES_WINDOWS.find(option => option.value === window) || SALES_WINDOWS[0]
  const cutoff = windowDef.days > 0 ? now - windowDef.days * DAY_MS : null
  const products = new Map()
  for (const order of sales) {
    if (!order) continue
    const time = parseTimestampMs(order.timestamp)
    if (cutoff !== null && (!time || time < cutoff)) continue
    const key = productKey(order)
    if (!key) continue
    const amount = parseAmount(order.amount)
    const units = Number(order.quantity)
    if (!amount || !Number.isFinite(units) || units < 1) continue
    let entry = products.get(key)
    if (!entry) {
      entry = {
        key,
        author: order.author,
        permlink: order.permlink,
        currencies: new Map()
      }
      products.set(key, entry)
    }
    const ticker = amount.currency
    const current = entry.currencies.get(ticker) || { ticker, units: 0, revenue: 0 }
    current.units += Math.floor(units)
    current.revenue += Number(amount.value)
    entry.currencies.set(ticker, current)
  }
  return [...products.values()]
    .map(entry => ({
      key: entry.key,
      author: entry.author,
      permlink: entry.permlink,
      currencies: [...entry.currencies.values()]
        .sort((left, right) => left.ticker.localeCompare(right.ticker))
        .map(currency => ({
          ticker: currency.ticker,
          units: currency.units,
          revenue: currency.revenue,
          revenueLabel: currency.revenue.toFixed(3) + ' ' + currency.ticker
        }))
    }))
    .sort((left, right) => left.key.localeCompare(right.key))
}

function accountProductsUrl (account) {
  const base = blogBaseUrl(account)
  return base || (account ? BLOG_APEX_URL + '/@' + account : BLOG_APEX_URL)
}

function accountShopUrl (account) {
  const base = blogBaseUrl(account)
  return base ? base + '/shop' : accountProductsUrl(account)
}

export default {
  name: 'SellerPage',
  data () {
    return {
      products: [],
      nextCursor: null,
      productsLoading: true,
      loadingMore: false,
      productsError: '',
      salesResult: { purchases: [], sales: [], failures: [] },
      salesWindow: '30d',
      salesWindows: SALES_WINDOWS,
      salesLoading: true,
      salesError: ''
    }
  },
  computed: {
    salesSummary () {
      return summarizeOrders(this.salesResult)
    },
    productSales () {
      return groupSalesByProduct(this.salesResult, { window: this.salesWindow })
    },
    salesWindowLabelText () {
      const option = this.salesWindows.find(item => item.value === this.salesWindow)
      return option ? option.label + ' from loaded history' : 'Loaded history'
    },
    username () {
      return this.$hiveStore.user.username || ''
    },
    signedIn () {
      return Boolean(this.username)
    },
    shopUrl () {
      return this.username ? accountShopUrl(this.username) : BLOG_APEX_URL + '/blogs'
    },
    salesWindowLabel () {
      return formatNumber(SALES_PAGES * SALES_ROWS)
    }
  },
  watch: {
    username (value) {
      if (value) this.loadAll()
      else this.reset()
    }
  },
  created () {
    this.updateMeta()
    if (this.signedIn) this.loadAll()
    else {
      this.productsLoading = false
      this.salesLoading = false
    }
  },
  methods: {
    signIn () {
      openLogin()
    },
    loadAll () {
      this.loadProducts()
      this.loadSales()
    },
    async loadProducts ({ more = false } = {}) {
      if (more && !this.nextCursor) return
      if (more) this.loadingMore = true
      else this.productsLoading = true
      this.productsError = ''
      try {
        const result = await listProducts({
          author: this.username,
          includeInactive: true,
          limit: PRODUCT_LIMIT,
          cursor: more ? this.nextCursor : null
        })
        const items = result && Array.isArray(result.items) ? result.items : []
        if (more) {
          const seen = new Set(this.products.map(product => productKey(product)))
          for (const product of items) {
            const key = productKey(product)
            if (!key || seen.has(key)) continue
            seen.add(key)
            this.products.push(product)
          }
        } else {
          this.products = items
        }
        this.nextCursor = result && result.nextCursor ? result.nextCursor : null
      } catch (error) {
        if (!more) {
          this.products = []
          this.nextCursor = null
        }
        this.productsError = error && error.message
          ? String(error.message)
          : 'Your products could not be loaded from Hive.'
      } finally {
        if (more) this.loadingMore = false
        else this.productsLoading = false
      }
    },
    async loadSales () {
      this.salesLoading = true
      this.salesError = ''
      try {
        const result = await loadAccountOrders(this.username, { pages: SALES_PAGES })
        this.salesResult = result || { purchases: [], sales: [], failures: [] }
      } catch (error) {
        this.salesError = error && error.message
          ? 'Recent sales could not be loaded: ' + String(error.message)
          : 'Recent sales could not be loaded from this Hive node. Products are still available.'
      } finally {
        this.salesLoading = false
      }
    },
    reset () {
      this.products = []
      this.nextCursor = null
      this.productsLoading = false
      this.loadingMore = false
      this.productsError = ''
      this.salesResult = { purchases: [], sales: [], failures: [] }
      this.salesWindow = '30d'
      this.salesLoading = false
      this.salesError = ''
    },
    productSalesTitle (group) {
      const match = (this.products || []).find(product => productKey(product) === group.key)
      return (match && match.title) || '@' + group.author + '/' + group.permlink
    },
    productUrl (product) {
      if (!product) return BLOG_APEX_URL
      const base = blogBaseUrl(product.author)
      return base
        ? base + '/shop/' + product.permlink
        : BLOG_APEX_URL + '/@' + product.author + '/' + product.permlink
    },
    editPath (product) {
      if (!product) return '/compose'
      return '/compose?edit=' + product.author + '/' + product.permlink
    },
    updatedOf (product) {
      if (!product) return ''
      return product.updated ||
        (product.post && (product.post.last_update || product.post.updated)) ||
        ''
    },
    recurrenceLabel (product) {
      return formatRecurrence(product && product.recurrenceHours) || 'unknown interval'
    },
    formatDate (value) {
      return formatOrderDate(value)
    },
    updateMeta () {
      setPageMeta({
        title: 'Seller dashboard — banksia.io',
        description: 'Manage Hive Open Market products and review recent sales.',
        url: '/seller',
        type: 'website',
        noindex: true
      })
    }
  }
}
</script>
