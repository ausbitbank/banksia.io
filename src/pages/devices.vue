<template>
  <q-page class="device-trust-page">
    <div class="device-trust-shell">
      <page-header
        eyebrow="Local security"
        title="Device trust"
        intro="Maintain a local, revocable registry of devices trusted for this account. Keys are generated and verified in this browser only — nothing here signs or broadcasts a chain operation."
      />

      <q-banner v-if="loadError" dense rounded class="bg-red-1 text-negative" role="alert">
        {{ loadError }}
      </q-banner>

      <q-card flat bordered class="dt-card">
        <q-card-section>
          <div class="dt-card__head">
            <div>
              <div class="dt-eyebrow">Registry scope</div>
              <h2 class="dt-card__title">Account</h2>
            </div>
            <q-badge color="primary" label="Local only" />
          </div>
          <p class="dt-hint">
            Device records are partitioned per account in this browser's local storage. Use
            <code>local</code> when no Hive account is signed in.
            <template v-if="signedInAccount">
              Your signed-in account <strong>@{{ signedInAccount }}</strong> is used by default.
            </template>
          </p>

          <div class="dt-account-controls">
            <q-input
              v-model="accountInput"
              dense
              outlined
              label="Account"
              placeholder="local or username"
              :disable="mutationBusy"
              :error="Boolean(accountError || loadError)"
              :error-message="accountError"
              @focus="accountTouched = true"
              @keyup.enter="applyAccount"
            />
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="manage_search"
              label="Load account"
              :disable="mutationBusy"
              @click="applyAccount"
            />
          </div>

          <div class="dt-summary" role="status">
            <q-badge color="positive" text-color="black" :label="summary.trusted + ' trusted'" />
            <q-badge color="negative" text-color="black" :label="summary.revoked + ' revoked'" />
            <span class="dt-hint">Showing local registry for @{{ account }}</span>
          </div>
        </q-card-section>
      </q-card>

      <div class="dt-grid">
        <q-card flat bordered class="dt-card">
          <q-card-section>
            <div class="dt-card__head">
              <div>
                <div class="dt-eyebrow">This browser</div>
                <h2 class="dt-card__title">Generate your device key</h2>
              </div>
              <q-icon name="key" size="1.5rem" color="primary" aria-hidden="true" />
            </div>
            <p class="dt-hint">
              Creates a P-256 ECDSA keypair in Web Crypto. The private key is non-extractable and stays in this browser (IndexedDB when available, memory otherwise). Share the enrollment code with another device you control.
            </p>

            <div v-if="trustedSelf" class="dt-self-note" role="status">
              <q-icon name="verified_user" color="positive" aria-hidden="true" />
              <span>
                This browser is already trusted as <strong>{{ trustedSelf.label }}</strong>
                (<code class="dt-fingerprint">{{ trustedSelf.fingerprint.slice(0, 12) }}…</code>).
                Revoke it below before generating a new key.
              </span>
            </div>

            <div class="dt-form">
              <q-input
                v-model="ownLabel"
                dense
                outlined
                label="Device label"
                placeholder="e.g. Work laptop"
                maxlength="64"
                :disable="ownBusy || Boolean(trustedSelf)"
              />
              <div class="dt-scopes" role="group" aria-label="Requested device scopes">
                <q-checkbox
                  v-for="scope in scopeOptions"
                  :key="scope"
                  v-model="ownScopes"
                  :val="scope"
                  dense
                  :label="scope"
                  :disable="ownBusy || Boolean(trustedSelf)"
                />
              </div>
              <p class="dt-hint">
                Scopes describe what this device may be trusted to review locally. They do not grant on-chain authority.
              </p>
            </div>

            <div class="dt-actions">
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="add_moderator"
                label="Generate device key"
                :loading="ownBusy"
                :disable="!canCreateOwn"
                @click="confirmOwnCreate"
              />
            </div>

            <q-banner v-if="ownError" dense rounded class="bg-red-1 text-negative q-mt-sm" role="alert">
              {{ ownError }}
            </q-banner>

            <div v-if="ownCode" class="dt-enrollment-result">
              <div class="dt-card__subhead">
                <h3 class="dt-subtitle">Enrollment code</h3>
                <q-badge color="positive" text-color="black" label="Self device trusted" />
              </div>
              <p class="dt-hint">
                Private key storage: {{ storageLabel(ownKeyStorage) }}.
                Code expires {{ formatTime(ownCodeExpiresAt) }}.
              </p>
              <div class="dt-result-grid">
                <div class="dt-qr">
                  <device-pairing-qr
                    :text="ownCode"
                    :label="'Enrollment QR for ' + (ownDevice ? ownDevice.label : 'this device')"
                    :size="220"
                  />
                </div>
                <div class="dt-code-column">
                  <q-input
                    :model-value="ownCode"
                    type="textarea"
                    readonly
                    autogrow
                    outlined
                    label="Enrollment code"
                    class="dt-code-input"
                  />
                  <div class="dt-actions">
                    <q-btn
                      outline
                      no-caps
                      color="primary"
                      icon="content_copy"
                      label="Copy code"
                      @click="copyText(ownCode)"
                    />
                  </div>
                  <p v-if="ownDevice" class="dt-hint">
                    Fingerprint:
                    <code class="dt-fingerprint">{{ ownDevice.fingerprint }}</code>
                  </p>
                </div>
              </div>
            </div>
          </q-card-section>
        </q-card>

        <q-card flat bordered class="dt-card">
          <q-card-section>
            <div class="dt-card__head">
              <div>
                <div class="dt-eyebrow">From another device</div>
                <h2 class="dt-card__title">Enroll from an enrollment code</h2>
              </div>
              <q-icon name="qr_code_2" size="1.5rem" color="primary" aria-hidden="true" />
            </div>
            <p class="dt-hint">
              Paste a <code>banksia-device-1</code> enrollment code. The code is parsed locally, checked for expiry, and shown for review before the device is trusted.
            </p>

            <div class="dt-form">
              <q-input
                :model-value="enrollInput"
                type="textarea"
                outlined
                autogrow
                label="Enrollment code from another device"
                placeholder="banksia-device-1..."
                :disable="enrollBusy"
                :error="Boolean(enrollError)"
                @update:model-value="onEnrollInput"
              />
            </div>

            <q-banner v-if="enrollError" dense rounded class="bg-red-1 text-negative q-mt-sm" role="alert">
              {{ enrollError }}
            </q-banner>

            <div v-if="enrollPreview" class="dt-preview" aria-live="polite">
              <h3 class="dt-subtitle">Review before trusting</h3>
              <div class="dt-preview__row">
                <span class="dt-preview__label">Label</span>
                <strong>{{ enrollPreview.label }}</strong>
              </div>
              <div class="dt-preview__row">
                <span class="dt-preview__label">Fingerprint</span>
                <code class="dt-fingerprint">{{ enrollPreview.fingerprint }}</code>
              </div>
              <div class="dt-preview__row">
                <span class="dt-preview__label">Scopes</span>
                <span class="dt-chip-row">
                  <q-chip
                    v-for="scope in enrollPreview.scopes"
                    :key="scope"
                    dense
                    outline
                    color="primary"
                    :label="scope"
                  />
                </span>
              </div>
              <p class="dt-hint">
                Requested {{ formatTime(enrollPreview.requestedAt) }}.
                Expires {{ formatTime(enrollPreview.requestedAt + enrollmentTtlMs) }}.
                Compare the fingerprint with the other device before continuing.
              </p>
              <div class="dt-actions">
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  icon="verified_user"
                  label="Review and trust device"
                  :loading="enrollBusy"
                  :disable="enrollDisabled"
                  @click="confirmEnroll"
                />
              </div>
            </div>
          </q-card-section>
        </q-card>
      </div>

      <q-banner v-if="actionError" dense rounded class="bg-red-1 text-negative" role="alert">
        {{ actionError }}
      </q-banner>

      <q-card flat bordered class="dt-card">
        <q-card-section>
          <div class="dt-card__head">
            <div>
              <div class="dt-eyebrow">Browser registry</div>
              <h2 class="dt-card__title">Trusted devices</h2>
            </div>
            <q-badge color="positive" text-color="black" :label="String(trustedDevices.length)" />
          </div>
          <p class="dt-hint">
            Revocation takes effect immediately in this local registry and cannot be undone. Purge a revoked record only when you explicitly want it removed; its audit entries remain.
          </p>

          <q-list v-if="trustedDevices.length" separator class="dt-list">
            <q-item v-for="device in trustedDevices" :key="device.id" class="dt-item">
              <q-item-section>
                <div class="dt-device-head">
                  <q-item-label class="dt-device-label">{{ device.label }}</q-item-label>
                  <q-badge v-if="isSelf(device)" color="primary" label="This browser" />
                  <q-badge color="positive" text-color="black" label="trusted" />
                </div>
                <div class="dt-meta">
                  <span>Fingerprint <code class="dt-fingerprint">{{ device.fingerprint }}</code></span>
                  <span>Scopes: {{ device.scopes.join(', ') }}</span>
                  <span>Added {{ formatTime(device.createdAt) }} · Last seen {{ formatTime(device.lastSeenAt) }}</span>
                  <span class="dt-jwk">Public JWK: {{ formatJwk(device.publicKeyJwk) }}</span>
                </div>
              </q-item-section>
              <q-item-section side top>
                <q-btn
                  outline
                  no-caps
                  color="negative"
                  icon="block"
                  label="Revoke"
                  :disable="actionBusy || Boolean(loadError)"
                  @click="confirmRevoke(device)"
                />
              </q-item-section>
            </q-item>
          </q-list>
          <p v-else class="dt-empty">No trusted devices for this account.</p>
        </q-card-section>

        <q-separator />

        <q-card-section>
          <div class="dt-card__head">
            <div>
              <h2 class="dt-card__title">Revoked devices</h2>
            </div>
            <q-badge color="negative" text-color="black" :label="String(revokedDevices.length)" />
          </div>
          <p class="dt-hint">Revoked devices cannot be un-revoked or re-enrolled with the same public key. Purging only removes the revoked record from the active registry list.</p>

          <q-list v-if="revokedDevices.length" separator class="dt-list">
            <q-item v-for="device in revokedDevices" :key="device.id" class="dt-item">
              <q-item-section>
                <div class="dt-device-head">
                  <q-item-label class="dt-device-label">{{ device.label }}</q-item-label>
                  <q-badge v-if="isSelf(device)" color="primary" label="This browser" />
                  <q-badge color="negative" text-color="black" label="revoked" />
                </div>
                <div class="dt-meta">
                  <span>Fingerprint <code class="dt-fingerprint">{{ device.fingerprint }}</code></span>
                  <span>Scopes: {{ device.scopes.join(', ') }}</span>
                  <span>
                    Added {{ formatTime(device.createdAt) }} · Last seen {{ formatTime(device.lastSeenAt) }} ·
                    Revoked {{ formatTime(device.revokedAt) }}
                  </span>
                  <span v-if="device.revokedReason">Reason: {{ device.revokedReason }}</span>
                </div>
              </q-item-section>
              <q-item-section side top>
                <q-btn
                  outline
                  no-caps
                  color="negative"
                  icon="delete_forever"
                  label="Purge record"
                  :disable="actionBusy || Boolean(loadError)"
                  @click="confirmPurge(device)"
                />
              </q-item-section>
            </q-item>
          </q-list>
          <p v-else class="dt-empty">No revoked devices for this account.</p>
        </q-card-section>
      </q-card>

      <q-card flat bordered class="dt-card">
        <q-card-section>
          <div class="dt-card__head">
            <div>
              <div class="dt-eyebrow">Append-only local log</div>
              <h2 class="dt-card__title">Audit log</h2>
            </div>
            <q-badge color="grey-7" :label="String(auditRows.length)" />
          </div>
          <p class="dt-hint">
            Enrollments, revocations and purges are appended locally with the device fingerprint. Entries are shown newest first and cannot be edited from this page.
          </p>

          <ol v-if="auditRows.length" class="dt-audit-list">
            <li v-for="entry in auditRows" :key="entry.id" class="dt-audit-item">
              <div class="dt-audit-head">
                <q-badge :color="actionColor(entry.action)" :label="actionLabel(entry.action)" />
                <span>{{ formatTime(entry.at) }}</span>
              </div>
              <div class="dt-meta">
                <span>Device <code>{{ entry.deviceId.slice(0, 12) }}…</code></span>
                <span>Fingerprint <code class="dt-fingerprint">{{ entry.fingerprint }}</code></span>
                <span v-if="entry.reason">Reason: {{ entry.reason }}</span>
              </div>
            </li>
          </ol>
          <p v-else class="dt-empty">No device activity recorded for this account.</p>
        </q-card-section>
      </q-card>
    </div>
  </q-page>
</template>

<script>
import PageHeader from 'src/components/ui/PageHeader.vue'
import DevicePairingQr from 'src/components/DevicePairingQr.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import {
  DEVICE_SCOPES,
  ENROLLMENT_CODE_TTL_MS,
  createOwnDevice,
  deviceTrustSummary,
  enrollDevice,
  fingerprintPublicKey,
  loadDeviceTrust,
  normalizeAccount,
  parseEnrollmentCode,
  purgeRevokedDevice,
  revokeDevice
} from 'src/services/security/deviceTrust'

function emptyRegistry (account) {
  return { account, selfDeviceId: null, devices: [], audit: [] }
}

function emptySummary () {
  return { trusted: 0, revoked: 0, total: 0 }
}

export default {
  name: 'DevicesPage',
  components: {
    PageHeader,
    DevicePairingQr
  },
  data () {
    return {
      account: 'local',
      accountInput: 'local',
      accountError: '',
      accountTouched: false,
      state: emptyRegistry('local'),
      summary: emptySummary(),
      loadError: '',
      ownLabel: 'This browser',
      ownScopes: [DEVICE_SCOPES[0]],
      ownBusy: false,
      ownError: '',
      ownCode: '',
      ownDevice: null,
      ownKeyStorage: '',
      enrollInput: '',
      enrollPreview: null,
      enrollError: '',
      enrollBusy: false,
      previewToken: 0,
      actionBusy: false,
      actionError: '',
      scopeOptions: DEVICE_SCOPES,
      enrollmentTtlMs: ENROLLMENT_CODE_TTL_MS
    }
  },
  computed: {
    signedInAccount () {
      const username = this.$hiveStore?.user?.username
      return typeof username === 'string' ? username.trim() : ''
    },
    mutationBusy () {
      return this.ownBusy || this.enrollBusy || this.actionBusy
    },
    selfDevice () {
      return this.state.devices.find(device => device.id === this.state.selfDeviceId) || null
    },
    trustedSelf () {
      return this.selfDevice && this.selfDevice.status === 'trusted' ? this.selfDevice : null
    },
    trustedDevices () {
      return this.state.devices.filter(device => device.status === 'trusted')
    },
    revokedDevices () {
      return this.state.devices.filter(device => device.status === 'revoked')
    },
    auditRows () {
      return [...this.state.audit].reverse()
    },
    ownCodeExpiresAt () {
      if (!this.ownDevice) return 0
      return this.ownDevice.createdAt + ENROLLMENT_CODE_TTL_MS
    },
    canCreateOwn () {
      return Boolean(
        !this.ownBusy &&
        !this.loadError &&
        !this.trustedSelf &&
        this.ownLabel.trim() &&
        this.ownScopes.length
      )
    },
    enrollDisabled () {
      return Boolean(this.enrollBusy || this.loadError || !this.enrollPreview)
    }
  },
  watch: {
    signedInAccount (value) {
      if (!value || this.accountTouched || this.mutationBusy) return
      if (this.account !== 'local') return
      this.accountInput = value
      this.applyAccount()
    }
  },
  created () {
    const initial = this.signedInAccount || 'local'
    this.account = initial
    this.accountInput = initial
    this.refresh()
  },
  mounted () {
    setPageMeta({
      title: 'Device trust — banksia.io',
      description: 'Manage a local, revocable registry of devices trusted in this browser. Generate device keys, exchange enrollment codes and review revocations without any chain calls.',
      url: '/devices'
    })
  },
  methods: {
    refresh () {
      try {
        const snapshot = loadDeviceTrust({ account: this.account })
        this.account = snapshot.account
        if (!this.accountTouched) this.accountInput = snapshot.account
        this.state = snapshot
        this.summary = deviceTrustSummary({ account: snapshot.account })
        this.loadError = ''
      } catch (error) {
        this.state = emptyRegistry(this.account)
        this.summary = emptySummary()
        this.loadError = error?.message || 'The local device trust registry could not be loaded.'
      }
    },
    resetTransientState () {
      this.ownCode = ''
      this.ownDevice = null
      this.ownKeyStorage = ''
      this.ownError = ''
      this.enrollInput = ''
      this.enrollPreview = null
      this.enrollError = ''
      this.actionError = ''
      this.previewToken += 1
    },
    applyAccount () {
      if (this.mutationBusy) return
      this.accountTouched = true
      let normalized
      try {
        normalized = normalizeAccount(this.accountInput)
      } catch (error) {
        this.accountError = error?.message || 'Enter a valid account name or "local".'
        return
      }
      this.accountError = ''
      this.accountInput = normalized
      if (normalized !== this.account) {
        this.account = normalized
        this.resetTransientState()
      }
      this.refresh()
    },
    isSelf (device) {
      return Boolean(device && device.id === this.state.selfDeviceId)
    },
    storageLabel (storage) {
      return storage === 'indexeddb'
        ? 'IndexedDB in this browser'
        : 'in-memory for this session'
    },
    formatTime (value) {
      if (!Number.isFinite(value) || value <= 0) return '—'
      try {
        return new Intl.DateTimeFormat(undefined, {
          dateStyle: 'medium',
          timeStyle: 'short'
        }).format(new Date(value))
      } catch {
        return '—'
      }
    },
    formatJwk (jwk) {
      try {
        return JSON.stringify(jwk)
      } catch {
        return ''
      }
    },
    actionLabel (action) {
      const labels = {
        enroll: 'Enrolled',
        revoke: 'Revoked',
        purge: 'Purged'
      }
      return labels[action] || action
    },
    actionColor (action) {
      if (action === 'revoke') return 'negative'
      if (action === 'purge') return 'grey-7'
      return 'positive'
    },
    async copyText (text) {
      if (!text) return
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
        await navigator.clipboard.writeText(text)
        this.$q.notify({ type: 'positive', message: 'Enrollment code copied.' })
      } catch {
        this.$q.notify({
          type: 'warning',
          message: 'Copy failed. Select the code and copy it manually.'
        })
      }
    },
    confirmOwnCreate () {
      if (!this.canCreateOwn || this.ownBusy) return
      const label = this.ownLabel.trim()
      this.$q.dialog({
        title: 'Generate a device key?',
        message: `Banksia will generate a non-extractable P-256 key in this browser and add "${label}" to @${this.account}. The private key stays in this browser and is never exported. Nothing is signed or broadcast.`,
        ok: { label: 'Generate key', color: 'primary', unelevated: true },
        cancel: { label: 'Cancel', flat: true },
        persistent: true
      }).onOk(() => this.createOwnKey())
    },
    async createOwnKey () {
      if (this.ownBusy) return
      this.ownBusy = true
      this.ownError = ''
      this.actionError = ''
      try {
        const result = await createOwnDevice({
          account: this.account,
          label: this.ownLabel,
          scopes: this.ownScopes,
          reviewed: true
        })
        this.ownDevice = result.device
        this.ownCode = result.code
        this.ownKeyStorage = result.keyStorage
        this.refresh()
        this.$q.notify({ type: 'positive', message: 'Device key generated and trusted locally.' })
      } catch (error) {
        this.ownError = error?.message || 'Could not generate a device key.'
      } finally {
        this.ownBusy = false
      }
    },
    onEnrollInput (value) {
      this.enrollInput = typeof value === 'string' ? value : ''
      this.enrollError = ''
      this.enrollPreview = null
      const text = this.enrollInput.trim()
      const token = ++this.previewToken
      if (!text) return
      let parsed
      try {
        parsed = parseEnrollmentCode(text)
      } catch (error) {
        this.enrollError = error?.message || 'Invalid enrollment code.'
        return
      }
      this.previewEnrollment(parsed, token)
    },
    async previewEnrollment (parsed, token) {
      try {
        const fingerprint = await fingerprintPublicKey(parsed.publicKeyJwk)
        if (token !== this.previewToken) return
        this.enrollPreview = { ...parsed, fingerprint }
      } catch (error) {
        if (token !== this.previewToken) return
        this.enrollError = error?.message || 'Could not verify the enrollment code.'
      }
    },
    confirmEnroll () {
      if (!this.enrollPreview || this.enrollBusy) return
      const preview = this.enrollPreview
      this.$q.dialog({
        title: 'Trust this device?',
        message: `Add "${preview.label}" to @${this.account} with scopes ${preview.scopes.join(', ')}? Compare fingerprint ${preview.fingerprint} with the other device before continuing.`,
        ok: { label: 'Trust device', color: 'primary', unelevated: true },
        cancel: { label: 'Cancel', flat: true },
        persistent: true
      }).onOk(() => this.submitEnroll())
    },
    async submitEnroll () {
      if (this.enrollBusy) return
      this.enrollBusy = true
      this.enrollError = ''
      this.actionError = ''
      try {
        await enrollDevice({
          account: this.account,
          code: this.enrollInput,
          reviewed: true
        })
        this.enrollInput = ''
        this.enrollPreview = null
        this.previewToken += 1
        this.refresh()
        this.$q.notify({ type: 'positive', message: 'Device enrolled locally.' })
      } catch (error) {
        this.enrollError = error?.message || 'Could not enroll the device.'
      } finally {
        this.enrollBusy = false
      }
    },
    confirmRevoke (device) {
      if (!device || this.actionBusy) return
      this.$q.dialog({
        title: 'Revoke device?',
        message: `Revoking "${device.label}" takes effect immediately in this browser's registry and cannot be undone. Its enrollment code and challenge signatures will no longer be trusted. Continue?`,
        prompt: {
          model: '',
          type: 'text',
          label: 'Reason (optional)',
          outlined: true,
          maxlength: 200
        },
        ok: { label: 'Revoke device', color: 'negative', unelevated: true },
        cancel: { label: 'Cancel', flat: true },
        persistent: true
      }).onOk(reason => this.revoke(device, reason))
    },
    async revoke (device, reason) {
      if (this.actionBusy) return
      this.actionBusy = true
      this.actionError = ''
      try {
        await revokeDevice({
          account: this.account,
          deviceId: device.id,
          reason: typeof reason === 'string' ? reason : ''
        })
        this.refresh()
        this.$q.notify({ type: 'positive', message: `Revoked "${device.label}".` })
      } catch (error) {
        this.actionError = error?.message || 'Could not revoke the device.'
      } finally {
        this.actionBusy = false
      }
    },
    confirmPurge (device) {
      if (!device || this.actionBusy) return
      this.$q.dialog({
        title: 'Purge revoked device record?',
        message: `Remove "${device.label}" from the local registry? Its audit history stays. Any local private key for this device is deleted. This cannot be undone.`,
        ok: { label: 'Purge record', color: 'negative', unelevated: true },
        cancel: { label: 'Cancel', flat: true },
        persistent: true
      }).onOk(() => this.purge(device))
    },
    async purge (device) {
      if (this.actionBusy) return
      this.actionBusy = true
      this.actionError = ''
      try {
        await purgeRevokedDevice({
          account: this.account,
          deviceId: device.id
        })
        this.refresh()
        this.$q.notify({ type: 'positive', message: 'Revoked device record purged.' })
      } catch (error) {
        this.actionError = error?.message || 'Could not purge the revoked device record.'
      } finally {
        this.actionBusy = false
      }
    }
  }
}
</script>

<style scoped>
.device-trust-page {
  background: var(--c-bg);
}

.device-trust-shell {
  max-width: 1040px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.dt-card {
  border-color: var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface);
  color: var(--c-text);
}

.dt-card :deep(.q-card__section) {
  padding: var(--space-5);
}

.dt-card__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-3);
}

.dt-card__subhead {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.dt-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.dt-card__title {
  margin: var(--space-1) 0 0;
  color: var(--c-text-strong);
  font-size: var(--fs-md);
  font-weight: 600;
  line-height: var(--line-tight);
}

.dt-subtitle {
  margin: 0;
  color: var(--c-text-strong);
  font-size: var(--fs-base);
  font-weight: 600;
}

.dt-hint {
  margin: var(--space-2) 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: var(--line-body);
}

.dt-account-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--space-2);
  align-items: start;
  margin-top: var(--space-3);
}

.dt-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.dt-summary .dt-hint {
  margin: 0;
}

.dt-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
  align-items: start;
}

.dt-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-3);
}

.dt-scopes {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
}

.dt-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.dt-self-note {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  margin-top: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-positive) 10%, transparent);
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: var(--line-body);
}

.dt-enrollment-result,
.dt-preview {
  margin-top: var(--space-4);
  padding-top: var(--space-4);
  border-top: 1px solid var(--c-border);
}

.dt-preview {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.dt-preview .dt-hint {
  margin-top: 0;
}

.dt-preview__row {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  gap: var(--space-2);
  align-items: baseline;
  font-size: var(--fs-xs);
  color: var(--c-text-soft);
}

.dt-preview__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.dt-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.dt-result-grid {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
  margin-top: var(--space-3);
}

.dt-qr {
  display: flex;
  justify-content: center;
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-qr-bg);
  width: max-content;
}

.dt-code-column {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.dt-code-input :deep(textarea) {
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
}

.dt-code-column .dt-hint {
  margin-top: 0;
}

.dt-fingerprint {
  color: var(--c-text);
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
  word-break: break-all;
}

.dt-list {
  margin-top: var(--space-3);
}

.dt-item {
  align-items: flex-start;
  gap: var(--space-3);
}

.dt-device-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.dt-device-label {
  color: var(--c-text-strong);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.dt-meta {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: var(--line-body);
  overflow-wrap: anywhere;
}

.dt-jwk {
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
  word-break: break-all;
}

.dt-empty {
  margin: var(--space-3) 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.dt-audit-list {
  list-style: none;
  margin: var(--space-3) 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.dt-audit-item {
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.dt-audit-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

@media (max-width: 860px) {
  .dt-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .device-trust-shell {
    padding: var(--space-3) var(--space-3) var(--space-5);
  }

  .dt-card :deep(.q-card__section) {
    padding: var(--space-4);
  }

  .dt-account-controls,
  .dt-result-grid {
    grid-template-columns: 1fr;
  }

  .dt-qr {
    justify-self: center;
  }

  .dt-preview__row {
    grid-template-columns: 1fr;
    gap: var(--space-1);
  }
}
</style>
