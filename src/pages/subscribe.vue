<template>
  <q-page class="subscribe-page">
    <div class="subscribe-shell">
      <nav class="subscribe-crumb" :aria-label="$t('subscribePage.breadcrumbAria')">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>{{ $t('subscribePage.membership') }}</span>
      </nav>

      <q-card v-if="loading" flat bordered class="subscribe-card" aria-busy="true" :aria-label="$t('subscribePage.loadingMembershipAria')">
        <q-card-section>
          <q-skeleton type="rect" height="28px" width="50%" />
          <q-skeleton type="rect" height="14px" class="q-mt-md" />
          <q-skeleton type="rect" height="14px" width="65%" class="q-mt-sm" />
        </q-card-section>
      </q-card>

      <q-card v-else-if="needsBlog" flat bordered class="subscribe-card">
        <q-card-section>
          <h1 class="subscribe-title">{{ $t('subscribePage.chooseBlogTitle') }}</h1>
          <p class="subscribe-muted">
            {{ $t('subscribePage.chooseBlogLead') }}
            <strong>{{ $t('subscribePage.becomeMember') }}</strong>.
          </p>
          <div class="subscribe-actions">
            <q-btn unelevated no-caps color="primary" :label="$t('subscribePage.findBlog')" to="/blogs" />
            <q-btn flat no-caps :label="$t('subscribePage.manageMyMemberships')" to="/subscriptions" />
          </div>
        </q-card-section>
      </q-card>

      <q-card v-else-if="error" flat bordered class="subscribe-card">
        <q-card-section>
          <h1 class="subscribe-title">{{ $t('subscribePage.unavailableTitle') }}</h1>
          <p class="subscribe-muted">{{ error }}</p>
          <p class="subscribe-muted">
            {{ $t('subscribePage.unavailableBody') }}
          </p>
          <div class="subscribe-actions">
            <q-btn v-if="blog" outline no-caps color="primary" :label="$t('subscribePage.backToBlogAccount', { blog })" :to="'/@' + blog" />
            <q-btn flat no-caps :label="$t('subscribePage.browseBlogs')" to="/blogs" />
          </div>
        </q-card-section>
      </q-card>

      <template v-else-if="plan">
        <header class="subscribe-head">
          <p class="subscribe-kicker">{{ $t('subscribePage.membership') }}</p>
          <div class="subscribe-author">
            <img :src="authorAvatar" alt="" class="subscribe-author__avatar" width="36" height="36" />
            <span>{{ $t('subscribePage.supporting') }} <strong>@{{ plan.author }}</strong></span>
          </div>
          <h1 class="subscribe-title">{{ plan.title || $t('subscribePage.membership') }}</h1>
          <p class="subscribe-muted subscribe-lede">{{ displayDescription }}</p>
        </header>

        <q-card flat bordered class="subscribe-card">
          <q-card-section>
            <div class="subscribe-plan">
              <div>
                <p class="subscribe-price">{{ plan.priceLabel }}</p>
                <p class="subscribe-muted">
                  {{ $t('subscribePage.billedLine', { recurrence: recurrencePhrase, count: plan.executions }) }}
                </p>
              </div>
              <span class="subscribe-badge">{{ $t('subscribePage.membership') }}</span>
            </div>

            <p class="subscribe-includes">{{ $t('subscribePage.whatYouGet') }}</p>
            <ul class="subscribe-benefits">
              <li v-for="benefit in displayBenefits" :key="benefit">
                <q-icon name="check_circle" size="16px" aria-hidden="true" />
                <span>{{ benefit }}</span>
              </li>
            </ul>

            <div class="subscribe-next">
              <p class="subscribe-label">{{ $t('subscribePage.howItWorks') }}</p>
              <ol class="subscribe-steps">
                <li>{{ $t('subscribePage.howStep1') }}</li>
                <li>{{ $t('subscribePage.howStep2', { author: plan.author }) }}</li>
                <li>{{ $t('subscribePage.howStep3') }}</li>
              </ol>
            </div>
          </q-card-section>
        </q-card>

        <q-card v-if="!queued && membershipChecking" flat bordered class="subscribe-card subscribe-status" aria-live="polite">
          <q-card-section>
            <h2 class="subscribe-subtitle">{{ $t('subscribePage.checkingMembershipTitle') }}</h2>
            <p class="subscribe-muted">
              {{ $t('subscribePage.checkingMembershipBody') }}
            </p>
          </q-card-section>
        </q-card>

        <q-card v-else-if="!queued && alreadyMember" flat bordered class="subscribe-card subscribe-status">
          <q-card-section>
            <h2 class="subscribe-subtitle">{{ $t('subscribePage.alreadyMemberTitle') }}</h2>
            <p class="subscribe-muted">
              <template v-if="alreadyMemberUntil">
                {{ $t('subscribePage.alreadyMemberBodyUntil', { author: plan.author, until: alreadyMemberUntil }) }}
              </template>
              <template v-else>
                {{ $t('subscribePage.alreadyMemberBody', { author: plan.author }) }}
              </template>
            </p>
            <div class="subscribe-actions">
              <q-btn unelevated no-caps color="primary" :label="$t('subscribePage.manageMembership')" to="/subscriptions" />
              <q-btn flat no-caps :label="$t('subscribePage.backToBlog')" :to="'/@' + plan.author" />
            </div>
          </q-card-section>
        </q-card>

        <q-card v-else-if="!queued && openTransfer" flat bordered class="subscribe-card subscribe-status" role="status">
          <q-card-section>
            <h2 class="subscribe-subtitle">{{ $t('subscribePage.openTransferTitle') }}</h2>
            <p class="subscribe-muted">
              {{ $t('subscribePage.openTransferBody', { author: plan.author }) }}
            </p>
            <div class="subscribe-actions">
              <q-btn unelevated no-caps color="primary" :label="$t('subscribePage.manageMembership')" to="/subscriptions" />
              <q-btn flat no-caps :label="$t('subscribePage.backToBlog')" :to="'/@' + plan.author" />
            </div>
          </q-card-section>
        </q-card>

        <q-card v-if="!queued && !membershipChecking && !alreadyMember && !openTransfer" flat bordered class="subscribe-card">
          <q-card-section>
            <h2 class="subscribe-subtitle">{{ $t('subscribePage.chooseHowToPay') }}</h2>

            <q-banner v-if="hasLocalKey" rounded class="subscribe-note subscribe-note--warning">
              <template #avatar><q-icon name="key" /></template>
              {{ $t('subscribePage.localKeyNoteLead', { author: plan.author }) }}
              <router-link to="/subscriptions">{{ $t('subscribePage.localKeyNoteLink') }}</router-link>
              {{ $t('subscribePage.localKeyNoteTail') }}
            </q-banner>

            <q-banner v-if="balance && !balance.enough" rounded class="subscribe-note subscribe-note--warning">
              <template #avatar><q-icon name="account_balance_wallet" /></template>
              {{ $t('subscribePage.insufficientBalance', { have: balance.have.toFixed(3), need: balance.need.toFixed(3), currency: balance.currency }) }}
            </q-banner>

            <q-banner v-if="rc && rc.low" rounded class="subscribe-note subscribe-note--warning">
              <template #avatar><q-icon name="bolt" /></template>
              {{ $t('subscribePage.lowRcWarning', { percent: rc.percent.toFixed(0) }) }}
            </q-banner>

            <div class="subscribe-modes" role="radiogroup" aria-labelledby="subscribe-mode-label">
              <p id="subscribe-mode-label" class="subscribe-label">{{ $t('subscribePage.paymentLabel') }}</p>
              <label
                v-for="mode in paymentModes"
                :key="mode.value"
                class="subscribe-mode"
                :class="{ 'subscribe-mode--active': paymentMode === mode.value }"
              >
                <input
                  v-model="paymentMode"
                  type="radio"
                  name="vault-payment-mode"
                  :value="mode.value"
                />
                <span class="subscribe-mode__copy">
                  <strong>{{ mode.label }}</strong>
                  <span>{{ mode.caption }}</span>
                </span>
                <span class="subscribe-mode__price">{{ plan.priceLabel }}</span>
              </label>
            </div>

            <q-banner rounded class="subscribe-note">
              <template #avatar><q-icon name="info" /></template>
              {{ $t('subscribePage.directPayNote', { author: plan.author }) }}
            </q-banner>

            <details class="subscribe-help">
              <summary>{{ $t('subscribePage.needHbdSummary') }}</summary>
              <p>
                {{ $t('subscribePage.needHbdBody') }}
              </p>
            </details>

            <q-banner v-if="!loggedInUser" rounded class="subscribe-note subscribe-note--warning">
              <template #avatar><q-icon name="login" /></template>
              <p class="subscribe-signin__copy">
                {{ $t('subscribePage.signInNote') }}
              </p>
              <div class="subscribe-signin__actions">
                <q-btn unelevated no-caps color="primary" :label="$t('userLogin.signIn')" @click="signIn" />
                <q-btn flat no-caps :label="$t('subscribePage.createFreeAccount')" to="/join" />
              </div>
            </q-banner>

            <q-banner v-if="keyError" rounded class="subscribe-note subscribe-note--warning">
              <template #avatar><q-icon name="key_off" /></template>
              {{ keyError }}
            </q-banner>

            <label class="subscribe-terms">
              <q-checkbox
                v-model="accepted"
                color="primary"
                :aria-label="$t('subscribePage.termsAria')"
              />
              <span>{{ termsText }}</span>
            </label>

            <div class="subscribe-actions">
              <q-btn
                unelevated
                no-caps
                color="primary"
                :label="payButtonLabel"
                :disable="!canSubscribe || queued"
                @click="pay"
              />
              <q-btn flat no-caps :label="$t('subscribePage.aboutMembership', { author: plan.author })" :to="productPath" />
            </div>

            <p v-if="operationError" class="subscribe-error" role="alert">{{ operationError }}</p>

            <details class="subscribe-details">
              <summary>{{ $t('subscribePage.paymentDetails') }}</summary>
              <dl>
                <div><dt>{{ $t('subscribePage.paidToLabel') }}</dt><dd>@{{ plan.author }}</dd></div>
                <div><dt>{{ $t('subscribePage.amountLabel') }}</dt><dd>{{ plan.priceLabel }}</dd></div>
                <div><dt>{{ $t('subscribePage.scheduleLabel') }}</dt><dd>{{ paymentMode === 'once' ? $t('subscribePage.onePayment') : $t('subscribePage.paymentsSchedule', { count: plan.executions, recurrence: recurrencePhrase }) }}</dd></div>
                <div v-if="memoPreview"><dt>{{ $t('subscribePage.memoLabel') }}</dt><dd><code>{{ memoPreview }}</code></dd></div>
              </dl>
            </details>
          </q-card-section>
        </q-card>

        <q-card v-if="queued" flat bordered class="subscribe-card subscribe-status" aria-live="polite">
          <q-card-section>
            <h2 class="subscribe-subtitle">
              <template v-if="granted">{{ $t('subscribePage.accessGrantedTitle') }}</template>
              <template v-else-if="paymentQueueStatus === QUEUE_STATUS.FAILED">{{ $t('subscribePage.paymentNotSentTitle') }}</template>
              <template v-else-if="paymentQueueStatus === QUEUE_STATUS.SENT">{{ $t('subscribePage.paymentSentTitle') }}</template>
              <template v-else-if="paymentQueueStatus === QUEUE_STATUS.BROADCASTING">{{ $t('subscribePage.sendingPaymentTitle') }}</template>
              <template v-else>{{ $t('subscribePage.paymentQueuedTitle') }}</template>
            </h2>
            <p class="subscribe-muted">
              <template v-if="granted">
                <template v-if="returnTo">
                  {{ $t('subscribePage.grantedReturning') }}
                </template>
                <template v-else>
                  {{ $t('subscribePage.grantedActive') }}
                </template>
              </template>
              <template v-else-if="paymentQueueStatus === QUEUE_STATUS.FAILED">
                {{ paymentQueueError || $t('subscribePage.paymentNotSigned') }}
                {{ $t('subscribePage.retryAfterFailure') }}
              </template>
              <template v-else-if="paymentQueueStatus === QUEUE_STATUS.SENT">
                {{ $t('subscribePage.paymentOnChain') }}
              </template>
              <template v-else>
                {{ $t('subscribePage.approveInWallet') }}
              </template>
            </p>
            <p v-if="queued && !granted && paymentQueueStatus !== 'failed'" class="subscribe-muted">
              {{ $t('subscribePage.slowAccessLead') }}
              <router-link to="/subscriptions">{{ $t('subscribePage.localKeyNoteLink') }}</router-link>
              {{ $t('subscribePage.slowAccessTail') }}
            </p>
            <p v-if="queued" class="subscribe-muted subscribe-queued-summary">
              {{ paymentMode === 'once' ? $t('subscribePage.queuedOneTimeSummary', { price: plan.priceLabel, author: plan.author }) : $t('subscribePage.queuedRecurringSummary', { price: plan.priceLabel, author: plan.author }) }}
            </p>
            <p v-if="pollError" class="subscribe-error" role="alert">{{ pollError }}</p>
            <p v-if="notificationsSupported && !granted" class="subscribe-muted">
              <template v-if="notificationPermission === 'granted'">{{ $t('subscribePage.desktopAlertOn') }}</template>
              <template v-else>
                <q-btn flat dense no-caps color="primary" :label="$t('subscribePage.alertMeButton')" @click="enableAccessAlert" />
              </template>
            </p>
            <div class="subscribe-actions">
              <q-btn
                v-if="granted"
                unelevated
                no-caps
                color="primary"
                :label="$t('subscribePage.backToBlogPost')"
                :to="returnPath"
              />
              <template v-else-if="paymentQueueStatus === QUEUE_STATUS.FAILED">
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  :label="$t('subscribePage.retryPaymentButton')"
                  @click="retryPayment"
                />
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon="schedule"
                  :label="$t('subscribePage.reviewSigningQueue')"
                  @click="reviewQueue"
                />
              </template>
              <template v-else>
                <q-btn
                  v-if="paymentQueueStatus === QUEUE_STATUS.SENT"
                  flat
                  no-caps
                  :label="$t('subscribePage.checkAgainButton')"
                  :loading="checking"
                  @click="checkBulletin"
                />
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon="schedule"
                  :label="$t('subscribePage.reviewSigningQueue')"
                  @click="reviewQueue"
                />
              </template>
              <q-btn flat no-caps :label="$t('subscribePage.manageSubscriptionsButton')" to="/subscriptions" />
            </div>
          </q-card-section>
        </q-card>

        <p class="subscribe-restore">
          {{ $t('subscribePage.restoreLead') }} <router-link to="/subscriptions">{{ $t('subscribePage.restoreLink') }}</router-link>.
        </p>
      </template>
    </div>
  </q-page>
</template>

<style scoped>
.subscribe-page {
  background: var(--c-bg);
}

.subscribe-shell {
  max-width: 760px;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
}

.subscribe-crumb {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin-bottom: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.subscribe-crumb a {
  color: var(--c-link);
  text-decoration: none;
}

.subscribe-head {
  margin-bottom: 1.1rem;
}

.subscribe-kicker {
  margin: 0 0 0.45rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.subscribe-author {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.55rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.subscribe-author strong {
  color: var(--c-text);
}

.subscribe-author__avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
}

.subscribe-title {
  margin: 0;
  font-size: clamp(1.55rem, 3vw, 2.1rem);
  line-height: 1.18;
}

.subscribe-lede {
  max-width: 58ch;
}

.subscribe-subtitle {
  margin: 0 0 0.8rem;
  font-size: var(--fs-base);
}

.subscribe-muted {
  margin: 0.4rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.subscribe-muted a {
  color: var(--c-link);
}

.subscribe-card {
  background: var(--c-surface);
  border-color: var(--c-border);
  margin-bottom: 1rem;
}

.subscribe-status {
  border-color: var(--c-positive);
}

.subscribe-plan {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
  justify-content: space-between;
}

.subscribe-price {
  margin: 0;
  font-size: var(--fs-2xl);
  font-weight: 700;
}

.subscribe-badge {
  padding: 0.2rem 0.6rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.subscribe-includes {
  margin: 1.2rem 0 0.5rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.subscribe-benefits {
  display: grid;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--c-text);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.subscribe-benefits li {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
}

.subscribe-benefits .q-icon {
  flex: none;
  margin-top: 0.12rem;
  color: var(--c-primary);
}

.subscribe-next {
  margin-top: 1.2rem;
  padding-top: 1rem;
  border-top: 1px solid var(--c-border-subtle);
}

.subscribe-label {
  margin: 0 0 0.5rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.subscribe-steps {
  margin: 0;
  padding-left: 1.2rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.subscribe-help {
  margin-top: 0.8rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.subscribe-help summary {
  cursor: pointer;
  color: var(--c-link);
}

.subscribe-help p {
  margin: 0.5rem 0 0;
  max-width: 62ch;
}

.subscribe-modes {
  display: grid;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

.subscribe-mode {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.75rem 0.85rem;
  border: 1px solid var(--c-border);
  border-radius: 10px;
  background: var(--c-surface-2);
  cursor: pointer;
}

.subscribe-mode--active {
  border-color: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 8%, var(--c-surface));
}

.subscribe-mode input {
  flex: none;
  accent-color: var(--c-primary);
}

.subscribe-mode__copy {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  font-size: var(--fs-sm);
}

.subscribe-mode__copy strong {
  font-weight: 600;
}

.subscribe-mode__copy span {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.subscribe-mode__price {
  margin-left: auto;
  flex: none;
  font-size: var(--fs-sm);
  font-weight: 600;
}

.subscribe-note {
  margin-top: 1rem;
  background: var(--c-surface-2);
  color: var(--c-text);
  border: 1px solid var(--c-border);
  font-size: var(--fs-sm);
}

.subscribe-note--warning {
  border-color: var(--c-warning);
}

.subscribe-signin__copy {
  margin: 0;
}

.subscribe-signin__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.7rem;
}

.subscribe-terms {
  display: flex;
  gap: 0.4rem;
  align-items: flex-start;
  margin-top: 0.9rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.subscribe-terms a {
  color: var(--c-link);
}

.subscribe-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin-top: 1rem;
}

.subscribe-error {
  margin: 0.8rem 0 0;
  color: var(--c-warning);
  font-size: var(--fs-sm);
}

.subscribe-details {
  margin-top: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.subscribe-details summary {
  cursor: pointer;
  color: var(--c-link);
}

.subscribe-details dl {
  display: grid;
  gap: 0.4rem;
  margin: 0.7rem 0 0;
}

.subscribe-details dl > div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}

.subscribe-details dt {
  flex: none;
}

.subscribe-details dd {
  margin: 0;
  text-align: right;
  overflow-wrap: anywhere;
}

.subscribe-details code {
  padding: 0.1rem 0.3rem;
  border-radius: 4px;
  background: var(--c-surface-2);
  color: var(--c-text);
  font-size: var(--fs-2xs);
}

.subscribe-restore {
  margin-top: 1.2rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.subscribe-restore a {
  color: var(--c-link);
}

@media (max-width: 599px) {
  .subscribe-plan {
    flex-direction: column;
    gap: 0.4rem;
  }

  .subscribe-mode__price {
    display: none;
  }

  .subscribe-actions {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>

<script>
import { formatDate, t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import { openLogin } from 'src/utils/openLogin'
import { openSigningQueue } from 'src/utils/openSigningQueue'
import { fetchAccount, fetchPostContent } from 'src/services/chain/chainData'
import { isValidHiveAccountName } from 'src/services/blog/blogHost'
import { parseProductRef } from 'src/services/shop/shopOrders'
import { deriveVaultPlan, parseVaultProduct } from 'src/services/vault/vaultProduct'
import {
  buildOneTimeTransferOperation,
  buildRecurrentTransferOperation,
  buildVaultMemo,
  vaultRecurrenceLabel
} from 'src/services/vault/vaultPayments'
import { base64UrlEncode, randomBytes, readerKeyThumbprint } from 'src/services/vault/vaultCrypto'
import { bulletinFromReplies } from 'src/services/vault/vaultBulletin'
import { hive } from 'src/services/hive/hive'
import { parseRcAccount } from 'src/services/vault/vaultPreflight'
import { QUEUE_STATUS } from 'src/services/queue/queue'
import {
  requestVaultNotificationPermission,
  showVaultNotification,
  vaultNotificationPermission,
  vaultNotificationsSupported
} from 'src/services/vault/vaultAlerts'

const POLL_INTERVAL_MS = 5000
const POLL_SLOW_INTERVAL_MS = 30000
const POLL_FAST_WINDOW_MS = 2 * 60 * 1000
const POLL_MAX_MS = 30 * 60 * 1000
const RETURN_DELAY_MS = 1500
const PERMLINK_RE = /^[a-z0-9][a-z0-9._-]{0,255}$/
const RETURN_BASE = 'https://banksia.invalid'

// The reader-key module is owned by the reader agent. `import.meta.glob` keeps
// this page buildable before that file lands, and loads it automatically once
// it exists.
const READER_KEY_MODULES = import.meta.glob('../services/vault/vaultReaderKey.js')
const UNLOCK_MODULES = import.meta.glob('../services/vault/vaultUnlock.js')

async function loadOptionalModule (modules, path) {
  const loader = modules[path]
  return loader ? loader() : null
}

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

/**
 * Only allow a same-origin path back to the post the reader came from. Absolute
 * URLs, protocol-relative URLs and the subscribe page itself are rejected.
 */
export function safeReturnPath (value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text || !text.startsWith('/') || text.startsWith('//')) return ''
  try {
    const url = new URL(text, RETURN_BASE)
    if (url.origin !== RETURN_BASE) return ''
    if (url.pathname === '/subscribe' || url.pathname.startsWith('/subscribe/')) return ''
    return url.pathname + url.search + url.hash
  } catch {
    return ''
  }
}

/**
 * Validate `/subscribe` query parameters.
 *
 * The blog account is the payment recipient. A product reference must belong to
 * that blog. Price, amount, recurrence and recipient query parameters are
 * deliberately ignored: the product post is the only source of truth.
 */
export function parseSubscribeQuery (query = {}) {
  const blog = normalizeAccount(query && query.blog)
  const returnTo = safeReturnPath(query && query.redirect)
  if (!isValidHiveAccountName(blog)) {
    return {
      ok: false,
      blog: '',
      product: null,
      label: '',
      returnTo,
      error: t('subscribePage.invalidBlogAccount')
    }
  }
  const raw = query && query.product !== undefined && query.product !== null && String(query.product).trim()
    ? String(query.product)
    : blog + '/membership'
  const ref = parseProductRef(raw)
  if (!ref || !PERMLINK_RE.test(ref.permlink)) {
    return {
      ok: false,
      blog,
      product: null,
      label: '',
      returnTo,
      error: t('subscribePage.invalidProductRef')
    }
  }
  if (ref.author !== blog) {
    return {
      ok: false,
      blog,
      product: null,
      label: '',
      returnTo,
      error: t('subscribePage.productWrongBlog', { blog })
    }
  }
  return {
    ok: true,
    blog,
    product: ref,
    label: ref.author + '/' + ref.permlink,
    returnTo,
    error: ''
  }
}

/**
 * Derive the payment plan from the on-chain product post. Query and blog
 * settings never contribute an amount, currency or recurrence.
 */
export function subscribePlanFromPost (post, { blog } = {}) {
  const owner = normalizeAccount(blog)
  if (!isValidHiveAccountName(owner)) {
    return { ok: false, plan: null, error: t('subscribePage.invalidBlog') }
  }
  const product = parseVaultProduct(post)
  if (!product) {
    return { ok: false, plan: null, error: t('subscribePage.notVaultProduct') }
  }
  if (product.author !== owner) {
    return { ok: false, plan: null, error: t('subscribePage.productWrongBlog', { blog: owner }) }
  }
  if (product.status !== 1) {
    return { ok: false, plan: null, error: t('subscribePage.membershipUnavailable') }
  }
  const derived = deriveVaultPlan(post, { fallback: { plan: product.plan } })
  if (!derived || derived.author !== owner) {
    return { ok: false, plan: null, error: t('subscribePage.planUnreadable') }
  }
  return {
    ok: true,
    plan: { ...derived, product: derived.author + '/' + derived.permlink },
    error: ''
  }
}

/** Build the memo and the exact active-key operation for a subscription. */
export function buildSubscribeOperation ({ user, plan, readerKey, sub, oneTime = false } = {}) {
  const from = normalizeAccount(user)
  if (!isValidHiveAccountName(from) || !plan || !plan.author) return null
  const product = plan.product || plan.author + '/' + plan.permlink
  const memo = buildVaultMemo({
    product,
    plan: plan.plan || 'member',
    readerKey,
    sub
  })
  if (!memo) return null
  const operation = oneTime
    ? buildOneTimeTransferOperation({
        from,
        to: plan.author,
        amount: plan.priceLabel || plan.amount,
        memo
      })
    : buildRecurrentTransferOperation({
        from,
        to: plan.author,
        amount: plan.priceLabel || plan.amount,
        recurrence: plan.recurrence,
        executions: plan.executions,
        memo
      })
  return operation ? { memo, operation } : null
}

export function newSubscriptionId () {
  return base64UrlEncode(randomBytes(16))
}

export default {
  name: 'SubscribePage',
  data () {
    return {
      QUEUE_STATUS,
      loading: true,
      error: '',
      needsBlog: false,
      blog: '',
      productRef: '',
      returnTo: '',
      plan: null,
      membershipChecking: false,
      alreadyMember: null,
      openTransfer: null,
      hasLocalKey: false,
      balance: null,
      rc: null,
      readerKey: null,
      keyError: '',
      keyLoading: false,
      keyRequest: 0,
      paidRkt: '',
      paymentMode: 'recurring',
      accepted: false,
      queued: false,
      queueItem: null,
      granted: false,
      checking: false,
      pollError: '',
      pollTimer: null,
      pollStartedAt: 0,
      returnTimer: null,
      operationError: '',
      operation: null,
      notificationPermission: vaultNotificationPermission()
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    authorAvatar () {
      return this.plan ? 'https://images.hive.blog/u/' + this.plan.author + '/avatar' : ''
    },
    paymentModes () {
      if (!this.plan) return []
      const executions = this.plan.executions
      return [
        {
          label: t('subscribePage.recurringMembershipLabel'),
          caption: t('subscribePage.recurringModeCaption', {
            price: this.plan.priceLabel,
            recurrence: this.recurrencePhrase,
            count: executions
          }),
          value: 'recurring'
        },
        {
          label: this.oneOffLabel,
          caption: t('subscribePage.onceModeCaption', {
            price: this.plan.priceLabel,
            access: this.oneOffAccess
          }),
          value: 'once'
        }
      ]
    },
    recurrenceRawLabel () {
      return this.plan ? vaultRecurrenceLabel(this.plan.recurrence) : 'period'
    },
    recurrenceLabel () {
      return this.localizedRecurrenceLabel(this.recurrenceRawLabel)
    },
    onePeriodUnit () {
      const label = this.recurrenceRawLabel
      return ['day', 'week', 'month', 'year'].includes(label) ? label : ''
    },
    oneOffLabel () {
      return this.onePeriodUnit
        ? t('subscribePage.oneOffDuration', { unit: this.recurrenceLabel })
        : t('subscribePage.onePayment')
    },
    oneOffAccess () {
      return this.onePeriodUnit
        ? t('subscribePage.accessOnePeriod', { unit: this.recurrenceLabel })
        : this.recurrenceLabel
    },
    recurrencePhrase () {
      if (this.recurrenceRawLabel === 'period') return t('subscribePage.recurrenceEachPeriod')
      return t('subscribePage.recurrenceEvery', { label: this.recurrenceLabel })
    },
    payButtonLabel () {
      if (!this.plan) return t('subscribePage.continueButton')
      if (this.paymentMode === 'once') {
        return t('subscribePage.payOnce', { price: this.plan.priceLabel })
      }
      return t('subscribePage.payRecurring', {
        price: this.plan.priceLabel,
        recurrence: this.recurrencePhrase
      })
    },
    termsText () {
      if (!this.plan) return ''
      if (this.paymentMode === 'once') {
        return t('subscribePage.termsOneTime', {
          price: this.plan.priceLabel,
          author: this.plan.author
        })
      }
      return t('subscribePage.termsRecurring', {
        price: this.plan.priceLabel,
        recurrence: this.recurrencePhrase,
        author: this.plan.author,
        count: this.plan.executions
      })
    },
    displayDescription () {
      if (this.plan && this.plan.description) return this.plan.description
      return t('subscribePage.defaultDescription', {
        author: this.plan ? this.plan.author : ''
      })
    },
    displayBenefits () {
      if (this.plan && Array.isArray(this.plan.benefits) && this.plan.benefits.length) return this.plan.benefits
      return [
        t('subscribePage.benefitActivePosts'),
        t('subscribePage.benefitArchive'),
        t('subscribePage.benefitCancel'),
        t('subscribePage.benefitAnyDevice')
      ]
    },
    productPath () {
      if (!this.plan) return this.blog ? '/@' + this.blog : '/blogs'
      return '/@' + this.plan.author + '/' + this.plan.permlink
    },
    returnPath () {
      return this.returnTo || this.productPath
    },
    canSubscribe () {
      return Boolean(
        this.loggedInUser &&
        this.plan &&
        this.accepted &&
        !this.queued
      )
    },
    memoPreview () {
      return this.operation ? this.operation[1].memo : ''
    },
    notificationsSupported () {
      return vaultNotificationsSupported()
    },
    alreadyMemberUntil () {
      if (!this.alreadyMember || !this.alreadyMember.expires) return ''
      const date = new Date(this.alreadyMember.expires)
      if (!Number.isFinite(date.getTime())) return ''
      try {
        return formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' })
      } catch {
        return ''
      }
    },
    paymentQueueMeta () {
      if (!this.queueItem) return null
      const index = this.$hiveStore.queue.indexOf(this.queueItem)
      return index >= 0 ? this.$hiveStore.queueMeta[index] : null
    },
    paymentQueueStatus () {
      return this.paymentQueueMeta ? String(this.paymentQueueMeta.status || '') : ''
    },
    paymentQueueError () {
      return this.paymentQueueMeta ? String(this.paymentQueueMeta.error || '') : ''
    }
  },
  watch: {
    loggedInUser (value, previous) {
      if (value === previous || !this.plan) return
      this.readerKey = null
      this.paidRkt = ''
      this.queued = false
      this.queueItem = null
      this.granted = false
      this.checkMembership()
    },
    paymentQueueStatus (value) {
      if (value === QUEUE_STATUS.SENT) {
        this.pollError = ''
        return
      }
      if (value === QUEUE_STATUS.FAILED) {
        this.stopPolling()
        this.pollError = this.paymentQueueError || t('subscribePage.paymentNotSigned')
      }
    }
  },
  created () {
    this.updateMeta()
    this.load()
  },
  mounted () {
    document.addEventListener('visibilitychange', this.onVisibilityChange)
    window.addEventListener('focus', this.onWindowFocus)
  },
  beforeUnmount () {
    this.stopPolling()
    this.stopReturn()
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    window.removeEventListener('focus', this.onWindowFocus)
  },
  methods: {
    localizedRecurrenceLabel (raw) {
      if (raw === 'period') return t('subscribePage.recurrencePeriod')
      if (raw === 'day') return t('subscribePage.recurrenceDay')
      if (raw === 'week') return t('subscribePage.recurrenceWeek')
      if (raw === 'month') return t('subscribePage.recurrenceMonth')
      if (raw === 'year') return t('subscribePage.recurrenceYear')
      const days = /^(\d+) days?$/.exec(raw)
      if (days) return t('subscribePage.recurrenceDays', { count: Number(days[1]) })
      const hours = /^(\d+) hours?$/.exec(raw)
      if (hours) return t('subscribePage.recurrenceHours', { count: Number(hours[1]) })
      return raw
    },
    signIn () {
      openLogin()
    },
    async enableAccessAlert () {
      await requestVaultNotificationPermission()
      this.notificationPermission = vaultNotificationPermission()
      if (this.notificationPermission === 'granted') {
        this.pollError = ''
      }
    },
    reviewQueue () {
      openSigningQueue()
    },
    async load () {
      this.loading = true
      this.error = ''
      this.needsBlog = false
      const parsed = parseSubscribeQuery(this.$route.query)
      this.blog = parsed.blog
      this.returnTo = parsed.returnTo || ''
      if (!parsed.ok) {
        // A bare /subscribe visit is a navigation, not a broken link. Only a
        // malformed or mismatched value should read as an error.
        this.needsBlog = !String(this.$route.query.blog || '').trim()
        this.error = this.needsBlog ? '' : parsed.error
        this.loading = false
        return
      }
      this.productRef = parsed.label
      try {
        const post = await fetchPostContent(parsed.product.author, parsed.product.permlink)
        const result = subscribePlanFromPost(post, { blog: parsed.blog })
        if (!result.ok) {
          this.error = result.error
          return
        }
        this.plan = result.plan
        this.syncQuery(parsed)
        await this.checkMembership()
      } catch (error) {
        this.error = error && error.message ? error.message : t('subscribePage.productLoadError')
      } finally {
        this.loading = false
      }
    },
    async checkMembership () {
      this.membershipChecking = true
      this.alreadyMember = null
      this.openTransfer = null
      this.hasLocalKey = false
      this.balance = null
      this.rc = null
      const account = this.loggedInUser
      const plan = this.plan
      if (!account || !plan) {
        this.membershipChecking = false
        return
      }
      try {
        const keyModule = await loadOptionalModule(READER_KEY_MODULES, '../services/vault/vaultReaderKey.js')
        const [existing, transfers, accountData, rcPayload] = await Promise.all([
          keyModule && typeof keyModule.getReaderKey === 'function'
            ? keyModule.getReaderKey(plan.author, account).catch(() => null)
            : null,
          hive.api.callAsync('condenser_api.find_recurrent_transfers', [account]).catch(() => []),
          fetchAccount(account, { force: true }).catch(() => null),
          hive.api.callAsync('rc_api.find_rc_accounts', { accounts: [account] }).catch(() => null)
        ])
        if (account !== this.loggedInUser || !this.plan || this.plan.author !== plan.author) return
        this.rc = parseRcAccount(rcPayload, account)
        const price = String(plan.priceLabel || plan.amount || '').match(/^([\d.]+)\s*(HBD|HIVE)$/i)
        if (price && accountData) {
          const currency = price[2].toUpperCase()
          const raw = currency === 'HBD' ? accountData.hbd_balance : accountData.balance
          const have = Number(String(raw || '').trim().split(/\s+/)[0])
          const need = Number(price[1])
          if (Number.isFinite(have) && Number.isFinite(need) && need > 0) {
            this.balance = { have, need, currency, enough: have >= need }
          }
        }
        const list = Array.isArray(transfers)
          ? transfers
          : (transfers && Array.isArray(transfers.transfers) ? transfers.transfers : [])
        this.openTransfer = list.find(row => {
          if (!row || String(row.to || '').toLowerCase() !== plan.author.toLowerCase()) return false
          const amount = Number(String(row.amount || '').trim().split(/\s+/)[0])
          if (!Number.isFinite(amount) || amount <= 0) return false
          // Only a recurring payment for this membership product is a duplicate.
          let product = ''
          try {
            const memo = JSON.parse(String(row.memo || ''))
            product = memo && typeof memo.product === 'string' ? memo.product : ''
          } catch {
            // Not a JSON purchase memo; a generic recurring payment is not a
            // reason to block this membership.
          }
          return Boolean(plan.product) && product === plan.product
        }) || null
        if (!existing || !existing.rkt) return
        this.hasLocalKey = true
        this.readerKey = existing
        const bulletin = await this.resolveViaUnlockModule()
        if (!bulletin) return
        const verified = await this.verifyViaUnlockModule(bulletin)
        if (!verified) return
        const merged = await this.entriesViaUnlockModule(bulletin, existing.rkt)
        const planTier = String((this.plan && this.plan.tier) || 'member').trim() || 'member'
        const entry = merged && Array.isArray(merged.entries)
          ? merged.entries.find(item => item && item.rkt === existing.rkt &&
              (String(item.tier || '').trim() || 'member') === planTier)
          : null
        if (entry && Number.isFinite(Date.parse(entry.expires)) && Date.parse(entry.expires) > Date.now()) {
          this.alreadyMember = { expires: entry.expires }
        }
      } catch {
        // The check is advisory; the pay form stays available if a read fails.
      } finally {
        if (account === this.loggedInUser) this.membershipChecking = false
      }
    },
    async ensureKey () {
      const account = this.loggedInUser
      const token = ++this.keyRequest
      this.keyError = ''
      this.keyLoading = true
      try {
        const module = await loadOptionalModule(READER_KEY_MODULES, '../services/vault/vaultReaderKey.js')
        if (!module || typeof module.ensureReaderKey !== 'function') {
          throw new Error(t('subscribePage.readerKeyModuleUnavailable'))
        }
        const key = await module.ensureReaderKey(this.blog, { account })
        // A login change while the key was loading started a newer request. The
        // old result must not replace the key for the new account.
        if (token !== this.keyRequest || account !== this.loggedInUser) return
        if (!key || !key.publicKeyB64) throw new Error(t('subscribePage.readerKeyCreateFailed'))
        const rkt = key.rkt || await readerKeyThumbprint(key.publicKeyB64)
        this.readerKey = {
          publicKeyB64: key.publicKeyB64,
          privateKey: key.privateKey,
          rkt,
          account: key.account || account
        }
      } catch (error) {
        if (token !== this.keyRequest || account !== this.loggedInUser) return
        this.readerKey = null
        this.keyError = t('subscribePage.readerKeyCreateError') +
          (error && error.message ? ' (' + error.message + ')' : '')
      } finally {
        if (token === this.keyRequest) this.keyLoading = false
      }
    },
    syncQuery (parsed) {
      const current = this.$route.query || {}
      const redirect = parsed.returnTo || ''
      if (current.blog === parsed.blog && current.product === parsed.label &&
        (current.redirect || '') === redirect) return
      const query = { blog: parsed.blog, product: parsed.label }
      if (redirect) query.redirect = redirect
      this.$router.replace({ path: '/subscribe', query }).catch(() => {})
    },
    async pay () {
      this.operationError = ''
      if (!this.canSubscribe) return
      if (!this.readerKey) await this.ensureKey()
      if (!this.readerKey) {
        this.operationError = this.keyError || t('subscribePage.readerKeyNotCreatedOnDevice')
        return
      }
      const readerKey = this.readerKey.publicKeyB64
      const paidRkt = this.readerKey.rkt
      const result = buildSubscribeOperation({
        user: this.loggedInUser,
        plan: this.plan,
        readerKey,
        sub: newSubscriptionId(),
        oneTime: this.paymentMode === 'once'
      })
      if (!result) {
        this.operationError = t('subscribePage.paymentPrepError')
        return
      }
      // Poll for the exact key that was put in the memo. The reader key can be
      // replaced after a login change, and polling the current key would then
      // wait for a grant that was never requested.
      this.paidRkt = paidRkt
      this.operation = result.operation
      this.queueItem = this.$hiveStore.addToQueue([this.loggedInUser, 'active', result.operation])
      this.queued = true
      this.startPolling()
    },
    async retryPayment () {
      if (!this.queueItem) return
      this.stopPolling()
      this.$hiveStore.removeFromQueue(this.queueItem)
      this.queueItem = null
      this.queued = false
      this.granted = false
      this.pollError = ''
      await this.pay()
    },
    startPolling () {
      this.stopPolling()
      this.stopReturn()
      this.granted = false
      this.pollError = ''
      this.pollStartedAt = Date.now()
      this.checkBulletin()
      this.schedulePoll()
    },
    schedulePoll () {
      if (this.pollTimer || this.granted) return
      const elapsed = Date.now() - this.pollStartedAt
      if (elapsed >= POLL_MAX_MS) {
        this.pollError = t('subscribePage.accessNotArrived')
        return
      }
      // Check quickly at first, then back off. Keep checking for much longer
      // than the payment window: a relay can publish a grant a minute or two
      // after the HBD fill lands.
      const delay = elapsed < POLL_FAST_WINDOW_MS ? POLL_INTERVAL_MS : POLL_SLOW_INTERVAL_MS
      this.pollTimer = setTimeout(() => {
        this.pollTimer = null
        if (this.granted) return
        this.checkBulletin().finally(() => {
          if (!this.granted) this.schedulePoll()
        })
      }, delay)
    },
    stopPolling () {
      if (this.pollTimer) {
        clearTimeout(this.pollTimer)
        this.pollTimer = null
      }
    },
    stopReturn () {
      if (this.returnTimer) {
        clearTimeout(this.returnTimer)
        this.returnTimer = null
      }
    },
    scheduleReturn () {
      this.stopReturn()
      if (!this.returnTo) return
      this.returnTimer = setTimeout(() => {
        this.returnTimer = null
        if (this.$route.path !== '/subscribe') return
        this.$router.push(this.returnPath).catch(() => {})
      }, RETURN_DELAY_MS)
    },
    onVisibilityChange () {
      if (!document.hidden && this.queued && !this.granted && !this.checking) this.checkBulletin()
    },
    onWindowFocus () {
      if (this.queued && !this.granted && !this.checking) this.checkBulletin()
    },
    async checkBulletin () {
      const rkt = this.paidRkt || (this.readerKey && this.readerKey.rkt)
      if (this.checking || !this.plan || !rkt) return
      this.checking = true
      this.pollError = ''
      try {
        let bulletin = await this.resolveViaUnlockModule()
        if (!bulletin) {
          const replies = await hive.api.callAsync('condenser_api.get_content_replies', [
            this.plan.author,
            this.plan.container
          ])
          bulletin = bulletinFromReplies(replies)
        }
        if (!bulletin) return
        // Verification below accepts the creator's own bulletin or a
        // certificate-gated relay bulletin. Do not reject a relay signer here:
        // that signature is exactly what makes delegated issuance work.
        const verified = await this.verifyViaUnlockModule(bulletin)
        if (!verified) {
          this.pollError = t('subscribePage.accessVerifyPending')
          return
        }
        const merged = await this.entriesViaUnlockModule(bulletin, rkt)
        if (!merged) {
          this.pollError = t('subscribePage.accessCheckPending')
          return
        }
        const entry = Array.isArray(merged.entries)
          ? merged.entries.find(item => item && item.rkt === rkt &&
              (String(item.tier || '').trim() || 'member') ===
                (String((this.plan && this.plan.tier) || 'member').trim() || 'member'))
          : null
        if (entry && Number.isFinite(Date.parse(entry.expires)) && Date.parse(entry.expires) > Date.now()) {
          const wasGranted = this.granted
          this.granted = true
          this.stopPolling()
          this.scheduleReturn()
          if (!wasGranted) {
            showVaultNotification(
              t('subscribePage.notificationTitle'),
              t('subscribePage.notificationBody', { author: this.plan.author }),
              {
                tag: 'vault-access:' + this.plan.author,
                href: this.returnPath
              }
            )
          }
        }
      } catch {
        this.pollError = t('subscribePage.accessCheckPending')
      } finally {
        this.checking = false
      }
    },
    /** Merge v1 parts or the reader's v2 shard before looking for the grant. */
    async entriesViaUnlockModule (bulletin, rkt) {
      const module = await loadOptionalModule(UNLOCK_MODULES, '../services/vault/vaultUnlock.js')
      if (!module || typeof module.loadBulletinEntries !== 'function') return bulletin
      try {
        return await module.loadBulletinEntries({
          bulletin,
          readerRkt: rkt || ''
        })
      } catch {
        return null
      }
    },
    async verifyViaUnlockModule (bulletin) {
      const module = await loadOptionalModule(UNLOCK_MODULES, '../services/vault/vaultUnlock.js')
      if (!module || typeof module.verifyBulletin !== 'function') return false
      const result = await module.verifyBulletin({ bulletin, allowDelegation: true })
      return Boolean(result && result.ok)
    },
    async resolveViaUnlockModule () {
      try {
        const module = await loadOptionalModule(UNLOCK_MODULES, '../services/vault/vaultUnlock.js')
        if (!module || typeof module.resolveBulletin !== 'function') return null
        const resolved = await module.resolveBulletin({
          blog: this.plan.author,
          settings: { container: this.plan.container },
          force: true,
          allowRelay: true
        })
        return resolved && resolved.bulletin ? resolved.bulletin : null
      } catch {
        return null
      }
    },
    updateMeta () {
      setPageMeta({
        title: t('subscribePage.metaTitle'),
        description: t('subscribePage.metaDescription'),
        url: '/subscribe',
        type: 'website',
        noindex: true
      })
    }
  }
}
</script>
