<template>
  <q-page class="analytics-page">
    <div class="analytics-shell">
      <nav class="analytics-crumb" aria-label="Breadcrumb">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>Analytics</span>
      </nav>

      <header class="analytics-head">
        <p class="analytics-kicker">Banksia Pro</p>
        <h1 class="analytics-title">Creator analytics</h1>
        <p class="analytics-lede">
          Page loads on Banksia and your blog — posts, referrers and daily
          readers, collected without cookies or cross-site tracking.
        </p>
      </header>

      <q-banner v-if="!loggedInUser" rounded class="analytics-banner">
        <template #avatar><q-icon name="login" /></template>
        Sign in with the Hive account you want analytics for.
      </q-banner>
      <q-banner v-else-if="requestedAccount && !canView" rounded class="analytics-banner">
        <template #avatar><q-icon name="info" /></template>
        You are signed in as <strong>@{{ loggedInUser }}</strong>. Sign in as
        <strong>@{{ requestedAccount }}</strong> to open that account's analytics.
      </q-banner>

      <q-banner v-if="error" rounded class="analytics-banner analytics-banner--error" role="alert">
        <template #avatar><q-icon name="error" /></template>
        {{ error }}
      </q-banner>

      <div v-if="loading" class="analytics-loading" role="status" aria-busy="true" aria-label="Loading analytics">
        <q-skeleton type="rect" height="110px" />
        <q-skeleton type="rect" height="220px" class="q-mt-md" />
      </div>

      <q-card v-else-if="canView && !status.entitled" flat bordered class="analytics-card analytics-upsell">
        <q-card-section>
          <p class="analytics-kicker">Upgrade</p>
          <h2 class="analytics-section-title">Unlock analytics for @{{ requestedAccount }}</h2>
          <p class="analytics-muted">
            Creator analytics is {{ planPrice }} for 30 days, paid directly on
            chain. Renew whenever you like; there is no automatic charge,
            platform fee, escrow or card.
          </p>
          <ul class="analytics-list">
            <li>Page views and unique readers for your content.</li>
            <li>Your most-read posts and products, with referrers.</li>
            <li>Countries, devices and the same views on your blog.</li>
            <li>First-party only: no cookies, no account identity, no third-party trackers.</li>
          </ul>
          <div class="analytics-actions">
            <q-btn unelevated no-caps color="primary" label="View the plan" :to="planUrl" />
            <q-btn flat no-caps label="Refresh" icon="refresh" :loading="loading" @click="load" />
          </div>
          <p class="analytics-note">
            Pay the <code>{{ planProduct }}</code> product from
            <strong>@{{ requestedAccount }}</strong>. Access opens after the
            transfer confirms; the collector starts counting from then.
          </p>
        </q-card-section>
      </q-card>

      <template v-else-if="canView && summary">
        <div class="analytics-toolbar">
          <div class="analytics-range" role="group" aria-label="Date range">
            <q-btn
              v-for="range in ranges"
              :key="range.id"
              no-caps
              :flat="days !== range.id"
              :unelevated="days === range.id"
              color="primary"
              :label="range.label"
              :aria-pressed="days === range.id"
              @click="setDays(range.id)"
            />
          </div>
          <q-btn flat no-caps icon="refresh" label="Refresh" :loading="loading" @click="load" />
        </div>

        <q-banner v-if="summary.views === 0" rounded class="analytics-banner">
          <template #avatar><q-icon name="info" /></template>
          <div>
            <strong>No views of your content yet.</strong>
            This dashboard counts consented views of pages owned by
            <strong>@{{ requestedAccount }}</strong> — posts, profile, blog and
            products. Generic app pages are not counted here. Open one of your
            posts or your profile while consented, then refresh.
            <router-link :to="'/@' + requestedAccount">Open your profile</router-link>.
          </div>
        </q-banner>

        <section class="analytics-kpis" aria-label="Summary">
          <article class="analytics-kpi">
            <span class="analytics-kpi__label">Page views</span>
            <strong class="analytics-kpi__value">{{ formatNumber(summary.views) }}</strong>
          </article>
          <article class="analytics-kpi">
            <span class="analytics-kpi__label">Unique readers</span>
            <strong class="analytics-kpi__value">{{ formatNumber(summary.uniques) }}</strong>
          </article>
          <article class="analytics-kpi">
            <span class="analytics-kpi__label">Posts &amp; products</span>
            <strong class="analytics-kpi__value">{{ formatNumber(summary.posts.length + products.length) }}</strong>
          </article>
        </section>

        <q-card flat bordered class="analytics-card">
          <q-card-section>
            <h2 class="analytics-section-title">Daily views</h2>
            <div class="analytics-chart" role="img" :aria-label="chartLabel">
              <div
                v-for="day in summary.series"
                :key="day.day"
                class="analytics-chart__day"
                :title="day.day + ': ' + day.views + ' views, ' + day.uniques + ' readers'"
              >
                <span class="analytics-chart__bar" :style="{ height: barHeight(day.views) }"></span>
                <span v-if="summary.series.length <= 14" class="analytics-chart__tick">{{ day.day.slice(5) }}</span>
              </div>
            </div>
            <p class="analytics-muted">{{ summary.from }} to {{ summary.to }}</p>
          </q-card-section>
        </q-card>

        <div class="analytics-grid">
          <q-card flat bordered class="analytics-card">
            <q-card-section>
              <h2 class="analytics-section-title">Top posts</h2>
              <div v-if="summary.posts.length" class="analytics-table-wrap">
                <table class="analytics-table">
                  <thead>
                    <tr><th scope="col">Post</th><th scope="col" class="analytics-num">Views</th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in summary.posts" :key="row.post">
                      <td><router-link :to="postUrl(row.post)">{{ row.post }}</router-link></td>
                      <td class="analytics-num">{{ formatNumber(row.views) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p v-else class="analytics-muted">No post views in this range yet.</p>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="analytics-card">
            <q-card-section>
              <h2 class="analytics-section-title">Referrers</h2>
              <ul v-if="summary.referrers.length" class="analytics-referrers">
                <li v-for="row in summary.referrers" :key="row.host">
                  <span>{{ row.host }}</span>
                  <strong>{{ formatNumber(row.views) }}</strong>
                </li>
              </ul>
              <p v-else class="analytics-muted">No referrers in this range yet.</p>
            </q-card-section>
          </q-card>
        </div>

        <div v-if="products.length || countries.length || devices.length" class="analytics-grid">
          <q-card v-if="products.length" flat bordered class="analytics-card">
            <q-card-section>
              <h2 class="analytics-section-title">Top products</h2>
              <div class="analytics-table-wrap">
                <table class="analytics-table">
                  <thead>
                    <tr><th scope="col">Product</th><th scope="col" class="analytics-num">Views</th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in products" :key="row.product">
                      <td><router-link :to="productUrl(row.product)">{{ row.product }}</router-link></td>
                      <td class="analytics-num">{{ formatNumber(row.views) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </q-card-section>
          </q-card>

          <q-card v-if="countries.length || devices.length" flat bordered class="analytics-card">
            <q-card-section>
              <h2 class="analytics-section-title">Audience</h2>
              <div class="analytics-audience">
                <div v-if="countries.length">
                  <h3 class="analytics-subtitle">Countries</h3>
                  <ul class="analytics-referrers">
                    <li v-for="row in countries" :key="row.country">
                      <span>{{ row.country }}</span>
                      <strong>{{ formatNumber(row.views) }}</strong>
                    </li>
                  </ul>
                </div>
                <div v-if="devices.length">
                  <h3 class="analytics-subtitle">Devices</h3>
                  <ul class="analytics-referrers">
                    <li v-for="row in devices" :key="row.device">
                      <span>{{ row.device }}</span>
                      <strong>{{ formatNumber(row.views) }}</strong>
                    </li>
                  </ul>
                </div>
              </div>
            </q-card-section>
          </q-card>
        </div>

        <p class="analytics-note">
          Counts are consented in-app route views. Unique readers are counted
          with an anonymised, day-rotating hash; no cookie, account name, raw IP
          or cross-day identity is stored. You can change consent in Settings.
        </p>

        <q-card v-if="isOperatorAccount" flat bordered class="analytics-card analytics-operator">
          <q-card-section>
            <div class="analytics-section-head">
              <div>
                <p class="analytics-kicker">Operator</p>
                <h2 class="analytics-section-title">All app usage</h2>
              </div>
              <q-btn
                v-if="operator"
                flat
                no-caps
                icon="lock"
                label="Lock"
                @click="clearOperatorSession"
              />
            </div>
            <p class="analytics-muted">
              Whole-app consented events plus the nginx server baseline. Only
              <strong>@ausbitbank</strong> and <strong>@banksia-io</strong> can
              unlock this view.
            </p>

            <div v-if="operatorError" class="analytics-operator__error" role="alert">
              {{ operatorError }}
            </div>

            <div v-if="!operator" class="analytics-actions">
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="lock_open"
                label="Unlock operator view"
                :loading="operatorBusy"
                @click="unlockOperator"
              />
            </div>

            <template v-else>
              <div class="analytics-kpis analytics-kpis--operator">
                <article class="analytics-kpi">
                  <span class="analytics-kpi__label">Client views</span>
                  <strong class="analytics-kpi__value">{{ formatNumber(operator.views) }}</strong>
                </article>
                <article class="analytics-kpi">
                  <span class="analytics-kpi__label">Visitors</span>
                  <strong class="analytics-kpi__value">{{ formatNumber(operator.visitors) }}</strong>
                </article>
                <article class="analytics-kpi">
                  <span class="analytics-kpi__label">Sessions</span>
                  <strong class="analytics-kpi__value">{{ formatNumber(operator.sessions) }}</strong>
                </article>
                <article class="analytics-kpi">
                  <span class="analytics-kpi__label">Server requests</span>
                  <strong class="analytics-kpi__value">{{ formatNumber(operator.serverRequests) }}</strong>
                </article>
              </div>

              <div class="analytics-grid">
                <div>
                  <h3 class="analytics-subtitle">Top routes</h3>
                  <div v-if="operator.routes.length" class="analytics-table-wrap">
                    <table class="analytics-table">
                      <thead>
                        <tr><th scope="col">Route</th><th scope="col" class="analytics-num">Views</th></tr>
                      </thead>
                      <tbody>
                        <tr v-for="row in operator.routes" :key="row.route">
                          <td>{{ row.route }}</td>
                          <td class="analytics-num">{{ formatNumber(row.views) }}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <p v-else class="analytics-muted">No client routes yet.</p>
                </div>
                <div>
                  <h3 class="analytics-subtitle">Top content owners</h3>
                  <div v-if="operator.owners.length" class="analytics-table-wrap">
                    <table class="analytics-table">
                      <thead>
                        <tr><th scope="col">Owner</th><th scope="col" class="analytics-num">Views</th></tr>
                      </thead>
                      <tbody>
                        <tr v-for="row in operator.owners" :key="row.owner">
                          <td>{{ row.owner }}</td>
                          <td class="analytics-num">{{ formatNumber(row.views) }}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <p v-else class="analytics-muted">No content-owner views yet.</p>
                </div>
              </div>

              <div class="analytics-grid">
                <div>
                  <h3 class="analytics-subtitle">Event types</h3>
                  <ul v-if="operator.types.length" class="analytics-referrers">
                    <li v-for="row in operator.types" :key="row.type">
                      <span>{{ row.type }}</span>
                      <strong>{{ formatNumber(row.events) }}</strong>
                    </li>
                  </ul>
                  <p v-else class="analytics-muted">No events yet.</p>
                </div>
                <div>
                  <h3 class="analytics-subtitle">Countries &amp; devices</h3>
                  <ul v-if="operator.countries.length || operator.devices.length" class="analytics-referrers">
                    <li v-for="row in operator.countries" :key="'c-' + row.country">
                      <span>{{ row.country }}</span>
                      <strong>{{ formatNumber(row.views) }}</strong>
                    </li>
                    <li v-for="row in operator.devices" :key="'d-' + row.device">
                      <span>{{ row.device }}</span>
                      <strong>{{ formatNumber(row.views) }}</strong>
                    </li>
                  </ul>
                  <p v-else class="analytics-muted">No audience data yet.</p>
                </div>
              </div>

              <p class="analytics-note">
                Operator session ends {{ operatorExpiresLabel }}. Client views and
                the nginx server baseline are counted separately.
              </p>
            </template>
          </q-card-section>
        </q-card>
      </template>
    </div>
  </q-page>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { formatDate, formatNumber } from 'src/i18n'
import { useHiveStore } from 'src/stores/hive'
import {
  ANALYTICS_DEFAULT_DAYS,
  ANALYTICS_PRICE,
  ANALYTICS_PRODUCT,
  ANALYTICS_RANGES
} from 'src/config/analytics'
import {
  fetchAnalyticsStatus,
  fetchAnalyticsSummary,
  fetchOperatorChallenge,
  fetchOperatorSummary,
  isAnalyticsPlanRequired,
  unlockOperator as unlockOperatorSession
} from 'src/services/analytics'
import { signAuthChallenge } from 'src/services/v4vappAuth'

export default {
  name: 'AnalyticsPage',
  data () {
    return {
      loading: true,
      error: '',
      status: { entitled: false, plan: 'analytics', status: 'missing' },
      summary: null,
      days: ANALYTICS_DEFAULT_DAYS,
      ranges: ANALYTICS_RANGES,
      loadSeq: 0,
      operator: null,
      operatorBusy: false,
      operatorError: '',
      operatorSession: '',
      operatorExpiresAt: ''
    }
  },
  computed: {
    loggedInUser () {
      return useHiveStore().user.username || ''
    },
    requestedAccount () {
      const query = String(this.$route.query.account || '').toLowerCase()
      return query || String(this.loggedInUser || '').toLowerCase()
    },
    canView () {
      return Boolean(this.loggedInUser && this.requestedAccount === this.loggedInUser)
    },
    isOperatorAccount () {
      return ['ausbitbank', 'banksia-io'].includes(this.requestedAccount)
    },
    operatorStorageKey () {
      return this.requestedAccount ? 'banksia.analyticsOperator.' + this.requestedAccount : ''
    },
    operatorExpiresLabel () {
      if (!this.operatorExpiresAt) return ''
      const time = Date.parse(this.operatorExpiresAt)
      return Number.isFinite(time) ? formatDate(time) : ''
    },
    planUrl () {
      return '/@' + ANALYTICS_PRODUCT
    },
    planProduct () {
      return ANALYTICS_PRODUCT
    },
    planPrice () {
      return ANALYTICS_PRICE
    },
    products () {
      return (this.summary && this.summary.products) || []
    },
    countries () {
      return (this.summary && this.summary.countries) || []
    },
    devices () {
      return (this.summary && this.summary.devices) || []
    },
    chartMax () {
      const series = (this.summary && this.summary.series) || []
      return Math.max(1, ...series.map(day => Number(day.views) || 0))
    },
    chartLabel () {
      return 'Daily page views from ' +
        ((this.summary && this.summary.from) || '') + ' to ' +
        ((this.summary && this.summary.to) || '')
    }
  },
  watch: {
    '$route.query.account' () {
      this.load()
    },
    loggedInUser () {
      this.load()
    }
  },
  created () {
    this.updateMeta()
    this.load()
  },
  methods: {
    updateMeta () {
      if (typeof window === 'undefined') return
      setPageMeta({
        title: 'Creator analytics — Banksia',
        description: 'Page views, top posts, referrers and daily unique readers for your Hive account.',
        url: '/analytics',
        baseUrl: window.location.origin,
        noindex: true
      })
    },
    async load () {
      const seq = ++this.loadSeq
      this.loading = true
      this.error = ''
      this.summary = null
      this.operator = null
      this.operatorError = ''
      this.status = { entitled: false, plan: 'analytics', status: 'missing' }
      if (!this.canView) {
        this.loading = false
        return
      }
      const account = this.requestedAccount
      try {
        const status = await fetchAnalyticsStatus({ account })
        if (seq !== this.loadSeq) return
        this.status = status
        if (!status.entitled) {
          this.loading = false
          return
        }
        const summary = await fetchAnalyticsSummary({ account, days: this.days })
        if (seq !== this.loadSeq) return
        this.summary = summary
        if (this.isOperatorAccount) this.loadOperator()
      } catch (error) {
        if (seq !== this.loadSeq) return
        if (!isAnalyticsPlanRequired(error)) {
          this.error = error && error.message ? error.message : 'Analytics could not be loaded.'
        }
        this.status = { ...this.status, entitled: false }
      } finally {
        if (seq === this.loadSeq) this.loading = false
      }
    },
    async setDays (days) {
      if (this.days === days) return
      this.days = days
      await this.load()
    },
    readOperatorSession () {
      if (!this.operatorStorageKey || typeof sessionStorage === 'undefined') return null
      try {
        const raw = sessionStorage.getItem(this.operatorStorageKey)
        if (!raw) return null
        const value = JSON.parse(raw)
        if (!value || !value.token) return null
        const expires = Date.parse(value.expiresAt || '')
        if (Number.isFinite(expires) && expires <= Date.now()) {
          sessionStorage.removeItem(this.operatorStorageKey)
          return null
        }
        return value
      } catch {
        return null
      }
    },
    async loadOperator () {
      if (!this.isOperatorAccount) return
      const stored = this.readOperatorSession()
      if (!stored) return
      try {
        const result = await fetchOperatorSummary({ days: this.days, session: stored.token })
        this.operator = result.operator
        this.operatorSession = stored.token
        this.operatorExpiresAt = (result.session && result.session.expiresAt) || stored.expiresAt
        this.operatorError = ''
      } catch (error) {
        this.operator = null
        if (error && error.status === 403) {
          this.clearOperatorSession()
        } else {
          this.operatorError = error && error.message ? error.message : 'The operator view could not be loaded.'
        }
      }
    },
    async unlockOperator () {
      if (!this.isOperatorAccount || this.operatorBusy) return
      this.operatorBusy = true
      this.operatorError = ''
      try {
        const account = this.requestedAccount
        const loginType = useHiveStore().user.loginType ||
          (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('loginType') : '') ||
          ''
        if (!loginType) {
          throw new Error('Sign in with Keychain, SmartLock or HiveAuth to unlock the operator view.')
        }
        const challenge = await fetchOperatorChallenge({ account })
        const proof = await signAuthChallenge({
          account,
          challenge: challenge.challenge,
          loginType
        })
        const result = await unlockOperatorSession({
          account,
          days: this.days,
          challenge: challenge.challenge,
          signature: proof.signature
        })
        this.operator = result.operator
        this.operatorSession = result.session.token
        this.operatorExpiresAt = result.session.expiresAt
        if (this.operatorStorageKey && typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(this.operatorStorageKey, JSON.stringify(result.session))
        }
      } catch (error) {
        this.operatorError = error && error.message ? error.message : 'The operator view could not be unlocked.'
      } finally {
        this.operatorBusy = false
      }
    },
    clearOperatorSession () {
      this.operator = null
      this.operatorSession = ''
      this.operatorExpiresAt = ''
      this.operatorError = ''
      if (this.operatorStorageKey && typeof sessionStorage !== 'undefined') {
        try {
          sessionStorage.removeItem(this.operatorStorageKey)
        } catch {}
      }
    },
    barHeight (views) {
      const ratio = (Number(views) || 0) / this.chartMax
      return Math.max(4, Math.round(ratio * 100)) + '%'
    },
    formatNumber (value) {
      return formatNumber(Number(value || 0))
    },
    postUrl (post) {
      const text = String(post || '')
      if (!text) return '/'
      const [author, permlink] = text.split('/')
      if (permlink) return '/@' + author + '/' + permlink
      return '/@' + this.requestedAccount + '/' + text
    },
    productUrl (product) {
      return '/pay?product=' + encodeURIComponent(String(product || ''))
    }
  }
}
</script>

<style scoped>
.analytics-page {
  background: var(--c-bg);
  color: var(--c-text);
}

.analytics-shell {
  width: 100%;
  max-width: 1040px;
  margin: 0 auto;
  padding: 20px 16px 64px;
}

.analytics-crumb {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 18px;
  font-size: 13px;
  color: var(--c-text-muted);
}

.analytics-crumb a {
  color: var(--c-link);
  text-decoration: none;
}

.analytics-head {
  margin-bottom: 20px;
}

.analytics-kicker {
  margin: 0 0 6px;
  font-size: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--c-primary);
}

.analytics-title {
  margin: 0;
  font-size: clamp(2rem, 5vw, 2.8rem);
  line-height: 1.1;
  letter-spacing: -0.02em;
}

.analytics-lede {
  max-width: 640px;
  margin: 12px 0 0;
  color: var(--c-text-muted);
  line-height: 1.6;
}

.analytics-banner {
  margin-bottom: 16px;
  background: var(--c-surface-1);
  color: var(--c-text);
}

.analytics-banner--error {
  border-left: 3px solid var(--c-negative);
}

.analytics-card {
  margin-top: 16px;
  background: var(--c-card);
  border: 1px solid var(--c-border);
  border-radius: 18px;
}

.analytics-section-title {
  margin: 0 0 12px;
  font-size: 1.15rem;
}

.analytics-muted {
  margin: 8px 0 0;
  color: var(--c-text-muted);
  line-height: 1.55;
}

.analytics-list {
  margin: 16px 0;
  padding-left: 20px;
  color: var(--c-text-soft);
  line-height: 1.7;
}

.analytics-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
}

.analytics-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}

.analytics-range {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  background: var(--c-surface-1);
}

.analytics-kpis {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-top: 16px;
}

.analytics-kpis--operator {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-top: 12px;
}

.analytics-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.analytics-operator {
  margin-top: 24px;
}

.analytics-operator__error {
  margin: 10px 0;
  padding: 10px 12px;
  border-left: 3px solid var(--c-negative);
  border-radius: 8px;
  background: color-mix(in srgb, var(--c-negative) 10%, transparent);
  color: var(--c-text);
}

.analytics-kpi {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 18px;
  border: 1px solid var(--c-border);
  border-radius: 16px;
  background: var(--c-card);
}

.analytics-kpi__label {
  font-size: 12px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--c-text-muted);
}

.analytics-kpi__value {
  font-size: clamp(1.6rem, 4vw, 2.2rem);
  font-variant-numeric: tabular-nums;
}

.analytics-chart {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  height: 180px;
  overflow-x: auto;
  padding-top: 8px;
}

.analytics-chart__day {
  display: flex;
  flex: 1 1 0;
  min-width: 6px;
  height: 100%;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  gap: 6px;
}

.analytics-chart__bar {
  display: block;
  width: 100%;
  min-height: 4px;
  border-radius: 4px 4px 0 0;
  background: linear-gradient(to top, var(--c-primary), var(--c-accent));
}

.analytics-chart__tick {
  font-size: 10px;
  color: var(--c-text-subtle);
  white-space: nowrap;
}

.analytics-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: 16px;
}

.analytics-subtitle {
  margin: 0 0 8px;
  font-size: 0.95rem;
  color: var(--c-text-soft);
}

.analytics-audience {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.analytics-table-wrap {
  overflow-x: auto;
}

.analytics-table {
  width: 100%;
  border-collapse: collapse;
}

.analytics-table th,
.analytics-table td {
  padding: 10px 8px;
  text-align: left;
  border-bottom: 1px solid var(--c-border-subtle);
}

.analytics-table th {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--c-text-muted);
}

.analytics-table a {
  color: var(--c-link);
  text-decoration: none;
  overflow-wrap: anywhere;
}

.analytics-table a:hover {
  text-decoration: underline;
}

.analytics-num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.analytics-referrers {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.analytics-referrers li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--c-border-subtle);
  color: var(--c-text-soft);
}

.analytics-referrers strong {
  font-variant-numeric: tabular-nums;
}

.analytics-note {
  margin-top: 22px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--c-text-subtle);
}

@media (max-width: 900px) {
  .analytics-kpis--operator {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .analytics-kpis,
  .analytics-kpis--operator,
  .analytics-grid,
  .analytics-audience {
    grid-template-columns: 1fr;
  }
}
</style>
