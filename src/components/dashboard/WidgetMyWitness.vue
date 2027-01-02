<template>
  <div class="dw-mywitness">
    <dashboard-widget-state
      :state="widgetState"
      :error="witnessesError || loadError"
      :guest-title="$t('widgetMyWitness.guestTitle')"
      :guest-text="$t('widgetMyWitness.guestText')"
      @retry="retryAll"
    />

    <template v-if="widgetState === 'ready' || widgetState === 'stale'">
      <q-card-section v-if="witnessesError" class="dw-mywitness__notice" role="status">
        <q-icon name="warning" size="15px" aria-hidden="true" />
        <span>{{ witnessesError }}</span>
        <button type="button" class="dw-mywitness__retry" @click="loadWitnesses">{{ $t('widgetMyWitness.retry') }}</button>
      </q-card-section>

      <q-card-section v-if="position.found" class="dw-mywitness__body">
        <div class="dw-mywitness__head">
          <div class="dw-mywitness__rank">
            <span class="dw-mywitness__rank-number">#{{ position.rank }}</span>
            <span class="dw-mywitness__rank-total">{{ $t('widgetMyWitness.ofTotal', { total: position.total }) }}</span>
          </div>
          <span class="dw-mywitness__badge" :class="position.inTopTwenty ? 'is-good' : 'is-warn'">
            <q-icon :name="position.inTopTwenty ? 'verified' : 'trending_up'" size="14px" aria-hidden="true" />
            {{ position.inTopTwenty ? $t('widgetMyWitness.electingBlocks') : $t('widgetMyWitness.outsideTop20') }}
          </span>
        </div>

        <dl class="dw-mywitness__stats">
          <div>
            <dt>{{ $t('widgetMyWitness.approval') }}</dt>
            <dd>{{ position.hpLabel }}</dd>
          </div>
          <div>
            <dt>{{ $t('widgetMyWitness.missedBlocks') }}</dt>
            <dd>{{ $formatNumber(position.missed) }}</dd>
          </div>
          <div class="dw-mywitness__wide">
            <dt>{{ position.inTopTwenty ? $t('widgetMyWitness.standing') : $t('widgetMyWitness.toEnterTop20') }}</dt>
            <dd>{{ position.gapLabel }}</dd>
          </div>
        </dl>

        <div class="dw-mywitness__bar" role="img" :aria-label="$t('widgetMyWitness.barAria', { percent: Math.round(position.progress) })">
          <span class="dw-mywitness__bar-fill" :style="{ width: position.progress + '%' }"></span>
        </div>

        <p class="dw-mywitness__note">
          {{ $t('widgetMyWitness.feedUpdated', { time: feedLabel }) }}
        </p>
      </q-card-section>

      <q-card-section v-else-if="witnessesLoaded" class="home-panel__state">
        <q-icon name="info" size="22px" aria-hidden="true" />
        <span>{{ $t('widgetMyWitness.notWitness', { account: '@' + accountName }) }}</span>
        <router-link to="/witness" class="home-panel__link">{{ $t('widgetMyWitness.runOne') }}</router-link>
      </q-card-section>

      <q-card-section class="home-panel__footer">
        <router-link to="/witness">{{ $t('palette.cmd.witnessSettings.label') }}</router-link>
        <span>{{ $t('widgetMyWitness.top20Cutoff', { value: cutoffLabel }) }}</span>
      </q-card-section>
    </template>
  </div>
</template>

<style scoped>
.dw-mywitness__body {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding-top: 0.7rem;
}

.dw-mywitness__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.dw-mywitness__rank-number {
  color: var(--c-text);
  font-size: var(--fs-xl);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.dw-mywitness__rank-total {
  margin-left: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.dw-mywitness__badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.16rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.dw-mywitness__badge.is-good {
  background: color-mix(in srgb, var(--c-positive) 14%, transparent);
  color: var(--c-positive);
}

.dw-mywitness__badge.is-warn {
  background: color-mix(in srgb, var(--c-warning) 14%, transparent);
  color: var(--c-warning-soft);
}

.dw-mywitness__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
  margin: 0;
}

.dw-mywitness__stats > div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.4rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.dw-mywitness__wide {
  grid-column: 1 / -1;
}

.dw-mywitness__stats dt {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.dw-mywitness__stats dd {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.dw-mywitness__bar {
  overflow: hidden;
  height: 6px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
}

.dw-mywitness__bar-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--c-link), var(--c-link-hover));
}

.dw-mywitness__note {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.dw-mywitness__notice {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding-top: 0.55rem;
  padding-bottom: 0;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
}

.dw-mywitness__retry {
  margin-left: 0.15rem;
  padding: 0;
  border: 0;
  background: none;
  color: var(--c-link);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
</style>

<script>
import { t } from 'src/i18n'
import DashboardWidgetState from 'components/dashboard/DashboardWidgetState.vue'
import { accountWidgetMixin } from 'components/dashboard/accountWidgetMixin'
import { fetchWitnessSnapshot } from 'src/services/chain/chainData'
import { formatHp, relativeTime } from 'src/services/witness/witnesses'
import { myWitnessPosition } from 'src/services/dashboard/dashboardWidgets'

export default {
  name: 'WidgetMyWitness',
  components: { DashboardWidgetState },
  mixins: [accountWidgetMixin],
  props: {
    account: { type: String, default: '' }
  },
  data () {
    return {
      witnesses: [],
      witnessesGlobalProps: null,
      witnessesLoading: false,
      witnessesLoaded: false,
      witnessesError: '',
      witnessRequest: 0
    }
  },
  computed: {
    widgetState () {
      const base = this.state
      if (base === 'guest' || base === 'error') return base
      if (base === 'loading') return 'loading'
      if (this.witnessesError) return this.witnessesLoaded ? 'stale' : 'error'
      if (this.witnessesLoading || !this.witnessesLoaded) return 'loading'
      return base === 'stale' ? 'stale' : 'ready'
    },
    position () {
      if (!this.witnessesLoaded || !this.accountName) return { found: false, progress: 0 }
      return myWitnessPosition(this.witnesses, this.accountName, this.witnessesGlobalProps || this.globalProps)
    },
    feedLabel () {
      return relativeTime(this.position.lastFeed)
    },
    cutoffLabel () {
      return this.position.cutoffHp ? formatHp(this.position.cutoffHp) : '—'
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
        const snapshot = await fetchWitnessSnapshot(200)
        if (token !== this.witnessRequest) return
        this.witnesses = Array.isArray(snapshot.witnesses) ? snapshot.witnesses : []
        this.witnessesGlobalProps = snapshot.globalProps || null
        this.witnessesLoaded = true
      } catch (error) {
        if (token !== this.witnessRequest) return
        console.error('Failed to load witnesses for the my-witness widget', error)
        this.witnessesError = t('widgetMyWitness.loadError')
      } finally {
        if (token === this.witnessRequest) this.witnessesLoading = false
      }
    }
  }
}
</script>
