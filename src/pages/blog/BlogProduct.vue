<template>
  <div class="product-page">
    <p class="product-kicker"><router-link to="/shop">← {{ shopTitle }}</router-link></p>

    <div v-if="loading" class="product-state" role="status" aria-busy="true">
      <div class="product-state__line product-state__line--title"></div>
      <div class="product-state__line"></div>
      <div class="product-state__line product-state__line--short"></div>
    </div>

    <div v-else-if="error" class="product-state" role="alert">
      <h1 class="product-state__title">{{ $t('blogProduct.unavailableTitle') }}</h1>
      <p>{{ error }}</p>
      <q-btn outline no-caps color="primary" :label="$t('common.retry')" @click="load" />
      <router-link to="/shop" class="product-state__link">{{ $t('blogProduct.backToShop') }}</router-link>
    </div>

    <div v-else-if="notFound" class="product-state" role="alert">
      <h1 class="product-state__title">{{ $t('blogProduct.notFoundTitle') }}</h1>
      <p>
        {{ $t('blogProduct.notFoundBody') }} <code>/shop/&lt;permlink&gt;</code>.
      </p>
      <router-link to="/shop" class="product-state__link">{{ $t('blogProduct.backToShop') }}</router-link>
    </div>

    <article v-else-if="product" class="product">
      <div class="product-gallery">
        <figure
          ref="galleryMain"
          class="product-gallery__main"
          tabindex="-1"
          :aria-label="$t('blogProduct.imageAria', { title: product.title })"
        >
          <blog-image
            v-if="activeImageUrl"
            :src="activeImageUrl"
            :alt="product.title"
            :resize-width="1000"
            :resize-widths="[480, 800, 1200]"
            sizes="(max-width: 900px) 100vw, 560px"
            priority
          />
          <span v-else class="product-gallery__placeholder" aria-hidden="true">{{ product.title.slice(0, 1) }}</span>
        </figure>

        <ul
          v-if="images.length > 1"
          ref="thumbnails"
          class="product-gallery__thumbs"
          :aria-label="$t('blogProduct.imagesAria')"
          @keydown="onGalleryKey"
        >
          <li v-for="(image, index) in images" :key="image">
            <button
              type="button"
              class="product-gallery__thumb"
              :class="{ 'product-gallery__thumb--active': index === activeImage }"
              :aria-pressed="index === activeImage"
              :aria-label="$t('blogProduct.showImageAria', { index: index + 1, count: images.length })"
              @click="activeImage = index"
            >
              <blog-image :src="image" alt="" :resize-width="160" />
            </button>
          </li>
        </ul>
        <p v-if="images.length > 1" class="product-gallery__hint">
          {{ $t('blogProduct.galleryHint') }}
        </p>
      </div>

      <header class="product-head">
        <p class="product-price">{{ product.priceLabel }}</p>
        <div class="product-title-row">
          <h1 class="product-title">{{ product.title }}</h1>
          <share-menu
            :title="product.title"
            :text="product.body ? product.body.slice(0, 140) : ''"
          />
        </div>

        <p class="product-meta">
          <span :class="'product-status product-status--' + product.status">{{ product.statusLabel }}</span>
          <template v-if="product.subscription">
            <span aria-hidden="true">·</span>
            <span>{{ $t('blogProduct.recurring', { recurrence: recurrenceLabel(product) }) }}</span>
          </template>
          <template v-if="dateLabel">
            <span aria-hidden="true">·</span>
            <time :datetime="product.created">{{ dateLabel }}</time>
          </template>
          <template v-if="membership">
            <span aria-hidden="true">·</span>
            <span class="product-membership-badge">{{ $t('subscribePage.membership') }}</span>
          </template>
        </p>

        <p class="product-seller">
          {{ $t('blogProduct.soldBy') }}
          <router-link v-if="isOwner" to="/">@{{ product.author }}</router-link>
          <a v-else :href="sellerUrl" target="_blank" rel="noopener noreferrer">@{{ product.author }}</a>
        </p>

        <p v-if="seller && seller.edited" class="product-edited">
          {{ $t('blogProduct.sellerEdited', { date: seller.lastUpdateLabel }) }}
        </p>

        <p v-if="purchased" class="product-badge" :title="$t('blogProduct.boughtTitle')">
          {{ $t('blogProduct.boughtBadge') }}
        </p>
        <p v-else-if="underpaid" class="product-badge-note">
          {{ $t('blogProduct.underpaidNote') }}
        </p>

        <ul v-if="product.tags && product.tags.length" class="product-tags" :aria-label="$t('blogProduct.tagsAria')">
          <li v-for="tag in product.tags" :key="tag">#{{ tag }}</li>
        </ul>
      </header>

      <div class="product-actions">
        <a
          v-if="purchasable"
          :href="ctaUrl"
          class="product-buy"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ ctaLabel }}
        </a>

        <div v-if="purchasable && !membership" class="product-cart">
          <template v-if="!product.subscription">
            <label class="product-cart__label" for="product-quantity">{{ $t('tokenPage.quantity') }}</label>
            <input
              id="product-quantity"
              v-model.number="quantity"
              class="product-cart__input"
              type="number"
              min="1"
              max="99"
              inputmode="numeric"
            />
          </template>
          <q-btn unelevated no-caps color="primary" :label="$t('blogProduct.addToCart')" @click="addToCart" />
          <span v-if="product.subscription" class="product-cart__note">
            {{ $t('blogProduct.subscriptionNote') }}
          </span>
          <p v-if="cartMessage" class="product-cart__message" role="status">
            {{ cartMessage }}
            <a :href="cartUrl" class="product-cart__link">{{ $t('blogProduct.viewCart') }}</a>
          </p>
        </div>

        <p v-else class="product-unavailable" role="note">
          {{ $t('blogProduct.paymentDisabled') }}
          {{ unavailableReason }}
        </p>
      </div>

      <aside v-if="seller" class="product-seller-card" aria-labelledby="product-seller-title">
        <div class="product-seller-card__head">
          <img :src="sellerAvatar" alt="" class="product-seller-card__avatar" width="40" height="40" loading="lazy" />
          <div>
            <h2 id="product-seller-title" class="product-seller-card__title">{{ $t('blogProduct.aboutSeller', { author: product.author }) }}</h2>
            <p class="product-seller-card__note">{{ $t('blogProduct.sellerNote') }}</p>
          </div>
        </div>
        <dl class="product-seller-card__facts">
          <div v-if="seller.joinedLabel">
            <dt>{{ $t('blogProduct.onHive') }}</dt>
            <dd>{{ seller.joinedLabel }}<template v-if="seller.ageLabel"> · {{ seller.ageLabel }}</template></dd>
          </div>
          <div v-if="seller.reputationLabel">
            <dt>{{ $t('widgetAccountWatchlist.reputation') }}</dt>
            <dd>{{ seller.reputationLabel }}</dd>
          </div>
          <div v-if="seller.postCount !== null">
            <dt>{{ $t('searchPage.posts') }}</dt>
            <dd>{{ seller.postCount }}</dd>
          </div>
        </dl>
        <a :href="sellerProfileUrl" class="product-seller-card__link" target="_blank" rel="noopener noreferrer">
          {{ $t('blogProduct.viewOnBanksia', { author: product.author }) }}
        </a>
      </aside>

      <div v-if="signedInOwner" class="product-owner">
        <a :href="ownerEditUrl" class="product-owner__link" target="_blank" rel="noopener noreferrer">{{ $t('blogProduct.editProduct') }}</a>
        <a href="https://banksia.io/seller" class="product-owner__link" target="_blank" rel="noopener noreferrer">{{ $t('blogProduct.manageShop') }}</a>
      </div>

      <shop-reviews :product="product" :purchase-tx="reviewPurchaseTx" />

      <section v-if="membership" class="product-membership" :aria-label="$t('blogProduct.membershipDetailsAria')">
        <h2 class="product-description__title">{{ $t('subscribePage.membership') }}</h2>
        <p class="product-membership__note">
          {{ $t('blogProduct.membershipBody', { author: product.author }) }}
        </p>
        <ul v-if="membership.benefits.length" class="product-membership__list">
          <li v-for="benefit in membership.benefits" :key="benefit">{{ benefit }}</li>
        </ul>
        <p class="product-membership__note">
          {{ $t('blogProduct.billing', { price: product.priceLabel, recurrence: recurrencePhrase }) }}
          {{ $t('blogProduct.billingAfter') }}
          <a href="https://banksia.io/subscriptions">{{ $t('subscribePage.localKeyNoteLink') }}</a>{{ $t('blogProduct.billingAfterLink') }}
        </p>
      </section>

      <section class="product-description" :aria-label="$t('blogProduct.descriptionAria')">
        <h2 class="product-description__title">{{ $t('blogSettings.description') }}</h2>
        <render v-if="product.body" :input="product.body" class="postbody product-body" />
        <p v-else class="product-body product-body--empty">{{ $t('blogProduct.descriptionEmpty') }}</p>
      </section>

      <p class="product-warning">
        {{ $t('blogProduct.warningLead') }}
        <a href="https://banksia.io/orders">{{ $t('blogProduct.yourOrders') }}</a>.
      </p>
    </article>
  </div>
</template>

<style scoped>
.product-page {
  max-width: 860px;
}

.product-kicker {
  margin: 0 0 0.9rem;
  font-size: var(--fs-xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.product-kicker a {
  color: var(--c-text-muted);
  text-decoration: none;
}

.product-kicker a:hover {
  color: var(--c-link);
}

.product-gallery {
  margin-bottom: 1.5rem;
}

.product-gallery__main {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 220px;
  max-height: 480px;
  margin: 0;
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  background: var(--c-surface-2);
}

.product-gallery__main:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 2px;
}

.product-gallery__main img {
  display: block;
  width: 100%;
  max-height: 480px;
  object-fit: contain;
}

.product-gallery__placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 220px;
  color: var(--c-text-faint);
  font-family: var(--font-display);
  font-size: 4rem;
}

.product-gallery__thumbs {
  display: flex;
  gap: 0.5rem;
  margin: 0.7rem 0 0;
  padding: 0 0 0.2rem;
  overflow-x: auto;
  list-style: none;
}

.product-gallery__thumb {
  display: block;
  width: 72px;
  height: 72px;
  padding: 0;
  overflow: hidden;
  border: 2px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
  cursor: pointer;
}

.product-gallery__thumb--active {
  border-color: var(--c-primary);
}

.product-gallery__thumb:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 2px;
}

.product-gallery__thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.product-gallery__hint {
  margin: 0.45rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.product-head {
  margin-bottom: 1.25rem;
}

.product-price {
  margin: 0 0 0.35rem;
  color: var(--c-primary);
  font-size: var(--fs-base);
  font-weight: 700;
  letter-spacing: 0.03em;
}

.product-title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.product-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.65rem, 4vw, 2.4rem);
  line-height: 1.15;
}

.product-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin: 0.6rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.product-status--1 { color: var(--c-positive); }
.product-status--2 { color: var(--c-text-muted); }
.product-status--3 { color: var(--c-warning); }

.product-seller {
  margin: 0.5rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.product-seller a {
  color: var(--c-link);
}

.product-badge {
  display: inline-block;
  margin: 0.7rem 0 0;
  padding: 0.25rem 0.6rem;
  border: 1px solid var(--c-positive);
  border-radius: 999px;
  color: var(--c-positive);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.product-badge-note {
  display: inline-block;
  margin: 0.7rem 0 0;
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.product-owner {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin: 1rem 0 0;
  padding: 0.6rem 0.85rem;
  border: 1px solid var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  background: var(--c-surface-2);
}

.product-owner__link {
  color: var(--c-link);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.product-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.7rem 0 0;
  padding: 0;
  list-style: none;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.product-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.9rem;
  padding: 0.9rem 0;
  border-top: 1px solid var(--c-border);
  border-bottom: 1px solid var(--c-border);
}

.product-buy {
  display: inline-flex;
  align-items: center;
  padding: 0.55rem 1rem;
  border-radius: 999px;
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-size: var(--fs-sm);
  font-weight: 700;
  text-decoration: none;
}

.product-buy:hover {
  filter: brightness(1.06);
}

.product-cart {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.product-cart__label {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.product-cart__input {
  width: 4.5rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-surface);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-sm);
}

.product-cart__input:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 1px;
}

.product-cart__note {
  flex-basis: 100%;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.product-cart__message {
  flex-basis: 100%;
  margin: 0;
  color: var(--c-positive);
  font-size: var(--fs-xs);
}

.product-cart__link {
  margin-left: 0.35rem;
  color: var(--c-link);
}

.product-unavailable {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.product-edited {
  margin: 0.35rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.product-seller-card {
  margin: 1.5rem 0 0;
  padding: 1rem 1.1rem;
  border: 1px solid var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  background: var(--c-surface);
}

.product-seller-card__head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.product-seller-card__avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
  flex: none;
}

.product-seller-card__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-base);
}

.product-seller-card__note {
  margin: 0.2rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.product-seller-card__facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem 1.5rem;
  margin: 0.85rem 0 0;
}

.product-seller-card__facts dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.product-seller-card__facts dd {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.product-seller-card__link {
  display: inline-block;
  margin-top: 0.75rem;
  color: var(--c-link);
  font-size: var(--fs-xs);
}

.product-membership {
  margin: 1.5rem 0 0;
  padding: 1rem 1.1rem;
  border: 1px solid var(--c-primary);
  border-radius: var(--skin-radius-card, 12px);
  background: var(--c-surface);
}

.product-membership__note {
  margin: 0.35rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.product-membership__note a {
  color: var(--c-link);
}

.product-membership__list {
  margin: 0.6rem 0 0;
  padding-left: 1.1rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.product-membership-badge {
  color: var(--c-primary);
  font-weight: 700;
}

.product-description {
  margin: 1.5rem 0 0;
}

.product-description__title {
  margin: 0 0 0.6rem;
  color: var(--c-text-muted);
  font-family: var(--font-display);
  font-size: var(--fs-sm);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.product-body {
  margin: 0;
  color: var(--c-text);
  line-height: 1.75;
  overflow-wrap: anywhere;
}

.product-body--empty {
  color: var(--c-text-muted);
  font-style: italic;
}

.product-warning {
  margin: 1.5rem 0 0;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--c-border);
  border-radius: 10px;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.product-warning a {
  color: var(--c-link);
  text-decoration: underline;
  text-underline-offset: 0.15em;
}

.product-state {
  padding: 1.35rem;
  border: 1px dashed var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  color: var(--c-text-muted);
}

.product-state__title {
  margin: 0 0 0.35rem;
  color: var(--c-text);
  font-family: var(--font-display);
  font-size: var(--fs-lg);
}

.product-state p {
  margin: 0 0 0.8rem;
  max-width: 68ch;
  line-height: 1.6;
}

.product-state code {
  padding: 0.05rem 0.25rem;
  border-radius: 4px;
  background: var(--c-surface-2);
  color: var(--c-text);
}

.product-state__link {
  display: inline-block;
  margin-left: 0.75rem;
  color: var(--c-link);
  font-size: var(--fs-sm);
}

.product-state__line {
  height: 0.8rem;
  margin-bottom: 0.6rem;
  border-radius: 999px;
  background: var(--c-surface-2);
  animation: product-pulse 1.4s ease-in-out infinite;
}

.product-state__line--title {
  width: 52%;
  height: 1.4rem;
}

.product-state__line--short {
  width: 68%;
}

@keyframes product-pulse {
  0%, 100% { opacity: 0.5; }
  50% { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .product-state__line { animation: none; }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { fetchAccount, fetchAccountHistory, fetchPostContent } from 'src/services/chain/chainData'
import { isPurchasable, isSupportedProduct } from 'src/services/hive/hiveMarket'
import { normalizeProduct, productJsonLd } from 'src/services/hive/hiveMarket'
import { blogProductPath, parseProductRoute } from 'src/services/blog/blogProductPath'
import { blogPostExcerpt, formatBlogDate } from 'src/services/blog/blogPosts'
import { serializeCheckoutItems } from 'src/services/shop/shopCart'
import { findCoveredProductPurchase } from 'src/services/shop/shopOrders'
import { recurrenceLabel as recurrencePhrase } from 'src/services/shop/shopFormat'
import { membershipFromProduct, membershipSubscribeUrl } from 'src/services/shop/shopMembership'
import { vaultRecurrencePhrase } from 'src/services/vault/vaultPayments'
import { buildSellerTrust } from 'src/services/shop/shopSeller'
import { useBlogStore } from 'src/stores/blog'
import { t } from 'src/i18n'
import { useCartStore } from 'src/stores/cart'
import Render from 'components/Render.vue'
import ShareMenu from 'components/ui/ShareMenu.vue'
import BlogImage from 'components/blog/BlogImage.vue'
import ShopReviews from 'components/shop/ShopReviews.vue'

const MAX_QUANTITY = 99
const PURCHASE_HISTORY_LIMIT = 200

export default {
  name: 'BlogProduct',
  components: { Render, ShareMenu, BlogImage, ShopReviews },
  data () {
    return {
      product: null,
      seller: null,
      loading: true,
      error: '',
      notFound: false,
      activeImage: 0,
      quantity: 1,
      cartMessage: '',
      purchased: false,
      purchase: null,
      requestId: 0,
      purchaseRequest: 0
    }
  },
  computed: {
    blog () {
      return useBlogStore()
    },
    username () {
      return this.$hiveStore?.user?.username || ''
    },
    shopTitle () {
      return this.blog.shop.title || t('skinStudio.optShop')
    },
    images () {
      if (!this.product) return []
      const list = Array.isArray(this.product.images) ? this.product.images.filter(Boolean) : []
      if (list.length) return list
      return this.product.image ? [this.product.image] : []
    },
    activeImageUrl () {
      return this.images[this.activeImage] || this.images[0] || ''
    },
    dateLabel () {
      return this.product ? formatBlogDate(this.product.created) : ''
    },
    isOwner () {
      if (!this.product) return false
      return String(this.product.author).toLowerCase() === String(this.blog.accountName).toLowerCase()
    },
    signedInOwner () {
      if (!this.product || !this.username) return false
      return String(this.product.author).toLowerCase() === String(this.username).toLowerCase()
    },
    ownerEditUrl () {
      if (!this.product) return 'https://banksia.io/compose'
      return 'https://banksia.io/compose?edit=' +
        encodeURIComponent(this.product.author) + '/' + encodeURIComponent(this.product.permlink)
    },
    underpaid () {
      return Boolean(this.purchase && !this.purchased)
    },
    reviewPurchaseTx () {
      if (!this.purchase || !this.purchased) return ''
      // Virtual recurring fills have no txid; use the stable block:op_in_trx id.
      return this.purchase.txid || this.purchase.virtualId || ''
    },
    sellerUrl () {
      return this.product ? 'https://banksia.io/@' + this.product.author : 'https://banksia.io'
    },
    sellerProfileUrl () {
      return this.sellerUrl
    },
    sellerAvatar () {
      return this.product
        ? 'https://images.hive.blog/u/' + encodeURIComponent(this.product.author) + '/avatar'
        : ''
    },
    membership () {
      return membershipFromProduct(this.product)
    },
    membershipUrl () {
      return membershipSubscribeUrl(this.product, { absolute: true })
    },
    recurrencePhrase () {
      return vaultRecurrencePhrase(this.membership && this.membership.recurrenceHours)
    },
    purchasable () {
      return isPurchasable(this.product)
    },
    unavailableReason () {
      if (!this.product) return ''
      if (this.product.status !== 1) {
        const status = this.product.statusLabel
          ? String(this.product.statusLabel).toLowerCase()
          : t('nftCollection.updatedUnavailable')
        return t('blogProduct.productStatus', { status })
      }
      if (!isSupportedProduct(this.product)) {
        return t('blogProduct.unsupportedProduct')
      }
      return ''
    },
    payUrl () {
      if (!this.product) return 'https://banksia.io/pay'
      const reference = encodeURIComponent(this.product.author + '/' + this.product.permlink)
      return 'https://banksia.io/pay?product=' + reference + '&quantity=' + this.cartQuantity
    },
    ctaUrl () {
      return this.membership ? this.membershipUrl : this.payUrl
    },
    ctaLabel () {
      if (this.membership) return t('subscribePage.becomeMember')
      return this.product && this.product.subscription
        ? t('blogProduct.subscribeRecurring', { recurrence: this.recurrenceLabel(this.product) })
        : t('blogProduct.buyOnBanksia')
    },
    path () {
      if (!this.product) return '/shop'
      return blogProductPath(this.product.permlink, this.product.author, this.blog.accountName)
    },
    cartQuantity () {
      if (!this.product) return 1
      if (this.product.subscription) return 1
      const value = Math.floor(Number(this.quantity) || 1)
      return Math.min(MAX_QUANTITY, Math.max(1, value))
    },
    cartUrl () {
      // The blog host and the apex are different origins, so localStorage does
      // not cross the boundary. Carry the local cart in the link; /cart merges
      // it into the apex cart without trusting prices or sellers.
      const items = useCartStore().items
      const serialized = serializeCheckoutItems(items)
      return 'https://banksia.io/cart' + (serialized ? '?items=' + serialized : '')
    }
  },
  watch: {
    '$route.params.permlink': 'load',
    '$route.params.author': 'load',
    'blog.accountName': 'load',
    'blog.error': 'load',
    'blog.loading' (value) {
      // The initial load can finish with no account (not a blog host, or a
      // failed read). Without this the page would stay on its skeleton.
      if (!value && !this.blog.accountName) this.load()
    },
    'blog.settings': 'refreshMeta',
    username () {
      this.loadPurchase()
    }
  },
  created () {
    this.load()
  },
  methods: {
    async load () {
      const requestId = ++this.requestId
      this.loading = true
      this.error = ''
      this.notFound = false
      this.product = null
      this.seller = null
      this.activeImage = 0
      this.quantity = 1
      this.cartMessage = ''
      this.purchased = false
      this.purchase = null

      if (!this.blog.accountName) {
        if (this.blog.loading) return
        this.loading = false
        this.notFound = true
        this.updateNotFoundMeta()
        return
      }

      const route = parseProductRoute(this.$route.params, this.blog.accountName)
      if (!route) {
        this.loading = false
        this.notFound = true
        this.updateNotFoundMeta()
        return
      }

      try {
        const post = await fetchPostContent(route.author, route.permlink)
        if (requestId !== this.requestId) return
        const product = post ? normalizeProduct(post) : null
        if (!product) {
          this.notFound = true
          this.updateNotFoundMeta()
          return
        }
        this.product = product
        this.updateMeta()
        this.loadPurchase()
        this.loadSeller(requestId)
      } catch (error) {
        if (requestId !== this.requestId) return
        this.error = error && error.message ? error.message : t('blogProduct.loadError')
        this.updateErrorMeta()
      } finally {
        if (requestId === this.requestId) this.loading = false
      }
    },
    async loadSeller (requestId = this.requestId) {
      const author = this.product && this.product.author
      if (!author) return
      try {
        const account = await fetchAccount(author)
        if (requestId !== this.requestId) return
        this.seller = buildSellerTrust(account, { product: this.product })
      } catch {
        if (requestId === this.requestId) this.seller = null
      }
    },
    async loadPurchase () {
      this.purchased = false
      this.purchase = null
      const account = this.username
      if (!account || !this.product) return
      const requestId = this.requestId
      const purchaseRequest = ++this.purchaseRequest
      try {
        const rows = await fetchAccountHistory(account, { limit: PURCHASE_HISTORY_LIMIT })
        if (requestId !== this.requestId ||
          purchaseRequest !== this.purchaseRequest ||
          !this.product) return
        const found = findCoveredProductPurchase(rows, account, this.product)
        this.purchase = found || null
        // A tiny underpayment must not produce a "You bought this" badge.
        this.purchased = Boolean(found)
      } catch {
        // The badge is a convenience. A history read failure must not hide the
        // product or block payment.
        if (requestId === this.requestId && purchaseRequest === this.purchaseRequest) {
          this.purchased = false
          this.purchase = null
        }
      }
    },
    refreshMeta () {
      if (this.product) this.updateMeta()
    },
    addToCart () {
      if (!this.product || !this.purchasable) return
      this.cartMessage = ''
      try {
        const cart = useCartStore()
        const key = this.product.author + '/' + this.product.permlink
        // A subscription is one recurring line. Re-adding it must not inflate a
        // quantity that checkout would silently clamp back to one.
        if (this.product.subscription && cart.has(key)) {
          this.cartMessage = t('blogProduct.alreadyInCart')
          return
        }
        const added = cart.add({
          author: this.product.author,
          permlink: this.product.permlink,
          quantity: this.cartQuantity
        })
        if (added === false) {
          this.cartMessage = t('blogProduct.cartFull')
          return
        }
        this.cartMessage = this.product.subscription
          ? t('blogProduct.subscriptionAdded')
          : t('blogProduct.addedToCart')
      } catch {
        this.cartMessage = t('blogProduct.cartUpdateError')
      }
    },
    recurrenceLabel (product) {
      return recurrencePhrase(product && product.recurrenceHours)
    },
    onGalleryKey (event) {
      const length = this.images.length
      if (!length) return
      if (event.key === 'Escape') {
        event.preventDefault()
        const main = this.$refs.galleryMain
        if (main && typeof main.focus === 'function') main.focus()
        return
      }
      let next = this.activeImage
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        next = (this.activeImage + 1) % length
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        next = (this.activeImage - 1 + length) % length
      } else if (event.key === 'Home') {
        next = 0
      } else if (event.key === 'End') {
        next = length - 1
      } else {
        return
      }
      event.preventDefault()
      this.activeImage = next
      this.$nextTick(() => {
        const thumbnails = this.$refs.thumbnails
        const buttons = thumbnails ? thumbnails.querySelectorAll('button') : []
        if (buttons[next]) buttons[next].focus()
      })
    },
    updateMeta () {
      if (!this.product || typeof window === 'undefined') return
      const origin = window.location.origin
      const url = origin + this.path
      const description = blogPostExcerpt({ body: this.product.body }, 200) ||
        t('blogProduct.metaDescriptionFallback', { author: this.product.author })
      setPageMeta({
        title: t('blogProduct.metaTitle', {
          title: this.product.title,
          shop: this.shopTitle,
          blog: this.blog.title
        }),
        description,
        image: this.product.image || this.images[0] || this.blog.ogImage,
        url: this.path,
        type: 'website',
        baseUrl: origin,
        siteName: this.blog.title,
        noindex: !this.blog.claimed,
        jsonLd: productJsonLd(this.product, url)
      })
    },
    updateNotFoundMeta () {
      this.setProblemMeta(t('blogProduct.notFoundTitle'), t('blogProduct.notFoundMetaDescription'))
    },
    updateErrorMeta () {
      this.setProblemMeta(t('blogProduct.unavailableTitle'), t('blogProduct.unavailableMetaDescription'))
    },
    setProblemMeta (heading, description) {
      if (typeof window === 'undefined') return
      setPageMeta({
        title: t('blogProduct.metaTitle', {
          title: heading,
          shop: this.shopTitle,
          blog: this.blog.title
        }),
        description,
        url: '/shop',
        type: 'website',
        baseUrl: window.location.origin,
        siteName: this.blog.title,
        noindex: true,
        jsonLd: null
      })
    }
  }
}
</script>
