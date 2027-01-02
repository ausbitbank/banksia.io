<template>
  <q-card flat bordered class="home-card recovery-keys">
    <q-card-section>
      <div class="recovery-keys__head">
        <div>
          <div class="recovery-card__eyebrow">{{ $t('accountKeyToolCard.eyebrow') }}</div>
          <h2 class="recovery-card__title">{{ $t('accountKeyToolCard.title') }}</h2>
        </div>
        <q-btn flat dense no-caps color="primary" icon="gavel" :label="$t('accountKeyToolCard.witnessSigningKey')" to="/witness" />
      </div>

      <p class="recovery-keys__copy">
        {{ $t('accountKeyToolCard.intro') }}
      </p>

      <div class="recovery-keys__actions">
        <q-btn no-caps outline color="primary" icon="vpn_key" :label="$t('accountKeyToolCard.generateOwner')" :loading="loading === 'owner'" @click="generateOwner" />
        <q-btn no-caps outline color="primary" icon="key" :label="$t('accountKeyToolCard.generateFull')" :loading="loading === 'full'" @click="generateFull" />
      </div>

      <div v-if="error" class="recovery-keys__error" role="alert">{{ error }}</div>

      <div v-if="generated" class="recovery-keys__result">
        <div class="recovery-keys__result-head">
          <strong>{{ generated.mode === 'full' ? $t('accountKeyToolCard.newKeySet') : $t('accountKeyToolCard.newOwnerKeypair') }}</strong>
          <q-toggle v-model="reveal" dense :label="$t('accountKeyToolCard.showPrivateKeys')" color="negative" />
        </div>

        <ul class="recovery-keys__rows">
          <li v-for="row in visibleRows" :key="row.label" class="recovery-keys__row" :class="{ 'recovery-keys__row--secret': row.secret }">
            <span class="recovery-keys__label">{{ row.label }}</span>
            <code class="recovery-keys__value">{{ row.value }}</code>
            <q-btn dense flat round icon="content_copy" :aria-label="$t('accountKeyToolCard.copyLabel', { label: row.label })" @click="copy(row.value, row.label)" />
          </li>
        </ul>

        <p v-if="!reveal && hasSecrets" class="recovery-keys__hint">
          {{ $t('accountKeyToolCard.hiddenHint') }}
        </p>

        <div class="recovery-keys__actions">
          <q-btn no-caps outline color="primary" icon="download" :label="$t('accountKeyToolCard.downloadBackup')" @click="download" />
          <q-btn v-if="generated.mode === 'full'" no-caps outline color="primary" icon="img:/statics/hive-keychain.svg" :label="$t('accountKeyToolCard.importToKeychain')" :loading="importing" @click="importKeychain" />
        </div>

        <q-checkbox
          v-if="reveal"
          v-model="confirmedSaved"
          class="recovery-keys__confirm"
          :label="$t('accountKeyToolCard.confirmSaved')"
        />

        <div class="recovery-keys__use">
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="arrow_forward"
            :label="generated.mode === 'full' ? $t('accountKeyToolCard.useKeySet') : $t('accountKeyToolCard.useOwnerKey')"
            :disable="!confirmedSaved"
            @click="useGenerated"
          />
          <span>{{ $t('accountKeyToolCard.noBroadcast') }}</span>
        </div>
      </div>

      <p class="recovery-keys__note">
        {{ $t('accountKeyToolCard.note') }}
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
import { t } from 'src/i18n'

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
          { label: t('accountKeyToolCard.ownerPublicKey'), value: this.generated.publicKey, secret: false },
          { label: t('accountKeyToolCard.ownerPrivateKey'), value: this.generated.privateKey, secret: true }
        ]
      }
      const { privateKeys, publicKeys, password } = this.generated
      return [
        { label: t('accountKeyToolCard.masterPassword'), value: password, secret: true },
        { label: t('accountKeyToolCard.ownerPublicKey'), value: publicKeys.owner, secret: false },
        { label: t('accountKeyToolCard.ownerPrivateKey'), value: privateKeys.owner, secret: true },
        { label: t('accountKeyToolCard.activePublicKey'), value: publicKeys.active, secret: false },
        { label: t('accountKeyToolCard.activePrivateKey'), value: privateKeys.active, secret: true },
        { label: t('accountKeyToolCard.postingPublicKey'), value: publicKeys.posting, secret: false },
        { label: t('accountKeyToolCard.postingPrivateKey'), value: privateKeys.posting, secret: true },
        { label: t('accountKeyToolCard.memoPublicKey'), value: publicKeys.memo, secret: false },
        { label: t('accountKeyToolCard.memoPrivateKey'), value: privateKeys.memo, secret: true }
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
        this.error = error?.message || t('accountKeyToolCard.generateOwnerError')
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
        this.error = error?.message || t('accountKeyToolCard.generateKeySetError')
      } finally {
        this.loading = ''
      }
    },
    copy (value, label) {
      copyToClipboard(String(value || ''))
      this.$q.notify({ type: 'positive', message: t('accountKeyToolCard.copied', { label }) })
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
      if (status !== true) this.error = t('accountKeyToolCard.downloadFailed')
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
