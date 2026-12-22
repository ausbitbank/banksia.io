<template>
  <q-card flat bordered class="home-card recovery-keys">
    <q-card-section>
      <div class="recovery-keys__head">
        <div>
          <div class="recovery-card__eyebrow">Key tools</div>
          <h2 class="recovery-card__title">Generate fresh keys</h2>
        </div>
        <q-btn flat dense no-caps color="primary" icon="gavel" label="Witness signing key" to="/witness" />
      </div>

      <p class="recovery-keys__copy">
        Keys are generated in this browser and never stored by Banksia. A new owner key or full key set is only useful once an owner-capable tool broadcasts the matching authority change.
      </p>

      <div class="recovery-keys__actions">
        <q-btn no-caps outline color="primary" icon="vpn_key" label="Generate owner key" :loading="loading === 'owner'" @click="generateOwner" />
        <q-btn no-caps outline color="primary" icon="key" label="Generate full key set" :loading="loading === 'full'" @click="generateFull" />
      </div>

      <div v-if="error" class="recovery-keys__error" role="alert">{{ error }}</div>

      <div v-if="generated" class="recovery-keys__result">
        <div class="recovery-keys__result-head">
          <strong>{{ generated.mode === 'full' ? 'New account key set' : 'New owner keypair' }}</strong>
          <q-toggle v-model="reveal" dense label="Show private keys" color="negative" />
        </div>

        <ul class="recovery-keys__rows">
          <li v-for="row in visibleRows" :key="row.label" class="recovery-keys__row" :class="{ 'recovery-keys__row--secret': row.secret }">
            <span class="recovery-keys__label">{{ row.label }}</span>
            <code class="recovery-keys__value">{{ row.value }}</code>
            <q-btn dense flat round icon="content_copy" :aria-label="'Copy ' + row.label" @click="copy(row.value, row.label)" />
          </li>
        </ul>

        <p v-if="!reveal && hasSecrets" class="recovery-keys__hint">
          Private keys are hidden. Reveal only when you are ready to save them offline.
        </p>

        <div class="recovery-keys__actions">
          <q-btn no-caps outline color="primary" icon="download" label="Download backup" @click="download" />
          <q-btn v-if="generated.mode === 'full'" no-caps outline color="primary" icon="img:/statics/hive-keychain.svg" label="Import active/posting/memo to Keychain" :loading="importing" @click="importKeychain" />
        </div>

        <q-checkbox
          v-if="reveal"
          v-model="confirmedSaved"
          class="recovery-keys__confirm"
          label="I saved the private key material in a secure place"
        />

        <div class="recovery-keys__use">
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="arrow_forward"
            :label="generated.mode === 'full' ? 'Use this key set in the owner handoff' : 'Use this owner key in the handoff'"
            :disable="!confirmedSaved"
            @click="useGenerated"
          />
          <span>This does not sign or broadcast anything.</span>
        </div>
      </div>

      <p class="recovery-keys__note">
        Never paste an owner private key into a site you do not trust. Prefer a downloadable offline signer or an owner-capable wallet.
      </p>

      <key-backup-verifier-card :account="account" class="q-mt-md" />
    </q-card-section>
  </q-card>
</template>

<script>
import { copyToClipboard, exportFile } from 'quasar'
import { createAccountKeySet, createRandomKeypair } from 'src/services/keyTools'
import { authorityFromPublicKey } from 'src/services/recovery/recoveryOperations'
import { importKeysToKeychain } from 'src/services/keychainAccounts'
import KeyBackupVerifierCard from 'src/components/security/KeyBackupVerifierCard.vue'

export default {
  name: 'AccountKeyToolCard',
  components: { KeyBackupVerifierCard },
  props: {
    account: { type: Object, default: null }
  },
  emits: ['use-owner', 'use-key-set'],
  data () {
    return {
      generated: null,
      loading: '',
      importing: false,
      reveal: false,
      confirmedSaved: false,
      error: ''
    }
  },
  watch: {
    reveal (value) {
      if (!value) this.confirmedSaved = false
    },
    'account.name' () {
      this.generated = null
      this.reset()
    }
  },
  computed: {
    hasSecrets () {
      return this.rows.some(row => row.secret)
    },    rows () {
      if (!this.generated) return []
      if (this.generated.mode === 'owner') {
        return [
          { label: 'Owner public key', value: this.generated.publicKey, secret: false },
          { label: 'Owner private key', value: this.generated.privateKey, secret: true }
        ]
      }
      const { privateKeys, publicKeys, password } = this.generated
      return [
        { label: 'Master password', value: password, secret: true },
        { label: 'Owner public key', value: publicKeys.owner, secret: false },
        { label: 'Owner private key', value: privateKeys.owner, secret: true },
        { label: 'Active public key', value: publicKeys.active, secret: false },
        { label: 'Active private key', value: privateKeys.active, secret: true },
        { label: 'Posting public key', value: publicKeys.posting, secret: false },
        { label: 'Posting private key', value: privateKeys.posting, secret: true },
        { label: 'Memo public key', value: publicKeys.memo, secret: false },
        { label: 'Memo private key', value: privateKeys.memo, secret: true }
      ]
    },
    visibleRows () {
      return this.reveal ? this.rows : this.rows.filter(row => !row.secret)
    }
  },
  methods: {
    reset () {
      this.reveal = false
      this.confirmedSaved = false
      this.error = ''
    },
    async generateOwner () {
      this.loading = 'owner'
      this.reset()
      try {
        const pair = await createRandomKeypair()
        this.generated = { mode: 'owner', ...pair }
      } catch (error) {
        this.error = error?.message || 'Could not generate an owner key.'
      } finally {
        this.loading = ''
      }
    },
    async generateFull () {
      this.loading = 'full'
      this.reset()
      try {
        this.generated = {
          mode: 'full',
          ...(await createAccountKeySet(this.account?.name || ''))
        }
      } catch (error) {
        this.error = error?.message || 'Could not generate an account key set.'
      } finally {
        this.loading = ''
      }
    },
    copy (value, label) {
      copyToClipboard(String(value || ''))
      this.$q.notify({ type: 'positive', message: label + ' copied.' })
    },
    download () {
      const name = (this.account?.name || 'account') + '-recovery-keys.json'
      const payload = {
        account: this.account?.name || '',
        mode: this.generated.mode,
        createdAt: new Date().toISOString(),
        public: this.rows.filter(row => !row.secret),
        private: this.rows.filter(row => row.secret)
      }
      const status = exportFile(name, JSON.stringify(payload, null, 2), 'application/json')
      if (status !== true) this.error = 'The browser could not download the backup.'
    },
    async importKeychain () {
      if (this.generated?.mode !== 'full') return
      this.importing = true
      try {
        const result = await importKeysToKeychain({
          username: this.account?.name || this.generated.username,
          active: this.generated.privateKeys.active,
          posting: this.generated.privateKeys.posting,
          memo: this.generated.privateKeys.memo
        })
        this.$q.notify({
          type: result.success ? 'positive' : 'negative',
          message: result.message
        })
      } finally {
        this.importing = false
      }
    },
    useGenerated () {
      if (!this.confirmedSaved) return
      if (this.generated.mode === 'owner') {
        this.$emit('use-owner', {
          publicKey: this.generated.publicKey,
          authority: authorityFromPublicKey(this.generated.publicKey),
          privateKey: this.generated.privateKey
        })
        return
      }
      this.$emit('use-key-set', {
        owner: this.generated.owner,
        active: this.generated.active,
        posting: this.generated.posting,
        memoKey: this.generated.memoKey,
        privateKeys: this.generated.privateKeys,
        publicKeys: this.generated.publicKeys,
        password: this.generated.password
      })
    }
  }
}
</script>

<style scoped>
.recovery-keys {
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

.recovery-keys__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-keys__copy,
.recovery-keys__note,
.recovery-keys__hint {
  margin: 0.55rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-keys__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-top: 0.6rem;
}

.recovery-keys__error {
  margin-top: 0.55rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-negative) 6%, transparent);
  color: var(--c-negative-soft);
  font-size: var(--fs-2xs);
}

.recovery-keys__result {
  margin-top: 0.75rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.recovery-keys__result-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-keys__result-head strong {
  color: var(--c-text);
  font-size: var(--fs-xs);
}

.recovery-keys__rows {
  margin: 0.5rem 0 0;
  padding: 0;
  list-style: none;
}

.recovery-keys__row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
  padding: 0.25rem 0;
  border-top: 1px solid color-mix(in srgb, var(--c-text) 5%, transparent);
}

.recovery-keys__row:first-child {
  border-top: 0;
}

.recovery-keys__row--secret .recovery-keys__value {
  color: var(--c-negative-soft);
}

.recovery-keys__label {
  flex: none;
  width: 8.6rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.recovery-keys__value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  padding: 0.08rem 0.3rem;
  border: 1px solid color-mix(in srgb, var(--c-text) 8%, transparent);
  border-radius: 4px;
  background: color-mix(in srgb, var(--c-shadow) 22%, transparent);
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.recovery-keys__confirm {
  margin-top: 0.4rem;
}

.recovery-keys__use {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.55rem;
}

.recovery-keys__use span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}
</style>
