<template>
  <q-card flat bordered class="home-card recovery-drill">
    <q-card-section>
      <div class="recovery-drill__head">
        <div>
          <div class="recovery-card__eyebrow">Recovery drill</div>
          <h2 class="recovery-card__title">Prove you still hold an owner key</h2>
        </div>
        <q-badge :color="verified ? 'green-9' : 'grey-7'" :label="verified ? 'Key proven' : 'Not proven'" />
      </div>

      <p class="recovery-drill__copy">
        Sign the exact challenge below with an owner key in a tool you trust, then paste the signature. Banksia recovers the public key from the signature; it never asks for the private key.
      </p>

      <q-select
        v-model="source"
        :options="sources"
        emit-value
        map-options
        dense
        outlined
        label="Authority to prove"
        class="recovery-drill__source"
        @update:model-value="resetResult"
      >
        <template #option="scope">
          <q-item v-bind="scope.itemProps">
            <q-item-section>
              <q-item-label>{{ scope.opt.label }}</q-item-label>
              <q-item-label caption>{{ scope.opt.detail }}</q-item-label>
            </q-item-section>
          </q-item>
        </template>
      </q-select>

      <div class="recovery-drill__challenge">
        <div class="recovery-drill__challenge-head">
          <span>Challenge text</span>
          <q-btn flat dense no-caps color="primary" icon="content_copy" label="Copy" @click="copy(challenge, 'Challenge')" />
        </div>
        <code>{{ challenge }}</code>
      </div>

      <q-input
        v-model.trim="signature"
        type="textarea"
        autogrow
        dense
        outlined
        label="Signature (hex)"
        placeholder="Paste the signature produced by your owner-key tool"
        class="recovery-drill__signature"
        @update:model-value="resetResult"
      />

      <div class="recovery-drill__actions">
        <q-btn no-caps unelevated color="primary" icon="fact_check" label="Verify signature" :loading="busy" :disable="!signature" @click="verify" />
        <q-btn no-caps flat color="primary" icon="refresh" label="New challenge" @click="newChallenge" />
      </div>

      <div v-if="error" class="recovery-drill__error" role="alert">{{ error }}</div>
      <div v-else-if="result === true" class="recovery-drill__result recovery-drill__result--ok" role="status">
        <q-icon name="verified" size="17px" aria-hidden="true" />
        <span>Signature matches the selected owner authority.</span>
      </div>
      <div v-else-if="result === false" class="recovery-drill__result recovery-drill__result--bad" role="alert">
        <q-icon name="error" size="17px" aria-hidden="true" />
        <span>The signature does not match a key-based member of that authority.</span>
      </div>

      <div v-if="verified" class="recovery-drill__verified">
        <span>Last verified {{ verifiedLabel }}</span>
        <code>{{ shortKey(verified.publicKey) }}</code>
      </div>

      <p class="recovery-drill__note">
        Sign only this exact text. A signature is public and safe to paste; a private key is never safe to paste. Account-based owner authorities need their own signer and are not checked by this drill.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import { copyToClipboard } from 'quasar'
import moment from 'src/utils/time'
import { describeAuthority, shortKey } from 'src/services/account/accountRecovery'
import {
  buildRecoveryChallenge,
  verifyRecoveryChallenge
} from 'src/services/recovery/recoveryDrill'

export default {
  name: 'RecoveryDrillCard',
  props: {
    account: { type: Object, default: null },
    ownerHistory: { type: Array, default: () => [] },
    verified: { type: Object, default: null }
  },
  emits: ['verified'],
  data () {
    return {
      source: 'current',
      challenge: '',
      signature: '',
      result: null,
      error: '',
      busy: false
    }
  },
  computed: {
    sources () {
      const rows = [{
        value: 'current',
        label: 'Current owner authority',
        detail: describeAuthority(this.account?.owner).summary,
        authority: this.account?.owner || null
      }]
      for (const entry of (Array.isArray(this.ownerHistory) ? this.ownerHistory : [])) {
        if (!entry?.eligible) continue
        rows.push({
          value: entry.id,
          label: 'Previous owner authority',
          detail: describeAuthority(entry.previousOwnerAuthority).summary + ' · ' + Math.max(1, Math.ceil(entry.daysLeft || 0)) + ' days left',
          authority: entry.previousOwnerAuthority
        })
      }
      return rows
    },
    selectedSource () {
      return this.sources.find(row => row.value === this.source) || this.sources[0]
    },
    verifiedLabel () {
      return this.verified?.at ? moment.utc(this.verified.at).fromNow() : ''
    }
  },
  watch: {
    'account.name' () {
      this.newChallenge()
    },
    source () {
      this.resetResult()
    }
  },
  mounted () {
    this.newChallenge()
  },
  methods: {
    shortKey,
    newChallenge () {
      this.resetResult()
      this.signature = ''
      this.source = 'current'
      try {
        this.challenge = buildRecoveryChallenge({ account: this.account?.name || '' })
      } catch (error) {
        this.error = error?.message || 'Could not create a recovery challenge.'
        this.challenge = ''
      }
    },
    resetResult () {
      this.result = null
      this.error = ''
    },
    async verify () {
      this.resetResult()
      this.busy = true
      try {
        const outcome = await verifyRecoveryChallenge({
          challenge: this.challenge,
          signature: this.signature,
          authority: this.selectedSource?.authority
        })
        this.result = outcome.valid
        if (outcome.valid) {
          this.$emit('verified', {
            at: Date.now(),
            publicKey: outcome.matchedKey,
            authority: this.source === 'current' ? 'owner' : 'previous-owner',
            challenge: this.challenge
          })
        } else if (outcome.reason === 'no-key-authority') {
          this.error = 'That authority has no key-based members to verify. Account authorities need their own signer.'
        }
      } catch (error) {
        this.error = error?.message || 'Could not verify the signature.'
      } finally {
        this.busy = false
      }
    },
    copy (value, label) {
      copyToClipboard(String(value || ''))
      this.$q.notify({ type: 'positive', message: label + ' copied.' })
    }
  }
}
</script>

<style scoped>
.recovery-drill {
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

.recovery-drill__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-drill__copy,
.recovery-drill__note {
  margin: 0.5rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-drill__source {
  margin-top: 0.55rem;
}

.recovery-drill__challenge {
  margin-top: 0.55rem;
  padding: 0.45rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-shadow) 22%, transparent);
}

.recovery-drill__challenge-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.recovery-drill__challenge code {
  display: block;
  margin-top: 0.25rem;
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.recovery-drill__signature {
  margin-top: 0.55rem;
}

.recovery-drill__signature :deep(textarea) {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
}

.recovery-drill__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.5rem;
}

.recovery-drill__error,
.recovery-drill__result {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin-top: 0.5rem;
  padding: 0.4rem 0.5rem;
  border-radius: var(--radius-sm);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-drill__error,
.recovery-drill__result--bad {
  border: 1px solid color-mix(in srgb, var(--c-negative) 32%, transparent);
  background: color-mix(in srgb, var(--c-negative) 5%, transparent);
  color: var(--c-negative-soft);
}

.recovery-drill__result--ok {
  border: 1px solid color-mix(in srgb, var(--c-positive) 30%, transparent);
  background: color-mix(in srgb, var(--c-positive) 5%, transparent);
  color: var(--c-text-muted);
}

.recovery-drill__result--ok .q-icon {
  color: var(--c-positive);
}

.recovery-drill__verified {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: 0.45rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.recovery-drill__verified code {
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
</style>
