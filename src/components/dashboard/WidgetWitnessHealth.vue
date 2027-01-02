<template>
  <div class="dw-whealth">
    <dashboard-widget-state
      :state="viewState"
      :error="loadError || witnessesError"
      :guest-title="$t('widgetWitnessHealth.guestTitle')"
      :guest-text="$t('widgetWitnessHealth.guestText')"
      @retry="retryAll"
    />

    <template v-if="viewState === 'ready' || viewState === 'stale'">
      <q-card-section class="dw-whealth__body">
        <div class="dw-whealth__hero">
          <q-icon
            :name="witnessesError && !witnesses.length ? 'cloud_off' : summary.notHealthy ? 'warning' : 'verified_user'"
            size="25px"
            :class="witnessesError && !witnesses.length ? 'is-warn' : summary.notHealthy ? 'is-warn' : 'is-good'"
            aria-hidden="true"
          />
          <div>
            <div class="dw-whealth__title">
              <template v-if="witnessesLoading && !witnesses.length">{{ $t('widgetWitnessHealth.checking') }}</template>
              <template v-else-if="witnessesError && !witnesses.length">{{ $t('widgetWitnessHealth.unavailable') }}</template>
              <template v-else-if="!summary.votesUsed">{{ $t('widgetWitnessHealth.noVotes') }}</template>
              <template v-else-if="!summary.total">{{ $t('widgetWitnessHealth.notRanked') }}</template>
              <template v-else-if="summary.notHealthy">{{ $t('widgetWitnessHealth.notHealthy', { notHealthy: summary.notHealthy, total: summary.total }) }}</template>
              <template v-else-if="summary.missing">{{ $t('widgetWitnessHealth.rankedHealthy', { total: summary.total, missing: summary.missing }) }}</template>
              <template v-else>{{ $t('widgetWitnessHealth.allHealthy', { total: summary.total }) }}</template>
            </div>
            <div class="dw-whealth__sub">
              <template v-if="witnessesError">
                {{ witnessesError }}
                <button type="button" class="dw-whealth__retry" @click="loadWitnesses">{{ $t('common.retry') }}</button>
              </template>
              <template v-else>
                {{ $t('widgetWitnessHealth.votesUsed', { used: summary.votesUsed, max: summary.votesMax, weight: summary.weightLabel }) }}
              </template>
            </div>
          </div>
        </div>

        <p v-if="!witnessesLoading && !witnessesError && !summary.votesUsed" class="dw-whealth__zero">
          {{ $t('widgetWitnessHealth.zeroVotes', { count: summary.votesMax }) }}
          <router-link to="/witnesses">{{ $t('governance.voteReminder.action') }}</router-link>
        </p>

        <dl class="dw-whealth__stats">
          <div>
            <dt>{{ $t('widgetWitnessHealth.healthy') }}</dt>
            <dd class="is-good">{{ summary.ok }}</dd>
          </div>
          <div>
            <dt>{{ $t('widgetWitnessHealth.warning') }}</dt>
            <dd :class="{ 'is-warn': summary.warning }">{{ summary.warning }}</dd>
          </div>
          <div>
            <dt>{{ $t('widgetWitnessHealth.critical') }}</dt>
            <dd :class="{ 'is-bad': summary.critical }">{{ summary.critical }}</dd>
          </div>
          <div>
            <dt>{{ $t('widgetWitnessHealth.staleFeeds') }}</dt>
            <dd :class="{ 'is-warn': summary.staleFeeds }">{{ summary.staleFeeds }}</dd>
          </div>
        </dl>

        <div class="dw-whealth__slate">
          <span class="dw-whealth__slate-label">{{ $t('widgetWitnessHealth.voteSlate') }}</span>
          <div class="dw-whealth__bar" role="img" :aria-label="$t('widgetWitnessHealth.votesUsedAria', { used: summary.votesUsed, max: summary.votesMax })">
            <span class="dw-whealth__bar-fill" :style="{ width: slatePercent + '%' }"></span>
          </div>
          <span class="dw-whealth__slate-count">{{ summary.votesUsed }}/{{ summary.votesMax }}</span>
        </div>

        <div v-if="summary.issues.length" class="dw-whealth__issues-wrap">
          <div class="dw-whealth__issues-title">{{ $t('widgetWitnessHealth.needsAttention') }}</div>
          <ul class="dw-whealth__issues">
            <li v-for="row in summary.issues" :key="row.owner" class="dw-whealth__issue">
              <router-link :to="{ name: 'witnesses', query: { search: row.owner } }" class="dw-whealth__owner">@{{ row.owner }}</router-link>
              <span class="dw-whealth__chips">
                <span
                  v-for="warning in row.warnings"
                  :key="warning.id"
                  class="dw-whealth__chip"
                  :class="'is-' + warning.severity"
                  :title="warning.detail"
                >{{ warning.label }}</span>
              </span>
            </li>
          </ul>
        </div>
        <p v-else-if="summary.notHealthy" class="dw-whealth__note">
          {{ $t('widgetWitnessHealth.notHealthyNoDetails', { count: summary.notHealthy }) }}
        </p>

        <p v-if="!witnessesLoading && !witnessesError && summary.missing" class="dw-whealth__note">
          {{ $t('widgetWitnessHealth.missingRanked', { count: summary.missing }) }}
        </p>
      </q-card-section>

      <q-card-section class="home-panel__footer">
        <router-link to="/witnesses">{{ $t('widgetWitnessHealth.reviewVotes') }}</router-link>
        <router-link to="/witness">{{ $t('widgetWitnessHealth.witnessConsole') }}</router-link>
      </q-card-section>
    </template>
  </div>
</template>

<style scoped>
.dw-whealth__body {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding-top: 0.7rem;
}

.dw-whealth__hero {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
}

.dw-whealth__hero .is-good {
  color: var(--c-positive);
}

.dw-whealth__hero .is-warn {
  color: var(--c-warning);
}

.dw-whealth__title {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.dw-whealth__sub {
  margin-top: 0.1rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.dw-whealth__retry {
  margin-left: 0.25rem;
  padding: 0;
  border: 0;
  background: none;
  color: var(--c-link);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.dw-whealth__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.35rem;
  margin: 0;
}

.dw-whealth__stats > div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.dw-whealth__stats dt {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.dw-whealth__stats dd {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.dw-whealth__stats dd.is-good {
  color: var(--c-positive);
}

.dw-whealth__stats dd.is-warn {
  color: var(--c-warning-soft);
}

.dw-whealth__stats dd.is-bad {
  color: var(--c-negative);
}

.dw-whealth__slate {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.dw-whealth__slate-label,
.dw-whealth__slate-count {
  flex: none;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.dw-whealth__bar {
  flex: 1;
  overflow: hidden;
  height: 6px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
}

.dw-whealth__bar-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--c-link), var(--c-link-hover));
}

 .dw-whealth__note {
   margin: 0;
   color: var(--c-text-faint);
   font-size: var(--fs-2xs);
 }

.dw-whealth__zero {
   margin: 0;
   color: var(--c-text-subtle);
   font-size: var(--fs-xs);
   line-height: 1.45;
 }

.dw-whealth__issues-wrap {
   display: flex;
   flex-direction: column;
   gap: 0.3rem;
 }

.dw-whealth__issues-title {
   color: var(--c-text-faint);
   font-size: var(--fs-2xs);
   letter-spacing: 0.04em;
   text-transform: uppercase;
 }

.dw-whealth__issues {
   display: flex;
   flex-direction: column;
   gap: 0.3rem;
   max-height: 14rem;
   margin: 0;
   padding: 0;
   overflow: auto;
   list-style: none;
 }

.dw-whealth__issue {
   display: flex;
   align-items: flex-start;
   gap: 0.35rem;
   flex-wrap: wrap;
 }

.dw-whealth__owner {
   color: var(--c-link);
   font-size: var(--fs-2xs);
   font-weight: 600;
   text-decoration: none;
 }

.dw-whealth__chips {
   display: flex;
   gap: 0.25rem;
   flex-wrap: wrap;
 }

.dw-whealth__chip {
   display: inline-flex;
   align-items: center;
   padding: 0.04rem 0.38rem;
   border-radius: var(--radius-pill);
   background: color-mix(in srgb, var(--c-warning) 14%, transparent);
   color: var(--c-warning-soft);
   font-size: var(--fs-2xs);
   line-height: 1.45;
 }

.dw-whealth__chip.is-critical {
   background: color-mix(in srgb, var(--c-negative) 14%, transparent);
   color: var(--c-negative);
 }

@media (max-width: 479px) {
  .dw-whealth__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

<script>
import DashboardWidgetState from 'components/dashboard/DashboardWidgetState.vue'
import { accountWidgetMixin } from 'components/dashboard/accountWidgetMixin'
import { fetchWitnessSnapshot } from 'src/services/chain/chainData'
import { voteHealthSummary } from 'src/services/dashboard/dashboardWidgets'
import { t } from 'src/i18n'

export default {
  name: 'WidgetWitnessHealth',
  components: { DashboardWidgetState },
  mixins: [accountWidgetMixin],
  props: {
    account: { type: String, default: '' }
  },
   data () {
     return {
       witnesses: [],
       witnessGlobalProps: null,
       witnessesLoading: false,
       witnessesError: '',
       hardforkVersion: '',
       witnessRequest: 0
     }
   },
   computed: {
    summary () {
      return voteHealthSummary(
        this.witnesses,
        this.accountRecord,
        this.witnessGlobalProps,
        { hardforkVersion: this.hardforkVersion }
      )
    },
    slatePercent () {
      return Math.min(100, (this.summary.votesUsed / this.summary.votesMax) * 100)
    },
    viewState () {
      if (!this.targetAccount) return 'guest'
      if (this.loading) return 'loading'
      if (this.loadError) return this.loaded ? 'stale' : 'error'
      if (!this.loaded) return 'loading'
      if (this.witnessesError) return this.witnesses.length ? 'stale' : 'error'
      if (this.witnessesLoading && !this.witnesses.length) return 'loading'
      return 'ready'
    }
  },
   created () {
     this.loadWitnesses()
   },
   beforeUnmount () {
     this.witnessRequest += 1
   },
   methods: {
     retryAll () {
       this.refresh()
       this.loadWitnesses()
     },
     async loadWitnesses () {
       const token = ++this.witnessRequest
       this.witnessesLoading = true
       this.witnessesError = ''
       try {
         // Keep the witness rows and the head they are judged against from the
         // same read, so a cached head cannot make healthy votes look missed.
         const hardforkPromise = this.$hive?.api?.callAsync
           ? this.$hive.api.callAsync('condenser_api.get_hardfork_version', []).catch(() => '')
           : Promise.resolve('')
         const [snapshot, hardforkVersion] = await Promise.all([
           fetchWitnessSnapshot(200),
           hardforkPromise
         ])
         if (token !== this.witnessRequest) return
         this.witnesses = Array.isArray(snapshot.witnesses) ? snapshot.witnesses : []
         this.witnessGlobalProps = snapshot.globalProps || null
         this.hardforkVersion = String(hardforkVersion || snapshot.hardforkVersion || '')
       } catch (error) {
         if (token !== this.witnessRequest) return
         console.error('Failed to load witnesses for the witness-health widget', error)
         this.witnessesError = t('widgetWitnessHealth.loadFailed')
       } finally {
         if (token === this.witnessRequest) this.witnessesLoading = false
       }
     }
   }
}
</script>
