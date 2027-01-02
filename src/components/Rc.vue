<template>
  <div class="rc" :class="{ 'rc--compact': compact }">
    <template v-if="hasData">
      <template v-if="compact">
        <span class="rc__value">{{ rcLabel }}%</span>
        <q-linear-progress
          rounded
          size="8px"
          :value="rcPercent"
          :color="rcColor"
          class="rc__bar account-stat__bar"
          :aria-label="$t('rc.availableAria')"
        />
        <small class="rc__legend">
          <span class="rc__dot" :class="'rc__dot--' + rcColor" aria-hidden="true"></span>
          <span>{{ rcStateLabel }}</span>
        </small>
      </template>

      <template v-else>
        <div class="rc__full-head">
          <div class="rc__full-title">{{ $t('rc.title') }}</div>
          <button type="button" class="rc__value rc__value--button" :aria-expanded="showAll" @click="showAll = !showAll" :title="$t('rc.showDetails')">
            {{ rcLabel }}%
            <q-icon name="info" size="15px" aria-hidden="true" />
          </button>
        </div>
        <q-linear-progress rounded size="10px" :value="rcPercent" :color="rcColor" class="rc__bar rc__bar--full" :aria-label="$t('rc.availableAria')" />
        <div class="rc__full-legend">{{ rcStateLabel }}</div>

        <div class="rc__budget" v-if="!showAccountClaimsOnly">
          <div class="rc__budget-item"><span class="rc__budget-value">{{ resourceBudgetComments }}</span><span class="rc__budget-label">{{ $t('rc.budgetComments') }}</span></div>
          <div class="rc__budget-item"><span class="rc__budget-value">{{ resourceBudgetVotes }}</span><span class="rc__budget-label">{{ $t('rc.budgetVotes') }}</span></div>
          <div class="rc__budget-item"><span class="rc__budget-value">{{ resourceBudgetTransfers }}</span><span class="rc__budget-label">{{ $t('rc.budgetTransfers') }}</span></div>
          <div class="rc__budget-item" :class="{ 'is-low': resourceBudgetClaimAccounts < 1 }"><span class="rc__budget-value">{{ resourceBudgetClaimAccounts }}</span><span class="rc__budget-label">{{ $t('rc.budgetAccounts') }}</span></div>
        </div>
        <p class="rc__note">{{ $t('rc.note') }}</p>

        <div class="rc__actions">
          <q-btn dense no-caps unelevated color="primary" icon="generating_tokens" :label="$t('rc.claimToken')" @click="claimAccount()" v-if="loggedInUser && showAccountClaimsOnly" :disable="resourceBudgetClaimAccounts < 1" class="rc__action" />
          <q-btn dense flat round color="grey" icon="refresh" :title="$t('rc.refresh')" :aria-label="$t('rc.refresh')" @click="init()" class="rc__refresh" />
        </div>
      </template>
    </template>

    <div v-else class="rc__status" role="status" aria-live="polite">
      <template v-if="error">
        <span class="rc__status-text">{{ $t('rc.loadError') }}</span>
        <q-btn flat dense no-caps :label="$t('rc.retry')" color="primary" class="rc__status-retry" @click="init()" />
      </template>
      <template v-else>
        <q-spinner size="14px" color="primary" aria-hidden="true" />
        <span class="rc__status-text">{{ $t('rc.loading') }}</span>
      </template>
    </div>

    <q-dialog v-model="showAll">
      <q-card flat class="rc-dialog">
        <div class="rc-dialog__head">
          <div class="rc-dialog__eyebrow">{{ $t('rc.title') }}</div>
          <h3 class="rc-dialog__title">{{ $t('rc.costsFor', { username }) }}</h3>
        </div>
        <div class="rc-dialog__body">
          <jsonViewer v-if="RC !== {}" :data="RC" />
        </div>
      </q-card>
    </q-dialog>
  </div>
</template>
<script>
import { defineAsyncComponent } from 'vue'
import { t } from 'src/i18n'

// Protocol approximations, not live chain quotes. Hive does not expose a stable
// per-operation RC price through rc_api, and the real cost depends on the
// current resource pool and transaction size. These constants are typical
// values observed on mainnet and are presented as estimates.
const RC_COST_APPROXIMATIONS = {
  comment: 1175937456,
  vote: 109514642,
  transfer: 487237759,
  claimAccount: 8541343515163
}

// Calculate Resource Credits availability, present as a progress bar
export default {
  name: 'rc',
  components: {
    jsonViewer: defineAsyncComponent(() => import('components/JsonViewer.vue'))
  },
  props: {
    username: { type: String, required: true },
    display: { type: Boolean, default: false },
    showAccountClaimsOnly: { type: Boolean, default: false },
    compact: { type: Boolean, default: false }
  },
  data () {
    return {
      loading: false,
      error: false,
      RC: {},
      showAll: false
    }
  },
  computed: {
    loggedInUser: function () { return this.$hiveStore.user.username },
    hasData: function () {
      return Boolean(this.RC && this.RC.rc_manabar !== undefined)
    },
    rcPercent: function () {
      if (!this.RC || this.RC.max_rc === undefined) return null
      const max = Number(this.RC.max_rc)
      const current = Number(this.RC.rc_manabar && this.RC.rc_manabar.current_mana)
      if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(current)) return null
      return Math.min(1, Math.max(0, current / max))
    },
    rcLabel: function () {
      if (this.rcPercent === null) return '—'
      return (this.rcPercent * 100).toFixed(2)
    },
    rcColor: function () {
      if (this.rcPercent === null) return 'grey'
      if (this.rcPercent <= 0.1) return 'red'
      if (this.rcPercent <= 0.3) return 'orange'
      return 'green'
    },
    rcStateLabel: function () {
      if (this.rcPercent === null) return t('rc.unavailable')
      if (this.rcPercent <= 0.1) return t('rc.low')
      if (this.rcPercent <= 0.3) return t('rc.runningLow')
      return t('rc.healthy')
    },
    resourceBudgetComments: function () {
      if (this.RC.rc_manabar !== undefined) {
        const cost = RC_COST_APPROXIMATIONS.comment
        var available = (this.RC.rc_manabar.current_mana / cost)
        if (available >= 1000000) {
          return '1M+'
        } else {
          return this.tidyNumber(available.toFixed(0))
        }
      } else {
        return null
      }
    },
    resourceBudgetVotes: function () {
      if (this.RC.rc_manabar !== undefined) {
        const cost = RC_COST_APPROXIMATIONS.vote
        var available = (this.RC.rc_manabar.current_mana / cost)
        if (available >= 1000000) {
          return '1M+'
        } else {
          return this.tidyNumber(available.toFixed(0))
        }
      } else {
        return null
      }
    },
    resourceBudgetTransfers: function () {
      if (this.RC.rc_manabar !== undefined) {
        const cost = RC_COST_APPROXIMATIONS.transfer
        var available = (this.RC.rc_manabar.current_mana / cost)
        if (available >= 1000000) {
          return '1M+'
        } else {
          return this.tidyNumber(available.toFixed(0))
        }
      } else {
        return null
      }
    },
    resourceBudgetClaimAccounts: function () {
      if (this.RC.rc_manabar !== undefined) {
        const cost = RC_COST_APPROXIMATIONS.claimAccount
        var available = (this.RC.rc_manabar.current_mana / cost)
        if (available >= 1000000) {
          return '1M+'
        } else {
          return this.tidyNumber(available.toFixed(0))
        }
      } else {
        return null
      }
    }
  },
  methods: {
    async getRcForAccount (account) {
      this.loading = true
      this.error = false
      var params = { accounts: [account] }
      try {
        const res = await this.$hive.api.callAsync('rc_api.find_rc_accounts', params)
        const rcAccount = res && Array.isArray(res.rc_accounts) ? res.rc_accounts[0] : null
        if (!rcAccount) {
          this.RC = {}
          this.error = true
          return
        }
        this.RC = rcAccount
      } catch {
        this.RC = {}
        this.error = true
      } finally {
        this.loading = false
      }
    },
    tidyNumber (x) {
      if (x) {
        var parts = x.toString().split('.')
        parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
        return parts.join('.')
      } else {
        return null
      }
    },
    claimAccount () {
      var tx = ['claim_account', { creator: this.loggedInUser, fee: '0.000 HIVE', extensions: [] }]
      this.$hiveStore.addToQueue([this.loggedInUser, 'active', tx])
      this.init()
    },
    init () {
      this.getRcForAccount(this.username)
      if (this.loggedInUser) { this.$hiveStore.getAccount(this.loggedInUser) }
    }
  },
  mounted () {
    this.init()
  }
}
</script>

<style scoped>
/* Compact form: mirrors the account-stat tile next to it (label, value, bar,
   small hint) so the overview grid keeps one visual rhythm. */
.rc--compact {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.rc__value {
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
}

.rc__value--button {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: var(--fs-base);
  font-weight: 600;
  cursor: pointer;
}

.rc__value--button .q-icon {
  color: var(--c-text-faint);
}

.rc__value--button:hover .q-icon {
  color: var(--c-link);
}

.rc__bar {
  margin-top: 0.2rem;
}

.rc__legend {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.3;
}

.rc__status {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  min-height: 1.5rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.rc--compact .rc__status {
  font-size: var(--fs-2xs);
}

.rc__status-text {
  min-width: 0;
}

.rc__status-retry {
  margin-left: auto;
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.rc__dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--c-text-faint);
}

.rc__dot--green { background: var(--c-positive); }
.rc__dot--orange { background: var(--c-warning); }
.rc__dot--red { background: var(--c-negative); }

/* Full form used by the account creation page. */
.rc__full-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
}

.rc__full-title {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.rc__bar--full {
  margin-top: 0.35rem;
}

.rc__full-legend {
  margin-top: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.rc__budget {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.rc__budget-item {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.rc__budget-item.is-low {
  border-color: color-mix(in srgb, var(--c-negative) 35%, transparent);
}

.rc__budget-value {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.rc__budget-label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.rc__note {
  margin: 0.55rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.rc__actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: var(--space-2);
}

.rc__action {
  border-radius: var(--radius-pill);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.rc__refresh {
  margin-left: auto;
  color: var(--c-text-subtle);
}

.rc-dialog {
  width: min(560px, 94vw);
  max-height: 82vh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  box-shadow: var(--shadow-pop);
}

.rc-dialog__head {
  padding: var(--space-4) var(--space-4) var(--space-2);
  border-bottom: 1px solid var(--border-subtle);
}

.rc-dialog__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.rc-dialog__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.rc-dialog__body {
  padding: var(--space-3) var(--space-4) var(--space-4);
  overflow: auto;
}
</style>