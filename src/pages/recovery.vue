<template>
  <q-page class="net-page recovery-page">
    <div class="net-shell recovery-shell">
      <page-header
        eyebrow="Security"
        title="Account recovery & key safety"
        intro="Review recent authority changes, find signs of compromise, prepare owner operations, and coordinate with a recovery account. Public chain data only — Banksia never asks for an owner key."
      >
        <template #actions>
          <q-btn no-caps outline color="primary" icon="gavel" label="Witness settings" to="/witness" />
          <q-btn flat round dense icon="refresh" aria-label="Re-check recovery state" title="Re-check recovery state" :loading="loading" @click="load" />
        </template>
      </page-header>

      <div class="recovery-lookup">
        <template v-if="lookupOpen || !name">
          <q-input
            v-model.trim="lookup"
            dense
            outlined
            label="Account to review"
            placeholder="username"
            class="recovery-lookup__input"
            @keyup.enter="openAccount"
          >
            <template #prepend><span class="recovery-lookup__at">@</span></template>
          </q-input>
          <q-btn no-caps outline color="primary" icon="search" label="Check account" @click="openAccount" />
          <q-btn v-if="name" flat dense no-caps color="primary" label="Cancel" @click="lookupOpen = false" />
        </template>
        <template v-else>
          <span class="recovery-lookup__signed">
            Reviewing <strong>@{{ name }}</strong>
            <template v-if="signedIn"> · signed in as <router-link :to="'/@' + signedIn">@{{ signedIn }}</router-link></template>
          </span>
          <q-btn flat dense no-caps color="primary" icon="person_search" label="Check another account" @click="lookupOpen = true" />
        </template>
      </div>

      <data-notice
        v-if="partialErrors.length"
        variant="stale"
        :message="partialMessage"
        action-label="Retry"
        @action="load"
      />
      <data-notice
        v-if="routeError"
        variant="error"
        :message="routeError"
        action-label="Dismiss"
        @action="routeError = ''"
      />

      <q-card v-if="!name" flat bordered class="net-state recovery-state">
        <q-icon name="manage_accounts" size="2.2em" color="primary" aria-hidden="true" />
        <h2 class="recovery-state__title">Choose an account</h2>
        <p>
          Enter a Hive account above, or sign in to review your own recovery state. Signed-out checks are read-only.
        </p>
      </q-card>

      <q-card v-else-if="loading && !account" flat bordered class="recovery-state">
        <q-skeleton type="rect" height="80px" />
        <q-skeleton type="rect" height="260px" class="q-mt-md" />
      </q-card>

      <q-card v-else-if="loadError && !account" flat bordered class="net-state net-state--error">
        <q-icon name="error_outline" size="2em" aria-hidden="true" />
        <div>{{ loadError }}</div>
        <q-btn flat dense no-caps color="primary" icon="refresh" label="Retry" @click="load" />
      </q-card>

      <template v-else-if="account">
        <recovery-console-hero
          :mode="consoleMode"
          :level="level"
          :level-label="levelLabel"
          :next-action="nextAction"
          :finding-count="findings.length"
          :recovery-mode="Boolean($hiveStore.recoveryMode?.active)"
          @action="runNextAction"
          @tab="setTab"
        />

        <recovery-section-nav
          :model-value="activeTab"
          :alerts="tabAlerts"
          :mode="consoleMode"
          @update:model-value="onTabChange"
        />

        <q-tab-panels
          v-model="activeTab"
          :animated="false"
          keep-alive
          class="recovery-panels"
        >
          <q-tab-panel name="overview" class="recovery-panel">
            <recovery-status-card
              :account="account"
              :level="level"
              :level-label="levelLabel"
              :window="window"
              :request="request"
              :pending-change="pendingChange"
              :recovery-health="health"
              :checklist="checklist"
              :baseline="baselineForView"
              :owner-verification="ownerVerification"
              :loading="loading"
              :show-level="false"
            />

            <recovery-findings-card
              :findings="findings"
              :limit="3"
              @action="handleAction"
              @show-all="setTab('review')"
            />

            <authority-timeline :events="overviewTimeline" />

            <div v-if="timeline.length > overviewTimeline.length" class="recovery-more">
              <q-btn flat no-caps color="primary" icon="expand_more" :label="'Show all ' + timeline.length + ' changes in Review'" @click="setTab('review')" />
            </div>

            <q-expansion-item
              id="recovery-explainer"
              class="home-card recovery-mini recovery-explainer"
              icon="help_outline"
              label="What recovery can do — plain language"
              caption="One paragraph, no jargon. Open when you need the background."
            >
              <q-card-section>
                <ul class="recovery-explainer__list">
                  <li>The trustee files a 24-hour recovery request with active authority.</li>
                  <li>You complete it with a new owner key and a previous owner key that is less than 30 days old.</li>
                  <li>If the attacker changed your owner key, your old key is what makes recovery possible.</li>
                  <li>If you only lost every owner key and have no old key, the chain cannot restore the account.</li>
                  <li>Owner operations cannot be signed by Keychain, HiveAuth or SmartLock dApp sessions. Banksia hands them to an owner-capable tool or the offline signer instead.</li>
                </ul>
                <p class="recovery-mini__hint">
                  More background: <a href="https://hive.blog/@hive.recovery" target="_blank" rel="noopener noreferrer">@hive.recovery</a>.
                </p>
              </q-card-section>
            </q-expansion-item>
          </q-tab-panel>

          <q-tab-panel name="review" class="recovery-panel">
            <recovery-findings-card id="recovery-findings" :findings="findings" @action="handleAction" />

            <authority-timeline id="authority-timeline" :events="timeline" />

            <q-card id="recovery-key-reuse" flat bordered class="home-card recovery-mini">
              <q-card-section>
                <div class="recovery-mini__head">
                  <div>
                    <div class="recovery-mini__eyebrow">Key reuse</div>
                    <h2 class="recovery-mini__title">Shared keys</h2>
                  </div>
                  <q-badge :color="keyReuseCount ? 'orange-9' : 'green-9'" :text-color="keyReuseCount ? 'black' : 'white'" :label="keyReuseCount ? keyReuseCount + ' shared' : 'None found'" />
                </div>
                <p v-if="!keyReferences.length" class="recovery-mini__hint">Key reuse was not checked.</p>
                <ul v-else class="recovery-mini__list">
                  <li v-for="row in keyReferences" :key="row.key">
                    <code>{{ shortKey(row.key) }}</code>
                    <span>{{ row.accounts.length ? row.accounts.map(name => '@' + name).join(', ') : 'No accounts returned' }}</span>
                  </li>
                </ul>
                <p class="recovery-mini__hint">
                  A key used by more than one account is a shared blast radius. Rotate it if the accounts should be independent.
                </p>
              </q-card-section>
            </q-card>

            <key-age-card
              :account="account"
              :timeline="timeline"
              :witness="witness"
              :fingerprint="fingerprint"
            />

            <panic-actions-card
              id="recovery-panic"
              :account="account"
              :exposures="exposures"
              :recurrent-transfers="recurrentTransfers"
              :open-orders="openOrders"
              :savings-withdrawals="savingsWithdrawals"
              :withdraw-routes="withdrawRoutes"
              @cancel-powerdown="cancelPowerdown"
              @cancel-recurring="cancelRecurring"
              @cancel-order="cancelOrder"
              @cancel-savings="cancelSavings"
              @cancel-withdraw-route="cancelWithdrawRoute"
              @clear-proxy="clearProxy"
            />

            <device-lockdown-card id="recovery-device-lock" class="q-mt-md" />
          </q-tab-panel>

          <q-tab-panel name="recover" class="recovery-panel">
            <q-banner v-if="consoleMode === 'trustee'" rounded class="recovery-trustee-mode">
              <template #avatar><q-icon name="support_agent" color="primary" aria-hidden="true" /></template>
              <strong>You are the trustee.</strong>
              File or cancel the request below with your active key. Do not prepare or sign owner operations — the account owner completes recovery after you file.
            </q-banner>

            <recovery-drill-card
              v-if="consoleMode !== 'trustee'"
              id="recovery-drill"
              :account="account"
              :owner-history="window.entries"
              :verified="ownerVerification"
              @verified="onOwnerVerified"
            />

            <recovery-account-card
              v-if="consoleMode !== 'trustee'"
              :account="account"
              :health="health"
              :pending-change="pendingChange"
              :window="window"
              @change="openOwnerMode('recovery-account')"
            />

            <trustee-request-panel
              id="recovery-trustee"
              ref="trusteePanel"
              :account="account"
              :incoming="incomingPacket"
              :signed-in="signedIn"
              :owner-history="window.entries"
              :has-existing-request="Boolean(request && !request.expired)"
              @link="trusteeLink = $event"
            />

            <q-banner v-if="consoleMode === 'trustee'" rounded class="recovery-trustee-mode">
              <template #avatar><q-icon name="info" color="primary" aria-hidden="true" /></template>
              <strong>After you file</strong>
              <div>
                @{{ name }} has 24 hours to complete recovery with a new owner key and a recent previous owner key. That step is signed by the owner, not by you.
              </div>
            </q-banner>

            <template v-if="consoleMode !== 'trustee'">
              <q-banner v-if="signedIn && !isSelf" rounded class="recovery-trustee-mode">
                <template #avatar><q-icon name="info" color="primary" aria-hidden="true" /></template>
                <strong>You are signed in as @{{ signedIn }}, not @{{ name }}.</strong>
                Owner operations must be signed by @{{ name }} or in an offline owner tool. The workflows below prepare the operation only.
              </q-banner>

              <owner-workflow
                ref="ownerWorkflow"
                :account="account"
                :owner-history="window.entries"
                :pending-request="recoveryRequest"
              />
            </template>
          </q-tab-panel>

          <q-tab-panel name="harden" class="recovery-panel">
            <security-notifications-card
              id="recovery-notifications"
              :account="name"
              :signed-in="signedIn"
              :fingerprint="fingerprint?.hash || ''"
              :baseline="baselineForView"
              :request="recoveryRequest"
              @refresh="load"
            />

            <recovery-mode-card id="recovery-mode" :signed-in="signedIn" />

            <q-card id="recovery-baseline" flat bordered class="home-card recovery-mini">
              <q-card-section>
                <div class="recovery-mini__head">
                  <div>
                    <div class="recovery-mini__eyebrow">Baseline</div>
                    <h2 class="recovery-mini__title">Trusted authorities</h2>
                  </div>
                  <q-badge v-if="baseline" color="green-9" label="Stored" />
                  <q-badge v-else color="grey-7" label="Not marked" />
                </div>
                <p class="recovery-mini__hint">
                  A local fingerprint of the public owner/active/posting/memo state. It never contains a private key.
                </p>
                <div v-if="fingerprint" class="recovery-mini__fingerprint">
                  <span>Current</span>
                  <code>{{ fingerprint.short }}</code>
                </div>
                <div v-if="baseline" class="recovery-mini__fingerprint">
                  <span>Trusted</span>
                  <code>{{ baseline.short || baseline.hash.slice(0, 16) }}</code>
                </div>
                <p v-if="fingerprint && baseline && fingerprint.hash !== baseline.hash" class="recovery-mini__mismatch">
                  The current authorities do not match the trusted baseline.
                </p>
                <div class="recovery-mini__actions">
                  <q-btn no-caps dense outline color="primary" icon="fingerprint" label="Mark current as trusted" :disable="!isSelf || !fingerprint" @click="markBaseline" />
                  <q-btn v-if="baseline" no-caps dense flat color="negative" icon="delete_outline" label="Clear" :disable="!isSelf" @click="clearBaseline" />
                  <q-btn no-caps dense flat color="primary" icon="download" label="JSON card" :disable="!fingerprint" @click="downloadRecoveryCard" />
                </div>
                <p class="recovery-mini__hint">
                  Only mark after you have reviewed the authorities and confirmed they are yours.
                </p>
              </q-card-section>
            </q-card>

            <recovery-card-card
              id="recovery-card"
              :account="account"
              :fingerprint="fingerprint"
              :trustee-request-link="trusteeLink"
            />

            <key-change-tools-card
              :account="account"
              :is-self="isSelf"
              @owner="openOwnerMode('owner')"
            />

            <account-key-tool-card
              id="recovery-key-tools"
              ref="keyTools"
              :account="account"
              @use-owner="applyOwnerKey"
              @use-key-set="applyKeySet"
            />
          </q-tab-panel>
        </q-tab-panels>
      </template>
    </div>
  </q-page>
</template>
<script>
import PageHeader from 'components/ui/PageHeader.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import DataNotice from 'components/ui/DataNotice.vue'
import RecoveryStatusCard from 'components/recovery/RecoveryStatusCard.vue'
import RecoveryFindingsCard from 'components/recovery/RecoveryFindingsCard.vue'
import RecoveryDrillCard from 'components/recovery/RecoveryDrillCard.vue'
import AuthorityTimeline from 'components/recovery/AuthorityTimeline.vue'
import RecoveryAccountCard from 'components/recovery/RecoveryAccountCard.vue'
import PanicActionsCard from 'components/recovery/PanicActionsCard.vue'
import TrusteeRequestPanel from 'components/recovery/TrusteeRequestPanel.vue'
import OwnerWorkflow from 'components/recovery/OwnerWorkflow.vue'
import RecoveryCardCard from 'components/recovery/RecoveryCardCard.vue'
import KeyAgeCard from 'components/recovery/KeyAgeCard.vue'
import SecurityNotificationsCard from 'components/recovery/SecurityNotificationsCard.vue'
import RecoveryModeCard from 'components/recovery/RecoveryModeCard.vue'
import RecoveryConsoleHero from 'components/recovery/RecoveryConsoleHero.vue'
import RecoverySectionNav from 'components/recovery/RecoverySectionNav.vue'
import KeyChangeToolsCard from 'components/recovery/KeyChangeToolsCard.vue'
import AccountKeyToolCard from 'components/recovery/AccountKeyToolCard.vue'
import DeviceLockdownCard from 'components/security/DeviceLockdownCard.vue'
import { keyAgeReport } from 'src/services/keyAge'
import {
  RECOVERY_CONSOLE_TABS,
  recoveryActionTab,
  recoveryConsoleMode,
  recoveryDefaultTab,
  recoveryNextAction,
  recoveryTabAlerts
} from 'src/services/recovery/recoveryConsole'
import {
  RECOVERY_HISTORY_FILTER,
  exposureSummary,
  keyReferencesSummary,
  normalizePendingRecoveryChange,
  normalizeRecoveryRequest,
  recoveryAccountHealth,
  recoveryChecklist,
  recoveryFindings,
  recoveryLevel,
  recoveryLevelLabel,
  recoveryWindow,
  summariseAuthorityHistory,
  shortKey
} from 'src/services/account/accountRecovery'
import { authorityRisk } from 'src/services/authority'
import { authorityFingerprint, authorityPublicKeys, authorityCardSummary } from 'src/services/authorityFingerprint'
import { DEFAULT_SAFETY_SOURCES, safetySourceFollowType, safetySummary } from 'src/services/account/accountSafety'
import { fetchModerationListNames } from 'src/services/moderation/moderationData'
import { exportFile } from 'quasar'
import {
  loadKnownRecoveryChanges,
  loadOwnerVerification,
  loadRecoveryBaseline,
  recordKnownRecoveryChange,
  saveOwnerVerification,
  saveRecoveryBaseline,
  clearRecoveryBaseline
} from 'src/services/recovery/recoveryBaseline'
import {
  buildCancelWithdrawVestingRoute,
  buildClearWitnessProxy,
  buildWithdrawVestingCancel
} from 'src/services/recovery/recoveryOperations'
import { recoveryPacketFromLink } from 'src/services/recovery/recoveryPacket'
import {
  apiFindChangeRecoveryAccountRequests,
  apiFindDeclineVotingRightsRequests,
  apiFindRecurrentTransfers,
  apiGetAccountHistoryFiltered,
  apiGetAccounts,
  apiGetKeyReferences,
  apiGetOpenOrders,
  apiGetOwnerHistory,
  apiGetRecoveryRequest,
  apiGetSavingsWithdrawFrom,
  apiGetWitnessByAccount,
  apiGetWithdrawRoutes
} from 'src/services/api'

const SEVERITY_ORDER = { critical: 0, warning: 1, info: 2 }

function accountParam (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

export default {
  name: 'RecoveryPage',
  components: {
    PageHeader,
    DataNotice,
    RecoveryStatusCard,
    RecoveryFindingsCard,
    RecoveryDrillCard,
    AuthorityTimeline,
    RecoveryAccountCard,
    PanicActionsCard,
    TrusteeRequestPanel,
    OwnerWorkflow,
    RecoveryCardCard,
    KeyAgeCard,
    SecurityNotificationsCard,
    RecoveryModeCard,
    RecoveryConsoleHero,
    RecoverySectionNav,
    KeyChangeToolsCard,
    AccountKeyToolCard,
    DeviceLockdownCard
  },
  data () {
    return {
      lookup: '',
      lookupOpen: false,
      activeTab: 'overview',
      tabTouched: false,
      account: null,
      recoveryAccount: null,
      ownerHistory: [],
      recoveryRequest: null,
      pendingRecoveryResponse: null,
      historyRows: [],
      keyReferences: [],
      recurrentTransfers: [],
      openOrders: [],
      savingsWithdrawals: [],
      withdrawRoutes: [],
      recurrentChecked: false,
      ordersChecked: false,
      savingsChecked: false,
      withdrawRoutesChecked: false,
      witness: null,
      pendingDeclineRights: false,
      baseline: null,
      knownChanges: [],
      fingerprint: null,
      ownerVerification: null,
      warningList: null,
      incomingPacket: null,
      trusteeLink: '',
      routeError: '',
      loadError: '',
      partialErrors: [],
      loading: false,
      loadToken: 0
    }
  },
  computed: {
    signedIn () {
      return accountParam(this.$hiveStore.user.username)
    },
    routeName () {
      return String(this.$route?.params?.username || this.$route?.query?.account || '')
    },
    name () {
      return accountParam(this.incomingPacket?.a || this.routeName || this.signedIn)
    },
    isSelf () {
      return Boolean(this.signedIn && this.signedIn === this.name)
    },
    partialMessage () {
      const shown = this.partialErrors.slice(0, 3).join(' · ')
      const extra = this.partialErrors.length > 3 ? ' · and ' + (this.partialErrors.length - 3) + ' more' : ''
      return 'Some checks failed: ' + shown + extra
    },
    window () {
      return recoveryWindow({ account: this.account, ownerHistory: this.ownerHistory })
    },
    request () {
      return normalizeRecoveryRequest(this.recoveryRequest)
    },
    pendingChange () {
      return normalizePendingRecoveryChange(this.pendingRecoveryResponse)
    },
    health () {
      return recoveryAccountHealth(this.recoveryAccount)
    },
    timeline () {
      return summariseAuthorityHistory(this.historyRows, { account: this.name, limit: 24 })
    },
    overviewTimeline () {
      return this.timeline.slice(0, 6)
    },
    keyAgeModel () {
      return this.account
        ? keyAgeReport({ account: this.account, timeline: this.timeline, witness: this.witness })
        : null
    },
    exposures () {
      const summary = exposureSummary({
        account: this.account,
        recurrentTransfers: this.recurrentTransfers,
        openOrders: this.openOrders,
        savingsWithdrawals: this.savingsWithdrawals,
        withdrawRoutes: this.withdrawRoutes
      })
      return {
        ...summary,
        checked: this.recurrentChecked && this.ordersChecked && this.savingsChecked && this.withdrawRoutesChecked
      }
    },
    keyReuseCount () {
      return this.keyReferences.filter(row => row.reused).length
    },
    authorityRiskModel () {
      return this.account
        ? authorityRisk(this.account, {
            queue: this.$hiveStore.queue,
            queueMeta: this.$hiveStore.queueMeta
          })
        : null
    },
    findings () {
      if (!this.account) return []
      const recovery = recoveryFindings({
        account: this.account,
        ownerHistory: this.ownerHistory,
        recoveryRequest: this.recoveryRequest,
        pendingRecoveryChange: this.pendingRecoveryResponse,
        pendingDeclineRights: this.pendingDeclineRights,
        recoveryAccount: this.recoveryAccount,
        baseline: this.baselineForView,
        timeline: this.timeline,
        exposures: this.exposures,
        keyReferences: this.keyReferences,
        witness: this.witness,
        warningList: this.warningList,
        knownChanges: this.knownChanges
      })
      const recoveryIds = new Set(recovery.map(item => item.id))
      const riskFindings = (this.authorityRiskModel?.findings || [])
        .filter(item => !(item.id === 'owner-account-auth' && recoveryIds.has('owner-account-authority')))
        .filter(item => !(item.id === 'active-account-auth' && recoveryIds.has('active-account-authority')))
        .map(item => ({ ...item, action: '' }))
      return [...recovery, ...riskFindings].sort((a, b) => {
        const severity = (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9)
        return severity || String(a.label).localeCompare(String(b.label))
      })
    },
    level () {
      return recoveryLevel(this.findings)
    },
    levelLabel () {
      return recoveryLevelLabel(this.level)
    },
    levelIcon () {
      if (this.level === 'urgent') return 'gpp_bad'
      if (this.level === 'review') return 'warning'
      return 'verified_user'
    },
    checklist () {
      return recoveryChecklist({
        account: this.account,
        ownerHistory: this.ownerHistory,
        recoveryRequest: this.recoveryRequest,
        pendingRecoveryChange: this.pendingRecoveryResponse,
        recoveryAccount: this.recoveryAccount,
        baseline: this.baselineForView,
        ownerVerification: this.ownerVerification,
        exposures: this.exposures,
        keyReferences: this.keyReferences,
        withdrawRoutes: this.withdrawRoutes,
        witness: this.witness
      })
    },
    baselineForView () {
      if (!this.baseline) return null
      return {
        ...this.baseline,
        currentFingerprint: this.fingerprint?.hash || ''
      }
    },
    consoleMode () {
      return recoveryConsoleMode({
        incomingPacket: this.incomingPacket,
        signedIn: this.signedIn,
        recoveryAccount: this.account?.recovery_account || '',
        recoveryMode: Boolean(this.$hiveStore.recoveryMode?.active),
        findings: this.findings,
        request: this.request
      })
    },
    nextAction () {
      if (!this.account) return null
      return recoveryNextAction({
        mode: this.consoleMode,
        findings: this.findings,
        request: this.request,
        ownerVerification: this.ownerVerification,
        baseline: this.baselineForView,
        keyAge: this.keyAgeModel,
        isSelf: this.isSelf,
        recoveryMode: Boolean(this.$hiveStore.recoveryMode?.active),
        hasIncomingPacket: Boolean(this.incomingPacket)
      })
    },
    tabAlerts () {
      return recoveryTabAlerts(this.findings)
    }
  },
  watch: {
    name: {
      immediate: true,
      handler () {
        this.lookup = this.name
        this.lookupOpen = false
        if (this.name) this.load()
      }
    },
    consoleMode (value, oldValue) {
      if (this.tabTouched) return
      if (!oldValue) {
        this.setTab(recoveryDefaultTab(value), { scroll: false })
        return
      }
      if (value === 'incident' && oldValue === 'checkup') this.setTab('review', { scroll: false })
      else if (value === 'trustee' && oldValue !== 'trustee') this.setTab('recover', { scroll: false })
    },
    '$route.fullPath' () {
      this.parseRoute()
      this.syncTabFromRoute()
    }
  },
  mounted () {
    setPageMeta({
      title: 'Hive account recovery and key safety — Banksia',
      description: 'Review recent Hive authority changes, plan account recovery, prepare owner operations and generate a witness signing keypair.',
      url: this.$route.path,
      noindex: true
    })
    this.parseRoute()
    this.syncTabFromRoute()
  },
  methods: {
    shortKey,
    parseRoute () {
      this.routeError = ''
      try {
        this.incomingPacket = recoveryPacketFromLink(typeof window !== 'undefined' ? window.location.href : '')
      } catch (error) {
        this.incomingPacket = null
        this.routeError = error?.message || 'The recovery request link is not valid.'
      }
    },
    syncTabFromRoute () {
      const requested = String(this.$route?.query?.view || '').trim()
      if (!RECOVERY_CONSOLE_TABS.some(tab => tab.id === requested)) return
      this.tabTouched = true
      this.activeTab = requested
    },
    setTab (tab, { scroll = false, updateRoute = true } = {}) {
      if (!RECOVERY_CONSOLE_TABS.some(item => item.id === tab)) return
      this.activeTab = tab
      if (updateRoute) {
        const query = { ...this.$route.query }
        if (tab === 'overview') delete query.view
        else query.view = tab
        if (String(this.$route.query.view || '') !== String(query.view || '')) {
          this.$router.replace({ query, hash: this.$route.hash }).catch(() => {})
        }
      }
      if (scroll) {
        this.$nextTick(() => {
          const target = document.querySelector('.recovery-panel:not([style*="display: none"])')
          target?.scrollIntoView({ block: 'start' })
        })
      }
    },
    onTabChange (tab) {
      this.tabTouched = true
      this.setTab(tab)
    },
    runNextAction () {
      const next = this.nextAction
      if (!next) return
      if (next.tab) this.setTab(next.tab, { scroll: false })
      this.$nextTick(() => {
        if (next.action) this.runAction(next.action)
        else if (next.anchor) this.scrollTo(next.anchor)
      })
    },
    openAccount () {
      const name = accountParam(this.lookup)
      if (!name) return
      this.lookupOpen = false
      if (name === this.signedIn) this.$router.push('/recovery')
      else this.$router.push('/recovery/@' + name)
    },
    addError (label, result) {
      if (result?.status !== 'rejected') return null
      const message = result.reason?.message || 'failed'
      this.partialErrors.push(label + ' (' + message + ')')
      return null
    },
    async load () {
      const name = this.name
      if (!name) return
      const token = ++this.loadToken
      this.loading = true
      this.loadError = ''
      this.partialErrors = []
      if (this.account?.name !== name) {
        this.account = null
        this.ownerHistory = []
        this.recoveryRequest = null
        this.pendingRecoveryResponse = null
        this.historyRows = []
        this.pendingDeclineRights = false
        this.recoveryAccount = null
        this.keyReferences = []
        this.recurrentTransfers = []
        this.openOrders = []
        this.savingsWithdrawals = []
        this.withdrawRoutes = []
        this.recurrentChecked = false
        this.ordersChecked = false
        this.savingsChecked = false
        this.withdrawRoutesChecked = false
        this.witness = null
        this.fingerprint = null
        this.baseline = null
        this.knownChanges = []
        this.ownerVerification = null
        this.warningList = null
        this.trusteeLink = ''
      }
      try {
        const [accountResult, ownerResult, requestResult, pendingResult, historyResult, declineResult] = await Promise.allSettled([
          apiGetAccounts([name]),
          apiGetOwnerHistory(name),
          apiGetRecoveryRequest(name),
          apiFindChangeRecoveryAccountRequests([name]),
          apiGetAccountHistoryFiltered(name, { from: -1, limit: 1000, low: RECOVERY_HISTORY_FILTER[0], high: RECOVERY_HISTORY_FILTER[1] }),
          apiFindDeclineVotingRightsRequests([name])
        ])
        if (token !== this.loadToken) return

        const loadedAccount = accountResult.status === 'fulfilled' && Array.isArray(accountResult.value)
          ? accountResult.value[0] || null
          : null
        if (!loadedAccount) {
          this.loadError = 'That Hive account was not found.'
          this.account = null
          return
        }
        this.account = loadedAccount
        this.ownerHistory = ownerResult.status === 'fulfilled' && Array.isArray(ownerResult.value) ? ownerResult.value : []
        this.recoveryRequest = requestResult.status === 'fulfilled' ? requestResult.value : null
        this.pendingRecoveryResponse = pendingResult.status === 'fulfilled' ? pendingResult.value : null
        this.historyRows = historyResult.status === 'fulfilled' && Array.isArray(historyResult.value) ? historyResult.value : []
        this.pendingDeclineRights = Boolean(
          declineResult.status === 'fulfilled' &&
          Array.isArray(declineResult.value?.requests) &&
          declineResult.value.requests.length
        )
        this.addError('Owner history', ownerResult)
        this.addError('Recovery request', requestResult)
        this.addError('Recovery account change', pendingResult)
        this.addError('Authority history', historyResult)
        this.addError('Voting-rights requests', declineResult)

        await this.loadSecondary(loadedAccount, token)
      } catch (error) {
        if (token === this.loadToken) this.loadError = error?.message || 'Could not load the recovery state.'
      } finally {
        if (token === this.loadToken) this.loading = false
      }
    },
    async loadWarningReads () {
      const results = await Promise.allSettled(
        DEFAULT_SAFETY_SOURCES.map(async source => {
          const names = await fetchModerationListNames(source.owner, safetySourceFollowType(source))
          return { id: source.id, names }
        })
      )
      return results.map((result, index) => {
        if (result.status === 'fulfilled') return result.value
        return {
          id: DEFAULT_SAFETY_SOURCES[index].id,
          error: result.reason?.message || 'List read failed'
        }
      })
    },
    async loadSecondary (loadedAccount, token) {
      const keys = authorityPublicKeys(loadedAccount)
      const recoveryName = accountParam(loadedAccount.recovery_account)
      const [keysResult, witnessResult, recoveryAccountResult, recurringResult, ordersResult, savingsResult, routesResult, fingerprintResult, warningResult] = await Promise.allSettled([
        keys.length ? apiGetKeyReferences(keys) : Promise.resolve({ accounts: [] }),
        apiGetWitnessByAccount(loadedAccount.name),
        recoveryName ? apiGetAccounts([recoveryName]) : Promise.resolve([]),
        apiFindRecurrentTransfers(loadedAccount.name),
        apiGetOpenOrders(loadedAccount.name),
        apiGetSavingsWithdrawFrom(loadedAccount.name),
        apiGetWithdrawRoutes(loadedAccount.name),
        authorityFingerprint(loadedAccount),
        this.loadWarningReads()
      ])
      if (token !== this.loadToken) return

      this.keyReferences = keysResult.status === 'fulfilled'
        ? keyReferencesSummary(keys, keysResult.value)
        : []
      this.witness = witnessResult.status === 'fulfilled' ? witnessResult.value : null
      this.recoveryAccount = recoveryAccountResult.status === 'fulfilled' && Array.isArray(recoveryAccountResult.value)
        ? recoveryAccountResult.value[0] || null
        : null
      this.recurrentTransfers = recurringResult.status === 'fulfilled' && Array.isArray(recurringResult.value) ? recurringResult.value : []
      this.openOrders = ordersResult.status === 'fulfilled' && Array.isArray(ordersResult.value) ? ordersResult.value : []
      this.savingsWithdrawals = savingsResult.status === 'fulfilled' && Array.isArray(savingsResult.value) ? savingsResult.value : []
      this.withdrawRoutes = routesResult.status === 'fulfilled' && Array.isArray(routesResult.value) ? routesResult.value : []
      this.recurrentChecked = recurringResult.status === 'fulfilled'
      this.ordersChecked = ordersResult.status === 'fulfilled'
      this.savingsChecked = savingsResult.status === 'fulfilled'
      this.withdrawRoutesChecked = routesResult.status === 'fulfilled'
      this.fingerprint = fingerprintResult.status === 'fulfilled' ? fingerprintResult.value : null
      this.warningList = warningResult.status === 'fulfilled'
        ? safetySummary({ account: loadedAccount.name, reads: warningResult.value })
        : null
      this.baseline = loadRecoveryBaseline(loadedAccount.name)
      this.ownerVerification = loadOwnerVerification(loadedAccount.name)
      this.knownChanges = loadKnownRecoveryChanges(loadedAccount.name)

      this.addError('Key reuse', keysResult)
      this.addError('Witness data', witnessResult)
      this.addError('Recovery account', recoveryAccountResult)
      this.addError('Recurring transfers', recurringResult)
      this.addError('Open orders', ordersResult)
      this.addError('Savings withdrawals', savingsResult)
      this.addError('Withdrawal routes', routesResult)
      this.addError('Authority fingerprint', fingerprintResult)
    },
    scrollTo (id) {
      if (typeof document === 'undefined') return
      const target = document.getElementById(id)
      if (!target) return
      const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    },
    openOwnerMode (mode) {
      this.setTab('recover', { scroll: false })
      this.$nextTick(() => {
        this.$refs.ownerWorkflow?.setMode(mode)
        this.scrollTo('recovery-owner')
      })
    },
    applyOwnerKey (payload) {
      this.setTab('recover', { scroll: false })
      this.$nextTick(() => {
        this.$refs.ownerWorkflow?.applyOwnerKey(payload.authority)
        this.$refs.trusteePanel?.applyOwnerAuthority(payload.authority)
        this.scrollTo('recovery-owner')
      })
      this.$q.notify({ type: 'info', message: 'New owner public key placed in the handoff forms.' })
    },
    applyKeySet (payload) {
      this.setTab('recover', { scroll: false })
      this.$nextTick(() => {
        this.$refs.ownerWorkflow?.applyKeySet(payload)
        this.scrollTo('recovery-owner')
      })
      this.$q.notify({ type: 'info', message: 'New key set placed in the full reset form.' })
    },
    handleAction (item) {
      const action = item?.action || ''
      this.setTab(recoveryActionTab(action), { scroll: false })
      this.$nextTick(() => this.runAction(action))
    },
    runAction (action = '') {
      if (action === 'open-owner-timeline') return this.scrollTo('authority-timeline')
      if (action === 'open-recovery-window') return this.scrollTo('recovery-trustee')
      if (action === 'review-recovery-request') return this.scrollTo('recovery-trustee')
      if (action === 'change-recovery-account' || action === 'review-recovery-account-change') return this.openOwnerMode('recovery-account')
      if (action === 'edit-owner-authority') return this.openOwnerMode('owner')
      if (action === 'edit-active-authority') return this.$router.push('/@' + this.name + '#authorities')
      if (action === 'review-key-reuse') return this.scrollTo('recovery-key-reuse')
      if (action === 'explain-recovery') return this.scrollTo('recovery-explainer')
      if (action === 'review-voting-rights') return this.scrollTo('recovery-trustee')
      if (action === 'witness-settings') return this.$router.push('/witness')
      if (action === 'open-safety') return this.$router.push('/@' + this.name)
      if (action === 'review-recurring' || action === 'review-orders' || action === 'review-savings') return this.scrollTo('recovery-panic')
      if (action === 'review-withdraw-routes') return this.scrollTo('recovery-panic')
      if (action === 'cancel-powerdown') return this.cancelPowerdown()
      if (action === 'clear-proxy') return this.clearProxy()
      if (action === 'mark-baseline') return this.scrollTo('recovery-baseline')
      if (action === 'open-key-age') return this.scrollTo('recovery-key-age')
      if (action === 'open-owner-drill') return this.scrollTo('recovery-drill')
      if (action === 'review-notifications') return this.scrollTo('recovery-notifications')
      return this.scrollTo('recovery-findings')
    },
    queueActive (operation, label) {
      if (!this.isSelf) {
        this.$q.notify({ type: 'negative', message: 'Sign in as @' + this.name + ' to queue this action.' })
        return false
      }
      this.$hiveStore.addToQueue([this.name, 'active', operation])
      this.$q.notify({
        type: 'positive',
        message: label + ' queued.',
        caption: 'Review it in the signing queue before approving it.'
      })
      return true
    },
    cancelPowerdown () {
      try {
        this.queueActive(buildWithdrawVestingCancel(this.account), 'Power-down cancellation')
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not queue the cancellation.' })
      }
    },
    clearProxy () {
      try {
        this.queueActive(buildClearWitnessProxy(this.account), 'Voting proxy clear')
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not queue the proxy clear.' })
      }
    },
    cancelOrder (orderId) {
      this.queueActive(['limit_order_cancel', {
        owner: this.name,
        orderid: Number(orderId)
      }], 'Order cancellation')
    },
    cancelSavings (requestId) {
      this.queueActive(['cancel_transfer_from_savings', {
        from: this.name,
        request_id: Number(requestId)
      }], 'Savings withdrawal cancellation')
    },
    cancelWithdrawRoute (route) {
      try {
        this.queueActive(
          buildCancelWithdrawVestingRoute(this.account, route),
          'Withdrawal route cancellation'
        )
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not queue the route cancellation.' })
      }
    },
    cancelRecurring (row) {
      const currency = String(row?.amount || '0.000 HBD').trim().split(/\s+/)[1] || 'HBD'
      const recurrence = Number(row?.recurrence) || 720
      const pairId = Number(row?.pair_id) || 0
      const extensions = pairId > 0 ? [{ type: 1, value: { pair_id: pairId } }] : []
      this.queueActive(['recurrent_transfer', {
        from: this.name,
        to: String(row?.to || ''),
        amount: '0.000 ' + currency,
        memo: String(row?.memo || ''),
        recurrence,
        executions: 2,
        extensions
      }], 'Recurring transfer cancellation')
    },
    onOwnerVerified (payload) {
      if (!this.name) return
      const saved = saveOwnerVerification(this.name, payload)
      if (!saved) {
        this.$q.notify({ type: 'negative', message: 'Could not store the owner-key verification in this browser.' })
        return
      }
      this.ownerVerification = loadOwnerVerification(this.name)
      this.$q.notify({
        type: 'positive',
        message: 'Owner key proven.',
        caption: 'The signature matches the selected on-chain owner authority. Nothing was broadcast.'
      })
    },
    markBaseline () {
      if (!this.isSelf || !this.fingerprint) return
      const saved = saveRecoveryBaseline(this.name, this.fingerprint)
      if (!saved) {
        this.$q.notify({ type: 'negative', message: 'Could not store the baseline in this browser.' })
        return
      }
      this.baseline = loadRecoveryBaseline(this.name)
      this.recordLatestAuthorityChange()
      this.$q.notify({
        type: 'positive',
        message: 'Current authorities marked as trusted.',
        caption: 'This is a local public fingerprint, not a private key.'
      })
    },
    clearBaseline () {
      if (!this.isSelf) return
      clearRecoveryBaseline(this.name)
      this.baseline = null
      this.$q.notify({ type: 'info', message: 'Trusted authority baseline cleared.' })
    },
    downloadRecoveryCard () {
      if (!this.account || !this.fingerprint) return
      const card = {
        title: 'Hive account recovery card',
        generatedAt: new Date().toISOString(),
        account: this.name,
        recoveryAccount: this.account.recovery_account || '',
        fingerprint: this.fingerprint.hash,
        ownerUpdate: this.account.last_owner_update || '',
        permissions: authorityCardSummary(this.account),
        warning: 'Public information only. Store this card separately from your private keys.'
      }
      const status = exportFile(this.name + '-recovery-card.json', JSON.stringify(card, null, 2), 'application/json')
      if (status !== true) this.$q.notify({ type: 'negative', message: 'The browser could not download the recovery card.' })
    },
    recordLatestAuthorityChange () {
      const changes = this.timeline.filter(event => event.kind === 'authority' && event.txId)
      for (const change of changes) {
        recordKnownRecoveryChange(this.name, {
          txId: change.txId,
          at: change.timestampMs,
          fingerprint: this.fingerprint?.hash || '',
          operation: 'account_update'
        })
      }
      this.knownChanges = loadKnownRecoveryChanges(this.name)
    }
  }
}
</script>

<style scoped>
.recovery-page {
  --recovery-banner: var(--c-link);
}

.recovery-lookup {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.recovery-lookup__input {
  width: min(280px, 100%);
}

.recovery-lookup__at {
  color: var(--c-text-faint);
}

.recovery-lookup__signed {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.recovery-lookup__signed a {
  color: var(--c-link);
  text-decoration: none;
}

.recovery-state {
  margin-top: var(--space-3);
}

.recovery-state__title {
  margin: 0.2rem 0;
  color: var(--c-text);
  font-size: var(--fs-base);
}

.recovery-banner {
  overflow: hidden;
  margin-bottom: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.recovery-banner--urgent {
  border-color: color-mix(in srgb, var(--c-negative) 35%, transparent);
  background: color-mix(in srgb, var(--c-negative) 5%, transparent);
}

.recovery-banner--review {
  border-color: color-mix(in srgb, var(--c-warning) 30%, transparent);
  background: color-mix(in srgb, var(--c-warning) 5%, transparent);
}

.recovery-banner--low {
  border-color: color-mix(in srgb, var(--c-positive) 28%, transparent);
  background: color-mix(in srgb, var(--c-positive) 4%, transparent);
}

.recovery-banner__body {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.7rem 0.8rem;
}

.recovery-banner__body > .q-icon {
  flex: none;
}

.recovery-banner--urgent .recovery-banner__body > .q-icon { color: var(--c-negative); }
.recovery-banner--review .recovery-banner__body > .q-icon { color: var(--c-warning); }
.recovery-banner--low .recovery-banner__body > .q-icon { color: var(--c-positive); }

.recovery-banner__text {
  min-width: 0;
  flex: 1;
}

.recovery-banner__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.recovery-banner__text p {
  margin: 0.1rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-banner__actions {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  flex-wrap: wrap;
}

.recovery-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(280px, 0.85fr);
  align-items: start;
  gap: var(--space-3);
}

.recovery-panels {
  background: transparent;
}

.recovery-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  padding: 0;
}

.recovery-more {
  display: flex;
  justify-content: flex-start;
  margin-top: calc(-1 * var(--space-2));
}

.recovery-explainer {
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
}

.recovery-trustee-mode {
  border: 1px solid color-mix(in srgb, var(--c-link) 32%, transparent);
  background: color-mix(in srgb, var(--c-link) 5%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-trustee-mode strong {
  display: block;
  color: var(--c-text);
  font-size: var(--fs-xs);
}

.recovery-main,
.recovery-side {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.recovery-mini {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.recovery-mini__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-mini__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.recovery-mini__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.recovery-mini__hint {
  margin: 0.4rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-mini__list {
  margin: 0.45rem 0 0;
  padding: 0;
  list-style: none;
}

.recovery-mini__list li {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.3rem 0;
  border-top: 1px solid var(--border-subtle);
  font-size: var(--fs-2xs);
}

.recovery-mini__list li:first-child {
  border-top: 0;
}

.recovery-mini__list code {
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.recovery-mini__list span {
  color: var(--c-text-subtle);
  overflow-wrap: anywhere;
}

.recovery-mini__fingerprint {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  margin-top: 0.4rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  font-size: var(--fs-2xs);
}

.recovery-mini__fingerprint span {
  color: var(--c-text-faint);
}

.recovery-mini__fingerprint code {
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.recovery-mini__mismatch {
  margin: 0.4rem 0 0;
  padding: 0.4rem 0.45rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 32%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-negative-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-mini__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: 0.5rem;
}

.recovery-explainer__list {
  margin: 0.45rem 0 0;
  padding-left: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-explainer__list li + li {
  margin-top: 0.3rem;
}

.recovery-explainer a {
  color: var(--c-link);
}

@media (max-width: 1023px) {
  .recovery-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 599px) {
  .recovery-banner__body {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .recovery-banner__actions {
    width: 100%;
    padding-left: 2rem;
  }

  .recovery-lookup__input {
    width: 100%;
  }
}
</style>
