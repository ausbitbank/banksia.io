<template>
  <q-page class="checkout-page">
    <div class="checkout-shell">
      <nav class="checkout-crumb" aria-label="Breadcrumb">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <router-link to="/cart">Cart</router-link>
        <span aria-hidden="true">/</span>
        <span>Checkout</span>
      </nav>

      <header class="checkout-head">
        <h1 class="checkout-title">Checkout</h1>
        <p class="checkout-note">
          Every product and price is read again from Hive before you pay. Your cart
          link selects the products; it cannot change a price, seller or memo.
        </p>
      </header>

      <div role="status" v-if="loading" aria-busy="true" aria-label="Loading checkout">
        <q-card v-for="n in 3" :key="n" flat bordered class="checkout-card">
          <q-card-section>
            <q-skeleton type="rect" height="22px" width="45%" />
            <q-skeleton type="rect" height="14px" class="q-mt-md" />
            <q-skeleton type="rect" height="14px" width="60%" class="q-mt-sm" />
          </q-card-section>
        </q-card>
      </div>

      <div v-else-if="error" class="checkout-state" role="alert">
        <h2>Checkout unavailable</h2>
        <p>{{ error }}</p>
        <div class="checkout-state__actions">
          <q-btn outline no-caps color="primary" label="Try again" @click="load" />
          <q-btn flat no-caps label="Back to cart" to="/cart" />
          <q-btn flat no-caps label="Your orders" to="/orders" />
        </div>
      </div>

      <div v-else-if="!items.length" class="checkout-state">
        <h2>Nothing to check out</h2>
        <p>Add a Hive Open Market product to your cart first.</p>
        <div class="checkout-state__actions">
          <q-btn outline no-caps color="primary" label="Back to cart" to="/cart" />
          <q-btn flat no-caps label="Browse blogs" to="/blogs" />
          <q-btn flat no-caps label="Your orders" to="/orders" />
        </div>
      </div>

      <template v-else>
        <q-banner rounded class="checkout-banner checkout-banner--warning">
          <template #avatar><q-icon name="warning" /></template>
          Each line is a direct Hive transfer to its seller. Banksia takes no
          platform fee and holds no funds, and there is no escrow or buyer
          protection. Review every amount and memo in your wallet before
          approving the active-key operation.
        </q-banner>

        <q-banner v-if="!signedIn" rounded class="checkout-banner">
          <template #avatar><q-icon name="login" /></template>
          <div class="checkout-banner__body">
            <span>Sign in with your Hive account to queue these payments.</span>
            <q-btn unelevated no-caps color="primary" label="Sign in" @click="signIn" />
          </div>
        </q-banner>

        <q-banner v-if="problems.length" rounded class="checkout-banner checkout-banner--warning">
          <template #avatar><q-icon name="error_outline" /></template>
          <div class="checkout-banner__body">
            <ul class="checkout-errors">
              <li v-for="message in problems" :key="message">{{ message }}</li>
            </ul>
            <q-btn
              v-if="removable.length"
              outline
              no-caps
              color="primary"
              :label="removeLabel"
              @click="removeUnavailable"
            />
          </div>
        </q-banner>

        <q-banner v-if="queueError" rounded class="checkout-banner checkout-banner--warning" role="alert">
          <template #avatar><q-icon name="error_outline" /></template>
          {{ queueError }}
        </q-banner>

        <q-banner v-if="queued" rounded class="checkout-banner checkout-banner--ok" role="status">
          <template #avatar><q-icon name="check_circle" /></template>
          <div class="checkout-banner__body">
            <span>
              {{ queued }} {{ queued === 1 ? 'payment' : 'payments' }} queued, not sent.
            </span>
            <div class="checkout-banner__actions">
              <q-btn
                outline
                no-caps
                color="primary"
                icon="schedule"
                label="Review in signing queue"
                @click="reviewQueue"
              />
              <q-btn flat no-caps label="Your orders" to="/orders" />
            </div>
          </div>
        </q-banner>

        <section
          v-for="line in lines"
          :key="line.key"
          class="checkout-line"
          :aria-labelledby="'checkout-line-' + line.key"
        >
          <q-card flat bordered class="checkout-card">
            <q-card-section>
              <div class="checkout-line__head">
                <div>
                  <p class="checkout-kicker">
                    Sold by
                    <router-link :to="'/@' + line.product.author">@{{ line.product.author }}</router-link>
                    <span v-if="line.seller" class="checkout-seller">
                      <template v-if="line.seller.ageLabel"> · on Hive {{ line.seller.ageLabel }}</template>
                      <template v-if="line.seller.reputationLabel"> · reputation {{ line.seller.reputationLabel }}</template>
                    </span>
                  </p>
                  <h2 :id="'checkout-line-' + line.key" class="checkout-line__title">
                    {{ line.product.title }}
                  </h2>
                  <p class="checkout-line__meta">
                    <span :class="'checkout-status checkout-status--' + line.product.status">
                      {{ line.product.statusLabel }}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{{ line.product.priceLabel }} each · quantity {{ line.quantity }}</span>
                  </p>
                </div>
                <p class="checkout-line__amount">{{ line.totalLabel }}</p>
              </div>

              <div class="checkout-line__details">
                <p class="checkout-detail">
                  <span class="checkout-detail__label">Memo</span>
                  <code>{{ line.memo }}</code>
                </p>
                <p class="checkout-detail">
                  <span class="checkout-detail__label">Operation</span>
                  <code>{{ line.operation ? line.operation[0] : 'unavailable' }}</code>
                </p>
                <p v-if="line.product.subscription" class="checkout-detail">
                  <span class="checkout-detail__label">Recurrence</span>
                  <span>
                    Every {{ line.recurrenceHours }} hours ×
                    {{ line.executions }} {{ line.executions === 1 ? 'payment' : 'payments' }}
                    = {{ line.commitmentLabel }} total
                  </span>
                </p>
              </div>

              <div v-if="line.product.subscription" class="checkout-executions">
                <q-select
                  :model-value="line.executions"
                  :options="executionOptionsFor(line)"
                  :label="'Payments for ' + line.product.title"
                  :aria-label="'Number of recurring payments for ' + line.product.title"
                  outlined
                  dense
                  class="checkout-executions__input"
                  @update:model-value="setExecutions(line, $event)"
                />
                <p class="checkout-line__meta">
                  Subscriptions are limited to one per line. Choosing fewer payments
                  sends a shorter recurrent transfer.
                </p>
                <p class="checkout-line__meta">
                  The first recurring payment executes immediately; Hive requires at
                  least 2 payments and a total lifetime of at most 730 days.
                </p>
              </div>

              <p class="checkout-op-label">Exact operation queued</p>
              <pre class="checkout-op">{{ operationJson(line) }}</pre>
            </q-card-section>
          </q-card>
        </section>

        <div class="checkout-footer">
          <div class="checkout-totals">
            <p class="checkout-totals__label">Per-payment subtotal</p>
            <p v-for="total in totals" :key="total.ticker" class="checkout-totals__value">
              {{ total.label }}
            </p>
            <p v-if="totals.length > 1" class="checkout-muted">
              Currencies are listed separately and are never added together.
            </p>
            <p class="checkout-muted">
              One operation per item. There is no combined payment and HOM memos
              stay per product.
            </p>
          </div>

          <div class="checkout-action">
            <q-banner rounded class="checkout-banner checkout-banner--warning checkout-banner--compact">
              <template #avatar><q-icon name="warning" /></template>
              No escrow, no buyer protection. The queue is not a broadcast.
            </q-banner>

            <q-btn
              unelevated
              no-caps
              color="primary"
              :label="queueLabel"
              :disable="!canQueue"
              @click="queuePayments"
            />

            <p v-if="!canQueue && disabledReason" class="checkout-muted">
              {{ disabledReason }}
            </p>

            <p class="checkout-muted">
              After queueing, review each transfer in the signing queue and approve it
              with your active key. <router-link to="/cart">Back to cart</router-link>
            </p>
            <q-btn
              v-if="queued"
              outline
              no-caps
              color="primary"
              icon="schedule"
              label="Review in signing queue"
              @click="reviewQueue"
            />
          </div>
        </div>
      </template>
    </div>
  </q-page>
</template>

<style scoped>
.checkout-page {
  background: var(--c-bg);
}

.checkout-shell {
  max-width: 860px;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
}

.checkout-crumb {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin-bottom: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.checkout-crumb a {
  color: var(--c-link);
  text-decoration: none;
}

.checkout-head {
  margin-bottom: 1.25rem;
}

.checkout-title {
  margin: 0;
  font-size: clamp(1.6rem, 3vw, 2rem);
}

.checkout-note {
  margin: 0.45rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.checkout-state {
  padding: 1.25rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: var(--c-surface);
}

.checkout-state h2 {
  margin: 0 0 0.4rem;
  font-size: var(--fs-lg);
}

.checkout-state p {
  margin: 0 0 1rem;
  color: var(--c-text-muted);
  line-height: 1.6;
}

.checkout-state__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.checkout-banner {
  margin-bottom: 0.9rem;
  background: var(--c-surface-2);
  color: var(--c-text);
  border: 1px solid var(--c-border);
  font-size: var(--fs-sm);
}

.checkout-banner__body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem 1rem;
  flex-wrap: wrap;
}

.checkout-banner__actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.checkout-banner--warning {
  border-color: var(--c-warning);
}

.checkout-banner--ok {
  border-color: var(--c-positive);
}

.checkout-banner--compact {
  margin-bottom: 0.6rem;
}

.checkout-errors {
  margin: 0;
  padding-left: 1.1rem;
}

.checkout-line {
  margin-bottom: 0.75rem;
}

.checkout-card {
  background: var(--c-surface);
  border-color: var(--c-border);
}

.checkout-line__head {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
  justify-content: space-between;
}

.checkout-kicker {
  margin: 0 0 0.25rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.checkout-kicker a {
  color: var(--c-link);
  text-decoration: underline;
  text-underline-offset: 0.15em;
}

.checkout-seller {
  color: var(--c-text-muted);
  font-weight: 500;
  letter-spacing: 0;
  text-transform: none;
}

.checkout-line__title {
  margin: 0;
  font-size: var(--fs-md);
  line-height: 1.3;
}

.checkout-line__meta {
  margin: 0.3rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.checkout-line__meta > span + span {
  margin-left: 0.3rem;
}

.checkout-status--1 { color: var(--c-positive); }
.checkout-status--2 { color: var(--c-text-muted); }
.checkout-status--3 { color: var(--c-warning); }

.checkout-line__amount {
  margin: 0;
  font-size: var(--fs-md);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.checkout-line__details {
  margin-top: 0.7rem;
  padding-top: 0.7rem;
  border-top: 1px solid var(--c-border-subtle);
}

.checkout-detail {
  margin: 0.3rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.checkout-detail__label {
  display: inline-block;
  min-width: 5.5rem;
  color: var(--c-text-muted);
  font-weight: 600;
}

.checkout-detail code {
  padding: 0.05rem 0.25rem;
  border-radius: 4px;
  background: var(--c-surface-2);
  color: var(--c-text);
}

.checkout-executions {
  margin-top: 0.75rem;
}

.checkout-executions__input {
  max-width: 18rem;
}

.checkout-op-label {
  margin: 0.9rem 0 0.3rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.checkout-op {
  margin: 0;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
  color: var(--c-text);
  font-size: var(--fs-2xs);
  line-height: 1.5;
  overflow-x: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.checkout-footer {
  display: flex;
  gap: 1.25rem;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  margin-top: 1.25rem;
  padding: 1rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: var(--c-surface);
}

.checkout-totals__label {
  margin: 0 0 0.3rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.checkout-totals__value {
  margin: 0;
  font-size: var(--fs-md);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.checkout-muted {
  margin: 0.4rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.checkout-muted a {
  color: var(--c-link);
}

.checkout-action {
  min-width: 17rem;
  max-width: 26rem;
}

@media (max-width: 699px) {
  .checkout-line__head {
    flex-direction: column;
    gap: 0.4rem;
  }

  .checkout-action {
    min-width: 100%;
  }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { openLogin } from 'src/utils/openLogin'
import { openSigningQueue } from 'src/utils/openSigningQueue'
import { fetchAccounts, fetchPostContent } from 'src/services/chain/chainData'
import { normalizeProduct } from 'src/services/hive/hiveMarket'
import { parseProductMetadata } from 'src/services/hive/hiveMarket'
import { formatCommitment } from 'src/services/shop/shopFormat'
import { buildSellerTrust } from 'src/services/shop/shopSeller'
import {
  clampExecutions,
  maxSubscriptionExecutions,
  parseCheckoutItems,
  serializeCheckoutItems,
  subscriptionExecutionOptions,
  totalsByTicker,
  validateCheckout
} from 'src/services/shop/shopCart'
import { useCartStore } from 'src/stores/cart'

export default {
  name: 'CheckoutPage',
  data () {
    return {
      items: [],
      products: [],
      loading: true,
      error: '',
      queued: 0,
      queueError: '',
      executions: {},
      sellers: {}
    }
  },
  computed: {
    username () {
      return this.$hiveStore.user.username || ''
    },
    signedIn () {
      return Boolean(this.username)
    },
    checkout () {
      return validateCheckout(this.products, this.items, this.username, {
        executionsByKey: this.executions
      })
    },
    lines () {
      return this.checkout.lines.map(line => {
        const commitmentLabel = line.subscription
          ? formatCommitment(line.product.price, line.executions, line.product.ticker)
          : line.totalLabel
        return {
          ...line,
          seller: this.sellers[line.product.author] || null,
          commitmentLabel
        }
      })
    },
    totals () {
      return totalsByTicker(this.lines)
    },
    problems () {
      return this.checkout.errors.filter(message =>
        this.signedIn || !/^Sign in/.test(message)
      )
    },
    removable () {
      return this.checkout.invalid.filter(entry => entry.key)
    },
    removeLabel () {
      const count = this.removable.length
      return count === 1
        ? 'Remove 1 unavailable item'
        : 'Remove ' + count + ' unavailable items'
    },
    canQueue () {
      return Boolean(this.signedIn && this.checkout.ok && this.lines.length && !this.queued)
    },
    queueLabel () {
      if (this.queued) return 'Payments queued'
      const count = this.lines.length
      return count === 1 ? 'Queue 1 payment' : 'Queue ' + count + ' payments'
    },
    disabledReason () {
      if (this.queued) return 'Payments are already queued for signing.'
      if (!this.signedIn) return 'Sign in above to queue payments.'
      if (!this.checkout.ok) return 'Resolve the issues above before queueing.'
      if (!this.lines.length) return 'There are no payable items.'
      return ''
    }
  },
  created () {
    this.load()
    this.updateMeta()
  },
  methods: {
    signIn () {
      openLogin()
    },
    reviewQueue () {
      openSigningQueue()
    },
    async load () {
      this.loading = true
      this.error = ''
      this.queueError = ''
      this.queued = 0
      this.executions = {}
      this.sellers = {}

      // A direct visit to /checkout uses the local cart. An explicit `items`
      // query still wins, so a blog-host cart handoff is never overwritten by
      // whatever happens to be stored on the apex origin.
      const hasQueryItems = Object.prototype.hasOwnProperty.call(this.$route.query, 'items')
      const items = hasQueryItems
        ? parseCheckoutItems(this.$route.query.items)
        : parseCheckoutItems(useCartStore().items)
      this.items = items
      this.products = []

      if (!items.length) {
        this.loading = false
        return
      }

      try {
        const results = await Promise.allSettled(items.map(item =>
          fetchPostContent(item.author, item.permlink, { force: true })
        ))
        const products = []
        for (const result of results) {
          if (result.status !== 'fulfilled') continue
          const product = normalizeProduct(result.value) ||
            parseProductMetadata(result.value)
          if (product) products.push(product)
        }
        this.products = products
        // Size each plan from its own recurrence. A yearly plan cannot be
        // queued with the global 12-payment default, so never use that here.
        const executions = {}
        for (const product of products) {
          if (!product.subscription) continue
          executions[product.author + '/' + product.permlink] =
            maxSubscriptionExecutions(product.recurrenceHours)
        }
        this.executions = executions
        if (products.length === 0) {
          this.error = 'None of the products in this checkout could be loaded from Hive.'
        } else {
          this.loadSellers(products).catch(() => {})
        }
      } catch (error) {
        this.error = error && error.message ? error.message : 'The checkout could not be loaded.'
      } finally {
        this.loading = false
      }
    },
    /**
     * Load optional seller context after the products are known. A failed
     * account read must never block or fail checkout.
     */
    async loadSellers (products) {
      const list = Array.isArray(products) ? products : []
      const byAuthor = new Map()
      for (const product of list) {
        const name = String(product && product.author || '').trim().toLowerCase()
        if (name && !byAuthor.has(name)) byAuthor.set(name, product)
      }
      const names = [...byAuthor.keys()]
      if (!names.length) return
      const sellers = {}
      try {
        const accounts = await fetchAccounts(names)
        for (const account of Array.isArray(accounts) ? accounts : []) {
          const name = String(account && account.name || '').trim().toLowerCase()
          if (!name) continue
          const trust = buildSellerTrust(account, { product: byAuthor.get(name) || null })
          if (trust) sellers[name] = trust
        }
      } catch {
        // Seller context is supplementary; checkout still works without it.
        return
      }
      this.sellers = sellers
    },
    executionOptionsFor (line) {
      return subscriptionExecutionOptions(line && line.recurrenceHours)
    },
    setExecutions (line, value) {
      this.executions = {
        ...this.executions,
        [line.key]: clampExecutions(Number(value), line.recurrenceHours)
      }
    },
    removeUnavailable () {
      const keys = new Set(this.removable.map(entry => entry.key))
      if (!keys.size) return
      const cart = useCartStore()
      for (const key of keys) cart.remove(key)
      this.items = this.items.filter(item => !keys.has(item.author + '/' + item.permlink))
      const serialized = serializeCheckoutItems(this.items)
      this.$router.replace({
        path: '/checkout',
        query: serialized ? { items: serialized } : {}
      }).catch(() => {})
      this.queued = 0
      this.queueError = ''
      if (!this.items.length) this.products = []
    },
    operationJson (line) {
      return line.operation ? JSON.stringify(line.operation, null, 2) : ''
    },
    queuePayments () {
      if (!this.canQueue) return
      const user = this.username
      const lines = this.lines
      // `validateCheckout` already built the exact operation for each line,
      // including the chosen execution count and namespaced entitlement memo.
      const operations = lines.map(line => line.operation)
      if (operations.some(operation => !operation)) {
        this.queueError = 'One product could not be prepared for payment. Reload and try again.'
        return
      }

      try {
        for (const operation of operations) {
          this.$hiveStore.addToQueue([user, 'active', operation])
        }
        this.queueError = ''
        this.queued = operations.length
        // The queue now owns these payments. Drop them from the local cart and
        // the URL so a refresh cannot queue the same lines a second time.
        const cart = useCartStore()
        for (const line of lines) cart.remove(line.key)
        const navigation = this.$router.replace({ path: '/checkout' })
        if (navigation && typeof navigation.catch === 'function') navigation.catch(() => {})
        this.$q.notify({
          message: operations.length + (operations.length === 1 ? ' payment' : ' payments') + ' queued. Nothing has been sent yet.',
          color: 'primary',
          icon: 'schedule',
          timeout: 5000
        })
      } catch (error) {
        this.queueError = error && error.message
          ? error.message
          : 'The payments could not be queued.'
      }
    },
    updateMeta () {
      setPageMeta({
        title: 'Checkout — banksia.io',
        description: 'Review Hive Open Market products and queue direct Hive payments.',
        url: '/checkout',
        type: 'website',
        noindex: true
      })
    }
  }
}
</script>
