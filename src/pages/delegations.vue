<template>
  <q-page class="delegations-page">
    <account-header v-if="account !== undefined" :account="account" />

    <div class="delegations-wrap">
      <header class="delegations-head">
        <div>
          <h1 class="delegations-title">{{ $t('delegationsPage.title', { username }) }}</h1>
          <p class="delegations-intro">
            {{ $t('delegationsPage.intro') }}
          </p>
        </div>
        <div class="delegations-actions">
          <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('delegationsPage.refresh')" :loading="loading" @click="load" />
        </div>
      </header>

      <q-card v-if="error" flat bordered class="delegations-state delegations-state--error">
        <q-icon name="error_outline" size="2em" aria-hidden="true" />
        <span>{{ error }}</span>
        <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('common.retry')" @click="load" />
      </q-card>

      <div v-else-if="loading && !outgoing.length && !inbound.length" class="delegations-loading">
        <q-skeleton type="rect" height="96px" />
        <q-skeleton type="rect" height="180px" />
        <q-skeleton type="rect" height="180px" />
      </div>

      <template v-else>
        <section class="delegations-stats" :aria-label="$t('delegationsPage.summaryAria')">
          <div class="delegation-stat">
            <span class="delegation-stat__label">{{ $t('delegationsPage.delegatedOut') }}</span>
            <strong class="delegation-stat__value">{{ formatHp(summary.outgoingHp) }}</strong>
            <small>{{ $t('delegationsPage.delegationsShare', { count: summary.outgoingCount, percent: formatPercent(summary.outgoingShare * 100) }) }}</small>
          </div>
          <div class="delegation-stat">
            <span class="delegation-stat__label">{{ $t('delegationsPage.receivedIn') }}</span>
            <strong class="delegation-stat__value">{{ formatHp(summary.inboundHp) }}</strong>
            <small>{{ $t('delegationsPage.delegatorsShare', { count: summary.inboundCount, percent: formatPercent(summary.inboundShare * 100) }) }}</small>
          </div>
          <div class="delegation-stat">
            <span class="delegation-stat__label">{{ $t('delegationsPage.netDelegation') }}</span>
            <strong class="delegation-stat__value" :class="summary.netHp < 0 ? 'delegation-stat__value--negative' : ''">{{ formatSignedHp(summary.netHp) }}</strong>
            <small>{{ $t('delegationsPage.incomingMinusOutgoing') }}</small>
          </div>
          <div class="delegation-stat">
            <span class="delegation-stat__label">{{ $t('delegationsPage.effectiveHp') }}</span>
            <strong class="delegation-stat__value">{{ formatHp(effectiveHp) }}</strong>
            <small>{{ $t('delegationsPage.effectiveHpHint') }}</small>
          </div>
        </section>

        <div class="delegations-grid">
          <section class="delegations-card" aria-labelledby="outgoing-title">
            <div class="delegations-card__head">
              <div>
                <div class="delegations-card__eyebrow">{{ $t('delegationsPage.outgoing') }}</div>
                <h2 id="outgoing-title" class="delegations-card__title">{{ $t('delegationsPage.delegatedToOthers') }}</h2>
              </div>
              <q-badge color="blue-grey-9">{{ summary.outgoingCount }}</q-badge>
            </div>

            <div v-if="outgoing.length === 0" class="delegations-empty">
              <q-icon name="link_off" size="1.6em" color="grey" aria-hidden="true" />
              <span>{{ $t('delegationsPage.noOutgoing') }}</span>
            </div>

            <div v-else class="delegations-table-wrap">
              <table class="delegations-table">
                <caption class="sr-only">{{ $t('delegationsPage.outgoingCaption') }}</caption>
                <thead>
                  <tr>
                    <th scope="col">{{ $t('delegationsPage.delegatee') }}</th>
                    <th scope="col" class="delegations-table__num">{{ $t('delegationsPage.amount') }}</th>
                    <th scope="col">{{ $t('delegationsPage.since') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in outgoing" :key="row.delegatee">
                    <th scope="row"><router-link :to="'/@' + row.delegatee">@{{ row.delegatee }}</router-link></th>
                    <td class="delegations-table__num">
                      {{ formatHp(row.hp) }}
                      <span class="delegations-table__vests">{{ formatVests(row.vests) }}</span>
                    </td>
                    <td class="delegations-table__time">{{ relativeTime(row.min_delegation_time) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="delegations-card" aria-labelledby="inbound-title">
            <div class="delegations-card__head">
              <div>
                <div class="delegations-card__eyebrow">{{ $t('delegationsPage.incoming') }}</div>
                <h2 id="inbound-title" class="delegations-card__title">{{ $t('delegationsPage.delegatedToThisAccount') }}</h2>
              </div>
              <q-badge color="blue-grey-9">{{ summary.inboundCount }}</q-badge>
            </div>

            <div v-if="inbound.length === 0" class="delegations-empty">
              <q-icon name="link" size="1.6em" color="grey" aria-hidden="true" />
              <span>{{ $t('delegationsPage.noInbound') }}</span>
            </div>

            <div v-else class="delegations-table-wrap">
              <table class="delegations-table">
                <caption class="sr-only">{{ $t('delegationsPage.incomingCaption') }}</caption>
                <thead>
                  <tr>
                    <th scope="col">{{ $t('delegationsPage.delegator') }}</th>
                    <th scope="col" class="delegations-table__num">{{ $t('delegationsPage.amount') }}</th>
                    <th scope="col">{{ $t('delegationsPage.since') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in inbound" :key="row.delegator">
                    <th scope="row"><router-link :to="'/@' + row.delegator">@{{ row.delegator }}</router-link></th>
                    <td class="delegations-table__num">
                      {{ formatHp(row.hp) }}
                      <span class="delegations-table__vests">{{ formatVests(row.vests) }}</span>
                    </td>
                    <td class="delegations-table__time">{{ relativeTime(row.min_delegation_time) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <p class="delegations-note">
              {{ $t('delegationsPage.inboundNote', { limit: $formatNumber(historyLimit) }) }}
            </p>
          </section>
        </div>

        <section v-if="resilience.available" class="delegations-card delegations-resilience" aria-labelledby="resilience-title">
          <div class="delegations-card__head">
            <div>
              <div class="delegations-card__eyebrow">{{ $t('delegationsPage.resilience') }}</div>
              <h2 id="resilience-title" class="delegations-card__title">{{ $t('delegationsPage.stressTest') }}</h2>
            </div>
            <q-badge :color="resilienceBadgeColor" text-color="white">{{ resilienceLevelLabel }}</q-badge>
          </div>
          <p class="delegations-resilience__lead">{{ resilience.summary }}</p>
          <div class="delegations-resilience__grid">
            <div class="delegations-resilience__stat">
              <span>{{ $t('delegationsPage.currentEffectiveHp') }}</span>
              <strong>{{ formatHp(resilience.effectiveHp) }}</strong>
              <small>{{ $t('delegationsPage.inboundDelegationsShare', { percent: formatPercent(resilience.inboundShare * 100), count: resilience.inboundCount }) }}</small>
            </div>
            <div class="delegations-resilience__stat">
              <span>{{ $t('delegationsPage.ifTopDelegatorLeaves') }}</span>
              <strong>{{ formatHp(resilience.withoutTop1Hp) }}</strong>
              <small v-if="resilience.top1">{{ $t('delegationsPage.topDelegatorHolds', { delegator: resilience.top1.delegator, percent: formatPercent(resilience.top1Share * 100) }) }}</small>
            </div>
            <div class="delegations-resilience__stat">
              <span>{{ $t('delegationsPage.ifTop3Leave') }}</span>
              <strong>{{ formatHp(resilience.withoutTop3Hp) }}</strong>
              <small>{{ $t('delegationsPage.top3Share', { percent: formatPercent(resilience.top3Share * 100), count: resilience.top3.length }) }}</small>
            </div>
            <div class="delegations-resilience__stat">
              <span>{{ $t('delegationsPage.votingWeightNow') }}</span>
              <strong>{{ formatHp(resilience.votingWeight.current.hp) }}</strong>
              <small>{{ $t('delegationsPage.votingWeightWithoutTop1', { hp: formatHp(resilience.votingWeight.withoutTop1.hp) }) }}</small>
            </div>
          </div>
          <ul v-if="resilience.warnings.length" class="delegations-resilience__warnings">
            <li v-for="warning in resilience.warnings" :key="warning">
              <q-icon name="warning" size="14px" aria-hidden="true" /> {{ warning }}
            </li>
          </ul>
          <p v-if="resilience.top3.length" class="delegations-note">
            {{ $t('delegationsPage.topInboundDelegators') }}
            <template v-for="(row, index) in resilience.top3" :key="row.delegator">
              <template v-if="index">, </template>
              <router-link :to="'/@' + row.delegator">@{{ row.delegator }}</router-link> ({{ formatHp(row.hp) }})
            </template>.
          </p>
        </section>

        <section v-if="rcEvents.length" class="delegations-card delegations-changes" aria-labelledby="rc-title">
          <div class="delegations-card__head">
            <div>
              <div class="delegations-card__eyebrow">{{ $t('delegationsPage.resourceCredits') }}</div>
              <h2 id="rc-title" class="delegations-card__title">{{ $t('delegationsPage.recentRcChanges') }}</h2>
            </div>
            <q-badge color="blue-grey-9">{{ rcEvents.length }}</q-badge>
          </div>

          <ul class="delegations-timeline">
            <li v-for="event in rcEvents.slice(0, 20)" :key="'rc-' + event.trxId + '-' + event.index">
              <span class="delegations-timeline__badge" :class="'delegations-timeline__badge--' + event.direction">
                {{ directionLabel(event.direction) }}
              </span>
              <div class="delegations-timeline__body">
                <div class="delegations-timeline__title">
                  <template v-if="event.direction === 'in'">
                    {{ $t('delegationsPage.from') }} <router-link :to="'/@' + event.counterparty">@{{ event.counterparty }}</router-link>
                  </template>
                  <template v-else>
                    {{ $t('delegationsPage.to') }} <router-link :to="'/@' + event.counterparty">@{{ event.counterparty }}</router-link>
                  </template>
                  <span class="delegations-timeline__amount">{{ formatRc(event.rc) }}</span>
                </div>
                <div class="delegations-timeline__meta">
                  {{ relativeTime(event.timestamp) }}
                  <template v-if="event.trxId">
                    · <router-link :to="'/tx/' + event.trxId">{{ $t('delegationsPage.transaction') }}</router-link>
                  </template>
                </div>
              </div>
            </li>
          </ul>
        </section>

        <section class="delegations-card delegations-changes" aria-labelledby="changes-title">
          <div class="delegations-card__head">
            <div>
              <div class="delegations-card__eyebrow">{{ $t('delegationsPage.history') }}</div>
              <h2 id="changes-title" class="delegations-card__title">{{ $t('delegationsPage.recentChanges') }}</h2>
            </div>
            <q-badge color="blue-grey-9">{{ events.length }}</q-badge>
          </div>

          <div v-if="events.length === 0" class="delegations-empty">
            <q-icon name="history" size="1.6em" color="grey" aria-hidden="true" />
            <span>{{ $t('delegationsPage.noChanges') }}</span>
          </div>

          <ul v-else class="delegations-timeline">
            <li v-for="event in events.slice(0, 20)" :key="event.trxId + '-' + event.index">
              <span class="delegations-timeline__badge" :class="'delegations-timeline__badge--' + event.direction">
                {{ directionLabel(event.direction) }}
              </span>
              <div class="delegations-timeline__body">
                <div class="delegations-timeline__title">
                  <template v-if="event.direction === 'in'">
                    {{ $t('delegationsPage.from') }} <router-link :to="'/@' + event.counterparty">@{{ event.counterparty }}</router-link>
                  </template>
                  <template v-else-if="event.direction === 'out'">
                    {{ $t('delegationsPage.to') }} <router-link :to="'/@' + event.counterparty">@{{ event.counterparty }}</router-link>
                  </template>
                  <template v-else>
                    {{ $t('delegationsPage.returned') }}
                  </template>
                  <span class="delegations-timeline__amount">{{ formatHp(vestsToHp(event.vests)) }}</span>
                </div>
                <div class="delegations-timeline__meta">
                  {{ relativeTime(event.timestamp) }}
                  <template v-if="event.trxId">
                    · <router-link :to="'/tx/' + event.trxId">{{ $t('delegationsPage.transaction') }}</router-link>
                  </template>
                </div>
              </div>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </q-page>
</template>

<script>
import { formatNumber, t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import {
  fetchDelegationData,
  listOutgoingDelegations,
  resolveInboundDelegations,
  summarizeDelegations
} from 'src/services/delegations'
import { formatHp, relativeTime, vestsToHp as vestsToHpValue } from 'src/services/witness/witnesses'
import { delegationResilience } from 'src/services/delegationStress'
import AccountHeader from 'components/AccountHeader.vue'

export default {
  name: 'DelegationsPage',
  components: { AccountHeader },
  data () {
    return {
      username: this.$route.params.username || '',
      outgoing: [],
      inbound: [],
      events: [],
      rcEvents: [],
      loading: true,
      error: '',
      historyLimit: 1000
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
      return summarizeDelegations(this.outgoing, this.inbound, this.globalProps, this.account)
    },
    effectiveHp () {
      return vestsToHpValue(
        Math.max(0,
          Number(String(this.account?.vesting_shares || '0').split(' ')[0]) +
          Number(String(this.account?.received_vesting_shares || '0').split(' ')[0]) -
          Number(String(this.account?.delegated_vesting_shares || '0').split(' ')[0]) -
          Number(String(this.account?.vesting_withdraw_rate || '0').split(' ')[0])
        ),
        this.globalProps
      )
    },
    resilience () {
      return delegationResilience({
        account: this.account,
        inbound: this.inbound,
        globalProps: this.globalProps
      })
    },
    resilienceLevelLabel () {
      if (this.resilience.level === 'high') return t('delegationsPage.levelHigh')
      if (this.resilience.level === 'medium') return t('delegationsPage.levelMedium')
      if (this.resilience.level === 'low') return t('delegationsPage.levelLow')
      return t('delegationsPage.levelNone')
    },
    resilienceBadgeColor () {
      if (this.resilience.level === 'high') return 'orange-10'
      if (this.resilience.level === 'medium') return 'blue-grey-9'
      return 'green-10'
    }
  },
  watch: {
    '$route.params.username' () {
      this.username = this.$route.params.username || ''
      this.load()
    }
  },
  mounted () {
    this.load()
  },
  methods: {
    formatHp,
    relativeTime,
    vestsToHp (vests) {
      return vestsToHpValue(vests, this.globalProps)
    },
    formatVests (vests) {
      return formatNumber(Number(vests || 0), { maximumFractionDigits: 0 }) + ' VESTS'
    },
    formatRc (value) {
      const amount = Number(value)
      if (!Number.isFinite(amount) || amount <= 0) return 'RC'
      return formatNumber(amount) + ' RC'
    },
    formatPercent (value) {
      const number = Number(value)
      return Number.isFinite(number) ? number.toFixed(1) + '%' : '0%'
    },
    formatSignedHp (value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      return (number >= 0 ? '+' : '−') + formatHp(Math.abs(number))
    },
    directionLabel (direction) {
      if (direction === 'in') return t('delegationsPage.directionIn')
      if (direction === 'out') return t('delegationsPage.directionOut')
      return t('delegationsPage.directionReturn')
    },
    updateMeta () {
      setPageMeta({
        title: t('delegationsPage.metaTitle', { username: this.username }),
        description: t('delegationsPage.metaDescription', { username: this.username }),
        url: '/@' + this.username + '/delegations'
      })
    },
    async load () {
      if (!this.username) return
      this.loading = true
      this.error = ''
      this.updateMeta()

      try {
        if (!this.globalProps || this.globalProps.empty) await this.$hiveStore.getGlobalProps()
        if (this.account === undefined) await this.$hiveStore.getAccount(this.username)

        const [outgoingResult, dataResult] = await Promise.allSettled([
          listOutgoingDelegations(this.username, { limit: 1000 }),
          fetchDelegationData(this.username, { limit: this.historyLimit })
        ])

        this.outgoing = outgoingResult.status === 'fulfilled' ? outgoingResult.value : []
        const data = dataResult.status === 'fulfilled' ? dataResult.value : { events: [], rcEvents: [] }
        const events = data.events
        this.events = events
        this.rcEvents = data.rcEvents

        if (outgoingResult.status !== 'fulfilled' && dataResult.status !== 'fulfilled') {
          throw new Error('delegation load failed')
        }

        this.inbound = await resolveInboundDelegations(this.username, events, { concurrency: 4 })
      } catch {
        this.error = t('delegationsPage.loadError', { username: this.username })
        this.$q.notify({ type: 'negative', message: t('delegationsPage.loadFailed') })
      } finally {
        this.loading = false
      }
    }
  }
}
</script>

<style scoped>
.delegations-page {
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.delegations-wrap {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
}

.delegations-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.delegations-title {
  margin: 0;
  font-size: var(--font-page-title);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.delegations-intro {
  margin: 0.35rem 0 0;
  max-width: 72ch;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.delegations-actions {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  flex-wrap: wrap;
}

.delegations-state {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-4);
  color: var(--c-text-muted);
}

.delegations-state--error {
  color: var(--c-warning);
}

.delegations-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.delegations-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
  gap: var(--space-2);
  margin-bottom: var(--space-4);
}

.delegation-stat {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  min-width: 0;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.delegation-stat__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.delegation-stat__value {
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.delegation-stat__value--negative {
  color: var(--c-warning-soft);
}

.delegation-stat small {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.3;
}

.delegations-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.delegations-card {
  min-width: 0;
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.delegations-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.delegations-card__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.delegations-card__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.delegations-empty {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.5rem 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.delegations-table-wrap {
  overflow-x: auto;
}

.delegations-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-xs);
}

.delegations-table th,
.delegations-table td {
  padding: 0.38rem 0.2rem;
  border-top: 1px solid var(--border-subtle);
  text-align: left;
  vertical-align: top;
}

.delegations-table thead th {
  border-top: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.delegations-table tbody th {
  font-weight: 500;
}

.delegations-table a {
  color: var(--c-link);
  text-decoration: none;
}

.delegations-table a:hover {
  text-decoration: underline;
}

.delegations-table__num {
  text-align: right !important;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.delegations-table__vests {
  display: block;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.delegations-table__time {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.delegations-resilience__lead {
  margin: 0 0 0.6rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.delegations-resilience__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 165px), 1fr));
  gap: 0.65rem;
}

.delegations-resilience__stat {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.delegations-resilience__stat span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.delegations-resilience__stat strong {
  color: var(--c-text);
  font-size: var(--fs-md);
  font-variant-numeric: tabular-nums;
}

.delegations-resilience__stat small {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.delegations-resilience__warnings {
  margin: 0.6rem 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.delegations-resilience__warnings li {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  color: var(--c-warning-soft);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.delegations-note {
  margin: 0.55rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.delegations-changes {
  margin-top: 0;
}

.delegations-timeline {
  margin: 0;
  padding: 0;
  list-style: none;
}

.delegations-timeline li {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  padding: 0.4rem 0;
  border-top: 1px solid var(--border-subtle);
}

.delegations-timeline li:first-child {
  border-top: 0;
}

.delegations-timeline__badge {
  flex: none;
  min-width: 3.1rem;
  padding: 0.08rem 0.35rem;
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  text-align: center;
  text-transform: uppercase;
}

.delegations-timeline__badge--in {
  background: color-mix(in srgb, var(--c-positive) 16%, transparent);
  color: var(--c-positive);
}

.delegations-timeline__badge--out {
  background: color-mix(in srgb, var(--c-warning) 16%, transparent);
  color: var(--c-warning-soft);
}

.delegations-timeline__badge--return {
  background: color-mix(in srgb, var(--c-link) 16%, transparent);
  color: var(--c-link-hover);
}

.delegations-timeline__body {
  min-width: 0;
}

.delegations-timeline__title {
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
}

.delegations-timeline__title a {
  color: var(--c-link);
  text-decoration: none;
}

.delegations-timeline__title a:hover {
  text-decoration: underline;
}

.delegations-timeline__amount {
  margin-left: 0.35rem;
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}

.delegations-timeline__meta {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.delegations-timeline__meta a {
  color: var(--c-link);
}

@media (max-width: 599px) {
  .delegations-page {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }
}
</style>
