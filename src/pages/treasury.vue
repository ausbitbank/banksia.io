<template>
  <q-page class="treasury-page">
    <div class="treasury-shell">
      <header class="treasury-head">
        <div class="treasury-eyebrow">Multisig workspace</div>
        <h1 class="treasury-title">Treasury Desk</h1>
        <p class="treasury-lede">
          Draft a multisig proposal, collect portable signatures from each cosigner, verify the
          exact weight against the on-chain authority, and only then prepare a broadcast.
          Requests stay in this browser unless you copy or download the portable code.
        </p>
      </header>

      <q-banner class="treasury-warning" role="note">
        <template #avatar>
          <q-icon name="warning" color="warning" aria-hidden="true" />
        </template>
        <strong>Key custody matters.</strong>
        Never paste a private key on an untrusted device, website, chat or QR code. Threshold
        security only holds when each cosigner keeps their own key separate. The private key
        field below is used in memory to sign one digest and is cleared immediately; Banksia
        never writes it to storage, the packet or the browser console.
      </q-banner>

      <div class="treasury-grid">
        <section class="treasury-card" aria-labelledby="treasury-create-title">
          <div class="treasury-card__head">
            <div>
              <div class="treasury-card__eyebrow">Step 1</div>
              <h2 id="treasury-create-title" class="treasury-card__title">Create a request</h2>
            </div>
            <q-badge class="treasury-badge" label="Local-first" />
          </div>

          <div class="treasury-form-grid">
            <q-input v-model.trim="form.account" dense outlined label="Multisig account" placeholder="alice" />
            <q-input v-model.trim="form.title" dense outlined maxlength="120" label="Title" placeholder="Pay contributor invoice" />
          </div>
          <q-input
            v-model="form.description"
            type="textarea"
            autogrow
            outlined
            dense
            maxlength="4000"
            label="Description / reason"
            placeholder="What this request does and why cosigners should approve it."
          />

          <div class="treasury-form-grid treasury-form-grid--three">
            <q-select
              v-model="form.keyType"
              :options="keyTypeOptions"
              emit-value
              map-options
              dense
              outlined
              label="Authority"
            />
            <q-select
              v-model.number="form.expiryMs"
              :options="expiryOptions"
              emit-value
              map-options
              dense
              outlined
              label="Expires after"
            />
            <q-select
              v-model="form.operationMode"
              :options="operationModeOptions"
              emit-value
              map-options
              dense
              outlined
              label="Operation builder"
            />
          </div>

          <template v-if="form.operationMode === 'transfer'">
            <div class="treasury-subhead">Transfer builder</div>
            <p class="treasury-hint">From @{{ form.account || 'multisig account' }}. Amounts use Hive three-decimal precision.</p>
            <div class="treasury-form-grid treasury-form-grid--three">
              <q-input v-model.trim="form.to" dense outlined label="Recipient account" placeholder="bob" />
              <q-input v-model.trim="form.amount" dense outlined label="Amount" placeholder="1.000" />
              <q-select v-model="form.asset" :options="['HIVE', 'HBD']" dense outlined label="Asset" />
            </div>
            <q-input v-model="form.memo" dense outlined label="Memo" placeholder="Invoice 1042" />
          </template>
          <template v-else>
            <div class="treasury-subhead">Operations JSON</div>
            <q-input
              v-model="form.operationsJson"
              type="textarea"
              outlined
              dense
              autogrow
              input-class="treasury-mono-input"
              label="Batch of [operation, body] pairs"
              placeholder='[["transfer", {"from":"alice","to":"bob","amount":"1.000 HIVE","memo":"Invoice 1042"}]]'
            />
          </template>

          <div class="treasury-actions">
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="receipt_long"
              label="Create request"
              :loading="creating"
              @click="createRequest"
            />
            <span class="treasury-hint">Authority is read fresh from chain and snapshotted into the digest.</span>
          </div>

          <p v-if="createError" class="treasury-error" role="alert">{{ createError }}</p>

          <div v-if="authorityPreview" class="treasury-preflight" role="status">
            <div class="treasury-preflight__head">
              <strong>Preflight · @{{ authorityPreview.account }} {{ authorityPreview.permission }}</strong>
              <q-badge :color="authorityPreview.satisfied ? 'positive' : 'negative'">
                {{ authorityPreview.satisfied ? 'Threshold reachable' : 'Threshold unmet' }}
              </q-badge>
            </div>
            <div class="treasury-metrics">
              <div><span>Threshold</span><strong>{{ authorityPreview.threshold }}</strong></div>
              <div><span>Total weight</span><strong>{{ authorityPreview.totalWeight }}</strong></div>
              <div><span>Key members</span><strong>{{ authorityPreview.keyCount }}</strong></div>
              <div><span>Account members</span><strong>{{ authorityPreview.accountCount }}</strong></div>
              <div><span>Margin</span><strong>{{ authorityPreview.margin }}</strong></div>
            </div>
            <p v-if="authorityPreview.accountCount" class="treasury-hint">
              Account authorities cannot be proven by key signatures alone; their weight is only counted when
              that account's own authority is supplied and satisfied.
            </p>
            <p v-if="authorityPreview.unresolvedAccounts?.length" class="treasury-warning-line" role="status">
              Unresolved account authority: {{ authorityPreview.unresolvedAccounts.map(name => '@' + name).join(', ') }}.
            </p>
            <p v-if="authorityPreview.fetchErrors?.length" class="treasury-error" role="alert">
              {{ authorityPreview.fetchErrors.join(' ') }}
            </p>
          </div>
        </section>

        <section class="treasury-card" aria-labelledby="treasury-sign-title">
          <div class="treasury-card__head">
            <div>
              <div class="treasury-card__eyebrow">Step 2</div>
              <h2 id="treasury-sign-title" class="treasury-card__title">Import &amp; co-sign</h2>
            </div>
            <q-badge class="treasury-badge" label="HIVE-TREASURY-1" />
          </div>

          <p class="treasury-hint">
            Paste a portable treasury code, import it to review its exact digest, then add one partial signature
            at a time. Exported packets are plain text and can travel by file, message or QR.
          </p>

          <q-input
            v-model="packetCode"
            type="textarea"
            outlined
            dense
            autogrow
            input-class="treasury-mono-input"
            label="Portable treasury packet"
            placeholder="HIVE-TREASURY-1..."
          />
          <div class="treasury-actions">
            <q-btn
              outline
              no-caps
              color="primary"
              icon="input"
              label="Import packet"
              :loading="verifying"
              @click="importPacket"
            />
            <q-btn
              flat
              no-caps
              color="primary"
              icon="content_copy"
              label="Copy my packet"
              :disable="!portableCode"
              @click="copyCode"
            />
          </div>
          <p v-if="importError" class="treasury-error" role="alert">{{ importError }}</p>

          <div class="treasury-sign-box">
            <div class="treasury-subhead">Add a signature</div>
            <div class="treasury-form-grid">
              <q-input v-model.trim="sign.account" dense outlined label="Signer account" placeholder="alice or cosigner" />
              <q-select
                v-model="sign.keyType"
                :options="keyTypeOptions"
                emit-value
                map-options
                dense
                outlined
                label="Signing authority"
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
              label="Private key (WIF, memory only)"
              placeholder="Never leave this key on a shared device"
            />
            <div class="treasury-actions">
              <q-toggle v-model="showPrivateKey" dense label="Show key" />
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="draw"
                label="Sign exact digest"
                :loading="signing"
                :disable="!packetCode && !activeRequest"
                @click="signRequest"
              />
            </div>
            <p class="treasury-hint">
              The key is only used in memory to sign the canonical request digest and is cleared from the form
              after the attempt, whether it succeeds or fails.
            </p>
            <p v-if="signError" class="treasury-error" role="alert">{{ signError }}</p>
            <p v-if="signNotice" class="treasury-notice" role="status">{{ signNotice }}</p>
          </div>
        </section>
      </div>

      <section v-if="activeRequest" class="treasury-card" aria-labelledby="treasury-active-title">
        <div class="treasury-card__head">
          <div>
            <div class="treasury-card__eyebrow">Active request</div>
            <h2 id="treasury-active-title" class="treasury-card__title">{{ activeRequest.title }}</h2>
            <p class="treasury-hint">
              @{{ activeRequest.account }} · {{ activeRequest.keyType }} authority · expires {{ formatTime(activeRequest.expiresAt) }}
            </p>
          </div>
          <q-badge class="treasury-badge">v{{ activeRequest.version }}</q-badge>
        </div>

        <div class="treasury-metadata">
          <div><span>Request id</span><code>{{ activeRequest.id }}</code></div>
          <div><span>Threshold</span><strong>{{ activeRequest.threshold }}</strong></div>
          <div><span>Created</span><span>{{ formatTime(activeRequest.createdAt) }}</span></div>
          <div><span>Expires</span><span>{{ formatTime(activeRequest.expiresAt) }}</span></div>
        </div>

        <div class="treasury-digest">
          <span>Digest to sign</span>
          <code>{{ activeRequest.digest }}</code>
        </div>
        <div v-if="activeRequest.txId" class="treasury-digest">
          <span>Transaction id</span>
          <code>{{ activeRequest.txId }}</code>
        </div>
        <p v-else class="treasury-error" role="alert">
          This legacy request has no TAPOS transaction and cannot be broadcast. Create and sign a new transaction request.
        </p>

        <div class="treasury-two-col">
          <div>
            <div class="treasury-subhead">Exact operations</div>
            <pre class="treasury-code">{{ operationsPreview }}</pre>
            <p v-if="activeRequest.description" class="treasury-description">{{ activeRequest.description }}</p>
          </div>

          <div>
            <div class="treasury-subhead">Export portable code</div>
            <q-input
              :model-value="portableCode"
              type="textarea"
              readonly
              outlined
              dense
              :input-style="{ minHeight: '96px' }"
              input-class="treasury-mono-input"
              label="HIVE-TREASURY-1 packet"
            />
            <div class="treasury-actions">
              <q-btn
                outline
                no-caps
                color="primary"
                icon="content_copy"
                label="Copy code"
                :disable="!portableCode"
                @click="copyCode"
              />
              <q-btn
                flat
                no-caps
                color="primary"
                icon="download"
                label="Download text"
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
            <div class="treasury-card__eyebrow">Collection status</div>
            <h2 id="treasury-verify-title" class="treasury-card__title">Signature verification</h2>
          </div>
          <q-badge :color="verification?.met ? 'positive' : 'warning'">
            {{ verification ? verification.weight + ' / ' + verification.threshold : 'not checked' }}
          </q-badge>
        </div>

        <div v-if="verifying && !verification" class="treasury-hint" role="status">Verifying signatures…</div>
        <template v-else-if="verification">
          <q-linear-progress
            :value="verificationRatio"
            rounded
            size="10px"
            :color="verification.met ? 'positive' : 'primary'"
            class="treasury-progress"
          />
          <div class="treasury-metrics">
            <div><span>Current weight</span><strong>{{ verification.weight }}</strong></div>
            <div><span>Threshold</span><strong>{{ verification.threshold }}</strong></div>
            <div><span>Missing weight</span><strong>{{ verification.missingWeight }}</strong></div>
            <div><span>Valid</span><strong>{{ verification.valid ? 'Yes' : 'No' }}</strong></div>
          </div>

          <p v-if="verification.met" class="treasury-notice" role="status">Threshold met. Check the fresh on-chain authority before broadcasting.</p>
          <p v-else class="treasury-hint" role="status">
            Collect {{ verification.missingWeight }} more weight. Partial signatures stay in this portable packet.
          </p>

          <div v-if="verification.signers?.length" class="treasury-signers">
            <div v-for="signer in verification.signers" :key="signer.publicKey" class="treasury-signer">
              <div>
                <strong>@{{ signer.signer }}</strong>
                <code>{{ signer.publicKey }}</code>
              </div>
              <div class="treasury-signer__weight">
                <q-badge :color="signer.matched ? 'positive' : 'grey-7'">{{ signer.matched ? '+' + signer.weight + ' weight' : 'not in authority' }}</q-badge>
                <q-badge v-if="!signer.verified" color="negative">invalid</q-badge>
              </div>
            </div>
          </div>
          <p v-else class="treasury-hint">No signatures collected yet.</p>

          <p v-if="verification.unresolvedAccounts?.length" class="treasury-warning-line" role="status">
            Unresolved account authority: {{ verification.unresolvedAccounts.map(name => '@' + name).join(', ') }}.
            Their weight was not counted.
          </p>
          <ul v-if="verification.errors?.length" class="treasury-error-list" role="alert">
            <li v-for="(message, index) in verification.errors" :key="index">{{ message }}</li>
          </ul>
        </template>
      </section>

      <section v-if="activeRequest" class="treasury-card" aria-labelledby="treasury-broadcast-title">
        <div class="treasury-card__head">
          <div>
            <div class="treasury-card__eyebrow">Step 3</div>
            <h2 id="treasury-broadcast-title" class="treasury-card__title">Fresh authority &amp; broadcast</h2>
          </div>
          <q-badge :color="canBroadcast ? 'positive' : 'grey-7'">
            {{ canBroadcast ? 'Ready for confirmation' : 'Locked' }}
          </q-badge>
        </div>

        <p class="treasury-hint">
          Before broadcast, Banksia reloads the account from chain and compares the threshold, key authorities
          and account authorities with the snapshot that was signed. Any change blocks broadcast.
        </p>
        <div class="treasury-actions">
          <q-btn
            outline
            no-caps
            color="primary"
            icon="verified_user"
            label="Check fresh authority"
            :loading="checkingFresh"
            :disable="!verification?.met || !activeRequest.transaction"
            @click="checkFreshAuthority"
          />
        </div>
        <p v-if="freshError" class="treasury-error" role="alert">{{ freshError }}</p>

        <div v-if="broadcastPrep" class="treasury-preflight" role="status">
          <div class="treasury-preflight__head">
            <strong>Broadcast preparation</strong>
            <q-badge :color="broadcastPrep.ok ? 'positive' : 'negative'">
              {{ broadcastPrep.ok ? 'Authority matches' : 'Blocked' }}
            </q-badge>
          </div>
          <div class="treasury-metrics">
            <div><span>Signature weight</span><strong>{{ broadcastPrep.weight }}</strong></div>
            <div><span>Threshold</span><strong>{{ broadcastPrep.threshold }}</strong></div>
            <div><span>Permission</span><strong>{{ activeRequest.keyType }}</strong></div>
            <div><span>Fresh account</span><strong>{{ freshAccount?.name || activeRequest.account }}</strong></div>
          </div>
          <div v-if="broadcastPrep.txId" class="treasury-digest">
            <span>Prepared transaction id</span>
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
            label="I reviewed the fresh authority, the exact operations and the expiry, and I explicitly confirm broadcast."
            :disable="!broadcastPrep?.ok || !verification?.met"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="send"
            label="Broadcast"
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
            <div class="treasury-card__eyebrow">Local storage</div>
            <h2 id="treasury-saved-title" class="treasury-card__title">Saved requests</h2>
            <p class="treasury-hint">
              Up to {{ maxSavedRequests }} public requests are kept in this browser. No private keys are ever stored.
            </p>
          </div>
          <q-badge class="treasury-badge">{{ savedRequests.length }} / {{ maxSavedRequests }}</q-badge>
        </div>

        <p v-if="!savedRequests.length" class="treasury-hint">No saved requests yet. Create one above to keep its public packet here.</p>
        <div v-else class="treasury-saved-list">
          <div v-for="(saved, index) in savedRequests" :key="saved.id" class="treasury-saved-row">
            <div>
              <strong>{{ saved.title }}</strong>
              <span>@{{ saved.account }} · {{ saved.keyType }} · {{ saved.signatures?.length || 0 }} signature{{ (saved.signatures?.length || 0) === 1 ? '' : 's' }} · expires {{ formatTime(saved.expiresAt) }}</span>
            </div>
            <div class="treasury-actions">
              <q-btn flat dense no-caps color="primary" label="Open" @click="openSaved(saved)" />
              <q-btn flat dense no-caps color="negative" label="Remove" @click="removeSaved(index)" />
            </div>
          </div>
        </div>
      </section>
    </div>
  </q-page>
</template>

<script>
import { copyToClipboard, exportFile } from 'quasar'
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
  return 'Could not fetch delegated account authority for @' + first.account +
    (first.message ? ': ' + first.message : '.')
}

function authorityFromAccount (account, keyType) {
  if (!account || typeof account !== 'object') return null
  return account[keyType] || account.active || account.owner || account.posting || null
}

const KEY_TYPE_OPTIONS = [
  { label: 'Active', value: 'active' },
  { label: 'Posting', value: 'posting' },
  { label: 'Owner', value: 'owner' }
]

const EXPIRY_OPTIONS = [
  { label: '10 minutes', value: 10 * 60 * 1000 },
  { label: '30 minutes', value: 30 * 60 * 1000 },
  { label: '1 hour', value: 60 * 60 * 1000 },
  { label: '4 hours', value: 4 * 60 * 60 * 1000 },
  { label: '24 hours', value: 24 * 60 * 60 * 1000 }
]

const OPERATION_MODE_OPTIONS = [
  { label: 'Transfer builder', value: 'transfer' },
  { label: 'Operations JSON', value: 'json' }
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
      keyTypeOptions: KEY_TYPE_OPTIONS,
      expiryOptions: EXPIRY_OPTIONS,
      operationModeOptions: OPERATION_MODE_OPTIONS,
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
      return Number.isFinite(date.getTime()) ? date.toLocaleString() : '—'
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
        this.importError = error?.message || 'That saved request is no longer valid.'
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
        if (!raw) throw new Error('Paste at least one operation as JSON.')
        let parsed
        try {
          parsed = JSON.parse(raw)
        } catch {
          throw new Error('Operations JSON is not valid JSON.')
        }
        if (Array.isArray(parsed) && typeof parsed[0] === 'string' && parsed.length === 2 && parsed[1] && typeof parsed[1] === 'object' && !Array.isArray(parsed[1])) {
          return [parsed]
        }
        if (!Array.isArray(parsed)) throw new Error('Operations JSON must be an array of [name, body] pairs.')
        return parsed
      }

      const account = normalizeAccountInput(this.form.account)
      const accountError = validateAccountName(account)
      if (accountError) throw new Error('Multisig account: ' + accountError)
      const to = normalizeAccountInput(this.form.to)
      const toError = validateAccountName(to)
      if (toError) throw new Error('Recipient account: ' + toError)
      const amountText = String(this.form.amount || '').trim().split(/\s+/)[0]
      const amountNumber = Number(amountText)
      if (!amountText || !/^\d+(\.\d{1,3})?$/.test(amountText) || !Number.isFinite(amountNumber) || amountNumber <= 0) {
        throw new Error('Enter a positive amount with at most three decimal places.')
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
      if (!fresh) throw new Error('Account @' + account + ' was not found on chain.')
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
            if (!childAuthority) throw new Error('@' + delegated + ' has no ' + keyType + ' authority on chain.')
            accountAuthorities.set(delegated, childAuthority)
            const nextStack = new Set(stack)
            nextStack.add(delegated)
            await visit(childAuthority, depth + 1, nextStack)
          } catch (error) {
            failures.push({ account: delegated, message: error?.message || 'Could not fetch @' + delegated + '.' })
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
        if (accountError) throw new Error('Multisig account: ' + accountError)
        const permission = String(this.form.keyType || '').toLowerCase()
        if (!KEY_TYPE_OPTIONS.some(option => option.value === permission)) throw new Error('Choose an authority.')
        const operations = this.buildOperations()
        const [fresh, globalProps] = await Promise.all([
          this.fetchFreshAccount(account),
          apiGetGlobalProps()
        ])
        const authority = fresh?.[permission]
        if (!authority) throw new Error('@' + account + ' has no ' + permission + ' authority on chain.')
        const snapshot = snapshotAuthority(authority, account)
        const graph = await this.fetchDelegatedAccountAuthorities(account, authority, permission)
        const reach = authorityReachability(authority, {
          accountAuthorities: graph.accountAuthorities,
          keyType: permission
        })
        const fetchErrors = graph.failures.map(item =>
          'Could not fetch delegated account authority for @' + item.account +
          (item.message ? ': ' + item.message : '.'))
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
          throw new Error('The current ' + permission + ' authority cannot meet its own threshold.')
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
        this.$q?.notify?.({ type: 'positive', message: 'Treasury request created.' })
      } catch (error) {
        this.createError = error?.message || 'Could not create the treasury request.'
      } finally {
        this.creating = false
      }
    },
    async importPacket () {
      this.importError = ''
      this.signNotice = ''
      this.verifying = true
      try {
        if (!String(this.packetCode || '').trim()) throw new Error('Paste a portable treasury packet first.')
        const decoded = decodeTreasuryRequest(this.packetCode, { now: Date.now() })
        this.activeRequest = decoded
        this.packetCode = encodeTreasuryRequest(decoded)
        this.sign.account = decoded.account
        this.sign.keyType = decoded.keyType
        this.sign.privateKey = ''
        this.resetBroadcast()
        this.saveActiveRequest()
        await this.refreshVerification()
        this.$q?.notify?.({ type: 'positive', message: 'Treasury packet imported.' })
      } catch (error) {
        this.importError = error?.message || 'Could not import that treasury packet.'
      } finally {
        this.verifying = false
      }
    },
    async signRequest () {
      this.signError = ''
      this.signNotice = ''
      this.signing = true
      try {
        if (!String(this.sign.privateKey || '').trim()) throw new Error('Paste the private key for this signer.')
        let request
        if (String(this.packetCode || '').trim()) request = decodeTreasuryRequest(this.packetCode, { now: Date.now() })
        else if (this.activeRequest) request = this.activeRequest
        else throw new Error('Paste a portable treasury packet or create a request first.')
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
        this.signNotice = 'Signature added for @' + (this.sign.account || signed.account) + '. Copy the updated packet for the next cosigner.'
        this.$q?.notify?.({ type: 'positive', message: 'Partial signature added.' })
      } catch (error) {
        this.signError = error?.message || 'Could not sign that treasury request.'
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
          const failureErrors = graph.failures.map(item =>
            'Could not fetch delegated account authority for @' + item.account +
            (item.message ? ': ' + item.message : '.'))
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
            errors: [error?.message || 'Could not verify this request.'],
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
        if (!this.activeRequest) throw new Error('No treasury request is loaded.')
        if (!this.verification?.met) throw new Error('Collect enough signatures before checking the fresh authority.')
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
          errors.push('The account authority changed since this treasury request was created. Create and sign a new request.')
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
        this.freshError = error?.message || 'Could not check the fresh on-chain authority.'
        return null
      } finally {
        this.checkingFresh = false
      }
    },
    async broadcastTreasuryRequest () {
      this.broadcastError = ''
      this.broadcastResult = ''
      if (!this.activeRequest) {
        this.broadcastError = 'No treasury request is loaded.'
        return null
      }
      if (!this.broadcastConfirmed) {
        this.broadcastError = 'Confirm that you reviewed the fresh authority, operations and expiry before broadcast.'
        return null
      }
      if (!this.canBroadcast) {
        this.broadcastError = 'Verify the threshold and check the fresh authority before broadcasting.'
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
        if (!blockedPrep.ok) throw new Error(blockedPrep.errors[0] || 'This treasury request is not ready to broadcast.')
        if (!prep.transaction || !prep.txId) {
          throw new Error('The broadcast preparation did not produce a signed transaction.')
        }

        const gate = await guardDirectSigning(this, {
          account: request.account,
          keyType: request.keyType,
          operations: request.operations
        })
        if (!gate.ok) {
          this.broadcastError = gate.error || 'Banksia Guard did not approve this broadcast.'
          return null
        }

        let broadcastResponse
        try {
          broadcastResponse = await apiBroadcastTransaction(prep.transaction)
        } catch (error) {
          const landed = await lookupChainTransaction(prep.txId)
          if (landed) {
            this.broadcastConfirmed = false
            this.broadcastResult = 'Transaction ' + prep.txId + ' is already on chain.'
            this.$q?.notify?.({ type: 'positive', message: 'Treasury transaction is already on chain.' })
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
          throw new Error('The node returned no transaction confirmation and the transaction was not found on chain. Check the chain before trying again.')
        }
        this.broadcastConfirmed = false
        this.broadcastResult = 'Transaction broadcast as ' + txId + '.'
        this.$q?.notify?.({ type: 'positive', message: 'Treasury transaction broadcast.' })
        return this.broadcastResult
      } catch (error) {
        this.broadcastError = error?.message || 'Broadcast is not available for this request.'
        return null
      } finally {
        this.broadcasting = false
      }
    },
    async copyCode () {
      if (!this.portableCode) return
      try {
        await copyToClipboard(this.portableCode)
        this.$q?.notify?.({ type: 'positive', message: 'Portable treasury code copied.' })
      } catch {
        this.$q?.notify?.({ type: 'negative', message: 'Could not copy the portable code.' })
      }
    },
    downloadCode () {
      if (!this.activeRequest || !this.portableCode) return
      const filename = 'treasury-' + String(this.activeRequest.id).slice(0, 8) + '.hive-treasury.txt'
      const status = exportFile(filename, this.portableCode, 'text/plain')
      if (status !== true) {
        this.$q?.notify?.({ type: 'negative', message: 'The browser could not download the treasury code.' })
        return
      }
      this.$q?.notify?.({ type: 'positive', message: 'Treasury code downloaded.' })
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
