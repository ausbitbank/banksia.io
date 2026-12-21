<template>
  <q-page class="subs-page">
    <div class="subs-shell">
      <nav class="subs-crumb" aria-label="Breadcrumb">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>Subscriptions</span>
      </nav>

      <header class="subs-head">
        <p class="subs-kicker">Banksia Vault</p>
        <h1 class="subs-title">Subscriptions{{ subject ? ' — @' + subject : '' }}</h1>
        <p class="subs-muted">
          Memberships are direct HBD payments to the creator. This page reads
          public Hive history; it never holds funds and never sees a private key.
          Banksia takes no platform cut and cannot reverse a payment. Cancelling
          queues an active-key recurring transfer for your wallet approval.
        </p>
      </header>

      <div v-if="!subject" class="subs-state">
        <q-icon name="login" size="28px" />
        <h2>Sign in to see your subscriptions</h2>
        <p>Sign in with the account that pays for your memberships, or open a read-only view from a creator's cancel link.</p>
        <div class="subs-actions">
          <q-btn unelevated no-caps color="primary" label="Sign in" @click="signIn" />
          <q-btn outline no-caps color="primary" label="Create a free Hive account" to="/join" />
          <q-btn flat no-caps label="Browse blogs" to="/blogs" />
        </div>
      </div>

      <div v-else-if="loading" class="subs-grid" role="status" aria-busy="true" aria-label="Loading subscriptions">
        <q-card v-for="n in 3" :key="n" flat bordered class="subs-card">
          <q-card-section>
            <q-skeleton type="rect" height="18px" width="45%" />
            <q-skeleton type="rect" height="12px" width="70%" class="q-mt-md" />
          </q-card-section>
        </q-card>
      </div>

      <div v-else-if="error" class="subs-state" role="alert">
        <h2>Subscriptions unavailable</h2>
        <p>{{ error }}</p>
        <q-btn outline no-caps color="primary" label="Try again" @click="load" />
      </div>

      <template v-else>
        <q-banner v-if="readonly" rounded class="subs-banner">
          <template #avatar><q-icon name="visibility" /></template>
          Read-only view of @{{ subject }}. Sign in as that account to cancel a payment or manage device keys.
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
            Your access to @{{ renewalsSoon[0].author }} ends
            {{ dateWithRelative(renewalsSoon[0].accessUntil) }}. Renew from the
            plan below to keep reading.
          </template>
          <template v-else>
            {{ renewalsSoon.length }} memberships end within 7 days. Renew from
            the plans below to keep reading.
          </template>
        </q-banner>

        <q-banner v-if="historyTruncated" rounded class="subs-banner subs-banner--warning" role="status">
          <template #avatar><q-icon name="history" /></template>
          Only the most recent {{ tidyNumber(historyScanned) }} history rows were
          scanned, so older memberships and payments may not appear here.
          <router-link :to="'/@' + subject + '/transfers'">Open the full transfer history</router-link>.
        </q-banner>

        <section aria-labelledby="subs-memberships-title">
          <h2 id="subs-memberships-title" class="subs-section-title">Memberships</h2>

          <div v-if="!plans.length" class="subs-state subs-state--compact">
            <h3>No memberships yet</h3>
            <p>Open a blog you enjoy and choose <strong>Become a member</strong>. After the first payment, your access and its end date appear here.</p>
            <p>Paid from another device? Import its encrypted recovery file under <strong>Devices and recovery</strong> below.</p>
            <div class="subs-actions">
              <q-btn outline no-caps color="primary" label="Find a blog to support" to="/blogs" />
              <q-btn flat no-caps label="Check order history" to="/orders" />
            </div>
          </div>

          <ul v-else class="subs-list">
            <li v-for="plan in plans" :key="plan.product" class="subs-item">
              <q-card flat bordered class="subs-card">
                <q-card-section>
                  <div class="subs-item-head">
                    <div>
                      <h3 class="subs-item-title">
                        <router-link :to="'/@' + plan.author">{{ plan.title || '@' + plan.author + ' membership' }}</router-link>
                      </h3>
                      <p class="subs-muted">
                        @{{ plan.author }} · {{ plan.amount }} every {{ plan.recurrenceLabel || 'month' }}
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
                    <div><dt>Next payment</dt><dd>{{ dateWithRelative(plan.nextPayment) }}</dd></div>
                    <div><dt>Access until</dt><dd>{{ dateWithRelative(plan.accessUntil) }}</dd></div>
                    <div><dt>Payments left</dt><dd>{{ plan.remainingExecutions === null ? '—' : plan.remainingExecutions }}</dd></div>
                    <div><dt>Last payment</dt><dd>{{ plan.lastPayment ? shortDate(plan.lastPayment) : '—' }}</dd></div>
                  </dl>

                  <p v-if="plan.lastTxid" class="subs-tx">
                    Last transaction
                    <router-link :to="'/tx/' + plan.lastTxid">{{ plan.lastTxid }}</router-link>
                  </p>
                  <p v-else-if="plan.lastTxBlock" class="subs-tx">
                    Last payment included in
                    <router-link :to="'/b/' + plan.lastTxBlock">block {{ tidyNumber(plan.lastTxBlock) }}</router-link>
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
                      label="Cancel"
                      @click="confirmCancel(plan)"
                    />
                    <q-btn
                      v-if="plan.status === 'active' && !readonly && !hasLocalDeviceKey(plan)"
                      outline
                      no-caps
                      color="primary"
                      label="Use this device"
                      :loading="busy === 'device'"
                      @click="useDevice(plan)"
                    />
                    <q-btn flat no-caps color="primary" label="Restore access" :to="'/@' + plan.author + '/' + plan.permlink" />
                    <q-btn
                      v-if="plan.nextPayment || plan.accessUntil"
                      flat
                      no-caps
                      icon="event"
                      label="Add reminder"
                      @click="downloadReminder(plan)"
                    />
                  </div>
                </q-card-section>
              </q-card>
            </li>
          </ul>
        </section>

        <section aria-labelledby="subs-history-title">
          <h2 id="subs-history-title" class="subs-section-title">Payment history</h2>
          <q-card flat bordered class="subs-card">
            <q-card-section>
              <div class="subs-table-wrap" role="region" aria-label="Payment history" tabindex="0">
                <table class="subs-table">
                  <caption class="subs-visually-hidden">Vault payment history for @{{ subject }}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Creator</th>
                      <th scope="col">Amount</th>
                      <th scope="col">Transaction</th>
                      <th scope="col">Status</th>
                      <th scope="col">Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="payment in payments" :key="payment.key">
                      <td>{{ shortDate(payment.timestamp) }}</td>
                      <td><router-link :to="'/@' + payment.author">@{{ payment.author }}</router-link></td>
                      <td>{{ payment.amount }}</td>
                      <td>
                        <router-link v-if="payment.txid" :to="'/tx/' + payment.txid">{{ shortTx(payment.txid) }}</router-link>
                        <router-link v-else-if="payment.block" :to="'/b/' + payment.block">block {{ tidyNumber(payment.block) }}</router-link>
                        <span v-else>—</span>
                      </td>
                      <td>{{ payment.statusLabel }}</td>
                      <td>
                        <q-btn
                          flat
                          dense
                          no-caps
                          size="sm"
                          label="Download"
                          :aria-label="'Download receipt for ' + payment.amount"
                          @click="downloadReceipt(payment)"
                        />
                      </td>
                    </tr>
                    <tr v-if="!payments.length">
                      <td colspan="6" class="subs-empty">No Vault payments found in the last 1,000 history rows.</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </q-card-section>
          </q-card>
        </section>

        <section aria-labelledby="subs-keys-title">
          <h2 id="subs-keys-title" class="subs-section-title">Devices and recovery</h2>
          <q-card flat bordered class="subs-card">
            <q-card-section>
              <p class="subs-muted">
                Each Hive account on this device holds its own private key for a
                blog, so subscriptions stay separate. The key never leaves this
                browser and is never displayed here. Export an encrypted recovery
                file before changing devices. A new device key can be added
                without losing access: the old key keeps working until you finish
                the rotation and the creator has issued the new one. You can also
                protect a device key with a passkey: the private key is then only
                decrypted after a passkey tap, and recovery export asks for the
                passkey again. To move a key to another device, use local QR
                pairing: the key is encrypted for the receiving device and
                wrapped with a new passkey there.
              </p>
              <p v-if="readerKeyError" class="subs-error" role="alert">{{ readerKeyError }}</p>
              <div v-else-if="!readerKeys.length" class="subs-muted">
                No reader keys on this device yet. A key is created when you
                subscribe on this device; on another device, subscribe again,
                receive a key by QR pairing, or import its encrypted recovery
                file below.
              </div>
              <div v-else class="subs-table-wrap" role="region" aria-label="Reader keys on this device" tabindex="0">
                <table class="subs-table">
                  <caption class="subs-visually-hidden">Reader keys stored on this device</caption>
                  <thead>
                    <tr>
                      <th scope="col">Blog</th>
                      <th scope="col">Account</th>
                      <th scope="col">Device key</th>
                      <th scope="col">Created</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="key in readerKeys" :key="(key.blog || subject) + ':' + (key.account || '') + ':' + key.rkt">
                      <td>@{{ key.blog || subject }}</td>
                      <td>{{ key.account ? '@' + key.account : '—' }}</td>
                      <td>
                        <code>{{ shortKey(key.rkt) }}</code>
                        <span v-if="key.pendingRkt" class="subs-pill subs-pill--active subs-key-pill">New key waiting</span>
                        <span v-else-if="key.previousRkt" class="subs-pill subs-pill--expired subs-key-pill">Old key cleanup</span>
                        <span v-if="key.hasPasskey" class="subs-pill subs-pill--active subs-key-pill">Passkey protected</span>
                        <span v-if="key.hasPasskey && !key.unlocked" class="subs-pill subs-pill--expired subs-key-pill">Locked</span>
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
                              label="Unlock with passkey"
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
                              label="Lock"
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
                            label="Add passkey"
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
                            label="Remove passkey"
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
                            label="Transfer to device"
                            :disable="readonly || busy === 'pairing'"
                            @click="openReaderTransfer(key)"
                          />
                          <q-btn flat dense no-caps size="sm" label="Export recovery" :disable="readonly" @click="exportRecovery(key)" />
                          <q-btn
                            v-if="key.own && !key.pendingRkt && !key.previousRkt && !key.hasPasskey"
                            flat
                            dense
                            no-caps
                            size="sm"
                            color="primary"
                            label="Start rotation"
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
                              label="Finish rotation"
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
                              label="Cancel rotation"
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
                            label="Remove old key"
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
                            label="Remove from account"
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
                            label="Forget on this device"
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
                <label class="subs-import-label" for="subs-recovery-file">Import recovery</label>
                <input id="subs-recovery-file" type="file" accept="application/json,.json" :disabled="readonly" @change="pickRecoveryFile" />
                <q-btn outline no-caps color="primary" label="Import recovery" :disable="readonly || !recoveryFile" :loading="busy === 'import'" @click="importRecovery" />
              </div>

              <div class="subs-import subs-pairing">
                <div class="subs-pairing__copy">
                  <div class="subs-import-label">Pair a device</div>
                  <p class="subs-muted subs-muted--small">
                    Receive a reader key from another device with local QR
                    pairing. The key is encrypted for this device and wrapped
                    with a new passkey.
                  </p>
                  <p v-if="!passkeySupported" class="subs-muted subs-muted--small">
                    This browser does not support passkeys. Use the encrypted
                    recovery file to move a reader key instead.
                  </p>
                </div>
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon="qr_code_2"
                  label="Receive reader key"
                  :disable="readonly || !passkeySupported || !loggedInUser"
                  :loading="busy === 'pairing'"
                  @click="openReaderReceive"
                />
              </div>
              <p class="subs-muted subs-muted--small">
                Losing a reader key means the creator has to re-issue access. Keep
                the recovery file somewhere safe. Rotation keeps the current key
                active until the creator has issued the new one, so you can start
                a rotation without losing access. Remove passkey protection before
                rotating a key; you can add it again after the new key is active.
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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Short UTC date, e.g. `28 Dec 2026`; '' when absent or invalid. */
export function membershipDay (value) {
  const ms = timestampMs(value)
  if (!ms) return ''
  const date = new Date(ms)
  return date.getUTCDate() + ' ' + MONTHS[date.getUTCMonth()] + ' ' + date.getUTCFullYear()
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
  if (offset === 0) return 'today'
  if (offset === 1) return 'tomorrow'
  if (offset === -1) return 'yesterday'
  if (offset > 1) return 'in ' + offset + ' days'
  return Math.abs(offset) + ' days ago'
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
    return {
      tone: 'ended',
      title: 'Membership ended',
      note: (status === 'canceled' ? 'You canceled this membership. ' : '') +
        (accessMs ? 'Access ended ' + accessRelative + ' (' + accessDay + '). ' : 'Your paid access has ended. ') +
        (status === 'canceled' ? 'Rejoin to keep reading.' : 'Renew to keep reading.'),
      renew: true,
      renewLabel: status === 'canceled' ? 'Rejoin membership' : 'Renew membership'
    }
  }

  if (status === 'canceled') {
    return {
      tone: 'warning',
      title: 'Canceled',
      note: (accessMs ? 'Access ends ' + accessRelative + ' (' + accessDay + '). ' : '') +
        'Rejoin to keep your membership.',
      renew: true,
      renewLabel: 'Rejoin membership'
    }
  }

  if (open) {
    if (accessMs && accessMs <= nowMs) {
      return {
        tone: 'warning',
        title: 'Renewing — access paused',
        note: renewDay
          ? 'Access has ended and the next payment is due ' + renewRelative + ' (' + renewDay + '). Access returns once it is paid.'
          : 'Access has ended while the recurring payment stays open. Access returns once the next payment is paid.',
        renew: false,
        renewLabel: ''
      }
    }
    const soon = accessOffset !== null && accessOffset <= 7
    return {
      tone: soon ? 'warning' : 'active',
      title: soon
        ? (renewDay ? 'Renews soon — ' + renewDay : 'Renews soon')
        : (renewDay ? 'Renews on ' + renewDay : 'Renews automatically'),
      note: soon
        ? 'The next recurring payment is due ' + (renewRelative || 'soon') + '; access continues while it stays open.'
        : 'Your recurring payment keeps access open.',
      renew: false,
      renewLabel: ''
    }
  }

  if (accessOffset === null) {
    return {
      tone: 'active',
      title: 'Active',
      note: 'No renewal is scheduled.',
      renew: false,
      renewLabel: ''
    }
  }

  if (accessOffset <= 7) {
    return {
      tone: 'warning',
      title: 'Ends soon',
      note: 'Access ends ' + accessRelative + ' (' + accessDay + '). No renewal is scheduled.',
      renew: true,
      renewLabel: 'Renew membership'
    }
  }

  return {
    tone: 'active',
    title: 'Access ends ' + accessDay,
    note: 'No renewal is scheduled.',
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
      statusLabel: status === 'active' ? 'Active' : status === 'canceled' ? 'Canceled' : 'Expired'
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
    let statusLabel = 'Paid'
    if (name === 'recurrent_transfer') statusLabel = amount.number === 0 ? 'Canceled' : 'Plan started'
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
        this.error = error && error.message ? error.message : 'The subscription history could not be loaded.'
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
      this.$q.dialog({
        title: 'Cancel @' + plan.author + ' membership?',
        message: 'This queues a zero-amount recurrent_transfer for the open plan' +
          (plan.pairId ? ' (pair ' + plan.pairId + ')' : '') +
          '. Access continues until the current grant expires on ' +
          (plan.accessUntil ? this.shortDate(plan.accessUntil) : 'the end of the paid period') + '.',
        cancel: true,
        persistent: true,
        ok: { label: 'Queue cancel', color: 'warning', unelevated: true, noCaps: true }
      }).onOk(() => this.queueCancel(plan))
    },
    queueCancel (plan) {
      this.actionError = ''
      if (!this.subject || this.subject !== this.loggedInUser) {
        this.actionError = 'Only the signed-in account can cancel its own membership.'
        return
      }
      if (!plan || !plan.hasOpenTransfer) {
        this.actionError = 'There is no open recurring transfer to cancel. Access ends when the paid period expires.'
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
        this.actionError = 'The cancel operation could not be built. Check the original payment memo.'
        return
      }
      this.$hiveStore.addToQueue([this.subject, 'active', operation])
      this.notice = 'Cancel queued. Approve it in your wallet; access continues until the current grant expires.'
    },
    async loadReaderKeys () {
      this.readerKeyError = ''
      this.passkeySupported = isPasskeySupported()
      try {
        const modules = READER_KEY_MODULES
        const path = '../services/vault/vaultReaderKey.js'
        const loader = modules[path]
        if (!loader) {
          this.readerKeyError = 'Reader key management is not available in this build.'
          return
        }
        const module = await loader()
        this.readerKeyModule = module
        if (typeof module.listReaderKeys !== 'function') {
          this.readerKeyError = 'Reader key management is not available in this build.'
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
                  label: typeof slot.label === 'string' && slot.label.trim() ? slot.label : 'Passkey',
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
        this.readerKeyError = 'Reader keys could not be listed on this device.'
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
        title: 'Create a new device key?',
        message: 'Banksia will create a second reader key for @' + key.blog +
          ' and register it alongside your current key. Your current key keeps working until you finish the rotation. After the creator has issued the new key, choose Finish rotation.',
        cancel: true,
        persistent: true,
        ok: { label: 'Create new key', color: 'primary', unelevated: true, noCaps: true }
      }).onOk(() => this.startRotation(key))
    },
    async startRotation (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      if (!module || typeof module.createPendingReaderKey !== 'function') {
        this.actionError = 'Reader key rotation is not available in this build.'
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
          this.notice = 'New device key registered for @' + key.blog +
            '. Approve it in your signing queue; your current key keeps working. After the creator issues the new key, choose Finish rotation.'
        } else {
          this.notice = 'The new device key is already registered for @' + key.blog +
            '. After the creator issues it, choose Finish rotation.'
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
        this.actionError = error && error.message ? error.message : 'The new device key could not be created.'
      } finally {
        this.busy = ''
      }
    },
    confirmFinishRotation (key) {
      if (this.readonly || !key) return
      this.$q.dialog({
        title: 'Activate the new device key?',
        message: 'Banksia will check that the creator has issued the new key for @' + key.blog +
          '. If it has, the new key becomes active and Banksia queues removal of the old key. Your old grant stays valid until it expires.',
        cancel: true,
        persistent: true,
        ok: { label: 'Finish rotation', color: 'primary', unelevated: true, noCaps: true }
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
      const blog = key && key.blog ? '@' + key.blog : 'this blog'
      switch (result && result.reason) {
        case 'account':
          return 'The account for ' + blog + ' could not be loaded.'
        case 'disabled':
          return 'Vault is not enabled for ' + blog + '.'
        case 'signature':
          return 'The bulletin signature for ' + blog + ' could not be verified.'
        case 'bulletin':
          return 'The bulletin for ' + blog + ' could not be loaded yet. Try again in a moment.'
        case 'no-grant':
          return 'The creator has not issued the new device key yet. Keep using your current key and try again after the next grant.'
        case 'expired':
          return 'The new device key grant has expired. Renew or ask the creator to issue a fresh grant, then try again.'
        default:
          return 'The new device key could not be checked yet. Try again in a moment.'
      }
    },
    async finishRotation (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      if (!module || typeof module.getPendingReaderKey !== 'function' || typeof module.promotePendingReaderKey !== 'function') {
        this.actionError = 'Reader key rotation is not available in this build.'
        return
      }
      this.busy = 'rotate'
      try {
        const pending = await module.getPendingReaderKey(key.blog, key.account || '')
        if (!pending) throw new Error('There is no pending device key to finish.')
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
          this.notice = 'The new device key was not registered yet, so its registration is queued again. Approve it in your signing queue, then choose Finish rotation again.'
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
        let removalNotice = 'New key active.'
        if (oldKey && oldKey !== pending.publicKeyB64) {
          try {
            const removal = await requestReaderDeviceRemoval({
              account: this.subject,
              blog: key.blog,
              readerKey: oldKey,
              fetchAccount
            })
            if (!removal.ok) {
              removalNotice = 'New key active. The old key could not be removed from your account; use Remove old key to retry.'
            } else if (removal.changed && removal.operation) {
              this.$hiveStore.addToQueue([this.subject, 'posting', removal.operation])
              removalNotice = 'New key active. Old key removal queued; approve it in your signing queue.'
            } else {
              removalNotice = 'New key active. The old key was already absent from your account.'
            }
          } catch {
            removalNotice = 'New key active. The old key could not be removed from your account; use Remove old key to retry.'
          }
        }
        this.notice = removalNotice
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The new device key could not be activated.'
      } finally {
        this.busy = ''
      }
    },
    confirmCancelRotation (key) {
      if (this.readonly || !key) return
      this.$q.dialog({
        title: 'Cancel the new device key?',
        message: 'The pending key for @' + key.blog +
          ' will be discarded and removed from your account metadata. Your current key stays active and unchanged.',
        cancel: true,
        persistent: true,
        ok: { label: 'Cancel rotation', color: 'warning', unelevated: true, noCaps: true }
      }).onOk(() => this.cancelRotation(key))
    },
    async cancelRotation (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      if (!module || typeof module.discardPendingReaderKey !== 'function') {
        this.actionError = 'Reader key rotation is not available in this build.'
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
          ? 'Pending key discarded. Its removal from the account is queued; your current key is unchanged.'
          : 'Pending key discarded. Your current key is unchanged.'
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The pending device key could not be cancelled.'
      } finally {
        this.busy = ''
      }
    },
    confirmRemovePreviousKey (key) {
      if (this.readonly || !key) return
      this.$q.dialog({
        title: 'Remove the old device key?',
        message: 'Banksia will remove the previous key for @' + key.blog +
          ' from your account metadata. If it is already gone, the local cleanup record is cleared.',
        cancel: true,
        persistent: true,
        ok: { label: 'Remove old key', color: 'warning', unelevated: true, noCaps: true }
      }).onOk(() => this.removePreviousAccountKey(key))
    },
    async removePreviousAccountKey (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      if (!module || typeof module.getReaderKey !== 'function' || typeof module.clearPreviousReaderKey !== 'function') {
        this.actionError = 'Reader key cleanup is not available in this build.'
        return
      }
      this.busy = 'rotate'
      try {
        const record = await module.getReaderKey(key.blog, key.account || '')
        const previous = record && record.previous
        if (!previous || !previous.publicKeyB64) throw new Error('There is no previous device key to remove.')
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
          this.notice = 'Old key removal queued for @' + key.blog +
            '. Approve it in your signing queue, then choose Remove old key again to clear the local cleanup record.'
        } else {
          await module.clearPreviousReaderKey(key.blog, key.account || '')
          this.notice = 'The old key is no longer registered and its local cleanup record was cleared.'
        }
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The old device key could not be removed.'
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
        this.actionError = 'Reader key management is not available in this build.'
        return
      }
      this.busy = 'device'
      try {
        const key = await module.ensureReaderKey(plan.author, { account: this.subject })
        if (!key || !key.publicKeyB64) throw new Error('A reader key could not be created on this device.')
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
          this.notice = 'Device request queued for @' + plan.author + '. Approve it in your signing queue; the creator will then grant this device.'
        } else {
          this.notice = 'This device is already registered for @' + plan.author + '. Open the post; it will unlock once the creator has issued the grant.'
        }
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'This device could not be added.'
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
        this.$q.notify({ type: 'warning', message: 'This browser does not support passkeys.' })
        return
      }
      if (!this.loggedInUser) {
        openLogin()
        return
      }
      try {
        const rawBlog = await this.promptPairingValue(
          'Receive a reader key',
          'Enter the creator blog account whose reader key you want to receive on this device.',
          'Blog account'
        )
        const context = normalizePairingContext('vault', {
          blog: rawBlog,
          account: this.loggedInUser
        })
        if (this.readerKeys.some(key => key.blog === context.blog && (key.account || '') === context.account)) {
          this.$q.notify({ type: 'warning', message: 'A reader key for @' + context.blog + ' is already on this device. Forget it before receiving another.' })
          return
        }
        this.pairingMode = 'target'
        this.pairingContext = context
        this.pairingTitle = 'Receive reader key for @' + context.blog
        this.pairingOpen = true
      } catch (error) {
        if (error?.message === 'Cancelled by user.') return
        this.$q.notify({ type: 'negative', message: error?.message || 'The pairing could not be started.' })
      }
    },
    openReaderTransfer (key) {
      if (!key || !key.own || this.readonly) return
      const blog = key.blog || this.subject
      const account = key.account || this.subject
      if (!blog || !account) {
        this.$q.notify({ type: 'warning', message: 'This reader key has no blog or reader account to pair.' })
        return
      }
      const launch = () => {
        this.pairingMode = 'source'
        this.pairingContext = { blog, account }
        this.pairingTitle = 'Transfer reader key for @' + blog
        this.pairingOpen = true
      }
      if (key.hasPasskey) {
        launch()
        return
      }
      this.$q.dialog({
        title: 'Transfer an unprotected reader key?',
        message: 'This reader key is not protected by a passkey. Anyone with access to this device can transfer it. Add a passkey first when possible, or continue only if you trust both devices.',
        cancel: true,
        persistent: true,
        ok: { label: 'Continue', color: 'primary', unelevated: true, noCaps: true }
      }).onOk(launch)
    },
    async completeReaderPairing (payload) {
      const module = this.readerKeyModule
      const fn = module && module.importReaderKeyTransfer
      if (typeof fn !== 'function') {
        throw new Error('Reader key transfer is not available in this build.')
      }
      const account = this.pairingContext.account || this.loggedInUser
      await fn(payload, { account, label: 'Passkey 1' })
      await this.loadReaderKeys()
      const blog = payload?.blog || this.pairingContext.blog
      const message = 'Reader key for @' + blog + ' received and protected with a new passkey.'
      this.notice = message
      this.$q.notify({ type: 'positive', message })
      return message
    },
    async buildReaderPairingPayload (request) {
      const module = this.readerKeyModule
      const fn = module && module.exportReaderKeyForTransfer
      if (typeof fn !== 'function') {
        throw new Error('Reader key transfer is not available in this build.')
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
        this.actionError = 'Passkey settings are not available in this build.'
        return
      }
      this.busy = 'passkey'
      try {
        const blog = key.blog || this.subject
        const account = key.account || this.subject || ''
        const label = 'Passkey ' + ((key.passkeySlots && key.passkeySlots.length) + 1)
        await fn(blog, { account, label })
        this.notice = key.hasPasskey
          ? 'New passkey added for @' + blog + '.'
          : 'Reader key protected with a passkey for @' + blog + '.'
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The passkey could not be added.'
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
        this.actionError = 'Passkey unlock is not available in this build.'
        return
      }
      this.busy = 'passkey'
      try {
        const blog = key.blog || this.subject
        const account = key.account || this.subject || ''
        await fn(blog, { account })
        this.notice = 'Reader key unlocked for this page session.'
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The reader key could not be unlocked with a passkey.'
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
        this.actionError = 'Reader key locking is not available in this build.'
        return
      }
      try {
        const blog = key.blog || this.subject
        const account = key.account || this.subject || ''
        await fn(blog, account)
        this.notice = 'Reader key locked for this page session.'
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The reader key could not be locked.'
      }
    },
    async removeReaderPasskey (key, slot) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      const fn = module && module.removeReaderKeyPasskey
      if (typeof fn !== 'function') {
        this.actionError = 'Passkey settings are not available in this build.'
        return
      }
      this.busy = 'passkey'
      try {
        const blog = key.blog || this.subject
        const account = key.account || this.subject || ''
        const result = await fn(blog, slot.credentialId, { account })
        this.notice = result && result.remaining
          ? 'Passkey removed for @' + blog + '.'
          : 'Passkey removed. The reader key is no longer passkey-protected.'
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The passkey could not be removed.'
      } finally {
        this.busy = ''
      }
    },
    async exportRecovery (key) {
      this.actionError = ''
      const module = this.readerKeyModule
      const fn = module && (module.exportReaderKeyRecovery || module.exportReaderRecovery || module.exportRecovery)
      if (typeof fn !== 'function') {
        this.actionError = 'Recovery export is not available in this build.'
        return
      }
      const passphrase = await this.promptPassphrase('Export reader recovery', 'Choose a passphrase for the encrypted recovery file.')
      if (!passphrase) return
      this.busy = 'export'
      try {
        const blog = key.blog || this.subject
        const data = await fn(blog, passphrase, { account: key.account || this.subject })
        download('banksia-vault-recovery-' + blog + '.json', JSON.stringify(data, null, 2))
        this.notice = 'Encrypted reader recovery downloaded.'
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The recovery file could not be exported.'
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
        this.actionError = 'Recovery import is not available in this build.'
        return
      }
      const passphrase = await this.promptPassphrase('Import reader recovery', 'Enter the passphrase for the encrypted recovery file.')
      if (!passphrase) return
      this.busy = 'import'
      try {
        const text = await this.recoveryFile.text()
        // A new device may not know which blog the file belongs to yet; the
        // encrypted payload names it. Importing with an empty blog also means a
        // recovery file is never filed under the reader's own account name.
        const record = await fn('', text, passphrase)
        this.recoveryFile = null
        this.notice = 'Reader recovery imported for @' + ((record && record.blog) || this.subject) + '.'
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The recovery file could not be imported.'
      } finally {
        this.busy = ''
      }
    },
    confirmForget (key) {
      if (this.readonly) return
      this.$q.dialog({
        title: 'Forget this device key?',
        message: 'The private key for ' +
          (key.account ? '@' + key.account + ' on @' + (key.blog || this.subject) : '@' + (key.blog || this.subject)) +
          ' will be removed from this browser. Restore it from a recovery file or ask the creator to re-issue a grant.',
        cancel: true,
        persistent: true,
        ok: { label: 'Forget key', color: 'warning', unelevated: true, noCaps: true }
      }).onOk(() => this.forgetKey(key))
    },
    async forgetKey (key) {
      this.actionError = ''
      const module = this.readerKeyModule
      const fn = module && (module.forgetReaderKey || module.forgetDeviceKey || module.removeReaderKey)
      if (typeof fn !== 'function') {
        this.actionError = 'Forgetting a device key is not available in this build.'
        return
      }
      try {
        await fn(key.blog || this.subject, key.account || '')
        this.notice = 'Reader key removed from this device.'
        await this.loadReaderKeys()
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The device key could not be removed.'
      }
    },
    confirmRemoveAccountKey (key) {
      if (this.readonly || !key.own) return
      this.$q.dialog({
        title: 'Remove this key from your account?',
        message: 'The creator will stop wrapping new grants to this key for @' + (key.blog || this.subject) +
          '. Access continues until the current grant expires. The private key stays on this device until you also forget it.',
        cancel: true,
        persistent: true,
        ok: { label: 'Remove account key', color: 'warning', unelevated: true, noCaps: true }
      }).onOk(() => this.removeAccountKey(key))
    },
    async removeAccountKey (key) {
      this.actionError = ''
      this.notice = ''
      const module = this.readerKeyModule
      const getKey = module && module.getReaderKey
      if (typeof getKey !== 'function') {
        this.actionError = 'Reader key management is not available in this build.'
        return
      }
      this.busy = 'device'
      try {
        const record = await getKey(key.blog, key.account)
        if (!record || !record.publicKeyB64) throw new Error('The reader key could not be read on this device.')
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
          this.notice = 'Device removal queued for @' + key.blog + '. Approve it in your signing queue; the creator will stop wrapping this key after the current grant expires.'
        } else {
          this.notice = 'That key was not registered in the account metadata.'
        }
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The account key could not be removed.'
      } finally {
        this.busy = ''
      }
    },
    shortKey (value) {
      if (!value) return 'unknown'
      return value.length > 10 ? value.slice(0, 6) + '…' + value.slice(-4) : value
    },
    shortTx (value) {
      return value.length > 14 ? value.slice(0, 8) + '…' + value.slice(-4) : value
    },
    tidyNumber (value) {
      const number = Number(value)
      return Number.isFinite(number) ? number.toLocaleString('en-US') : ''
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
      this.notice = 'Receipt downloaded for @' + payment.author + '.'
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
        this.actionError = 'No renewal or access-end date is available for this plan.'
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
      this.notice = 'Calendar reminder downloaded for @' + plan.author + '.'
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
        title: 'Subscriptions — Banksia Vault',
        description: 'Manage Banksia Vault memberships, payments and reader keys.',
        url: '/subscriptions',
        type: 'website',
        noindex: true
      })
    }
  }
}
</script>
