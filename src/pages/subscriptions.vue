<template>
  <q-page class="subs-page">
    <div class="subs-shell">
      <nav class="subs-crumb" :aria-label="$t('subscriptionsPage.breadcrumbAria')">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>{{ $t('subscriptionsPage.title') }}</span>
      </nav>

      <header class="subs-head">
        <p class="subs-kicker">Banksia Vault</p>
        <h1 class="subs-title">{{ subject ? $t('subscriptionsPage.titleWithSubject', { subject }) : $t('subscriptionsPage.title') }}</h1>
        <p class="subs-muted">
          {{ $t('subscriptionsPage.intro') }}
        </p>
      </header>

      <div v-if="!subject" class="subs-state">
        <q-icon name="login" size="28px" />
        <h2>{{ $t('subscriptionsPage.signInTitle') }}</h2>
        <p>{{ $t('subscriptionsPage.signInBody') }}</p>
        <div class="subs-actions">
          <q-btn unelevated no-caps color="primary" :label="$t('userLogin.signIn')" @click="signIn" />
          <q-btn outline no-caps color="primary" :label="$t('subscriptionsPage.createAccount')" to="/join" />
          <q-btn flat no-caps :label="$t('subscriptionsPage.browseBlogs')" to="/blogs" />
        </div>
      </div>

      <div v-else-if="loading" class="subs-grid" role="status" aria-busy="true" :aria-label="$t('subscriptionsPage.loadingAria')">
        <q-card v-for="n in 3" :key="n" flat bordered class="subs-card">
          <q-card-section>
            <q-skeleton type="rect" height="18px" width="45%" />
            <q-skeleton type="rect" height="12px" width="70%" class="q-mt-md" />
          </q-card-section>
        </q-card>
      </div>

      <div v-else-if="error" class="subs-state" role="alert">
        <h2>{{ $t('subscriptionsPage.unavailable') }}</h2>
        <p>{{ error }}</p>
        <q-btn outline no-caps color="primary" :label="$t('common.retry')" @click="load" />
      </div>

      <template v-else>
        <q-banner v-if="readonly" rounded class="subs-banner">
          <template #avatar><q-icon name="visibility" /></template>
          {{ $t('subscriptionsPage.readonlyBanner', { account: subject }) }}
        </q-banner>

        <q-banner v-if="notice" rounded class="subs-banner subs-banner--ok" aria-live="polite">
          <template #avatar><q-icon name="check_circle" /></template>
          {{ notice }}
        </q-banner>
        <q-banner v-if="actionError" rounded class="subs-banner subs-banner--warning" role="alert">
          <template #avatar><q-icon name="error_outline" /></template>
          {{ actionError }}
        </q-banner>

        <q-banner v-if="renewalsSoon.length" rounded class="subs-banner subs-banner--warning" role="status">
          <template #avatar><q-icon name="schedule" /></template>
          <template v-if="renewalsSoon.length === 1">
            {{ $t('subscriptionsPage.renewalSoonOne', { author: renewalsSoon[0].author, date: dateWithRelative(renewalsSoon[0].accessUntil) }) }}
          </template>
          <template v-else>
            {{ $t('subscriptionsPage.renewalSoonMany', { count: renewalsSoon.length }) }}
          </template>
        </q-banner>

        <q-banner v-if="historyTruncated" rounded class="subs-banner subs-banner--warning" role="status">
          <template #avatar><q-icon name="history" /></template>
          {{ $t('subscriptionsPage.historyTruncated', { count: tidyNumber(historyScanned) }) }}
          <router-link :to="'/@' + subject + '/transfers'">{{ $t('subscriptionsPage.openTransferHistory') }}</router-link>.
        </q-banner>

        <section aria-labelledby="subs-memberships-title">
          <h2 id="subs-memberships-title" class="subs-section-title">{{ $t('subscriptionsPage.memberships') }}</h2>

          <div v-if="!plans.length" class="subs-state subs-state--compact">
            <h3>{{ $t('subscriptionsPage.noMemberships') }}</h3>
            <p>{{ $t('subscriptionsPage.noMembershipsHint', { action: $t('subscriptionsPage.becomeMember') }) }}</p>
            <p>{{ $t('subscriptionsPage.otherDeviceHint', { section: $t('subscriptionsPage.devicesAndRecovery') }) }}</p>
            <div class="subs-actions">
              <q-btn outline no-caps color="primary" :label="$t('subscriptionsPage.findBlog')" to="/blogs" />
              <q-btn flat no-caps :label="$t('subscriptionsPage.checkOrders')" to="/orders" />
            </div>
          </div>

          <ul v-else class="subs-list">
            <li v-for="plan in plans" :key="plan.product" class="subs-item">
              <q-card flat bordered class="subs-card">
                <q-card-section>
                  <div class="subs-item-head">
                    <div>
                      <h3 class="subs-item-title">
                        <router-link :to="'/@' + plan.author">{{ plan.title || $t('subscriptionsPage.membershipName', { author: plan.author }) }}</router-link>
                      </h3>
                      <p class="subs-muted">
                        {{ $t('subscriptionsPage.planAmountLine', { author: plan.author, amount: plan.amount, period: plan.recurrenceLabel || $t('subscriptionsPage.month') }) }}
                      </p>
                    </div>
                    <span class="subs-pill" :class="'subs-pill--' + plan.status">{{ plan.statusLabel }}</span>
                  </div>

                  <p
                    v-if="summaryFor(plan)"
                    class="subs-status"
                    :class="'subs-status--' + summaryFor(plan).tone"
                  >
                    <strong>{{ summaryFor(plan).title }}</strong>
                    <span>{{ summaryFor(plan).note }}</span>
                  </p>

                  <dl class="subs-facts">
                    <div><dt>{{ $t('subscriptionsPage.nextPayment') }}</dt><dd>{{ dateWithRelative(plan.nextPayment) }}</dd></div>
                    <div><dt>{{ $t('subscriptionsPage.accessUntil') }}</dt><dd>{{ dateWithRelative(plan.accessUntil) }}</dd></div>
                    <div><dt>{{ $t('subscriptionsPage.paymentsLeft') }}</dt><dd>{{ plan.remainingExecutions === null ? '—' : plan.remainingExecutions }}</dd></div>
                    <div><dt>{{ $t('subscriptionsPage.lastPayment') }}</dt><dd>{{ plan.lastPayment ? shortDate(plan.lastPayment) : '—' }}</dd></div>
                  </dl>

                  <p v-if="plan.lastTxid" class="subs-tx">
                    {{ $t('subscriptionsPage.lastTransaction') }}
                    <router-link :to="'/tx/' + plan.lastTxid">{{ plan.lastTxid }}</router-link>
                  </p>
                  <p v-else-if="plan.lastTxBlock" class="subs-tx">
                    {{ $t('subscriptionsPage.lastPaymentIncluded') }}
                    <router-link :to="'/b/' + plan.lastTxBlock">{{ $t('subscriptionsPage.blockLink', { block: tidyNumber(plan.lastTxBlock) }) }}</router-link>
                  </p>

                  <div class="subs-actions">
                    <q-btn
                      v-if="!readonly && summaryFor(plan) && summaryFor(plan).renew && renewLocation(plan)"
                      unelevated
                      no-caps
                      color="primary"
                      :label="summaryFor(plan).renewLabel"
                      :to="renewLocation(plan)"
                    />
                    <q-btn
                      v-if="plan.status === 'active' && plan.hasOpenTransfer && !readonly"
                      outline
                      no-caps
                      color="warning"
                      :label="$t('common.cancel')"
                      @click="confirmCancel(plan)"
                    />
                    <q-btn
                      v-if="plan.status === 'active' && !readonly && !hasLocalDeviceKey(plan)"
                      outline
                      no-caps
                      color="primary"
                      :label="$t('subscriptionsPage.useThisDevice')"
                      :loading="busy === 'device'"
                      @click="useDevice(plan)"
                    />
                    <q-btn flat no-caps color="primary" :label="$t('subscriptionsPage.restoreAccess')" :to="'/@' + plan.author + '/' + plan.permlink" />
                    <q-btn
                      v-if="plan.nextPayment || plan.accessUntil"
                      flat
                      no-caps
                      icon="event"
                      :label="$t('subscriptionsPage.addReminder')"
                      @click="downloadReminder(plan)"
                    />
                  </div>
                </q-card-section>
              </q-card>
            </li>
          </ul>
        </section>

        <section aria-labelledby="subs-history-title">
          <h2 id="subs-history-title" class="subs-section-title">{{ $t('subscriptionsPage.paymentHistory') }}</h2>
          <q-card flat bordered class="subs-card">
            <q-card-section>
              <div class="subs-table-wrap" role="region" :aria-label="$t('subscriptionsPage.paymentHistory')" tabindex="0">
                <table class="subs-table">
                  <caption class="subs-visually-hidden">{{ $t('subscriptionsPage.paymentHistoryCaption', { account: subject }) }}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{{ $t('subscriptionsPage.colDate') }}</th>
                      <th scope="col">{{ $t('subscriptionsPage.colCreator') }}</th>
                      <th scope="col">{{ $t('subscriptionsPage.colAmount') }}</th>
                      <th scope="col">{{ $t('subscriptionsPage.colTransaction') }}</th>
                      <th scope="col">{{ $t('subscriptionsPage.colStatus') }}</th>
                      <th scope="col">{{ $t('subscriptionsPage.colReceipt') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="payment in payments" :key="payment.key">
                      <td>{{ shortDate(payment.timestamp) }}</td>
                      <td><router-link :to="'/@' + payment.author">@{{ payment.author }}</router-link></td>
                      <td>{{ payment.amount }}</td>
                      <td>
                        <router-link v-if="payment.txid" :to="'/tx/' + payment.txid">{{ shortTx(payment.txid) }}</router-link>
                        <router-link v-else-if="payment.block" :to="'/b/' + payment.block">{{ $t('subscriptionsPage.blockLink', { block: tidyNumber(payment.block) }) }}</router-link>
                        <span v-else>—</span>
                      </td>
                      <td>{{ payment.statusLabel }}</td>
                      <td>
                        <q-btn
                          flat
                          dense
                          no-caps
                          size="sm"
                          :label="$t('subscriptionsPage.download')"
                          :aria-label="$t('subscriptionsPage.downloadReceiptAria', { amount: payment.amount })"
                          @click="downloadReceipt(payment)"
                        />
                      </td>
                    </tr>
                    <tr v-if="!payments.length">
                      <td colspan="6" class="subs-empty">{{ $t('subscriptionsPage.noPayments') }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </q-card-section>
          </q-card>
        </section>

        <section aria-labelledby="subs-keys-title">
          <h2 id="subs-keys-title" class="subs-section-title">{{ $t('subscriptionsPage.devicesAndRecovery') }}</h2>
          <q-card flat bordered class="subs-card">
            <q-card-section>
              <p class="subs-muted">
                {{ $t('subscriptionsPage.devicesIntro') }}
              </p>
              <p v-if="readerKeyError" class="subs-error" role="alert">{{ readerKeyError }}</p>
              <div v-else-if="!readerKeys.length" class="subs-muted">
                {{ $t('subscriptionsPage.noReaderKeys') }}
              </div>
              <div v-else class="subs-table-wrap" role="region" :aria-label="$t('subscriptionsPage.readerKeysRegionAria')" tabindex="0">
                <table class="subs-table">
                  <caption class="subs-visually-hidden">{{ $t('subscriptionsPage.readerKeysCaption') }}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{{ $t('subscriptionsPage.colBlog') }}</th>
                      <th scope="col">{{ $t('subscriptionsPage.colAccount') }}</th>
                      <th scope="col">{{ $t('subscriptionsPage.colDeviceKey') }}</th>
                      <th scope="col">{{ $t('subscriptionsPage.colCreated') }}</th>
                      <th scope="col">{{ $t('subscriptionsPage.colActions') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="key in readerKeys" :key="(key.blog || subject) + ':' + (key.account || '') + ':' + key.rkt">
                      <td>@{{ key.blog || subject }}</td>
                      <td>{{ key.account ? '@' + key.account : '—' }}</td>
                      <td>
                        <code>{{ shortKey(key.rkt) }}</code>
                        <span v-if="key.pendingRkt" class="subs-pill subs-pill--active subs-key-pill">{{ $t('subscriptionsPage.keyPending') }}</span>
                        <span v-else-if="key.previousRkt" class="subs-pill subs-pill--expired subs-key-pill">{{ $t('subscriptionsPage.keyCleanup') }}</span>
                        <span v-if="key.hasPasskey" class="subs-pill subs-pill--active subs-key-pill">{{ $t('subscriptionsPage.keyPasskeyProtected') }}</span>
                        <span v-if="key.hasPasskey && !key.unlocked" class="subs-pill subs-pill--expired subs-key-pill">{{ $t('subscriptionsPage.keyLocked') }}</span>
                      </td>
                      <td>{{ key.created ? shortDate(key.created) : '—' }}</td>
                      <td>
                        <div class="subs-row-actions">
                          <template v-if="key.own && key.hasPasskey">
                            <q-btn
                              v-if="!key.unlocked"
                              flat
                              dense
                              no-caps
                              size="sm"
                              color="primary"
                              :label="$t('subscriptionsPage.unlockWithPasskey')"
                              :disable="readonly"
                              :loading="busy === 'passkey'"
                              @click="unlockReaderPasskey(key)"
                            />
                            <q-btn
                              v-else
                              flat
                              dense
                              no-caps
                              size="sm"
                              :label="$t('subscriptionsPage.lock')"
                              :disable="readonly"
                              @click="lockReaderPasskey(key)"
                            />
                          </template>
                          <q-btn
                            v-if="key.own && passkeySupported && !key.pendingRkt"
                            flat
                            dense
                            no-caps
                            size="sm"
                            color="primary"
                            :label="$t('subscriptionsPage.addPasskey')"
                            :disable="readonly"
                            :loading="busy === 'passkey'"
                            @click="addReaderPasskey(key)"
                          />
                          <q-btn-dropdown
                            v-if="key.own && key.hasPasskey && key.passkeySlots.length"
                            flat
                            dense
                            no-caps
                            size="sm"
                            :label="$t('subscriptionsPage.removePasskey')"
                            :disable="readonly || busy === 'passkey'"
                          >
                            <q-list dense>
                              <q-item
                                v-for="slot in key.passkeySlots"
                                :key="slot.credentialId"
                                clickable
                                v-close-popup
                                @click="removeReaderPasskey(key, slot)"
                              >
                                <q-item-section>{{ slot.label }}</q-item-section>
                              </q-item>
                            </q-list>
                          </q-btn-dropdown>
                          <q-btn
                            v-if="key.own && !key.pendingRkt"
                            flat
                            dense
                            no-caps
                            size="sm"
                            color="primary"
                            icon="qr_code_2"
                            :label="$t('subscriptionsPage.transferToDevice')"
                            :disable="readonly || busy === 'pairing'"
                            @click="openReaderTransfer(key)"
                          />
                          <q-btn flat dense no-caps size="sm" :label="$t('subscriptionsPage.exportRecovery')" :disable="readonly" @click="exportRecovery(key)" />
                          <q-btn
                            v-if="key.own && !key.pendingRkt && !key.previousRkt && !key.hasPasskey"
                            flat
                            dense
                            no-caps
                            size="sm"
                            color="primary"
                            :label="$t('subscriptionsPage.startRotation')"
                            :disable="readonly"
                            :loading="busy === 'rotate'"
                            @click="confirmStartRotation(key)"
                          />
                          <template v-if="key.own && key.pendingRkt">
                            <q-btn
                              flat
                              dense
                              no-caps
                              size="sm"
                              color="primary"
                              :label="$t('subscriptionsPage.finishRotation')"
                              :disable="readonly"
                              :loading="busy === 'rotate'"
                              @click="confirmFinishRotation(key)"
                            />
                            <q-btn
                              flat
                              dense
                              no-caps
                              size="sm"
                              color="warning"
                              :label="$t('subscriptionsPage.cancelRotation')"
                              :disable="readonly"
                              :loading="busy === 'rotate'"
                              @click="confirmCancelRotation(key)"
                            />
                          </template>
                          <q-btn
                            v-if="key.own && key.previousRkt"
                            flat
                            dense
                            no-caps
                            size="sm"
                            color="warning"
                            :label="$t('subscriptionsPage.removeOldKey')"
                            :disable="readonly"
                            :loading="busy === 'rotate'"
                            @click="confirmRemovePreviousKey(key)"
                          />
                          <q-btn
                            v-if="key.own && !key.pendingRkt"
                            flat
                            dense
                            no-caps
                            size="sm"
                            color="warning"
                            :label="$t('subscriptionsPage.removeFromAccount')"
                            :disable="readonly"
                            @click="confirmRemoveAccountKey(key)"
                          />
                          <q-btn
                            v-if="!key.pendingRkt"
                            flat
                            dense
                            no-caps
                            size="sm"
                            color="warning"
                            :label="$t('subscriptionsPage.forgetOnDevice')"
                            :disable="readonly"
                            @click="confirmForget(key)"
                          />
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div class="subs-import">
                <label class="subs-import-label" for="subs-recovery-file">{{ $t('subscriptionsPage.importRecovery') }}</label>
                <input id="subs-recovery-file" type="file" accept="application/json,.json" :disabled="readonly" @change="pickRecoveryFile" />
                <q-btn outline no-caps color="primary" :label="$t('subscriptionsPage.importRecovery')" :disable="readonly || !recoveryFile" :loading="busy === 'import'" @click="importRecovery" />
              </div>

              <div class="subs-import subs-pairing">
                <div class="subs-pairing__copy">
                  <div class="subs-import-label">{{ $t('subscriptionsPage.pairDevice') }}</div>
                  <p class="subs-muted subs-muted--small">
                    {{ $t('subscriptionsPage.pairIntro') }}
                  </p>
                  <p v-if="!passkeySupported" class="subs-muted subs-muted--small">
                    {{ $t('subscriptionsPage.passkeysUnsupported') }}
                  </p>
                </div>
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon="qr_code_2"
                  :label="$t('subscriptionsPage.receiveReaderKey')"
                  :disable="readonly || !passkeySupported || !loggedInUser"
                  :loading="busy === 'pairing'"
                  @click="openReaderReceive"
                />
              </div>
              <p class="subs-muted subs-muted--small">
                {{ $t('subscriptionsPage.readerKeyWarning') }}
              </p>
            </q-card-section>
          </q-card>
        </section>
        <DevicePairingDialog
          v-model="pairingOpen"
          :mode="pairingMode"
          :scope="'vault'"
          :context="pairingContext"
          :title="pairingTitle"
          :complete-target="completeReaderPairing"
          :source-payload="buildReaderPairingPayload"
        />
      </template>
    </div>
  </q-page>
</template>

<style scoped>
.subs-page {
  background: var(--c-bg);
}

.subs-shell {
  max-width: 900px;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
}

.subs-crumb {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin-bottom: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.subs-crumb a {
  color: var(--c-link);
  text-decoration: none;
}

.subs-head {
  margin-bottom: 1.2rem;
}

.subs-kicker {
  margin: 0 0 0.25rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.subs-title {
  margin: 0;
  font-size: clamp(1.4rem, 3vw, 2rem);
  line-height: 1.2;
}

.subs-muted {
  margin: 0.4rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.subs-muted--small {
  font-size: var(--fs-xs);
}

.subs-state {
  display: grid;
  justify-items: start;
  gap: 0.5rem;
  padding: 1.2rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: var(--c-surface);
}

.subs-state--compact {
  margin-bottom: 0.8rem;
}

.subs-state h2,
.subs-state h3 {
  margin: 0;
  font-size: var(--fs-base);
}

.subs-state p {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.subs-banner {
  margin-bottom: 1rem;
  background: var(--c-surface-2);
  color: var(--c-text);
  border: 1px solid var(--c-border);
  font-size: var(--fs-sm);
}

.subs-banner--ok {
  border-color: var(--c-positive);
}

.subs-banner--warning {
  border-color: var(--c-warning);
}

.subs-banner a {
  color: var(--c-link);
  text-decoration: underline;
  text-underline-offset: 0.15em;
}

.subs-section-title {
  margin: 1.6rem 0 0.6rem;
  font-size: var(--fs-md);
}

.subs-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.7rem;
}

.subs-card {
  background: var(--c-surface);
  border-color: var(--c-border);
}

.subs-item-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.8rem;
}

.subs-item-title {
  margin: 0;
  font-size: var(--fs-base);
}

.subs-item-title a {
  color: var(--c-link);
  text-decoration: none;
}

.subs-pill {
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.subs-pill--active {
  border-color: var(--c-positive);
  color: var(--c-positive);
}

.subs-pill--expired,
.subs-pill--canceled {
  border-color: var(--c-warning);
  color: var(--c-warning);
}

.subs-key-pill {
  display: inline-block;
  margin-left: 0.4rem;
  vertical-align: middle;
}

.subs-status {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.35rem;
  margin: 0.75rem 0 0;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
  font-size: var(--fs-sm);
  line-height: 1.45;
}

.subs-status strong {
  font-weight: 600;
}

.subs-status--active strong {
  color: var(--c-positive);
}

.subs-status--warning,
.subs-status--ended {
  border-color: color-mix(in srgb, var(--c-warning) 55%, var(--c-border));
}

.subs-status--warning strong,
.subs-status--ended strong {
  color: var(--c-warning);
}

.subs-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 0.7rem;
  margin: 0.9rem 0 0;
}

.subs-facts dt {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.subs-facts dd {
  margin: 0.2rem 0 0;
  font-size: var(--fs-sm);
}

.subs-tx {
  margin: 0.7rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.subs-tx a {
  color: var(--c-link);
}

.subs-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.8rem;
}

.subs-table-wrap {
  width: 100%;
  overflow-x: auto;
}

.subs-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-xs);
}

.subs-table th,
.subs-table td {
  padding: 0.5rem 0.55rem;
  border-bottom: 1px solid var(--c-border-subtle);
  text-align: left;
  vertical-align: middle;
  white-space: nowrap;
}

.subs-table th {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.subs-table code {
  padding: 0.05rem 0.2rem;
  border-radius: 4px;
  background: var(--c-surface-2);
}

.subs-table a {
  color: var(--c-link);
}

.subs-empty {
  padding: 1rem 0.5rem;
  color: var(--c-text-muted);
  white-space: normal;
}

.subs-row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.15rem;
}

.subs-import {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.9rem;
}

 .subs-pairing {
   display: flex;
   align-items: flex-start;
   justify-content: space-between;
   gap: 0.75rem;
   flex-wrap: wrap;
   margin-top: 0.75rem;
   padding-top: 0.75rem;
   border-top: 1px solid var(--border-subtle);
 }

 .subs-pairing__copy {
   flex: 1 1 260px;
   min-width: 0;
 }

 .subs-pairing__copy .subs-muted--small {
   margin-top: 0.25rem;
 }

.subs-import-label {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.subs-import input[type='file'] {
  max-width: 230px;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.subs-error {
  margin: 0.6rem 0 0;
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.subs-visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 599px) {
  .subs-shell {
    padding: 1rem 0.75rem 3rem;
  }

  .subs-item-head {
    flex-direction: column;
    gap: 0.4rem;
  }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { formatDate, formatNumber, t } from 'src/i18n'
import { openLogin } from 'src/utils/openLogin'
import { isPasskeySupported } from 'src/services/passkeyPrf'
import { normalizePairingContext } from 'src/services/devicePairing'
import DevicePairingDialog from 'src/components/DevicePairingDialog.vue'
import { fetchAccount, fetchAccountHistoryFiltered } from 'src/services/chain/chainData'
import { collectAccountHistory, VAULT_HISTORY_FILTER, vaultHistorySince } from 'src/services/account/accountHistory'
import { hive } from 'src/services/hive/hive'
import { isValidHiveAccountName } from 'src/services/blog/blogHost'
import { formatOrderDate, formatRecurrence } from 'src/services/shop/shopOrders'
import {
  buildCancelOperation,
  nextPaymentDate,
  parseVaultAmount,
  parseVaultMemo
} from 'src/services/vault/vaultPayments'
import { buildRenewalReminder } from 'src/services/vault/vaultReminders'
import { buildVaultReceiptHtml, receiptFileName } from 'src/services/vault/vaultReceipts'

const DAY_MS = 24 * 60 * 60 * 1000
const OPERATIONS = new Set(['transfer', 'fill_recurrent_transfer', 'recurrent_transfer'])

const READER_KEY_MODULES = import.meta.glob('../services/vault/vaultReaderKey.js')

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function timestampMs (value) {
  const text = String(value || '').trim()
  if (!text) return 0
  const time = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(time) ? time : 0
}

function utcDayIndex (ms) {
  return Math.floor(ms / DAY_MS)
}

/** Short UTC date; '' when absent or invalid. */
export function membershipDay (value) {
  const ms = timestampMs(value)
  if (!ms) return ''
  return formatDate(new Date(ms), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  })
}

/** Whole calendar days from `now` to `value`; null when absent. */
export function dayOffset (value, now = Date.now()) {
  const ms = timestampMs(value)
  if (!ms) return null
  const nowMs = Number(now) > 0 ? Number(now) : Date.now()
  return utcDayIndex(ms) - utcDayIndex(nowMs)
}

/** `today`, `tomorrow`, `in 12 days`, `3 days ago`; '' when absent. */
export function relativeDayLabel (value, now = Date.now()) {
  const offset = dayOffset(value, now)
  if (offset === null) return ''
  if (offset === 0) return t('subscriptionsPage.relativeToday')
  if (offset === 1) return t('subscriptionsPage.relativeTomorrow')
  if (offset === -1) return t('subscriptionsPage.relativeYesterday')
  if (offset > 1) return t('subscriptionsPage.relativeInDays', { count: offset })
  return t('subscriptionsPage.relativeDaysAgo', { count: Math.abs(offset) })
}

/**
 * Plain-language lifecycle summary for one reader plan.
 *
 * `expires`/`accessUntil` is the end of paid access; only an open recurring
 * transfer can extend it, so "Renews" copy is reserved for `hasOpenTransfer`.
 *
 * @param {object} plan A row from `readerPlans`.
 * @returns {{ tone: 'active'|'warning'|'ended', title: string, note: string, renew: boolean, renewLabel: string }}
 */
export function membershipSummary (plan, now = Date.now()) {
  const nowMs = Number(now) > 0 ? Number(now) : Date.now()
  const current = plan && typeof plan === 'object' ? plan : {}
  const status = String(current.status || '')
  const open = Boolean(current.hasOpenTransfer)
  const accessMs = timestampMs(current.accessUntil)
  const accessDay = membershipDay(current.accessUntil)
  const accessOffset = accessMs ? dayOffset(current.accessUntil, nowMs) : null
  const accessRelative = accessMs ? relativeDayLabel(current.accessUntil, nowMs) : ''
  const renewDay = membershipDay(current.nextPayment)
  const renewRelative = current.nextPayment ? relativeDayLabel(current.nextPayment, nowMs) : ''
  const ended = status === 'expired' ||
    (status === 'canceled' && (!accessMs || accessMs <= nowMs)) ||
    (accessMs > 0 && accessMs <= nowMs && !open)

  if (ended) {
    const noteParts = []
    if (status === 'canceled') noteParts.push(t('subscriptionsPage.canceledNote'))
    noteParts.push(accessMs
      ? t('subscriptionsPage.accessEndedNote', { relative: accessRelative, date: accessDay })
      : t('subscriptionsPage.paidAccessEndedNote'))
    noteParts.push(t(status === 'canceled' ? 'subscriptionsPage.rejoinKeepReading' : 'subscriptionsPage.renewKeepReading'))
    return {
      tone: 'ended',
      title: t('subscriptionsPage.membershipEnded'),
      note: noteParts.join(' '),
      renew: true,
      renewLabel: t(status === 'canceled' ? 'subscriptionsPage.rejoinMembership' : 'subscriptionsPage.renewMembership')
    }
  }

  if (status === 'canceled') {
    const noteParts = []
    if (accessMs) {
      noteParts.push(t('subscriptionsPage.accessEndsNote', { relative: accessRelative, date: accessDay }))
    }
    noteParts.push(t('subscriptionsPage.rejoinKeepMembership'))
    return {
      tone: 'warning',
      title: t('subscriptionsPage.statusCanceled'),
      note: noteParts.join(' '),
      renew: true,
      renewLabel: t('subscriptionsPage.rejoinMembership')
    }
  }

  if (open) {
    if (accessMs && accessMs <= nowMs) {
      return {
        tone: 'warning',
        title: t('subscriptionsPage.renewingPaused'),
        note: renewDay
          ? t('subscriptionsPage.accessEndedNextDue', { relative: renewRelative, date: renewDay })
          : t('subscriptionsPage.accessEndedRecurringOpen'),
        renew: false,
        renewLabel: ''
      }
    }
    const soon = accessOffset !== null && accessOffset <= 7
    return {
      tone: soon ? 'warning' : 'active',
      title: soon
        ? (renewDay ? t('subscriptionsPage.renewsSoonOn', { date: renewDay }) : t('subscriptionsPage.renewsSoon'))
        : (renewDay ? t('subscriptionsPage.renewsOn', { date: renewDay }) : t('subscriptionsPage.renewsAutomatically')),
      note: soon
        ? t('subscriptionsPage.nextPaymentDueNote', { relative: renewRelative || t('subscriptionsPage.relativeSoon') })
        : t('subscriptionsPage.recurringKeepsAccess'),
      renew: false,
      renewLabel: ''
    }
  }

  if (accessOffset === null) {
    return {
      tone: 'active',
      title: t('subscriptionsPage.statusActive'),
      note: t('subscriptionsPage.noRenewalScheduled'),
      renew: false,
      renewLabel: ''
    }
  }

  if (accessOffset <= 7) {
    return {
      tone: 'warning',
      title: t('subscriptionsPage.endsSoon'),
      note: t('subscriptionsPage.accessEndsNoRenewal', { relative: accessRelative, date: accessDay }),
      renew: true,
      renewLabel: t('subscriptionsPage.renewMembership')
    }
  }

  return {
    tone: 'active',
    title: t('subscriptionsPage.accessEndsOn', { date: accessDay }),
    note: t('subscriptionsPage.noRenewalScheduled'),
    renew: false,
    renewLabel: ''
  }
}

const ZERO_TXID_RE = /^0+$/

// A virtual operation (a recurring fill) has an all-zero trx_id. Linking to
// `/tx/000…` is meaningless, so keep the block and let the UI link there.
function recordOf (row) {
  if (!Array.isArray(row) || row.length < 2 || !row[1] || typeof row[1] !== 'object') return null
  const record = row[1]
  if (!Array.isArray(record.op) || record.op.length < 2) return null
  const rawTxid = record.trx_id ? String(record.trx_id) : ''
  const block = Number(record.block)
  return {
    op: record.op,
    timestamp: record.timestamp || '',
    txid: rawTxid && !ZERO_TXID_RE.test(rawTxid) ? rawTxid : '',
    block: Number.isInteger(block) && block > 0 ? block : 0,
    index: row[0]
  }
}

function productLabel (memo) {
  return memo && memo.product ? memo.product.author + '/' + memo.product.permlink : ''
}

/**
 * Reader-side plan rows from public history plus the open recurrent transfers.
 */
export function readerPlans (history, openTransfers, account, now = Date.now()) {
  const subject = normalizeAccount(account)
  const plans = new Map()
  const open = new Map()
  for (const row of Array.isArray(openTransfers) ? openTransfers : []) {
    if (!row || typeof row !== 'object') continue
    if (normalizeAccount(row.from) !== subject) continue
    const memo = parseVaultMemo(row.memo)
    const label = productLabel(memo)
    if (!label) continue
    const list = open.get(label) || []
    list.push(row)
    open.set(label, list)
  }

  const ordered = (Array.isArray(history) ? history : [])
    .map(recordOf)
    .filter(Boolean)
    .sort((a, b) => timestampMs(a.timestamp) - timestampMs(b.timestamp))

  for (const record of ordered) {
    const [name, body] = record.op
    if (!OPERATIONS.has(name) || !body || typeof body !== 'object') continue
    if (normalizeAccount(body.from) !== subject) continue
    const memo = parseVaultMemo(body.memo)
    const label = productLabel(memo)
    if (!label) continue
    const amount = parseVaultAmount(body.amount)
    if (!amount) continue
    const time = timestampMs(record.timestamp)
    const current = plans.get(label) || {
      product: label,
      author: memo.product.author,
      permlink: memo.product.permlink,
      sub: memo.banksia.sub,
      memo: body.memo,
      amount: body.amount,
      recurrence: 0,
      lastPayment: '',
      lastPaymentMs: 0,
      lastTxid: '',
      lastTxBlock: 0,
      canceledAt: 0,
      oneTime: false,
      pairId: 0,
      hasOpenTransfer: false
    }
    if (name === 'recurrent_transfer') {
      current.memo = body.memo
      current.recurrence = Number(body.recurrence) || current.recurrence
      if (amount.number === 0) current.canceledAt = Math.max(current.canceledAt, time)
    } else {
      current.memo = body.memo
      current.amount = amount.label
      current.oneTime = name === 'transfer'
      if (time >= current.lastPaymentMs) {
        current.lastPaymentMs = time
        current.lastPayment = record.timestamp
        current.lastTxid = record.txid
        current.lastTxBlock = record.block
      }
    }
    plans.set(label, current)
  }

  const rows = []
  for (const plan of plans.values()) {
    const candidates = open.get(plan.product) || []
    const openRow = candidates.find(row =>
      normalizeAccount(row.to) === plan.author &&
      parseVaultAmount(row.amount) &&
      parseVaultAmount(row.amount).label === plan.amount
    ) || candidates[0]
    if (openRow) {
      plan.recurrence = Number(openRow.recurrence) || plan.recurrence
      plan.memo = openRow.memo || plan.memo
      plan.amount = openRow.amount || plan.amount
      plan.pairId = Number.isInteger(Number(openRow.pair_id)) ? Number(openRow.pair_id) : 0
      plan.hasOpenTransfer = true
    }
    const recurrence = plan.recurrence || 730
    // A next payment only exists while a recurring transfer is open. A plan
    // with remaining access but no open transfer must not imply a renewal.
    const next = openRow
      ? (typeof openRow.trigger_date === 'string' && openRow.trigger_date
          ? openRow.trigger_date
          : (plan.lastPaymentMs ? nextPaymentDate(plan.lastPayment, recurrence) : ''))
      : ''
    // Match the grant: one paid period plus the 24-hour grace. A one-time
    // payment buys the plan's recurrence, not a fixed month.
    const accessMs = plan.lastPaymentMs
      ? plan.lastPaymentMs + recurrence * 60 * 60 * 1000 + DAY_MS
      : 0
    const active = Boolean(openRow) || accessMs > now
    let status = active ? 'active' : 'expired'
    if (plan.canceledAt && plan.canceledAt >= plan.lastPaymentMs) status = 'canceled'
    rows.push({
      ...plan,
      recurrence,
      recurrenceLabel: formatRecurrence(recurrence),
      nextPayment: status === 'active' && openRow ? next : '',
      accessUntil: accessMs ? new Date(accessMs).toISOString() : '',
      remainingExecutions: openRow && Number.isFinite(Number(openRow.remaining_executions))
        ? Math.max(0, Math.trunc(Number(openRow.remaining_executions)))
        : null,
      status,
      statusLabel: status === 'active'
        ? t('subscriptionsPage.statusActive')
        : status === 'canceled' ? t('subscriptionsPage.statusCanceled') : t('subscriptionsPage.statusExpired')
    })
  }
  return rows.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1
    return b.lastPaymentMs - a.lastPaymentMs
  })
}

/** Reader-side payment rows for the history table. */
export function readerPayments (history, account) {
  const subject = normalizeAccount(account)
  const payments = []
  for (const row of Array.isArray(history) ? history : []) {
    const record = recordOf(row)
    if (!record) continue
    const [name, body] = record.op
    if (!OPERATIONS.has(name) || !body || typeof body !== 'object') continue
    if (normalizeAccount(body.from) !== subject) continue
    const memo = parseVaultMemo(body.memo)
    const label = productLabel(memo)
    const amount = parseVaultAmount(body.amount)
    if (!label || !amount) continue
    let statusLabel = t('subscriptionsPage.paymentStatusPaid')
    if (name === 'recurrent_transfer') {
      statusLabel = amount.number === 0
        ? t('subscriptionsPage.statusCanceled')
        : t('subscriptionsPage.paymentStatusPlanStarted')
    }
    payments.push({
      key: (record.txid || String(record.index)) + ':' + payments.length,
      timestamp: record.timestamp,
      author: memo.product.author,
      product: label,
      amount: amount.label,
      txid: record.txid,
      block: record.block,
      statusLabel
    })
  }
  return payments.sort((a, b) => timestampMs(b.timestamp) - timestampMs(a.timestamp))
}

function download (filename, text, type = 'application/json') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export default {
  name: 'SubscriptionsPage',
  components: { DevicePairingDialog },
  data () {
    return {
      subject: '',
      loading: true,
      error: '',
      plans: [],
      payments: [],
      historyTruncated: false,
      historyScanned: 0,
      readerKeys: [],
      readerKeyError: '',
      passkeySupported: false,
      recoveryFile: null,
      busy: '',
      notice: '',
      actionError: '',
      pairingOpen: false,
      pairingMode: 'target',
      pairingContext: {},
      pairingTitle: ''
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    readonly () {
      return Boolean(this.subject && this.loggedInUser !== this.subject)
    },
    planSummaries () {
      const now = Date.now()
      const summaries = {}
      for (const plan of this.plans) {
        if (plan && plan.product) summaries[plan.product] = membershipSummary(plan, now)
      }
      return summaries
    },
    renewalsSoon () {
      const now = Date.now()
      const window = 7 * 24 * 60 * 60 * 1000
      return this.plans.filter(plan => {
        const until = Date.parse(plan && plan.accessUntil ? plan.accessUntil : '')
        return Number.isFinite(until) && until > now && until - now <= window
      })
    }
  },
  created () {
    this.subject = this.resolveSubject()
    this.updateMeta()
    if (!this.subject) {
      this.loading = false
      return
    }
    this.load()
    this.loadReaderKeys()
  },
  methods: {
    signIn () {
      openLogin()
    },
    resolveSubject () {
      const requested = normalizeAccount(this.$route.query.account)
      if (requested && isValidHiveAccountName(requested)) return requested
      return normalizeAccount(this.loggedInUser)
    },
    async load () {
      this.loading = true
      this.error = ''
      this.actionError = ''
      try {
        const [historyResult, openTransfers] = await Promise.all([
          collectAccountHistory({
            account: this.subject,
            fetchPage: (name, options) => fetchAccountHistoryFiltered(name, { ...options, ...VAULT_HISTORY_FILTER }),
            pages: 10,
            since: vaultHistorySince()
          }),
          this.fetchOpenTransfers()
        ])
        const history = historyResult.rows
        this.historyTruncated = historyResult.truncated
        this.historyScanned = historyResult.scanned
        this.plans = readerPlans(history, openTransfers, this.subject, Date.now())
        this.payments = readerPayments(history, this.subject)
      } catch (error) {
        this.error = error && error.message ? error.message : t('subscriptionsPage.loadError')
      } finally {
        this.loading = false
      }
    },
    async fetchOpenTransfers () {
      try {
        const result = await hive.api.callAsync('condenser_api.find_recurrent_transfers', [this.subject])
        return Array.isArray(result)
          ? result
          : (result && Array.isArray(result.transfers) ? result.transfers : [])
      } catch {
        return []
      }
    },
    confirmCancel (plan) {
      if (this.readonly) return
      const date = plan.accessUntil
        ? this.shortDate(plan.accessUntil)
        : t('subscriptionsPage.paidPeriodEnd')
      this.$q.dialog({
        title: t('subscriptionsPage.cancelDialogTitle', { author: plan.author }),
        message: plan.pairId
          ? t('subscriptionsPage.cancelDialogMessageWithPair', { pair: plan.pairId, date })
          : t('subscriptionsPage.cancelDialogMessage', { date }),
        cancel: true,
        persistent: true,
        ok: { label: t('subscriptionsPage.queueCancel'), color: 'warning', unelevated: true, noCaps: true }
      }).onOk(() => this.queueCancel(plan))
    },
    queueCancel (plan) {
      this.actionError = ''
      if (!this.subject || this.subject !== this.loggedInUser) {
        this.actionError = t('subscriptionsPage.errorCancelOwn')
        return
      }
      if (!plan || !plan.hasOpenTransfer) {
        this.actionError = t('subscriptionsPage.errorNoOpenTransfer')
        return
      }
      const operation = buildCancelOperation({
        from: this.subject,
        to: plan.author,
        amount: '0.000 HBD',
        recurrence: plan.recurrence || 730,
        executions: 2,
        memo: plan.memo,
        pairId: plan.pairId
      })
      if (!operation) {
        this.actionError = t('subscriptionsPage.errorCancelBuild')
        return
      }
      this.$hiveStore.addToQueue([this.subject, 'active', operation])
      this.notice = t('subscriptionsPage.noticeCancelQueued')
    },
    async loadReaderKeys () {
      this.readerKeyError = ''
      this.passkeySupported = isPasskeySupported()
      try {
        const modules = READER_KEY_MODULES
        const path = '../services/vault/vaultReaderKey.js'
        const loader = modules[path]
        if (!loader) {
          this.readerKeyError = t('subscriptionsPage.errorReaderKeyUnavailable')
          return
        }
        const module = await loader()
        this.readerKeyModule = module
        if (typeof module.listReaderKeys !== 'function') {
          this.readerKeyError = t('subscriptionsPage.errorReaderKeyUnavailable')
          return
        }
        const list = await module.listReaderKeys()
        this.readerKeys = (Array.isArray(list) ? list : [])
          .filter(item => item && typeof item === 'object')
          .map(item => {
            const account = normalizeAccount(item.account || '')
            const passkeySlots = Array.isArray(item.passkeySlots)
              ? item.passkeySlots
                .filter(slot => slot && typeof slot.credentialId === 'string' && slot.credentialId)
                .map(slot => ({
                  credentialId: slot.credentialId,
                  label: typeof slot.label === 'string' && slot.label.trim() ? slot.label : t('subscriptionsPage.passkeyLabel'),
                  createdAt: Number(slot.createdAt) || 0
                }))
              : []
            const hasPasskey = Boolean(item.hasPasskey || passkeySlots.length)
            return {
              blog: normalizeAccount(item.blog || item.blogAccount),
              account,
              own: Boolean(account) && account === normalizeAccount(this.subject),
              rkt: typeof item.rkt === 'string' ? item.rkt : '',
              created: typeof item.created === 'string' ? item.created : (item.createdAt || ''),
              pendingRkt: item.pending && typeof item.pending.rkt === 'string' ? item.pending.rkt : '',
              previousRkt: item.previous && typeof item.previous.rkt === 'string' ? item.previous.rkt : '',
              label: typeof item.label === 'string' ? item.label : '',
              hasPasskey,
              unlocked: hasPasskey ? Boolean(item.unlocked) : true,
              passkeySlots
            }
          })
          .filter(item => item.blog || item.rkt)
      } catch {
        this.readerKeyError = t('subscriptionsPage.errorListReaderKeys')
      }
    },
    hasLocalDeviceKey (plan) {
      const blog = normalizeAccount(plan && plan.author)
      if (!blog) return false
      return this.readerKeys.some(key =>
        normalizeAccount(key.blog) === blog &&
        (!key.account || normalizeAccount(key.account) === normalizeAccount(this.subject))
      )
    },
    confirmStartRotation (key) {
      if (this.readonly || !key) return
      this.$q.dialog({
        title: t('subscriptionsPage.startRotationTitle'),
        message: t('subscriptionsPage.startRotationMessage', { blog: key.blog }),
        cancel: true,
        persistent: true,
        ok: { label: t('subscriptionsPage.createNewKey'), color: 'primary', unelevated: true, noCaps: true }
      }).onOk(() => this.startRotation(key))
    },
    async startRotation (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      if (!module || typeof module.createPendingReaderKey !== 'function') {
        this.actionError = t('subscriptionsPage.errorRotationUnavailable')
        return
      }
      this.busy = 'rotate'
      let rotation = null
      try {
        rotation = await module.createPendingReaderKey(key.blog, key.account || '')
        const { requestReaderDevice } = await import('src/services/vault/vaultDevices')
        const result = await requestReaderDevice({
          account: this.subject,
          blog: key.blog,
          readerKey: rotation.pending.publicKeyB64,
          fetchAccount
        })
        if (!result.ok) throw new Error(result.error)
        if (result.changed && result.operation) {
          this.$hiveStore.addToQueue([this.subject, 'posting', result.operation])
          this.notice = t('subscriptionsPage.noticeNewKeyQueued', { blog: key.blog })
        } else {
          this.notice = t('subscriptionsPage.noticeNewKeyRegistered', { blog: key.blog })
        }
        await this.loadReaderKeys()
      } catch (error) {
        if (rotation && rotation.created) {
          try {
            await module.discardPendingReaderKey(key.blog, key.account || '')
          } catch {
            // Keep the error that stopped the registration; the pending key is
            // harmless if it cannot be discarded because it was never active.
          }
        }
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorNewKeyFailed')
      } finally {
        this.busy = ''
      }
    },
    confirmFinishRotation (key) {
      if (this.readonly || !key) return
      this.$q.dialog({
        title: t('subscriptionsPage.finishRotationTitle'),
        message: t('subscriptionsPage.finishRotationMessage', { blog: key.blog }),
        cancel: true,
        persistent: true,
        ok: { label: t('subscriptionsPage.finishRotation'), color: 'primary', unelevated: true, noCaps: true }
      }).onOk(() => this.finishRotation(key))
    },
    async pendingGrant (key, pending) {
      const [account, vaultSettings, vaultUnlock] = await Promise.all([
        fetchAccount(key.blog, { force: true }),
        import('src/services/vault/vaultSettings'),
        import('src/services/vault/vaultUnlock')
      ])
      if (!account) return { ok: false, reason: 'account' }
      const read = vaultSettings.readVaultSettings(account)
      if (!read.enabled) return { ok: false, reason: 'disabled' }
      return vaultUnlock.hasGrantForReaderKey({
        blog: key.blog,
        readerPublicKey: pending.publicKeyB64,
        settings: read.settings,
        force: true
      })
    },
    grantCheckMessage (key, result) {
      const blog = key && key.blog ? '@' + key.blog : t('subscriptionsPage.thisBlog')
      switch (result && result.reason) {
        case 'account':
          return t('subscriptionsPage.grantAccount', { blog })
        case 'disabled':
          return t('subscriptionsPage.grantDisabled', { blog })
        case 'signature':
          return t('subscriptionsPage.grantSignature', { blog })
        case 'bulletin':
          return t('subscriptionsPage.grantBulletin', { blog })
        case 'no-grant':
          return t('subscriptionsPage.grantNotIssued')
        case 'expired':
          return t('subscriptionsPage.grantExpired')
        default:
          return t('subscriptionsPage.grantDefault')
      }
    },
    async finishRotation (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      if (!module || typeof module.getPendingReaderKey !== 'function' || typeof module.promotePendingReaderKey !== 'function') {
        this.actionError = t('subscriptionsPage.errorRotationUnavailable')
        return
      }
      this.busy = 'rotate'
      try {
        const pending = await module.getPendingReaderKey(key.blog, key.account || '')
        if (!pending) throw new Error(t('subscriptionsPage.errorNoPendingKey'))
        const { requestReaderDevice, requestReaderDeviceRemoval } = await import('src/services/vault/vaultDevices')
        const registration = await requestReaderDevice({
          account: this.subject,
          blog: key.blog,
          readerKey: pending.publicKeyB64,
          fetchAccount
        })
        if (!registration.ok) throw new Error(registration.error)
        if (registration.changed && registration.operation) {
          this.$hiveStore.addToQueue([this.subject, 'posting', registration.operation])
          this.notice = t('subscriptionsPage.noticeRegistrationQueued')
          await this.loadReaderKeys()
          return
        }
        const grant = await this.pendingGrant(key, pending)
        if (!grant.ok) {
          this.actionError = this.grantCheckMessage(key, grant)
          return
        }
        const old = await module.getReaderKey(key.blog, key.account || '')
        const oldKey = old && old.publicKeyB64 ? old.publicKeyB64 : ''
        await module.promotePendingReaderKey(key.blog, key.account || '')
        let removalNotice = t('subscriptionsPage.noticeNewKeyActive')
        if (oldKey && oldKey !== pending.publicKeyB64) {
          try {
            const removal = await requestReaderDeviceRemoval({
              account: this.subject,
              blog: key.blog,
              readerKey: oldKey,
              fetchAccount
            })
            if (!removal.ok) {
              removalNotice = t('subscriptionsPage.noticeNewKeyOldRemovalFailed')
            } else if (removal.changed && removal.operation) {
              this.$hiveStore.addToQueue([this.subject, 'posting', removal.operation])
              removalNotice = t('subscriptionsPage.noticeNewKeyOldRemovalQueued')
            } else {
              removalNotice = t('subscriptionsPage.noticeNewKeyOldAbsent')
            }
          } catch {
            removalNotice = t('subscriptionsPage.noticeNewKeyOldRemovalFailed')
          }
        }
        this.notice = removalNotice
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorNewKeyActivate')
      } finally {
        this.busy = ''
      }
    },
    confirmCancelRotation (key) {
      if (this.readonly || !key) return
      this.$q.dialog({
        title: t('subscriptionsPage.cancelRotationTitle'),
        message: t('subscriptionsPage.cancelRotationMessage', { blog: key.blog }),
        cancel: true,
        persistent: true,
        ok: { label: t('subscriptionsPage.cancelRotation'), color: 'warning', unelevated: true, noCaps: true }
      }).onOk(() => this.cancelRotation(key))
    },
    async cancelRotation (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      if (!module || typeof module.discardPendingReaderKey !== 'function') {
        this.actionError = t('subscriptionsPage.errorRotationUnavailable')
        return
      }
      this.busy = 'rotate'
      try {
        const pending = typeof module.getPendingReaderKey === 'function'
          ? await module.getPendingReaderKey(key.blog, key.account || '')
          : null
        let removalQueued = false
        if (pending) {
          try {
            const { requestReaderDeviceRemoval } = await import('src/services/vault/vaultDevices')
            const result = await requestReaderDeviceRemoval({
              account: this.subject,
              blog: key.blog,
              readerKey: pending.publicKeyB64,
              fetchAccount
            })
            if (result.ok && result.changed && result.operation) {
              this.$hiveStore.addToQueue([this.subject, 'posting', result.operation])
              removalQueued = true
            }
          } catch {
            // Discard the local pending key even if the account cleanup could
            // not be queued; the active key is unchanged.
          }
        }
        await module.discardPendingReaderKey(key.blog, key.account || '')
        this.notice = removalQueued
          ? t('subscriptionsPage.noticePendingDiscardedQueued')
          : t('subscriptionsPage.noticePendingDiscarded')
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorPendingCancel')
      } finally {
        this.busy = ''
      }
    },
    confirmRemovePreviousKey (key) {
      if (this.readonly || !key) return
      this.$q.dialog({
        title: t('subscriptionsPage.removeOldKeyTitle'),
        message: t('subscriptionsPage.removeOldKeyMessage', { blog: key.blog }),
        cancel: true,
        persistent: true,
        ok: { label: t('subscriptionsPage.removeOldKey'), color: 'warning', unelevated: true, noCaps: true }
      }).onOk(() => this.removePreviousAccountKey(key))
    },
    async removePreviousAccountKey (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      if (!module || typeof module.getReaderKey !== 'function' || typeof module.clearPreviousReaderKey !== 'function') {
        this.actionError = t('subscriptionsPage.errorReaderKeyCleanupUnavailable')
        return
      }
      this.busy = 'rotate'
      try {
        const record = await module.getReaderKey(key.blog, key.account || '')
        const previous = record && record.previous
        if (!previous || !previous.publicKeyB64) throw new Error(t('subscriptionsPage.errorNoPreviousKey'))
        const { requestReaderDeviceRemoval } = await import('src/services/vault/vaultDevices')
        const result = await requestReaderDeviceRemoval({
          account: this.subject,
          blog: key.blog,
          readerKey: previous.publicKeyB64,
          fetchAccount
        })
        if (!result.ok) throw new Error(result.error)
        if (result.changed && result.operation) {
          this.$hiveStore.addToQueue([this.subject, 'posting', result.operation])
          this.notice = t('subscriptionsPage.noticeOldKeyRemovalQueued', { blog: key.blog })
        } else {
          await module.clearPreviousReaderKey(key.blog, key.account || '')
          this.notice = t('subscriptionsPage.noticeOldKeyCleared')
        }
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorOldKeyRemove')
      } finally {
        this.busy = ''
      }
    },
    async useDevice (plan) {
      this.actionError = ''
      this.notice = ''
      if (this.readonly || !plan || !this.subject) return
      const module = this.readerKeyModule
      if (!module || typeof module.ensureReaderKey !== 'function') {
        this.actionError = t('subscriptionsPage.errorReaderKeyUnavailable')
        return
      }
      this.busy = 'device'
      try {
        const key = await module.ensureReaderKey(plan.author, { account: this.subject })
        if (!key || !key.publicKeyB64) throw new Error(t('subscriptionsPage.errorReaderKeyCreate'))
        const { requestReaderDevice } = await import('src/services/vault/vaultDevices')
        const result = await requestReaderDevice({
          account: this.subject,
          blog: plan.author,
          readerKey: key.publicKeyB64,
          fetchAccount
        })
        if (!result.ok) throw new Error(result.error)
        if (result.changed && result.operation) {
          this.$hiveStore.addToQueue([this.subject, 'posting', result.operation])
          this.notice = t('subscriptionsPage.noticeDeviceRequestQueued', { blog: plan.author })
        } else {
          this.notice = t('subscriptionsPage.noticeDeviceAlreadyRegistered', { blog: plan.author })
        }
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorDeviceAdd')
      } finally {
        this.busy = ''
      }
    },
    promptPairingValue (title, message, label) {
      return new Promise((resolve, reject) => {
        this.$q.dialog({
          title,
          message,
          prompt: { model: '', label, outlined: true },
          cancel: true,
          persistent: true
        }).onOk(resolve).onCancel(() => reject(new Error('Cancelled by user.')))
      })
    },
    async openReaderReceive () {
      this.actionError = ''
      if (!this.passkeySupported) {
        this.$q.notify({ type: 'warning', message: t('subscriptionsPage.notifyPasskeysUnsupported') })
        return
      }
      if (!this.loggedInUser) {
        openLogin()
        return
      }
      try {
        const rawBlog = await this.promptPairingValue(
          t('subscriptionsPage.receiveReaderKeyTitle'),
          t('subscriptionsPage.receiveReaderKeyPrompt'),
          t('subscriptionsPage.blogAccountLabel')
        )
        const context = normalizePairingContext('vault', {
          blog: rawBlog,
          account: this.loggedInUser
        })
        if (this.readerKeys.some(key => key.blog === context.blog && (key.account || '') === context.account)) {
          this.$q.notify({ type: 'warning', message: t('subscriptionsPage.errorReaderKeyExists', { blog: context.blog }) })
          return
        }
        this.pairingMode = 'target'
        this.pairingContext = context
        this.pairingTitle = t('subscriptionsPage.pairingTitleReceive', { blog: context.blog })
        this.pairingOpen = true
      } catch (error) {
        if (error?.message === 'Cancelled by user.') return
        this.$q.notify({ type: 'negative', message: error?.message || t('subscriptionsPage.errorPairingStart') })
      }
    },
    openReaderTransfer (key) {
      if (!key || !key.own || this.readonly) return
      const blog = key.blog || this.subject
      const account = key.account || this.subject
      if (!blog || !account) {
        this.$q.notify({ type: 'warning', message: t('subscriptionsPage.errorNoPairingAccount') })
        return
      }
      const launch = () => {
        this.pairingMode = 'source'
        this.pairingContext = { blog, account }
        this.pairingTitle = t('subscriptionsPage.pairingTitleTransfer', { blog })
        this.pairingOpen = true
      }
      if (key.hasPasskey) {
        launch()
        return
      }
      this.$q.dialog({
        title: t('subscriptionsPage.transferUnprotectedTitle'),
        message: t('subscriptionsPage.transferUnprotectedMessage'),
        cancel: true,
        persistent: true,
        ok: { label: t('subscriptionsPage.continueLabel'), color: 'primary', unelevated: true, noCaps: true }
      }).onOk(launch)
    },
    async completeReaderPairing (payload) {
      const module = this.readerKeyModule
      const fn = module && module.importReaderKeyTransfer
      if (typeof fn !== 'function') {
        throw new Error(t('subscriptionsPage.errorTransferUnavailable'))
      }
      const account = this.pairingContext.account || this.loggedInUser
      await fn(payload, { account, label: t('subscriptionsPage.passkeyNumber', { number: 1 }) })
      await this.loadReaderKeys()
      const blog = payload?.blog || this.pairingContext.blog
      const message = t('subscriptionsPage.noticeKeyReceived', { blog })
      this.notice = message
      this.$q.notify({ type: 'positive', message })
      return message
    },
    async buildReaderPairingPayload (request) {
      const module = this.readerKeyModule
      const fn = module && module.exportReaderKeyForTransfer
      if (typeof fn !== 'function') {
        throw new Error(t('subscriptionsPage.errorTransferUnavailable'))
      }
      const context = request?.c || {}
      return fn(context.blog || this.pairingContext.blog, {
        account: context.account || this.pairingContext.account
      })
    },
    promptPassphrase (title, message) {
      return new Promise(resolve => {
        this.$q.dialog({
          title,
          message,
          prompt: { model: '', type: 'password' },
          cancel: true,
          persistent: true
        }).onOk(value => resolve(value)).onCancel(() => resolve(''))
      })
    },
    async addReaderPasskey (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      const fn = module && module.enrollReaderKeyPasskey
      if (typeof fn !== 'function') {
        this.actionError = t('subscriptionsPage.errorPasskeySettingsUnavailable')
        return
      }
      this.busy = 'passkey'
      try {
        const blog = key.blog || this.subject
        const account = key.account || this.subject || ''
        const label = t('subscriptionsPage.passkeyNumber', {
          number: (key.passkeySlots && key.passkeySlots.length) + 1
        })
        await fn(blog, { account, label })
        this.notice = key.hasPasskey
          ? t('subscriptionsPage.noticePasskeyAdded', { blog })
          : t('subscriptionsPage.noticePasskeyProtected', { blog })
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorPasskeyAdd')
      } finally {
        this.busy = ''
      }
    },
    async unlockReaderPasskey (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      const fn = module && module.unlockReaderKeyWithPasskey
      if (typeof fn !== 'function') {
        this.actionError = t('subscriptionsPage.errorPasskeyUnlockUnavailable')
        return
      }
      this.busy = 'passkey'
      try {
        const blog = key.blog || this.subject
        const account = key.account || this.subject || ''
        await fn(blog, { account })
        this.notice = t('subscriptionsPage.noticeKeyUnlocked')
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorPasskeyUnlock')
      } finally {
        this.busy = ''
      }
    },
    async lockReaderPasskey (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      const fn = module && module.lockReaderKey
      if (typeof fn !== 'function') {
        this.actionError = t('subscriptionsPage.errorKeyLockUnavailable')
        return
      }
      try {
        const blog = key.blog || this.subject
        const account = key.account || this.subject || ''
        await fn(blog, account)
        this.notice = t('subscriptionsPage.noticeKeyLocked')
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorKeyLock')
      }
    },
    async removeReaderPasskey (key, slot) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      const fn = module && module.removeReaderKeyPasskey
      if (typeof fn !== 'function') {
        this.actionError = t('subscriptionsPage.errorPasskeySettingsUnavailable')
        return
      }
      this.busy = 'passkey'
      try {
        const blog = key.blog || this.subject
        const account = key.account || this.subject || ''
        const result = await fn(blog, slot.credentialId, { account })
        this.notice = result && result.remaining
          ? t('subscriptionsPage.noticePasskeyRemoved', { blog })
          : t('subscriptionsPage.noticePasskeyRemovedUnprotected')
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorPasskeyRemove')
      } finally {
        this.busy = ''
      }
    },
    async exportRecovery (key) {
      this.actionError = ''
      const module = this.readerKeyModule
      const fn = module && (module.exportReaderKeyRecovery || module.exportReaderRecovery || module.exportRecovery)
      if (typeof fn !== 'function') {
        this.actionError = t('subscriptionsPage.errorRecoveryExportUnavailable')
        return
      }
      const passphrase = await this.promptPassphrase(
        t('subscriptionsPage.exportRecoveryTitle'),
        t('subscriptionsPage.exportRecoveryPrompt')
      )
      if (!passphrase) return
      this.busy = 'export'
      try {
        const blog = key.blog || this.subject
        const data = await fn(blog, passphrase, { account: key.account || this.subject })
        download('banksia-vault-recovery-' + blog + '.json', JSON.stringify(data, null, 2))
        this.notice = t('subscriptionsPage.noticeRecoveryExported')
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorRecoveryExport')
      } finally {
        this.busy = ''
      }
    },
    pickRecoveryFile (event) {
      const files = event && event.target && event.target.files
      this.recoveryFile = files && files[0] ? files[0] : null
    },
    async importRecovery () {
      this.actionError = ''
      if (!this.recoveryFile) return
      const module = this.readerKeyModule
      const fn = module && (module.importReaderKeyRecovery || module.importReaderRecovery || module.importRecovery)
      if (typeof fn !== 'function') {
        this.actionError = t('subscriptionsPage.errorRecoveryImportUnavailable')
        return
      }
      const passphrase = await this.promptPassphrase(
        t('subscriptionsPage.importRecoveryTitle'),
        t('subscriptionsPage.importRecoveryPrompt')
      )
      if (!passphrase) return
      this.busy = 'import'
      try {
        const text = await this.recoveryFile.text()
        // A new device may not know which blog the file belongs to yet; the
        // encrypted payload names it. Importing with an empty blog also means a
        // recovery file is never filed under the reader's own account name.
        const record = await fn('', text, passphrase)
        this.recoveryFile = null
        this.notice = t('subscriptionsPage.noticeRecoveryImported', {
          account: (record && record.blog) || this.subject
        })
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorRecoveryImport')
      } finally {
        this.busy = ''
      }
    },
    confirmForget (key) {
      if (this.readonly) return
      const target = key.account
        ? t('subscriptionsPage.forgetKeyTargetAccountBlog', {
            account: key.account,
            blog: key.blog || this.subject
          })
        : t('subscriptionsPage.forgetKeyTargetBlog', { blog: key.blog || this.subject })
      this.$q.dialog({
        title: t('subscriptionsPage.forgetKeyTitle'),
        message: t('subscriptionsPage.forgetKeyMessage', { target }),
        cancel: true,
        persistent: true,
        ok: { label: t('subscriptionsPage.forgetKeyOk'), color: 'warning', unelevated: true, noCaps: true }
      }).onOk(() => this.forgetKey(key))
    },
    async forgetKey (key) {
      this.actionError = ''
      const module = this.readerKeyModule
      const fn = module && (module.forgetReaderKey || module.forgetDeviceKey || module.removeReaderKey)
      if (typeof fn !== 'function') {
        this.actionError = t('subscriptionsPage.errorForgetUnavailable')
        return
      }
      try {
        await fn(key.blog || this.subject, key.account || '')
        this.notice = t('subscriptionsPage.noticeKeyForgotten')
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorDeviceKeyRemove')
      }
    },
    confirmRemoveAccountKey (key) {
      if (this.readonly || !key.own) return
      this.$q.dialog({
        title: t('subscriptionsPage.removeAccountKeyTitle'),
        message: t('subscriptionsPage.removeAccountKeyMessage', { blog: key.blog || this.subject }),
        cancel: true,
        persistent: true,
        ok: { label: t('subscriptionsPage.removeAccountKeyOk'), color: 'warning', unelevated: true, noCaps: true }
      }).onOk(() => this.removeAccountKey(key))
    },
    async removeAccountKey (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      const getKey = module && module.getReaderKey
      if (typeof getKey !== 'function') {
        this.actionError = t('subscriptionsPage.errorReaderKeyUnavailable')
        return
      }
      this.busy = 'device'
      try {
        const record = await getKey(key.blog, key.account)
        if (!record || !record.publicKeyB64) throw new Error(t('subscriptionsPage.errorKeyRead'))
        const { requestReaderDeviceRemoval } = await import('src/services/vault/vaultDevices')
        const result = await requestReaderDeviceRemoval({
          account: this.subject,
          blog: key.blog,
          readerKey: record.publicKeyB64,
          fetchAccount
        })
        if (!result.ok) throw new Error(result.error)
        if (result.changed && result.operation) {
          this.$hiveStore.addToQueue([this.subject, 'posting', result.operation])
          this.notice = t('subscriptionsPage.noticeDeviceRemovalQueued', { blog: key.blog })
        } else {
          this.notice = t('subscriptionsPage.noticeKeyNotRegistered')
        }
      } catch (error) {
        this.actionError = error && error.message ? error.message : t('subscriptionsPage.errorAccountKeyRemove')
      } finally {
        this.busy = ''
      }
    },
    shortKey (value) {
      if (!value) return t('subscriptionsPage.unknown')
      return value.length > 10 ? value.slice(0, 6) + '…' + value.slice(-4) : value
    },
    shortTx (value) {
      return value.length > 14 ? value.slice(0, 8) + '…' + value.slice(-4) : value
    },
    tidyNumber (value) {
      const number = Number(value)
      return Number.isFinite(number) ? formatNumber(number) : ''
    },
    summaryFor (plan) {
      if (!plan || !plan.product) return null
      return this.planSummaries[plan.product] || null
    },
    dateWithRelative (value) {
      const day = membershipDay(value)
      if (!day) return '—'
      const relative = relativeDayLabel(value)
      return relative ? day + ' · ' + relative : day
    },
    downloadReceipt (payment) {
      this.actionError = ''
      if (!payment) return
      const html = buildVaultReceiptHtml({
        account: this.subject,
        creator: payment.author,
        amount: payment.amount,
        timestamp: payment.timestamp,
        txid: payment.txid,
        block: payment.block,
        product: payment.product
      })
      download(receiptFileName(payment), html, 'text/html;charset=utf-8')
      this.notice = t('subscriptionsPage.noticeReceiptDownloaded', { author: payment.author })
    },
    downloadReminder (plan) {
      this.actionError = ''
      if (!plan || !this.subject) return
      const text = buildRenewalReminder({
        account: this.subject,
        author: plan.author,
        amount: plan.amount,
        nextPayment: plan.nextPayment,
        accessUntil: plan.accessUntil
      })
      if (!text) {
        this.actionError = t('subscriptionsPage.errorNoReminderDate')
        return
      }
      const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'banksia-renewal-' + plan.author + '.ics'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 0)
      this.notice = t('subscriptionsPage.noticeReminderDownloaded', { author: plan.author })
    },
    renewLocation (plan) {
      if (!plan || !plan.author) return ''
      const product = plan.product || (plan.permlink ? plan.author + '/' + plan.permlink : '')
      if (!product || !product.includes('/')) return ''
      return { path: '/subscribe', query: { blog: plan.author, product } }
    },
    shortDate (value) {
      const text = formatOrderDate(value)
      return text || '—'
    },
    updateMeta () {
      setPageMeta({
        title: t('subscriptionsPage.metaTitle'),
        description: t('subscriptionsPage.metaDescription'),
        url: '/subscriptions',
        type: 'website',
        noindex: true
      })
    }
  }
}
</script>
