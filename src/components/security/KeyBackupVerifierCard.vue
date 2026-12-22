<template>
  <q-card flat bordered class="security-card key-backup-verifier-card">
    <q-card-section>
      <div class="security-card__head">
        <div>
          <div class="security-card__eyebrow">Local verification</div>
          <h3 class="security-card__title">Verify a key backup file</h3>
        </div>
      </div>

      <p class="security-card__hint">
        Checks a local Banksia key backup against the current on-chain authorities. Parsing, key derivation and comparison happen in this tab; nothing is uploaded, displayed as a private key, or signed.
      </p>

      <div class="key-backup-verifier-card__controls">
        <q-input
          v-model.trim="accountName"
          dense
          outlined
          label="Account name (optional)"
          placeholder="alice"
          :disable="busy"
          @update:model-value="resetResult"
        />
        <q-file
          v-model="file"
          dense
          outlined
          accept=".json,.txt,application/json,text/plain"
          label="Local key backup file"
          :disable="busy"
          @update:model-value="resetResult"
        />
      </div>

      <q-btn
        unelevated
        no-caps
        color="primary"
        icon="verified_user"
        label="Verify backup locally"
        :loading="busy"
        :disable="!file"
        @click="verify"
      />

      <q-banner v-if="error" dense rounded class="bg-red-1 text-negative q-mt-md" role="alert">
        {{ error }}
      </q-banner>

      <template v-if="result">
        <div class="key-backup-verifier-card__summary q-mt-md" role="status">
          <q-badge :color="result.match ? 'positive' : 'warning'" :label="result.match ? 'Matches on-chain keys' : 'Needs attention'" />
          <span v-if="result.account">Account @{{ result.account }}</span>
          <span>Format: {{ result.format || 'unknown' }}</span>
        </div>

        <q-banner v-for="warning in result.warnings" :key="warning" dense rounded class="bg-orange-1 text-orange-10 q-mt-sm" role="status">
          {{ warning }}
        </q-banner>

        <q-list dense separator class="q-mt-sm">
          <q-item v-for="row in result.roles" :key="row.role">
            <q-item-section avatar>
              <q-icon :name="iconFor(row.status)" :color="colorFor(row.status)" />
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ row.label }} — {{ row.status }}</q-item-label>
              <q-item-label caption>{{ row.message }}</q-item-label>
              <q-item-label v-if="row.backupPublicKey" caption class="key-backup-verifier-card__key">
                Backup public key: {{ row.backupPublicKey }}
              </q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
      </template>

      <p class="security-card__hint">
        The backup file is read into memory for this check only. Private keys are never shown, stored, or sent to a server.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import { verifyBackupText } from 'src/services/security/keyBackupVerifier'

export default {
  name: 'KeyBackupVerifierCard',
  props: {
    account: { type: Object, default: null }
  },
  data () {
    return {
      file: null,
      accountName: '',
      busy: false,
      error: '',
      result: null
    }
  },
  methods: {
    resetResult () {
      this.error = ''
      this.result = null
    },
    colorFor (status) {
      if (status === 'match') return 'positive'
      if (status === 'mismatch') return 'negative'
      return 'grey-7'
    },
    iconFor (status) {
      if (status === 'match') return 'check_circle'
      if (status === 'mismatch') return 'error'
      return 'help_outline'
    },
    async verify () {
      if (!this.file || this.busy) return
      this.busy = true
      this.error = ''
      this.result = null
      try {
        if (this.file.size > 1024 * 1024) throw new Error('That backup file is too large to be a Banksia key backup.')
        const text = await this.file.text()
        let account = this.account
        let result = await verifyBackupText(text, { account, accountName: this.accountName })
        if (result.valid && result.account) {
          // Compare against fresh on-chain authorities whenever a name is known.
          let chainChecked = false
          try {
            const api = this.$hive?.api
            if (api?.getAccountsAsync) {
              const rows = await api.getAccountsAsync([result.account])
              chainChecked = true
              account = rows?.length ? rows[0] : null
              if (!account) {
                result = {
                  ...result,
                  warnings: [...result.warnings, '@' + result.account + ' was not found on-chain; only local key consistency was checked.']
                }
              }
            }
          } catch {
            result = {
              ...result,
              warnings: [...result.warnings, 'On-chain authorities could not be loaded; only local key consistency was checked.']
            }
          }
          if (chainChecked) {
            result = await verifyBackupText(text, { account, accountName: this.accountName })
          }
        }
        this.result = result
        if (!result.valid) this.error = result.error || 'The backup file could not be verified.'
      } catch (error) {
        this.error = error?.message || 'The backup file could not be verified.'
      } finally {
        this.busy = false
      }
    }
  }
}
</script>
