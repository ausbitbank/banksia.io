<template>
  <q-page class="device-trust-page">
    <div class="device-trust-shell">
      <page-header
        :eyebrow="$t('devicesPage.eyebrow')"
        :title="$t('devicesPage.title')"
        :intro="$t('devicesPage.intro')"
      />

      <q-banner v-if="loadError" dense rounded class="bg-red-1 text-negative" role="alert">
        {{ loadError }}
      </q-banner>

      <q-card flat bordered class="dt-card">
        <q-card-section>
          <div class="dt-card__head">
            <div>
              <div class="dt-eyebrow">{{ $t('devicesPage.registryScope') }}</div>
              <h2 class="dt-card__title">{{ $t('devicesPage.account') }}</h2>
            </div>
            <q-badge color="primary" :label="$t('devicesPage.localOnly')" />
          </div>
          <p class="dt-hint">
            {{ $t('devicesPage.registryHintBefore') }}
            <code>local</code> {{ $t('devicesPage.registryHintAfter') }}
            <template v-if="signedInAccount">
              {{ $t('devicesPage.registryHintSignedInBefore') }} <strong>@{{ signedInAccount }}</strong> {{ $t('devicesPage.registryHintSignedInAfter') }}
            </template>
          </p>

          <div class="dt-account-controls">
            <q-input
              v-model="accountInput"
              dense
              outlined
              :label="$t('devicesPage.account')"
              :placeholder="$t('devicesPage.accountPlaceholder')"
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
              :label="$t('devicesPage.loadAccount')"
              :disable="mutationBusy"
              @click="applyAccount"
            />
          </div>

          <div class="dt-summary" role="status">
            <q-badge color="positive" text-color="black" :label="$t('devicesPage.trustedCount', { count: summary.trusted })" />
            <q-badge color="negative" text-color="black" :label="$t('devicesPage.revokedCount', { count: summary.revoked })" />
            <span class="dt-hint">{{ $t('devicesPage.showingRegistry', { account }) }}</span>
          </div>
        </q-card-section>
      </q-card>

      <div class="dt-grid">
        <q-card flat bordered class="dt-card">
          <q-card-section>
            <div class="dt-card__head">
              <div>
                <div class="dt-eyebrow">{{ $t('devicesPage.thisBrowser') }}</div>
                <h2 class="dt-card__title">{{ $t('devicesPage.generateKeyTitle') }}</h2>
              </div>
              <q-icon name="key" size="1.5rem" color="primary" aria-hidden="true" />
            </div>
            <p class="dt-hint">
              {{ $t('devicesPage.generateKeyHint') }}
            </p>

            <div v-if="trustedSelf" class="dt-self-note" role="status">
              <q-icon name="verified_user" color="positive" aria-hidden="true" />
              <span>
                {{ $t('devicesPage.trustedSelfBefore') }} <strong>{{ trustedSelf.label }}</strong>
                (<code class="dt-fingerprint">{{ trustedSelf.fingerprint.slice(0, 12) }}…</code>).
                {{ $t('devicesPage.trustedSelfAfter') }}
              </span>
            </div>

            <div class="dt-form">
              <q-input
                v-model="ownLabel"
                dense
                outlined
                :label="$t('devicesPage.deviceLabel')"
                :placeholder="$t('devicesPage.deviceLabelPlaceholder')"
                maxlength="64"
                :disable="ownBusy || Boolean(trustedSelf)"
              />
              <div class="dt-scopes" role="group" :aria-label="$t('devicesPage.requestedScopesAria')">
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
                {{ $t('devicesPage.scopesHint') }}
              </p>
            </div>

            <div class="dt-actions">
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="add_moderator"
                :label="$t('devicesPage.generateKeyAction')"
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
                <h3 class="dt-subtitle">{{ $t('devicesPage.enrollmentCode') }}</h3>
                <q-badge color="positive" text-color="black" :label="$t('devicesPage.selfDeviceTrusted')" />
              </div>
              <p class="dt-hint">
                {{ $t('devicesPage.enrollmentMeta', { storage: storageLabel(ownKeyStorage), expires: formatTime(ownCodeExpiresAt) }) }}
              </p>
              <div class="dt-result-grid">
                <div class="dt-qr">
                  <device-pairing-qr
                    :text="ownCode"
                    :label="$t('devicesPage.enrollmentQrLabel', { label: ownDevice ? ownDevice.label : $t('devicesPage.thisDevice') })"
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
                    :label="$t('devicesPage.enrollmentCode')"
                    class="dt-code-input"
                  />
                  <div class="dt-actions">
                    <q-btn
                      outline
                      no-caps
                      color="primary"
                      icon="content_copy"
                      :label="$t('devicesPage.copyCode')"
                      @click="copyText(ownCode)"
                    />
                  </div>
                  <p v-if="ownDevice" class="dt-hint">
                    {{ $t('devicesPage.fingerprint') }}:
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
                <div class="dt-eyebrow">{{ $t('devicesPage.fromAnotherDevice') }}</div>
                <h2 class="dt-card__title">{{ $t('devicesPage.enrollTitle') }}</h2>
              </div>
              <q-icon name="qr_code_2" size="1.5rem" color="primary" aria-hidden="true" />
            </div>
            <p class="dt-hint">
              {{ $t('devicesPage.enrollHintBefore') }} <code>banksia-device-1</code> {{ $t('devicesPage.enrollHintAfter') }}
            </p>

            <div class="dt-form">
              <q-input
                :model-value="enrollInput"
                type="textarea"
                outlined
                autogrow
                :label="$t('devicesPage.enrollInputLabel')"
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
              <h3 class="dt-subtitle">{{ $t('devicesPage.reviewBeforeTrusting') }}</h3>
              <div class="dt-preview__row">
                <span class="dt-preview__label">{{ $t('devicesPage.label') }}</span>
                <strong>{{ enrollPreview.label }}</strong>
              </div>
              <div class="dt-preview__row">
                <span class="dt-preview__label">{{ $t('devicesPage.fingerprint') }}</span>
                <code class="dt-fingerprint">{{ enrollPreview.fingerprint }}</code>
              </div>
              <div class="dt-preview__row">
                <span class="dt-preview__label">{{ $t('devicesPage.scopes') }}</span>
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
                {{ $t('devicesPage.previewMeta', { requested: formatTime(enrollPreview.requestedAt), expires: formatTime(enrollPreview.requestedAt + enrollmentTtlMs) }) }}
              </p>
              <div class="dt-actions">
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  icon="verified_user"
                  :label="$t('devicesPage.reviewAndTrust')"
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
              <div class="dt-eyebrow">{{ $t('devicesPage.browserRegistry') }}</div>
              <h2 class="dt-card__title">{{ $t('devicesPage.trustedDevices') }}</h2>
            </div>
            <q-badge color="positive" text-color="black" :label="String(trustedDevices.length)" />
          </div>
          <p class="dt-hint">
            {{ $t('devicesPage.trustedDevicesHint') }}
          </p>

          <q-list v-if="trustedDevices.length" separator class="dt-list">
            <q-item v-for="device in trustedDevices" :key="device.id" class="dt-item">
              <q-item-section>
                <div class="dt-device-head">
                  <q-item-label class="dt-device-label">{{ device.label }}</q-item-label>
                  <q-badge v-if="isSelf(device)" color="primary" :label="$t('devicesPage.thisBrowser')" />
                  <q-badge color="positive" text-color="black" :label="$t('devicesPage.trustedBadge')" />
                </div>
                <div class="dt-meta">
                  <span>{{ $t('devicesPage.fingerprint') }} <code class="dt-fingerprint">{{ device.fingerprint }}</code></span>
                  <span>{{ $t('devicesPage.scopesValue', { scopes: device.scopes.join(', ') }) }}</span>
                  <span>{{ $t('devicesPage.addedLastSeen', { added: formatTime(device.createdAt), lastSeen: formatTime(device.lastSeenAt) }) }}</span>
                  <span class="dt-jwk">{{ $t('devicesPage.publicJwk', { jwk: formatJwk(device.publicKeyJwk) }) }}</span>
                </div>
              </q-item-section>
              <q-item-section side top>
                <q-btn
                  outline
                  no-caps
                  color="negative"
                  icon="block"
                  :label="$t('devicesPage.revoke')"
                  :disable="actionBusy || Boolean(loadError)"
                  @click="confirmRevoke(device)"
                />
              </q-item-section>
            </q-item>
          </q-list>
          <p v-else class="dt-empty">{{ $t('devicesPage.noTrustedDevices') }}</p>
        </q-card-section>

        <q-separator />

        <q-card-section>
          <div class="dt-card__head">
            <div>
              <h2 class="dt-card__title">{{ $t('devicesPage.revokedDevices') }}</h2>
            </div>
            <q-badge color="negative" text-color="black" :label="String(revokedDevices.length)" />
          </div>
          <p class="dt-hint">{{ $t('devicesPage.revokedDevicesHint') }}</p>

          <q-list v-if="revokedDevices.length" separator class="dt-list">
            <q-item v-for="device in revokedDevices" :key="device.id" class="dt-item">
              <q-item-section>
                <div class="dt-device-head">
                  <q-item-label class="dt-device-label">{{ device.label }}</q-item-label>
                  <q-badge v-if="isSelf(device)" color="primary" :label="$t('devicesPage.thisBrowser')" />
                  <q-badge color="negative" text-color="black" :label="$t('devicesPage.revokedBadge')" />
                </div>
                <div class="dt-meta">
                  <span>{{ $t('devicesPage.fingerprint') }} <code class="dt-fingerprint">{{ device.fingerprint }}</code></span>
                  <span>{{ $t('devicesPage.scopesValue', { scopes: device.scopes.join(', ') }) }}</span>
                  <span>
                    {{ $t('devicesPage.addedLastSeen', { added: formatTime(device.createdAt), lastSeen: formatTime(device.lastSeenAt) }) }} ·
                    {{ $t('devicesPage.revokedAt', { time: formatTime(device.revokedAt) }) }}
                  </span>
                  <span v-if="device.revokedReason">{{ $t('devicesPage.reasonValue', { reason: device.revokedReason }) }}</span>
                </div>
              </q-item-section>
              <q-item-section side top>
                <q-btn
                  outline
                  no-caps
                  color="negative"
                  icon="delete_forever"
                  :label="$t('devicesPage.purgeRecord')"
                  :disable="actionBusy || Boolean(loadError)"
                  @click="confirmPurge(device)"
                />
              </q-item-section>
            </q-item>
          </q-list>
          <p v-else class="dt-empty">{{ $t('devicesPage.noRevokedDevices') }}</p>
        </q-card-section>
      </q-card>

      <q-card flat bordered class="dt-card">
        <q-card-section>
          <div class="dt-card__head">
            <div>
              <div class="dt-eyebrow">{{ $t('devicesPage.auditEyebrow') }}</div>
              <h2 class="dt-card__title">{{ $t('devicesPage.auditTitle') }}</h2>
            </div>
            <q-badge color="grey-7" :label="String(auditRows.length)" />
          </div>
          <p class="dt-hint">
            {{ $t('devicesPage.auditHint') }}
          </p>

          <ol v-if="auditRows.length" class="dt-audit-list">
            <li v-for="entry in auditRows" :key="entry.id" class="dt-audit-item">
              <div class="dt-audit-head">
                <q-badge :color="actionColor(entry.action)" :label="actionLabel(entry.action)" />
                <span>{{ formatTime(entry.at) }}</span>
              </div>
              <div class="dt-meta">
                <span>{{ $t('devicesPage.device') }} <code>{{ entry.deviceId.slice(0, 12) }}…</code></span>
                <span>{{ $t('devicesPage.fingerprint') }} <code class="dt-fingerprint">{{ entry.fingerprint }}</code></span>
                <span v-if="entry.reason">{{ $t('devicesPage.reasonValue', { reason: entry.reason }) }}</span>
              </div>
            </li>
          </ol>
          <p v-else class="dt-empty">{{ $t('devicesPage.noActivity') }}</p>
        </q-card-section>
      </q-card>
    </div>
  </q-page>
</template>

<script>
import PageHeader from 'src/components/ui/PageHeader.vue'
import DevicePairingQr from 'src/components/DevicePairingQr.vue'
import { formatDate, t } from 'src/i18n'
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
      ownLabel: t('devicesPage.thisBrowser'),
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
      title: t('devicesPage.metaTitle'),
      description: t('devicesPage.metaDescription'),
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
        this.loadError = error?.message || t('devicesPage.loadError')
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
        this.accountError = error?.message || t('devicesPage.invalidAccount')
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
        ? t('devicesPage.storageIndexedDb')
        : t('devicesPage.storageMemory')
    },
    formatTime (value) {
      if (!Number.isFinite(value) || value <= 0) return '—'
      try {
        return formatDate(value, {
          dateStyle: 'medium',
          timeStyle: 'short'
        })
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
        enroll: t('devicesPage.actionEnroll'),
        revoke: t('devicesPage.actionRevoke'),
        purge: t('devicesPage.actionPurge')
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
        this.$q.notify({ type: 'positive', message: t('devicesPage.notifyCopied') })
      } catch {
        this.$q.notify({
          type: 'warning',
          message: t('devicesPage.notifyCopyFailed')
        })
      }
    },
    confirmOwnCreate () {
      if (!this.canCreateOwn || this.ownBusy) return
      const label = this.ownLabel.trim()
      this.$q.dialog({
        title: t('devicesPage.confirmGenerateTitle'),
        message: t('devicesPage.confirmGenerateMessage', { label, account: this.account }),
        ok: { label: t('devicesPage.confirmGenerateOk'), color: 'primary', unelevated: true },
        cancel: { label: t('common.cancel'), flat: true },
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
        this.$q.notify({ type: 'positive', message: t('devicesPage.notifyGenerated') })
      } catch (error) {
        this.ownError = error?.message || t('devicesPage.generateKeyFailed')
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
        this.enrollError = error?.message || t('devicesPage.invalidEnrollmentCode')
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
        this.enrollError = error?.message || t('devicesPage.verifyEnrollmentFailed')
      }
    },
    confirmEnroll () {
      if (!this.enrollPreview || this.enrollBusy) return
      const preview = this.enrollPreview
      this.$q.dialog({
        title: t('devicesPage.confirmTrustTitle'),
        message: t('devicesPage.confirmTrustMessage', {
          label: preview.label,
          account: this.account,
          scopes: preview.scopes.join(', '),
          fingerprint: preview.fingerprint
        }),
        ok: { label: t('devicesPage.confirmTrustOk'), color: 'primary', unelevated: true },
        cancel: { label: t('common.cancel'), flat: true },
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
        this.$q.notify({ type: 'positive', message: t('devicesPage.notifyEnrolled') })
      } catch (error) {
        this.enrollError = error?.message || t('devicesPage.enrollFailed')
      } finally {
        this.enrollBusy = false
      }
    },
    confirmRevoke (device) {
      if (!device || this.actionBusy) return
      this.$q.dialog({
        title: t('devicesPage.confirmRevokeTitle'),
        message: t('devicesPage.confirmRevokeMessage', { label: device.label }),
        prompt: {
          model: '',
          type: 'text',
          label: t('devicesPage.reasonOptional'),
          outlined: true,
          maxlength: 200
        },
        ok: { label: t('devicesPage.confirmRevokeOk'), color: 'negative', unelevated: true },
        cancel: { label: t('common.cancel'), flat: true },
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
        this.$q.notify({ type: 'positive', message: t('devicesPage.notifyRevoked', { label: device.label }) })
      } catch (error) {
        this.actionError = error?.message || t('devicesPage.revokeFailed')
      } finally {
        this.actionBusy = false
      }
    },
    confirmPurge (device) {
      if (!device || this.actionBusy) return
      this.$q.dialog({
        title: t('devicesPage.confirmPurgeTitle'),
        message: t('devicesPage.confirmPurgeMessage', { label: device.label }),
        ok: { label: t('devicesPage.purgeRecord'), color: 'negative', unelevated: true },
        cancel: { label: t('common.cancel'), flat: true },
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
        this.$q.notify({ type: 'positive', message: t('devicesPage.notifyPurged') })
      } catch (error) {
        this.actionError = error?.message || t('devicesPage.purgeFailed')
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
