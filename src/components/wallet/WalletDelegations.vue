<template>
  <q-card flat bordered class="wallet-card wallet-delegations">
    <q-card-section class="wallet-card__head">
      <div>
        <div class="wallet-eyebrow">{{ $t('walletPage.hivePowerLabel') }}</div>
        <h2 :id="headingId" class="wallet-card__title">{{ $t('walletDelegations.title') }}</h2>
      </div>
      <div class="wallet-delegations__head-actions">
        <router-link :to="explorerLink" class="wallet-delegations__link">{{ $t('walletDelegations.fullReport') }}</router-link>
        <q-btn
          flat
          round
          dense
          icon="refresh"
          :aria-label="$t('walletDelegations.refreshAria')"
          :title="$t('walletDelegations.refreshAria')"
          :loading="loading"
          @click="load"
        />
        <q-btn
          v-if="loggedIn"
          outline
          no-caps
          color="primary"
          icon="add"
          :label="$t('walletPage.actionDelegateHp')"
          @click="openDelegate"
        />
      </div>
    </q-card-section>

    <div class="wallet-delegations__summary" role="group" :aria-label="$t('delegationsPage.summaryAria')">
      <div class="wallet-delegations__stat">
        <span class="wallet-delegations__stat-label">{{ $t('delegationsPage.delegatedOut') }}</span>
        <strong class="wallet-delegations__stat-value">{{ tidyNumber(outHp) }} <small>HP</small></strong>
        <span class="wallet-delegations__stat-meta">{{ $t('walletDelegations.accountCount', { count: outgoing.length }) }}</span>
      </div>
      <div class="wallet-delegations__stat">
        <span class="wallet-delegations__stat-label">{{ $t('delegationsPage.receivedIn') }}</span>
        <strong class="wallet-delegations__stat-value">{{ tidyNumber(inHp) }} <small>HP</small></strong>
        <span class="wallet-delegations__stat-meta">{{ $t('walletDelegations.fromOtherAccounts') }}</span>
      </div>
      <div class="wallet-delegations__stat">
        <span class="wallet-delegations__stat-label">{{ $t('delegationsPage.effectiveHp') }}</span>
        <strong class="wallet-delegations__stat-value">{{ tidyNumber(effectiveHp) }} <small>HP</small></strong>
        <span class="wallet-delegations__stat-meta">{{ $t('walletDelegations.effectiveHpHint') }}</span>
      </div>
      <div class="wallet-delegations__stat">
        <span class="wallet-delegations__stat-label">{{ $t('walletDelegations.available') }}</span>
        <strong class="wallet-delegations__stat-value">{{ tidyNumber(availableHp) }} <small>HP</small></strong>
        <span class="wallet-delegations__stat-meta">{{ $t('walletDelegations.freeToDelegate') }}</span>
      </div>
    </div>

    <div class="wallet-delegations__body">
      <div v-if="loading && !rows.length" class="wallet-delegations__state" role="status" :aria-label="$t('walletDelegations.loading')">
        <q-skeleton type="rect" height="54px" />
        <q-skeleton type="rect" height="54px" />
        <q-skeleton type="rect" height="54px" />
      </div>

      <div v-else-if="error" class="wallet-delegations__state wallet-delegations__state--error" role="alert">
        <q-icon name="error_outline" size="1.3em" aria-hidden="true" />
        <span>{{ error }}</span>
        <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('walletDelegations.retry')" @click="load" />
      </div>

      <div v-else-if="!outgoing.length" class="wallet-delegations__empty">
        <q-icon name="handshake" size="1.5em" aria-hidden="true" />
        <div>
          <strong>{{ $t('walletDelegations.emptyTitle') }}</strong>
          <span v-if="loggedIn">{{ $t('walletDelegations.emptyBodyLoggedIn') }}</span>
          <span v-else>{{ $t('walletDelegations.emptyBodyGuest') }}</span>
        </div>
        <q-btn v-if="loggedIn" flat dense no-caps color="primary" icon="add" :label="$t('walletPage.actionDelegateHp')" @click="openDelegate" />
      </div>

      <ul v-else class="wallet-delegations__list" :aria-label="$t('walletDelegations.outgoingAria', { username })">
        <li v-for="row in outgoing" :key="row.delegatee" class="wallet-delegations__row">
          <router-link
            :to="accountLink(row.delegatee)"
            class="wallet-delegations__avatar-link"
            :aria-label="$t('walletDelegations.viewProfileAria', { account: row.delegatee })"
          >
            <q-avatar size="34px" class="wallet-delegations__avatar">
              <q-img :src="avatarFor(row.delegatee)" alt="" aria-hidden="true" />
            </q-avatar>
          </router-link>

          <div class="wallet-delegations__main">
            <router-link :to="accountLink(row.delegatee)" class="wallet-delegations__name">@{{ row.delegatee }}</router-link>
            <div class="wallet-delegations__meta">
              <span>{{ delegationAge(row.min_delegation_time) }}</span>
              <span class="wallet-delegations__sep" aria-hidden="true">·</span>
              <span>{{ vestsLabel(row.vests) }}</span>
            </div>
          </div>

          <div class="wallet-delegations__amount">
            <strong>{{ tidyNumber(row.hp) }} <small>HP</small></strong>
            <span v-if="ownedHp > 0">{{ percentOfOwned(row) }}</span>
          </div>

          <div v-if="loggedIn" class="wallet-delegations__actions">
            <q-btn
              flat
              dense
              round
              icon="edit"
              color="primary"
              :aria-label="$t('walletDelegations.editAria', { account: row.delegatee })"
              :title="$t('walletDelegations.editAria', { account: row.delegatee })"
              @click="openEdit(row)"
            />
            <q-btn
              flat
              dense
              round
              icon="link_off"
              color="red"
              :aria-label="$t('walletDelegations.removeAria', { account: row.delegatee })"
              :title="$t('walletDelegations.removeAria', { account: row.delegatee })"
              @click="removeDelegation(row)"
            />
          </div>
        </li>
      </ul>
    </div>

    <div class="wallet-delegations__footer">
      <span>{{ $t('walletDelegations.footerNote') }}</span>
      <router-link :to="explorerLink" class="wallet-delegations__link">{{ $t('walletDelegations.explorerLink') }}</router-link>
    </div>

  </q-card>
</template>

<style scoped>
.wallet-card {
  overflow: hidden;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.wallet-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.wallet-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: 0.9rem 1rem 0.7rem;
  border-bottom: 1px solid var(--border-subtle);
}

.wallet-card__title {
  margin: 0.12rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.25;
}

.wallet-delegations__head-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.wallet-delegations__link {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.wallet-delegations__link:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.wallet-delegations__summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.55rem;
  padding: 0.65rem 1rem;
  border-bottom: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.wallet-delegations__stat {
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
  min-width: 0;
}

.wallet-delegations__stat-label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.wallet-delegations__stat-value {
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.wallet-delegations__stat-value small {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  font-weight: 500;
}

.wallet-delegations__stat-meta {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.3;
}

.wallet-delegations__body {
  padding: 0.15rem 0;
}

.wallet-delegations__state {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.75rem;
}

.wallet-delegations__state--error {
  flex-direction: row;
  align-items: center;
  gap: 0.5rem;
  padding: 1.1rem 1rem;
  color: var(--c-warning);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.wallet-delegations__empty {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
  padding: 1.1rem 1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.wallet-delegations__empty strong {
  display: block;
  color: var(--c-text);
}

.wallet-delegations__empty span {
  display: block;
  max-width: 62ch;
}

.wallet-delegations__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.wallet-delegations__row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.65rem;
  padding: 0.7rem 0.9rem;
  transition: background 150ms ease;
}

.wallet-delegations__row + .wallet-delegations__row {
  border-top: 1px solid var(--border-subtle);
}

.wallet-delegations__row:hover {
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.wallet-delegations__avatar-link {
  display: inline-flex;
  border-radius: 50%;
}

.wallet-delegations__avatar {
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.wallet-delegations__main {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  min-width: 0;
}

.wallet-delegations__name {
  width: fit-content;
  max-width: 100%;
  color: var(--c-link);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.3;
  text-decoration: none;
  overflow-wrap: anywhere;
}

.wallet-delegations__name:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.wallet-delegations__meta {
  display: flex;
  align-items: baseline;
  gap: 0.3rem;
  flex-wrap: wrap;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.wallet-delegations__sep {
  color: var(--c-text-faint);
}

.wallet-delegations__amount {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.wallet-delegations__amount strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.wallet-delegations__amount small {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 500;
}

.wallet-delegations__amount span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.wallet-delegations__actions {
  display: flex;
  align-items: center;
  gap: 0.1rem;
}

.wallet-delegations__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem 1rem;
  flex-wrap: wrap;
  padding: 0.5rem 0.9rem 0.6rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

@media (max-width: 899px) {
  .wallet-delegations__summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.55rem 0.8rem;
  }
}

@media (max-width: 599px) {
  .wallet-card__head {
    padding-left: 0.8rem;
    padding-right: 0.8rem;
  }

  .wallet-delegations__summary {
    padding: 0.6rem 0.75rem;
  }

  .wallet-delegations__stat-value {
    font-size: var(--fs-base);
  }

  .wallet-delegations__row {
    grid-template-columns: auto minmax(0, 1fr) auto;
    padding: 0.65rem 0.6rem;
  }

  .wallet-delegations__avatar-link {
    grid-row: 1 / span 2;
  }

  .wallet-delegations__main {
    grid-column: 2;
    grid-row: 1;
  }

  .wallet-delegations__amount {
    grid-column: 3;
    grid-row: 1;
  }

  .wallet-delegations__actions {
    grid-column: 2 / 4;
    grid-row: 2;
    justify-self: end;
  }

  .wallet-delegations__footer {
    padding-left: 0.6rem;
    padding-right: 0.6rem;
  }
}
</style>

<script>
import { hiveAvatarUrl } from 'src/utils/avatar'
import {
  availableDelegationVests,
  delegationOperation,
  listOutgoingDelegations,
  summarizeDelegations
} from 'src/services/delegations'
import { accountEffectiveVests, parseAmount, relativeTime, vestsToHp } from 'src/services/witness/witnesses'
import { tidyNumber } from 'src/services/wallet/wallet'
import { t } from 'src/i18n'

export default {
  name: 'WalletDelegations',
  emits: ['open-delegation'],
  props: {
    headingId: { type: String, default: 'wallet-delegations-title' },
    username: { type: String, required: true },
    loggedIn: { type: Boolean, default: false }
  },
  data () {
    return {
      rows: [],
      loading: true,
      error: ''
    }
  },
  computed: {
    globalProps () {
      return this.$hiveStore.globalProps
    },
    account () {
      return this.$hiveStore.accounts[this.username]
    },
    summary () {
      return summarizeDelegations(this.rows, [], this.globalProps, this.account)
    },
    outgoing () {
      return this.summary.outgoing
    },
    outHp () {
      const delegated = parseAmount(this.account?.delegated_vesting_shares)
      return delegated > 0 ? vestsToHp(delegated, this.globalProps) : this.summary.outgoingHp
    },
    inHp () {
      return vestsToHp(parseAmount(this.account?.received_vesting_shares), this.globalProps)
    },
    effectiveHp () {
      return vestsToHp(accountEffectiveVests(this.account), this.globalProps)
    },
    availableHp () {
      return vestsToHp(availableDelegationVests(this.account), this.globalProps)
    },
    ownedHp () {
      return vestsToHp(parseAmount(this.account?.vesting_shares), this.globalProps)
    },
    explorerLink () {
      return '/@' + this.username + '/delegations'
    }
  },
  watch: {
    username () {
      this.rows = []
      this.error = ''
      this.load()
    }
  },
  mounted () {
    this.load()
  },
  methods: {
    tidyNumber,
    relativeTime,
    avatarFor (account) {
      return hiveAvatarUrl(account)
    },
    accountLink (account) {
      return '/@' + account
    },
    vestsLabel (vests) {
      return tidyNumber(vests, 0) + ' VESTS'
    },
    delegationAge (timestamp) {
      const label = relativeTime(timestamp)
      if (!label || label === 'never') return t('walletDelegations.startDateUnknown')
      const key = label.startsWith('in ') ? 'walletDelegations.starts' : 'walletDelegations.started'
      return t(key, { age: label })
    },
    percentOfOwned (row) {
      const owned = Number(this.ownedHp)
      if (!Number.isFinite(owned) || owned <= 0) return ''
      return t('walletDelegations.percentOfOwned', { percent: (Number(row.hp) / owned * 100).toFixed(1) })
    },
    async load () {
      if (!this.username) return
      this.loading = true
      this.error = ''
      try {
        if (!this.globalProps || this.globalProps.empty) await this.$hiveStore.getGlobalProps()
        if (this.account === undefined) await this.$hiveStore.getAccount(this.username)
        this.rows = await listOutgoingDelegations(this.username, { limit: 1000 })
      } catch {
        this.rows = []
        this.error = t('walletDelegations.loadError', { username: this.username })
      } finally {
        this.loading = false
      }
    },
    openDelegate () {
      this.$emit('open-delegation', { delegatee: '', hp: 0, delegations: this.rows })
    },
    openEdit (row) {
      this.$emit('open-delegation', {
        delegatee: row.delegatee,
        hp: Number(row.hp) || 0,
        delegations: this.rows
      })
    },
    removeDelegation (row) {
      this.$q.dialog({
        title: t('walletDelegations.removeDialogTitle'),
        message: t('walletDelegations.removeDialogMessage', { hp: tidyNumber(row.hp), account: row.delegatee }),
        cancel: { label: t('walletDelegations.keep'), flat: true, noCaps: true },
        ok: { label: t('walletDelegations.removeDialogOk'), color: 'red', unelevated: true, noCaps: true },
        persistent: true
      }).onOk(() => {
        try {
          this.$hiveStore.addToQueue([
            this.username,
            'active',
            delegationOperation(this.username, row.delegatee, 0)
          ])
          this.$q.notify({ type: 'positive', message: t('walletDelegations.removalQueued') })
        } catch (error) {
          this.$q.notify({ type: 'negative', message: error?.message || t('walletDelegations.removeFailed') })
        }
      })
    }
  }
}
</script>
