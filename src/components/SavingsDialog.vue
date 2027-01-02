<template>
  <wallet-action-dialog
    v-if="account !== undefined"
    :eyebrow="$t('savingsDialog.eyebrow')"
    :title="dialogTitle"
    icon="savings"
    :tone="tone"
    :close-label="$t('savingsDialog.closeAria', { title: dialogTitle })"
  >
    <div class="wa-stack">
      <div class="wa-note">
        <q-icon name="info_outline" size="16px" aria-hidden="true" />
        <span v-if="type === 'deposit'">
          {{ $t('savingsDialog.depositNote', { token: tokenName }) }}
          <template v-if="tokenName === 'HBD'">{{ $t('savingsDialog.hbdInterest') }}</template>
        </span>
        <span v-else>
          {{ $t('savingsDialog.withdrawNote') }}
        </span>
      </div>

      <div class="wa-summary-row">
        <span>{{ $t('savingsDialog.from') }}</span>
        <strong>@{{ username }}</strong>
      </div>

      <q-input
        v-model="to"
        outlined
        dense
        :label="$t('savingsDialog.toAccount')"
        class="wa-field"
        :hint="$t('savingsDialog.toAccountHint')"
      />

      <q-input
        v-model="amount"
        type="number"
        min="0"
        step="0.001"
        inputmode="decimal"
        outlined
        dense
        :label="$t('savingsDialog.amount')"
        class="wa-field wa-amount-input"
        :error="amountInvalid"
        :error-message="amountInvalid ? $t('savingsDialog.amountError') : ''"
      >
        <template #append>
          <q-btn
            flat
            dense
            no-caps
            color="primary"
            :label="$t('savingsDialog.max')"
            :disable="!sliderMax"
            :aria-label="$t('savingsDialog.useMax')"
            @click="useMax"
          />
          <span class="wa-suffix">{{ tokenName }}</span>
        </template>
      </q-input>

      <div class="wa-hint savings__balance">
        <q-icon name="account_balance_wallet" size="15px" aria-hidden="true" />
        <span>{{ balanceLabel }} <strong>{{ availableLabel }}</strong> {{ tokenName }}</span>
      </div>

      <q-slider
        v-if="sliderMax"
        :model-value="sliderValue"
        :min="0"
        :max="sliderMax"
        :step="0.001"
        label
        :label-value="$t('savingsDialog.sliderLabel', { token: tokenName, amount: sliderLabel })"
        color="primary"
        class="savings__slider"
        :aria-label="$t('savingsDialog.amountToMove')"
        @update:model-value="setSliderAmount"
      />

      <q-input
        v-model="memo"
        outlined
        dense
        :label="$t('savingsDialog.memo')"
        class="wa-field"
        :hint="$t('savingsDialog.memoHint')"
      />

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
        :color="tone"
        text-color="black"
        :icon="type === 'deposit' ? 'savings' : 'logout'"
        :label="buttonLabel"
        :disable="disableSend"
        @click="doTheThing()"
        v-close-popup
      />
    </template>
  </wallet-action-dialog>
</template>

<script>
import WalletActionDialog from 'components/wallet/WalletActionDialog.vue'
import { parseAssetAmount, nextRequestId } from 'src/services/signingInputs'
import { tidyNumber } from 'src/services/wallet/wallet'
import { t } from 'src/i18n'

export default {
  name: 'savingsDialog',
  components: { WalletActionDialog },
  data () {
    return {
      amount: '',
      memo: '',
      err: false,
      log: '',
      sent: false,
      to: this.username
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
    username: {
      type: String,
      required: true
    },
    precision: {
      type: Number,
      required: false,
      default: 3
    },
    type: {
      type: String,
      required: false,
      default: 'deposit'
    }
  },
  computed: {
    dialogTitle () {
      return this.type === 'deposit'
        ? t('savingsDialog.depositTitle', { token: this.tokenName })
        : t('savingsDialog.withdrawTitle', { token: this.tokenName })
    },
    tone () {
      return this.type === 'deposit' ? 'positive' : 'warning'
    },
    availableBalance () {
      if (this.network === 'hive' && this.tokenName === 'HIVE') {
        return parseFloat(this.account.balance.split(' ')[0])
      } else if (this.network === 'hive' && this.tokenName === 'HBD') {
        return parseFloat(this.account.hbd_balance.split(' ')[0])
      }
      return 0
    },
    availableSavings () {
      if (this.network === 'hive' && this.tokenName === 'HIVE') {
        return parseFloat(this.account.savings_balance.split(' ')[0])
      } else if (this.network === 'hive' && this.tokenName === 'HBD') {
        return parseFloat(this.account.savings_hbd_balance.split(' ')[0])
      }
      return 0
    },
    maxAmount () {
      return this.type === 'deposit' ? this.availableBalance : this.availableSavings
    },
    availableLabel () {
      return tidyNumber(this.maxAmount, this.precision)
    },
    balanceLabel () {
      return this.type === 'deposit' ? t('savingsDialog.available') : t('savingsDialog.savingsBalance')
    },
    sliderMax () {
      const value = Number(this.maxAmount)
      return Number.isFinite(value) && value > 0 ? value : 0
    },
    sliderValue () {
      const value = Number(this.amount)
      return Number.isFinite(value) && value > 0 ? value : 0
    },
    sliderLabel () {
      return tidyNumber(this.sliderValue, this.precision)
    },
    buttonLabel () {
      return this.type === 'deposit' ? t('savingsDialog.depositButton') : t('savingsDialog.withdrawButton')
    },
    parsedAmount () {
      return parseAssetAmount(this.amount, { precision: this.precision, max: this.maxAmount })
    },
    amountInvalid () {
      return Boolean(String(this.amount ?? '').trim()) && !this.parsedAmount
    },
    disableSend () {
      return !this.parsedAmount || !this.to
    },
    account () { return this.$hiveStore.accounts[this.username] },
    loggedInUser () { return this.$hiveStore.user.username },
    globalProps () { return this.$hiveStore.globalProps }
  },
  methods: {
    doTheThing () {
      if (this.type === 'deposit') {
        this.deposit()
      } else {
        this.withdraw()
      }
    },
    useMax () {
      const value = Number(this.maxAmount)
      if (!Number.isFinite(value) || value <= 0) return
      const factor = 10 ** this.precision
      this.amount = String(Math.floor(value * factor) / factor)
    },
    setSliderAmount (value) {
      this.amount = String(value)
    },
    deposit () {
      const amount = this.parsedAmount
      if (!amount) return
      this.$hiveStore.addToQueue([this.username, 'active', ['transfer_to_savings', { from: this.username, to: this.to, amount: amount + ' ' + this.tokenName, memo: this.memo }]])
    },
    withdraw () {
      const amount = this.parsedAmount
      if (!amount) return
      const requestId = nextRequestId()
      this.$hiveStore.addToQueue([this.username, 'active', ['transfer_from_savings', { from: this.username, to: this.to, request_id: requestId, amount: amount + ' ' + this.tokenName, memo: this.memo }]])
    }
  },
  mounted () {
    if (this.globalProps.empty) this.$hiveStore.getGlobalProps()
    if (this.$hiveStore.accounts[this.username] === undefined) this.$hiveStore.getAccount(this.username)
  }
}
</script>

<style scoped>
.savings__balance {
  margin-top: -0.25rem;
}

.savings__slider {
  margin: 0.1rem 0.25rem 0.2rem;
}
</style>
