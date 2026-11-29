<template>
  <q-page class="relay-provider-page">
    <div class="relay-provider-shell">
      <nav class="relay-provider-crumb" aria-label="Breadcrumb">
        <router-link to="/relays">Vault relays</router-link>
        <span aria-hidden="true">/</span>
        <span>{{ provider ? provider.title : 'Relay plan' }}</span>
      </nav>

      <div v-if="loading" class="relay-provider-state" role="status" aria-busy="true">
        <q-skeleton type="rect" height="30px" width="55%" />
        <q-skeleton type="rect" height="14px" class="q-mt-md" />
        <q-skeleton type="rect" height="14px" width="70%" class="q-mt-sm" />
      </div>

      <q-banner v-else-if="error" rounded class="relay-provider-banner relay-provider-banner--warning" role="alert">
        <template #avatar><q-icon name="error_outline" /></template>
        <h1 class="relay-provider-state__title">Relay plan unavailable</h1>
        <p>{{ error }}</p>
        <q-btn outline no-caps color="primary" label="Back to relay directory" to="/relays" />
      </q-banner>

      <template v-else-if="provider">
        <header class="relay-provider-head">
          <p class="relay-provider-kicker">Managed Vault relay</p>
          <h1 class="relay-provider-title">{{ provider.title }}</h1>
          <p class="relay-provider-author">
            Operated by <router-link :to="'/@' + provider.author">@{{ provider.author }}</router-link>
            <template v-if="provider.relay.region">
              <span aria-hidden="true"> · </span>{{ provider.relay.region }}
            </template>
          </p>
          <p class="relay-provider-lede">
            This is a Hive Open Market subscription for relay hosting. You pay the
            provider directly; the relay only receives a signed certificate and
            this period's encrypted bundle. It never receives your Hive keys.
          </p>
        </header>

        <div class="relay-provider-grid">
          <div>
            <q-card flat bordered class="relay-provider-card">
              <q-card-section>
                <div class="relay-provider-plan">
                  <p class="relay-provider-price">{{ provider.priceLabel }}</p>
                  <p class="relay-provider-muted">
                    {{ relayProviderBilling(provider) }} · 12 payments
                  </p>
                  <span class="relay-provider-pill">{{ provider.relay.relayAccount }}</span>
                  <p v-if="status" class="relay-provider-live">
                    <span class="relay-provider-dot" :class="{ 'relay-provider-dot--warn': !status.ok }" aria-hidden="true"></span>
                    {{ statusLabel }}
                  </p>
                </div>

                <ul v-if="provider.relay.features.length" class="relay-provider-benefits">
                  <li v-for="feature in provider.relay.features" :key="feature">
                    <q-icon name="check" size="15px" aria-hidden="true" />
                    {{ feature }}
                  </li>
                </ul>

                <dl class="relay-provider-facts">
                  <div><dt>Relay account</dt><dd>@{{ provider.relay.relayAccount }}</dd></div>
                  <div><dt>Onboarding</dt><dd>{{ onboardingLabel }}</dd></div>
                  <div><dt>Capacity</dt><dd>{{ provider.relay.maxBlogs }} blog{{ provider.relay.maxBlogs === 1 ? '' : 's' }}</dd></div>
                  <div v-if="provider.relay.endpoint"><dt>Service</dt><dd><a :href="provider.relay.endpoint" target="_blank" rel="noopener noreferrer">{{ provider.relay.endpoint }}</a></dd></div>
                  <template v-if="status">
                    <div><dt>Tenants</dt><dd>{{ status.tenants }}<template v-if="status.capacity.maxTenants"> / {{ status.capacity.maxTenants }} capacity</template></dd></div>
                    <div><dt>Uptime at report</dt><dd>{{ relayUptime }} · v{{ status.version }}</dd></div>
                    <div><dt>Relay resources</dt><dd>{{ Math.round(status.capacity.hp) }} HP · {{ status.capacity.maxRc ? compactRc(status.capacity.maxRc) + ' RC' : 'RC unavailable' }}</dd></div>
                  </template>
                </dl>

                <p class="relay-provider-note">
                  The relay is optional. You can revoke the certificate at any time
                  and return to the normal paywall and manual issuance.
                </p>
              </q-card-section>
            </q-card>

            <q-card flat bordered class="relay-provider-card">
              <q-card-section>
                <h2 class="relay-provider-subtitle">Start the service</h2>
                <q-banner v-if="!loggedInUser" rounded class="relay-provider-banner relay-provider-banner--warning">
                  <template #avatar><q-icon name="login" /></template>
                  Sign in with the Hive account that owns the blog so the payment
                  and the relay certificate use the same account.
                </q-banner>

                <p class="relay-provider-muted">
                  The payment is a direct recurrent HBD transfer to
                  @{{ provider.author }}. Nothing is broadcast until you approve it
                  in the signing queue.
                </p>

                <label class="relay-provider-terms">
                  <q-checkbox v-model="accepted" color="primary" aria-label="I understand the relay subscription terms" />
                  <span>
                    I understand this is a recurring payment of
                    {{ provider.priceLabel }} {{ recurrencePhrase }} to
                    @{{ provider.author }} for 12 payments, and that I can cancel it
                    from <router-link to="/orders">Orders</router-link>.
                  </span>
                </label>

                <div class="relay-provider-actions">
                  <q-btn
                    unelevated
                    no-caps
                    color="primary"
                    :label="'Pay ' + provider.priceLabel + ' ' + recurrencePhrase"
                    :disable="!canPay || queued"
                    @click="pay"
                  />
                  <q-btn flat no-caps label="Manage subscriptions" to="/orders" />
                </div>

                <p v-if="operationError" class="relay-provider-error" role="alert">{{ operationError }}</p>
              </q-card-section>
            </q-card>

            <q-card v-if="queued" flat bordered class="relay-provider-card relay-provider-status" aria-live="polite">
              <q-card-section>
                <h2 class="relay-provider-subtitle">Payment queued — next steps</h2>
                <ol class="relay-provider-steps">
                  <li>Approve the payment in your Hive wallet or signing queue.</li>
                  <li>
                    Authorise <strong>@{{ provider.relay.relayAccount }}</strong> in your
                    Vault dashboard.
                    <q-btn
                      v-if="authorizePath"
                      unelevated
                      no-caps
                      color="primary"
                      class="q-mt-sm"
                      :label="'Connect @' + provider.relay.relayAccount"
                      :to="authorizePath"
                    />
                  </li>
                  <li>
                    Back in the Vault dashboard, click
                    <strong>Send bundle to relay</strong>. The relay finds your payment
                    and accepts the bundle automatically — no email or waiting on the
                    operator.
                    <template v-if="provider.relay.uploadUrl">
                      <a
                        class="relay-provider-link"
                        :href="providerUploadUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open provider upload
                      </a>
                    </template>
                  </li>
                </ol>
                <p class="relay-provider-note">
                  The provider cannot issue a grant until the certificate and bundle
                  arrive. Keep your dashboard available for the first access grant.
                </p>
              </q-card-section>
            </q-card>
          </div>

          <aside class="relay-provider-aside">
            <q-card flat bordered class="relay-provider-card">
              <q-card-section>
                <h2 class="relay-provider-subtitle">Provider signals</h2>
                <dl v-if="trust" class="relay-provider-facts">
                  <div><dt>On Hive</dt><dd>{{ trust.joinedLabel || '—' }}<template v-if="trust.ageLabel"> · {{ trust.ageLabel }}</template></dd></div>
                  <div><dt>Reputation</dt><dd>{{ trust.reputationLabel || '—' }}</dd></div>
                  <div><dt>Posts</dt><dd>{{ trust.postCount === null ? '—' : trust.postCount }}</dd></div>
                  <div><dt>Listing</dt><dd>{{ shortDate(provider.created) }}</dd></div>
                </dl>
                <p v-else class="relay-provider-note">
                  Provider account signals could not be loaded. Review the listing
                  and support link before paying.
                </p>
                <p class="relay-provider-note">
                  Public chain signals, not a buyer-protection rating. The relay
                  holds content-key custody; self-hosting avoids that trust.
                </p>
              </q-card-section>
            </q-card>

            <q-card flat bordered class="relay-provider-card">
              <q-card-section>
                <h2 class="relay-provider-subtitle">Prefer self-custody?</h2>
                <p class="relay-provider-muted">
                  The same relay is open source. Run it on your own host and keep
                  the bundle local.
                </p>
                <a
                  class="relay-provider-button"
                  :href="selfHostUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View the open-source relay
                </a>
                <p class="relay-provider-note">
                  Self-hosting is the recommended path if you can run Node or Docker.
                </p>
              </q-card-section>
            </q-card>

            <q-card v-if="provider.relay.support || provider.relay.docs" flat bordered class="relay-provider-card">
              <q-card-section>
                <h2 class="relay-provider-subtitle">Provider links</h2>
                <ul class="relay-provider-links">
                  <li v-if="provider.relay.support">
                    <a :href="provider.relay.support" target="_blank" rel="noopener noreferrer">Support</a>
                  </li>
                  <li v-if="provider.relay.docs">
                    <a :href="provider.relay.docs" target="_blank" rel="noopener noreferrer">Provider docs</a>
                  </li>
                  <li><router-link to="/relays">Compare providers</router-link></li>
                </ul>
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

.relay-provider-benefits {
  display: grid;
  gap: 0.35rem;
  margin: 0.9rem 0 0;
  padding: 0;
  list-style: none;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
}

.relay-provider-benefits li {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
}

.relay-provider-benefits .q-icon {
  margin-top: 0.12rem;
  color: var(--c-primary);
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

.relay-provider-links {
  display: grid;
  gap: 0.4rem;
  margin: 0.7rem 0 0;
  padding: 0;
  list-style: none;
  font-size: var(--fs-sm);
}

.relay-provider-links a {
  color: var(--c-link);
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
import { fetchAccount, fetchPostContent } from 'src/services/chainData'
import { buildPaymentOperation } from 'src/services/shopCart'
import { buildSellerTrust } from 'src/services/shopSeller'
import { productJsonLd } from 'src/services/hiveMarket'
import { useHiveStore } from 'src/stores/hive'
import { VAULT_RELAY_REPO_URL } from 'src/config/relay'
import {
  isRelayProviderAvailable,
  parseRelayAccountStatus,
  parseRelayProvider,
  relayProviderAuthorizePath,
  relayProviderBilling,
  relayProviderPeriod,
  relayProviderStatusLabel
} from 'src/services/vaultRelayProvider'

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
      status: null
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
      return this.provider ? 'every ' + relayProviderPeriod(this.provider) : 'each period'
    },
    onboardingLabel () {
      return this.provider && this.provider.relay.onboarding === 'upload'
        ? 'Upload portal'
        : 'Operator handoff'
    },
    operation () {
      if (!this.provider || !this.loggedInUser) return null
      return buildPaymentOperation(this.provider, 1, this.loggedInUser, { executions: 12 })
    },
    canPay () {
      return Boolean(this.loggedInUser && this.provider && this.accepted && this.operation && !this.queued)
    },
    authorizePath () {
      return relayProviderAuthorizePath(this.provider, this.loggedInUser)
    },
    statusLabel () {
      return relayProviderStatusLabel(this.status)
    },
    relayUptime () {
      const seconds = Number(this.status && this.status.uptimeSeconds) || 0
      if (seconds < 3600) return Math.max(1, Math.round(seconds / 60)) + 'm'
      if (seconds < 86400) return Math.round(seconds / 3600) + 'h'
      return Math.round(seconds / 86400) + 'd'
    },
    providerUploadUrl () {
      if (!this.provider || !this.provider.relay.uploadUrl) return ''
      if (!this.loggedInUser) return this.provider.relay.uploadUrl
      const url = new URL(this.provider.relay.uploadUrl)
      url.searchParams.set('blog', this.loggedInUser)
      return url.toString()
    }
  },
  created () {
    this.load()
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
        if (!provider) throw new Error('That post is not a relay provider listing.')
        if (!isRelayProviderAvailable(provider)) {
          throw new Error('This relay listing is not currently accepting new creators.')
        }
        this.provider = provider
        fetchAccount(provider.relay.relayAccount).then(account => {
          this.status = parseRelayAccountStatus(account)
        }).catch(() => {})
        try {
          this.providerAccount = await fetchAccount(provider.author)
        } catch {
          this.providerAccount = null
        }
        this.updateMeta()
      } catch (error) {
        this.error = error && error.message ? error.message : 'The relay plan could not be loaded.'
      } finally {
        this.loading = false
      }
    },
    pay () {
      this.operationError = ''
      if (!this.canPay) return
      this.$hiveStore.addToQueue([this.loggedInUser, 'active', this.operation])
      this.queued = true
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
        title: this.provider.title + ' — Vault relay',
        description: relayProviderBilling(this.provider) + ' managed Banksia Vault relay by @' + this.provider.author + '.',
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
