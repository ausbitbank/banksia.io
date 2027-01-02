<template>
  <q-page class="relay-ops-page">
    <div class="relay-ops-shell">
      <nav class="relay-ops-crumb" aria-label="Breadcrumb">
        <router-link to="/relays">Vault relays</router-link>
        <span aria-hidden="true">/</span>
        <span>Operator console</span>
      </nav>

      <header class="relay-ops-head">
        <p class="relay-ops-kicker">Relay operator</p>
        <h1 class="relay-ops-title">Your relay at a glance</h1>
        <p class="relay-ops-lede">
          Health, capacity, the blogs you serve and the HBD payments you have
          received. Everything here is read from the relay account's public
          status and Hive payment history; the relay portal remains the billing
          authority.
        </p>
      </header>

      <div v-if="!loggedInUser" class="relay-ops-state">
        <q-icon name="login" size="26px" />
        <h2>Sign in as the relay operator</h2>
        <p>Use the account that runs the relay or publishes its provider listing.</p>
        <q-btn outline no-caps color="primary" label="Sign in" @click="signIn" />
      </div>

      <div v-else-if="loading" class="relay-ops-loading" role="status" aria-busy="true" aria-label="Loading relay insights">
        <q-skeleton type="rect" height="98px" />
        <q-skeleton type="rect" height="260px" class="q-mt-md" />
        <q-skeleton type="rect" height="220px" class="q-mt-md" />
      </div>

      <q-banner v-else-if="error" rounded class="relay-ops-banner relay-ops-banner--error" role="alert">
        <template #avatar><q-icon name="error_outline" /></template>
        <h2 class="relay-ops-state__title">Relay insights unavailable</h2>
        <p>{{ error }}</p>
        <q-btn outline no-caps color="primary" label="Try again" @click="load(true)" />
      </q-banner>

      <q-banner v-else-if="!isOperator" rounded class="relay-ops-banner" role="alert">
        <template #avatar><q-icon name="info" /></template>
        <h2 class="relay-ops-state__title">This account is not a relay operator</h2>
        <p>
          You are signed in as <strong>@{{ loggedInUser }}</strong>. Open this
          page with the relay account or the account that publishes its provider
          listing.
        </p>
        <div class="relay-ops-inline-actions">
          <q-btn outline no-caps color="primary" label="Relay directory" to="/relays" />
          <q-btn flat no-caps label="Offer a relay service" to="/settings/relay-provider" />
        </div>
      </q-banner>

      <template v-else-if="snapshot">
        <div class="relay-ops-toolbar">
          <p class="relay-ops-toolbar__note">
            <span class="relay-ops-dot" :class="'relay-ops-dot--' + snapshot.health.tone" aria-hidden="true"></span>
            {{ snapshot.relayAccount ? '@' + snapshot.relayAccount : 'Relay account' }}
            <template v-if="snapshot.providerAccount">
              · billed by @{{ snapshot.providerAccount }}
            </template>
          </p>
          <q-btn flat no-caps icon="refresh" label="Refresh" :loading="loading" @click="load(true)" />
        </div>

        <section class="relay-ops-kpis" aria-label="Relay summary">
          <article class="relay-ops-kpi">
            <span class="relay-ops-kpi__label">Relay health</span>
            <strong class="relay-ops-kpi__value" :class="'relay-ops-tone--' + snapshot.health.tone">
              {{ snapshot.health.label }}
            </strong>
            <span class="relay-ops-kpi__sub">{{ snapshot.health.detail }}</span>
          </article>
          <article class="relay-ops-kpi">
            <span class="relay-ops-kpi__label">Tenants</span>
            <strong class="relay-ops-kpi__value">
              {{ snapshot.summary.tenants }}<template v-if="snapshot.summary.capacityMax"> / {{ snapshot.summary.capacityMax }}</template>
            </strong>
            <span class="relay-ops-kpi__sub">{{ capacityDetail }}</span>
          </article>
          <article class="relay-ops-kpi">
            <span class="relay-ops-kpi__label">Payments · last {{ snapshot.summary.paymentWindow.days }} days</span>
            <strong class="relay-ops-kpi__value">{{ snapshot.summary.paymentWindow.amountLabel }}</strong>
            <span class="relay-ops-kpi__sub">
              {{ snapshot.summary.paymentWindow.count }} transfer{{ snapshot.summary.paymentWindow.count === 1 ? '' : 's' }}
              · {{ snapshot.summary.paymentWindow.payers }} paying account{{ snapshot.summary.paymentWindow.payers === 1 ? '' : 's' }}
            </span>
          </article>
          <article class="relay-ops-kpi">
            <span class="relay-ops-kpi__label">Needs attention</span>
            <strong class="relay-ops-kpi__value" :class="{ 'relay-ops-tone--warning': snapshot.summary.attentionTenants > 0 }">
              {{ snapshot.summary.attentionTenants }}
            </strong>
            <span class="relay-ops-kpi__sub">tenant{{ snapshot.summary.attentionTenants === 1 ? '' : 's' }} with an operation, certificate, bundle or payment warning</span>
          </article>
        </section>

        <q-banner
          v-if="snapshot.warnings.length"
          rounded
          class="relay-ops-banner relay-ops-banner--list"
          aria-live="polite"
        >
          <template #avatar><q-icon name="report_problem" /></template>
          <div>
            <h2 class="relay-ops-state__title">Review these first</h2>
            <ul class="relay-ops-warnings">
              <li v-for="(warning, index) in snapshot.warnings" :key="warning.label + index" :class="'relay-ops-tone--' + warning.tone">
                <strong>{{ warning.label }}</strong>
                <span>{{ warning.detail }}</span>
              </li>
            </ul>
          </div>
        </q-banner>

        <q-card flat bordered class="relay-ops-card">
          <q-card-section>
            <div class="relay-ops-section-head">
              <div>
                <h2 class="relay-ops-section-title">Operation</h2>
                <p class="relay-ops-muted">Published by the relay account and refreshed when health, capacity or tenants change.</p>
              </div>
              <a
                v-if="statusPortal"
                class="relay-ops-link"
                :href="statusPortal"
                target="_blank"
                rel="noopener noreferrer"
              >
                Open relay portal
              </a>
            </div>
            <dl class="relay-ops-facts">
              <div>
                <dt>Relay account</dt>
                <dd><router-link :to="'/@' + snapshot.relayAccount">@{{ snapshot.relayAccount }}</router-link></dd>
              </div>
              <div>
                <dt>Provider listing</dt>
                <dd v-if="provider">
                  <router-link :to="providerPath">{{ provider.title }}</router-link>
                  · {{ billingLabel }}
                </dd>
                <dd v-else>No provider listing linked</dd>
              </div>
              <div>
                <dt>Status updated</dt>
                <dd>{{ statusUpdatedLabel }}</dd>
              </div>
              <div>
                <dt>Uptime at report</dt>
                <dd>{{ uptimeLabel }}</dd>
              </div>
              <div>
                <dt>Version</dt>
                <dd>{{ status.version || 'Unknown' }}</dd>
              </div>
              <div>
                <dt>Capacity used</dt>
                <dd>{{ capacityDetail }}</dd>
              </div>
              <div>
                <dt>Relay resources</dt>
                <dd>{{ resourceLabel }}</dd>
              </div>
              <div>
                <dt>Payment scan</dt>
                <dd>{{ paymentScanLabel }}</dd>
              </div>
            </dl>
          </q-card-section>
        </q-card>

        <q-card flat bordered class="relay-ops-card">
          <q-card-section>
            <div class="relay-ops-section-head">
              <div>
                <h2 class="relay-ops-section-title">Who you serve</h2>
                <p class="relay-ops-muted">
                  Each blog comes from the relay's own status. Payment state is
                  matched to the newest HBD transfer from that blog whose memo
                  names this listing.
                </p>
              </div>
            </div>

            <div v-if="!snapshot.tenants.length" class="relay-ops-empty">
              <strong>No tenants yet.</strong>
              <p>The relay is running but is not serving any blogs.</p>
            </div>

            <div v-else class="relay-ops-table-wrap">
              <table class="relay-ops-table">
                <caption class="sr-only">Relay tenants, operations and latest matched payment</caption>
                <thead>
                  <tr>
                    <th scope="col">Blog</th>
                    <th scope="col">Operations</th>
                    <th scope="col">Bundle</th>
                    <th scope="col">Latest payment</th>
                    <th scope="col">Payment state</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="tenant in snapshot.tenants" :key="tenant.blog">
                    <th scope="row">
                      <router-link :to="'/@' + tenant.blog">@{{ tenant.blog }}</router-link>
                      <span
                        v-if="tenant.needsAttention"
                        class="relay-ops-pill relay-ops-pill--warning"
                      >Review</span>
                    </th>
                    <td>
                      <span :class="'relay-ops-tone--' + (tenant.ok ? 'positive' : 'negative')">
                        {{ tenant.ok ? 'Healthy' : 'Unhealthy' }}
                      </span>
                      <span class="relay-ops-cell-sub">
                        Certificate {{ tenant.certificate ? 'present' : 'missing' }}
                        <template v-if="tenant.pending"> · {{ tenant.pending }} queued</template>
                        <template v-if="tenant.lastBlock"> · block {{ tenant.lastBlock }}</template>
                      </span>
                    </td>
                    <td>
                      {{ tenant.period || '—' }}
                      <span class="relay-ops-cell-sub">
                        {{ tenant.periodCurrent ? 'Active now' : (tenant.periodAgeDays ? tenant.periodAgeDays + ' days old' : 'Not reported') }}
                        <template v-if="tenant.storedPeriod && tenant.storedPeriod !== tenant.period"> · stored {{ tenant.storedPeriod }}</template>
                        <template v-if="tenant.preissuedPeriods.length"> · ready {{ tenant.preissuedPeriods.join(', ') }}</template>
                      </span>
                    </td>
                    <td>
                      <template v-if="tenant.payment.payment">
                        {{ tenant.payment.payment.amountLabel }}
                        <span class="relay-ops-cell-sub">
                          {{ formatDate(tenant.payment.payment.at) }}
                          <template v-if="tenant.payment.paidThrough"> · through {{ formatDate(tenant.payment.paidThrough) }}</template>
                        </span>
                      </template>
                      <template v-else>
                        —
                        <span class="relay-ops-cell-sub">No matched transfer</span>
                      </template>
                    </td>
                    <td>
                      <span :class="'relay-ops-tone--' + tenant.payment.tone">{{ tenant.payment.label }}</span>
                      <span class="relay-ops-cell-sub">{{ tenant.payment.detail }}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </q-card-section>
        </q-card>

        <q-card flat bordered class="relay-ops-card">
          <q-card-section>
            <div class="relay-ops-section-head">
              <div>
                <h2 class="relay-ops-section-title">Payments</h2>
                <p class="relay-ops-muted">
                  <template v-if="provider">
                    HBD transfers to @{{ provider.author }} whose memo names
                    <code>{{ productRef }}</code>, newest first. Scanned the last
                    {{ historyDays }} days.
                  </template>
                  <template v-else>
                    Link a provider listing from <router-link to="/settings/relay-provider">Relay provider settings</router-link> to read payments.
                  </template>
                </p>
              </div>
              <q-btn
                v-if="snapshot.payments.length"
                flat
                no-caps
                icon="download"
                label="Export CSV"
                @click="exportPayments"
              />
            </div>

            <p v-if="!provider" class="relay-ops-note">
              The relay status does not name the account that receives payment.
              Add the provider listing reference in the URL or open this page
              from the provider settings.
            </p>

            <div v-else-if="!snapshot.payments.length" class="relay-ops-empty">
              <strong>No matched payments in this window.</strong>
              <p>
                Tenants may be comped, paid from another account, or paid with a
                memo that does not name the listing product. The portal audit is
                still the billing source of truth.
              </p>
            </div>

            <div v-else class="relay-ops-table-wrap">
              <table class="relay-ops-table relay-ops-table--compact">
                <caption class="sr-only">Relay provider payments, newest first</caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">From</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Type</th>
                    <th scope="col">Transaction</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="payment in snapshot.payments" :key="payment.id + payment.index">
                    <td>{{ formatDate(payment.at) }}</td>
                    <th scope="row"><router-link :to="'/@' + payment.from">@{{ payment.from }}</router-link></th>
                    <td>{{ payment.amountLabel }}</td>
                    <td>{{ payment.recurring ? 'Recurring' : 'Transfer' }}</td>
                    <td>
                      <router-link v-if="payment.txid" :to="'/tx/' + payment.txid">{{ shortHash(payment.txid) }}</router-link>
                      <span v-else>—</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <p class="relay-ops-note">
              Scanned total: <strong>{{ snapshot.summary.scannedPayments.amountLabel }}</strong>
              from {{ snapshot.summary.scannedPayments.count }} transfer{{ snapshot.summary.scannedPayments.count === 1 ? '' : 's' }}.
              The provider ledger covers its newest pages, and each tenant without
              a match there is checked from its own transfer history. The portal
              and worker decide grace, suspension and reinstatement from their own
              audit; this page never changes billing state.
            </p>
          </q-card-section>
        </q-card>
      </template>

      <div v-else class="relay-ops-state">
        <q-icon name="schedule" size="26px" />
        <h2>No relay status yet</h2>
        <p>
          The relay account has not published a <code>vault_relay</code> status
          document. Start the relay and let it publish once, then check again.
        </p>
        <div class="relay-ops-inline-actions">
          <q-btn outline no-caps color="primary" label="Check again" :loading="loading" @click="load(true)" />
          <q-btn flat no-caps label="Provider settings" to="/settings/relay-provider" />
        </div>
      </div>
    </div>
  </q-page>
</template>

<style scoped>
.relay-ops-page {
  background: var(--c-bg);
}

.relay-ops-shell {
  max-width: 1180px;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
}

.relay-ops-crumb {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin-bottom: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.relay-ops-crumb a {
  color: var(--c-link);
  text-decoration: none;
}

.relay-ops-head {
  margin-bottom: 1.2rem;
}

.relay-ops-kicker {
  margin: 0 0 0.3rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.relay-ops-title {
  margin: 0;
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  line-height: 1.15;
}

.relay-ops-lede {
  margin: 0.6rem 0 0;
  max-width: 74ch;
  color: var(--c-text-muted);
  font-size: var(--fs-base);
  line-height: 1.6;
}

.relay-ops-lede a,
.relay-ops-muted a,
.relay-ops-note a {
  color: var(--c-link);
}

.relay-ops-state,
.relay-ops-loading {
  padding: 1.2rem;
  border: 1px solid var(--c-border);
  border-radius: 12px;
  background: var(--c-surface);
}

.relay-ops-state {
  display: grid;
  justify-items: start;
  gap: 0.5rem;
}

.relay-ops-state h2,
.relay-ops-state__title {
  margin: 0;
  font-size: 1.05rem;
}

.relay-ops-state p,
.relay-ops-banner p {
  margin: 0.35rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.relay-ops-inline-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.6rem;
}

.relay-ops-banner {
  margin-bottom: 1rem;
  border: 1px solid var(--c-border);
  background: var(--c-surface);
  color: var(--c-text);
}

.relay-ops-banner--error {
  border-color: var(--c-negative);
}

.relay-ops-banner--list {
  border-color: color-mix(in srgb, var(--c-warning) 45%, var(--c-border));
}

.relay-ops-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.8rem;
}

.relay-ops-toolbar__note {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.relay-ops-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--c-text-muted);
}

.relay-ops-dot--positive {
  background: var(--c-positive);
}

.relay-ops-dot--warning {
  background: var(--c-warning);
}

.relay-ops-dot--negative {
  background: var(--c-negative);
}

.relay-ops-kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.relay-ops-kpi {
  display: grid;
  gap: 0.2rem;
  padding: 0.95rem 1rem;
  border: 1px solid var(--c-border);
  border-radius: 12px;
  background: var(--c-surface);
}

.relay-ops-kpi__label {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.relay-ops-kpi__value {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 1.35rem;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
}

.relay-ops-kpi__sub {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.relay-ops-card {
  margin-bottom: 1rem;
  background: var(--c-surface);
  border-color: var(--c-border);
}

.relay-ops-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.8rem;
}

.relay-ops-section-title {
  margin: 0;
  font-size: var(--fs-lg);
}

.relay-ops-muted {
  margin: 0.25rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.relay-ops-link {
  color: var(--c-link);
  font-size: var(--fs-sm);
  white-space: nowrap;
}

.relay-ops-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 0.75rem;
  margin: 0;
}

.relay-ops-facts dt {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.relay-ops-facts dd {
  margin: 0.2rem 0 0;
  font-size: var(--fs-sm);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.relay-ops-facts a,
.relay-ops-table a {
  color: var(--c-link);
  text-decoration: none;
}

.relay-ops-warnings {
  display: grid;
  gap: 0.4rem;
  margin: 0.55rem 0 0;
  padding: 0;
  list-style: none;
}

.relay-ops-warnings li {
  display: grid;
  gap: 0.1rem;
  padding-left: 0.7rem;
  border-left: 2px solid var(--c-border);
  font-size: var(--fs-sm);
  line-height: 1.45;
}

.relay-ops-warnings li span {
  color: var(--c-text-muted);
}

.relay-ops-warnings li.relay-ops-tone--warning {
  border-left-color: var(--c-warning);
}

.relay-ops-warnings li.relay-ops-tone--negative {
  border-left-color: var(--c-negative);
}

.relay-ops-warnings li.relay-ops-tone--positive {
  border-left-color: var(--c-positive);
}

.relay-ops-table-wrap {
  overflow-x: auto;
}

.relay-ops-table {
  width: 100%;
  min-width: 760px;
  border-collapse: collapse;
  font-size: var(--fs-sm);
}

.relay-ops-table--compact {
  min-width: 560px;
}

.relay-ops-table th,
.relay-ops-table td {
  padding: 0.6rem 0.5rem;
  border-bottom: 1px solid var(--c-border);
  text-align: left;
  vertical-align: top;
}

.relay-ops-table thead th {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  white-space: nowrap;
}

.relay-ops-table tbody th {
  font-weight: 600;
}

.relay-ops-cell-sub {
  display: block;
  margin-top: 0.18rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 400;
  line-height: 1.4;
}

.relay-ops-pill {
  display: inline-block;
  margin-left: 0.4rem;
  padding: 0.05rem 0.35rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  font-size: var(--fs-2xs);
  font-weight: 600;
  vertical-align: middle;
}

.relay-ops-pill--warning {
  border-color: var(--c-warning);
  color: var(--c-warning);
}

.relay-ops-tone--positive {
  color: var(--c-positive);
}

.relay-ops-tone--warning {
  color: var(--c-warning);
}

.relay-ops-tone--negative {
  color: var(--c-negative);
}

.relay-ops-tone--neutral {
  color: var(--c-text-muted);
}

.relay-ops-empty {
  padding: 1rem;
  border: 1px dashed var(--c-border);
  border-radius: 10px;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.relay-ops-empty strong {
  color: var(--c-text);
}

.relay-ops-empty p {
  margin: 0.3rem 0 0;
}

.relay-ops-note {
  margin: 0.8rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.relay-ops-note code {
  padding: 0.05rem 0.25rem;
  border-radius: 4px;
  background: var(--c-surface-2);
}

@media (max-width: 640px) {
  .relay-ops-toolbar,
  .relay-ops-section-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .relay-ops-kpis {
    grid-template-columns: 1fr;
  }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { formatDate } from 'src/i18n'
import { openLogin } from 'src/utils/openLogin'
import { useHiveStore } from 'src/stores/hive'
import {
  fetchAccountHistoryFiltered,
  fetchAccountPosts,
  fetchAccounts,
  fetchPostContent,
  fetchRankedPosts
} from 'src/services/chain/chainData'
import { collectAccountHistory, VAULT_HISTORY_FILTER } from 'src/services/account/accountHistory'
import {
  RELAY_PROVIDER_TAG,
  parseRelayAccountStatus,
  parseRelayProvider,
  relayProviderBilling
} from 'src/services/vault/vaultRelayProvider'
import {
  RELAY_OPERATOR_HISTORY_DAYS,
  RELAY_OPERATOR_HISTORY_PAGES,
  buildRelayOperatorSnapshot,
  dedupeRelayPayments,
  normalizeRelayAccount,
  parseRelayPaymentRows,
  safeRelayPortal
} from 'src/services/relayOperator'

const DAY_MS = 24 * 60 * 60 * 1000
const PRODUCT_RE = /^([a-z][a-z0-9.-]{2,15})\/([a-z0-9][a-z0-9._-]{0,255})$/

function productReference (value) {
  const text = String(value || '').trim().toLowerCase()
  const match = text.match(PRODUCT_RE)
  return match ? { author: match[1], permlink: match[2] } : null
}

export default {
  name: 'RelayOperator',
  data () {
    return {
      loading: true,
      error: '',
      status: null,
      provider: null,
      relayAccount: '',
      payments: [],
      historyTruncated: false,
      historyDays: RELAY_OPERATOR_HISTORY_DAYS,
      loaded: false
    }
  },
  computed: {
    loggedInUser () {
      return normalizeRelayAccount(useHiveStore().user.username)
    },
    isOperator () {
      const user = this.loggedInUser
      if (!user) return false
      return Boolean(
        (this.provider && user === normalizeRelayAccount(this.provider.author)) ||
        (this.relayAccount && user === this.relayAccount) ||
        (this.status && user === normalizeRelayAccount(this.status.relayAccount))
      )
    },
    snapshot () {
      if (!this.status) return null
      const provider = this.provider
      return buildRelayOperatorSnapshot({
        status: this.status,
        provider,
        product: provider ? provider.author + '/' + provider.permlink : '',
        payments: this.payments,
        recurrenceHours: provider ? provider.recurrenceHours : 730,
        expectedAmount: provider ? Number(provider.price) || 0 : 0,
        historyTruncated: this.historyTruncated
      })
    },
    statusPortal () {
      return safeRelayPortal(this.status && this.status.portal)
    },
    providerPath () {
      return this.provider
        ? '/relays/' + encodeURIComponent(this.provider.author) + '/' + encodeURIComponent(this.provider.permlink)
        : ''
    },
    productRef () {
      return this.provider ? this.provider.author + '/' + this.provider.permlink : ''
    },
    billingLabel () {
      return this.provider ? relayProviderBilling(this.provider) : ''
    },
    capacityDetail () {
      const summary = this.snapshot && this.snapshot.summary
      if (!summary) return ''
      const max = summary.capacityMax
      if (!max) return summary.capacityUsed + ' tenant' + (summary.capacityUsed === 1 ? '' : 's')
      const percent = Math.round(summary.utilisation * 100)
      return percent + '% of ' + max + ' tenant slot' + (max === 1 ? '' : 's')
    },
    statusUpdatedLabel () {
      if (!this.status) return 'Not reported'
      return this.relativeAge(this.status.updatedAtMs) + ' · ' + this.formatDate(this.status.updatedAtMs)
    },
    uptimeLabel () {
      const seconds = Number(this.status && this.status.uptimeSeconds) || 0
      if (seconds < 3600) return Math.max(1, Math.round(seconds / 60)) + ' minutes'
      if (seconds < 86400) return Math.round(seconds / 3600) + ' hours'
      return Math.round(seconds / 86400) + ' days'
    },
    resourceLabel () {
      if (!this.status) return 'Not reported'
      const capacity = this.status.capacity || {}
      const hp = Number(capacity.hp) || 0
      const rcPerDay = Number(capacity.rcPerDay) || 0
      const bulletinCost = Number(capacity.bulletinCost) || 0
      return Math.round(hp) + ' HP · ' + this.compactRc(rcPerDay) + ' RC/day · ' + this.compactRc(bulletinCost) + ' RC/bulletin'
    },
    paymentScanLabel () {
      if (!this.provider) return 'Provider listing not linked'
      return 'Last ' + this.historyDays + ' days of @' + this.provider.author
    }
  },
  created () {
    setPageMeta({
      title: 'Relay operator console — Banksia',
      description: 'Health, capacity, tenants and HBD payments for a managed Banksia Vault relay.',
      url: '/relays/operator',
      type: 'website',
      noindex: true
    })
    this.load()
  },
  methods: {
    signIn () {
      openLogin()
    },
    async load (force = false) {
      this.loading = true
      this.error = ''
      try {
        const user = this.loggedInUser
        if (!user) {
          this.loaded = true
          return
        }
        const queryRelay = normalizeRelayAccount(this.$route.query.relay)
        const reference = productReference(this.$route.query.provider)
        let provider = null
        try {
          provider = await this.loadProvider(reference, user, force)
        } catch {
          provider = null
        }
        const candidates = [...new Set([
          queryRelay,
          provider && provider.relay ? provider.relay.relayAccount : '',
          user
        ].filter(Boolean))]
        let resolved = await this.loadStatus(candidates, force)
        if (!provider) {
          provider = await this.findProviderForOperator(user, resolved.status ? resolved.status.relayAccount : queryRelay, force)
        }
        if (!resolved.status && provider && provider.relay) {
          resolved = await this.loadStatus([provider.relay.relayAccount], force)
        }
        this.provider = provider
        this.status = resolved.status
        this.relayAccount = resolved.account ||
          queryRelay ||
          (provider && provider.relay ? provider.relay.relayAccount : '')
        this.payments = []
        this.historyTruncated = false
        if (provider) await this.loadPayments(provider, force)
      } catch (error) {
        this.error = error && error.message ? error.message : 'The relay details could not be loaded.'
      } finally {
        this.loading = false
        this.loaded = true
      }
    },
    async loadProvider (reference, user, force) {
      if (reference) {
        const post = await fetchPostContent(reference.author, reference.permlink, { force })
        return parseRelayProvider(post)
      }
      const posts = await fetchAccountPosts({ sort: 'posts', account: user, limit: 20 }, { force })
      for (const post of Array.isArray(posts) ? posts : []) {
        const provider = parseRelayProvider(post)
        if (provider) return provider
      }
      return null
    },
    async loadStatus (names, force) {
      const list = [...new Set((Array.isArray(names) ? names : []).filter(Boolean))]
      if (!list.length) return { status: null, account: '' }
      let accounts
      try {
        accounts = await fetchAccounts(list, { force })
      } catch {
        accounts = []
      }
      const byName = new Map((accounts || []).map(account => [normalizeRelayAccount(account.name), account]))
      for (const name of list) {
        const status = parseRelayAccountStatus(byName.get(name))
        if (status) return { status, account: name }
      }
      return { status: null, account: '' }
    },
    async findProviderForOperator (user, relayAccount, force = false) {
      let cursor = null
      for (let page = 0; page < 5; page++) {
        const params = { sort: 'created', tag: RELAY_PROVIDER_TAG, observer: user, limit: 20 }
        if (page > 0 && cursor) {
          params.start_author = cursor.author
          params.start_permlink = cursor.permlink
        }
        let posts
        try {
          posts = await fetchRankedPosts(params, { force })
        } catch {
          return null
        }
        const rows = Array.isArray(posts) ? posts : []
        for (const post of rows) {
          const provider = parseRelayProvider(post)
          if (!provider) continue
          const authorMatch = normalizeRelayAccount(provider.author) === normalizeRelayAccount(user)
          const relayMatch = relayAccount && provider.relay.relayAccount === relayAccount
          if (!authorMatch && !relayMatch) continue
          return provider
        }
        if (rows.length < 20) return null
        const last = rows[rows.length - 1]
        if (!last || !last.author || !last.permlink) return null
        cursor = { author: last.author, permlink: last.permlink }
      }
      return null
    },
    async scanHistory (account, pages, since, force) {
      return collectAccountHistory({
        account,
        fetchPage: (name, { from, limit, force: pageForce }) => fetchAccountHistoryFiltered(name, {
          from,
          limit,
          low: VAULT_HISTORY_FILTER.low,
          high: VAULT_HISTORY_FILTER.high,
          force: pageForce
        }),
        pages,
        limit: 1000,
        since,
        force
      })
    },
    async loadPayments (provider, force = false) {
      const since = Date.now() - this.historyDays * DAY_MS
      const product = provider.author + '/' + provider.permlink
      const rows = []
      // A busy provider account can produce more transfers than the page cap
      // covers. Start with the provider ledger, then fill any uncovered tenant
      // from that tenant's own (much smaller) transfer history.
      const providerResult = await this.scanHistory(provider.author, RELAY_OPERATOR_HISTORY_PAGES, since, force)
      rows.push(...providerResult.rows)
      const tenants = this.status && Array.isArray(this.status.relays)
        ? [...new Set(this.status.relays.map(relay => normalizeRelayAccount(relay && relay.blog)).filter(Boolean))]
        : []
      const covered = new Set(parseRelayPaymentRows(rows, {
        provider: provider.author,
        product,
        sinceMs: since
      }).map(payment => payment.from))
      const missing = tenants.filter(blog => !covered.has(blog))
      let truncated = Boolean(providerResult.truncated)
      for (let index = 0; index < missing.length; index += 6) {
        const batch = missing.slice(index, index + 6)
        const results = await Promise.all(batch.map(blog => this.scanHistory(blog, 2, since, force)
          .catch(() => ({ rows: [], truncated: false }))))
        for (const result of results) {
          rows.push(...result.rows)
          if (result.truncated) truncated = true
        }
      }
      this.historyTruncated = truncated
      this.payments = dedupeRelayPayments(parseRelayPaymentRows(rows, {
        provider: provider.author,
        product,
        sinceMs: since
      }))
    },
    formatDate (value) {
      const time = typeof value === 'number' ? value : Date.parse(value)
      if (!Number.isFinite(time) || time <= 0) return '—'
      return formatDate(time, { year: 'numeric', month: 'short', day: 'numeric' })
    },
    relativeAge (value) {
      const time = Number(value)
      if (!Number.isFinite(time) || time <= 0) return 'unknown'
      const minutes = Math.round((Date.now() - time) / 60000)
      if (minutes < 1) return 'just now'
      if (minutes < 60) return minutes + 'm ago'
      const hours = Math.round(minutes / 60)
      if (hours < 24) return hours + 'h ago'
      return Math.round(hours / 24) + 'd ago'
    },
    compactRc (value) {
      const number = Number(value) || 0
      if (number >= 1e12) return (number / 1e12).toFixed(1) + 'T'
      if (number >= 1e9) return (number / 1e9).toFixed(1) + 'B'
      if (number >= 1e6) return (number / 1e6).toFixed(1) + 'M'
      return String(Math.round(number))
    },
    shortHash (value) {
      const text = String(value || '')
      return text.length > 12 ? text.slice(0, 8) + '…' + text.slice(-4) : text
    },
    exportPayments () {
      const accounts = this.snapshot ? this.snapshot.payments : []
      if (!accounts.length) return
      const rows = [
        ['date', 'from', 'to', 'amount_hbd', 'type', 'product', 'trx_id'],
        ...accounts.map(payment => [
          new Date(payment.at).toISOString(),
          payment.from,
          payment.to,
          Number(payment.amount).toFixed(3),
          payment.type,
          payment.product,
          payment.txid
        ])
      ]
      const csv = rows
        .map(row => row.map(value => '"' + String(value).replace(/"/g, '""') + '"').join(','))
        .join('\n') + '\n'
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'relay-payments-' + (this.relayAccount || 'operator') + '.csv'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    }
  }
}
</script>
