<template>
  <q-card flat bordered class="delegation-dialog">
    <q-card-section class="delegation-dialog__head">
      <div>
        <div class="delegation-dialog__eyebrow">Hive Power</div>
        <h2 class="delegation-dialog__title">{{ isEditing ? 'Update delegation' : 'Delegate Hive Power' }}</h2>
      </div>
      <q-btn flat round dense icon="close" aria-label="Close delegation dialog" v-close-popup />
    </q-card-section>

    <q-card-section class="delegation-dialog__body">
      <div class="delegation-dialog__available">
        <span class="delegation-dialog__available-label">Available to delegate</span>
        <strong class="delegation-dialog__available-value">{{ tidyNumber(availableHp) }} <small>HP</small></strong>
        <span class="delegation-dialog__available-meta">
          {{ maxHp > 0 ? 'Up to ' + tidyNumber(maxHp) + ' HP for this account' : 'No free Hive Power is available' }}
        </span>
      </div>

      <q-input
        v-model="to"
        label="Delegate to"
        outlined
        dense
        autocomplete="off"
        :disable="isEditing"
        :error="Boolean(toError)"
        :error-message="toError"
        :hint="isEditing ? 'Remove this delegation to choose a different account.' : 'Hive account name, without the @'"
        class="delegation-dialog__field"
      />

      <div v-if="currentDelegation" class="delegation-dialog__current">
        <div class="delegation-dialog__current-copy">
          <span class="delegation-dialog__current-label">Currently delegated</span>
          <strong class="delegation-dialog__current-value">{{ tidyNumber(currentHp) }} <small>HP</small></strong>
          <span class="delegation-dialog__current-meta">{{ delegationAge(currentDelegation.min_delegation_time) }}</span>
        </div>
        <q-btn
          v-if="!confirmingCancel"
          flat
          dense
          no-caps
          color="red"
          icon="link_off"
          label="Remove delegation"
          @click="confirmingCancel = true"
        />
        <div v-else class="delegation-dialog__confirm" role="alert">
          <p class="delegation-dialog__confirm-text">
            Remove the {{ tidyNumber(currentHp) }} HP delegation to @{{ normalizedTo }}?
          </p>
          <div class="delegation-dialog__confirm-actions">
            <q-btn flat dense no-caps label="Keep" @click="confirmingCancel = false" />
            <q-btn unelevated dense no-caps color="red" label="Remove" v-close-popup @click="cancelDelegation" />
          </div>
        </div>
      </div>

      <div class="delegation-dialog__amount">
        <div class="delegation-dialog__amount-head">
          <span class="delegation-dialog__amount-label">Amount</span>
          <div class="delegation-dialog__amount-actions">
            <q-btn
              v-if="currentDelegation"
              flat
              dense
              no-caps
              color="primary"
              label="Use current"
              @click="amountHp = tidyNumberValue(currentHp)"
            />
            <q-btn flat dense no-caps color="primary" label="Use max" :disable="maxHp <= 0" @click="amountHp = maxAmountHp" />
          </div>
        </div>

        <q-slider
          v-model="amountHp"
          :min="0"
          :max="sliderMax"
          :step="0.001"
          :disable="maxHp <= 0"
          color="primary"
          label
          aria-label="Delegation amount in Hive Power"
          :label-value="tidyNumber(amountHp) + ' HP'"
          class="delegation-dialog__slider"
        />

        <q-input
          v-model.number="amountHp"
          type="number"
          label="Hive Power amount"
          outlined
          dense
          min="0"
          :max="maxHp"
          step="0.001"
          suffix="HP"
          :error="Boolean(amountError)"
          :error-message="amountError"
          class="delegation-dialog__field"
        />

        <p class="delegation-dialog__vests">
          On chain: <span>{{ vestsPreview }}</span>
        </p>
      </div>

      <div v-if="stressPreview && stressPreview.available && stressPreview.ready" class="delegation-dialog__stress" role="group" aria-label="Delegation stress-test preview">
        <div class="delegation-dialog__stress-head">
          <span>Stress-test preview</span>
          <q-badge v-if="stressPreview.exceedsRoom" color="orange-9" text-color="black">Exceeds room</q-badge>
        </div>
        <dl class="delegation-dialog__stress-grid">
          <div>
            <dt>Effective HP</dt>
            <dd>{{ stressNumber(stressPreview.effectiveHpBefore) }} → {{ stressNumber(stressPreview.effectiveHpAfter) }}</dd>
            <small>{{ signedStressHp(stressPreview.effectiveHpDelta) }}</small>
          </div>
          <div>
            <dt>Available room</dt>
            <dd>{{ stressNumber(stressPreview.roomHpBefore) }} → {{ stressNumber(stressPreview.roomHpAfter) }} HP</dd>
            <small>{{ stressPreview.exceedsRoom ? 'Above the available delegation room' : 'After this change' }}</small>
          </div>
          <div>
            <dt>Voting weight</dt>
            <dd>{{ stressNumber(stressPreview.votingWeight.before.hp) }} → {{ stressNumber(stressPreview.votingWeight.after.hp) }} HP</dd>
            <small>{{ stressNumber(stressPreview.votingWeight.before.percent, 4) }}% → {{ stressNumber(stressPreview.votingWeight.after.percent, 4) }}% of network HP</small>
          </div>
        </dl>
        <p class="delegation-dialog__stress-note">
          Preview uses current chain delegation rules. Nothing changes until the queued transaction is signed and broadcast.
        </p>
      </div>
    </q-card-section>

    <q-card-section class="delegation-dialog__footer">
      <span class="delegation-dialog__authority">
        <q-icon name="key" aria-hidden="true" />
        Signed with your active key
      </span>
      <div class="delegation-dialog__footer-actions">
        <q-btn flat no-caps label="Close" v-close-popup />
        <q-btn
          unelevated
          no-caps
          color="primary"
          :label="delegationButtonLabel"
          :disable="delegationButtonDisabled"
          v-close-popup
          @click="delegateHive"
        />
      </div>
    </q-card-section>
  </q-card>
</template>

<script>
import { isValidHiveAccountName } from 'src/services/blog/blogHost'
import { availableDelegationVests, delegationOperation, hpToDelegationVests } from 'src/services/delegations'
import { delegationStressPreview } from 'src/services/delegationStress'
import { parseAmount, relativeTime, vestsToHp } from 'src/services/witness/witnesses'
import { tidyNumber } from 'src/services/wallet/wallet'

export default {
  name: 'delegationDialog',
  props: {
    username: {
      type: String,
      required: true
    },
    toModify: {
      type: String,
      default: ''
    },
    delegations: {
      type: Array,
      default: () => []
    },
    amountHpSuggest: {
      type: Number,
      default: 0
    }
  },
  data () {
    return {
      to: this.toModify || '',
      amountHp: this.initialAmountHp(),
      confirmingCancel: false
    }
  },
  computed: {
    globalProps () {
      return this.$hiveStore.globalProps
    },
    account () {
      return this.$hiveStore.accounts[this.username]
    },
    normalizedTo () {
      return String(this.to || '').trim().replace(/^@/, '').toLowerCase()
    },
    toError () {
      if (!this.normalizedTo) return ''
      if (!isValidHiveAccountName(this.normalizedTo)) return 'Enter a valid Hive account name.'
      if (this.normalizedTo === String(this.username).toLowerCase()) return 'Choose a different account.'
      return ''
    },
    currentDelegation () {
      if (!this.normalizedTo) return null
      return this.delegations.find(delegation => String(delegation.delegatee).toLowerCase() === this.normalizedTo) || null
    },
    currentVests () {
      return this.currentDelegation ? parseAmount(this.currentDelegation.vesting_shares) : 0
    },
    currentHp () {
      return vestsToHp(this.currentVests, this.globalProps)
    },
    availableVests () {
      return availableDelegationVests(this.account)
    },
    availableHp () {
      return vestsToHp(this.availableVests, this.globalProps)
    },
    maxVests () {
      return this.availableVests + this.currentVests
    },
    maxHp () {
      return vestsToHp(this.maxVests, this.globalProps)
    },
    sliderMax () {
      return Math.max(this.maxHp, 0.001)
    },
    isEditing () {
      return Boolean(this.currentDelegation)
    },
    amountNumber () {
      return Number(this.amountHp)
    },
    convertedVests () {
      return hpToDelegationVests(this.amountNumber, this.globalProps)
    },
    amountError () {
      if (!this.normalizedTo) return ''
      if (!this.globalProps || this.globalProps.empty) return 'Chain properties are still loading. Try again in a moment.'
      if (!Number.isFinite(this.amountNumber) || this.amountNumber <= 0) return 'Enter an amount greater than zero.'
      if (this.amountNumber > this.maxHp + 0.001) return 'You can delegate up to ' + tidyNumber(this.maxHp) + ' HP.'
      if (!this.convertedVests) return 'The amount is too small to delegate.'
      return ''
    },
    delegationButtonDisabled () {
      return !this.normalizedTo || Boolean(this.toError) || Boolean(this.amountError)
    },
    delegationButtonLabel () {
      return this.isEditing ? 'Update delegation' : 'Delegate HP'
    },
    maxAmountHp () {
      return Math.max(0, Math.floor(this.maxHp * 1000) / 1000)
    },
    vestsPreview () {
      return this.convertedVests ? tidyNumber(parseAmount(this.convertedVests), 6) + ' VESTS' : '—'
    },
    stressPreview () {
      return delegationStressPreview({
        account: this.account,
        globalProps: this.globalProps,
        outgoing: this.delegations,
        to: this.normalizedTo,
        amountHp: this.amountNumber
      })
    }
  },
  watch: {
    toModify (value) {
      this.to = value || ''
      this.confirmingCancel = false
    },
    amountHpSuggest () {
      this.amountHp = this.initialAmountHp()
    }
  },
  methods: {
    initialAmountHp () {
      const value = Number(this.amountHpSuggest)
      return Number.isFinite(value) && value > 0 ? Number(value.toFixed(3)) : 0
    },
    tidyNumber,
    stressNumber (value, digits = 2) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      return tidyNumber(number, digits)
    },
    signedStressHp (value) {
      const number = Number(value)
      if (!Number.isFinite(number) || Math.abs(number) < 0.0001) return 'No change'
      return (number > 0 ? '+' : '−') + tidyNumber(Math.abs(number), 2) + ' HP'
    },
    tidyNumberValue (value) {
      return Number(Number(value).toFixed(3))
    },
    relativeTime,
    delegationAge (timestamp) {
      const label = relativeTime(timestamp)
      if (!label || label === 'never') return 'Start date unknown'
      return (label.startsWith('in ') ? 'Starts ' : 'Started ') + label
    },
    delegateHive () {
      if (this.delegationButtonDisabled) return
      try {
        this.$hiveStore.addToQueue([
          this.username,
          'active',
          delegationOperation(this.username, this.normalizedTo, parseAmount(this.convertedVests))
        ])
        this.$q.notify({
          type: 'positive',
          message: (this.isEditing ? 'Delegation update' : 'Delegation') + ' queued for signing.'
        })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'The delegation could not be queued.' })
      }
    },
    cancelDelegation () {
      if (!this.currentDelegation) return
      try {
        this.$hiveStore.addToQueue([
          this.username,
          'active',
          delegationOperation(this.username, this.normalizedTo, 0)
        ])
        this.$q.notify({ type: 'positive', message: 'Delegation removal queued for signing.' })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'The delegation could not be removed.' })
      }
    }
  },
  mounted () {
    if (!this.globalProps || this.globalProps.empty) this.$hiveStore.getGlobalProps()
    if (this.account === undefined) this.$hiveStore.getAccount(this.username)
  }
}
</script>

<style scoped>
.delegation-dialog {
  width: min(440px, 92vw);
  max-width: 92vw;
  overflow: hidden;
  border-radius: var(--radius-card);
  background: var(--c-dialog, var(--c-card));
}

.delegation-dialog__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 0.9rem 1rem 0.7rem;
  border-bottom: 1px solid var(--border-subtle);
}

.delegation-dialog__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.delegation-dialog__title {
  margin: 0.12rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-xl);
  font-weight: 600;
  line-height: 1.2;
}

.delegation-dialog__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 0.9rem 1rem;
}

.delegation-dialog__available {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.6rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.delegation-dialog__available-label,
.delegation-dialog__current-label,
.delegation-dialog__amount-label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.delegation-dialog__available-value,
.delegation-dialog__current-value {
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.delegation-dialog__available-value small,
.delegation-dialog__current-value small {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  font-weight: 500;
}

.delegation-dialog__available-meta {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.delegation-dialog__current-label,
.delegation-dialog__current-meta {
  color: var(--c-text-subtle);
}

.delegation-dialog__current-meta {
  font-size: var(--fs-2xs);
}

.delegation-dialog__field {
  width: 100%;
}

.delegation-dialog__current {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
  padding: 0.55rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 30%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 7%, transparent);
}

.delegation-dialog__current-copy {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
}

.delegation-dialog__confirm {
  flex: 1 1 100%;
  padding-top: 0.5rem;
  border-top: 1px solid var(--border-subtle);
}

.delegation-dialog__confirm-text {
  margin: 0 0 0.4rem;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.delegation-dialog__confirm-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.35rem;
}

.delegation-dialog__amount {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.delegation-dialog__amount-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.delegation-dialog__amount-actions {
  display: flex;
  align-items: center;
  gap: 0.15rem;
}

.delegation-dialog__slider {
  margin: 0.15rem 0.35rem 0;
}

.delegation-dialog__vests {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.delegation-dialog__stress {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.delegation-dialog__stress-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.delegation-dialog__stress-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 110px), 1fr));
  gap: 0.4rem;
  margin: 0;
}

.delegation-dialog__stress-grid dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.delegation-dialog__stress-grid dd {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.delegation-dialog__stress-grid small {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.delegation-dialog__stress-note {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.delegation-dialog__vests span {
  color: var(--c-text-subtle);
}

.delegation-dialog__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  flex-wrap: wrap;
  padding: 0.65rem 1rem;
  border-top: 1px solid var(--border-subtle);
}

.delegation-dialog__authority {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.delegation-dialog__footer-actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

@media (max-width: 599px) {
  .delegation-dialog__head,
  .delegation-dialog__body,
  .delegation-dialog__footer {
    padding-left: 0.75rem;
    padding-right: 0.75rem;
  }

  .delegation-dialog__footer-actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
