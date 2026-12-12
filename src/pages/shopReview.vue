<template>
  <q-page class="review-page">
    <div class="review-shell">
      <nav class="review-crumb" aria-label="Breadcrumb">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>Write a review</span>
      </nav>

      <header class="review-head">
        <p class="review-kicker">Hive Open Market</p>
        <h1 class="review-title">Write a review</h1>
        <p class="review-note">
          A review is a normal Hive reply to the product post, linked to the
          transaction that paid for it. Banksia queues the posting operation; your
          wallet still approves it.
        </p>
      </header>

      <div v-if="!signedIn" class="review-state">
        <h2>Sign in to review</h2>
        <p>Reviews are tied to the Hive account that made the purchase.</p>
        <q-btn unelevated no-caps color="primary" label="Sign in" @click="signIn" />
      </div>

      <div v-else-if="loading" class="review-state" role="status" aria-busy="true">
        <q-skeleton type="rect" height="26px" width="45%" />
        <q-skeleton type="rect" height="16px" class="q-mt-md" />
        <q-skeleton type="rect" height="16px" width="65%" class="q-mt-sm" />
      </div>

      <div v-else-if="error" class="review-state" role="alert">
        <h2>Review unavailable</h2>
        <p>{{ error }}</p>
        <div class="review-actions">
          <q-btn outline no-caps color="primary" label="Try again" @click="load" />
          <q-btn flat no-caps label="Your orders" to="/orders" />
        </div>
      </div>

      <template v-else-if="product">
        <q-card flat bordered class="review-card">
          <q-card-section>
            <p class="review-product-ref">Product</p>
            <h2 class="review-product-title">{{ product.title }}</h2>
            <p class="review-product-meta">
              Sold by <a :href="sellerUrl" target="_blank" rel="noopener noreferrer">@{{ product.author }}</a>
              <span aria-hidden="true">·</span>
              <span>{{ product.priceLabel }}</span>
            </p>
            <p v-if="purchase" class="review-paid">
              Purchase found:
              <a v-if="purchase.txid" :href="'/tx/' + purchase.txid">{{ purchase.amount }}</a>
              <a v-else-if="purchase.virtualId" :href="'/b/' + purchase.block">{{ purchase.amount }} (block {{ purchase.block }})</a>
              <span v-else>{{ purchase.amount }}</span>
              <template v-if="purchase.timestamp"> on {{ formatDate(purchase.timestamp) }}</template>
            </p>
          </q-card-section>
        </q-card>

        <q-card v-if="!purchase" flat bordered class="review-card review-card--warning">
          <q-card-section>
            <h2 class="review-product-title">No matching purchase found</h2>
            <p class="review-product-meta">
              This review needs a direct Hive transfer whose memo names this
              product and covers its price. If you paid from another account,
              sign in as that account.
            </p>
            <div class="review-actions">
              <q-btn flat no-caps label="Your orders" to="/orders" />
              <a :href="productUrl" class="review-link" target="_blank" rel="noopener noreferrer">View product</a>
            </div>
          </q-card-section>
        </q-card>

        <q-card v-else-if="alreadyReviewed" flat bordered class="review-card">
          <q-card-section>
            <h2 class="review-product-title">You already reviewed this purchase</h2>
            <p class="review-product-meta">
              One review is allowed per purchase transaction. You can edit the
              review later from your normal Hive client.
            </p>
            <a :href="productUrl" class="review-link" target="_blank" rel="noopener noreferrer">Back to product</a>
          </q-card-section>
        </q-card>

        <q-card v-else flat bordered class="review-card">
          <q-card-section>
            <h2 class="review-product-title">Your review</h2>
            <div class="review-rating" role="group" aria-label="Rating">
              <span class="review-rating__label">Rating</span>
              <q-rating
                v-model="form.rating"
                :max="5"
                size="28px"
                color="primary"
                icon="star_border"
                icon-selected="star"
                :aria-label="'Rating: ' + form.rating + ' out of 5'"
              />
              <span class="review-rating__value">{{ form.rating }} / 5</span>
            </div>
            <q-input
              v-model="form.body"
              type="textarea"
              outlined
              autogrow
              maxlength="2000"
              label="What was the experience like?"
              hint="Public chain data. Do not include addresses, keys or private information."
              aria-label="Review text"
            />
            <div class="review-actions">
              <q-btn
                unelevated
                no-caps
                color="primary"
                :label="queued ? 'Review queued' : 'Queue review'"
                :disable="!canSubmit"
                @click="submit"
              />
              <a :href="productUrl" class="review-link" target="_blank" rel="noopener noreferrer">View product</a>
            </div>
            <p v-if="queueError" class="review-error" role="alert">{{ queueError }}</p>
            <p v-if="queued" class="review-ok" role="status">
              Queued for wallet review — nothing has been posted yet. After you
              sign, the review appears as a reply on the product post.
              <q-btn
                flat
                no-caps
                color="primary"
                icon="schedule"
                label="Review in signing queue"
                @click="reviewQueue"
              />
            </p>
          </q-card-section>
        </q-card>
      </template>
    </div>
  </q-page>
</template>

<style scoped>
.review-page { background: var(--c-bg); }
.review-shell { max-width: 760px; margin: 0 auto; padding: 1.5rem 1rem 4rem; }
.review-crumb { display: flex; gap: 0.4rem; align-items: center; margin-bottom: 1rem; color: var(--c-text-muted); font-size: var(--fs-xs); }
.review-crumb a { color: var(--c-link); text-decoration: none; }
.review-kicker { margin: 0 0 0.35rem; color: var(--c-primary); font-size: var(--fs-2xs); font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; }
.review-head { margin-bottom: 1.25rem; }
.review-title { margin: 0; font-size: clamp(1.6rem, 3vw, 2rem); }
.review-note { margin: 0.45rem 0 0; color: var(--c-text-muted); font-size: var(--fs-sm); line-height: 1.6; }
.review-state { padding: 1.25rem; border: 1px dashed var(--c-border); border-radius: var(--radius-lg); background: var(--c-surface); }
.review-state h2 { margin: 0 0 0.4rem; font-size: var(--fs-lg); }
.review-state p { margin: 0 0 1rem; color: var(--c-text-muted); line-height: 1.6; }
.review-card { margin-bottom: 0.9rem; background: var(--c-surface); }
.review-card--warning { border-color: var(--c-warning); }
.review-product-ref { margin: 0 0 0.25rem; color: var(--c-text-faint); font-size: var(--fs-2xs); text-transform: uppercase; letter-spacing: 0.08em; }
.review-product-title { margin: 0; font-family: var(--font-display); font-size: var(--fs-lg); }
.review-product-meta { margin: 0.45rem 0 0; color: var(--c-text-muted); font-size: var(--fs-sm); line-height: 1.6; }
.review-product-meta a { color: var(--c-link); }
.review-paid { margin: 0.6rem 0 0; color: var(--c-positive); font-size: var(--fs-sm); }
.review-paid a { color: var(--c-link); }
.review-rating { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin: 0.75rem 0 1rem; }
.review-rating__label { color: var(--c-text-muted); font-size: var(--fs-sm); }
.review-rating__value { color: var(--c-text); font-size: var(--fs-sm); font-weight: 600; }
.review-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-top: 0.9rem; }
.review-link { color: var(--c-link); font-size: var(--fs-sm); }
.review-error { margin: 0.7rem 0 0; color: var(--c-negative); font-size: var(--fs-sm); }
.review-ok { margin: 0.7rem 0 0; color: var(--c-positive); font-size: var(--fs-sm); line-height: 1.6; }
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { openLogin } from 'src/utils/openLogin'
import { openSigningQueue } from 'src/utils/openSigningQueue'
import { fetchPostContent } from 'src/services/chain/chainData'
import { normalizeProduct } from 'src/services/hive/hiveMarket'
import { findCoveredProductPurchase, formatOrderDate, parseProductRef } from 'src/services/shop/shopOrders'
import { fetchAccountOrderHistory } from 'src/services/shop/shopHistory'
import {
  buildReviewOperation,
  hasReviewed,
  reviewFromPost
} from 'src/services/shop/shopReviews'
import { blogBaseUrl } from 'src/services/blog/blogHost'
import { useHiveStore } from 'src/stores/hive'

export default {
  name: 'ShopReviewPage',
  data () {
    return {
      product: null,
      purchase: null,
      reviews: [],
      loading: true,
      error: '',
      queued: false,
      queueError: '',
      form: { rating: 5, body: '' }
    }
  },
  computed: {
    username () {
      return this.$hiveStore?.user?.username || ''
    },
    signedIn () {
      return Boolean(this.username)
    },
    productRef () {
      return parseProductRef(this.$route.query.product)
    },
    productUrl () {
      if (!this.product) return 'https://banksia.io/orders'
      const base = blogBaseUrl(this.product.author)
      return base
        ? base + '/shop/' + this.product.permlink
        : 'https://banksia.io/@' + this.product.author + '/' + this.product.permlink
    },
    sellerUrl () {
      return this.product ? 'https://banksia.io/@' + encodeURIComponent(this.product.author) : 'https://banksia.io'
    },
    alreadyReviewed () {
      if (!this.purchase) return false
      return hasReviewed(this.reviews, {
        author: this.username,
        purchaseTx: this.purchaseKey
      })
    },
    purchaseKey () {
      if (!this.purchase) return ''
      return this.purchase.txid || this.purchase.virtualId || ''
    },
    canSubmit () {
      const rating = Math.trunc(Number(this.form.rating))
      return Boolean(
        this.purchase &&
        this.username &&
        !this.queued &&
        rating >= 1 && rating <= 5
      )
    }
  },
  watch: {
    username () {
      this.load()
    }
  },
  created () {
    this.updateMeta()
    this.load()
  },
  methods: {
    signIn () { openLogin() },
    reviewQueue () { openSigningQueue() },
    formatDate (value) { return formatOrderDate(value) },
    async load () {
      this.loading = true
      this.error = ''
      this.queued = false
      this.queueError = ''
      this.product = null
      this.purchase = null
      this.reviews = []

      const ref = this.productRef
      if (!ref) {
        this.loading = false
        this.error = 'The product reference is missing or invalid.'
        return
      }

      try {
        const post = await fetchPostContent(ref.author, ref.permlink, { force: true })
        const product = normalizeProduct(post)
        if (!product) {
          this.error = 'That post is not a Hive Open Market product.'
          return
        }
        this.product = product
        this.updateMeta()
        await Promise.all([this.loadPurchase(), this.loadReviews()])
      } catch (error) {
        this.error = error && error.message ? error.message : 'The product could not be loaded.'
      } finally {
        this.loading = false
      }
    },
    async loadPurchase () {
      if (!this.signedIn || !this.product) return
      const rows = await fetchAccountOrderHistory(this.username, { pages: 1, limit: 1000, force: true })
      const found = findCoveredProductPurchase(rows, this.username, this.product)
      this.purchase = found || null
    },
    async loadReviews () {
      if (!this.product || !this.$hive?.api?.callAsync) return
      try {
        const replies = await this.$hive.api.callAsync('condenser_api.get_content_replies', [
          this.product.author,
          this.product.permlink
        ])
        this.reviews = (Array.isArray(replies) ? replies : [])
          .map(reviewFromPost)
          .filter(review => review && review.product === this.product.author + '/' + this.product.permlink)
      } catch {
        this.reviews = []
      }
    },
    submit () {
      if (!this.canSubmit || !this.purchase) return
      const operation = buildReviewOperation({
        author: this.username,
        product: this.product,
        purchaseTx: this.purchaseKey,
        rating: this.form.rating,
        body: this.form.body
      })
      if (!operation) {
        this.queueError = 'The review could not be prepared. Check the rating and purchase transaction.'
        return
      }
      try {
        useHiveStore().addToQueue([this.username, 'posting', operation])
        this.queueError = ''
        this.queued = true
      } catch (error) {
        this.queueError = error && error.message ? error.message : 'The review could not be queued.'
      }
    },
    updateMeta () {
      setPageMeta({
        title: 'Write a shop review — banksia.io',
        description: 'Review a Hive Open Market product you bought.',
        url: '/review',
        type: 'website',
        noindex: true
      })
    }
  }
}
</script>
