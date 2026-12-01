<template>
  <q-card flat bordered class="home-card recovery-trustee">
    <q-card-section>
      <div class="recovery-trustee__head">
        <div>
          <div class="recovery-card__eyebrow">Trustee handoff</div>
          <h2 class="recovery-card__title">{{ incoming ? 'Recovery request' : 'Ask your trustee to file a request' }}</h2>
        </div>
        <q-badge :color="isTrustee ? 'green-9' : 'blue-grey-8'" :label="isTrustee ? 'You are the trustee' : 'Public-key link'" />
      </div>

      <p class="recovery-trustee__copy">
        A recovery request is filed by the listed recovery account with its active key. It expires after 24 hours. The trustee cannot complete recovery without you and a recent owner key.
      </p>

      <div class="recovery-trustee__target">
        <div>
          <span class="recovery-trustee__label">Account to recover</span>
          <strong>@{{ effectiveTarget || '—' }}</strong>
        </div>
        <div>
          <span class="recovery-trustee__label">Trustee</span>
          <strong>{{ effectiveRecovery ? '@' + effectiveRecovery : 'No recovery account set' }}</strong>
        </div>
      </div>

      <div v-if="incoming" class="recovery-trustee__incoming">
        <div class="recovery-trustee__section-head">
          <h3>Request details</h3>
          <code v-if="code">{{ code }}</code>
        </div>
        <p class="recovery-trustee__hint">
          Created {{ ageLabel }}. {{ expired ? 'This packet is older than the 24-hour request window; ask for a fresh one.' : 'File it promptly.' }}
        </p>
        <div class="recovery-trustee__authority">
          <span>New owner authority</span>
          <strong>{{ authorityLabel(incoming.o) }}</strong>
          <code class="recovery-trustee__key">{{ ownerKeyLabel(incoming.o) }}</code>
        </div>

        <ul class="recovery-trustee__check">
          <li>Verify the person’s identity out-of-band. The link proves only that someone chose this new owner key.</li>
          <li>Read the comparison code back to them: <strong>{{ code }}</strong>.</li>
          <li>Confirm they still hold a previous owner key from the last 30 days. Without it, the request cannot be completed.</li>
          <li>Never ask for or accept a private key.</li>
        </ul>
      </div>

      <div v-else class="recovery-trustee__create">
        <div class="recovery-trustee__section-head">
          <h3>New owner authority</h3>
          <span>Public keys only</span>
        </div>
        <p class="recovery-trustee__hint">
          Add a new owner public key you control. Generate one in the key tools first if you do not have one.
        </p>
        <authority-editor
          :authority="newOwnerAuthority"
          label="New owner authority"
          :account-name="effectiveTarget"
          @update:authority="newOwnerAuthority = $event"
        />
        <q-input
          v-model.trim="note"
          dense
          outlined
          label="Note for your trustee (optional)"
          maxlength="160"
          class="recovery-trustee__note"
        />
        <div class="recovery-trustee__actions">
          <q-btn no-caps outline color="primary" icon="link" label="Create request link" :loading="busy" @click="createLink" />
          <q-btn v-if="link" no-caps unelevated color="primary" icon="content_copy" label="Copy link" @click="copy(link, 'Recovery link')" />
        </div>
        <div v-if="error" class="recovery-trustee__error" role="alert">{{ error }}</div>
        <q-input v-if="link" :model-value="link" readonly outlined dense label="Recovery request link" class="recovery-trustee__link" />
        <div v-if="packet" class="recovery-trustee__meta">
          <span>Comparison code <code>{{ code }}</code></span>
          <span>{{ ageLabel }}</span>
          <q-btn flat dense no-caps color="primary" icon="download" label="Download packet" @click="downloadPacket" />
        </div>
        <p v-if="link" class="recovery-trustee__hint">
          Send this link to @{{ effectiveRecovery || 'your trustee' }} through a channel you already trust. It contains no private keys, but it does contain your new public owner key.
        </p>
      </div>

      <div v-if="packet" class="recovery-trustee__file">
        <div class="recovery-trustee__section-head">
          <h3>{{ isTrustee ? 'File the request' : 'Trustee action' }}</h3>
          <span v-if="isTrustee">Active authority</span>
        </div>
        <p v-if="!signedIn" class="recovery-trustee__hint">
          Sign in as @{{ effectiveRecovery || 'the recovery account' }} to file this request.
        </p>
        <p v-else-if="!isTrustee" class="recovery-trustee__hint">
          You are signed in as @{{ signedIn }}, not the listed trustee. Open the link with the trustee account or copy it to them.
        </p>
        <template v-else>
          <q-btn
            no-caps
            unelevated
            color="primary"
            icon="support_agent"
            label="Queue recovery request"
            :disable="expired || busy"
            :loading="busy"
            @click="fileRequest"
          />
          <q-btn
            v-if="hasExistingRequest"
            no-caps
            flat
            color="negative"
            icon="cancel"
            label="Queue cancel current request"
            :loading="busy"
            @click="cancelRequest"
          />
          <p class="recovery-trustee__hint">
            This queues a `request_account_recovery` operation. Review it in the signing queue before approving it.
          </p>
        </template>
      </div>

      <p class="recovery-trustee__note">
        The trustee is a trust relationship, not a password reset. Choose someone you can reach, keep their details current, and never give them your keys.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import { copyToClipboard, exportFile } from 'quasar'
import AuthorityEditor from 'src/components/recovery/AuthorityEditor.vue'
import { cloneAuthority } from 'src/services/recoveryOperations'
import { buildRequestAccountRecovery, buildCancelRecoveryRequest } from 'src/services/recoveryOperations'
import {
  buildRecoveryRequestLink,
  buildRecoveryRequestPacket,
  recoveryPacketAgeHours,
  recoveryPacketCode,
  recoveryPacketExpired
} from 'src/services/recoveryPacket'
import { describeAuthority } from 'src/services/accountRecovery'

const EMPTY_AUTHORITY = { weight_threshold: 1, key_auths: [], account_auths: [] }

export default {
  name: 'TrusteeRequestPanel',
  components: { AuthorityEditor },
  props: {
    account: { type: Object, default: null },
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
      code: '',
      error: '',
      busy: false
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
      if (hours === null) return 'unknown age'
      if (hours < 1) return 'less than an hour ago'
      if (hours < 24) return Math.round(hours) + ' hours ago'
      return Math.round(hours / 24) + ' days ago'
    }
  },
  watch: {
    incoming: {
      immediate: true,
      handler (value) {
        if (!value) return
        this.packet = value
        this.newOwnerAuthority = cloneAuthority(value.o)
        this.note = String(value.m || '')
        this.refreshDerived()
      }
    },
    'account.name' () {
      if (!this.incoming) this.reset()
    }
  },
  methods: {
    reset () {
      this.newOwnerAuthority = cloneAuthority(EMPTY_AUTHORITY)
      this.note = ''
      this.packet = null
      this.link = ''
      this.code = ''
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
        await this.refreshDerived()
      } catch (error) {
        this.error = error?.message || 'Could not create the recovery request link.'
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
    async fileRequest () {
      if (!this.packet) return
      this.error = ''
      this.busy = true
      try {
        const operation = buildRequestAccountRecovery({
          recoveryAccount: this.signedIn,
          accountToRecover: this.effectiveTarget,
          newOwnerAuthority: this.packet.o
        })
        this.$hiveStore.addToQueue([this.signedIn, 'active', operation])
        this.$q.notify({
          type: 'positive',
          message: 'Recovery request queued.',
          caption: 'Review it in the signing queue. It expires 24 hours after broadcast.'
        })
      } catch (error) {
        this.error = error?.message || 'Could not build the recovery request.'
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
        this.$q.notify({ type: 'positive', message: 'Recovery request cancellation queued.' })
      } catch (error) {
        this.error = error?.message || 'Could not build the cancellation.'
      } finally {
        this.busy = false
      }
    },
    copy (value, label) {
      copyToClipboard(String(value || ''))
      this.$q.notify({ type: 'positive', message: label + ' copied.' })
    },
    downloadPacket () {
      if (!this.packet) return
      const name = 'recovery-request-' + this.effectiveTarget + '.json'
      const status = exportFile(name, JSON.stringify(this.packet, null, 2), 'application/json')
      if (status !== true) this.error = 'The browser could not download the packet.'
    },
    authorityLabel (authority) {
      return describeAuthority(authority).summary
    },
    ownerKeyLabel (authority) {
      const key = authority?.key_auths?.[0]?.[0]
      return key ? 'Key ' + key : 'Account-based authority'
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
