<template>
  <q-card flat bordered class="home-card recovery-trustee">
    <q-card-section>
      <div class="recovery-trustee__head">
        <div>
          <div class="recovery-card__eyebrow">{{ $t('trusteeRequestPanel.eyebrow') }}</div>
          <h2 class="recovery-card__title">{{ $t(incoming ? 'trusteeRequestPanel.titleIncoming' : 'trusteeRequestPanel.titleCreate') }}</h2>
        </div>
        <q-badge :color="isTrustee ? 'green-9' : 'blue-grey-8'" :label="$t(isTrustee ? 'trusteeRequestPanel.badgeTrustee' : 'trusteeRequestPanel.badgeLink')" />
      </div>

      <p class="recovery-trustee__copy">
        {{ $t('trusteeRequestPanel.intro') }}
      </p>

      <div class="recovery-trustee__target">
        <div>
          <span class="recovery-trustee__label">{{ $t('trusteeRequestPanel.accountToRecover') }}</span>
          <strong>@{{ effectiveTarget || '—' }}</strong>
        </div>
        <div>
          <span class="recovery-trustee__label">{{ $t('trusteeRequestPanel.trustee') }}</span>
          <strong>{{ effectiveRecovery ? '@' + effectiveRecovery : $t('trusteeRequestPanel.noRecoveryAccount') }}</strong>
        </div>
      </div>

      <div v-if="incoming" class="recovery-trustee__incoming">
        <div class="recovery-trustee__section-head">
          <h3>{{ $t('trusteeRequestPanel.requestDetails') }}</h3>
          <code v-if="code">{{ code }}</code>
        </div>
        <p class="recovery-trustee__hint">
          {{ $t('trusteeRequestPanel.createdAge', { age: ageLabel }) }} {{ $t(expired ? 'trusteeRequestPanel.expiredNote' : 'trusteeRequestPanel.filePrompt') }}
        </p>
        <div class="recovery-trustee__authority">
          <span>{{ $t('trusteeRequestPanel.newOwnerAuthority') }}</span>
          <strong>{{ authorityLabel(incoming.o) }}</strong>
          <code class="recovery-trustee__key">{{ ownerKeyLabel(incoming.o) }}</code>
        </div>

        <div class="recovery-trustee__proof" :class="'recovery-trustee__proof--' + proofState.state">
          <div class="recovery-trustee__proof-head">
            <span>{{ $t('trusteeRequestPanel.ownerKeyProof') }}</span>
            <q-badge :color="proofStatusColor" :text-color="proofStatusColor === 'orange-9' ? 'black' : 'white'" :label="proofStatusLabel" />
          </div>
          <p v-if="proofState.state === 'checking'">{{ $t('trusteeRequestPanel.proofChecking') }}</p>
          <p v-else-if="proofState.state === 'verified'">
            {{ $t('trusteeRequestPanel.proofVerified', { authority: proofState.label.toLowerCase() }) }}
            <code>{{ proofState.matchedKey }}</code>
          </p>
          <p v-else-if="proofState.state === 'invalid'">
            {{ $t('trusteeRequestPanel.proofInvalidIncoming') }}
          </p>
          <p v-else>
            {{ $t('trusteeRequestPanel.proofMissingIncoming') }}
          </p>
        </div>

        <ul class="recovery-trustee__check">
          <li>{{ $t('trusteeRequestPanel.checkIdentity') }}</li>
          <li>{{ $t('trusteeRequestPanel.checkReadBack') }} <strong>{{ code }}</strong>.</li>
          <li>{{ $t('trusteeRequestPanel.checkPreviousKey') }}</li>
          <li>{{ $t('trusteeRequestPanel.checkNeverPrivate') }}</li>
        </ul>
      </div>

      <div v-else class="recovery-trustee__create">
        <div class="recovery-trustee__section-head">
          <h3>{{ $t('trusteeRequestPanel.newOwnerAuthority') }}</h3>
          <span>{{ $t('trusteeRequestPanel.publicKeysOnly') }}</span>
        </div>
        <p class="recovery-trustee__hint">
          {{ $t('trusteeRequestPanel.createHint') }}
        </p>
        <authority-editor
          :authority="newOwnerAuthority"
          :label="$t('trusteeRequestPanel.newOwnerAuthority')"
          :account-name="effectiveTarget"
          @update:authority="newOwnerAuthority = $event"
        />
        <q-input
          v-model.trim="note"
          dense
          outlined
          :label="$t('trusteeRequestPanel.noteLabel')"
          maxlength="160"
          class="recovery-trustee__note"
        />
        <div class="recovery-trustee__actions">
          <q-btn no-caps outline color="primary" icon="link" :label="$t('trusteeRequestPanel.createLink')" :loading="busy" @click="createLink" />
          <q-btn v-if="link" no-caps unelevated color="primary" icon="content_copy" :label="$t('trusteeRequestPanel.copyLink')" @click="copy(link, $t('trusteeRequestPanel.recoveryLink'))" />
        </div>
        <div v-if="error" class="recovery-trustee__error" role="alert">{{ error }}</div>
        <q-input v-if="link" :model-value="link" readonly outlined dense :label="$t('trusteeRequestPanel.recoveryRequestLink')" class="recovery-trustee__link" />
        <div v-if="link && linkQr" class="recovery-trustee__qr">
          <img :src="linkQr" :alt="$t('trusteeRequestPanel.qrAlt')" width="128" height="128">
          <span>{{ $t('trusteeRequestPanel.qrHint') }}</span>
        </div>
        <div v-if="packet" class="recovery-trustee__meta">
          <span>{{ $t('trusteeRequestPanel.comparisonCode') }} <code>{{ code }}</code></span>
          <span>{{ ageLabel }}</span>
          <q-btn flat dense no-caps color="primary" icon="download" :label="$t('trusteeRequestPanel.downloadPacket')" @click="downloadPacket" />
        </div>

        <div v-if="packet" class="recovery-trustee__proof">
          <div class="recovery-trustee__proof-head">
            <span>{{ $t('trusteeRequestPanel.ownerKeyProofRecommended') }}</span>
            <q-badge :color="proofStatusColor" :text-color="proofStatusColor === 'orange-9' ? 'black' : 'white'" :label="proofStatusLabel" />
          </div>
          <p class="recovery-trustee__hint">
            {{ $t('trusteeRequestPanel.proofHint') }}
          </p>
          <div class="recovery-trustee__challenge">
            <code>{{ proofChallenge }}</code>
            <q-btn flat dense no-caps color="primary" icon="content_copy" :label="$t('trusteeRequestPanel.copyChallenge')" @click="copy(proofChallenge, $t('trusteeRequestPanel.ownerKeyChallenge'))" />
          </div>
          <q-input
            v-model.trim="proofSignature"
            type="textarea"
            autogrow
            dense
            outlined
            :label="$t('trusteeRequestPanel.signatureLabel')"
            :placeholder="$t('trusteeRequestPanel.signaturePlaceholder')"
            class="recovery-trustee__proof-signature"
          />
          <div class="recovery-trustee__actions">
            <q-btn no-caps unelevated color="primary" icon="verified_user" :label="$t('trusteeRequestPanel.attachProof')" :loading="busy" :disable="!proofSignature" @click="attachProof" />
            <q-btn v-if="packet?.s" no-caps flat color="primary" icon="fact_check" :label="$t('trusteeRequestPanel.reverifyProof')" :loading="proofBusy" @click="verifyProof" />
          </div>
          <p v-if="proofState.state === 'verified'" class="recovery-trustee__proof-note recovery-trustee__proof-note--ok">
            {{ $t('trusteeRequestPanel.verifiedNote', { authority: proofState.label.toLowerCase() }) }}
          </p>
          <p v-else-if="proofState.state === 'invalid'" class="recovery-trustee__proof-note recovery-trustee__proof-note--bad">
            {{ $t('trusteeRequestPanel.invalidNote') }}
          </p>
          <p v-else-if="error" class="recovery-trustee__proof-note recovery-trustee__proof-note--bad">
            {{ error }}
          </p>
        </div>

        <p v-if="link" class="recovery-trustee__hint">
          {{ $t('trusteeRequestPanel.sendHint', { account: effectiveRecovery || $t('trusteeRequestPanel.yourTrustee') }) }}
        </p>
      </div>

      <div v-if="packet" class="recovery-trustee__file">
        <div class="recovery-trustee__section-head">
          <h3>{{ $t(isTrustee ? 'trusteeRequestPanel.fileRequest' : 'trusteeRequestPanel.trusteeAction') }}</h3>
          <span v-if="isTrustee">{{ $t('trusteeRequestPanel.activeAuthority') }}</span>
        </div>
        <p v-if="!signedIn" class="recovery-trustee__hint">
          {{ $t('trusteeRequestPanel.signInToFile', { account: effectiveRecovery || $t('trusteeRequestPanel.theRecoveryAccount') }) }}
        </p>
        <p v-else-if="!isTrustee" class="recovery-trustee__hint">
          {{ $t('trusteeRequestPanel.notTrustee', { signedIn }) }}
        </p>
        <template v-else>
          <div class="recovery-trustee__actions">
            <q-btn
              no-caps
              unelevated
              color="primary"
              icon="support_agent"
              :label="$t('trusteeRequestPanel.queueRequest')"
              :disable="expired || busy || proofState.state === 'invalid'"
              :loading="busy"
              @click="fileRequest"
            />
            <q-btn
              v-if="queued"
              no-caps
              outline
              color="primary"
              icon="schedule"
              :label="$t('trusteeRequestPanel.openQueue')"
              @click="openQueue"
            />
            <q-btn
              v-if="hasExistingRequest"
              no-caps
              flat
              color="negative"
              icon="cancel"
              :label="$t('trusteeRequestPanel.queueCancel')"
              :loading="busy"
              @click="cancelRequest"
            />
          </div>
          <p class="recovery-trustee__hint">
            {{ $t('trusteeRequestPanel.fileHint') }}
          </p>
        </template>
      </div>

      <p class="recovery-trustee__note">
        {{ $t('trusteeRequestPanel.footnote') }}
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import { copyToClipboard, exportFile } from 'quasar'
import AuthorityEditor from 'src/components/recovery/AuthorityEditor.vue'
import { cloneAuthority } from 'src/services/recovery/recoveryOperations'
import { buildRequestAccountRecovery, buildCancelRecoveryRequest } from 'src/services/recovery/recoveryOperations'
import {
  buildRecoveryRequestLink,
  buildRecoveryRequestPacket,
  recoveryPacketAgeHours,
  recoveryPacketCode,
  recoveryPacketExpired,
  recoveryRequestChallenge
} from 'src/services/recovery/recoveryPacket'
import { verifyRecoveryPacketProof } from 'src/services/recovery/recoveryPacketProof'
import { describeAuthority } from 'src/services/account/accountRecovery'
import { openSigningQueue } from 'src/utils/openSigningQueue'
import { t } from 'src/i18n'

const EMPTY_AUTHORITY = { weight_threshold: 1, key_auths: [], account_auths: [] }

export default {
  name: 'TrusteeRequestPanel',
  components: { AuthorityEditor },
  emits: ['link'],
  props: {
    account: { type: Object, default: null },
    ownerHistory: { type: Array, default: () => [] },
    incoming: { type: Object, default: null },
    signedIn: { type: String, default: '' },
    hasExistingRequest: { type: Boolean, default: false }
  },
  data () {
    return {
      newOwnerAuthority: cloneAuthority(EMPTY_AUTHORITY),
      note: '',
      packet: this.incoming || null,
      link: '',
      linkQr: '',
      code: '',
      proofSignature: '',
      proofState: { state: 'idle', reason: '', checked: 0, matchedKey: '', source: '', label: '' },
      proofBusy: false,
      error: '',
      busy: false,
      queued: false
    }
  },
  computed: {
    effectiveTarget () {
      return String(this.incoming?.a || this.account?.name || '').trim().toLowerCase()
    },
    effectiveRecovery () {
      return String(this.incoming?.r || this.account?.recovery_account || '').trim().toLowerCase()
    },
    isTrustee () {
      return Boolean(this.signedIn && this.effectiveRecovery && this.signedIn === this.effectiveRecovery)
    },
    expired () {
      return this.packet ? recoveryPacketExpired(this.packet) : false
    },
    ageLabel () {
      if (!this.packet) return ''
      const hours = recoveryPacketAgeHours(this.packet)
      if (hours === null) return t('trusteeRequestPanel.unknownAge')
      if (hours < 1) return t('trusteeRequestPanel.ageUnderHour')
      if (hours < 24) return t('trusteeRequestPanel.ageHours', { count: Math.round(hours) })
      return t('trusteeRequestPanel.ageDays', { count: Math.round(hours / 24) })
    },
    proofChallenge () {
      if (!this.packet) return ''
      try {
        return recoveryRequestChallenge(this.packet)
      } catch {
        return ''
      }
    },
    proofStatusLabel () {
      if (this.proofState.state === 'verified') return t('trusteeRequestPanel.statusVerified')
      if (this.proofState.state === 'invalid') return t('trusteeRequestPanel.statusInvalid')
      if (this.proofState.state === 'missing') return t('trusteeRequestPanel.statusMissing')
      if (this.proofState.state === 'checking') return t('trusteeRequestPanel.statusChecking')
      return t('trusteeRequestPanel.statusNotAttached')
    },
    proofStatusColor () {
      if (this.proofState.state === 'verified') return 'green-9'
      if (this.proofState.state === 'invalid') return 'red-9'
      if (this.proofState.state === 'missing') return 'orange-9'
      return 'grey-7'
    }
  },
  watch: {
    link (value) {
      this.renderLinkQr(value)
      this.$emit('link', String(value || ''))
    },
    incoming: {
      immediate: true,
      handler (value) {
        if (!value) return
        this.packet = value
        this.newOwnerAuthority = cloneAuthority(value.o)
        this.note = String(value.m || '')
        this.proofSignature = String(value.s || '')
        this.refreshDerived().then(() => this.verifyProof())
      }
    },
    'account.name' () {
      if (!this.incoming) this.reset()
    },
    ownerHistory: {
      deep: true,
      handler () {
        if (this.packet?.s) this.verifyProof()
      }
    }
  },
  methods: {
    reset () {
      this.newOwnerAuthority = cloneAuthority(EMPTY_AUTHORITY)
      this.note = ''
      this.packet = null
      this.link = ''
      this.code = ''
      this.proofSignature = ''
      this.proofState = { state: 'idle', reason: '', checked: 0, matchedKey: '', source: '', label: '' }
      this.error = ''
    },
    applyOwnerAuthority (authority) {
      this.newOwnerAuthority = cloneAuthority(authority)
    },
    async createLink () {
      this.error = ''
      this.busy = true
      try {
        this.packet = buildRecoveryRequestPacket({
          account: this.effectiveTarget,
          newOwnerAuthority: this.newOwnerAuthority,
          recoveryAccount: this.effectiveRecovery,
          note: this.note
        })
        this.proofSignature = ''
        this.proofState = { state: 'idle', reason: '', checked: 0, matchedKey: '', source: '', label: '' }
        await this.refreshDerived()
      } catch (error) {
        this.error = error?.message || t('trusteeRequestPanel.createLinkError')
        this.packet = null
      } finally {
        this.busy = false
      }
    },
    async refreshDerived () {
      if (!this.packet) {
        this.link = ''
        this.code = ''
        return
      }
      this.link = buildRecoveryRequestLink(this.packet)
      this.code = await recoveryPacketCode(this.packet)
    },
    async verifyProof () {
      if (!this.packet) return
      this.proofBusy = true
      this.proofState = { ...this.proofState, state: 'checking' }
      try {
        this.proofState = await verifyRecoveryPacketProof({
          packet: this.packet,
          account: this.account,
          ownerHistory: this.ownerHistory
        })
      } catch (error) {
        this.proofState = {
          state: 'invalid',
          reason: 'verification-error',
          checked: 0,
          matchedKey: '',
          source: '',
          label: '',
          error: error?.message || ''
        }
      } finally {
        this.proofBusy = false
      }
    },
    async attachProof () {
      this.error = ''
      if (!this.packet) {
        this.error = t('trusteeRequestPanel.errorCreateFirst')
        return
      }
      if (!this.proofSignature) {
        this.error = t('trusteeRequestPanel.errorSignatureFirst')
        return
      }
      this.busy = true
      try {
        const next = buildRecoveryRequestPacket({
          account: this.packet.a,
          newOwnerAuthority: this.packet.o,
          recoveryAccount: this.packet.r,
          createdAt: this.packet.t,
          nonce: this.packet.n,
          note: this.packet.m,
          signature: this.proofSignature
        })
        const checked = await verifyRecoveryPacketProof({
          packet: next,
          account: this.account,
          ownerHistory: this.ownerHistory
        })
        if (checked.state !== 'verified') {
          this.proofState = checked
          this.error = checked.reason === 'no-authority'
            ? t('trusteeRequestPanel.errorNoAuthority')
            : t('trusteeRequestPanel.errorSignatureMismatch')
          return
        }
        this.packet = next
        this.proofState = checked
        await this.refreshDerived()
        this.$q.notify({
          type: 'positive',
          message: t('trusteeRequestPanel.proofAttached'),
          caption: t('trusteeRequestPanel.proofAttachedCaption')
        })
      } catch (error) {
        this.error = error?.message || t('trusteeRequestPanel.attachError')
      } finally {
        this.busy = false
      }
    },
    async fileRequest () {
      if (!this.packet) return
      if (this.proofState.state === 'invalid') {
        this.error = t('trusteeRequestPanel.errorInvalidProofFile')
        return
      }
      this.error = ''
      this.busy = true
      try {
        const operation = buildRequestAccountRecovery({
          recoveryAccount: this.signedIn,
          accountToRecover: this.effectiveTarget,
          newOwnerAuthority: this.packet.o
        })
        this.$hiveStore.addToQueue([this.signedIn, 'active', operation])
        this.queued = true
        openSigningQueue()
        this.$q.notify({
          type: 'positive',
          message: t('trusteeRequestPanel.queued'),
          caption: t('trusteeRequestPanel.queuedCaption')
        })
      } catch (error) {
        this.error = error?.message || t('trusteeRequestPanel.buildRequestError')
      } finally {
        this.busy = false
      }
    },
    async cancelRequest () {
      this.error = ''
      this.busy = true
      try {
        const operation = buildCancelRecoveryRequest({
          recoveryAccount: this.signedIn,
          accountToRecover: this.effectiveTarget
        })
        this.$hiveStore.addToQueue([this.signedIn, 'active', operation])
        this.queued = true
        openSigningQueue()
        this.$q.notify({ type: 'positive', message: t('trusteeRequestPanel.cancelQueued') })
      } catch (error) {
        this.error = error?.message || t('trusteeRequestPanel.buildCancelError')
      } finally {
        this.busy = false
      }
    },
    copy (value, label) {
      copyToClipboard(String(value || ''))
      this.$q.notify({ type: 'positive', message: t('trusteeRequestPanel.copied', { label }) })
    },
    openQueue () {
      openSigningQueue()
    },
    async renderLinkQr (value) {
      const link = String(value || '').trim()
      if (!link) {
        this.linkQr = ''
        return
      }
      try {
        const { renderSVG } = await import('uqr')
        this.linkQr = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
          renderSVG(link, { ecc: 'M', pixelSize: 5, border: 2 })
        )
      } catch {
        this.linkQr = ''
      }
    },
    downloadPacket () {
      if (!this.packet) return
      const name = 'recovery-request-' + this.effectiveTarget + '.json'
      const status = exportFile(name, JSON.stringify(this.packet, null, 2), 'application/json')
      if (status !== true) this.error = t('trusteeRequestPanel.downloadError')
    },
    authorityLabel (authority) {
      return describeAuthority(authority).summary
    },
    ownerKeyLabel (authority) {
      const key = authority?.key_auths?.[0]?.[0]
      return key ? t('trusteeRequestPanel.keyPrefix', { key }) : t('trusteeRequestPanel.accountAuthority')
    }
  }
}
</script>

<style scoped>
.recovery-trustee {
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

.recovery-trustee__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-trustee__copy,
.recovery-trustee__hint,
.recovery-trustee__note {
  margin: 0.5rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-trustee__target {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
  gap: 0.45rem;
  margin-top: 0.55rem;
}

.recovery-trustee__target > div {
  padding: 0.45rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.recovery-trustee__label {
  display: block;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.recovery-trustee__target strong {
  display: block;
  color: var(--c-text);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.recovery-trustee__create,
.recovery-trustee__incoming,
.recovery-trustee__file {
  margin-top: 0.7rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.recovery-trustee__section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: 0.35rem;
}

.recovery-trustee__section-head h3 {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.recovery-trustee__section-head span,
.recovery-trustee__section-head code {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.recovery-trustee__authority {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  margin-top: 0.35rem;
  padding: 0.45rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.recovery-trustee__authority span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.recovery-trustee__authority strong {
  color: var(--c-text);
  font-size: var(--fs-xs);
}

.recovery-trustee__key {
  color: var(--c-text-subtle);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.recovery-trustee__check {
  margin: 0.5rem 0 0;
  padding-left: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-trustee__note {
  margin-top: 0.55rem;
}

.recovery-trustee__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.55rem;
}

.recovery-trustee__link {
  margin-top: 0.45rem;
}

.recovery-trustee__qr {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin-top: 0.5rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.recovery-trustee__qr img {
  flex: none;
  width: 96px;
  height: 96px;
  padding: 4px;
  border-radius: var(--radius-sm);
  background: #fff;
}

.recovery-trustee__qr span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-trustee__note {
  width: 100%;
}

.recovery-trustee__meta {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.recovery-trustee__proof {
  margin-top: 0.55rem;
  padding: 0.5rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.recovery-trustee__proof--verified {
  border-color: color-mix(in srgb, var(--c-positive) 30%, transparent);
  background: color-mix(in srgb, var(--c-positive) 4%, transparent);
}

.recovery-trustee__proof--invalid {
  border-color: color-mix(in srgb, var(--c-negative) 32%, transparent);
  background: color-mix(in srgb, var(--c-negative) 5%, transparent);
}

.recovery-trustee__proof-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.recovery-trustee__challenge {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin-top: 0.35rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-shadow) 22%, transparent);
}

.recovery-trustee__challenge code {
  flex: 1;
  min-width: 0;
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.recovery-trustee__proof-signature {
  margin-top: 0.4rem;
}

.recovery-trustee__proof-signature :deep(textarea) {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
}

.recovery-trustee__proof-note {
  margin: 0.4rem 0 0;
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-trustee__proof-note--ok {
  color: var(--c-text-muted);
}

.recovery-trustee__proof-note--bad {
  color: var(--c-negative-soft);
}

.recovery-trustee__meta code {
  color: var(--c-text);
}

.recovery-trustee__error {
  margin-top: 0.45rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-negative) 6%, transparent);
  color: var(--c-negative-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-trustee__file :deep(.q-btn) {
  margin-right: 0.3rem;
}
</style>
