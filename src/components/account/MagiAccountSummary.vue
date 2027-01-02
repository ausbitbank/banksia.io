<template>
  <q-card flat bordered class="account-card magi-account">
    <q-card-section>
      <div class="account-card__head">
        <div>
          <div class="account-card__eyebrow">{{ $t('magiAccountSummary.eyebrow') }}</div>
          <h2 class="account-card__title account-card__title--small">Magi Network</h2>
        </div>
        <q-btn flat dense round icon="refresh" :aria-label="$t('magiAccountSummary.refreshAria')" :title="$t('magiAccountSummary.refreshAria')" :loading="loading" @click="load(true)" />
      </div>

      <div v-if="loading && !details" class="magi-account__state">
        <q-skeleton type="text" width="55%" />
        <q-skeleton type="text" width="80%" />
        <q-skeleton type="text" width="65%" />
      </div>

      <div v-else-if="error" class="magi-account__state">
        <q-icon name="cloud_off" size="18px" aria-hidden="true" />
        <span>{{ error }}</span>
        <q-btn flat dense no-caps color="primary" :label="$t('common.retry')" @click="load(true)" />
      </div>

      <template v-else-if="details">
        <div class="magi-account__rc">
          <div class="magi-account__rc-head">
            <span>{{ $t('magiAccountSummary.resourceCredits') }}</span>
            <strong>{{ rcLabel }}</strong>
          </div>
          <q-linear-progress rounded size="7px" :value="rcPercent / 100" color="primary" :aria-label="$t('magiAccountSummary.resourceCredits')" />
          <small>{{ $t('magiAccountSummary.percentAvailable', { percent: rcPercent }) }}</small>
        </div>

        <dl class="magi-account__stats">
          <div>
            <dt>{{ $t('magiAccountSummary.nonce') }}</dt>
            <dd>{{ details.nonce }}<small>{{ $t('magiAccountSummary.nextNonce', { nonce: details.nonce + 1 }) }}</small></dd>
          </div>
          <div>
            <dt>{{ $t('magiAccountSummary.nodeMode') }}</dt>
            <dd>{{ details.delegationMode || $t('magiAccountSummary.notANode') }}</dd>
          </div>
          <div>
            <dt>{{ $t('magiAccountSummary.consensusStake') }}</dt>
            <dd>{{ formatAmount(details.witnessStake) }}<small>HIVE</small></dd>
          </div>
        </dl>

        <div class="magi-account__links">
          <router-link :to="walletLink">{{ $t('magiAccountSummary.walletLink') }}</router-link>
          <router-link to="/magi">{{ $t('magiAccountSummary.contractsLink') }}</router-link>
          <router-link to="/nodes?network=magi">{{ $t('magiAccountSummary.nodesLink') }}</router-link>
        </div>
      </template>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.magi-account__state {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-direction: column;
  padding: 0.35rem 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-align: center;
}

.magi-account__rc {
  margin-top: 0.55rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.magi-account__rc-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.35rem;
}

.magi-account__rc-head span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.magi-account__rc-head strong {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.magi-account__rc small {
  display: block;
  margin-top: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.magi-account__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.45rem;
  margin: 0.55rem 0 0;
}

.magi-account__stats > div {
  min-width: 0;
  padding: 0.45rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.magi-account__stats dt {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.magi-account__stats dd {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.magi-account__stats dd small {
  display: block;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 400;
}

.magi-account__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.7rem;
  margin-top: 0.55rem;
  padding-top: 0.45rem;
  border-top: 1px solid var(--border-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.magi-account__links a {
  color: var(--c-link);
  text-decoration: none;
}

.magi-account__links a:hover {
  text-decoration: underline;
}

@media (max-width: 599px) {
  .magi-account__stats {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<script>
import { fetchMagiAccountDetails } from 'src/services/magi'
import { formatNumber } from 'src/i18n'

export default {
  name: 'MagiAccountSummary',
  props: {
    username: { type: String, required: true }
  },
  data () {
    return {
      details: null,
      loading: false,
      error: ''
    }
  },
  computed: {
    walletLink () {
      return '/@' + this.username + '/wallet#magi'
    },
    rcLabel () {
      if (!this.details) return '—'
      return this.formatCompact(this.details.rc.amount) + ' / ' + this.formatCompact(this.details.rc.max)
    },
    rcPercent () {
      const rc = this.details?.rc
      if (!rc?.max) return 0
      return Math.max(0, Math.min(100, Math.round((Number(rc.amount) / Number(rc.max)) * 100)))
    }
  },
  watch: {
    username () {
      this.details = null
      this.load()
    }
  },
  mounted () {
    this.load()
  },
  methods: {
    formatCompact (value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      return formatNumber(number, { maximumFractionDigits: 0 })
    },
    formatAmount (value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      return formatNumber(number, { minimumFractionDigits: 3, maximumFractionDigits: 3 })
    },
    async load (force = false) {
      if (!this.username || this.loading) return
      this.loading = true
      this.error = ''
      try {
        this.details = await fetchMagiAccountDetails(this.username, { force })
      } catch {
        this.details = null
        this.error = this.$t('magiAccountSummary.unavailable')
      } finally {
        this.loading = false
      }
    }
  }
}
</script>
