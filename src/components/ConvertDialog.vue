<template>
  <wallet-action-dialog
    v-if="account !== undefined"
    :eyebrow="$t('convertDialog.eyebrow')"
    :title="dialogTitle"
    icon="swap_horiz"
    tone="primary"
    :close-label="$t('convertDialog.closeLabel', { title: dialogTitle })"
  >
    <div class="wa-stack">
      <div class="wa-note">
        <q-icon name="info_outline" size="16px" aria-hidden="true" />
        <span v-if="isHive">
          {{ $t('convertDialog.hiveNote') }}
        </span>
        <span v-else-if="haircutActive">
          {{ $t('convertDialog.haircutNote') }}
        </span>
        <span v-else-if="condition.state.key === 'unknown'">
          {{ $t('convertDialog.unknownNote') }}
        </span>
        <span v-else>
          {{ $t('convertDialog.hbdNote') }}
        </span>
      </div>

      <div class="wa-card">
        <div class="wa-summary-row">
          <span>{{ $t('convertDialog.convert') }}</span>
          <strong>{{ tokenName }} → {{ targetToken }}</strong>
        </div>
        <div class="wa-summary-row">
          <span>{{ $t('convertDialog.settlement') }}</span>
          <strong>{{ isHive ? $t('convertDialog.settlementHive') : $t('convertDialog.settlementHbd') }}</strong>
        </div>
        <div class="wa-summary-row">
          <span>{{ isHive ? $t('convertDialog.blockchainFee') : $t('convertDialog.conversionRate') }}</span>
          <strong v-if="isHive">{{ $t('convertDialog.hiveFeeValue') }}</strong>
          <strong v-else-if="haircutActive">{{ conversionRateLabel }}</strong>
          <strong v-else-if="condition.state.key === 'unknown'">{{ $t('convertDialog.setAtSettlement') }}</strong>
          <strong v-else>{{ $t('convertDialog.oneDollarPerHbd') }}</strong>
        </div>
      </div>

      <q-input
        v-model="amount"
        type="number"
        min="0"
        step="0.001"
        inputmode="decimal"
        outlined
        dense
        :label="$t('convertDialog.amount')"
        class="wa-field wa-amount-input"
        :error="amountInvalid"
        :error-message="amountInvalid ? $t('convertDialog.amountInvalid') : ''"
      >
        <template #append>
          <q-btn
            flat
            dense
            no-caps
            color="primary"
            :label="$t('convertDialog.max')"
            :disable="!availableBalance"
            :aria-label="$t('convertDialog.useMaxAria')"
            @click="useMax"
          />
          <span class="wa-suffix">{{ tokenName }}</span>
        </template>
      </q-input>

      <div class="wa-hint convert__balance">
        <q-icon name="account_balance_wallet" size="15px" aria-hidden="true" />
        <span>{{ $t('convertDialog.available') }} <strong>{{ availableLabel }}</strong> {{ tokenName }}</span>
      </div>

      <q-slider
        v-if="availableBalance"
        :model-value="sliderValue"
        :min="0"
        :max="availableBalance"
        :step="0.001"
        label
        :label-value="tokenName + ': ' + sliderLabel"
        color="primary"
        class="convert__slider"
        :aria-label="$t('convertDialog.amount')"
        @update:model-value="setSliderAmount"
      />

      <div class="wa-hint">
        <q-icon name="hourglass_bottom" size="15px" aria-hidden="true" />
        <span>
          {{ $t('convertDialog.pendingNote') }}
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
        icon="swap_horiz"
        :label="submitLabel"
        :disable="!parsedAmount"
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
import { fetchAccount, fetchFeedHistory, fetchGlobalProps } from 'src/services/chain/chainData'
import { hbdCondition } from 'src/services/hbdPeg'
import { formatAmount } from 'src/services/market/market'

export default {
  name: 'convertDialog',
  components: { WalletActionDialog },
  data () {
    return {
      amount: '',
      memo: '',
      err: false,
      log: '',
      sent: false,
      to: this.username,
      feed: null,
      treasuryHbd: 0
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
    }
  },
  computed: {
    isHive () {
      return this.tokenName === 'HIVE'
    },
    targetToken () {
      return this.isHive ? 'HBD' : 'HIVE'
    },
    dialogTitle () {
      return this.$t('convertDialog.title', { from: this.tokenName, to: this.targetToken })
    },
    submitLabel () {
      return this.$t('convertDialog.submit', { to: this.targetToken })
    },
    availableBalance () {
      if (this.network === 'hive' && this.tokenName === 'HIVE') {
        return parseFloat(this.account.balance.split(' ')[0])
      } else if (this.network === 'hive' && this.tokenName === 'HBD') {
        return parseFloat(this.account.hbd_balance.split(' ')[0])
      }
      return 0
    },
    availableLabel () {
      return tidyNumber(this.availableBalance, 3)
    },
    sliderValue () {
      const value = Number(this.amount)
      return Number.isFinite(value) && value > 0 ? value : 0
    },
    sliderLabel () {
      return tidyNumber(this.sliderValue, 3)
    },
    parsedAmount () {
      return parseAssetAmount(this.amount, { precision: 3, max: this.availableBalance })
    },
    amountInvalid () {
      return Boolean(String(this.amount ?? '').trim()) && !this.parsedAmount
    },
    account () { return this.$hiveStore.accounts[this.username] },
    loggedInUser () { return this.$hiveStore.user.username },
    globalProps () { return this.$hiveStore.globalProps },
    condition () {
      return hbdCondition({
        feed: this.feed,
        globalProps: this.globalProps,
        treasuryHbd: this.treasuryHbd
      })
    },
    haircutActive () {
      return !this.isHive && this.condition.haircutActive
    },
    conversionRateLabel () {
      const rate = this.condition.redemption.hivePerHbd
      return rate === null
        ? '—'
        : this.$t('convertDialog.hivePerHbd', { rate: formatAmount(rate, 2) })
    }
  },
  methods: {
    async loadHaircut () {
      try {
        const [feed, fund, props] = await Promise.all([
          fetchFeedHistory(),
          fetchAccount('hive.fund').catch(() => null),
          fetchGlobalProps().catch(() => null)
        ])
        this.feed = feed || null
        this.treasuryHbd = fund?.hbd_balance || 0
        if (props && !props.empty) this.$hiveStore.updateGlobalProps(props)
      } catch {
        this.feed = null
      }
    },
    doTheThing () {
      if (this.isHive) {
        this.convertHiveToHbd()
      } else {
        this.convertHbdToHive()
      }
    },
    useMax () {
      const value = Number(this.availableBalance)
      if (!Number.isFinite(value) || value <= 0) return
      this.amount = String(Math.floor(value * 1000) / 1000)
    },
    setSliderAmount (value) {
      this.amount = String(value)
    },
    convertHiveToHbd () {
      const amount = this.parsedAmount
      if (!amount) return
      this.$hiveStore.addToQueue([this.username, 'active', ['collateralized_convert', { owner: this.username, requestid: nextRequestId(), amount: amount + ' ' + this.tokenName }]])
    },
    convertHbdToHive () {
      const amount = this.parsedAmount
      if (!amount) return
      this.$hiveStore.addToQueue([this.username, 'active', ['convert', { owner: this.username, requestid: nextRequestId(), amount: amount + ' ' + this.tokenName }]])
    }
  },
  mounted () {
    if (this.globalProps.empty) this.$hiveStore.getGlobalProps()
    if (this.$hiveStore.accounts[this.username] === undefined) this.$hiveStore.getAccount(this.username)
    this.loadHaircut()
  }
}
</script>

<style scoped>
.convert__balance {
  margin-top: -0.25rem;
}

.convert__slider {
  margin: 0.1rem 0.25rem 0.2rem;
}
</style>
