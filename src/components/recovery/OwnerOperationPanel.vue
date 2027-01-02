<template>
  <q-card flat bordered class="home-card recovery-owner">
    <q-card-section>
      <div class="recovery-owner__head">
        <div>
          <div class="recovery-card__eyebrow">{{ $t('ownerOperationPanel.eyebrow') }}</div>
          <h2 class="recovery-card__title">{{ $t('ownerOperationPanel.title') }}</h2>
        </div>
        <q-badge color="orange-9" text-color="black" :label="$t('ownerOperationPanel.ownerAuthorityBadge')" />
      </div>

      <p class="recovery-owner__copy">
        {{ $t('ownerOperationPanel.intro') }}
      </p>

      <div class="recovery-owner__modes" role="group" :aria-label="$t('ownerOperationPanel.modeAria')">
        <q-btn
          v-for="item in modes"
          :key="item.id"
          no-caps
          dense
          :outline="mode !== item.id"
          :unelevated="mode === item.id"
          color="primary"
          :label="$t(item.labelKey)"
          @click="setMode(item.id)"
        />
      </div>
      <p v-if="modeHint" class="recovery-owner__mode-hint">{{ modeHint }}</p>

      <div v-if="mode === 'recovery-account'" class="recovery-owner__form">
        <q-input v-model.trim="newRecoveryAccount" dense outlined :label="$t('ownerOperationPanel.newRecoveryAccount')" placeholder="trusted-account" />
        <p class="recovery-owner__hint">
          {{ $t('ownerOperationPanel.recoveryDelayHint') }}
        </p>
      </div>

      <div v-else-if="mode === 'complete-recovery'" class="recovery-owner__form">
        <div class="recovery-owner__section-head">
          <h3>{{ $t('ownerOperationPanel.newOwnerAuthority') }}</h3>
          <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('ownerOperationPanel.reset')" @click="resetRecoveryOwner" />
        </div>
        <authority-editor
          :authority="recoveryOwner"
          :label="$t('ownerOperationPanel.newOwnerAuthority')"
          :account-name="account?.name || ''"
          @update:authority="recoveryOwner = $event"
        />

        <div class="recovery-owner__section-head">
          <h3>{{ $t('ownerOperationPanel.recentOwnerAuthority') }}</h3>
          <span>{{ $t('ownerOperationPanel.eligibleCount', { count: eligibleHistory.length }) }}</span>
        </div>
        <p v-if="!eligibleHistory.length" class="recovery-owner__warning">
          {{ $t('ownerOperationPanel.noPreviousOwner') }}
        </p>
        <div v-else class="recovery-owner__recent">
          <q-btn
            v-for="entry in eligibleHistory"
            :key="entry.id"
            no-caps
            outline
            size="sm"
            color="primary"
            :label="$t('ownerOperationPanel.useAuthority', { authority: authorityLabel(entry.previousOwnerAuthority) })"
            @click="useRecent(entry)"
          />
        </div>
        <authority-editor
          :authority="recentDraft"
          :label="$t('ownerOperationPanel.recentOwnerAuthority')"
          :account-name="account?.name || ''"
          @update:authority="recentDraft = $event"
        />
      </div>

      <div v-else class="recovery-owner__form">
        <div class="recovery-owner__section-head">
          <h3>{{ mode === 'full' ? $t('ownerOperationPanel.fullSectionTitle') : $t('ownerOperationPanel.ownerAuthority') }}</h3>
          <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('ownerOperationPanel.resetFromChain')" @click="resetDrafts" />
        </div>
        <authority-editor
          :authority="drafts.owner"
          :label="$t('ownerOperationPanel.ownerAuthority')"
          :account-name="account?.name || ''"
          @update:authority="drafts.owner = $event"
        />
        <template v-if="mode === 'full'">
          <authority-editor
            :authority="drafts.active"
            :label="$t('ownerOperationPanel.activeAuthority')"
            :account-name="account?.name || ''"
            @update:authority="drafts.active = $event"
          />
          <authority-editor
            :authority="drafts.posting"
            :label="$t('ownerOperationPanel.postingAuthority')"
            :account-name="account?.name || ''"
            @update:authority="drafts.posting = $event"
          />
          <q-input v-model.trim="memoKey" dense outlined :label="$t('ownerOperationPanel.memoKey')" />
        </template>
        <p class="recovery-owner__hint">
          {{ $t('ownerOperationPanel.suppliedPermissionsHint') }}
        </p>
      </div>

      <div v-if="buildError" class="recovery-owner__error" role="alert">{{ buildError }}</div>

      <div v-else-if="operation" class="recovery-owner__preview">
        <div class="recovery-owner__preview-head">
          <div>
            <strong>{{ operationLabel }}</strong>
            <span v-if="diff?.hasChanges">{{ $t('ownerOperationPanel.permissionChanges', { count: diff.changed }) }}</span>
            <span v-else>{{ $t('ownerOperationPanel.reviewOperation') }}</span>
          </div>
          <code>{{ signatureHint }}</code>
        </div>

        <ul v-if="diffLines.length" class="recovery-owner__diff">
          <li v-for="(line, index) in diffLines" :key="index">{{ line }}</li>
        </ul>

        <pre class="recovery-owner__json" tabindex="0">{{ operationJson }}</pre>

        <div class="recovery-owner__actions">
          <q-btn no-caps outline color="primary" icon="content_copy" :label="$t('ownerOperationPanel.copyOperation')" @click="copyOperation" />
          <q-btn no-caps outline color="primary" icon="download" :label="$t('ownerOperationPanel.downloadOperation')" @click="downloadOperation" />
          <q-btn no-caps flat color="primary" icon="open_in_new" label="@hive.recovery" href="https://hive.blog/@hive.recovery" target="_blank" rel="noopener noreferrer" />
        </div>
        <p class="recovery-owner__hint">
          {{ $t('ownerOperationPanel.jsonHintBefore') }}
          <strong>{{ $t('ownerOperationPanel.jsonHintSignTab') }}</strong> {{ $t('ownerOperationPanel.jsonHintAndPress') }} <strong>{{ $t('ownerOperationPanel.jsonHintPreparePacket') }}</strong>.
        </p>

        <q-banner v-if="mode === 'complete-recovery'" class="recovery-owner__banner" rounded>
          <template #avatar><q-icon name="warning" color="warning" aria-hidden="true" /></template>
          <strong>{{ $t('ownerOperationPanel.twoSignaturesTitle') }}</strong>
          <div>
            {{ $t('ownerOperationPanel.twoSignaturesBody') }}
          </div>
        </q-banner>

        <q-banner v-else class="recovery-owner__banner" rounded>
          <template #avatar><q-icon name="info" color="primary" aria-hidden="true" /></template>
          <strong>{{ $t('ownerOperationPanel.signElsewhereTitle') }}</strong>
          <div>
            {{ $t('ownerOperationPanel.signElsewhereBody') }}
          </div>
        </q-banner>

        <div class="recovery-owner__verify">
          <div class="recovery-owner__section-head">
            <h3>{{ $t('ownerOperationPanel.verifyTitle') }}</h3>
            <span>{{ $t('ownerOperationPanel.afterSigning') }}</span>
          </div>
          <p class="recovery-owner__hint">
            {{ $t('ownerOperationPanel.verifyHint') }}
          </p>
          <div class="recovery-owner__verify-row">
            <q-input v-model.trim="txId" dense outlined :label="$t('ownerOperationPanel.transactionId')" class="recovery-owner__verify-input" />
            <q-btn no-caps outline color="primary" icon="fact_check" :label="$t('ownerOperationPanel.verifyButton')" :loading="verifyBusy" :disable="!txId || !operation" @click="verifyBroadcast" />
          </div>
          <p
            v-if="verifyResult"
            class="recovery-owner__verify-result"
            :class="'recovery-owner__verify-result--' + verifyResult.state"
            role="status"
          >
            {{ verifyResult.message }}
            <router-link v-if="verifyResult.state === 'match' && txId" :to="'/tx/' + txId" class="recovery-owner__verify-link">{{ $t('ownerOperationPanel.openTransaction') }}</router-link>
          </p>
        </div>
      </div>

      <p class="recovery-owner__note">
        {{ $t('ownerOperationPanel.note') }}
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import { copyToClipboard, exportFile } from 'quasar'
import AuthorityEditor from 'src/components/recovery/AuthorityEditor.vue'
import { authorityDiff } from 'src/services/authority'
import {
  authorityEquals,
  buildAccountUpdate,
  buildChangeRecoveryAccount,
  buildRecoverAccount,
  cloneAuthority,
  signatureSummary
} from 'src/services/recovery/recoveryOperations'
import { describeAuthority } from 'src/services/account/accountRecovery'
import { apiGetTransaction } from 'src/services/api'
import { verifyOperationInTransaction } from 'src/services/ownerOperationVerification'
import { t } from 'src/i18n'

const MODES = [
  { id: 'owner', labelKey: 'ownerOperationPanel.modeOwner' },
  { id: 'full', labelKey: 'ownerOperationPanel.modeFull' },
  { id: 'recovery-account', labelKey: 'ownerOperationPanel.modeRecoveryAccount' },
  { id: 'complete-recovery', labelKey: 'ownerOperationPanel.modeCompleteRecovery' }
]

const OPERATION_LABELS = {
  owner: 'ownerOperationPanel.operationOwner',
  full: 'ownerOperationPanel.operationFull',
  'recovery-account': 'ownerOperationPanel.operationRecoveryAccount',
  'complete-recovery': 'ownerOperationPanel.operationCompleteRecovery'
}

const MODE_HINTS = {
  owner: 'ownerOperationPanel.modeHintOwner',
  full: 'ownerOperationPanel.modeHintFull',
  'recovery-account': 'ownerOperationPanel.modeHintRecoveryAccount',
  'complete-recovery': 'ownerOperationPanel.modeHintCompleteRecovery'
}

export default {
  name: 'OwnerOperationPanel',
  components: { AuthorityEditor },
  props: {
    account: { type: Object, default: null },
    ownerHistory: { type: Array, default: () => [] },
    pendingRequest: { type: Object, default: null }
  },
  emits: ['operation'],
  data () {
    return {
      mode: 'owner',
      modes: MODES,
      drafts: {
        owner: cloneAuthority(null),
        active: cloneAuthority(null),
        posting: cloneAuthority(null)
      },
      recentDraft: cloneAuthority(null),
      recoveryOwner: cloneAuthority(null),
      memoKey: '',
      newRecoveryAccount: '',
      txId: '',
      verifyBusy: false,
      verifyResult: null
    }
  },
  computed: {
    eligibleHistory () {
      return (Array.isArray(this.ownerHistory) ? this.ownerHistory : []).filter(entry => entry.eligible)
    },
    buildResult () {
      try {
        if (!this.account?.name) return { operation: null, error: '' }
        if (this.mode === 'recovery-account') {
          return {
            operation: buildChangeRecoveryAccount({
              account: this.account,
              newRecoveryAccount: this.newRecoveryAccount
            }),
            error: ''
          }
        }
        if (this.mode === 'complete-recovery') {
          return {
            operation: buildRecoverAccount({
              accountToRecover: this.account.name,
              newOwnerAuthority: this.recoveryOwner,
              recentOwnerAuthority: this.recentDraft
            }),
            error: ''
          }
        }
        const payload = {
          account: this.account,
          owner: this.drafts.owner
        }
        if (this.mode === 'full') {
          payload.active = this.drafts.active
          payload.posting = this.drafts.posting
          payload.memoKey = this.memoKey
        }
        return { operation: buildAccountUpdate(payload), error: '' }
      } catch (error) {
        return { operation: null, error: error?.message || t('ownerOperationPanel.invalidOperation') }
      }
    },
    buildError () {
      return this.buildResult.error
    },
    operation () {
      return this.buildResult.operation
    },
    operationJson () {
      return this.operation ? JSON.stringify(this.operation, null, 2) : ''
    },
    operationLabel () {
      return t(OPERATION_LABELS[this.mode] || 'ownerOperationPanel.operationFallback')
    },
    modeHint () {
      const key = MODE_HINTS[this.mode]
      return key ? t(key) : ''
    },
    signatureHint () {
      if (this.mode === 'complete-recovery') {
        const next = signatureSummary(this.recoveryOwner)
        const recent = signatureSummary(this.recentDraft)
        return next.label + ' + ' + recent.label
      }
      if (this.mode === 'recovery-account') return t('ownerOperationPanel.oneSignature')
      const draft = this.mode === 'full'
        ? [this.drafts.owner, this.drafts.active, this.drafts.posting]
        : [this.drafts.owner]
      const rows = draft.map(authority => signatureSummary(authority))
      return rows.some(row => !row.simple) ? t('ownerOperationPanel.resolveAuthority') : t('ownerOperationPanel.signatureRequired')
    },
    diff () {
      if (!this.account || this.mode === 'recovery-account' || this.mode === 'complete-recovery') return null
      const after = {
        ...this.account,
        owner: this.drafts.owner,
        active: this.mode === 'full' ? this.drafts.active : this.account.active,
        posting: this.mode === 'full' ? this.drafts.posting : this.account.posting
      }
      return authorityDiff(this.account, after)
    },
    diffLines () {
      if (!this.diff) return []
      const lines = []
      for (const permission of ['owner', 'active', 'posting']) {
        const row = this.diff.permissions[permission]
        if (!row?.changed) continue
        for (const entry of row.keys.added) lines.push(t('ownerOperationPanel.keyAdded', { permission, weight: entry.weight }))
        for (const entry of row.keys.removed) lines.push(t('ownerOperationPanel.keyRemoved', { permission, weight: entry.weight }))
        for (const entry of row.keys.changed) lines.push(t('ownerOperationPanel.keyWeight', { permission, before: entry.before, after: entry.after }))
        for (const entry of row.accounts.added) lines.push(t('ownerOperationPanel.accountAdded', { permission, account: entry.account, weight: entry.weight }))
        for (const entry of row.accounts.removed) lines.push(t('ownerOperationPanel.accountRemoved', { permission, account: entry.account }))
        for (const entry of row.accounts.changed) lines.push(t('ownerOperationPanel.accountWeight', { permission, account: entry.account, before: entry.before, after: entry.after }))
        if (row.threshold.changed) lines.push(t('ownerOperationPanel.thresholdChanged', { permission, before: row.threshold.before, after: row.threshold.after }))
      }
      return lines
    }
  },
  watch: {
    operationJson () {
      this.verifyResult = null
    },
    operation: {
      immediate: true,
      handler (value) {
        this.$emit('operation', value || null)
      }
    },
    'account.name': {
      immediate: true,
      handler (value) {
        if (!value) return
        this.resetDrafts()
        this.resetRecoveryOwner()
      }
    },
    'account.owner': {
      handler () {
        if (!this.isDirty()) this.resetDrafts()
      },
      deep: true
    }
  },
  mounted () {
    this.resetDrafts()
    this.resetRecoveryOwner()
  },
  methods: {
    setMode (mode) {
      this.mode = mode
      this.resetDrafts()
      if (mode === 'complete-recovery') this.resetRecoveryOwner()
    },
    resetDrafts () {
      this.drafts = {
        owner: cloneAuthority(this.account?.owner),
        active: cloneAuthority(this.account?.active),
        posting: cloneAuthority(this.account?.posting)
      }
      this.memoKey = String(this.account?.memo_key || '')
    },
    resetRecoveryOwner () {
      this.recoveryOwner = this.pendingRequest?.new_owner_authority
        ? cloneAuthority(this.pendingRequest.new_owner_authority)
        : { weight_threshold: 1, key_auths: [], account_auths: [] }
      this.recentDraft = this.eligibleHistory[0]
        ? cloneAuthority(this.eligibleHistory[0].previousOwnerAuthority)
        : { weight_threshold: 1, key_auths: [], account_auths: [] }
    },
    useRecent (entry) {
      this.recentDraft = cloneAuthority(entry.previousOwnerAuthority)
    },
    applyOwnerKey (authority) {
      if (this.mode === 'complete-recovery') {
        this.recoveryOwner = cloneAuthority(authority)
        return
      }
      this.mode = 'owner'
      this.drafts.owner = cloneAuthority(authority)
      this.memoKey = String(this.account?.memo_key || '')
    },
    applyKeySet ({ owner, active, posting, memoKey }) {
      this.mode = 'full'
      this.drafts.owner = cloneAuthority(owner)
      this.drafts.active = cloneAuthority(active)
      this.drafts.posting = cloneAuthority(posting)
      this.memoKey = String(memoKey || '')
    },
    isDirty () {
      return !authorityEquals(this.drafts.owner, this.account?.owner) ||
        !authorityEquals(this.drafts.active, this.account?.active) ||
        !authorityEquals(this.drafts.posting, this.account?.posting)
    },
    authorityLabel (authority) {
      return describeAuthority(authority).summary
    },
    copyOperation () {
      copyToClipboard(this.operationJson)
      this.$q.notify({ type: 'positive', message: t('ownerOperationPanel.copied') })
    },
    async verifyBroadcast () {
      this.verifyResult = null
      const txId = String(this.txId || '').trim()
      if (!txId) {
        this.verifyResult = { state: 'error', message: t('ownerOperationPanel.enterTxIdFirst') }
        return
      }
      if (!this.operation) {
        this.verifyResult = { state: 'error', message: t('ownerOperationPanel.prepareOperationFirst') }
        return
      }
      this.verifyBusy = true
      try {
        const transaction = await apiGetTransaction(txId)
        if (!transaction) {
          this.verifyResult = { state: 'error', message: t('ownerOperationPanel.txNotFound') }
          return
        }
        const result = verifyOperationInTransaction(this.operation, transaction)
        this.verifyResult = {
          state: result.match ? 'match' : 'mismatch',
          count: result.count,
          operationNames: result.operationNames,
          message: result.match
            ? t('ownerOperationPanel.txMatch')
            : t('ownerOperationPanel.txMismatch')
        }
      } catch (error) {
        this.verifyResult = {
          state: 'error',
          message: error?.message || t('ownerOperationPanel.txReadFailed')
        }
      } finally {
        this.verifyBusy = false
      }
    },
    downloadOperation () {
      const name = (this.account?.name || 'account') + '-' + this.mode + '-operation.json'
      const payload = {
        createdAt: new Date().toISOString(),
        account: this.account?.name || '',
        authority: 'owner',
        mode: this.mode,
        note: t('ownerOperationPanel.downloadNote'),
        operation: this.operation
      }
      const status = exportFile(name, JSON.stringify(payload, null, 2), 'application/json')
      if (status !== true) this.$q.notify({ type: 'negative', message: t('ownerOperationPanel.downloadFailed') })
    }
  }
}
</script>

<style scoped>
.recovery-owner {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.recovery-card__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.recovery-card__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.3;
}

.recovery-owner__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-owner__copy,
.recovery-owner__note,
.recovery-owner__hint {
  margin: 0.5rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-owner__modes {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.6rem;
}

.recovery-owner__mode-hint {
  margin: 0.4rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-owner__form {
  margin-top: 0.7rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.recovery-owner__section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin: 0.55rem 0 0.3rem;
}

.recovery-owner__section-head h3 {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.recovery-owner__section-head span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.recovery-owner__warning {
  margin: 0.35rem 0;
  padding: 0.45rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 30%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-owner__recent {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-bottom: 0.4rem;
}

.recovery-owner__error {
  margin-top: 0.55rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-negative) 6%, transparent);
  color: var(--c-negative-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-owner__preview {
  margin-top: 0.7rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.recovery-owner__preview-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.recovery-owner__preview-head strong {
  color: var(--c-text);
  font-size: var(--fs-xs);
}

.recovery-owner__preview-head span {
  display: block;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.recovery-owner__preview-head code {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.recovery-owner__diff {
  margin: 0.4rem 0 0;
  padding-left: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-owner__json {
  max-height: 260px;
  overflow: auto;
  margin: 0.5rem 0 0;
  padding: 0.55rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-shadow) 22%, transparent);
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.recovery-owner__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.55rem;
}

.recovery-owner__banner {
  margin-top: 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 28%, transparent);
  background: color-mix(in srgb, var(--c-warning) 5%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-owner__banner strong {
  display: block;
  color: var(--c-text);
}

.recovery-owner__verify {
  margin-top: 0.65rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.recovery-owner__verify-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.recovery-owner__verify-input {
  flex: 1;
  min-width: 220px;
}

.recovery-owner__verify-result {
  margin: 0.4rem 0 0;
  padding: 0.4rem 0.5rem;
  border-radius: var(--radius-sm);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-owner__verify-result--match {
  border: 1px solid color-mix(in srgb, var(--c-positive) 30%, transparent);
  background: color-mix(in srgb, var(--c-positive) 5%, transparent);
  color: var(--c-text-muted);
}

.recovery-owner__verify-result--mismatch,
.recovery-owner__verify-result--error {
  border: 1px solid color-mix(in srgb, var(--c-negative) 32%, transparent);
  background: color-mix(in srgb, var(--c-negative) 5%, transparent);
  color: var(--c-negative-soft);
}

.recovery-owner__verify-link {
  margin-left: 0.35rem;
  color: var(--c-link);
  font-weight: 600;
  text-decoration: none;
}

.recovery-owner__verify-link:hover {
  text-decoration: underline;
}
</style>
