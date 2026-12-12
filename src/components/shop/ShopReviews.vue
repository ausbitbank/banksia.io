<template>
  <section v-if="product" class="shop-reviews" aria-labelledby="shop-reviews-title">
    <header class="shop-reviews__head">
      <div>
        <h2 id="shop-reviews-title" class="shop-reviews__title">Reviews</h2>
        <p v-if="summary.count" class="shop-reviews__summary">
          <strong>{{ summary.average.toFixed(1) }}</strong> out of 5
          · {{ summary.count }} {{ summary.count === 1 ? 'review' : 'reviews' }}
          · {{ verifiedCount }} verified purchase{{ verifiedCount === 1 ? '' : 's' }}
        </p>
        <p v-else class="shop-reviews__summary">No reviews yet.</p>
      </div>
      <a v-if="writeUrl" :href="writeUrl" class="shop-reviews__write" target="_blank" rel="noopener noreferrer">
        Write a review
      </a>
    </header>

    <p v-if="loading" class="shop-reviews__state" role="status">Loading reviews…</p>
    <p v-else-if="error" class="shop-reviews__state" role="status">{{ error }}</p>
    <p v-else-if="!summary.count" class="shop-reviews__state">
      Reviews are public Hive replies linked to the buyer's payment transaction.
      <a v-if="!canReview" :href="writeUrl" target="_blank" rel="noopener noreferrer">Write one on Banksia</a>
    </p>

    <ul v-else class="shop-reviews__list">
      <li v-for="review in summary.reviews" :key="review.author + '/' + review.permlink" class="shop-review">
        <div class="shop-review__head">
          <a :href="accountUrl(review.author)" class="shop-review__author" target="_blank" rel="noopener noreferrer">@{{ review.author }}</a>
          <span class="shop-review__rating" role="img" :aria-label="review.rating + ' out of 5 stars'">
            {{ stars(review.rating) }}
          </span>
          <span v-if="review.verified" class="shop-review__verified">Verified purchase</span>
          <span v-else class="shop-review__unverified">Purchase link</span>
          <time v-if="review.created" :datetime="review.created" class="shop-review__date">{{ formatDate(review.created) }}</time>
        </div>
        <render v-if="review.body" :input="review.body" class="shop-review__body" />
        <a :href="transactionUrl(review.purchaseTx)" class="shop-review__tx" target="_blank" rel="noopener noreferrer">
          Verify payment
        </a>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.shop-reviews { margin: 1.5rem 0 0; padding: 1rem 1.1rem; border: 1px solid var(--c-border); border-radius: var(--skin-radius-card, 12px); background: var(--c-surface); }
.shop-reviews__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.shop-reviews__title { margin: 0; font-family: var(--font-display); font-size: var(--fs-base); }
.shop-reviews__summary { margin: 0.3rem 0 0; color: var(--c-text-muted); font-size: var(--fs-sm); }
.shop-reviews__write { color: var(--c-link); font-size: var(--fs-sm); }
.shop-reviews__state { margin: 0.8rem 0 0; color: var(--c-text-muted); font-size: var(--fs-sm); }
.shop-reviews__state a { color: var(--c-link); }
.shop-reviews__list { margin: 0.8rem 0 0; padding: 0; list-style: none; }
.shop-review { padding: 0.8rem 0; border-top: 1px solid var(--c-border); }
.shop-review:first-child { border-top: 0; }
.shop-review__head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; font-size: var(--fs-xs); }
.shop-review__author { color: var(--c-link); font-weight: 600; text-decoration: none; }
.shop-review__rating { color: var(--c-warning); letter-spacing: 0.05em; }
.shop-review__verified { padding: 0.1rem 0.45rem; border: 1px solid var(--c-positive); border-radius: 999px; color: var(--c-positive); font-size: var(--fs-2xs); }
.shop-review__unverified { color: var(--c-text-faint); font-size: var(--fs-2xs); }
.shop-review__date { color: var(--c-text-faint); }
.shop-review__body { margin: 0.4rem 0 0; color: var(--c-text); font-size: var(--fs-sm); line-height: 1.65; }
.shop-review__tx { display: inline-block; margin-top: 0.35rem; color: var(--c-text-muted); font-size: var(--fs-2xs); }
</style>

<script>
import { BLOG_APEX_URL } from 'src/config/blog'
import { fetchAccountOrderHistory } from 'src/services/shop/shopHistory'
import { aggregateReviews, reviewFromPost, verifyReviewPayment } from 'src/services/shop/shopReviews'
import { formatOrderDate } from 'src/services/shop/shopOrders'
import { useHiveStore } from 'src/stores/hive'
import Render from 'components/Render.vue'

const VERIFY_CONCURRENCY = 3

export default {
  name: 'ShopReviews',
  components: { Render },
  props: {
    product: { type: Object, default: null },
    purchaseTx: { type: String, default: '' }
  },
  data () {
    return {
      reviews: [],
      loading: false,
      error: ''
    }
  },
  computed: {
    username () {
      return useHiveStore().user.username || ''
    },
    productRef () {
      return this.product ? this.product.author + '/' + this.product.permlink : ''
    },
    writeUrl () {
      return this.productRef
        ? BLOG_APEX_URL + '/review?product=' + encodeURIComponent(this.productRef)
        : BLOG_APEX_URL + '/review'
    },
    canReview () {
      return Boolean(this.username && this.purchaseTx)
    },
    summary () {
      return aggregateReviews(this.reviews)
    },
    verifiedCount () {
      return this.reviews.filter(review => review.verified).length
    }
  },
  watch: {
    productRef: 'load',
    purchaseTx: 'load'
  },
  mounted () {
    this.load()
  },
  methods: {
    accountUrl (author) {
      return BLOG_APEX_URL + '/@' + encodeURIComponent(author)
    },
    transactionUrl (purchaseTx) {
      const text = String(purchaseTx || '')
      if (text.includes(':')) {
        const block = text.split(':')[0]
        return BLOG_APEX_URL + '/b/' + encodeURIComponent(block)
      }
      return BLOG_APEX_URL + '/tx/' + encodeURIComponent(text)
    },
    formatDate (value) {
      return formatOrderDate(value)
    },
    stars (rating) {
      const score = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)))
      return '★★★★★'.slice(0, score) + '☆☆☆☆☆'.slice(0, 5 - score)
    },
    async load () {
      this.reviews = []
      this.error = ''
      if (!this.product || !this.$hive?.api?.callAsync) return
      this.loading = true
      try {
        const replies = await this.$hive.api.callAsync('condenser_api.get_content_replies', [
          this.product.author,
          this.product.permlink
        ])
        const reviews = (Array.isArray(replies) ? replies : [])
          .map(reviewFromPost)
          .filter(review => review && review.product === this.productRef)
          .slice(0, 8)
        this.reviews = await this.verify(reviews)
      } catch {
        this.error = 'Reviews could not be loaded right now.'
      } finally {
        this.loading = false
      }
    },
    async verify (reviews) {
      const out = reviews.map(review => ({ ...review, verified: false }))
      let cursor = 0
      const worker = async () => {
        while (cursor < out.length) {
          const index = cursor++
          const review = out[index]
          try {
            const rows = await fetchAccountOrderHistory(review.author, { pages: 1, limit: 1000 })
            review.verified = verifyReviewPayment(review, rows, review.author).verified
          } catch {
            review.verified = false
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(VERIFY_CONCURRENCY, out.length) }, () => worker()))
      return out
    }
  }
}
</script>
