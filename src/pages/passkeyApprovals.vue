<template>
  <q-page class="approvals-page">
    <div class="approvals-shell">
      <page-header
        eyebrow="Security"
        title="Passkey approvals & grants"
        intro="Bind a reviewed transaction to a passkey-derived digest, and keep scoped signing grants as local, expiring consent records. Nothing on this page signs, queues or broadcasts a transaction."
      />

      <section class="approvals-intro" aria-labelledby="approvals-binding-title">
        <h2 id="approvals-binding-title" class="approvals-section__title">How digest binding works</h2>
        <p>
          An approval digest is SHA-256 over canonical JSON containing the account, role,
          operations, origin, issue time and nonce. Object keys are sorted and undefined values
          are dropped before hashing. Changing any operation, account, role, origin, timestamp
          or nonce changes the digest, and the sealed envelope fails closed.
        </p>
        <p>
          The digest seeds the HKDF salt that turns a passkey PRF output into an AES-GCM key,
          while the authenticated additional data binds the account, role, digest, origin,
          expiry, request id and credential id. Opening a token requires the passkey PRF output
          and matching account, role and operations.
        </p>
        <p>
          Scoped signing grants record prior consent only. <strong>Grants never auto-sign,
          auto-queue or auto-broadcast anything.</strong> Every transaction still requires
          explicit review and signing, and authority-changing operations are never covered by
          a grant.
        </p>
        <p class="approvals-note">
          Passkey integration: <code>requestApprovalAssertion</code> requests a WebAuthn
          assertion from a passkey PRF extension using a salt derived from this digest.
          Banksia does not independently verify the WebAuthn assertion signature — it treats
          the returned PRF output as the passkey secret and proves the seal by calling
          <code>openApprovalWithPrf</code>, which fails closed unless the decrypted payload
          matches the token metadata.
        </p>
        <p class="approvals-note">
          Envelope verification is structural only: it checks the token shape, digest binding,
          expected origin and expiry without the PRF output, so it cannot authenticate the
          sealed ciphertext. Use <strong>Open with passkey</strong> to prove the seal opens.
        </p>
      </section>

      <section class="approvals-section" aria-labelledby="approvals-grants-title">
        <h2 id="approvals-grants-title" class="approvals-section__title">Scoped signing grants</h2>
        <q-card flat bordered class="approvals-card">
          <q-card-section>
            <div class="approvals-grid">
              <q-input
                v-model.trim="grantForm.account"
                dense
                outlined
                label="Account"
                placeholder="alice"
                @blur="refreshGrants()"
              />
              <q-select
                v-model="grantForm.keyType"
                :options="grantKeyTypes"
                dense
                outlined
                label="Role"
                emit-value
                map-options
              />
              <q-input
                v-model.trim="grantForm.origin"
                dense
                outlined
                label="Origin"
                placeholder="https://banksia.io"
              />
              <q-input
                v-model.trim="grantForm.opsText"
                dense
                outlined
                label="Allowed ops"
                placeholder="transfer, vote"
                hint="Comma-separated Hive operation names"
              />
              <q-input
                v-model.trim="grantForm.asset"
                dense
                outlined
                label="Max amount asset"
                placeholder="HIVE"
              />
              <q-input
                v-model.trim="grantForm.amount"
                dense
                outlined
                type="number"
                min="0"
                label="Max amount"
                placeholder="10"
              />
              <q-input
                v-model.trim="grantForm.counterpartiesText"
                dense
                outlined
                label="Counterparty allowlist"
                placeholder="bob, carol"
                hint="Optional; empty allows any counterparty"
              />
              <q-input
                v-model="grantForm.expiresAt"
                dense
                outlined
                type="datetime-local"
                label="Expires at"
              />
            </div>
            <q-input
              v-model.trim="grantForm.note"
              dense
              outlined
              label="Note"
              placeholder="Monthly savings transfer"
              class="q-mt-sm"
            />
            <div class="approvals-actions">
              <q-btn
                no-caps
                color="primary"
                icon="add_moderator"
                label="Create scoped grant"
                @click="submitGrant"
              />
            </div>
            <p v-if="grantError" class="approvals-error" role="alert">{{ grantError }}</p>
            <p v-if="grantNotice" class="approvals-success" role="status">{{ grantNotice }}</p>
          </q-card-section>
        </q-card>

        <div class="approvals-list-head">
          <h3 class="approvals-subtitle">
            Grants for {{ grantsAccount ? '@' + grantsAccount : 'an account' }}
          </h3>
          <q-btn
            flat
            dense
            no-caps
            color="primary"
            icon="refresh"
            label="Refresh"
            @click="refreshGrants()"
          />
        </div>
        <p v-if="!grantsAccount" class="approvals-muted">
          Enter an account above to list its scoped grants.
        </p>
        <p v-else-if="!grants.length" class="approvals-muted">
          No scoped grants are stored for @{{ grantsAccount }}.
        </p>
        <q-card
          v-for="grant in grants"
          :key="grant.id"
          flat
          bordered
          class="approvals-grant"
        >
          <q-card-section>
            <div class="approvals-grant__head">
              <div class="approvals-grant__scope">
                <strong class="approvals-grant__role">{{ grant.keyType }}</strong>
                <span class="approvals-grant__origin">{{ grant.origin }}</span>
              </div>
              <q-badge
                :color="grantStatus(grant) === 'Active' ? 'positive' : 'grey-7'"
                :label="grantStatus(grant)"
              />
            </div>
            <p class="approvals-grant__line">Allowed ops: {{ grant.ops.join(', ') }}</p>
            <p class="approvals-grant__line">
              Max amount: {{ grant.maxAmount ? grant.maxAmount.amount + ' ' + grant.maxAmount.asset : 'No value transfers' }}
            </p>
            <p class="approvals-grant__line">
              Counterparties: {{ grant.counterpartyAllowlist.length ? grant.counterpartyAllowlist.join(', ') : 'Any' }}
            </p>
            <p class="approvals-grant__line">
              Expires: {{ formatTime(grant.expiresAt) }}<template v-if="grant.revokedAt"> · Revoked {{ formatTime(grant.revokedAt) }}</template>
            </p>
            <p v-if="grant.note" class="approvals-grant__note">{{ grant.note }}</p>
            <div v-if="grantStatus(grant) === 'Active'" class="approvals-actions">
              <q-btn
                flat
                dense
                no-caps
                color="negative"
                icon="block"
                label="Revoke grant"
                @click="revokeGrant(grant)"
              />
            </div>
          </q-card-section>
        </q-card>
        <p class="approvals-muted">
          Grants are stored locally under <code>{{ grantsStorageKey }}</code> and never trigger
          signing or broadcasting.
        </p>
      </section>

      <section class="approvals-section" aria-labelledby="approvals-create-title">
        <h2 id="approvals-create-title" class="approvals-section__title">Create an approval token</h2>
        <q-card flat bordered class="approvals-card">
          <q-card-section>
            <div class="approvals-grid">
              <q-input
                v-model.trim="createForm.account"
                dense
                outlined
                label="Account"
                placeholder="alice"
              />
              <q-select
                v-model="createForm.keyType"
                :options="approvalRoles"
                dense
                outlined
                label="Role"
                emit-value
                map-options
              />
              <q-input
                v-model.trim="createForm.origin"
                dense
                outlined
                label="Origin"
                placeholder="https://banksia.io"
              />
              <q-input
                v-model="createForm.ttlMinutes"
                type="number"
                min="1"
                dense
                outlined
                label="Lifetime (minutes)"
              />
            </div>
            <q-input
              v-model="createForm.operationsText"
              type="textarea"
              outlined
              autogrow
              label="Approved operations (JSON)"
              input-class="approvals-code"
              hint='[["transfer",{"from":"alice","to":"bob","amount":"1.000 HBD","memo":""}]]'
            />
            <div class="approvals-actions">
              <q-btn
                no-caps
                color="primary"
                icon="enhanced_encryption"
                label="Create and seal with passkey"
                @click="createApprovalToken"
              />
            </div>
            <p v-if="createError" class="approvals-error" role="alert">{{ createError }}</p>
            <p v-if="createNotice" class="approvals-success" role="status">{{ createNotice }}</p>
            <pre v-if="createdTokenText" class="approvals-code approvals-token" aria-label="Sealed approval token JSON">{{ createdTokenText }}</pre>
          </q-card-section>
        </q-card>
      </section>

      <section class="approvals-section" aria-labelledby="approvals-verify-title">
        <h2 id="approvals-verify-title" class="approvals-section__title">Verify an approval token</h2>
        <q-card flat bordered class="approvals-card">
          <q-card-section>
            <q-input
              v-model="verifyForm.token"
              type="textarea"
              outlined
              autogrow
              label="Approval token (JSON)"
              input-class="approvals-code"
            />
            <div class="approvals-grid approvals-grid--verify">
              <q-input
                v-model.trim="verifyForm.account"
                dense
                outlined
                label="Expected account"
                placeholder="alice"
              />
              <q-select
                v-model="verifyForm.keyType"
                :options="approvalRoles"
                dense
                outlined
                label="Expected role"
                emit-value
                map-options
              />
              <q-input
                v-model.trim="verifyForm.origin"
                dense
                outlined
                label="Expected origin"
                placeholder="https://banksia.io"
              />
            </div>
            <q-input
              v-model="verifyForm.operationsText"
              type="textarea"
              outlined
              autogrow
              label="Expected operations (JSON)"
              input-class="approvals-code"
              hint='[["transfer",{"from":"alice","to":"bob","amount":"1.000 HBD","memo":""}]]'
            />
            <div class="approvals-actions">
              <q-btn
                no-caps
                color="primary"
                icon="verified_user"
                label="Verify structure"
                @click="verifyToken"
              />
              <q-btn
                no-caps
                color="secondary"
                icon="lock_open"
                label="Open with passkey"
                @click="openTokenWithPasskey"
              />
            </div>
            <p v-if="verifyError" class="approvals-error" role="alert">{{ verifyError }}</p>
            <div v-if="verifyResult" class="approvals-result" role="status">
              <p class="approvals-success">
                Envelope structure and metadata bindings match the expected account, role,
                origin and operations. This is structural-only: the sealed ciphertext is not
                authenticated until opened with the passkey. This check does not sign or
                broadcast anything.
              </p>
              <dl class="approvals-facts">
                <dt>Account</dt>
                <dd>@{{ verifyResult.account }} ({{ verifyResult.keyType }})</dd>
                <dt>Digest</dt>
                <dd><code>{{ verifyResult.digest }}</code></dd>
                <dt>Expires</dt>
                <dd>{{ formatTime(verifyResult.expiresAt) }}</dd>
                <dt>Origin</dt>
                <dd>{{ verifyResult.origin }}</dd>
                <dt>Credential</dt>
                <dd><code>{{ verifyResult.credentialId }}</code></dd>
                <dt>Sealed</dt>
                <dd>{{ verifyResult.sealPresent ? 'Present (not authenticated until opened with passkey)' : 'Missing' }}</dd>
                <dt>Grant match</dt>
                <dd>
                  <template v-if="verifyResult.grantMatch && verifyResult.grantMatch.matched">
                    Local grant {{ verifyResult.grantMatch.id }} covers these operations — explicit review and signing are still required.
                  </template>
                  <template v-else>
                    No local scoped grant covers these operations.
                  </template>
                </dd>
              </dl>
              <p v-if="verifyResult.grantMatch && verifyResult.grantMatch.matched" class="approvals-muted">
                Match reasons: {{ verifyResult.grantMatch.reasons.join(' ') }}
              </p>
            </div>
            <p v-if="openedResult" class="approvals-success approvals-opened" role="status">
              Passkey opened the seal: the PRF output decrypted the token and the sealed payload
              matches its metadata. This still does not sign or broadcast anything.
            </p>
          </q-card-section>
        </q-card>
      </section>
    </div>
  </q-page>
</template>

<script>
import PageHeader from 'components/ui/PageHeader.vue'
import {
  createApprovalRequest,
  createGrant,
  evaluateGrant,
  GRANT_KEY_TYPES,
  GRANTS_STORAGE_KEY,
  listGrants,
  openApprovalWithPrf,
  requestApprovalAssertion,
  revokeGrant as revokeSigningGrant,
  sealApprovalWithPrf,
  verifyApprovalEnvelope
} from 'src/services/security/passkeyApprovals'
import { listPasskeySlots } from 'src/components/smartlock/store.js'

function pad2 (value) {
  return String(value).padStart(2, '0')
}

function localDateTimeValue (ms) {
  const date = new Date(ms)
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

function currentOrigin () {
  try {
    return (typeof window !== 'undefined' && window.location && window.location.origin) || ''
  } catch {
    return ''
  }
}

function passkeyCredentialFor (account, preferredCredentialId = '') {
  try {
    const slots = listPasskeySlots(account)
    if (!Array.isArray(slots) || !slots.length) {
      return preferredCredentialId ? { credentialId: preferredCredentialId, transports: [] } : {}
    }
    if (preferredCredentialId) {
      const slot = slots.find(item => item.credentialId === preferredCredentialId)
      return {
        credentialId: preferredCredentialId,
        transports: Array.isArray(slot?.transports) ? slot.transports : []
      }
    }
    const slot = slots[0]
    return {
      credentialId: slot.credentialId,
      transports: Array.isArray(slot.transports) ? slot.transports : []
    }
  } catch {
    return preferredCredentialId ? { credentialId: preferredCredentialId, transports: [] } : {}
  }
}

export default {
  name: 'PasskeyApprovalsPage',
  components: { PageHeader },
  data () {
    const now = Date.now()
    const origin = currentOrigin()
    return {
      grantForm: {
        account: '',
        keyType: 'posting',
        origin,
        opsText: 'transfer',
        asset: 'HIVE',
        amount: '',
        counterpartiesText: '',
        expiresAt: localDateTimeValue(now + 24 * 60 * 60 * 1000),
        note: ''
      },
      grantError: '',
      grantNotice: '',
      grants: [],
      grantsAccount: '',
      grantKeyTypes: GRANT_KEY_TYPES,
      grantsStorageKey: GRANTS_STORAGE_KEY,
      createForm: {
        account: '',
        keyType: 'posting',
        origin,
        operationsText: '',
        ttlMinutes: 5
      },
      createError: '',
      createNotice: '',
      createdToken: null,
      createdTokenText: '',
      verifyForm: {
        token: '',
        account: '',
        keyType: 'posting',
        origin,
        operationsText: ''
      },
      approvalRoles: ['posting', 'active', 'owner'],
      verifyError: '',
      verifyResult: null,
      openedResult: null
    }
  },
  methods: {
    parseList (value) {
      return String(value || '')
        .split(',')
        .map(item => item.trim())
        .filter(Boolean)
    },
    refreshGrants (account = this.grantForm.account) {
      const name = String(account || '').trim().replace(/^@+/, '').toLowerCase()
      this.grantsAccount = name
      if (!name) {
        this.grants = []
        return []
      }
      try {
        this.grants = listGrants(name)
      } catch (error) {
        this.grants = []
        this.grantError = error?.message || 'The scoped grants could not be loaded.'
      }
      return this.grants
    },
    grantStatus (grant) {
      if (!grant) return ''
      if (grant.revokedAt !== null) return 'Revoked'
      if (Date.now() >= grant.expiresAt) return 'Expired'
      return 'Active'
    },
    formatTime (ms) {
      const date = new Date(ms)
      return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString()
    },
    submitGrant () {
      this.grantError = ''
      this.grantNotice = ''
      try {
        const expiresAt = this.grantForm.expiresAt
          ? new Date(this.grantForm.expiresAt).getTime()
          : NaN
        if (!Number.isFinite(expiresAt)) {
          throw new Error('Choose a valid expiry date and time.')
        }
        const asset = String(this.grantForm.asset || '').trim()
        const amount = String(this.grantForm.amount || '').trim()
        const maxAmount = asset && amount ? { asset, amount } : null
        const grant = createGrant({
          account: this.grantForm.account,
          origin: this.grantForm.origin,
          keyType: this.grantForm.keyType,
          ops: this.parseList(this.grantForm.opsText),
          maxAmount,
          counterpartyAllowlist: this.parseList(this.grantForm.counterpartiesText),
          expiresAt,
          note: this.grantForm.note
        })
        this.grantForm.account = grant.account
        this.grantNotice = `Grant created for @${grant.account}. It records scoped consent only and never auto-signs or broadcasts.`
        this.refreshGrants(grant.account)
        return grant
      } catch (error) {
        this.grantError = error?.message || 'The signing grant could not be created.'
        return null
      }
    },
    revokeGrant (grant) {
      if (!grant) return null
      this.grantError = ''
      this.grantNotice = ''
      try {
        const updated = revokeSigningGrant(grant.account, grant.id)
        this.grantNotice = `Grant ${grant.id} was revoked and can no longer match operations.`
        this.refreshGrants(grant.account)
        return updated
      } catch (error) {
        this.grantError = error?.message || 'The signing grant could not be revoked.'
        return null
      }
    },
    parseExpectedOperations (text, label = 'expected') {
      let operations
      try {
        operations = JSON.parse(text)
      } catch {
        throw new Error(`The ${label} operations must be valid JSON.`)
      }
      if (!Array.isArray(operations) || !operations.length) {
        throw new Error(`The ${label} operations must be a non-empty JSON array of Hive operations.`)
      }
      return operations
    },
    async createApprovalToken () {
      this.createError = ''
      this.createNotice = ''
      this.createdToken = null
      this.createdTokenText = ''
      try {
        const account = String(this.createForm.account || '').trim().replace(/^@+/, '').toLowerCase()
        const operations = this.parseExpectedOperations(this.createForm.operationsText, 'approved')
        const ttlMinutes = Number(this.createForm.ttlMinutes)
        if (!Number.isFinite(ttlMinutes) || ttlMinutes <= 0) {
          throw new Error('Enter a positive approval lifetime in minutes.')
        }
        const now = Date.now()
        const approval = await createApprovalRequest({
          account,
          keyType: this.createForm.keyType,
          operations,
          origin: this.createForm.origin,
          ttlMs: Math.round(ttlMinutes * 60 * 1000),
          now
        })
        const credential = passkeyCredentialFor(approval.account)
        const assertion = await requestApprovalAssertion({
          digest: approval.digest,
          ...credential
        })
        const token = await sealApprovalWithPrf({
          approval,
          prfOutput: assertion.prfOutput,
          credentialId: assertion.credentialId
        })
        await openApprovalWithPrf({
          token,
          prfOutput: assertion.prfOutput,
          account: approval.account,
          keyType: approval.keyType,
          operations,
          origin: approval.origin,
          now: Date.now()
        })
        this.createdToken = token
        this.createdTokenText = JSON.stringify(token, null, 2)
        this.createNotice = 'Approval sealed and opened with your passkey. The token below is bound to this account, role, operations and origin.'
        return token
      } catch (error) {
        this.createError = error?.message || 'The passkey approval could not be created.'
        return null
      }
    },
    async openTokenWithPasskey () {
      this.verifyError = ''
      this.openedResult = null
      try {
        let token
        try {
          token = JSON.parse(this.verifyForm.token)
        } catch {
          throw new Error('Paste the approval token as valid JSON.')
        }
        const operations = this.parseExpectedOperations(this.verifyForm.operationsText)
        const result = await verifyApprovalEnvelope(token, {
          account: this.verifyForm.account,
          keyType: this.verifyForm.keyType,
          operations,
          origin: this.verifyForm.origin,
          now: Date.now()
        })
        const credential = passkeyCredentialFor(this.verifyForm.account, result.credentialId)
        const assertion = await requestApprovalAssertion({
          digest: result.digest,
          ...credential
        })
        const opened = await openApprovalWithPrf({
          token,
          prfOutput: assertion.prfOutput,
          account: this.verifyForm.account,
          keyType: this.verifyForm.keyType,
          operations,
          origin: this.verifyForm.origin,
          now: Date.now()
        })
        const grantMatch = this.matchGrantForToken(result, operations)
        this.verifyResult = { ...result, grantMatch }
        this.openedResult = opened
        return opened
      } catch (error) {
        this.verifyError = error?.message || 'The approval token could not be opened with the passkey.'
        return null
      }
    },
    matchGrantForToken (result, operations) {
      try {
        const grants = listGrants(result.account)
        const matched = evaluateGrant({
          grants,
          account: result.account,
          keyType: result.keyType,
          operations,
          origin: result.origin,
          now: Date.now()
        })
        return matched
          ? { matched: true, id: matched.id, reasons: matched.reasons }
          : { matched: false, id: '', reasons: [] }
      } catch {
        return { matched: false, id: '', reasons: [] }
      }
    },
    async verifyToken () {
      this.verifyError = ''
      this.verifyResult = null
      this.openedResult = null
      try {
        let token
        try {
          token = JSON.parse(this.verifyForm.token)
        } catch {
          throw new Error('Paste the approval token as valid JSON.')
        }
        let operations
        try {
          operations = JSON.parse(this.verifyForm.operationsText)
        } catch {
          throw new Error('The expected operations must be valid JSON.')
        }
        if (!Array.isArray(operations) || !operations.length) {
          throw new Error('The expected operations must be a non-empty JSON array of Hive operations.')
        }
        const result = await verifyApprovalEnvelope(token, {
          account: this.verifyForm.account,
          keyType: this.verifyForm.keyType,
          operations,
          origin: this.verifyForm.origin,
          now: Date.now()
        })
        const grantMatch = this.matchGrantForToken(result, operations)
        this.verifyResult = { ...result, grantMatch }
        return this.verifyResult
      } catch (error) {
        this.verifyError = error?.message || 'The approval token could not be verified.'
        return null
      }
    }
  }
}
</script>

<style scoped>
.approvals-page {
  padding: var(--space-5) var(--space-4);
}

.approvals-shell {
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.approvals-intro,
.approvals-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.approvals-intro {
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-card);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.approvals-intro p {
  margin: 0;
}

.approvals-note {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.approvals-section__title,
.approvals-subtitle {
  margin: 0;
  color: var(--c-text);
  font-weight: 600;
  letter-spacing: -0.01em;
}

.approvals-section__title {
  font-size: 1.15rem;
}

.approvals-subtitle {
  font-size: var(--fs-base);
}

.approvals-card,
.approvals-grant {
  border-radius: var(--radius-card);
}

.approvals-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: var(--space-3);
}

.approvals-grid--verify {
  margin-top: var(--space-3);
}

.approvals-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.approvals-list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.approvals-grant__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
}

.approvals-grant__scope {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2);
}

.approvals-grant__role {
  color: var(--c-text);
  text-transform: capitalize;
}

.approvals-grant__origin,
.approvals-grant__line,
.approvals-grant__note,
.approvals-muted {
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.approvals-grant__line,
.approvals-grant__note,
.approvals-muted {
  margin: 0 0 var(--space-1);
}

.approvals-grant__note {
  color: var(--c-text-muted);
}

.approvals-error,
.approvals-success {
  margin: var(--space-2) 0 0;
  font-size: var(--fs-sm);
}

.approvals-error {
  color: var(--c-negative);
}

.approvals-success {
  color: var(--c-positive);
}

.approvals-result {
  margin-top: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-card);
}

.approvals-facts {
  display: grid;
  grid-template-columns: minmax(90px, auto) 1fr;
  gap: var(--space-1) var(--space-3);
  margin: var(--space-3) 0 0;
  font-size: var(--fs-sm);
}

.approvals-facts dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.approvals-facts dd {
  margin: 0;
  color: var(--c-text);
  overflow-wrap: anywhere;
}

.approvals-facts code,
.approvals-note code,
.approvals-muted code {
  color: var(--c-text);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.approvals-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--fs-xs);
}
</style>
