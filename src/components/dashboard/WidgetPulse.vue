<template>
  <div class="dw-pulse">
    <div v-if="loading && !hasData" class="dw-pulse__loading" aria-busy="true">
      <div v-for="i in 5" :key="i" class="dw-pulse__skeleton">
        <q-skeleton type="text" width="42%" />
        <q-skeleton type="text" width="64%" />
      </div>
    </div>

    <div v-else-if="loadError && !hasData" class="dw-pulse__error" role="alert">
      <q-icon name="cloud_off" size="20px" aria-hidden="true" />
      <span>{{ loadError }}</span>
      <q-btn flat dense no-caps color="primary" icon="refresh" label="Retry" @click="load({ force: true })" />
    </div>

    <template v-else>
      <div class="dw-pulse__grid">
        <router-link to="/markets" class="dw-pulse__cell" :aria-label="'HIVE price ' + hiveLabel + ', 24 hour change ' + changeLabel">
          <span class="dw-pulse__label">HIVE</span>
          <span class="dw-pulse__value">{{ hiveLabel }}</span>
          <span class="dw-pulse__meta" :class="changeClass">{{ changeLabel }} · 24h</span>
        </router-link>

        <router-link to="/hbd" class="dw-pulse__cell" :aria-label="'HBD price ' + hbdLabel">
          <span class="dw-pulse__label">HBD</span>
          <span class="dw-pulse__value">{{ hbdLabel }}</span>
          <span class="dw-pulse__meta">Peg asset</span>
        </router-link>

        <router-link :to="blockLink" class="dw-pulse__cell" :aria-label="'Head block ' + blockLabel">
          <span class="dw-pulse__label">Head block</span>
          <span class="dw-pulse__value">{{ blockLabel }}</span>
          <span class="dw-pulse__meta">Live chain</span>
        </router-link>

        <router-link to="/health" class="dw-pulse__cell dw-pulse__cell--secondary" :aria-label="'Witness participation ' + participationLabel">
          <span class="dw-pulse__label">Participation</span>
          <span class="dw-pulse__value">{{ participationLabel }}</span>
          <span class="dw-pulse__meta">{{ participationLabelText }}</span>
        </router-link>

        <router-link to="/hbd" class="dw-pulse__cell dw-pulse__cell--secondary" :aria-label="'HBD savings APR ' + aprLabel">
          <span class="dw-pulse__label">HBD savings</span>
          <span class="dw-pulse__value">{{ aprLabel }}</span>
          <span class="dw-pulse__meta">APR</span>
        </router-link>

        <router-link v-if="signedIn" :to="accountLink" class="dw-pulse__cell" :aria-label="'Voting power ' + vpLabel">
          <span class="dw-pulse__label">Voting power</span>
          <span class="dw-pulse__value">{{ vpLabel }}</span>
          <span class="dw-pulse__meta">{{ vpMeta }}</span>
        </router-link>

        <router-link v-if="signedIn" :to="accountLink" class="dw-pulse__cell dw-pulse__cell--secondary" :aria-label="'Resource credits ' + rcLabel">
          <span class="dw-pulse__label">Resource credits</span>
          <span class="dw-pulse__value">{{ rcLabel }}</span>
          <span class="dw-pulse__meta">{{ rcMeta }}</span>
        </router-link>
      </div>

      <div v-if="loadError" class="dw-pulse__stale" role="status">
        <q-icon name="cloud_off" size="14px" aria-hidden="true" />
        <span>{{ loadError }}</span>
        <q-btn flat dense no-caps color="primary" icon="refresh" label="Retry" @click="load({ force: true })" />
      </div>

      <div class="dw-pulse__foot">
        <span v-if="signedIn">Reading @{{ accountName || signedInUser }}</span>
        <span v-else>Public chain pulse · no account needed</span>
        <span>{{ updatedLabel }}</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.dw-pulse {
  min-width: 0;
}

.dw-pulse__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
}

.dw-pulse__cell {
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
  min-width: 0;
  padding: 0.7rem 0.85rem;
  border-left: 1px solid var(--border-subtle);
  color: inherit;
  text-decoration: none;
  transition: background-color 150ms ease;
}

.dw-pulse__cell:first-child {
  border-left: 0;
}

.dw-pulse__cell:hover,
.dw-pulse__cell:focus-visible {
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
  text-decoration: none;
}

.dw-pulse__label {
  overflow: hidden;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}

.dw-pulse__value {
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dw-pulse__meta {
  overflow: hidden;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dw-pulse__meta.is-up {
  color: var(--c-positive);
}

.dw-pulse__meta.is-down {
  color: var(--c-negative);
}

.dw-pulse__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.3rem 0.85rem 0.4rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.dw-pulse__stale {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.3rem 0.85rem 0;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
}

.dw-pulse__loading {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.75rem;
  padding: 0.75rem 0.85rem;
}

.dw-pulse__skeleton {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.dw-pulse__error {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding: 0.8rem 0.85rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

@media (max-width: 700px) {
  .dw-pulse__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .dw-pulse__cell:nth-child(2n + 1) {
    border-left: 0;
  }

  .dw-pulse__cell--secondary {
    display: none;
  }

  .dw-pulse__loading {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .dw-pulse__foot {
    flex-wrap: wrap;
  }
}
</style>

<script>
import { fetchAccount, fetchGlobalProps } from 'src/services/chain/chainData'
import { getHivePrices } from 'src/services/prices'
import { networkStats, price } from 'src/services/dashboard/dashboardWidgets'
import { formatCount } from 'src/services/network'
import { pollWhileVisible } from 'src/services/polling'
import { getHomeSnapshot, whenHomeSnapshot } from 'src/services/home/homeSnapshot'

function usdLabel (value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return '—'
  const digits = number < 1 ? 4 : 2
  return '$' + number.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })
}

function participationStatusLabel (key) {
  switch (key) {
    case 'ok':
      return 'Healthy'
    case 'warning':
      return 'Degraded'
    case 'critical':
      return 'Critical'
    default:
      return 'Unknown'
  }
}

function chainTime (value) {
  if (!value) return null
  const text = String(value)
  const parsed = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : null
}

function votingPowerLabel (account, now = Date.now()) {
  const base = Number(account?.voting_power)
  if (!Number.isFinite(base)) {
    return { label: '—', meta: 'Account mana', percent: null }
  }
  const lastVote = chainTime(account.last_vote_time)
  const seconds = lastVote === null ? 0 : Math.max(0, (now - lastVote) / 1000)
  const percent = Math.min(100, Math.max(0, (base + (10000 * seconds) / 432000) / 100))
  return {
    label: percent.toFixed(2) + '%',
    meta: percent >= 99.995 ? 'Fully recharged' : percent < 50 ? 'Running low' : 'Account mana',
    percent
  }
}

function resourceCreditLabel (rc) {
  const max = Number(rc?.max_rc)
  const available = Number(rc?.rc_manabar?.current_mana)
  if (!Number.isFinite(max) || !Number.isFinite(available) || max <= 0) {
    return { label: '—', meta: 'Resource credits' }
  }
  const percent = Math.min(100, Math.max(0, (available / max) * 100))
  return {
    label: percent.toFixed(2) + '%',
    meta: percent <= 10 ? 'Very low' : percent <= 30 ? 'Running low' : 'Resource credits'
  }
}

export default {
  name: 'WidgetPulse',
  data () {
    return {
      account: null,
      accountName: '',
      props: null,
      prices: null,
      rc: null,
      loading: true,
      loadError: '',
      updatedAt: 0,
      requestToken: 0,
      poller: null
    }
  },
  computed: {
    signedInUser () {
      return this.$hiveStore.user.username || ''
    },
    signedIn () {
      return Boolean(this.signedInUser)
    },
    hasData () {
      return Boolean(this.props || this.prices)
    },
    stats () {
      return this.props ? networkStats(this.props) : null
    },
    hive () {
      return price(this.prices, 'hive')
    },
    hbd () {
      return price(this.prices, 'hive_dollar')
    },
    votingPower () {
      return votingPowerLabel(this.account)
    },
    resourceCredits () {
      return resourceCreditLabel(this.rc)
    },
    hiveLabel () {
      return usdLabel(this.hive.usd)
    },
    hbdLabel () {
      return usdLabel(this.hbd.usd)
    },
    changeLabel () {
      const change = this.hive.change
      if (!Number.isFinite(change)) return '—'
      return (change >= 0 ? '+' : '') + change.toFixed(2) + '%'
    },
    changeClass () {
      const change = this.hive.change
      if (!Number.isFinite(change) || change === 0) return ''
      return change > 0 ? 'is-up' : 'is-down'
    },
    blockLabel () {
      return this.stats ? formatCount(this.stats.headBlock) : '—'
    },
    blockLink () {
      return this.stats?.headBlock ? '/b/' + this.stats.headBlock : '/blocks'
    },
    participationLabel () {
      return this.stats ? this.stats.participationLabel : '—'
    },
    participationLabelText () {
      return this.stats ? participationStatusLabel(this.stats.participationStatus) : 'Unknown'
    },
    aprLabel () {
      const apr = Number(this.stats?.hbdSavingsApr)
      return Number.isFinite(apr) ? apr.toFixed(1) + '%' : '—'
    },
    vpLabel () {
      return this.votingPower.label
    },
    vpMeta () {
      return this.votingPower.meta
    },
    rcLabel () {
      return this.resourceCredits.label
    },
    rcMeta () {
      return this.resourceCredits.meta
    },
    accountLink () {
      return this.accountName ? '/@' + this.accountName : '/@' + this.signedInUser
    },
    updatedLabel () {
      if (!this.updatedAt) return 'Loading…'
      return 'Updated ' + new Date(this.updatedAt).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit'
      })
    }
  },
  watch: {
    '$hiveStore.user.username' () {
      this.load({ force: true })
    }
  },
  created () {
    if (this.applySnapshot(getHomeSnapshot())) return
    whenHomeSnapshot({ timeoutMs: 400 }).then(snapshot => {
      if (!this.hasData) this.applySnapshot(snapshot)
    })
  },
  mounted () {
    this.load()
    this.poller = pollWhileVisible(() => this.load(), 60000, { immediate: false })
    this.poller.start()
  },
  beforeUnmount () {
    this.requestToken += 1
    if (this.poller) {
      this.poller.stop()
      this.poller = null
    }
  },
  methods: {
    applySnapshot (snapshot) {
      let applied = false
      if (snapshot?.network?.props) {
        this.props = snapshot.network.props
        applied = true
      }
      const coins = snapshot?.market?.coins
      if (Array.isArray(coins) && coins.length) {
        const hive = coins.find(coin => coin.id === 'hive')
        const hbd = coins.find(coin => coin.id === 'hive_dollar')
        if (hive || hbd) {
          this.prices = {
            hive: hive
              ? { usd: hive.current_price, usd_24h_change: hive.price_change_percentage_24h }
              : null,
            hive_dollar: hbd
              ? { usd: hbd.current_price, usd_24h_change: hbd.price_change_percentage_24h }
              : null
          }
          applied = true
        }
      }
      if (applied) {
        this.updatedAt = Number(snapshot.generatedAt) || Date.now()
        this.loading = false
      }
      return applied
    },
    async load ({ force = false } = {}) {
      const token = ++this.requestToken
      this.loading = !this.hasData
      this.loadError = ''
      const name = this.signedInUser

      const [propsResult, pricesResult, accountResult, rcResult] = await Promise.allSettled([
        fetchGlobalProps({ force }),
        getHivePrices(force ? { maxAge: 0 } : {}),
        name ? fetchAccount(name, { force }) : Promise.resolve(null),
        name
          ? this.$hive.api.callAsync('rc_api.find_rc_accounts', { accounts: [name] })
          : Promise.resolve(null)
      ])
      if (token !== this.requestToken) return

      let failed = false
      if (propsResult.status === 'fulfilled' && propsResult.value && !propsResult.value.empty) {
        this.props = propsResult.value
      } else {
        failed = true
      }
      if (pricesResult.status === 'fulfilled' && pricesResult.value) {
        this.prices = pricesResult.value
      } else {
        failed = true
      }

      if (name) {
        if (accountResult.status === 'fulfilled' && accountResult.value) {
          this.account = accountResult.value
          this.accountName = accountResult.value.name || name
        } else {
          failed = true
        }
        const rcAccount = rcResult.status === 'fulfilled' ? rcResult.value?.rc_accounts?.[0] : null
        if (rcAccount) {
          this.rc = rcAccount
        } else {
          failed = true
        }
      } else {
        this.account = null
        this.accountName = ''
        this.rc = null
      }

      if (!failed) this.updatedAt = Date.now()
      if (failed && !this.hasData) {
        this.loadError = 'The chain pulse is unavailable right now.'
      } else if (failed) {
        this.loadError = 'Refresh failed — showing the last good pulse.'
      }
      this.loading = false
    }
  }
}
</script>
