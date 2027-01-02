<template>
  <q-page class="treasury-page">
    <div class="treasury-shell">
      <header class="treasury-head">
        <div class="treasury-eyebrow">{{ $t('treasury.eyebrow') }}</div>
        <h1 class="treasury-title">{{ $t('treasury.title') }}</h1>
        <p class="treasury-lede">{{ $t('treasury.lede') }}</p>
      </header>

      <q-banner class="treasury-warning" role="note">
        <template #avatar>
          <q-icon name="warning" color="warning" aria-hidden="true" />
        </template>
        <strong>{{ $t('treasury.keyCustodyTitle') }}</strong>
        {{ $t('treasury.keyCustodyBody') }}
      </q-banner>

      <div class="treasury-grid">
        <section class="treasury-card" aria-labelledby="treasury-create-title">
          <div class="treasury-card__head">
            <div>
              <div class="treasury-card__eyebrow">{{ $t('treasury.step1') }}</div>
              <h2 id="treasury-create-title" class="treasury-card__title">{{ $t('treasury.createTitle') }}</h2>
            </div>
            <q-badge class="treasury-badge" :label="$t('treasury.badgeLocalFirst')" />
          </div>

          <div class="treasury-form-grid">
            <q-input v-model.trim="form.account" dense outlined :label="$t('treasury.multisigAccount')" placeholder="alice" />
            <q-input v-model.trim="form.title" dense outlined maxlength="120" :label="$t('treasury.titleLabel')" :placeholder="$t('treasury.placeholderTitle')" />
          </div>
          <q-input
            v-model="form.description"
            type="textarea"
            autogrow
            outlined
            dense
            maxlength="4000"
            :label="$t('treasury.descriptionLabel')"
            :placeholder="$t('treasury.placeholderDescription')"
          />

          <div class="treasury-form-grid treasury-form-grid--three">
            <q-select
              v-model="form.keyType"
              :options="keyTypeOptions"
              emit-value
              map-options
              dense
              outlined
              :label="$t('treasury.authorityLabel')"
            />
            <q-select
              v-model.number="form.expiryMs"
              :options="expiryOptions"
              emit-value
              map-options
              dense
              outlined
              :label="$t('treasury.expiresAfterLabel')"
            />
            <q-select
              v-model="form.operationMode"
              :options="operationModeOptions"
              emit-value
              map-options
              dense
              outlined
              :label="$t('treasury.operationBuilderLabel')"
            />
          </div>

          <template v-if="form.operationMode === 'transfer'">
            <div class="treasury-subhead">{{ $t('treasury.transferBuilder') }}</div>
            <p class="treasury-hint">{{ $t('treasury.transferHint', { account: form.account || $t('treasury.accountFallback') }) }}</p>
            <div class="treasury-form-grid treasury-form-grid--three">
              <q-input v-model.trim="form.to" dense outlined :label="$t('treasury.recipientAccount')" placeholder="bob" />
              <q-input v-model.trim="form.amount" dense outlined :label="$t('treasury.amountLabel')" placeholder="1.000" />
              <q-select v-model="form.asset" :options="['HIVE', 'HBD']" dense outlined :label="$t('treasury.assetLabel')" />
            </div>
            <q-input v-model="form.memo" dense outlined :label="$t('treasury.memoLabel')" :placeholder="$t('treasury.placeholderMemo')" />
          </template>
          <template v-else>
            <div class="treasury-subhead">{{ $t('treasury.operationsJson') }}</div>
            <q-input
              v-model="form.operationsJson"
              type="textarea"
              outlined
              dense
              autogrow
              input-class="treasury-mono-input"
              :label="$t('treasury.operationsJsonLabel')"
              placeholder='[["transfer", {"from":"alice","to":"bob","amount":"1.000 HIVE","memo":"Invoice 1042"}]]'
            />
          </template>

          <div class="treasury-actions">
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="receipt_long"
              :label="$t('treasury.createRequest')"
              :loading="creating"
              @click="createRequest"
            />
            <span class="treasury-hint">{{ $t('treasury.createHint') }}</span>
          </div>

          <p v-if="createError" class="treasury-error" role="alert">{{ createError }}</p>

          <div v-if="authorityPreview" class="treasury-preflight" role="status">
            <div class="treasury-preflight__head">
              <strong>{{ $t('treasury.preflightHead', { account: authorityPreview.account, permission: authorityPreview.permission }) }}</strong>
              <q-badge :color="authorityPreview.satisfied ? 'positive' : 'negative'">
                {{ authorityPreview.satisfied ? $t('treasury.thresholdReachable') : $t('treasury.thresholdUnmet') }}
              </q-badge>
            </div>
            <div class="treasury-metrics">
              <div><span>{{ $t('treasury.threshold') }}</span><strong>{{ authorityPreview.threshold }}</strong></div>
              <div><span>{{ $t('treasury.totalWeight') }}</span><strong>{{ authorityPreview.totalWeight }}</strong></div>
              <div><span>{{ $t('treasury.keyMembers') }}</span><strong>{{ authorityPreview.keyCount }}</strong></div>
              <div><span>{{ $t('treasury.accountMembers') }}</span><strong>{{ authorityPreview.accountCount }}</strong></div>
              <div><span>{{ $t('treasury.margin') }}</span><strong>{{ authorityPreview.margin }}</strong></div>
            </div>
            <p v-if="authorityPreview.accountCount" class="treasury-hint">
              {{ $t('treasury.accountAuthorityHint') }}
            </p>
            <p v-if="authorityPreview.unresolvedAccounts?.length" class="treasury-warning-line" role="status">
              {{ $t('treasury.unresolvedAuthority', { accounts: authorityPreview.unresolvedAccounts.map(name => '@' + name).join(', ') }) }}
            </p>
            <p v-if="authorityPreview.fetchErrors?.length" class="treasury-error" role="alert">
              {{ authorityPreview.fetchErrors.join(' ') }}
            </p>
          </div>
        </section>

        <section class="treasury-card" aria-labelledby="treasury-sign-title">
          <div class="treasury-card__head">
            <div>
              <div class="treasury-card__eyebrow">{{ $t('treasury.step2') }}</div>
              <h2 id="treasury-sign-title" class="treasury-card__title">{{ $t('treasury.signTitle') }}</h2>
            </div>
            <q-badge class="treasury-badge" label="HIVE-TREASURY-1" />
          </div>

          <p class="treasury-hint">{{ $t('treasury.signIntro') }}</p>

          <q-input
            v-model="packetCode"
            type="textarea"
            outlined
            dense
            autogrow
            input-class="treasury-mono-input"
            :label="$t('treasury.packetLabel')"
            placeholder="HIVE-TREASURY-1..."
          />
          <div class="treasury-actions">
            <q-btn
              outline
              no-caps
              color="primary"
              icon="input"
              :label="$t('treasury.importPacket')"
              :loading="verifying"
              @click="importPacket"
            />
            <q-btn
              flat
              no-caps
              color="primary"
              icon="content_copy"
              :label="$t('treasury.copyPacket')"
              :disable="!portableCode"
              @click="copyCode"
            />
          </div>
          <p v-if="importError" class="treasury-error" role="alert">{{ importError }}</p>

          <div class="treasury-sign-box">
            <div class="treasury-subhead">{{ $t('treasury.addSignature') }}</div>
            <div class="treasury-form-grid">
              <q-input v-model.trim="sign.account" dense outlined :label="$t('treasury.signerAccount')" :placeholder="$t('treasury.placeholderSigner')" />
              <q-select
                v-model="sign.keyType"
                :options="keyTypeOptions"
                emit-value
                map-options
                dense
                outlined
                :label="$t('treasury.signingAuthority')"
              />
            </div>
            <q-input
              v-model="sign.privateKey"
              :type="showPrivateKey ? 'text' : 'password'"
              dense
              outlined
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              :label="$t('treasury.privateKeyLabel')"
              :placeholder="$t('treasury.privateKeyPlaceholder')"
            />
            <div class="treasury-actions">
              <q-toggle v-model="showPrivateKey" dense :label="$t('treasury.showKey')" />
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="draw"
                :label="$t('treasury.signDigest')"
                :loading="signing"
                :disable="!packetCode && !activeRequest"
                @click="signRequest"
              />
            </div>
            <p class="treasury-hint">{{ $t('treasury.signHint') }}</p>
            <p v-if="signError" class="treasury-error" role="alert">{{ signError }}</p>
            <p v-if="signNotice" class="treasury-notice" role="status">{{ signNotice }}</p>
          </div>
        </section>
      </div>

      <section v-if="activeRequest" class="treasury-card" aria-labelledby="treasury-active-title">
        <div class="treasury-card__head">
          <div>
            <div class="treasury-card__eyebrow">{{ $t('treasury.activeRequestEyebrow') }}</div>
            <h2 id="treasury-active-title" class="treasury-card__title">{{ activeRequest.title }}</h2>
            <p class="treasury-hint">
              {{ $t('treasury.activeRequestMeta', { account: activeRequest.account, keyType: activeRequest.keyType, expires: formatTime(activeRequest.expiresAt) }) }}
            </p>
          </div>
          <q-badge class="treasury-badge">v{{ activeRequest.version }}</q-badge>
        </div>

        <div class="treasury-metadata">
          <div><span>{{ $t('treasury.requestId') }}</span><code>{{ activeRequest.id }}</code></div>
          <div><span>{{ $t('treasury.threshold') }}</span><strong>{{ activeRequest.threshold }}</strong></div>
          <div><span>{{ $t('treasury.created') }}</span><span>{{ formatTime(activeRequest.createdAt) }}</span></div>
          <div><span>{{ $t('treasury.expires') }}</span><span>{{ formatTime(activeRequest.expiresAt) }}</span></div>
        </div>

        <div class="treasury-digest">
          <span>{{ $t('treasury.digestToSign') }}</span>
          <code>{{ activeRequest.digest }}</code>
        </div>
        <div v-if="activeRequest.txId" class="treasury-digest">
          <span>{{ $t('treasury.transactionId') }}</span>
          <code>{{ activeRequest.txId }}</code>
        </div>
        <p v-else class="treasury-error" role="alert">
          {{ $t('treasury.legacyNoTapos') }}
        </p>

        <div class="treasury-two-col">
          <div>
            <div class="treasury-subhead">{{ $t('treasury.exactOperations') }}</div>
            <pre class="treasury-code">{{ operationsPreview }}</pre>
            <p v-if="activeRequest.description" class="treasury-description">{{ activeRequest.description }}</p>
          </div>

          <div>
            <div class="treasury-subhead">{{ $t('treasury.exportPortable') }}</div>
            <q-input
              :model-value="portableCode"
              type="textarea"
              readonly
              outlined
              dense
              :input-style="{ minHeight: '96px' }"
              input-class="treasury-mono-input"
              :label="$t('treasury.packetExportLabel')"
            />
            <div class="treasury-actions">
              <q-btn
                outline
                no-caps
                color="primary"
                icon="content_copy"
                :label="$t('treasury.copyCode')"
                :disable="!portableCode"
                @click="copyCode"
              />
              <q-btn
                flat
                no-caps
                color="primary"
                icon="download"
                :label="$t('treasury.downloadText')"
                :disable="!portableCode"
                @click="downloadCode"
              />
            </div>
          </div>
        </div>
      </section>

      <section v-if="activeRequest" class="treasury-card" aria-labelledby="treasury-verify-title">
        <div class="treasury-card__head">
          <div>
            <div class="treasury-card__eyebrow">{{ $t('treasury.collectionStatus') }}</div>
            <h2 id="treasury-verify-title" class="treasury-card__title">{{ $t('treasury.verificationTitle') }}</h2>
          </div>
          <q-badge :color="verification?.met ? 'positive' : 'warning'">
            {{ verification ? verification.weight + ' / ' + verification.threshold : $t('treasury.notChecked') }}
          </q-badge>
        </div>

        <div v-if="verifying && !verification" class="treasury-hint" role="status">{{ $t('treasury.verifying') }}</div>
        <template v-else-if="verification">
          <q-linear-progress
            :value="verificationRatio"
            rounded
            size="10px"
            :color="verification.met ? 'positive' : 'primary'"
            class="treasury-progress"
          />
          <div class="treasury-metrics">
            <div><span>{{ $t('treasury.currentWeight') }}</span><strong>{{ verification.weight }}</strong></div>
            <div><span>{{ $t('treasury.threshold') }}</span><strong>{{ verification.threshold }}</strong></div>
            <div><span>{{ $t('treasury.missingWeight') }}</span><strong>{{ verification.missingWeight }}</strong></div>
            <div><span>{{ $t('treasury.valid') }}</span><strong>{{ verification.valid ? $t('treasury.yes') : $t('treasury.no') }}</strong></div>
          </div>

          <p v-if="verification.met" class="treasury-notice" role="status">{{ $t('treasury.thresholdMet') }}</p>
          <p v-else class="treasury-hint" role="status">
            {{ $t('treasury.collectWeight', { weight: verification.missingWeight }) }}
          </p>

          <div v-if="verification.signers?.length" class="treasury-signers">
            <div v-for="signer in verification.signers" :key="signer.publicKey" class="treasury-signer">
              <div>
                <strong>@{{ signer.signer }}</strong>
                <code>{{ signer.publicKey }}</code>
              </div>
              <div class="treasury-signer__weight">
                <q-badge :color="signer.matched ? 'positive' : 'grey-7'">{{ signer.matched ? $t('treasury.weightBadge', { weight: signer.weight }) : $t('treasury.notInAuthority') }}</q-badge>
                <q-badge v-if="!signer.verified" color="negative">{{ $t('treasury.invalid') }}</q-badge>
              </div>
            </div>
          </div>
          <p v-else class="treasury-hint">{{ $t('treasury.noSignatures') }}</p>

          <p v-if="verification.unresolvedAccounts?.length" class="treasury-warning-line" role="status">
            {{ $t('treasury.unresolvedAuthorityNotCounted', { accounts: verification.unresolvedAccounts.map(name => '@' + name).join(', ') }) }}
          </p>
          <ul v-if="verification.errors?.length" class="treasury-error-list" role="alert">
            <li v-for="(message, index) in verification.errors" :key="index">{{ message }}</li>
          </ul>
        </template>
      </section>

      <section v-if="activeRequest" class="treasury-card" aria-labelledby="treasury-broadcast-title">
        <div class="treasury-card__head">
          <div>
            <div class="treasury-card__eyebrow">{{ $t('treasury.step3') }}</div>
            <h2 id="treasury-broadcast-title" class="treasury-card__title">{{ $t('treasury.broadcastTitle') }}</h2>
          </div>
          <q-badge :color="canBroadcast ? 'positive' : 'grey-7'">
            {{ canBroadcast ? $t('treasury.readyForConfirmation') : $t('treasury.locked') }}
          </q-badge>
        </div>

        <p class="treasury-hint">{{ $t('treasury.broadcastHint') }}</p>
        <div class="treasury-actions">
          <q-btn
            outline
            no-caps
            color="primary"
            icon="verified_user"
            :label="$t('treasury.checkFreshAuthority')"
            :loading="checkingFresh"
            :disable="!verification?.met || !activeRequest.transaction"
            @click="checkFreshAuthority"
          />
        </div>
        <p v-if="freshError" class="treasury-error" role="alert">{{ freshError }}</p>

        <div v-if="broadcastPrep" class="treasury-preflight" role="status">
          <div class="treasury-preflight__head">
            <strong>{{ $t('treasury.broadcastPreparation') }}</strong>
            <q-badge :color="broadcastPrep.ok ? 'positive' : 'negative'">
              {{ broadcastPrep.ok ? $t('treasury.authorityMatches') : $t('treasury.blocked') }}
            </q-badge>
          </div>
          <div class="treasury-metrics">
            <div><span>{{ $t('treasury.signatureWeight') }}</span><strong>{{ broadcastPrep.weight }}</strong></div>
            <div><span>{{ $t('treasury.threshold') }}</span><strong>{{ broadcastPrep.threshold }}</strong></div>
            <div><span>{{ $t('treasury.permission') }}</span><strong>{{ activeRequest.keyType }}</strong></div>
            <div><span>{{ $t('treasury.freshAccount') }}</span><strong>{{ freshAccount?.name || activeRequest.account }}</strong></div>
          </div>
          <div v-if="broadcastPrep.txId" class="treasury-digest">
            <span>{{ $t('treasury.preparedTransactionId') }}</span>
            <code>{{ broadcastPrep.txId }}</code>
          </div>
          <ul v-if="broadcastPrep.errors?.length" class="treasury-error-list" role="alert">
            <li v-for="(message, index) in broadcastPrep.errors" :key="index">{{ message }}</li>
          </ul>
        </div>

        <div class="treasury-broadcast-confirm">
          <q-checkbox
            v-model="broadcastConfirmed"
            dense
            :label="$t('treasury.confirmBroadcast')"
            :disable="!broadcastPrep?.ok || !verification?.met"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="send"
            :label="$t('treasury.broadcast')"
            :loading="broadcasting"
            :disable="!canBroadcast"
            @click="broadcastTreasuryRequest"
          />
        </div>
        <p v-if="broadcastError" class="treasury-error" role="alert">{{ broadcastError }}</p>
        <p v-if="broadcastResult" class="treasury-notice" role="status">{{ broadcastResult }}</p>
      </section>

      <section class="treasury-card" aria-labelledby="treasury-saved-title">
        <div class="treasury-card__head">
          <div>
            <div class="treasury-card__eyebrow">{{ $t('treasury.localStorageEyebrow') }}</div>
            <h2 id="treasury-saved-title" class="treasury-card__title">{{ $t('treasury.savedTitle') }}</h2>
            <p class="treasury-hint">
              {{ $t('treasury.savedHint', { max: maxSavedRequests }) }}
            </p>
          </div>
          <q-badge class="treasury-badge">{{ savedRequests.length }} / {{ maxSavedRequests }}</q-badge>
        </div>

        <p v-if="!savedRequests.length" class="treasury-hint">{{ $t('treasury.savedEmpty') }}</p>
        <div v-else class="treasury-saved-list">
          <div v-for="(saved, index) in savedRequests" :key="saved.id" class="treasury-saved-row">
            <div>
              <strong>{{ saved.title }}</strong>
              <span>@{{ saved.account }} · {{ saved.keyType }} · {{ $t('treasury.savedSignatures', { count: saved.signatures?.length || 0, expires: formatTime(saved.expiresAt) }) }}</span>
            </div>
            <div class="treasury-actions">
              <q-btn flat dense no-caps color="primary" :label="$t('treasury.open')" @click="openSaved(saved)" />
              <q-btn flat dense no-caps color="negative" :label="$t('common.remove')" @click="removeSaved(index)" />
            </div>
          </div>
        </div>
      </section>
    </div>
  </q-page>
</template>

<script>
import { copyToClipboard, exportFile } from 'quasar'
import { formatDate, t } from 'src/i18n'
import { apiBroadcastTransaction, apiGetAccounts, apiGetGlobalProps, apiGetTransaction } from 'src/services/api'
import { validateAccountName } from 'src/services/hive/hiveNames'
import { guardDirectSigning } from 'src/services/security/signingGate'
import {
  authorityReachability,
  authorityStillMatches,
  createTreasuryTransactionRequest,
  decodeTreasuryRequest,
  encodeTreasuryRequest,
  prepareTreasuryBroadcast,
  signTreasuryRequest,
  snapshotAuthority,
  validateTreasuryRequestShape,
  verifyTreasuryRequest
} from 'src/services/wallet/treasuryDesk'

export const TREASURY_SAVED_REQUESTS_KEY = 'banksia.treasury.requests.v1'
const MAX_SAVED_REQUESTS = 10
const MAX_SAVED_STORAGE_BYTES = 256 * 1024
const MAX_ACCOUNT_AUTHORITY_DEPTH = 4

function delegatedAuthorityError (failures) {
  const first = Array.isArray(failures) ? failures[0] : null
  if (!first) return ''
  return t('treasury.delegatedFetchError', {
    account: first.account,
    detail: first.message ? ': ' + first.message : '.'
  })
}

function authorityFromAccount (account, keyType) {
  if (!account || typeof account !== 'object') return null
  return account[keyType] || account.active || account.owner || account.posting || null
}

const KEY_TYPE_OPTIONS = [
  { labelKey: 'treasury.keyTypeActive', value: 'active' },
  { labelKey: 'treasury.keyTypePosting', value: 'posting' },
  { labelKey: 'treasury.keyTypeOwner', value: 'owner' }
]

const EXPIRY_OPTIONS = [
  { labelKey: 'treasury.expiry10Minutes', value: 10 * 60 * 1000 },
  { labelKey: 'treasury.expiry30Minutes', value: 30 * 60 * 1000 },
  { labelKey: 'treasury.expiry1Hour', value: 60 * 60 * 1000 },
  { labelKey: 'treasury.expiry4Hours', value: 4 * 60 * 60 * 1000 },
  { labelKey: 'treasury.expiry24Hours', value: 24 * 60 * 60 * 1000 }
]

const OPERATION_MODE_OPTIONS = [
  { labelKey: 'treasury.transferBuilder', value: 'transfer' },
  { labelKey: 'treasury.operationsJson', value: 'json' }
]

function normalizeAccountInput (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function cloneRequest (request) {
  return JSON.parse(JSON.stringify(request))
}

async function lookupChainTransaction (txId) {
  try {
    return await apiGetTransaction(txId)
  } catch {
    return null
  }
}

export default {
  name: 'TreasuryPage',
  data () {
    return {
      maxSavedRequests: MAX_SAVED_REQUESTS,
      form: {
        account: '',
        title: '',
        description: '',
        keyType: 'active',
        expiryMs: 30 * 60 * 1000,
        operationMode: 'transfer',
        to: '',
        amount: '',
        asset: 'HIVE',
        memo: '',
        operationsJson: ''
      },
      creating: false,
      createError: '',
      authorityPreview: null,
      activeRequest: null,
      verification: null,
      verifying: false,
      packetCode: '',
      importError: '',
      sign: {
        account: '',
        keyType: 'active',
        privateKey: ''
      },
      showPrivateKey: false,
      signing: false,
      signError: '',
      signNotice: '',
      freshAccount: null,
      checkingFresh: false,
      freshError: '',
      broadcastPrep: null,
      broadcastConfirmed: false,
      broadcasting: false,
      broadcastError: '',
      broadcastResult: '',
      savedRequests: []
    }
  },
  computed: {
    keyTypeOptions () {
      return KEY_TYPE_OPTIONS.map(option => ({ label: t(option.labelKey), value: option.value }))
    },
    expiryOptions () {
      return EXPIRY_OPTIONS.map(option => ({ label: t(option.labelKey), value: option.value }))
    },
    operationModeOptions () {
      return OPERATION_MODE_OPTIONS.map(option => ({ label: t(option.labelKey), value: option.value }))
    },
    portableCode () {
      if (!this.activeRequest) return ''
      try {
        return encodeTreasuryRequest(this.activeRequest)
      } catch {
        return ''
      }
    },
    operationsPreview () {
      if (!this.activeRequest) return '[]'
      return JSON.stringify(this.activeRequest.operations, null, 2)
    },
    verificationRatio () {
      const threshold = Number(this.verification?.threshold) || 0
      const weight = Number(this.verification?.weight) || 0
      if (!threshold) return 0
      return Math.max(0, Math.min(1, weight / threshold))
    },
    canBroadcast () {
      if (!this.activeRequest || !this.verification?.met || !this.broadcastPrep?.ok) return false
      if (this.broadcastPrep.requestDigest !== this.activeRequest.digest) return false
      if (this.broadcastPrep.requestId !== this.activeRequest.id) return false
      return Boolean(this.broadcastConfirmed) && !this.broadcasting
    }
  },
  created () {
    this.loadSavedRequests()
  },
  methods: {
    formatTime (value) {
      const date = new Date(Number(value))
      return Number.isFinite(date.getTime()) ? formatDate(date) : '—'
    },
    loadSavedRequests () {
      if (typeof localStorage === 'undefined') return
      let raw
      try {
        raw = localStorage.getItem(TREASURY_SAVED_REQUESTS_KEY)
      } catch {
        return
      }
      if (!raw) return
      let parsed
      try {
        parsed = JSON.parse(raw)
      } catch {
        return
      }
      if (!Array.isArray(parsed)) return
      const valid = []
      for (const entry of parsed.slice(0, MAX_SAVED_REQUESTS)) {
        try {
          valid.push(validateTreasuryRequestShape(entry, { requireDigest: true }))
        } catch {
          // Ignore stale or corrupted saved entries rather than failing the page.
        }
      }
      this.savedRequests = valid
    },
    persistSavedRequests (list) {
      const bounded = list.slice(0, MAX_SAVED_REQUESTS)
      while (bounded.length > 1 && JSON.stringify(bounded).length > MAX_SAVED_STORAGE_BYTES) bounded.pop()
      this.savedRequests = bounded
      if (typeof localStorage === 'undefined') return
      try {
        if (bounded.length) localStorage.setItem(TREASURY_SAVED_REQUESTS_KEY, JSON.stringify(bounded))
        else localStorage.removeItem(TREASURY_SAVED_REQUESTS_KEY)
      } catch {
        // Storage may be unavailable or full; the in-memory list still works.
      }
    },
    saveActiveRequest () {
      if (!this.activeRequest) return
      const saved = cloneRequest(this.activeRequest)
      const rest = this.savedRequests.filter(entry => entry.id !== saved.id)
      this.persistSavedRequests([saved, ...rest])
    },
    openSaved (saved) {
      try {
        const request = validateTreasuryRequestShape(saved, { requireDigest: true })
        this.activeRequest = request
        this.packetCode = encodeTreasuryRequest(request)
        this.sign.account = request.account
        this.sign.keyType = request.keyType
        this.sign.privateKey = ''
        this.resetBroadcast()
        this.refreshVerification()
      } catch (error) {
        this.importError = error?.message || t('treasury.savedInvalid')
      }
    },
    removeSaved (index) {
      const next = this.savedRequests.slice()
      next.splice(index, 1)
      this.persistSavedRequests(next)
    },
    resetBroadcast () {
      this.freshAccount = null
      this.freshError = ''
      this.broadcastPrep = null
      this.broadcastConfirmed = false
      this.broadcastError = ''
      this.broadcastResult = ''
    },
    buildOperations () {
      if (this.form.operationMode === 'json') {
        const raw = String(this.form.operationsJson || '').trim()
        if (!raw) throw new Error(t('treasury.errorPasteOperation'))
        let parsed
        try {
          parsed = JSON.parse(raw)
        } catch {
          throw new Error(t('treasury.errorInvalidJson'))
        }
        if (Array.isArray(parsed) && typeof parsed[0] === 'string' && parsed.length === 2 && parsed[1] && typeof parsed[1] === 'object' && !Array.isArray(parsed[1])) {
          return [parsed]
        }
        if (!Array.isArray(parsed)) throw new Error(t('treasury.errorJsonArray'))
        return parsed
      }

      const account = normalizeAccountInput(this.form.account)
      const accountError = validateAccountName(account)
      if (accountError) throw new Error(t('treasury.errorMultisigAccount', { error: accountError }))
      const to = normalizeAccountInput(this.form.to)
      const toError = validateAccountName(to)
      if (toError) throw new Error(t('treasury.errorRecipientAccount', { error: toError }))
      const amountText = String(this.form.amount || '').trim().split(/\s+/)[0]
      const amountNumber = Number(amountText)
      if (!amountText || !/^\d+(\.\d{1,3})?$/.test(amountText) || !Number.isFinite(amountNumber) || amountNumber <= 0) {
        throw new Error(t('treasury.errorAmount'))
      }
      const asset = this.form.asset === 'HBD' ? 'HBD' : 'HIVE'
      return [['transfer', {
        from: account,
        to,
        amount: amountNumber.toFixed(3) + ' ' + asset,
        memo: String(this.form.memo || '')
      }]]
    },
    async fetchFreshAccount (account) {
      const accounts = await apiGetAccounts([account])
      const fresh = Array.isArray(accounts) ? accounts[0] : accounts
      if (!fresh) throw new Error(t('treasury.errorAccountNotFound', { account }))
      return fresh
    },
    async fetchDelegatedAccountAuthorities (rootAccount, rootAuthority, keyType) {
      const accountAuthorities = new Map()
      const failures = []
      const visited = new Set()
      const visit = async (authority, depth, stack) => {
        if (!authority || depth >= MAX_ACCOUNT_AUTHORITY_DEPTH) return
        const rows = Array.isArray(authority.account_auths) ? authority.account_auths : []
        for (const row of rows) {
          if (!Array.isArray(row)) continue
          const delegated = String(row[0] || '').trim().toLowerCase()
          if (!delegated || stack.has(delegated) || visited.has(delegated)) continue
          visited.add(delegated)
          try {
            const account = await this.fetchFreshAccount(delegated)
            const childAuthority = authorityFromAccount(account, keyType)
            if (!childAuthority) throw new Error(t('treasury.errorNoAuthority', { account: delegated, keyType }))
            accountAuthorities.set(delegated, childAuthority)
            const nextStack = new Set(stack)
            nextStack.add(delegated)
            await visit(childAuthority, depth + 1, nextStack)
          } catch (error) {
            failures.push({ account: delegated, message: error?.message || t('treasury.errorFetchAccount', { account: delegated }) })
          }
        }
      }
      await visit(rootAuthority, 0, new Set([rootAccount]))
      return { accountAuthorities, failures }
    },
    async createRequest () {
      this.creating = true
      this.createError = ''
      this.authorityPreview = null
      this.resetBroadcast()
      try {
        const account = normalizeAccountInput(this.form.account)
        const accountError = validateAccountName(account)
        if (accountError) throw new Error(t('treasury.errorMultisigAccount', { error: accountError }))
        const permission = String(this.form.keyType || '').toLowerCase()
        if (!KEY_TYPE_OPTIONS.some(option => option.value === permission)) throw new Error(t('treasury.errorChooseAuthority'))
        const operations = this.buildOperations()
        const [fresh, globalProps] = await Promise.all([
          this.fetchFreshAccount(account),
          apiGetGlobalProps()
        ])
        const authority = fresh?.[permission]
        if (!authority) throw new Error(t('treasury.errorNoAuthority', { account, keyType: permission }))
        const snapshot = snapshotAuthority(authority, account)
        const graph = await this.fetchDelegatedAccountAuthorities(account, authority, permission)
        const reach = authorityReachability(authority, {
          accountAuthorities: graph.accountAuthorities,
          keyType: permission
        })
        const fetchErrors = graph.failures.map(item => t('treasury.delegatedFetchError', {
          account: item.account,
          detail: item.message ? ': ' + item.message : '.'
        }))
        const satisfied = reach.satisfied && graph.failures.length === 0
        this.authorityPreview = {
          account,
          permission,
          authority: snapshot,
          threshold: reach.threshold,
          totalWeight: reach.totalWeight,
          satisfied,
          margin: reach.margin,
          keyCount: reach.keyCount,
          accountCount: reach.accountCount,
          unresolvedAccounts: reach.unresolvedAccounts,
          fetchErrors
        }
        if (graph.failures.length) {
          throw new Error(delegatedAuthorityError(graph.failures))
        }
        if (!satisfied) {
          throw new Error(t('treasury.errorThresholdUnreachable', { permission }))
        }
        const now = Date.now()
        const request = await createTreasuryTransactionRequest({
          account,
          title: this.form.title,
          description: this.form.description,
          operations,
          keyType: permission,
          authority,
          globalProps,
          expirationMs: Number(this.form.expiryMs),
          now,
          createdAt: now,
          currentAccount: fresh
        })
        this.activeRequest = request
        this.freshAccount = fresh
        this.packetCode = encodeTreasuryRequest(request)
        this.sign.account = account
        this.sign.keyType = permission
        this.sign.privateKey = ''
        this.signError = ''
        this.signNotice = ''
        this.saveActiveRequest()
        await this.refreshVerification()
        this.$q?.notify?.({ type: 'positive', message: t('treasury.notifyCreated') })
      } catch (error) {
        this.createError = error?.message || t('treasury.errorCreate')
      } finally {
        this.creating = false
      }
    },
    async importPacket () {
      this.importError = ''
      this.signNotice = ''
      this.verifying = true
      try {
        if (!String(this.packetCode || '').trim()) throw new Error(t('treasury.errorPastePacket'))
        const decoded = decodeTreasuryRequest(this.packetCode, { now: Date.now() })
        this.activeRequest = decoded
        this.packetCode = encodeTreasuryRequest(decoded)
        this.sign.account = decoded.account
        this.sign.keyType = decoded.keyType
        this.sign.privateKey = ''
        this.resetBroadcast()
        this.saveActiveRequest()
        await this.refreshVerification()
        this.$q?.notify?.({ type: 'positive', message: t('treasury.notifyImported') })
      } catch (error) {
        this.importError = error?.message || t('treasury.errorImport')
      } finally {
        this.verifying = false
      }
    },
    async signRequest () {
      this.signError = ''
      this.signNotice = ''
      this.signing = true
      try {
        if (!String(this.sign.privateKey || '').trim()) throw new Error(t('treasury.errorPastePrivateKey'))
        let request
        if (String(this.packetCode || '').trim()) request = decodeTreasuryRequest(this.packetCode, { now: Date.now() })
        else if (this.activeRequest) request = this.activeRequest
        else throw new Error(t('treasury.errorNeedPacket'))
        const signed = await signTreasuryRequest({
          request,
          account: this.sign.account || request.account,
          keyType: this.sign.keyType || request.keyType,
          privateKey: this.sign.privateKey
        })
        this.activeRequest = signed
        this.packetCode = encodeTreasuryRequest(signed)
        this.resetBroadcast()
        this.saveActiveRequest()
        await this.refreshVerification()
        this.signNotice = t('treasury.noticeSignatureAdded', { account: this.sign.account || signed.account })
        this.$q?.notify?.({ type: 'positive', message: t('treasury.notifyPartialSigned') })
      } catch (error) {
        this.signError = error?.message || t('treasury.errorSign')
      } finally {
        this.sign.privateKey = ''
        this.showPrivateKey = false
        this.signing = false
      }
    },
    async refreshVerification () {
      if (!this.activeRequest) {
        this.verification = null
        return null
      }
      const requestId = this.activeRequest.id
      const digest = this.activeRequest.digest
      this.verifying = true
      try {
        const graph = await this.fetchDelegatedAccountAuthorities(
          this.activeRequest.account,
          this.activeRequest.authoritySnapshot,
          this.activeRequest.keyType
        )
        let result = await verifyTreasuryRequest(this.activeRequest, {
          now: Date.now(),
          accountAuthorities: graph.accountAuthorities
        })
        if (graph.failures.length) {
          const failureErrors = graph.failures.map(item => t('treasury.delegatedFetchError', {
            account: item.account,
            detail: item.message ? ': ' + item.message : '.'
          }))
          result = {
            ...result,
            valid: false,
            met: false,
            unresolvedAccounts: [...new Set([
              ...(result.unresolvedAccounts || []),
              ...graph.failures.map(item => item.account)
            ])],
            errors: [...new Set([...(result.errors || []), ...failureErrors])]
          }
        }
        if (this.activeRequest?.id === requestId && this.activeRequest?.digest === digest) {
          this.verification = result
        }
        return result
      } catch (error) {
        if (this.activeRequest?.id === requestId) {
          this.verification = {
            valid: false,
            errors: [error?.message || t('treasury.errorVerify')],
            weight: 0,
            threshold: this.activeRequest.threshold,
            met: false,
            signers: [],
            missingWeight: this.activeRequest.threshold,
            unresolvedAccounts: [],
            expired: false
          }
        }
        return this.verification
      } finally {
        this.verifying = false
      }
    },
    async checkFreshAuthority () {
      this.checkingFresh = true
      this.freshError = ''
      this.resetBroadcast()
      try {
        if (!this.activeRequest) throw new Error(t('treasury.errorNoRequest'))
        if (!this.verification?.met) throw new Error(t('treasury.errorCollectSignatures'))
        const fresh = await this.fetchFreshAccount(this.activeRequest.account)
        const freshAuthority = authorityFromAccount(fresh, this.activeRequest.keyType)
        const graph = await this.fetchDelegatedAccountAuthorities(
          this.activeRequest.account,
          freshAuthority,
          this.activeRequest.keyType
        )
        const prep = await prepareTreasuryBroadcast({
          request: this.activeRequest,
          freshAccount: fresh,
          now: Date.now(),
          accountAuthorities: graph.accountAuthorities
        })
        const matches = authorityStillMatches(this.activeRequest, fresh)
        const errors = [...(prep.errors || [])]
        if (!matches) {
          errors.push(t('treasury.errorAuthorityChanged'))
        }
        if (graph.failures.length) {
          errors.push(delegatedAuthorityError(graph.failures))
        }
        this.freshAccount = fresh
        this.broadcastPrep = {
          ...prep,
          ok: matches && graph.failures.length === 0 && prep.ok,
          errors: [...new Set(errors)],
          requestId: this.activeRequest.id,
          requestDigest: this.activeRequest.digest
        }
        return this.broadcastPrep
      } catch (error) {
        this.freshError = error?.message || t('treasury.errorFreshCheck')
        return null
      } finally {
        this.checkingFresh = false
      }
    },
    async broadcastTreasuryRequest () {
      this.broadcastError = ''
      this.broadcastResult = ''
      if (!this.activeRequest) {
        this.broadcastError = t('treasury.errorNoRequest')
        return null
      }
      if (!this.broadcastConfirmed) {
        this.broadcastError = t('treasury.errorConfirmBroadcast')
        return null
      }
      if (!this.canBroadcast) {
        this.broadcastError = t('treasury.errorVerifyBeforeBroadcast')
        return null
      }
      this.broadcasting = true
      try {
        const request = this.activeRequest
        const fresh = await this.fetchFreshAccount(request.account)
        const freshAuthority = authorityFromAccount(fresh, request.keyType)
        const graph = await this.fetchDelegatedAccountAuthorities(
          request.account,
          freshAuthority,
          request.keyType
        )
        const prep = await prepareTreasuryBroadcast({
          request,
          freshAccount: fresh,
          now: Date.now(),
          accountAuthorities: graph.accountAuthorities
        })
        const errors = [...(prep.errors || [])]
        if (graph.failures.length) errors.push(delegatedAuthorityError(graph.failures))
        const blockedPrep = {
          ...prep,
          ok: prep.ok && graph.failures.length === 0,
          errors: [...new Set(errors)]
        }
        this.freshAccount = fresh
        this.broadcastPrep = {
          ...blockedPrep,
          requestId: request.id,
          requestDigest: request.digest
        }
        if (!blockedPrep.ok) throw new Error(blockedPrep.errors[0] || t('treasury.errorNotReadyBroadcast'))
        if (!prep.transaction || !prep.txId) {
          throw new Error(t('treasury.errorNoSignedTx'))
        }

        const gate = await guardDirectSigning(this, {
          account: request.account,
          keyType: request.keyType,
          operations: request.operations
        })
        if (!gate.ok) {
          this.broadcastError = gate.error || t('treasury.errorGuardBlocked')
          return null
        }

        let broadcastResponse
        try {
          broadcastResponse = await apiBroadcastTransaction(prep.transaction)
        } catch (error) {
          const landed = await lookupChainTransaction(prep.txId)
          if (landed) {
            this.broadcastConfirmed = false
            this.broadcastResult = t('treasury.resultAlreadyOnChain', { txId: prep.txId })
            this.$q?.notify?.({ type: 'positive', message: t('treasury.notifyAlreadyOnChain') })
            return this.broadcastResult
          }
          throw error
        }

        const returnedId = typeof broadcastResponse === 'string'
          ? broadcastResponse
          : (broadcastResponse?.id || broadcastResponse?.tx_id || '')
        const txId = String(returnedId || prep.txId || '').trim().toLowerCase()
        const resultConfirmed = Boolean(String(returnedId || '').trim())
          || broadcastResponse === true
          || Boolean(broadcastResponse && typeof broadcastResponse === 'object' && Object.keys(broadcastResponse).length > 0)
        const onChain = txId ? await lookupChainTransaction(txId) : null
        if (!resultConfirmed && !onChain) {
          throw new Error(t('treasury.errorNotConfirmed'))
        }
        this.broadcastConfirmed = false
        this.broadcastResult = t('treasury.resultBroadcast', { txId })
        this.$q?.notify?.({ type: 'positive', message: t('treasury.notifyBroadcast') })
        return this.broadcastResult
      } catch (error) {
        this.broadcastError = error?.message || t('treasury.errorBroadcastUnavailable')
        return null
      } finally {
        this.broadcasting = false
      }
    },
    async copyCode () {
      if (!this.portableCode) return
      try {
        await copyToClipboard(this.portableCode)
        this.$q?.notify?.({ type: 'positive', message: t('treasury.notifyCodeCopied') })
      } catch {
        this.$q?.notify?.({ type: 'negative', message: t('treasury.notifyCopyFailed') })
      }
    },
    downloadCode () {
      if (!this.activeRequest || !this.portableCode) return
      const filename = 'treasury-' + String(this.activeRequest.id).slice(0, 8) + '.hive-treasury.txt'
      const status = exportFile(filename, this.portableCode, 'text/plain')
      if (status !== true) {
        this.$q?.notify?.({ type: 'negative', message: t('treasury.notifyDownloadFailed') })
        return
      }
      this.$q?.notify?.({ type: 'positive', message: t('treasury.notifyDownloaded') })
    }
  }
}
</script>

<style scoped>
.treasury-page {
  min-height: 100%;
}

.treasury-shell {
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-7);
  display: grid;
  gap: var(--space-4);
}

.treasury-head {
  display: grid;
  gap: 0.45rem;
}

.treasury-eyebrow,
.treasury-card__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.treasury-title {
  margin: 0;
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.02em;
}

.treasury-lede {
  max-width: 760px;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.treasury-warning {
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md, 12px);
  background: var(--c-surface-2);
  color: var(--c-text);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.treasury-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
  align-items: start;
}

.treasury-card {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md, 12px);
  background: var(--c-surface-1);
}

.treasury-card__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-3);
}

.treasury-card__title {
  margin: 0.15rem 0 0;
  font-size: var(--fs-lg);
  font-weight: 600;
  line-height: 1.25;
}

.treasury-badge {
  background: color-mix(in srgb, var(--c-primary) 20%, transparent);
  color: var(--c-primary-soft);
}

.treasury-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.treasury-form-grid--three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.treasury-subhead {
  font-size: var(--fs-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--c-text-subtle);
}

.treasury-hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.treasury-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.treasury-error {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-negative);
  border-radius: var(--radius-sm, 8px);
  color: var(--c-negative);
  background: var(--c-surface-2);
  font-size: var(--fs-sm);
  line-height: 1.45;
}

.treasury-notice {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-positive);
  border-radius: var(--radius-sm, 8px);
  color: var(--c-positive);
  background: var(--c-surface-2);
  font-size: var(--fs-sm);
  line-height: 1.45;
}

.treasury-warning-line {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-sm);
  line-height: 1.45;
}

.treasury-error-list {
  margin: 0;
  padding-left: 1.2rem;
  color: var(--c-negative);
  font-size: var(--fs-sm);
  line-height: 1.45;
}

.treasury-preflight {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm, 8px);
  background: var(--c-surface-2);
}

.treasury-preflight__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  font-size: var(--fs-sm);
}

.treasury-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: var(--space-2);
}

.treasury-metrics > div {
  display: grid;
  gap: 0.15rem;
  padding: var(--space-2);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm, 8px);
  background: var(--c-surface-1);
}

.treasury-metrics span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.treasury-metrics strong {
  font-size: var(--fs-sm);
  color: var(--c-text-strong);
}

.treasury-sign-box {
  display: grid;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--c-border-subtle);
}

.treasury-metadata {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: var(--space-2);
}

.treasury-metadata > div {
  display: grid;
  gap: 0.2rem;
  min-width: 0;
}

.treasury-metadata span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.treasury-metadata code,
.treasury-digest code {
  overflow-wrap: anywhere;
  color: var(--c-code-text);
  background: var(--c-code-bg);
  border-radius: var(--radius-sm, 8px);
  padding: 0.15rem 0.35rem;
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
}

.treasury-digest {
  display: grid;
  gap: 0.25rem;
}

.treasury-digest span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.treasury-two-col {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.treasury-code {
  margin: 0;
  padding: var(--space-3);
  max-height: 260px;
  overflow: auto;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm, 8px);
  background: var(--c-code-bg);
  color: var(--c-code-text);
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.treasury-description {
  margin: var(--space-2) 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
  white-space: pre-wrap;
}

.treasury-progress {
  width: 100%;
}

.treasury-signers {
  display: grid;
  gap: var(--space-2);
}

.treasury-signer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm, 8px);
  background: var(--c-surface-2);
}

.treasury-signer > div:first-child {
  display: grid;
  gap: 0.2rem;
  min-width: 0;
}

.treasury-signer code {
  overflow-wrap: anywhere;
  color: var(--c-text-subtle);
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
}

.treasury-signer__weight {
  display: flex;
  gap: 0.35rem;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.treasury-broadcast-confirm {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding-top: var(--space-2);
  border-top: 1px solid var(--c-border-subtle);
}

.treasury-saved-list {
  display: grid;
  gap: var(--space-2);
}

.treasury-saved-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm, 8px);
  background: var(--c-surface-2);
}

.treasury-saved-row > div:first-child {
  display: grid;
  gap: 0.2rem;
}

.treasury-saved-row span {
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

:deep(.treasury-mono-input) {
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
}

@media (max-width: 899px) {
  .treasury-grid,
  .treasury-two-col {
    grid-template-columns: 1fr;
  }

  .treasury-form-grid--three {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 599px) {
  .treasury-shell {
    padding: var(--space-4) var(--space-3) var(--space-6);
  }

  .treasury-form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
