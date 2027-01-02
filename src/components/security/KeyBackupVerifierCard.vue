<template>
  <q-card flat bordered class="security-card key-backup-verifier-card">
    <q-card-section>
      <div class="security-card__head">
        <div>
          <div class="security-card__eyebrow">{{ $t('keyBackupVerifierCard.eyebrow') }}</div>
          <h3 class="security-card__title">{{ $t('keyBackupVerifierCard.title') }}</h3>
        </div>
      </div>

      <p class="security-card__hint">
        {{ $t('keyBackupVerifierCard.hint') }}
      </p>

      <div class="key-backup-verifier-card__controls">
        <q-input
          v-model.trim="accountName"
          dense
          outlined
          :label="$t('keyBackupVerifierCard.accountLabel')"
          :placeholder="$t('passkeyApprovals.placeholderAccount')"
          :disable="busy"
          @update:model-value="resetResult"
        />
        <q-file
          v-model="file"
          dense
          outlined
          accept=".json,.txt,application/json,text/plain"
          :label="$t('keyBackupVerifierCard.fileLabel')"
          :disable="busy"
          @update:model-value="resetResult"
        />
      </div>

      <q-btn
        unelevated
        no-caps
        color="primary"
        icon="verified_user"
        :label="$t('keyBackupVerifierCard.verifyButton')"
        :loading="busy"
        :disable="!file"
        @click="verify"
      />

      <q-banner v-if="error" dense rounded class="bg-red-1 text-negative q-mt-md" role="alert">
        {{ error }}
      </q-banner>

      <template v-if="result">
        <div class="key-backup-verifier-card__summary q-mt-md" role="status">
          <q-badge :color="result.match ? 'positive' : 'warning'" :label="result.match ? $t('keyBackupVerifierCard.match') : $t('keyBackupVerifierCard.needsAttention')" />
          <span v-if="result.account">{{ $t('keyBackupVerifierCard.accountValue', { account: '@' + result.account }) }}</span>
          <span>{{ $t('keyBackupVerifierCard.formatValue', { format: result.format || $t('keyBackupVerifierCard.unknownFormat') }) }}</span>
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
                {{ $t('keyBackupVerifierCard.backupPublicKey', { key: row.backupPublicKey }) }}
              </q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
      </template>

      <p class="security-card__hint">
        {{ $t('keyBackupVerifierCard.localOnlyHint') }}
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import { t } from 'src/i18n'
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
        if (this.file.size > 1024 * 1024) throw new Error(t('keyBackupVerifierCard.errorTooLarge'))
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
                  warnings: [...result.warnings, t('keyBackupVerifierCard.notFoundOnChain', { account: '@' + result.account })]
                }
              }
            }
          } catch {
            result = {
              ...result,
              warnings: [...result.warnings, t('keyBackupVerifierCard.errorChainLoad')]
            }
          }
          if (chainChecked) {
            result = await verifyBackupText(text, { account, accountName: this.accountName })
          }
        }
        this.result = result
        if (!result.valid) this.error = result.error || t('keyBackupVerifierCard.errorVerify')
      } catch (error) {
        this.error = error?.message || t('keyBackupVerifierCard.errorVerify')
      } finally {
        this.busy = false
      }
    }
  }
}
</script>
