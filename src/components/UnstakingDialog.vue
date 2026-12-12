<template>
  <wallet-action-dialog
    v-if="account !== undefined"
    :eyebrow="isHive ? 'Staking' : 'Hive Engine'"
    :title="dialogTitle"
    icon="arrow_circle_down"
    tone="warning"
    :close-label="'Close ' + dialogTitle + ' dialog'"
  >
    <div class="wa-stack">
      <template v-if="isHive">
        <div class="wa-note">
          <q-icon name="info_outline" size="16px" aria-hidden="true" />
          <span>
            Powering down converts Hive Power into liquid HIVE over 13 weekly payments.
            You can cancel the power down at any time.
          </span>
        </div>

        <div v-if="powerdownActive" class="wa-card powerdown">
          <div class="powerdown__head">
            <q-icon name="warning" size="18px" aria-hidden="true" />
            <strong>Power down in progress</strong>
          </div>

          <div class="wa-summary-row">
            <span>Progress</span>
            <strong>{{ powerdownPercentLabel }}</strong>
          </div>

          <q-linear-progress
            :value="powerdownProgress"
            color="warning"
            track-color="blue-grey-8"
            rounded
            size="6px"
            class="powerdown__progress"
            aria-label="Power down progress"
          />

          <div class="wa-summary-row">
            <span>Total powering down</span>
            <strong>{{ powerdownTotalLabel }}</strong>
          </div>
          <div class="wa-summary-row">
            <span>Received so far</span>
            <strong>{{ powerdownWithdrawnLabel }}</strong>
          </div>
          <div class="wa-summary-row">
            <span>Next weekly payout</span>
            <strong>{{ powerdownNextLabel }}</strong>
          </div>
          <div v-if="account.next_vesting_withdrawal" class="wa-hint">
            <q-icon name="schedule" size="15px" aria-hidden="true" />
            <span>Next payout {{ timeDelta(account.next_vesting_withdrawal) }}.</span>
          </div>
        </div>

        <template v-else>
          <div class="wa-hint">
            <q-icon name="bolt" size="15px" aria-hidden="true" />
            <span>Available to power down <strong>{{ availableLabel }}</strong> HP</span>
          </div>

          <q-input
            v-model="amountHive"
            type="number"
            min="0"
            step="0.001"
            inputmode="decimal"
            outlined
            dense
            label="Amount to power down"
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
                aria-label="Use available Hive Power"
                @click="useMax"
              />
              <span class="wa-suffix">HP</span>
            </template>
          </q-input>

          <q-slider
            v-if="sliderMax"
            :model-value="sliderValue"
            :min="0"
            :max="sliderMax"
            :step="0.001"
            label
            :label-value="'HP: ' + sliderLabel"
            color="warning"
            class="unstaking__slider"
            aria-label="Amount to power down"
            @update:model-value="setSliderAmount"
          />

          <div class="wa-card">
            <div class="wa-summary-row">
              <span>You power down</span>
              <strong>{{ amountLabel }}</strong>
            </div>
            <div class="wa-summary-row">
              <span>Weekly payout</span>
              <strong>{{ weeklyLabel }}</strong>
            </div>
            <div class="wa-summary-row wa-summary-row--total">
              <span>Payments</span>
              <strong>13 weekly</strong>
            </div>
          </div>
          <div class="wa-hint">
            <q-icon name="event_repeat" size="15px" aria-hidden="true" />
            <span>The first payout arrives about seven days after you start.</span>
          </div>
        </template>
      </template>

      <template v-else>
        <div class="wa-note">
          <q-icon name="info_outline" size="16px" aria-hidden="true" />
          <span>
            Unstaking {{ tokenName }} takes
            <strong>{{ cooldownLabel }}</strong> in
            <strong>{{ transactionLabel }}</strong>.
          </span>
        </div>

        <div class="wa-summary-row">
          <span>Staked balance</span>
          <strong>{{ stakeLabel }}</strong>
        </div>
        <div v-if="hasUnstaking" class="wa-summary-row">
          <span>Already unstaking</span>
          <strong>{{ unstakingLabel }}</strong>
        </div>

        <q-input
          v-model="unstakeAmount"
          type="number"
          min="0"
          step="0.001"
          inputmode="decimal"
          outlined
          dense
          :label="'Unstake ' + tokenName"
          class="wa-field wa-amount-input"
          :error="engineAmountInvalid"
          :error-message="engineAmountInvalid ? 'Enter a positive amount without commas.' : ''"
        >
          <template #append>
            <q-btn
              flat
              dense
              no-caps
              color="primary"
              label="Max"
              :disable="!stake"
              aria-label="Use staked balance"
              @click="unstakeAmount = String(stake)"
            />
            <span class="wa-suffix">{{ tokenName }}</span>
          </template>
        </q-input>
      </template>

      <div v-if="log !== ''" class="wa-error" role="alert">
        <q-icon name="error_outline" size="16px" aria-hidden="true" />
        <span>{{ log }}</span>
      </div>
    </div>

    <template #actions>
      <template v-if="isHive && powerdownActive">
        <q-btn flat no-caps color="grey" label="Close" v-close-popup />
        <q-btn
          outline
          no-caps
          color="warning"
          icon="cancel"
          label="Cancel power down"
          @click="cancelPowerdown()"
          v-close-popup
        />
      </template>
      <template v-else-if="isHive">
        <q-btn flat no-caps color="grey" label="Cancel" v-close-popup />
        <q-btn
          unelevated
          no-caps
          color="warning"
          text-color="black"
          icon="arrow_circle_down"
          label="Start power down"
          :disable="disableStart"
          @click="startPowerdown()"
          v-close-popup
        />
      </template>
      <template v-else>
        <q-btn flat no-caps color="grey" label="Cancel" v-close-popup />
        <q-btn
          unelevated
          no-caps
          color="warning"
          text-color="black"
          icon="lock_open"
          label="Unstake"
          :disable="!parsedUnstakeAmount"
          @click="unstakeHiveEngine()"
          v-close-popup
        />
      </template>
    </template>
  </wallet-action-dialog>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import WalletActionDialog from 'components/wallet/WalletActionDialog.vue'
import { parseAssetAmount, hiveEngineOperation } from 'src/services/signingInputs'
import { tidyNumber, vestToHive } from 'src/services/wallet/wallet'

export default {
  name: 'unstakingDialog',
  components: { WalletActionDialog },
  data () {
    return {
      amountHive: '',
      unstakeAmount: '',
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
    username: {
      type: String,
      required: true
    },
    precision: {
      type: Number,
      required: false,
      default: 3
    },
    transactions: {
      type: Number,
      required: false,
      default: null
    },
    cooldown: {
      type: Number,
      required: false,
      default: null
    },
    unstaking: {
      type: Number,
      required: false,
      default: null
    },
    stake: {
      type: Number,
      required: false,
      default: null
    }
  },
  computed: {
    isHive () {
      return this.network === 'hive' && this.tokenName === 'HIVE'
    },
    dialogTitle () {
      return this.isHive ? 'Power down HIVE' : 'Unstake ' + this.tokenName
    },
    account () { return this.$hiveStore.accounts[this.username] },
    globalProps () { return this.$hiveStore.globalProps },
    powerdownActive () {
      return this.isHive && this.account.vesting_withdraw_rate !== '0.000000 VESTS'
    },
    availableStake () {
      if (!this.isHive) return null
      const vestedShares = parseFloat(this.account.vesting_shares.split(' ')[0])
      const vestsDelegatedOut = parseFloat(this.account.delegated_vesting_shares.split(' ')[0])
      return Math.max(0, vestedShares - vestsDelegatedOut)
    },
    availableHive () {
      return this.vestToHiveNumber(this.availableStake)
    },
    availableLabel () {
      return tidyNumber(this.availableHive, 3)
    },
    sliderMax () {
      const value = Number(this.availableHive)
      return Number.isFinite(value) && value > 0 ? Math.floor(value * 1000) / 1000 : 0
    },
    sliderValue () {
      const value = Number(this.amountHive)
      return Number.isFinite(value) && value > 0 ? value : 0
    },
    sliderLabel () {
      return tidyNumber(this.sliderValue, 3)
    },
    parsedHiveAmount () {
      return parseAssetAmount(this.amountHive, { precision: 3, max: this.availableHive })
    },
    amountInvalid () {
      return Boolean(String(this.amountHive ?? '').trim()) && !this.parsedHiveAmount
    },
    amountLabel () {
      return this.parsedHiveAmount ? tidyNumber(this.parsedHiveAmount, 3) + ' HP' : '—'
    },
    weeklyLabel () {
      if (!this.parsedHiveAmount) return '—'
      const weekly = Number(this.parsedHiveAmount) / 13
      return tidyNumber(weekly, 3) + ' HP'
    },
    disableStart () {
      return !this.parsedHiveAmount || !this.hiveToVests(this.parsedHiveAmount)
    },
    powerdownProgress () {
      const total = Number(this.account.to_withdraw)
      const done = Number(this.account.withdrawn)
      if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(done)) return 0
      return Math.min(1, Math.max(0, done / total))
    },
    powerdownPercentLabel () {
      return Math.round(this.powerdownProgress * 100) + '%'
    },
    powerdownTotalLabel () {
      return tidyNumber(this.vestToHiveNumber(Number(this.account.to_withdraw) / 1000000), 3) + ' HP'
    },
    powerdownWithdrawnLabel () {
      return tidyNumber(this.vestToHiveNumber(Number(this.account.withdrawn) / 1000000), 3) + ' HP'
    },
    powerdownNextLabel () {
      const rate = parseFloat(String(this.account.vesting_withdraw_rate || '').split(' ')[0])
      return tidyNumber(this.vestToHiveNumber(rate), 3) + ' HP'
    },
    cooldownLabel () {
      return this.cooldown === null || this.cooldown === undefined ? 'a cooldown' : this.cooldown + ' days'
    },
    transactionLabel () {
      return this.transactions === null || this.transactions === undefined
        ? 'several transactions'
        : this.transactions + ' transactions'
    },
    stakeLabel () {
      return tidyNumber(this.stake, 3) + ' ' + this.tokenName
    },
    hasUnstaking () {
      return Number(this.unstaking) > 0
    },
    unstakingLabel () {
      return tidyNumber(this.unstaking, 3) + ' ' + this.tokenName
    },
    parsedUnstakeAmount () {
      return parseAssetAmount(this.unstakeAmount, { precision: 3, max: this.stake ?? null })
    },
    engineAmountInvalid () {
      return Boolean(String(this.unstakeAmount ?? '').trim()) && !this.parsedUnstakeAmount
    }
  },
  methods: {
    vestToHiveNumber (vests) {
      if (!this.globalProps || this.globalProps.empty || vests === null || vests === undefined) return 0
      const value = vestToHive(Number(vests), this.globalProps)
      return Number.isFinite(value) ? value : 0
    },
    tidyNumber,
    timeDelta (timestamp) {
      const now = dayjs.utc()
      const stamp = dayjs.utc(timestamp)
      const diff = stamp.diff(now, 'minutes')
      return dayjs.duration(diff, 'minutes').humanize(true)
    },
    useMax () {
      if (!this.sliderMax) return
      this.amountHive = String(this.sliderMax)
    },
    setSliderAmount (value) {
      this.amountHive = String(value)
    },
    hiveToVests (hp) {
      if (!this.globalProps || this.globalProps.empty) return ''
      const shares = parseFloat(String(this.globalProps.total_vesting_shares || '').split(' ')[0])
      const fund = parseFloat(String(this.globalProps.total_vesting_fund_hive || '').split(' ')[0])
      const amount = Number(hp)
      if (!shares || !fund || !Number.isFinite(amount) || amount <= 0) return ''
      const vests = Math.min((amount * shares) / fund, this.availableStake)
      if (!Number.isFinite(vests) || vests <= 0) return ''
      return vests.toFixed(6)
    },
    startPowerdown () {
      const vests = this.hiveToVests(this.parsedHiveAmount)
      if (!vests) return
      this.$hiveStore.addToQueue([this.username, 'active', ['withdraw_vesting', { account: this.username, vesting_shares: vests + ' VESTS' }]])
    },
    cancelPowerdown () {
      this.$hiveStore.addToQueue([this.username, 'active', ['withdraw_vesting', { account: this.username, vesting_shares: '0.000000 VESTS' }]])
    },
    unstakeHiveEngine () {
      const amount = this.parsedUnstakeAmount
      if (!amount) return
      const operation = hiveEngineOperation(this.username, 'tokens', 'unstake', {
        symbol: this.tokenName,
        quantity: amount
      })
      this.$hiveStore.addToQueue([this.username, 'active', operation])
    }
  },
  mounted () {
    if (this.globalProps.empty) this.$hiveStore.getGlobalProps()
    if (this.$hiveStore.accounts[this.username] === undefined) this.$hiveStore.getAccount(this.username)
  }
}
</script>

<style scoped>
.powerdown__head {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--c-warning-soft);
  font-size: var(--fs-xs);
}

.powerdown__progress {
  margin: 0.15rem 0 0.25rem;
}

.unstaking__slider {
  margin: 0.1rem 0.25rem 0.2rem;
}
</style>
