<template>
  <div class="dw-start">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">Your account</div>
        <h2 class="home-panel__title">
          <template v-if="accountName">@{{ accountName }}</template>
          <template v-else>Getting started</template>
        </h2>
      </div>
      <span v-if="summary.total" class="dw-start__progress">{{ summary.doneCount }}/{{ summary.total }}</span>
    </q-card-section>

    <dashboard-widget-state
      :state="state"
      :error="loadError"
      guest-title="Log in to track your first steps"
      guest-text="Profile, first post and follows for your own account."
      @retry="refresh"
    />

    <template v-if="state === 'ready' || state === 'stale'">
      <p v-if="followError" class="dw-start__notice" role="status">
        <q-icon name="cloud_off" size="15px" aria-hidden="true" />
        <span>{{ followError }}</span>
      </p>

      <div class="dw-start__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="summary.percent" aria-label="Getting started progress">
        <span :style="{ width: summary.percent + '%' }"></span>
      </div>

      <ul class="dw-start__list" role="list">
        <li v-for="step in summary.steps" :key="step.id">
          <router-link :to="step.to" class="dw-start__step" :class="{ 'is-done': step.done }">
            <span class="dw-start__mark" aria-hidden="true">
              <q-icon :name="step.done ? 'check' : step.unknown ? 'help' : 'circle'" size="15px" />
            </span>
            <span class="dw-start__body">
              <span class="dw-start__label">{{ step.label }}</span>
              <span class="dw-start__detail">{{ step.detail }}</span>
            </span>
            <span class="dw-start__cta">{{ step.done ? 'Done' : step.cta }}</span>
          </router-link>
        </li>
      </ul>

      <p v-if="summary.complete" class="dw-start__complete" role="status">
        <q-icon name="celebration" size="16px" aria-hidden="true" />
        You are set up. Keep posting, curating and finding your people.
      </p>

      <q-card-section class="home-panel__footer">
        <router-link to="/start">New to Hive</router-link>
        <router-link to="/communities">Find a community</router-link>
        <span>Browser-local drafts</span>
      </q-card-section>
    </template>
  </div>
</template>

<style scoped>
.dw-start {
  min-width: 0;
}

.dw-start__progress {
  flex: none;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.dw-start__notice {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin: 0;
  padding: 0.4rem 1rem 0;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.dw-start__bar {
  overflow: hidden;
  height: 5px;
  margin: 0.55rem 1rem 0.35rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
}

.dw-start__bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--c-link);
  transition: width 200ms ease;
}

.dw-start__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.dw-start__step {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.55rem 1rem;
  border-top: 1px solid var(--border-subtle);
  color: inherit;
  text-decoration: none;
}

.dw-start__list li:first-child .dw-start__step {
  border-top: 0;
}

.dw-start__step:hover,
.dw-start__step:focus-visible {
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  text-decoration: none;
}

.dw-start__mark {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--border-subtle);
  border-radius: 50%;
  color: var(--c-text-faint);
}

.dw-start__step.is-done .dw-start__mark {
  border-color: color-mix(in srgb, var(--c-positive) 45%, transparent);
  background: color-mix(in srgb, var(--c-positive) 12%, transparent);
  color: var(--c-positive);
}

.dw-start__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.dw-start__label {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.dw-start__step.is-done .dw-start__label {
  color: var(--c-text-subtle);
}

.dw-start__detail {
  overflow: hidden;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dw-start__cta {
  flex: none;
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.dw-start__step.is-done .dw-start__cta {
  color: var(--c-text-faint);
}

.dw-start__complete {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  padding: 0.55rem 1rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-positive);
  font-size: var(--fs-2xs);
}

@media (max-width: 479px) {
  .dw-start__detail {
    white-space: normal;
  }
}
</style>

<script>
import DashboardWidgetState from 'components/dashboard/DashboardWidgetState.vue'
import { accountWidgetMixin } from 'components/dashboard/accountWidgetMixin'
import { fetchFollowCount } from 'src/services/chain/chainData'
import { gettingStartedSummary } from 'src/services/gettingStarted'

export default {
  name: 'WidgetGettingStarted',
  components: { DashboardWidgetState },
  mixins: [accountWidgetMixin],
  data () {
    return {
      followCount: null,
      followLoading: false,
      followError: '',
      followAccount: ''
    }
  },
  computed: {
    summary () {
      return gettingStartedSummary({
        account: this.accountRecord,
        followCount: this.followCount
      })
    }
  },
  methods: {
    refresh () {
      return this.reload(true)
    },
    applyAccountData (result, force = false) {
      const name = result.accountName || this.targetAccount
      if (!name) return
      if (this.followAccount && this.followAccount !== name) {
        this.followCount = null
        this.followError = ''
      }
      this.followAccount = name
      this.loadFollowCount(name, force)
    },
    async loadFollowCount (name, force = false) {
      if (!name) return
      this.followLoading = true
      this.followError = ''
      try {
        const result = await fetchFollowCount(name, { force })
        if (this.followAccount !== name) return
        this.followCount = result && typeof result === 'object' ? result : null
        if (!this.followCount) throw new Error('Empty follow count response')
      } catch (error) {
        if (this.followAccount !== name) return
        console.error('Failed to load follow count for @' + name, error)
        this.followCount = null
        this.followError = 'Follow counts could not be checked — that step may be incomplete.'
      } finally {
        if (this.followAccount === name) this.followLoading = false
      }
    }
  }
}
</script>
