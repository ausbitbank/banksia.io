<template>
  <wallet-action-dialog
    v-if="$hiveStore.accounts[username] !== undefined"
    :eyebrow="$t('transferDialog.eyebrow')"
    :title="$t('transferDialog.title', { token: tokenName })"
    icon="send"
    tone="primary"
    :close-label="$t('transferDialog.closeLabel', { token: tokenName })"
  >
    <div class="wa-stack">
      <div class="transfer__recipient-row">
        <user-search-box
          :username="toAccount"
          :label="$t('transferDialog.recipientAccount')"
          style="width: 100%; max-width: none"
          @selectUsername="setUsername"
        />
        <q-btn
          v-if="network === 'hive'"
          flat
          dense
          no-caps
          color="primary"
          icon="storefront"
          :label="$t('transferDialog.exchange')"
          :aria-label="$t('transferDialog.exchangeAria')"
        >
          <q-menu>
            <q-list dense separator style="min-width: 240px" role="group" :aria-label="$t('transferDialog.knownExchangesAria')">
              <q-item-label header>{{ $t('transferDialog.knownExchanges', { token: tokenName }) }}</q-item-label>
              <q-item
                v-for="ea in exchanges"
                :key="ea"
                clickable
                v-close-popup
                :aria-label="$t('transferDialog.sendToAria', { account: ea })"
                @click="setUsername(ea)"
              >
                <q-item-section avatar><q-icon name="account_balance" size="18px" /></q-item-section>
                <q-item-section>{{ ea }}</q-item-section>
              </q-item>
              <q-item v-if="!exchanges.length">
                <q-item-section class="text-faint">{{ $t('transferDialog.noKnownExchanges', { token: tokenName }) }}</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </div>

      <div>
        <q-input
          v-model="amount"
          type="number"
          min="0"
          step="0.001"
          inputmode="decimal"
          outlined
          dense
          :label="$t('transferDialog.amount')"
          class="wa-field wa-amount-input"
          :error="amountInvalid"
          :error-message="amountInvalid ? $t('transferDialog.amountInvalid') : ''"
        >
          <template #append>
            <q-btn
              flat
              dense
              no-caps
              color="primary"
              :label="$t('transferDialog.max')"
              :disable="!maxAmount"
              :aria-label="$t('transferDialog.useMaxAria')"
              @click="useMax"
            />
            <span class="wa-suffix">{{ tokenName }}</span>
          </template>
        </q-input>
      </div>

      <div class="wa-hint transfer__balance">
        <q-icon name="account_balance_wallet" size="15px" aria-hidden="true" />
        <span>{{ $t('transferDialog.available') }} <strong>{{ availableLabel }}</strong> {{ tokenName }}</span>
      </div>

      <div class="transfer__memo">
        <q-input
          v-model="memo"
          :label="$t('transferDialog.memo')"
          outlined
          dense
          autogrow
          clearable
          class="wa-field"
          maxlength="2048"
          :hint="$t('transferDialog.memoHint')"
        />
        <div class="transfer__secure" :class="{ 'is-on': encrypted }">
          <q-toggle
            v-model="encrypted"
            color="primary"
            :disable="!canEncryptMemo"
            :label="$t('transferDialog.encryptMemo')"
            :aria-label="$t('transferDialog.encryptMemoAria')"
          />
          <div class="wa-hint">
            <q-icon :name="encrypted ? 'lock' : 'lock_open'" size="15px" aria-hidden="true" />
            <span>{{ encryptionHint }}</span>
          </div>
        </div>
      </div>

      <div v-if="network === 'hive'" class="transfer__recurring">
        <q-toggle v-model="recurrent" color="primary" :label="$t('transferDialog.recurringPayment')" />
        <div v-if="recurrent" class="wa-card">
          <div class="wa-label">{{ $t('transferDialog.repeat') }}</div>
          <q-btn-toggle
            v-model="recurrentHours"
            no-caps
            rounded
            unelevated
            color="grey-9"
            toggle-color="primary"
            :options="recurrenceOptions"
            :aria-label="$t('transferDialog.recurrenceAria')"
          />
          <div class="transfer__recurring-fields">
            <q-input
              v-model.number="recurrentHours"
              type="number"
              min="1"
              outlined
              dense
              :label="$t('transferDialog.everyHours')"
              class="wa-field"
            />
            <q-input
              v-model.number="recurrentTimes"
              type="number"
              min="1"
              outlined
              dense
              :label="$t('transferDialog.payments')"
              class="wa-field"
            />
          </div>
          <div class="wa-summary-row">
            <span>{{ $t('transferDialog.eachPayment') }}</span>
            <strong>{{ amountLabel }}</strong>
          </div>
          <div class="wa-summary-row wa-summary-row--total">
            <span>{{ $t('transferDialog.totalCommitted') }}</span>
            <strong>{{ recurrentTotalLabel }}</strong>
          </div>
          <div class="wa-hint">
            <q-icon name="schedule" size="15px" aria-hidden="true" />
            <span>
              {{ $t('transferDialog.recurringHintBefore') }}
              <strong>{{ recurrentHours }}</strong> {{ $t('transferDialog.recurringHintBetween') }}
              <strong>{{ recurrentTimes }}</strong> {{ $t('transferDialog.recurringHintAfter') }}
            </span>
          </div>
          <div v-if="isExchange" class="wa-warning">
            <q-icon name="warning" size="16px" aria-hidden="true" />
            <span>{{ $t('transferDialog.exchangeRecurringWarning') }}</span>
          </div>
        </div>
      </div>

      <div v-if="isExchange && memo.trim() === ''" class="wa-warning">
        <q-icon name="warning" size="16px" aria-hidden="true" />
        <span>{{ $t('transferDialog.exchangeMemoWarning') }}</span>
      </div>
      <div v-if="toAccount === 'deepcrypto8' && memo.length !== 9" class="wa-warning">
        <q-icon name="warning" size="16px" aria-hidden="true" />
        <span>{{ $t('transferDialog.deepcryptoMemoWarning') }}</span>
      </div>
      <div v-if="blockedMemoPrefix" class="wa-warning">
        <q-icon name="warning" size="16px" aria-hidden="true" />
        <span>
          {{ $t('transferDialog.blockedMemoPrefix') }}
        </span>
      </div>

      <div v-if="log !== ''" class="wa-error" role="alert">
        <q-icon name="error_outline" size="16px" aria-hidden="true" />
        <span>{{ log }}</span>
      </div>
    </div>

    <template #actions>
      <q-btn flat no-caps color="grey" :label="$t('common.cancel')" v-close-popup />
      <q-btn
        unelevated
        no-caps
        color="primary"
        icon="send"
        :label="$t('transferDialog.send')"
        :disable="disableSendButton"
        @click="doTheThing()"
        v-close-popup
      />
    </template>
  </wallet-action-dialog>
</template>

<script>
import userSearchBox from 'components/UserSearchBox.vue'
import WalletActionDialog from 'components/wallet/WalletActionDialog.vue'
import { parseAssetAmount, hiveEngineOperation } from 'src/services/signingInputs'
import { tidyNumber } from 'src/services/wallet/wallet'
import {
  applyMemoEncryptionPrefix,
  hasMemoEncryptionPrefix,
  memoEncryptionAvailable,
  memoEncryptionUnavailableReason
} from 'src/services/memoEncryption'

export default {
  name: 'transferDialog',
  components: { userSearchBox, WalletActionDialog },
  data () {
    return {
      toAccount: this.to,
      amount: '',
      memo: '',
      err: false,
      log: '',
      sent: false,
      encrypted: false,
      recurrent: false,
      recurrentHours: 24,
      recurrentTimes: 30,
      exchangesSupport: [
        { account: 'deepcrypto8', tokens: ['HIVE'] },
        { account: 'binance-hot', tokens: [] },
        { account: 'huobi-pro', tokens: ['HIVE'] },
        { account: 'huobi-withdrawal', tokens: [] },
        { account: 'blocktrades', tokens: ['HIVE', 'HBD'] },
        { account: 'mxchive', tokens: ['HIVE'] },
        { account: 'user.dunamu', tokens: ['HIVE', 'HBD'] },
        { account: 'probithive', tokens: ['HIVE'] }
      ]
    }
  },
  props: {
    tokenName: {
      type: String,
      required: true
    },
    network: {
      type: String,
      required: false,
      default: 'hive'
    },
    balance: {
      type: Number,
      required: false,
      default: null
    },
    username: {
      type: String,
      required: true
    },
    precision: {
      type: Number,
      required: false,
      default: 3
    },
    to: {
      type: String,
      required: false,
      default: ''
    }
  },
  computed: {
    loginType () {
      return this.$hiveStore.user.loginType || ''
    },
    exchanges () {
      return this.exchangesSupport
        .filter(exchange => exchange.tokens.includes(this.tokenName))
        .map(exchange => exchange.account)
    },
    isExchange () {
      return this.exchanges.includes(this.toAccount)
    },
    canEncryptMemo () {
      // Only SmartLock turns the leading `#` into a real encrypted memo. For
      // Keychain/HiveAuth (and Hive-Engine or recurrent transfers) the memo is
      // public, so the toggle must not promise otherwise.
      const loginType = this.loginType || this.$hiveStore?.user?.loginType || ''
      return memoEncryptionAvailable({
        network: this.network,
        recurrent: this.recurrent,
        loginType,
        isExchange: this.isExchange
      })
    },
    encryptionUnavailableReason () {
      const loginType = this.loginType || this.$hiveStore?.user?.loginType || ''
      return memoEncryptionUnavailableReason({
        network: this.network,
        recurrent: this.recurrent,
        loginType,
        isExchange: this.isExchange
      })
    },
    encryptionHint () {
      if (!this.canEncryptMemo) return this.encryptionUnavailableReason
      if (this.encrypted) return this.$t('transferDialog.encryptedHint')
      return this.$t('transferDialog.publicHint')
    },
    blockedMemoPrefix () {
      const loginType = this.loginType || this.$hiveStore?.user?.loginType || ''
      return loginType === 'smartlock' &&
        !this.canEncryptMemo &&
        hasMemoEncryptionPrefix(this.memo)
    },
    availableBalance () {
      if (this.network === 'hive' && this.tokenName === 'HIVE') {
        return this.$hiveStore.accounts[this.username].balance.split(' ')[0]
      } else if (this.network === 'hive' && this.tokenName === 'HBD') {
        return this.$hiveStore.accounts[this.username].hbd_balance.split(' ')[0]
      }
      return null
    },
    maxAmount () {
      if (this.balance !== null && this.balance !== undefined) return this.balance
      if (this.availableBalance !== null && this.availableBalance !== undefined) return this.availableBalance
      return null
    },
    availableLabel () {
      return tidyNumber(this.maxAmount, 3)
    },
    parsedAmount () {
      return parseAssetAmount(this.amount, { precision: this.precision, max: this.maxAmount })
    },
    amountInvalid () {
      return Boolean(String(this.amount ?? '').trim()) && !this.parsedAmount
    },
    amountLabel () {
      return this.parsedAmount ? tidyNumber(this.parsedAmount, this.precision) + ' ' + this.tokenName : '—'
    },
    recurrentTotalLabel () {
      if (!this.parsedAmount) return '—'
      const total = Number(this.parsedAmount) * Number(this.recurrentTimes)
      if (!Number.isFinite(total)) return '—'
      return tidyNumber(total, this.precision) + ' ' + this.tokenName
    },
    recurrenceOptions () {
      return [
        { label: this.$t('transferDialog.recurrenceDaily'), value: 24 },
        { label: this.$t('transferDialog.recurrenceWeekly'), value: 168 },
        { label: this.$t('transferDialog.recurrenceMonthly'), value: 720 }
      ]
    },
    disableSendButton () {
      if (!this.toAccount || this.toAccount === null) return true
      if (this.recurrent && this.isExchange) return true
      if (!this.parsedAmount) return true
      if (this.isExchange && this.memo.trim() === '') return true
      if (this.encrypted && this.memo.replace(/^#/, '').trim() === '') return true
      if (this.blockedMemoPrefix) return true
      return false
    }
  },
  watch: {
    canEncryptMemo (value) {
      if (!value) {
        if (this.encrypted) {
          this.encrypted = false
          this.memo = applyMemoEncryptionPrefix(this.memo, false)
        }
        return
      }
      if (hasMemoEncryptionPrefix(this.memo)) this.encrypted = true
    },
    encrypted (value) {
      if (!this.canEncryptMemo) {
        if (value) this.encrypted = false
        return
      }
      this.memo = applyMemoEncryptionPrefix(this.memo, value)
    },
    memo (value) {
      if (!this.canEncryptMemo) return
      const hasPrefix = hasMemoEncryptionPrefix(value)
      if (hasPrefix !== this.encrypted) this.encrypted = hasPrefix
    }
  },
  methods: {
    doTheThing () {
      if (this.recurrent && this.network === 'hive') {
        this.recurrentTransfer()
      } else {
        this.transfer()
      }
    },
    setUsername (u) { this.toAccount = u },
    useMax () {
      if (this.maxAmount === null || this.maxAmount === undefined) return
      const value = Number(this.maxAmount)
      if (Number.isFinite(value) && value > 0) this.amount = String(value)
    },
    recurrentTransfer () {
      const amount = this.parsedAmount
      if (!amount) return
      this.$hiveStore.addToQueue([this.username, 'active', ['recurrent_transfer', { to: this.toAccount, from: this.username, amount: amount + ' ' + this.tokenName, memo: this.memo, recurrence: this.recurrentHours, executions: this.recurrentTimes, extensions: [] }]])
    },
    transfer () {
      if (this.network === 'hive') {
        this.transferHive()
      } else if (this.network === 'hiveEngine') {
        this.transferHiveEngine()
      }
    },
    transferHive () {
      const amount = this.parsedAmount
      if (!amount) return
      this.$hiveStore.addToQueue([this.username, 'active', ['transfer', { to: this.toAccount, from: this.username, amount: amount + ' ' + this.tokenName, memo: this.memo }]])
    },
    transferHiveEngine () {
      const amount = this.parsedAmount
      if (!amount) return
      const operation = hiveEngineOperation(this.username, 'tokens', 'transfer', {
        symbol: this.tokenName,
        to: this.toAccount,
        quantity: amount,
        memo: this.memo
      })
      this.$hiveStore.addToQueue([this.username, 'active', operation])
    }
  },
  mounted () {
    if (this.$hiveStore.accounts[this.username] === undefined) {
      this.$hiveStore.getAccount(this.username)
    }
  }
}
</script>

<style scoped>
.transfer__recipient-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.transfer__recipient-row > :first-child {
  flex: 1;
  min-width: 0;
}

.transfer__balance {
  margin-top: -0.25rem;
}

.transfer__memo,
.transfer__recurring {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.transfer__secure {
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.transfer__secure.is-on {
  border-color: color-mix(in srgb, var(--c-primary) 35%, transparent);
  background: color-mix(in srgb, var(--c-primary) 5%, transparent);
}

.transfer__recurring-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.4rem;
}

@media (max-width: 420px) {
  .transfer__recipient-row {
    flex-direction: column;
    align-items: stretch;
  }

  .transfer__recipient-row > :last-child {
    align-self: flex-start;
  }

  .transfer__recurring-fields {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
