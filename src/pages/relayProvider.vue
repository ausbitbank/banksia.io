<template>
  <q-page class="relay-provider-page">
    <div class="relay-provider-shell">
      <nav class="relay-provider-crumb" :aria-label="$t('relayProvider.breadcrumb')">
        <router-link to="/relays">{{ $t('relayProvider.vaultRelays') }}</router-link>
        <span aria-hidden="true">/</span>
        <span>{{ provider ? provider.title : $t('relayProvider.relayPlan') }}</span>
      </nav>

      <div v-if="loading" class="relay-provider-state" role="status" aria-busy="true">
        <q-skeleton type="rect" height="30px" width="55%" />
        <q-skeleton type="rect" height="14px" class="q-mt-md" />
        <q-skeleton type="rect" height="14px" width="70%" class="q-mt-sm" />
      </div>

      <q-banner v-else-if="error" rounded class="relay-provider-banner relay-provider-banner--warning" role="alert">
        <template #avatar><q-icon name="error_outline" /></template>
        <h1 class="relay-provider-state__title">{{ $t('relayProvider.unavailableTitle') }}</h1>
        <p>{{ error }}</p>
        <q-btn outline no-caps color="primary" :label="$t('relayProvider.backToDirectory')" to="/relays" />
      </q-banner>

      <template v-else-if="provider">
        <header class="relay-provider-head">
          <p class="relay-provider-kicker">{{ $t('relayProvider.kicker') }}</p>
          <h1 class="relay-provider-title">{{ provider.title }}</h1>
          <p class="relay-provider-author">
            {{ $t('relayProvider.operatedBy') }} <router-link :to="'/@' + provider.author">@{{ provider.author }}</router-link>
            <template v-if="provider.relay.region">
              <span aria-hidden="true"> · </span>{{ provider.relay.region }}
            </template>
          </p>
          <p class="relay-provider-lede">
            {{ $t('relayProvider.lede') }}
          </p>
        </header>

        <div class="relay-provider-grid">
          <div>
            <q-card flat bordered class="relay-provider-card">
              <q-card-section>
                <div class="relay-provider-plan">
                  <p class="relay-provider-price">{{ provider.priceLabel }}</p>
                  <p class="relay-provider-muted">
                    {{ relayProviderBilling(provider) }} · {{ executionLabel }}
                  </p>
                  <span class="relay-provider-pill">{{ provider.relay.relayAccount }}</span>
                  <p v-if="status" class="relay-provider-live">
                    <span class="relay-provider-dot" :class="{ 'relay-provider-dot--warn': !status.ok }" aria-hidden="true"></span>
                    {{ statusLabel }}
                  </p>
                </div>

                <dl class="relay-provider-facts">
                  <div><dt>{{ $t('relayProvider.relayAccount') }}</dt><dd>@{{ provider.relay.relayAccount }}</dd></div>
                  <div><dt>{{ $t('relayProvider.onboarding') }}</dt><dd>{{ onboardingLabel }}</dd></div>
                  <div><dt>{{ $t('relayProvider.capacity') }}</dt><dd>{{ capacityLabel }}</dd></div>
                  <template v-if="status">
                    <div><dt>{{ $t('relayProvider.tenants') }}</dt><dd>{{ status.tenants }}<template v-if="status.capacity.maxTenants"> / {{ status.capacity.maxTenants }}</template></dd></div>
                    <div><dt>{{ $t('relayProvider.uptimeAtReport') }}</dt><dd>{{ relayUptime }} · v{{ status.version }}</dd></div>
                    <div><dt>{{ $t('relayProvider.relayResources') }}</dt><dd>{{ Math.round(status.capacity.hp) }} HP · {{ status.capacity.maxRc ? compactRc(status.capacity.maxRc) + ' RC' : $t('relayProvider.rcUnavailable') }}</dd></div>
                  </template>
                </dl>

                <p v-if="!portalReady" class="relay-provider-note relay-provider-note--warn">
                  {{ $t('relayProvider.notPublishedNote') }}
                </p>
                <p class="relay-provider-note">
                  {{ $t('relayProvider.optionalNote') }}
                </p>
              </q-card-section>
            </q-card>

            <q-card flat bordered class="relay-provider-card">
              <q-card-section>
                <h2 class="relay-provider-subtitle">{{ paymentState === 'paid' ? $t('relayProvider.paymentConfirmed') : $t('relayProvider.startService') }}</h2>
                <q-banner v-if="!loggedInUser" rounded class="relay-provider-banner relay-provider-banner--warning">
                  <template #avatar><q-icon name="login" /></template>
                  {{ $t('relayProvider.signInBanner') }}
                </q-banner>

                <template v-if="paymentState === 'paid'">
                  <p class="relay-provider-muted">
                    {{ $t('relayProvider.paidBody') }}
                  </p>
                </template>

                <template v-else>
                  <p class="relay-provider-muted">
                    {{ $t('relayProvider.payBody', { author: provider.author }) }}
                  </p>

                  <p v-if="!executions" class="relay-provider-error" role="alert">
                    {{ $t('relayProvider.invalidSchedule') }}
                  </p>

                  <label class="relay-provider-terms">
                    <q-checkbox v-model="accepted" color="primary" :aria-label="$t('relayProvider.termsAria')" />
                    <span>
                      {{ $t('relayProvider.termsPrefix', {
                        price: provider.priceLabel,
                        recurrence: recurrencePhrase,
                        author: provider.author,
                        execution: executionLabel
                      }) }}
                      <router-link to="/orders">{{ $t('relayProvider.ordersLink') }}</router-link>{{ $t('relayProvider.termsSuffix') }}
                    </span>
                  </label>

                  <div class="relay-provider-actions">
                    <q-btn
                      unelevated
                      no-caps
                      color="primary"
                      :label="$t('relayProvider.payButton', { price: provider.priceLabel, recurrence: recurrencePhrase })"
                      :disable="!canPay || queued"
                      @click="pay"
                    />
                    <q-btn
                      flat
                      no-caps
                      :label="$t('relayProvider.checkNowButton')"
                      :loading="checkingPayment"
                      :disable="!loggedInUser || !portalReady"
                      @click="checkPayment()"
                    />
                    <q-btn flat no-caps :label="$t('relayProvider.manageSubscriptions')" to="/orders" />
                  </div>
                </template>

                <p v-if="claimError" class="relay-provider-error" role="alert">{{ claimError }}</p>
                <p v-if="operationError" class="relay-provider-error" role="alert">{{ operationError }}</p>
              </q-card-section>
            </q-card>

            <q-card v-if="paymentState === 'paid' || queued || paymentState === 'pending'" flat bordered class="relay-provider-card relay-provider-status" aria-live="polite">
              <q-card-section>
                <h2 class="relay-provider-subtitle">{{ $t('relayProvider.setupTitle') }}</h2>
                <ol class="relay-provider-steps">
                  <li :class="{ 'relay-provider-step--done': paymentState === 'paid' }">
                    <strong>{{ $t('relayProvider.paymentStep') }}</strong> —
                    <span v-if="paymentState === 'paid'">{{ $t('relayProvider.confirmed') }}</span>
                    <span v-else>{{ $t('relayProvider.waitingConfirmation') }}</span>
                  </li>
                  <li :class="{ 'relay-provider-step--done': false }">
                    <strong>{{ $t('relayProvider.certificateStep') }}</strong> — {{ $t('relayProvider.certificateAuthorisePrefix') }}
                    <strong>@{{ provider.relay.relayAccount }}</strong> {{ $t('relayProvider.certificateAuthoriseSuffix') }}
                  </li>
                  <li>
                    <strong>{{ $t('relayProvider.bundleStep') }}</strong> — {{ $t('relayProvider.bundleBody') }}
                  </li>
                </ol>
                <div v-if="paymentState === 'paid'" class="relay-provider-actions">
                  <q-btn
                    v-if="authorizePath"
                    unelevated
                    no-caps
                    color="primary"
                    :to="authorizePath"
                    :label="$t('relayProvider.continueWith', { account: provider.relay.relayAccount })"
                  />
                  <q-btn flat no-caps :label="$t('relayProvider.checkPaymentAgain')" :loading="checkingPayment" @click="checkPayment()" />
                  <q-btn flat no-caps :label="$t('relayProvider.manageSubscriptions')" to="/orders" />
                </div>
                <p v-else class="relay-provider-note">
                  {{ $t('relayProvider.missedConfirmationPrefix') }}
                  <strong>{{ $t('relayProvider.checkNow') }}</strong> {{ $t('relayProvider.missedConfirmationSuffix') }}
                </p>
              </q-card-section>
            </q-card>
          </div>

          <aside class="relay-provider-aside">
            <q-card flat bordered class="relay-provider-card">
              <q-card-section>
                <h2 class="relay-provider-subtitle">{{ $t('relayProvider.signalsTitle') }}</h2>
                <dl v-if="trust" class="relay-provider-facts">
                  <div><dt>{{ $t('relayProvider.onHive') }}</dt><dd>{{ trust.joinedLabel || '—' }}<template v-if="trust.ageLabel"> · {{ trust.ageLabel }}</template></dd></div>
                  <div><dt>{{ $t('relayProvider.reputation') }}</dt><dd>{{ trust.reputationLabel || '—' }}</dd></div>
                  <div><dt>{{ $t('relayProvider.postsLabel') }}</dt><dd>{{ trust.postCount === null ? '—' : trust.postCount }}</dd></div>
                  <div><dt>{{ $t('relayProvider.listing') }}</dt><dd>{{ shortDate(provider.created) }}</dd></div>
                </dl>
                <p v-else class="relay-provider-note">
                  {{ $t('relayProvider.signalsUnavailable') }}
                </p>
                <p class="relay-provider-note">
                  {{ $t('relayProvider.signalsNote') }}
                </p>
              </q-card-section>
            </q-card>

            <q-card flat bordered class="relay-provider-card">
              <q-card-section>
                <h2 class="relay-provider-subtitle">{{ $t('relayProvider.selfCustodyTitle') }}</h2>
                <p class="relay-provider-muted">
                  {{ $t('relayProvider.selfCustodyBody') }}
                </p>
                <a
                  class="relay-provider-button"
                  :href="selfHostUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {{ $t('relayProvider.viewOpenSource') }}
                </a>
                <p class="relay-provider-note">
                  {{ $t('relayProvider.selfCustodyNote') }}
                </p>
              </q-card-section>
            </q-card>

            <q-card flat bordered class="relay-provider-card">
              <q-card-section>
                <h2 class="relay-provider-subtitle">{{ $t('relayProvider.providerTitle') }}</h2>
                <p class="relay-provider-muted">
                  {{ $t('relayProvider.providerNote') }}
                </p>
                <router-link class="relay-provider-link" :to="'/@' + provider.author">
                  {{ $t('relayProvider.openProvider', { author: provider.author }) }}
                </router-link>
                <p class="relay-provider-note">
                  <router-link to="/relays">{{ $t('relayProvider.compareProviders') }}</router-link>
                </p>
              </q-card-section>
            </q-card>
          </aside>
        </div>
      </template>
    </div>
  </q-page>
</template>

<style scoped>
.relay-provider-page {
  background: var(--c-bg);
}

.relay-provider-shell {
  max-width: 980px;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
}

.relay-provider-crumb {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
  margin-bottom: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.relay-provider-crumb a {
  color: var(--c-link);
  text-decoration: none;
}

.relay-provider-head {
  margin-bottom: 1.2rem;
}

.relay-provider-kicker {
  margin: 0 0 0.25rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.relay-provider-title {
  margin: 0;
  font-size: clamp(1.6rem, 3.4vw, 2.2rem);
  line-height: 1.2;
}

.relay-provider-author {
  margin: 0.4rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.relay-provider-author a {
  color: var(--c-link);
}

.relay-provider-lede {
  margin: 0.6rem 0 0;
  max-width: 70ch;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.relay-provider-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(260px, 320px);
  gap: 1rem;
  align-items: start;
}

.relay-provider-card {
  margin-bottom: 1rem;
  background: var(--c-surface);
  border-color: var(--c-border);
}

.relay-provider-plan {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.relay-provider-price {
  margin: 0;
  font-size: var(--fs-xl);
  font-weight: 700;
}

.relay-provider-muted {
  margin: 0.35rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.relay-provider-pill {
  margin-left: auto;
  padding: 0.15rem 0.5rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}




.relay-provider-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 0.65rem;
  margin: 1rem 0 0;
}

.relay-provider-facts dt {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.relay-provider-facts dd {
  margin: 0.15rem 0 0;
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
}

.relay-provider-facts a {
  color: var(--c-link);
}

.relay-provider-subtitle {
  margin: 0;
  font-size: var(--fs-base);
}

.relay-provider-note {
  margin: 0.8rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.relay-provider-banner {
  margin-top: 0.8rem;
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.relay-provider-banner--warning {
  border-color: var(--c-warning);
}

.relay-provider-terms {
  display: flex;
  gap: 0.4rem;
  align-items: flex-start;
  margin-top: 0.9rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.relay-provider-terms a {
  color: var(--c-link);
}

.relay-provider-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin-top: 1rem;
}

.relay-provider-error {
  margin: 0.8rem 0 0;
  color: var(--c-warning);
  font-size: var(--fs-sm);
}

.relay-provider-status {
  border-color: var(--c-positive);
}

.relay-provider-steps {
  display: grid;
  gap: 0.6rem;
  margin: 0.8rem 0 0;
  padding-left: 1.2rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.relay-provider-steps strong {
  color: var(--c-text);
}

.relay-provider-link {
  display: inline-block;
  margin-left: 0.4rem;
  color: var(--c-link);
  font-weight: 600;
}

.relay-provider-aside .relay-provider-card:last-child {
  margin-bottom: 0;
}

.relay-provider-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  margin-top: 0.8rem;
  padding: 0.5rem 0.9rem;
  border: 1px solid var(--c-primary);
  border-radius: 999px;
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-size: var(--fs-sm);
  font-weight: 600;
  text-decoration: none;
}



.relay-provider-state {
  padding: 1rem 0;
}

.relay-provider-state__title {
  margin: 0;
  font-size: var(--fs-lg);
}

.relay-provider-state p {
  margin: 0.4rem 0 0.8rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

@media (max-width: 760px) {
  .relay-provider-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .relay-provider-plan {
    align-items: flex-start;
  }

  .relay-provider-pill {
    margin-left: 0;
  }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { t } from 'src/i18n'
import { fetchAccount, fetchPostContent } from 'src/services/chain/chainData'
import { buildPaymentOperation, maxSubscriptionExecutions } from 'src/services/shop/shopCart'
import { buildSellerTrust } from 'src/services/shop/shopSeller'
import { productJsonLd } from 'src/services/hive/hiveMarket'
import { useHiveStore } from 'src/stores/hive'
import { VAULT_RELAY_REPO_URL } from 'src/config/relay'
import {
  isRelayProviderAvailable,
  parseRelayAccountStatus,
  parseRelayProvider,
  relayProviderAuthorizePath,
  relayProviderBilling,
  relayProviderPeriod,
  relayProviderPortal,
  relayProviderStatusLabel,
  withRelayStatus
} from 'src/services/vault/vaultRelayProvider'

export default {
  name: 'RelayProviderPage',
  data () {
    return {
      loading: true,
      error: '',
      provider: null,
      providerAccount: null,
      accepted: false,
      queued: false,
      operationError: '',
      status: null,
      paymentState: 'unknown',
      checkingPayment: false,
      claimError: '',
      paymentTimer: null,
      paymentPolls: 0
    }
  },
  computed: {
    loggedInUser () {
      return useHiveStore().user.username || ''
    },
    selfHostUrl () {
      return VAULT_RELAY_REPO_URL
    },
    trust () {
      return buildSellerTrust(this.providerAccount, { product: this.provider })
    },
    recurrencePhrase () {
      return this.provider
        ? t('relayProvider.everyPeriod', { period: relayProviderPeriod(this.provider) })
        : t('relayProvider.eachPeriod')
    },
    effectiveProvider () {
      return withRelayStatus(this.provider, this.status)
    },
    portalReady () {
      return Boolean(this.status && relayProviderPortal(this.effectiveProvider))
    },
    onboardingLabel () {
      return this.portalReady ? t('relayProvider.autoPortal') : t('relayProvider.awaitingRelayStatus')
    },
    capacityLabel () {
      const max = this.status ? Number(this.status.capacity.maxTenants) || 0 : 0
      return max > 0 ? t('relayProvider.capacityBlogs', { count: max }) : t('relayProvider.awaitingStatus')
    },
    executions () {
      return this.provider ? maxSubscriptionExecutions(this.provider.recurrenceHours) : 0
    },
    executionLabel () {
      return this.executions
        ? t('relayProvider.paymentCount', { count: this.executions })
        : t('relayProvider.noValidSchedule')
    },
    operation () {
      if (!this.provider || !this.loggedInUser) return null
      return buildPaymentOperation(this.provider, 1, this.loggedInUser, { executions: this.executions })
    },
    canPay () {
      return Boolean(this.loggedInUser && this.provider && this.portalReady && this.accepted && this.operation && !this.queued && this.paymentState !== 'paid')
    },
    authorizePath () {
      return relayProviderAuthorizePath(this.effectiveProvider, this.loggedInUser)
    },
    statusLabel () {
      return relayProviderStatusLabel(this.status)
    },
    claimUrl () {
      const portal = relayProviderPortal(this.effectiveProvider)
      return portal ? portal + '/api/claim' : ''
    },
    relayUptime () {
      const seconds = Number(this.status && this.status.uptimeSeconds) || 0
      if (seconds < 3600) return Math.max(1, Math.round(seconds / 60)) + 'm'
      if (seconds < 86400) return Math.round(seconds / 3600) + 'h'
      return Math.round(seconds / 86400) + 'd'
    },
    providerUploadUrl () {
      const portal = relayProviderPortal(this.effectiveProvider)
      if (!portal) return ''
      if (!this.loggedInUser) return portal
      const url = new URL(portal)
      url.searchParams.set('blog', this.loggedInUser)
      return url.toString()
    }
  },
  created () {
    this.load()
  },
  beforeUnmount () {
    this.stopPaymentPoll()
  },
  methods: {
    relayProviderBilling,
    async load () {
      this.loading = true
      this.error = ''
      const author = String(this.$route.params.author || '').trim().toLowerCase()
      const permlink = String(this.$route.params.permlink || '').trim()
      try {
        const post = await fetchPostContent(author, permlink)
        const provider = parseRelayProvider(post)
        if (!provider) throw new Error(t('relayProvider.notProviderListing'))
        if (!isRelayProviderAvailable(provider)) {
          throw new Error(t('relayProvider.notAcceptingCreators'))
        }
        this.provider = provider
        fetchAccount(provider.relay.relayAccount).then(account => {
          this.status = parseRelayAccountStatus(account)
          this.checkPayment({ silent: true })
        }).catch(() => {})
        try {
          this.providerAccount = await fetchAccount(provider.author)
        } catch {
          this.providerAccount = null
        }
        this.updateMeta()
      } catch (error) {
        this.error = error && error.message ? error.message : t('relayProvider.loadError')
      } finally {
        this.loading = false
      }
    },
    pay () {
      this.operationError = ''
      if (!this.canPay) return
      this.$hiveStore.addToQueue([this.loggedInUser, 'active', this.operation])
      this.queued = true
      this.paymentState = 'pending'
      this.startPaymentPoll()
    },
    async checkPayment ({ silent = false } = {}) {
      if (this.checkingPayment) return this.paymentState
      if (!this.loggedInUser || !this.claimUrl) return this.paymentState
      this.checkingPayment = true
      if (!silent) this.claimError = ''
      try {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
        const timer = controller ? setTimeout(() => controller.abort(), 8000) : null
        let response
        try {
          response = await fetch(this.claimUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ blog: this.loggedInUser }),
            signal: controller ? controller.signal : undefined
          })
        } finally {
          if (timer) clearTimeout(timer)
        }
        if (response.ok) {
          this.paymentState = 'paid'
          this.claimError = ''
          this.stopPaymentPoll()
          return this.paymentState
        }
        const body = await response.json().catch(() => ({}))
        if (response.status === 404) {
          if (this.paymentState !== 'paid') this.paymentState = 'unpaid'
          if (!silent) this.claimError = body.error || t('relayProvider.noPaymentFound')
          return this.paymentState
        }
        this.claimError = body.error || t('relayProvider.confirmFailed')
        if (this.paymentState !== 'paid') this.paymentState = 'unpaid'
        return this.paymentState
      } catch {
        if (!silent) this.claimError = t('relayProvider.portalUnreachable')
        return this.paymentState
      } finally {
        this.checkingPayment = false
      }
    },
    startPaymentPoll () {
      this.stopPaymentPoll()
      this.paymentPolls = 0
      if (typeof window === 'undefined') return
      this.paymentTimer = setInterval(async () => {
        this.paymentPolls += 1
        await this.checkPayment({ silent: true })
        if (this.paymentState === 'paid' || this.paymentPolls >= 36) this.stopPaymentPoll()
      }, 5000)
    },
    stopPaymentPoll () {
      if (this.paymentTimer) clearInterval(this.paymentTimer)
      this.paymentTimer = null
    },
    compactRc (value) {
      const number = Number(value) || 0
      if (number >= 1e12) return (number / 1e12).toFixed(1) + 'T'
      if (number >= 1e9) return (number / 1e9).toFixed(1) + 'B'
      if (number >= 1e6) return (number / 1e6).toFixed(1) + 'M'
      return String(Math.round(number))
    },
    shortDate (value) {
      if (!value) return '—'
      const time = Date.parse(/Z$/.test(value) ? value : value + 'Z')
      if (!Number.isFinite(time)) return '—'
      return new Date(time).toISOString().slice(0, 10)
    },
    updateMeta () {
      if (!this.provider || typeof window === 'undefined') return
      const url = window.location.origin + '/relays/' + this.provider.author + '/' + this.provider.permlink
      setPageMeta({
        title: t('relayProvider.metaTitle', { title: this.provider.title }),
        description: t('relayProvider.metaDescription', {
          billing: relayProviderBilling(this.provider),
          author: this.provider.author
        }),
        url: '/relays/' + this.provider.author + '/' + this.provider.permlink,
        type: 'website',
        baseUrl: window.location.origin,
        jsonLd: productJsonLd(this.provider, url)
      })
    }
  }
}
</script>

<style scoped>
.relay-provider-live {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin: 0.45rem 0 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
}

.relay-provider-dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: var(--c-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--c-primary) 18%, transparent);
}

.relay-provider-dot--warn {
  background: var(--c-warning);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--c-warning) 18%, transparent);
}
</style>
