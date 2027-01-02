<template>
  <q-page class="pay-page">
    <div class="pay-shell">
      <nav class="pay-crumb" :aria-label="$t('pay.breadcrumbAria')">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>{{ $t('pay.crumbPay') }}</span>
      </nav>

      <q-card v-if="loading" flat bordered class="pay-card">
        <q-card-section>
          <q-skeleton type="rect" height="24px" width="45%" />
          <q-skeleton type="rect" height="14px" class="q-mt-md" />
          <q-skeleton type="rect" height="14px" width="60%" class="q-mt-sm" />
        </q-card-section>
      </q-card>

      <q-card v-else-if="needsProduct" flat bordered class="pay-card">
        <q-card-section>
          <h1 class="pay-title">{{ $t('pay.chooseProductTitle') }}</h1>
          <p class="pay-muted">
            {{ $t('pay.chooseProductCopy') }}
          </p>
          <div class="pay-actions">
            <q-btn unelevated no-caps color="primary" :label="$t('pay.browseBlogs')" to="/blogs" />
            <q-btn flat no-caps :label="$t('pay.yourOrders')" to="/orders" />
          </div>
        </q-card-section>
      </q-card>

      <q-card v-else-if="error" flat bordered class="pay-card">
        <q-card-section>
          <h1 class="pay-title">{{ $t('pay.unavailableTitle') }}</h1>
          <p class="pay-muted">{{ error }}</p>
          <q-btn outline no-caps color="primary" :label="$t('pay.backToBlogs')" to="/blogs" />
        </q-card-section>
      </q-card>

      <q-card v-else-if="product" flat bordered class="pay-card">
        <q-card-section class="pay-product">
          <img v-if="product.image" :src="product.image" alt="" class="pay-image" />
          <div class="pay-copy">
            <p class="pay-kicker">Hive Open Market</p>
            <h1 class="pay-title">{{ product.title }}</h1>
            <p class="pay-muted">
              {{ $t('pay.soldBy') }} <router-link :to="'/@' + product.author">@{{ product.author }}</router-link>
            </p>
            <p class="pay-price">{{ product.priceLabel }}</p>
            <p class="pay-status" :class="'pay-status--' + product.status">{{ product.statusLabel }}</p>
            <p v-if="product.subscription && executions" class="pay-muted">
              {{ $t('pay.recurring', { recurrence: recurrenceLabel, count: executions }) }}
            </p>
          </div>
        </q-card-section>

        <q-separator />

        <q-card-section>
          <div v-if="!product.subscription" class="pay-quantity">
            <q-input
              v-model.number="quantity"
              type="number"
              min="1"
              max="99"
              outlined
              dense
              :label="$t('pay.quantity')"
              class="pay-quantity__input"
            />
          </div>

          <div v-if="!membership" class="pay-total">
            <span>{{ $t('pay.totalPerPayment') }}</span>
            <strong>{{ totalLabel }}</strong>
          </div>

          <q-banner rounded class="pay-banner">
            <template #avatar><q-icon name="warning" /></template>
            {{ $t('pay.directTransferNotice') }}
          </q-banner>

          <q-banner v-if="membership" rounded class="pay-banner">
            <template #avatar><q-icon name="lock" /></template>
            {{ $t('pay.membershipNotice') }}
          </q-banner>

          <q-banner v-if="!loggedInUser" rounded class="pay-banner">
            <template #avatar><q-icon name="login" /></template>
            <div class="pay-banner__body">
              <span>{{ $t('pay.signInNotice') }}</span>
              <q-btn unelevated no-caps color="primary" :label="$t('pay.signIn')" @click="signIn" />
            </div>
          </q-banner>

          <q-banner v-if="!canPurchase && !membership" rounded class="pay-banner pay-banner--warning">
            <template #avatar><q-icon name="block" /></template>
            {{ unavailableReason }}
          </q-banner>

          <q-banner v-if="queued" rounded class="pay-banner pay-banner--ok">
            <template #avatar><q-icon name="check_circle" /></template>
            <div class="pay-banner__body">
              <span>{{ $t('pay.queuedNotice') }}</span>
              <q-btn outline no-caps color="primary" icon="schedule" :label="$t('pay.reviewQueue')" @click="reviewQueue" />
            </div>
          </q-banner>

          <div class="pay-actions">
            <q-btn
              v-if="membership"
              unelevated
              no-caps
              color="primary"
              :label="$t('pay.openMembership')"
              :to="membershipPath"
            />
            <q-btn
              v-else
              unelevated
              no-caps
              color="primary"
              :label="product.subscription ? $t('pay.queueSubscription') : $t('pay.queuePayment')"
              :disable="!canPurchase || queued"
              @click="pay"
            />
            <q-btn flat no-caps :label="$t('pay.readProductPost')" :href="postUrl" />
            <q-btn flat no-caps :label="$t('pay.yourOrders')" to="/orders" />
          </div>

          <p v-if="!membership" class="pay-memo">
            <strong>{{ $t('pay.memoLabel') }}</strong>
            <code>{{ memo }}</code>
          </p>
        </q-card-section>
      </q-card>
    </div>
  </q-page>
</template>

<style scoped>
.pay-page {
  background: var(--c-bg);
}

.pay-shell {
  max-width: 760px;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
}

.pay-crumb {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin-bottom: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.pay-crumb a {
  color: var(--c-link);
  text-decoration: none;
}

.pay-card {
  background: var(--c-surface);
  border-color: var(--c-border);
}

.pay-product {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
}

.pay-image {
  width: 120px;
  height: 120px;
  border-radius: var(--radius-lg);
  object-fit: cover;
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
  flex: none;
}

.pay-copy {
  min-width: 0;
}

.pay-kicker {
  margin: 0 0 0.3rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.pay-title {
  margin: 0;
  font-size: clamp(1.4rem, 3vw, 1.9rem);
  line-height: 1.2;
}

.pay-muted {
  margin: 0.35rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.pay-muted a {
  color: var(--c-link);
}

.pay-price {
  margin: 0.6rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 700;
}

.pay-status {
  margin: 0.25rem 0 0;
  font-size: var(--fs-xs);
}

.pay-status--1 { color: var(--c-positive); }
.pay-status--2 { color: var(--c-text-muted); }
.pay-status--3 { color: var(--c-warning); }

.pay-quantity {
  margin-bottom: 0.9rem;
}

.pay-quantity__input {
  max-width: 10rem;
}

.pay-total {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem 0;
  border-top: 1px solid var(--c-border-subtle);
  border-bottom: 1px solid var(--c-border-subtle);
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.pay-total strong {
  color: var(--c-text);
  font-size: var(--fs-md);
}

.pay-banner {
  margin-top: 0.9rem;
  background: var(--c-surface-2);
  color: var(--c-text);
  border: 1px solid var(--c-border);
  font-size: var(--fs-sm);
}

.pay-banner--warning {
  border-color: var(--c-warning);
}

.pay-banner--ok {
  border-color: var(--c-positive);
}

.pay-banner__body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem 1rem;
  flex-wrap: wrap;
}

.pay-actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-top: 1rem;
}

.pay-memo {
  margin: 1rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.pay-memo code {
  margin-left: 0.35rem;
  padding: 0.05rem 0.25rem;
  border-radius: 4px;
  background: var(--c-surface-2);
  color: var(--c-text);
}

@media (max-width: 599px) {
  .pay-product {
    flex-direction: column;
  }

  .pay-image {
    width: 100%;
    height: 180px;
  }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { openLogin } from 'src/utils/openLogin'
import { openSigningQueue } from 'src/utils/openSigningQueue'
import { fetchPostContent } from 'src/services/chain/chainData'
import { blogBaseUrl, isValidHiveAccountName } from 'src/services/blog/blogHost'
import {
  isPurchasable,
  isSupportedProduct,
  parseProductMetadata
} from 'src/services/hive/hiveMarket'
import { buildPaymentOperation, maxSubscriptionExecutions } from 'src/services/shop/shopCart'
import { formatRecurrence } from 'src/services/shop/shopFormat'
import { membershipFromProduct, membershipSubscribeUrl } from 'src/services/shop/shopMembership'

export default {
  name: 'PayPage',
  data () {
    return {
      product: null,
      loading: true,
      error: '',
      needsProduct: false,
      quantity: 1,
      queued: false
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    totalLabel () {
      return this.operation ? this.operation[1].amount : ''
    },
    memo () {
      return this.operation ? this.operation[1].memo : ''
    },
    executions () {
      if (!this.product) return 0
      if (!this.product.subscription) return 1
      return maxSubscriptionExecutions(this.product.recurrenceHours)
    },
    recurrenceLabel () {
      return formatRecurrence(this.product && this.product.recurrenceHours)
    },
    operation () {
      if (!this.product || this.membership) return null
      return buildPaymentOperation(this.product, this.quantity, this.loggedInUser, { executions: this.executions })
    },
    membership () {
      return membershipFromProduct(this.product)
    },
    membershipPath () {
      return membershipSubscribeUrl(this.product)
    },
    canPurchase () {
      return Boolean(
        !this.membership &&
        this.loggedInUser &&
        this.product &&
        this.operation &&
        isPurchasable(this.product) &&
        Number(this.quantity) >= 1 &&
        Number(this.quantity) <= 99
      )
    },
    unavailableReason () {
      if (!this.product) return ''
      if (this.membership) return this.$t('pay.unavailableMembership')
      if (!isSupportedProduct(this.product)) return this.$t('pay.unavailableUnsupported')
      if (this.product.status !== 1) return this.$t('pay.unavailableStatus', { status: this.product.statusLabel.toLowerCase() })
      if (this.loggedInUser && this.loggedInUser.toLowerCase() === this.product.author) return this.$t('pay.unavailableOwn')
      if (this.product.subscription && !this.executions) return this.$t('pay.unavailableSchedule')
      if (Number(this.quantity) < 1 || Number(this.quantity) > 99) return this.$t('pay.unavailableQuantity')
      return ''
    },
    postUrl () {
      if (!this.product) return ''
      return blogBaseUrl(this.product.author) + '/@' + this.product.author + '/' + this.product.permlink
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
      this.needsProduct = false
      const reference = String(this.$route.query.product || '')
      if (!reference.trim()) {
        this.needsProduct = true
        this.loading = false
        return
      }
      const [author, permlink] = reference.split('/')
      if (!isValidHiveAccountName(author) || !/^[a-z0-9][a-z0-9._-]{0,255}$/i.test(permlink || '')) {
        this.error = this.$t('pay.invalidReference')
        this.loading = false
        return
      }
      const quantity = Number(this.$route.query.quantity)
      this.quantity = Number.isFinite(quantity) && quantity >= 1 && quantity <= 99 ? Math.floor(quantity) : 1

      try {
        const post = await fetchPostContent(author, permlink)
        const product = parseProductMetadata(post)
        if (!product) {
          this.error = this.$t('pay.notProduct')
          return
        }
        this.product = product
        if (product.subscription) this.quantity = 1
      } catch (error) {
        this.error = error && error.message ? error.message : this.$t('pay.loadError')
      } finally {
        this.loading = false
      }
    },
    pay () {
      if (!this.canPurchase || this.membership) return
      const user = this.loggedInUser
      const operation = buildPaymentOperation(this.product, this.quantity, user, { executions: this.executions })
      if (!operation) return
      this.$hiveStore.addToQueue([user, 'active', operation])
      this.queued = true
      this.$q.notify({
        message: this.$t('pay.queuedNotify'),
        color: 'primary',
        icon: 'schedule',
        timeout: 5000
      })
    },
    updateMeta () {
      setPageMeta({
        title: this.$t('pay.metaTitle'),
        description: this.$t('pay.metaDescription'),
        url: '/pay',
        type: 'website',
        noindex: true
      })
    }
  }
}
</script>
