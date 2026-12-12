<template>
  <q-page class="domains-page">
    <div class="domains-shell">
      <nav class="domains-crumb" aria-label="Breadcrumb">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>Custom domains</span>
      </nav>

      <header class="domains-head">
        <p class="domains-kicker">Blog hosting</p>
        <h1 class="domains-title">Use your own domain for your Banksia blog.</h1>
        <p class="domains-lede">
          Keep your registrar and DNS. Banksia serves the same read-only blog,
          themes, RSS and sitemap on your hostname, and manages the HTTPS
          certificate. This is a hosting subscription, not a domain sale.
        </p>
      </header>

      <q-banner v-if="!loggedInUser" rounded class="domains-banner">
        <template #avatar><q-icon name="login" /></template>
        Sign in with the Hive account that owns the blog to attach a custom domain.
      </q-banner>

      <q-banner v-else-if="requestedAccount && !canManage" rounded class="domains-banner domains-banner--warning">
        <template #avatar><q-icon name="info" /></template>
        You are signed in as <strong>@{{ loggedInUser }}</strong>. Sign in as
        <strong>@{{ requestedAccount }}</strong> to manage this blog.
      </q-banner>

      <q-banner v-if="error" rounded class="domains-banner domains-banner--error" role="alert">
        <template #avatar><q-icon name="error" /></template>
        {{ error }}
      </q-banner>

      <q-banner v-if="productsError" rounded class="domains-banner domains-banner--info" role="status">
        <template #avatar><q-icon name="cloud_off" /></template>
        {{ productsError }}
      </q-banner>

      <q-banner v-if="notice" rounded class="domains-banner domains-banner--info" role="status">
        <template #avatar><q-icon name="info" /></template>
        {{ notice }}
      </q-banner>

      <div role="status" v-if="loading" class="domains-loading" aria-busy="true" aria-label="Loading custom domains">
        <q-skeleton type="rect" height="120px" />
        <q-skeleton type="rect" height="180px" class="q-mt-md" />
      </div>

      <template v-else-if="canManage">
        <q-card flat bordered class="domains-card">
          <q-card-section>
            <div class="domains-section-head">
              <div>
                <h2 class="domains-section-title">Your blog</h2>
                <p class="domains-muted">
                  Free address: <a :href="freeAddress">{{ freeAddress }}</a>
                </p>
              </div>
              <q-btn flat no-caps color="primary" label="Blog settings" :to="settingsUrl" />
            </div>
            <p v-if="currentDomain" class="domains-current">
              On-chain custom domain: <strong>{{ currentDomain }}</strong>
            </p>
            <p v-else class="domains-muted">
              No custom domain is declared on chain yet.
            </p>
            <p v-if="!claimed" class="domains-warning">
              Claim the free blog before attaching a domain.
              <router-link to="/blogs">Claim a blog</router-link>
            </p>
          </q-card-section>
        </q-card>

        <q-card flat bordered class="domains-card">
          <q-card-section>
            <h2 class="domains-section-title">1. Declare the domain</h2>
            <p class="domains-muted">
              Enter a bare hostname. A subdomain such as <code>blog.example.com</code>
              or an apex such as <code>example.com</code> both work.
            </p>
            <div class="domains-form">
              <q-input
                v-model="formHost"
                outlined
                dense
                label="Domain"
                placeholder="blog.example.com"
                hint="No https://, no path and no wildcard."
                :disable="busy || !claimed"
                @keyup.enter="saveDomain"
              />
              <q-btn
                unelevated
                no-caps
                color="primary"
                label="Save on chain"
                :loading="busy"
                :disable="!canSave"
                @click="saveDomain"
              />
            </div>
            <p class="domains-hint">
              Saving queues a posting-key <code>account_update2</code>. The
              custom-domain service can only claim the hostname after that
              transaction confirms.
            </p>
          </q-card-section>
        </q-card>

        <q-card v-if="formHost" flat bordered class="domains-card">
          <q-card-section>
            <div class="domains-section-head">
              <div>
                <h2 class="domains-section-title">2. Point DNS at Banksia</h2>
                <p class="domains-muted">
                  Create one of these at your DNS provider. Leave the record
                  DNS-only while the certificate is issued.
                </p>
              </div>
              <q-btn flat no-caps color="primary" icon="refresh" label="Check DNS" :loading="checking" @click="verifyDns" />
            </div>

            <div v-if="dnsInstructions" class="domains-dns">
              <div v-if="dnsInstructions.cname" class="domains-dns__row">
                <span class="domains-dns__type">{{ dnsInstructions.cname.type }}</span>
                <code class="domains-dns__name">{{ dnsInstructions.cname.name }}</code>
                <code class="domains-dns__value">{{ dnsInstructions.cname.value }}</code>
                <q-btn flat dense no-caps icon="content_copy" aria-label="Copy CNAME value" @click="copy(dnsInstructions.cname.value)" />
              </div>
              <div v-for="record in dnsInstructions.addresses" :key="record.type + record.value" class="domains-dns__row">
                <span class="domains-dns__type">{{ record.type }}</span>
                <code class="domains-dns__name">{{ record.name }}</code>
                <code class="domains-dns__value">{{ record.value }}</code>
                <q-btn flat dense no-caps icon="content_copy" aria-label="Copy address" @click="copy(record.value)" />
              </div>
              <div v-if="dnsInstructions.txt" class="domains-dns__row">
                <span class="domains-dns__type">{{ dnsInstructions.txt.type }}</span>
                <code class="domains-dns__name">{{ dnsInstructions.txt.name }}</code>
                <code class="domains-dns__value">{{ dnsInstructions.txt.value }}</code>
                <q-btn flat dense no-caps icon="content_copy" aria-label="Copy TXT value" @click="copy(dnsInstructions.txt.value)" />
              </div>
              <p class="domains-hint">{{ dnsInstructions.note }}</p>
              <p v-if="!dnsInstructions.addresses.length" class="domains-warning">
                The operator has not published ingress addresses yet, so apex
                domains cannot be verified. Use the CNAME for a subdomain.
              </p>
            </div>
            <p v-else class="domains-muted">Enter a valid hostname to see the records.</p>

            <div v-if="selectedClaim" class="domains-dns-state" :class="{ 'domains-dns-state--ok': selectedClaim.dnsOk }">
              <q-icon :name="selectedClaim.dnsOk ? 'check_circle' : 'pending'" size="18px" />
              <span v-if="selectedClaim.dnsOk">DNS resolves to the Banksia ingress.</span>
              <span v-else>{{ selectedClaim.dnsError || 'DNS has not been verified yet.' }}</span>
              <span v-if="selectedClaim.dnsCheckedAt" class="domains-dns-state__time">
                Checked {{ formatDate(selectedClaim.dnsCheckedAt) }}
              </span>
            </div>
          </q-card-section>
        </q-card>

        <q-card v-if="formHost" flat bordered class="domains-card">
          <q-card-section>
            <h2 class="domains-section-title">3. Subscribe</h2>
            <div class="domains-plans" role="group" aria-label="Billing plan">
              <button
                v-for="plan in planOptions"
                :key="plan.id"
                type="button"
                class="domains-plan-option"
                :class="{ 'domains-plan-option--active': plan.id === selectedPlanId }"
                :disabled="!plan.loaded || busy"
                @click="selectPlan(plan.id)"
              >
                <strong>{{ plan.label }}</strong>
                <span>{{ plan.priceLabel }}</span>
                <small v-if="!plan.loaded">Not published yet</small>
                <small v-else-if="!plan.available">Not accepting payments</small>
              </button>
            </div>
            <div v-if="!product" class="domains-warning">
              This plan is not published yet, so payment is disabled. The
              operator must publish <code>{{ selectedPlan && selectedPlan.productRef }}</code>.
            </div>
            <div v-else-if="product.status !== 1" class="domains-warning">
              This plan is not accepting payments yet. The operator can enable it
              after the custom-domain edge has been tested.
            </div>
            <template v-else>
              <div class="domains-plan">
                <div>
                  <strong>{{ planSummary.priceLabel }}</strong>
                  <span class="domains-muted"> per {{ planSummary.periodLabel }}</span>
                </div>
                <div class="domains-muted">
                  <template v-if="planSummary.oneTime">
                    One prepaid {{ planSummary.periodLabel }}; no recurring transfer.
                  </template>
                  <template v-else>
                    First {{ planSummary.periodLabel }} now, then
                    {{ planSummary.scheduledPayments }} scheduled payments
                    ({{ planSummary.totalPayments }} total).
                  </template>
                </div>
              </div>

              <div v-if="selectedClaim && selectedClaim.status === 'released'" class="domains-warning">
                This hostname is released. Use Check DNS to reclaim it once the
                on-chain declaration and TXT proof still match, then pay.
              </div>

              <div v-else-if="selectedClaim && !selectedClaim.dnsOk" class="domains-warning">
                Verify DNS before paying. The payment activates the hostname, but
                the certificate cannot issue until the records reach Banksia.
              </div>

              <div v-if="selectedClaim && selectedClaim.status === 'active'" class="domains-active-note">
                <q-icon name="check_circle" color="positive" size="18px" />
                <span>
                  This hostname is active. Check the paid-through date above and
                  renew before it ends. The first visit to
                  <a :href="'https://' + selectedClaim.host" target="_blank" rel="noopener noreferrer">{{ selectedClaim.host }}</a>
                  triggers certificate issuance.
                </span>
              </div>
              <template v-else>
                <div class="domains-review">
                  <p>
                    Pay <strong>@{{ config.seller }}</strong> directly. Banksia
                    takes no custody of the payment.
                    <template v-if="planSummary.oneTime">
                      One transfer covers the full prepaid year; no recurring
                      transfer is created.
                    </template>
                    <template v-else>
                      The first transfer activates the domain; the recurring
                      transfer renews it monthly.
                    </template>
                  </p>
                  <p class="domains-muted">
                    {{ planSummary.oneTime ? 'Memo for the payment:' : 'Memo for both operations:' }}
                  </p>
                  <code class="domains-memo">{{ paymentMemo }}</code>
                </div>
                <q-checkbox
                  v-model="accepted"
                  dense
                  class="domains-check"
                  :label="planSummary.oneTime
                    ? 'I understand this is a one-time prepaid annual payment and that the blog is read-only on the custom domain.'
                    : 'I understand this is a recurring HBD payment and that the blog is read-only on the custom domain.'"
                />
                <div class="domains-actions">
                  <q-btn
                    unelevated
                    no-caps
                    color="primary"
                    :label="planSummary.oneTime ? 'Queue annual payment' : 'Queue first payment and renewal'"
                    :disable="!canPay"
                    :loading="paying"
                    @click="pay"
                  />
                  <q-btn
                    v-if="selectedClaim"
                    flat
                    no-caps
                    color="primary"
                    label="Check status"
                    :loading="checking"
                    @click="refreshStatus"
                  />
                </div>
                <p v-if="paymentQueued" class="domains-waiting">
                  Waiting for the payment to reach Hive. This page will update
                  automatically.
                </p>
              </template>
            </template>
          </q-card-section>
        </q-card>

        <q-card v-if="selectedClaim && selectedClaim.paidThrough" flat bordered class="domains-card domains-renewal-card">
          <q-card-section>
            <div class="domains-section-head">
              <div>
                <h2 class="domains-section-title">Renewal</h2>
                <p class="domains-muted">
                  {{ statusLabel(selectedClaim.status) }} · paid through
                  {{ formatDate(selectedClaim.paidThrough) }}
                  <span v-if="daysRemaining !== null"> · {{ daysRemaining }} days remaining</span>
                </p>
              </div>
              <q-btn flat no-caps color="primary" icon="refresh" label="Refresh" :loading="renewalLoading" @click="refreshRenewal()" />
            </div>

            <div v-if="selectedRecurring" class="domains-renewal-note">
              <q-icon name="autorenew" color="positive" size="18px" />
              <span>
                Recurring plan active: {{ selectedRecurring.amount }} every
                {{ recurrenceLabel(selectedRecurring.recurrenceHours) }}.
                <template v-if="selectedRecurring.nextExecution">
                  Next payment {{ formatDate(selectedRecurring.nextExecution) }}.
                </template>
                <template v-if="selectedRecurring.remainingExecutions !== null">
                  {{ selectedRecurring.remainingExecutions }} payments remain.
                </template>
              </span>
            </div>
            <div v-else-if="claimProduct && !claimProduct.oneTime" class="domains-warning">
              No active recurring payment plan. The domain will lapse unless you
              renew manually or set one up.
            </div>
            <div v-else class="domains-muted">
              This is a prepaid annual plan. Renew manually before the paid year ends.
            </div>
            <div v-if="recurringError" class="domains-warning">{{ recurringError }}</div>

            <div v-if="manualOperation" class="domains-renewal-actions">
              <p class="domains-muted">
                Add one {{ claimProduct && claimProduct.oneTime ? 'year' : 'month' }}
                for {{ claimProduct && claimProduct.priceLabel }}.
                <template v-if="projectedPaidThrough !== null">
                  <template v-if="renewalKeepsRemaining">
                    Your remaining {{ daysRemaining }}
                    {{ daysRemaining === 1 ? 'day is' : 'days are' }} kept.
                  </template>
                  Paid through moves from
                  {{ formatDate(selectedClaim.paidThrough) }} to
                  <strong>{{ formatDate(projectedPaidThrough) }}</strong>
                  ({{ projectedDaysRemaining }}
                  {{ projectedDaysRemaining === 1 ? 'day' : 'days' }} remaining).
                </template>
                <template v-else>
                  The paid-through date extends from the current period.
                </template>
              </p>
              <code class="domains-memo">{{ manualOperation[1].memo }}</code>
              <q-checkbox
                v-model="renewAccepted"
                dense
                class="domains-check"
                :label="'I understand this is a manual HBD payment to @' + config.seller + '.'"
              />
              <q-checkbox
                v-if="recurringOperation && !selectedRecurring"
                v-model="recurringAccepted"
                dense
                class="domains-check"
                label="I understand this creates a recurring HBD payment for this domain."
              />
              <div class="domains-actions">
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  label="Queue manual renewal"
                  :disable="!canManualRenew"
                  :loading="paying"
                  @click="renewManually"
                />
                <q-btn
                  v-if="recurringOperation && !selectedRecurring"
                  flat
                  no-caps
                  color="primary"
                  label="Set up monthly renewals"
                  :disable="!canSetRecurring"
                  :loading="paying"
                  @click="setUpRecurring"
                />
              </div>
              <div v-if="recurringAfterExpiry" class="domains-warning">
                The first automatic payment ({{ formatDateTime(recurringFirstPaymentAt) }})
                would arrive after your paid-through date
                ({{ formatDateTime(selectedClaim.paidThrough) }}). Add time manually
                first, then set up renewals, so the domain does not drop into its
                grace period.
              </div>
            </div>
          </q-card-section>
        </q-card>

        <q-card flat bordered class="domains-card">
          <q-card-section>
            <div class="domains-section-head">
              <div>
                <h2 class="domains-section-title">Your domains</h2>
                <p class="domains-muted">Claims attached to @{{ requestedAccount }}.</p>
              </div>
              <q-btn flat no-caps color="primary" icon="refresh" label="Refresh" :loading="loading" @click="load" />
            </div>

            <div v-if="!claims.length" class="domains-empty">
              No custom domains yet. Declare one above to begin.
            </div>
            <div v-for="claim in claims" :key="claim.host" class="domains-claim">
              <div class="domains-claim__main">
                <div class="domains-claim__title">
                  <strong>{{ claim.host }}</strong>
                  <q-badge outline :color="statusColor(claim.status)">{{ statusLabel(claim.status) }}</q-badge>
                </div>
                <p class="domains-muted">{{ statusDescription(claim.status) }}</p>
                <p class="domains-muted">{{ planLabel(claim.product) }} plan.</p>
                <p v-if="claim.paidThrough" class="domains-muted">
                  Paid through {{ formatDate(claim.paidThrough) }}.
                </p>
                <p v-if="claim.status === 'released'" class="domains-muted">
                  No longer served. You can declare it again if you still control it.
                </p>
              </div>
              <div class="domains-claim__actions">
                <q-btn flat dense no-caps color="primary" label="Select" @click="selectHost(claim.host)" />
                <q-btn flat dense no-caps label="Check" :loading="checking" @click="checkHost(claim.host)" />
                <q-btn
                  v-if="claim.account === requestedAccount"
                  flat
                  dense
                  no-caps
                  color="negative"
                  label="Remove on chain"
                  :disable="busy"
                  @click="releaseDomain(claim.host)"
                />
              </div>
            </div>
          </q-card-section>
        </q-card>
      </template>
    </div>
  </q-page>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { fetchAccount, fetchPostContent } from 'src/services/chain/chainData'
import { blogBaseUrl } from 'src/services/blog/blogHost'
import { readBlogSettings, updateBlog } from 'src/services/blog/blogSettings'
import { pollWhileVisible } from 'src/services/polling'
import { useHiveStore } from 'src/stores/hive'
import {
  CUSTOM_DOMAIN_API,
  CUSTOM_DOMAIN_CNAME_TARGET,
  CUSTOM_DOMAIN_EXECUTIONS,
  CUSTOM_DOMAIN_GRACE_HOURS,
  CUSTOM_DOMAIN_INGRESS_IPV4,
  CUSTOM_DOMAIN_INGRESS_IPV6,
  CUSTOM_DOMAIN_PLANS,
  CUSTOM_DOMAIN_PRODUCT_REF,
  CUSTOM_DOMAIN_RECURRENCE_HOURS,
  CUSTOM_DOMAIN_SELLER,
  CUSTOM_DOMAIN_STATUS_DESCRIPTIONS,
  CUSTOM_DOMAIN_STATUS_LABELS
} from 'src/config/customDomains'
import {
  buildCustomDomainManualPayment,
  buildCustomDomainPaymentOperations,
  buildCustomDomainRecurringOperation,
  customDomainDnsInstructions,
  customDomainPaymentSummary,
  customDomainRecurringPlan,
  normalizeCustomHost,
  parseCustomDomainProduct,
  parseCustomDomainProductRef,
  projectCustomDomainPaidThrough
} from 'src/services/customDomains'

const POLL_MS = 10_000

export default {
  name: 'CustomDomainsPage',
  data () {
    return {
      loading: true,
      busy: false,
      checking: false,
      paying: false,
      error: '',
      notice: '',
      accepted: false,
      paymentQueued: false,
      config: {
        seller: CUSTOM_DOMAIN_SELLER,
        product: CUSTOM_DOMAIN_PRODUCT_REF,
        products: [...CUSTOM_DOMAIN_PLANS],
        cnameTarget: CUSTOM_DOMAIN_CNAME_TARGET,
        ingressIpv4: [...CUSTOM_DOMAIN_INGRESS_IPV4],
        ingressIpv6: [...CUSTOM_DOMAIN_INGRESS_IPV6],
        recurrenceHours: CUSTOM_DOMAIN_RECURRENCE_HOURS,
        executions: CUSTOM_DOMAIN_EXECUTIONS,
        graceHours: CUSTOM_DOMAIN_GRACE_HOURS
      },
      account: null,
      settings: null,
      claimed: false,
      claims: [],
      products: {},
      productsError: '',
      recurring: [],
      recurringLoading: false,
      renewalLoading: false,
      recurringError: '',
      selectedPlanId: 'monthly',
      renewAccepted: false,
      recurringAccepted: false,
      loadSeq: 0,
      reloadTimer: null,
      formHost: '',
      claimTimer: null,
      claimPolls: 0,
      statusTimer: null,
      statusPolls: 0,
      releaseTimer: null,
      releasePolls: 0,
      releaseHost: ''
    }
  },
  computed: {
    loggedInUser () {
      return useHiveStore().user.username || ''
    },
    requestedAccount () {
      const query = String(this.$route.query.account || '').toLowerCase()
      return query || String(this.loggedInUser || '').toLowerCase()
    },
    canManage () {
      return Boolean(this.loggedInUser && this.requestedAccount === this.loggedInUser)
    },
    freeAddress () {
      return this.requestedAccount ? blogBaseUrl(this.requestedAccount) : ''
    },
    settingsUrl () {
      return '/customise/blog?account=' + encodeURIComponent(this.requestedAccount)
    },
    currentDomain () {
      return String(this.settings && this.settings.customDomain || '').toLowerCase()
    },
    normalizedHost () {
      return normalizeCustomHost(this.formHost)
    },
    dnsInstructions () {
      return this.normalizedHost
        ? customDomainDnsInstructions(this.normalizedHost, {
            account: this.requestedAccount,
            cnameTarget: this.config.cnameTarget,
            ingressIpv4: this.config.ingressIpv4,
            ingressIpv6: this.config.ingressIpv6
          })
        : null
    },
    planOptions () {
      const entries = Array.isArray(this.config.products) && this.config.products.length
        ? this.config.products
        : CUSTOM_DOMAIN_PLANS
      return entries.map(entry => {
        const product = this.products[entry.id] || null
        const fallback = CUSTOM_DOMAIN_PLANS.find(plan => plan.id === entry.id) || {}
        return {
          ...fallback,
          ...entry,
          product,
          productRef: entry.product || fallback.product,
          oneTime: entry.oneTime === undefined ? fallback.oneTime === true : entry.oneTime === true,
          priceLabel: product ? product.priceLabel : (entry.price || fallback.price),
          loaded: Boolean(product),
          available: Boolean(product && product.status === 1)
        }
      })
    },
    selectedPlan () {
      return this.planOptions.find(plan => plan.id === this.selectedPlanId) || this.planOptions[0] || null
    },
    product () {
      return this.selectedPlan && this.selectedPlan.product
    },
    planSummary () {
      return customDomainPaymentSummary(this.product)
    },
    paymentOperations () {
      if (!this.canManage || !this.product || !this.normalizedHost) return []
      return buildCustomDomainPaymentOperations({
        product: this.product,
        buyer: this.loggedInUser,
        blog: this.requestedAccount,
        host: this.normalizedHost,
        seller: this.config.seller
      })
    },
    paymentMemo () {
      return this.paymentOperations.length ? this.paymentOperations[0][1].memo : ''
    },
    selectedClaim () {
      if (!this.normalizedHost) return null
      return this.claims.find(claim => claim.host === this.normalizedHost) || null
    },
    claimProduct () {
      const claim = this.selectedClaim
      if (!claim) return null
      const plan = this.planOptions.find(item => item.productRef === claim.product)
      return plan ? plan.product : null
    },
    selectedRecurring () {
      const claim = this.selectedClaim
      if (!claim) return null
      return customDomainRecurringPlan(this.recurring, {
        seller: this.config.seller,
        account: this.requestedAccount,
        host: claim.host
      })
    },
    daysRemaining () {
      const claim = this.selectedClaim
      if (!claim || !claim.paidThrough) return null
      const end = Date.parse(claim.paidThrough)
      if (!Number.isFinite(end)) return null
      return Math.max(0, Math.ceil((end - Date.now()) / (24 * 60 * 60 * 1000)))
    },
    renewalPeriodHours () {
      const hours = Number(this.claimProduct && this.claimProduct.recurrenceHours)
      return Number.isFinite(hours) && hours > 0 ? hours : null
    },
    /**
     * Mirrors the service: a payment is added to the end of the current paid
     * period when that period is still in the future, otherwise to now. The
     * manual renewal always buys exactly one period.
     */
    projectedPaidThrough () {
      const claim = this.selectedClaim
      if (!claim || !claim.paidThrough || !this.renewalPeriodHours) return null
      return projectCustomDomainPaidThrough(claim, {
        recurrenceHours: this.renewalPeriodHours,
        periods: 1
      })
    },
    projectedDaysRemaining () {
      if (this.projectedPaidThrough === null) return null
      return Math.max(0, Math.ceil((this.projectedPaidThrough - Date.now()) / (24 * 60 * 60 * 1000)))
    },
    renewalKeepsRemaining () {
      return Number(this.daysRemaining) > 0
    },
    manualOperation () {
      const claim = this.selectedClaim
      if (!claim || !this.canManage || !this.claimProduct) return null
      return buildCustomDomainManualPayment({
        product: this.claimProduct,
        buyer: this.loggedInUser,
        blog: this.requestedAccount,
        host: claim.host,
        seller: this.config.seller
      })
    },
    recurringOperation () {
      const claim = this.selectedClaim
      if (!claim || !this.canManage || !this.claimProduct) return null
      return buildCustomDomainRecurringOperation({
        product: this.claimProduct,
        buyer: this.loggedInUser,
        blog: this.requestedAccount,
        host: claim.host,
        seller: this.config.seller
      })
    },
    recurringFirstPaymentAt () {
      const operation = this.recurringOperation
      if (!operation) return null
      const hours = Number(operation[1] && operation[1].recurrence)
      if (!Number.isFinite(hours) || hours <= 0) return null
      return Date.now() + hours * 60 * 60 * 1000
    },
    recurringAfterExpiry () {
      const claim = this.selectedClaim
      const first = this.recurringFirstPaymentAt
      if (!claim || !claim.paidThrough || !first) return false
      const end = Date.parse(claim.paidThrough)
      return Number.isFinite(end) && first > end
    },
    canManualRenew () {
      const claim = this.selectedClaim
      return Boolean(
        this.canManage &&
        this.renewAccepted &&
        claim &&
        claim.paidThrough &&
        claim.status !== 'released' &&
        claim.dnsOk === true &&
        this.claimProduct &&
        this.claimProduct.status === 1 &&
        this.manualOperation &&
        !this.paying
      )
    },
    canSetRecurring () {
      const claim = this.selectedClaim
      return Boolean(
        this.canManage &&
        claim &&
        claim.status !== 'released' &&
        claim.dnsOk === true &&
        this.claimProduct &&
        this.claimProduct.status === 1 &&
        !this.claimProduct.oneTime &&
        !this.selectedRecurring &&
        this.recurringAccepted &&
        this.recurringOperation &&
        !this.paying
      )
    },
    canSave () {
      return Boolean(
        this.canManage &&
        this.claimed &&
        this.normalizedHost &&
        this.normalizedHost !== this.currentDomain &&
        !this.busy
      )
    },
    canPay () {
      return Boolean(
        this.canManage &&
        this.accepted &&
        this.product &&
        this.product.status === 1 &&
        this.selectedClaim &&
        this.selectedClaim.status !== 'released' &&
        this.selectedClaim.product === (this.selectedPlan && this.selectedPlan.productRef) &&
        this.selectedClaim.dnsOk === true &&
        this.paymentOperations.length &&
        !this.paying &&
        !this.paymentQueued
      )
    }
  },
  watch: {
    formHost (value) {
      this.accepted = false
      const host = normalizeCustomHost(value)
      if (host && host !== value) this.formHost = host
    },
    loggedInUser () {
      this.scheduleReload()
    },
    requestedAccount () {
      this.scheduleReload()
    }
  },
  created () {
    this.updateMeta()
    this.load()
  },
  beforeUnmount () {
    this.stopClaimPoll()
    this.stopStatusPoll()
    this.stopReleasePoll()
    if (this.reloadTimer) clearTimeout(this.reloadTimer)
  },
  methods: {
    async api (path, { method = 'GET', body } = {}) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
      const timer = controller ? setTimeout(() => controller.abort(), 12_000) : null
      try {
        const response = await fetch(CUSTOM_DOMAIN_API + path, {
          method,
          headers: body ? { 'content-type': 'application/json' } : undefined,
          body: body ? JSON.stringify(body) : undefined,
          signal: controller ? controller.signal : undefined
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          const error = new Error(data.error || 'The custom-domain service could not complete that request.')
          error.code = data.code || ''
          error.status = response.status
          throw error
        }
        return data
      } finally {
        if (timer) clearTimeout(timer)
      }
    },
    scheduleReload () {
      if (this.reloadTimer) clearTimeout(this.reloadTimer)
      this.reloadTimer = setTimeout(() => {
        this.reloadTimer = null
        this.load()
      }, 50)
    },
    async load () {
      const seq = ++this.loadSeq
      this.stopClaimPoll()
      this.stopStatusPoll()
      this.stopReleasePoll()
      this.loading = true
      this.error = ''
      this.notice = ''
      this.paymentQueued = false
      this.renewAccepted = false
      const accountName = this.requestedAccount
      this.account = null
      this.settings = null
      this.claimed = false
      this.claims = []
      this.products = {}
      this.recurring = []
      this.recurringError = ''
      this.recurringLoading = false
      this.renewalLoading = false
      if (!accountName) {
        this.loading = false
        return
      }
      try {
        const [configResult, accountResult] = await Promise.allSettled([
          this.api('/config'),
          fetchAccount(accountName)
        ])
        if (seq !== this.loadSeq) return
        if (configResult.status === 'fulfilled' && configResult.value) {
          this.config = { ...this.config, ...configResult.value }
        } else {
          this.notice = 'The custom-domain service is not reachable yet. The on-chain declaration still works; payment and DNS status will appear when the service is up.'
        }
        if (seq !== this.loadSeq) return
        if (accountResult.status === 'fulfilled' && accountResult.value) {
          this.account = accountResult.value
          const read = readBlogSettings(accountResult.value)
          this.settings = read.settings
          this.claimed = read.claimed === true
          this.formHost = this.currentDomain || this.formHost
        } else {
          this.error = 'That Hive account could not be loaded.'
        }
        if (this.canManage) {
          try {
            const result = await this.api('/list?account=' + encodeURIComponent(accountName))
            if (seq !== this.loadSeq) return
            this.claims = Array.isArray(result.claims) ? result.claims : []
          } catch {
            if (seq !== this.loadSeq) return
            this.claims = []
          }
        }
        if (seq !== this.loadSeq) return
        await this.loadProducts(seq)
        if (seq !== this.loadSeq) return
        await this.loadRecurring(seq)
      } catch (error) {
        if (seq === this.loadSeq) {
          this.error = error && error.message ? error.message : 'The custom-domain page could not be loaded.'
        }
      } finally {
        if (seq === this.loadSeq) this.loading = false
      }
    },
    async loadProducts (seq = this.loadSeq) {
      const entries = Array.isArray(this.config.products) && this.config.products.length
        ? this.config.products
        : CUSTOM_DOMAIN_PLANS
      const loaded = {}
      const failed = []
      await Promise.all(entries.map(async entry => {
        const ref = parseCustomDomainProductRef(entry.product)
        if (!ref) return
        try {
          const post = await fetchPostContent(ref.author, ref.permlink)
          const product = parseCustomDomainProduct(post)
          if (product && product.author === this.config.seller) loaded[entry.id] = product
        } catch {
          failed.push(entry.id)
        }
      }))
      if (seq !== this.loadSeq) return
      this.products = loaded
      this.productsError = failed.length
        ? 'Some plan details could not be loaded from Hive. Refresh, or try again when a node responds.'
        : ''
      if (!loaded[this.selectedPlanId] && loaded.monthly) this.selectedPlanId = 'monthly'
    },
    async loadRecurring (seq = this.loadSeq) {
      if (!this.canManage || !this.loggedInUser) {
        this.recurring = []
        return
      }
      this.recurringLoading = true
      this.recurringError = ''
      try {
        const api = this.$hive && this.$hive.api
        if (!api || typeof api.callAsync !== 'function') {
          this.recurring = []
          return
        }
        const result = await api.callAsync('condenser_api.find_recurrent_transfers', [this.loggedInUser])
        const rows = Array.isArray(result)
          ? result
          : (result && Array.isArray(result.transfers) ? result.transfers : [])
        if (seq !== this.loadSeq) return
        this.recurring = rows
      } catch {
        if (seq === this.loadSeq) {
          this.recurring = []
          this.recurringError = 'Existing recurring payments could not be read from Hive.'
        }
      } finally {
        if (seq === this.loadSeq) this.recurringLoading = false
      }
    },
    async saveDomain () {
      this.error = ''
      this.notice = ''
      if (!this.canSave || !this.account) {
        if (!this.normalizedHost) this.error = 'Enter a bare hostname such as blog.example.com.'
        return
      }
      this.busy = true
      try {
        const result = updateBlog(this.account, {
          ...this.settings,
          customDomain: this.normalizedHost
        })
        if (!result.ok || !result.operation) {
          this.error = result.error || 'The domain could not be saved in the blog metadata.'
          return
        }
        useHiveStore().addToQueue([this.loggedInUser, 'posting', result.operation])
        this.settings = result.settings
        this.formHost = this.normalizedHost
        this.notice = 'The on-chain declaration is queued. After it confirms, Banksia will verify DNS and create the claim.'
        this.startClaimPoll()
        this.claimDomain({ silent: true })
      } catch (error) {
        this.error = error && error.message ? error.message : 'The domain could not be saved.'
      } finally {
        this.busy = false
      }
    },
    startClaimPoll () {
      this.stopClaimPoll()
      this.claimPolls = 0
      if (typeof window === 'undefined') return
      this.claimTimer = pollWhileVisible(async () => {
        this.claimPolls += 1
        const done = await this.claimDomain({ silent: true })
        if (done || this.claimPolls >= 18) this.stopClaimPoll()
      }, POLL_MS, { immediate: false })
      this.claimTimer.start()
    },
    stopClaimPoll () {
      if (this.claimTimer) this.claimTimer.stop()
      this.claimTimer = null
    },
    async claimDomain ({ silent = false } = {}) {
      if (!this.canManage || !this.normalizedHost) return false
      if (!silent) {
        this.checking = true
        this.error = ''
      }
      try {
        const result = await this.api('/claim', {
          method: 'POST',
          body: {
            host: this.normalizedHost,
            account: this.requestedAccount,
            product: this.selectedPlan ? this.selectedPlan.productRef : this.config.product
          }
        })
        if (result.claim) this.upsertClaim(result.claim)
        if (!silent) this.notice = 'The hostname is claimed. Point DNS at Banksia, then subscribe.'
        return true
      } catch (error) {
        if (error.code === 'onchain_pending') {
          this.notice = 'Waiting for the on-chain declaration to confirm. This page will keep checking.'
          return false
        }
        if (error.code === 'blog_unclaimed') {
          this.error = 'Claim the free blog before attaching a custom domain.'
          return false
        }
        if (error.code === 'dns_pending') {
          this.notice = error.message
          return false
        }
        if (!silent) this.error = error.message
        return false
      } finally {
        if (!silent) this.checking = false
      }
    },
    async verifyDns () {
      if (!this.normalizedHost || !this.canManage) return false
      this.checking = true
      this.error = ''
      try {
        if (!this.selectedClaim || this.selectedClaim.status === 'released') {
          const created = await this.claimDomain({ silent: true })
          if (!created) return false
        }
        const result = await this.api('/verify', {
          method: 'POST',
          body: { host: this.normalizedHost }
        })
        if (result.claim) this.upsertClaim(result.claim)
        this.notice = result.claim && result.claim.dnsOk
          ? 'DNS is verified. You can subscribe now.'
          : 'DNS has not reached Banksia yet. Check the records and try again in a few minutes.'
        return Boolean(result.claim && result.claim.dnsOk)
      } catch (error) {
        this.error = error.message
        return false
      } finally {
        this.checking = false
      }
    },
    async pay () {
      if (!this.canPay) return
      this.paying = true
      this.error = ''
      try {
        for (const operation of this.paymentOperations) {
          useHiveStore().addToQueue([this.loggedInUser, 'active', operation])
        }
        this.paymentQueued = true
        this.notice = 'Payment operations queued. Approve both in your wallet; the domain activates after the first transfer reaches Hive.'
        this.startStatusPoll()
      } catch (error) {
        this.error = error && error.message ? error.message : 'The payment could not be queued.'
      } finally {
        this.paying = false
      }
    },
    startStatusPoll ({ untilPaidThrough = '' } = {}) {
      this.stopStatusPoll()
      this.statusPolls = 0
      if (typeof window === 'undefined') return
      const baseline = String(untilPaidThrough || '')
      this.statusTimer = pollWhileVisible(async () => {
        this.statusPolls += 1
        await this.refreshStatus({ silent: true })
        const claim = this.selectedClaim
        // A renewal keeps the claim active, so "active" cannot mean done.
        // Keep polling until the paid-through date actually moves.
        const settled = baseline
          ? Boolean(claim && claim.paidThrough && claim.paidThrough !== baseline)
          : Boolean(claim && claim.status === 'active')
        if (settled) {
          if (baseline) this.notice = 'Renewal confirmed. Paid through ' + this.formatDate(claim.paidThrough) + '.'
          this.stopStatusPoll()
          return
        }
        if (this.statusPolls >= 60) {
          this.stopStatusPoll()
          if (baseline) this.notice = 'Renewal queued. The payment has not reached the control plane yet; refresh in a minute.'
        }
      }, POLL_MS, { immediate: false })
      this.statusTimer.start()
    },
    stopStatusPoll () {
      if (this.statusTimer) this.statusTimer.stop()
      this.statusTimer = null
    },
    async refreshStatus ({ silent = false } = {}) {
      if (!this.normalizedHost || !this.canManage) return false
      if (!silent) {
        this.checking = true
        this.error = ''
      }
      try {
        const result = await this.api('/status?host=' + encodeURIComponent(this.normalizedHost))
        if (result.claim) this.upsertClaim(result.claim)
        if (!silent) this.notice = 'Status refreshed.'
        return Boolean(result.claim && result.claim.status === 'active')
      } catch (error) {
        if (!silent) this.error = error.message
        return false
      } finally {
        if (!silent) this.checking = false
      }
    },
    async checkHost (host) {
      this.formHost = host
      await this.verifyDns()
      await this.refreshStatus({ silent: true })
    },
    async releaseDomain (host) {
      if (!this.canManage || !this.account) return
      this.busy = true
      this.error = ''
      try {
        const result = updateBlog(this.account, { ...this.settings, customDomain: '' })
        if (!result.ok || !result.operation) {
          this.error = result.error || 'The domain could not be removed from the blog metadata.'
          return
        }
        useHiveStore().addToQueue([this.loggedInUser, 'posting', result.operation])
        this.settings = result.settings
        this.releaseHost = host
        this.notice = 'Removal queued. Banksia will release the hostname after the transaction confirms.'
        this.startReleasePoll()
      } catch (error) {
        this.error = error && error.message ? error.message : 'The domain could not be removed.'
      } finally {
        this.busy = false
      }
    },
    startReleasePoll () {
      this.stopReleasePoll()
      this.releasePolls = 0
      if (typeof window === 'undefined') return
      this.releaseTimer = pollWhileVisible(async () => {
        this.releasePolls += 1
        try {
          const result = await this.api('/verify', {
            method: 'POST',
            body: { host: this.releaseHost }
          })
          if (result.claim) {
            this.upsertClaim(result.claim)
            if (result.claim.status === 'released') {
              if (this.normalizedHost === result.claim.host) this.formHost = ''
              this.notice = 'The hostname is released.'
              this.stopReleasePoll()
              return
            }
          }
        } catch {}
        if (this.releasePolls >= 60) this.stopReleasePoll()
      }, POLL_MS, { immediate: false })
      this.releaseTimer.start()
    },
    stopReleasePoll () {
      if (this.releaseTimer) this.releaseTimer.stop()
      this.releaseTimer = null
    },
    selectPlan (id) {
      this.selectedPlanId = id
      this.accepted = false
      this.renewAccepted = false
      this.recurringAccepted = false
      this.paymentQueued = false
      const claim = this.selectedClaim
      if (claim && claim.status !== 'released') this.claimDomain({ silent: true })
    },
    selectHost (host) {
      this.formHost = host
      const claim = this.claims.find(item => item.host === normalizeCustomHost(host))
      const entry = claim && this.planOptions.find(plan => plan.productRef === claim.product)
      if (entry) this.selectedPlanId = entry.id
      this.accepted = false
      this.renewAccepted = false
      this.recurringAccepted = false
      this.paymentQueued = false
    },
    recurrenceLabel (hours) {
      const value = Number(hours)
      if (!Number.isFinite(value) || value <= 0) return 'period'
      const days = value / 24
      if (Math.abs(days - Math.round(days)) < 1e-9) {
        const whole = Math.round(days)
        return whole + (whole === 1 ? ' day' : ' days')
      }
      return value + ' hours'
    },
    renewManually () {
      if (!this.canManualRenew || !this.manualOperation) return
      this.paying = true
      this.error = ''
      try {
        const baseline = this.selectedClaim ? this.selectedClaim.paidThrough : ''
        useHiveStore().addToQueue([this.loggedInUser, 'active', this.manualOperation])
        this.renewAccepted = false
        this.notice = 'Manual renewal queued. One period will be added to the current paid-through date after the transfer confirms.'
        this.startStatusPoll({ untilPaidThrough: baseline })
        setTimeout(() => this.loadRecurring(), 8000)
      } catch (error) {
        this.error = error && error.message ? error.message : 'The renewal could not be queued.'
      } finally {
        this.paying = false
      }
    },
    async refreshRenewal () {
      this.renewalLoading = true
      try {
        await Promise.all([
          this.refreshStatus({ silent: true }),
          this.loadRecurring()
        ])
        const claim = this.selectedClaim
        this.notice = claim && claim.paidThrough
          ? 'Paid through ' + this.formatDate(claim.paidThrough) + '.'
          : 'Status refreshed.'
      } finally {
        this.renewalLoading = false
      }
    },
    setUpRecurring () {
      if (!this.canSetRecurring || !this.recurringOperation) return
      this.paying = true
      this.error = ''
      try {
        useHiveStore().addToQueue([this.loggedInUser, 'active', this.recurringOperation])
        this.recurringAccepted = false
        this.notice = 'Recurring plan queued. ' + (this.recurringFirstPaymentAt
          ? 'The first automatic payment is scheduled for ' + this.formatDate(this.recurringFirstPaymentAt) + '. '
          : '') + 'Approve it in your wallet.'
        setTimeout(() => this.loadRecurring(), 8000)
      } catch (error) {
        this.error = error && error.message ? error.message : 'The recurring plan could not be queued.'
      } finally {
        this.paying = false
      }
    },
    planLabel (product) {
      const entry = this.planOptions.find(plan => plan.productRef === product)
      return entry ? entry.label : 'Custom domain'
    },
    upsertClaim (claim) {
      const index = this.claims.findIndex(item => item.host === claim.host)
      if (index === -1) this.claims = [...this.claims, claim]
      else this.claims = this.claims.map((item, i) => i === index ? claim : item)
    },
    statusLabel (status) {
      return CUSTOM_DOMAIN_STATUS_LABELS[status] || status
    },
    statusDescription (status) {
      return CUSTOM_DOMAIN_STATUS_DESCRIPTIONS[status] || ''
    },
    statusColor (status) {
      if (status === 'active') return 'positive'
      if (status === 'grace' || status === 'degraded') return 'warning'
      if (status === 'suspended') return 'negative'
      return 'grey'
    },
    formatDate (value) {
      const time = typeof value === 'number' ? value : Date.parse(value)
      if (!Number.isFinite(time)) return '—'
      return new Intl.DateTimeFormat('en', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC'
      }).format(new Date(time))
    },
    formatDateTime (value) {
      const time = typeof value === 'number' ? value : Date.parse(value)
      if (!Number.isFinite(time)) return '—'
      return new Intl.DateTimeFormat('en', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'UTC',
        timeZoneName: 'short'
      }).format(new Date(time))
    },
    async copy (value) {
      try {
        await navigator.clipboard.writeText(value)
        this.notice = 'Copied.'
      } catch {
        this.error = 'Could not copy. Select the value manually.'
      }
    },
    updateMeta () {
      if (typeof window === 'undefined') return
      setPageMeta({
        title: 'Custom domains — Banksia',
        description: 'Attach your own domain to a Banksia blog with automatic HTTPS, monthly HBD billing and a read-only reading surface.',
        url: '/domains',
        baseUrl: window.location.origin
      })
    }
  }
}
</script>

<style scoped>
.domains-page {
  background: var(--c-bg);
  color: var(--c-text);
}

.domains-shell {
  width: min(980px, calc(100% - 2rem));
  margin: 0 auto;
  padding: 1.5rem 0 4rem;
}

.domains-crumb {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  margin-bottom: 1.5rem;
}

.domains-crumb a {
  color: var(--c-primary);
  text-decoration: none;
}

.domains-head {
  margin-bottom: 1.5rem;
}

.domains-kicker {
  margin: 0 0 0.35rem;
  color: var(--c-primary);
  font-size: var(--fs-xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.domains-title {
  margin: 0 0 0.6rem;
  font-size: clamp(1.8rem, 4vw, 2.6rem);
  line-height: 1.15;
}

.domains-lede {
  margin: 0;
  max-width: 68ch;
  color: var(--c-text-soft);
}

.domains-banner {
  margin-bottom: 1rem;
  border: 1px solid var(--c-border);
}

.domains-banner--warning {
  background: color-mix(in srgb, var(--c-warning) 10%, var(--c-card));
}

.domains-banner--error {
  background: color-mix(in srgb, var(--c-danger) 10%, var(--c-card));
}

.domains-banner--info {
  background: color-mix(in srgb, var(--c-primary) 8%, var(--c-card));
}

.domains-card {
  margin-bottom: 1rem;
  background: var(--c-card);
}

.domains-section-head {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
}

.domains-section-title {
  margin: 0 0 0.35rem;
  font-size: 1.15rem;
}

.domains-muted {
  margin: 0.2rem 0;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
}

.domains-current {
  margin: 0.75rem 0 0;
  font-size: var(--fs-sm);
}

.domains-warning {
  margin: 0.75rem 0 0;
  color: var(--c-danger);
  font-size: var(--fs-sm);
}

.domains-form {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  flex-wrap: wrap;
  margin-top: 0.75rem;
}

.domains-form .q-input {
  flex: 1 1 320px;
}

.domains-hint {
  margin: 0.75rem 0 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
}

.domains-dns {
  margin-top: 0.75rem;
}

.domains-dns__row {
  display: grid;
  grid-template-columns: 4rem minmax(0, 1fr) minmax(0, 1.5fr) auto;
  gap: 0.5rem;
  align-items: center;
  padding: 0.55rem 0;
  border-bottom: 1px solid var(--c-border);
}

.domains-dns__type {
  font-size: var(--fs-xs);
  font-weight: 700;
  color: var(--c-text-soft);
}

.domains-dns__name,
.domains-dns__value {
  overflow-wrap: anywhere;
  font-size: var(--fs-sm);
}

.domains-dns-state {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin-top: 0.9rem;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
}

.domains-dns-state--ok {
  color: var(--c-positive);
}

.domains-dns-state__time {
  margin-left: auto;
  font-size: var(--fs-xs);
}

.domains-plans {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.6rem;
  margin: 0.75rem 0;
}

.domains-plan-option {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.75rem 0.9rem;
  text-align: left;
  border: 1px solid var(--c-border);
  border-radius: 0.6rem;
  background: var(--c-card);
  color: var(--c-text);
  cursor: pointer;
}

.domains-plan-option strong {
  font-size: var(--fs-sm);
}

.domains-plan-option span {
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
}

.domains-plan-option small {
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.domains-plan-option--active {
  border-color: var(--c-primary);
  box-shadow: inset 0 0 0 1px var(--c-primary);
}

.domains-plan-option:disabled {
  cursor: not-allowed;
  opacity: 0.65;
}

.domains-plan {
  display: flex;
  gap: 0.75rem;
  align-items: baseline;
  flex-wrap: wrap;
  margin-bottom: 0.75rem;
}

.domains-review {
  padding: 0.9rem;
  border: 1px solid var(--c-border);
  border-radius: 0.6rem;
  background: var(--c-bg-soft);
  font-size: var(--fs-sm);
}

.domains-review p {
  margin: 0 0 0.5rem;
}

.domains-memo {
  display: block;
  padding: 0.6rem;
  overflow-wrap: anywhere;
  background: var(--c-card);
  border: 1px solid var(--c-border);
  border-radius: 0.4rem;
  font-size: var(--fs-xs);
}

.domains-check {
  margin: 0.75rem 0;
  font-size: var(--fs-sm);
}

.domains-actions {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.domains-waiting {
  margin: 0.75rem 0 0;
  color: var(--c-primary);
  font-size: var(--fs-sm);
}

.domains-renewal-note {
  display: flex;
  gap: 0.45rem;
  align-items: flex-start;
  padding: 0.75rem;
  border: 1px solid var(--c-border);
  border-radius: 0.55rem;
  background: var(--c-bg-soft);
  color: var(--c-text);
  font-size: var(--fs-sm);
  margin-bottom: 0.75rem;
}

.domains-renewal-actions {
  margin-top: 0.75rem;
}

.domains-renewal-actions .domains-memo {
  margin: 0.5rem 0 0.75rem;
}

.domains-active-note {
  display: flex;
  gap: 0.45rem;
  align-items: center;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.domains-active-note a {
  color: var(--c-primary);
  font-weight: 600;
}

.domains-claim {
  display: flex;
  gap: 1rem;
  justify-content: space-between;
  align-items: flex-start;
  padding: 0.9rem 0;
  border-bottom: 1px solid var(--c-border);
}

.domains-claim:last-child {
  border-bottom: 0;
}

.domains-claim__title {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  flex-wrap: wrap;
}

.domains-claim__actions {
  display: flex;
  gap: 0.25rem;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.domains-empty {
  padding: 1.25rem 0;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
}

.domains-loading {
  margin-top: 1rem;
}

@media (max-width: 640px) {
  .domains-dns__row {
    grid-template-columns: 3.5rem minmax(0, 1fr) auto;
  }

  .domains-dns__value {
    grid-column: 2 / 3;
  }

  .domains-claim {
    flex-direction: column;
  }

  .domains-claim__actions {
    justify-content: flex-start;
  }
}
</style>
