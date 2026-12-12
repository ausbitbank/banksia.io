<template>
  <wallet-action-dialog
    v-if="$hiveStore.accounts[username] !== undefined"
    :eyebrow="network === 'hive' ? 'Staking' : 'Hive Engine'"
    :title="dialogTitle"
    icon="bolt"
    tone="positive"
    :close-label="'Close ' + dialogTitle + ' dialog'"
  >
    <div class="wa-stack">
      <div class="wa-note">
        <q-icon name="info_outline" size="16px" aria-hidden="true" />
        <span v-if="network === 'hive'">
          Powering up converts liquid HIVE into Hive Power (HP). HP gives you voting
          power and earns staking rewards.
        </span>
        <span v-else>
          Staking {{ tokenName }} earns token rewards. Unstaking may have a cooldown
          before the tokens become liquid again.
        </span>
      </div>

      <user-search-box
        :username="toAccount"
        :label="network === 'hive' ? 'Power up to' : 'Stake to'"
        style="width: 100%; max-width: none"
        @selectUsername="setUsername"
      />

      <div v-if="isOtherAccount" class="wa-note">
        <q-icon name="info_outline" size="16px" aria-hidden="true" />
        <span>This powers up <strong>@{{ toAccount }}</strong>, not your own account.</span>
      </div>

      <q-input
        v-model="amount"
        type="number"
        min="0"
        step="0.001"
        inputmode="decimal"
        outlined
        dense
        label="Amount"
        class="wa-field wa-amount-input"
        :error="amountInvalid"
        :error-message="amountInvalid ? 'Enter a positive amount without commas.' : ''"
      >
        <template #append>
          <q-btn
            flat
            dense
            no-caps
            color="primary"
            label="Max"
            :disable="!sliderMax"
            aria-label="Use available balance"
            @click="useMax"
          />
          <span class="wa-suffix">{{ tokenName }}</span>
        </template>
      </q-input>

      <div class="wa-hint staking__balance">
        <q-icon name="account_balance_wallet" size="15px" aria-hidden="true" />
        <span>Available <strong>{{ availableLabel }}</strong> {{ tokenName }}</span>
      </div>

      <q-slider
        v-if="sliderMax"
        :model-value="sliderValue"
        :min="0"
        :max="sliderMax"
        :step="0.001"
        label
        :label-value="tokenName + ': ' + sliderLabel"
        color="positive"
        class="staking__slider"
        aria-label="Amount to stake"
        @update:model-value="setSliderAmount"
      />

      <div v-if="network === 'hive'" class="wa-card">
        <div class="wa-summary-row">
          <span>You power up</span>
          <strong>{{ amountLabel }}</strong>
        </div>
        <div class="wa-summary-row wa-summary-row--total">
          <span>HP received</span>
          <strong>{{ amountLabel }}</strong>
        </div>
        <div class="wa-hint">
          <q-icon name="bolt" size="15px" aria-hidden="true" />
          <span>1 HIVE powers up to 1 HP. Powering up is immediate.</span>
        </div>
      </div>

      <div v-if="log !== ''" class="wa-error" role="alert">
        <q-icon name="error_outline" size="16px" aria-hidden="true" />
        <span>{{ log }}</span>
      </div>
    </div>

    <template #actions>
      <q-btn flat no-caps color="grey" label="Cancel" v-close-popup />
      <q-btn
        unelevated
        no-caps
        color="positive"
        text-color="black"
        icon="bolt"
        :label="network === 'hive' ? 'Power up' : 'Stake'"
        :disable="disableSend"
        @click="stake()"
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

export default {
  name: 'stakingDialog',
  components: { userSearchBox, WalletActionDialog },
  data () {
    return {
      toAccount: this.username,
      amount: '',
      memo: '',
      err: false,
      log: '',
      sent: false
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
    dialogTitle () {
      return this.network === 'hive' ? 'Power up HIVE' : 'Stake ' + this.tokenName
    },
    isOtherAccount () {
      return Boolean(this.toAccount) && this.toAccount !== this.username
    },
    maxAmount () {
      if (this.balance !== null && this.balance !== undefined) return this.balance
      return this.availableBalance
    },
    availableBalance () {
      if (this.network === 'hive' && this.tokenName === 'HIVE') {
        return this.$hiveStore.accounts[this.username].balance.split(' ')[0]
      } else if (this.network === 'hive' && this.tokenName === 'HBD') {
        return this.$hiveStore.accounts[this.username].hbd_balance.split(' ')[0]
      }
      return null
    },
    availableLabel () {
      return tidyNumber(this.maxAmount, this.precision)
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
    parsedAmount () {
      return parseAssetAmount(this.amount, { precision: this.precision, max: this.maxAmount })
    },
    amountInvalid () {
      return Boolean(String(this.amount ?? '').trim()) && !this.parsedAmount
    },
    amountLabel () {
      return this.parsedAmount ? tidyNumber(this.parsedAmount, this.precision) + ' ' + this.tokenName : '—'
    },
    disableSend () {
      return !this.parsedAmount || !this.toAccount
    }
  },
  methods: {
    setUsername (u) {
      this.toAccount = u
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
    stake () {
      if (this.network === 'hive') {
        this.stakeHive()
      } else if (this.network === 'hiveEngine') {
        this.stakeHiveEngine()
      }
    },
    stakeHive () {
      const amount = this.parsedAmount
      if (!amount) return
      this.$hiveStore.addToQueue([this.username, 'active', ['transfer_to_vesting', { to: this.toAccount, from: this.username, amount: amount + ' ' + this.tokenName }]])
    },
    stakeHiveEngine () {
      const amount = this.parsedAmount
      if (!amount) return
      const operation = hiveEngineOperation(this.username, 'tokens', 'stake', {
        symbol: this.tokenName,
        to: this.toAccount,
        quantity: amount
      })
      this.$hiveStore.addToQueue([this.username, 'active', operation])
    }
  },
  mounted () {
    if (this.$hiveStore.accounts[this.username] === undefined) this.$hiveStore.getAccount(this.username)
  }
}
</script>

<style scoped>
.staking__balance {
  margin-top: -0.25rem;
}

.staking__slider {
  margin: 0.1rem 0.25rem 0.2rem;
}
</style>
