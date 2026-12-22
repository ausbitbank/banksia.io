<template>
  <transition appear enter-active-class="animated bounceInDown" leave-active-class="animated bounceOutUp">
    <q-btn flat icon="schedule" :aria-label="queueButtonLabel" :title="queueButtonLabel">
      <q-badge v-if="badgeCount > 0" color="orange" floating>{{ badgeCount }}</q-badge>
      <q-popup-proxy v-model="queueOpen">
        <q-card flat bordered class="home-card home-panel queue-panel">
          <q-card-section class="home-panel__head">
            <div>
              <div class="home-eyebrow">Signing queue</div>
              <h2 class="home-panel__title">Action queue</h2>
            </div>
            <div class="home-panel__actions">
              <q-btn
                flat
                dense
                round
                :icon="autoSendActive ? 'pause_circle' : 'play_circle'"
                :color="autoSendActive ? 'green' : 'orange'"
                :aria-label="autoSendBlockedBySigner ? 'SmartLock requires individual review' : (timerEnabled ? 'Pause auto-send' : 'Resume auto-send')"
                :title="autoSendBlockedBySigner ? 'SmartLock requires individual review' : (timerEnabled ? 'Pause auto-send' : 'Resume auto-send')"
                :disable="offline || autoSendBlockedBySigner || recoveryModeActive"
                @click="toggleTimer"
              />
              <q-btn
                flat
                dense
                round
                icon="refresh"
                color="primary"
                aria-label="Refresh queue status"
                title="Refresh queue status"
                @click="refreshQueueMeta"
              />
            </div>
          </q-card-section>

          <div class="queue-summary">
            <span class="queue-chip queue-chip--pending">Queued {{ counts.pending }}</span>
            <span v-if="counts.failed" class="queue-chip queue-chip--failed">Failed {{ counts.failed }}</span>
            <span v-if="counts.sent" class="queue-chip queue-chip--sent">Sent {{ counts.sent }}</span>
            <span class="queue-auto" :class="{ 'queue-auto--paused': !autoSendActive }">
              <q-icon :name="autoSendActive ? 'bolt' : 'pause'" size="13px" aria-hidden="true" />
              {{ recoveryModeActive ? 'Review each action' : (autoSendBlockedBySigner ? 'Review each action' : 'Auto-send ' + (timerEnabled ? 'on' : 'paused')) }}
            </span>
          </div>

          <div v-if="recoveryModeActive" class="queue-recovery">
            <q-icon name="health_and_safety" size="14px" aria-hidden="true" />
            <span>Recovery mode is active. Auto-send is paused; every action needs explicit review.</span>
          </div>

          <div v-if="offline" class="queue-offline">
            <data-notice
              variant="offline"
              message="Offline — reviewing is available, signing is blocked until the connection returns."
            />
          </div>

          <div v-if="hiveauthStatus" class="queue-hiveauth">
            <q-icon name="smartphone" size="14px" aria-hidden="true" />
            <span role="status" aria-live="polite">{{ hiveauthStatusAnnouncement }}</span>
            <span class="queue-hiveauth__count" aria-hidden="true">{{ hiveauthCountdown }}</span>
          </div>
          <div v-else-if="loginType === 'hiveauth' && timerEnabled" class="queue-hiveauth queue-hiveauth--hint">
            <q-icon name="smartphone" size="14px" aria-hidden="true" />
            <span>Keep Keychain Mobile open in the foreground. Each request has a 60-second approval window, and auto-send waits for each approval.</span>
          </div>
          <div v-else-if="autoSendBlockedBySigner" class="queue-signer-hint">
            <q-icon name="lock" size="14px" aria-hidden="true" />
            <span>SmartLock signs on this device, so auto-send is off. Press send on each action to review it.</span>
          </div>

          <div class="queue-toolbar">
            <q-btn
              no-caps
              dense
              outline
              color="primary"
              icon="send"
              label="Send all"
              :loading="bulkSending"
              :disable="offline || !canSendAll || recoveryModeActive || guardCheckingIndex !== null"
              @click="sendAll"
            />
            <q-btn
              no-caps
              dense
              outline
              color="green"
              icon="done_all"
              label="Clear sent"
              :disable="counts.sent === 0"
              @click="clearCompleted"
            />
            <q-btn
              no-caps
              dense
              flat
              color="red"
              icon="delete_sweep"
              label="Clear queue"
              :disable="queue.length === 0"
              @click="confirmClearAll"
            />
          </div>

          <q-separator />

          <div v-if="queue.length === 0" class="home-panel__state">
            <q-icon name="playlist_add_check" size="26px" color="grey" aria-hidden="true" />
            <span>No queued actions. Actions you vote, post, transfer or trade will appear here for review.</span>
          </div>

          <q-scroll-area v-else class="queue-scroll" :thumb-style="{ width: '5px', borderRadius: '5px', opacity: 0.25, backgroundColor: 'var(--c-link)' }">
            <q-list separator>
              <q-item v-for="(action, index) in queue" :key="actionKey(action, index)" class="queue-item">
                <q-item-section avatar>
                  <q-avatar size="30px">
                    <q-img :src="avatarUrl(action[0])" :alt="'Avatar of @' + action[0]" />
                  </q-avatar>
                </q-item-section>

                <q-item-section>
                  <div class="queue-item__top">
                    <span class="queue-item__title">{{ operationLabel(action) }}</span>
                    <q-badge :color="keyFor(action).color" text-color="black">
                      {{ keyFor(action).shortLabel }} key
                    </q-badge>
                    <q-badge :color="statusFor(metaFor(index).status).color" text-color="black">
                      {{ statusFor(metaFor(index).status).label }}
                    </q-badge>
                    <q-badge v-if="metaFor(index).manualOnly" color="orange" text-color="black" title="This action must be reviewed and sent individually">
                      Review
                    </q-badge>
                  </div>

                  <div class="queue-item__summary">{{ operationSummary(action) }}</div>

                  <div class="queue-item__meta">
                    <span>@{{ action[0] }}</span>
                    <span aria-hidden="true">·</span>
                    <span>{{ timeAgo(metaFor(index).addedAt) }}</span>
                    <template v-if="metaFor(index).txId">
                      <span aria-hidden="true">·</span>
                      <span>tx {{ shortTx(metaFor(index).txId) }}</span>
                    </template>
                  </div>

                  <div v-if="metaFor(index).error" class="queue-item__error" role="status">
                    <q-icon name="error_outline" size="14px" aria-hidden="true" />
                    {{ metaFor(index).error }}
                  </div>

                  <div v-if="metaFor(index).status === QUEUE_STATUS.FAILED && action[1] === 'active'" class="queue-item__error" role="status">
                    <q-icon name="warning_amber" size="14px" aria-hidden="true" />
                    A failed active broadcast may already have landed. Banksia checks
                    <router-link :to="'/@' + action[0]">@{{ action[0] }} activity</router-link>
                    before retrying.
                  </div>

                  <q-expansion-item dense icon="code" label="Details" class="queue-details">
                    <jsonViewer :data="action[2]" />
                  </q-expansion-item>
                </q-item-section>

                <q-item-section side class="queue-item__actions">
                  <q-btn
                    v-if="canBroadcast(metaFor(index).status)"
                    flat
                    dense
                    round
                    :icon="metaFor(index).status === QUEUE_STATUS.FAILED ? 'refresh' : 'send'"
                    :color="metaFor(index).status === QUEUE_STATUS.FAILED ? 'orange' : 'primary'"
                    :aria-label="(metaFor(index).status === QUEUE_STATUS.FAILED ? 'Retry ' : 'Broadcast ') + operationLabel(action)"
                    :title="metaFor(index).status === QUEUE_STATUS.FAILED ? 'Retry action' : 'Broadcast now'"
                    :loading="metaFor(index).status === QUEUE_STATUS.BROADCASTING || reconcilingIndex === index || guardCheckingIndex === index"
                    :disable="offline || broadcastingIndex !== null || reconcilingIndex !== null || guardCheckingIndex !== null"
                    @click="manualBroadcast(index)"
                  />
                  <q-spinner-dots v-if="metaFor(index).status === QUEUE_STATUS.BROADCASTING" color="primary" size="20px" aria-label="Broadcasting" />
                  <q-btn
                    v-if="canRemove(metaFor(index).status)"
                    flat
                    dense
                    round
                    icon="cancel"
                    color="red"
                    :aria-label="'Remove ' + operationLabel(action) + ' from queue'"
                    title="Remove from queue"
                    @click="removeItem(index)"
                  />
                </q-item-section>
              </q-item>
            </q-list>
          </q-scroll-area>

          <q-card-section class="home-panel__footer queue-footer">
            <span><strong>Posting key</strong> · votes, comments and notifications</span>
            <span><strong>Active key</strong> · funds and account authority</span>
            <router-link to="/guard" class="queue-guard-link" @click="queueOpen = false">Banksia Guard</router-link>
          </q-card-section>
        </q-card>
      </q-popup-proxy>
    </q-btn>
  </transition>
</template>

<script>
import { keychain } from '@hiveio/keychain'
import dayjs from 'src/utils/dayjs'
import smartlock from 'components/smartlock/index.js'
import { promptSmartlockUnlock } from 'src/services/smartlockUnlockPrompt'
import { defineAsyncComponent } from 'vue'
const jsonViewer = defineAsyncComponent(() => import('components/JsonViewer.vue'))
import {
  QUEUE_STATUS,
  canBroadcast,
  canRemove,
  commentBroadcastMode,
  expandQueueOperation,
  expandQueueOperations,
  isBatchAction,
  keyRequirement,
  normalizeQueueMeta,
  operationLabel,
  operationSummary,
  postMetadataArgument,
  queueBadgeCount,
  queueCounts,
  queueOperations,
  statusMeta
} from 'src/services/queue/queue'
import { queueAuthorityError } from 'src/services/queueAuthority'
import {
  GUARD_CONFIRMATION_PHRASE,
  evaluateQueueAction,
  recordGuardAudit
} from 'src/services/security/signingGuard'
import { invalidateOperationCaches } from 'src/services/cacheInvalidation'
import DataNotice from 'components/ui/DataNotice.vue'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { consumePendingSigningQueue } from 'src/utils/openSigningQueue'

let hiveauthPromise = null
function loadHiveAuth () {
  return (hiveauthPromise ||= import('src/services/hiveauth').then(module => module.default))
}

function guardNotify (vm, options) {
  try {
    vm?.$q?.notify?.(options)
  } catch {
    // A notify failure must never let an unapproved action proceed.
  }
}

function promptGuardConfirmation (vm, action, evaluation) {
  return new Promise(resolve => {
    let settled = false
    const finish = value => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const q = vm?.$q
    if (!q || typeof q.dialog !== 'function') {
      finish(false)
      return
    }
    let dialog
    try {
      dialog = q.dialog({
        title: 'Banksia Guard: confirm this signing action',
        message: [
          evaluation?.summary || operationSummary(action),
          evaluation?.reasons?.length ? evaluation.reasons.join(' ') : '',
          `Type ${GUARD_CONFIRMATION_PHRASE} exactly to sign this action.`
        ].filter(Boolean).join(' '),
        prompt: {
          model: '',
          type: 'text',
          label: `Type ${GUARD_CONFIRMATION_PHRASE} to confirm`
        },
        persistent: true,
        ok: { label: 'Confirm', color: 'primary', noCaps: true },
        cancel: { label: 'Cancel', flat: true, noCaps: true }
      })
    } catch {
      finish(false)
      return
    }
    if (!dialog || typeof dialog.onOk !== 'function' || typeof dialog.onCancel !== 'function') {
      finish(false)
      return
    }
    dialog.onOk(value => {
      if (value === GUARD_CONFIRMATION_PHRASE) {
        finish(true)
        return
      }
      guardNotify(vm, {
        message: 'Confirmation phrase did not match. Nothing was sent.',
        color: 'orange',
        icon: 'shield',
        position: 'top',
        timeout: 4000
      })
      finish(false)
    })
    dialog.onCancel(() => finish(false))
  })
}

async function runGuardGate (vm, action, { auto = false, confirm } = {}) {
  const actionOperations = queueOperations(action)
  if (!actionOperations.length) return { ok: true, skipped: true }
  const account = String(vm?.loggedInUser || action?.[0] || '').trim().toLowerCase()
  const origin = typeof window !== 'undefined' && window.location ? window.location.origin : ''
  const now = Date.now()
  const evaluation = evaluateQueueAction({ account, action, origin, now })
  const auditBase = {
    account,
    keyType: Array.isArray(action) && typeof action[1] === 'string' ? action[1] : '',
    summary: evaluation.summary || operationSummary(action),
    timestamp: now,
    aggregate: evaluation.aggregate,
    reasons: evaluation.reasons,
    warnings: evaluation.warnings,
    origin
  }

  if (!evaluation.allow) {
    recordGuardAudit({ ...auditBase, decision: 'blocked' })
    guardNotify(vm, {
      message: 'Banksia Guard blocked this action: ' + (evaluation.reasons[0] || 'Signing policy did not approve it.'),
      caption: evaluation.reasons[1] || 'Review the policy on /guard.',
      color: 'red',
      icon: 'shield',
      position: 'top',
      timeout: 7000
    })
    return { ok: false, blocked: true, cancelled: false, evaluation }
  }

  if (evaluation.requiresConfirmation) {
    if (auto) {
      recordGuardAudit({ ...auditBase, decision: 'review-required' })
      guardNotify(vm, {
        message: 'Banksia Guard needs confirmation before this action can be sent.',
        caption: evaluation.reasons[0] || 'Auto-send is paused. Send this action manually from the queue.',
        color: 'orange',
        icon: 'shield',
        position: 'top',
        timeout: 7000
      })
      return { ok: false, blocked: false, cancelled: false, reviewRequired: true, evaluation }
    }
    const approve = typeof confirm === 'function'
      ? confirm
      : (act, ev) => (typeof vm?.confirmGuard === 'function'
          ? vm.confirmGuard(act, ev)
          : promptGuardConfirmation(vm, act, ev))
    const approved = await approve(action, evaluation)
    if (!approved) {
      recordGuardAudit({ ...auditBase, decision: 'cancelled' })
      guardNotify(vm, {
        message: 'Cancelled — Banksia Guard confirmation was not entered.',
        color: 'orange',
        icon: 'shield',
        position: 'top',
        timeout: 4000
      })
      return { ok: false, blocked: false, cancelled: true, evaluation }
    }
    recordGuardAudit({ ...auditBase, decision: 'confirmed' })
    return { ok: true, blocked: false, cancelled: false, evaluation }
  }

  recordGuardAudit({ ...auditBase, decision: 'allowed' })
  return { ok: true, blocked: false, cancelled: false, evaluation }
}

export default {
  name: 'queue',
  components: { jsonViewer, DataNotice },
  data () {
    return {
      QUEUE_STATUS,
      timerStart: 500,
      timerEnabled: true,
      queueOpen: false,
      bulkSending: false,
      broadcastingIndex: null,
      reconcilingIndex: null,
      guardCheckingIndex: null,
      broadcastTimer: null,
      accountRefreshTimers: new Map(),
      hiveauthStatus: null,
      hiveauthClock: Date.now(),
      hiveauthStatusTimer: null,
      hiveauthToast: null,
      hiveauthBatchWarned: false
    }
  },
  computed: {
    loggedInUser () { return this.$hiveStore.user.username },
    loginType () { return this.$hiveStore.user.loginType },
    // Keychain and HiveAuth show the exact transaction in the wallet and ask
    // the user to approve or reject it, so the queue can hand them active
    // actions one at a time. SmartLock can sign an unlocked posting key with no
    // separate approval, so its items are held for an explicit press.
    autoSendBlockedBySigner () { return this.loginType === 'smartlock' },
    recoveryModeActive () { return Boolean(this.$hiveStore.recoveryMode?.active) },
    autoSendActive () { return this.timerEnabled && !this.autoSendBlockedBySigner && !this.recoveryModeActive },
    offline () {
      return this.$online ? !this.$online.online : (typeof navigator !== 'undefined' && navigator.onLine === false)
    },
    queue () { return this.$hiveStore.queue },
    queueMeta () { return this.$hiveStore.queueMeta },
    smartlockTimeoutMs () {
      const minutes = Number(this.$hiveStore.user?.settings?.smartlockSessionMinutes)
      return (Number.isFinite(minutes) && minutes > 0 ? minutes : 15) * 60 * 1000
    },
    normalizedMeta () {
      return normalizeQueueMeta(this.queue, this.queueMeta)
    },
    counts () {
      return queueCounts(this.normalizedMeta)
    },
    badgeCount () {
      return queueBadgeCount(this.normalizedMeta)
    },
    canSendAll () {
      // "Send all" walks pending items in order. SmartLock never auto-sends, so
      // the button must stay disabled instead of entering a loading state that
      // never resolves.
      return this.nextAutoIndex() >= 0
    },
    manualPendingCount () {
      return this.normalizedMeta.filter(entry => {
        if (!canBroadcast(entry.status)) return false
        return this.autoSendBlockedBySigner || entry.manualOnly === true
      }).length
    },
    queueButtonLabel () {
      const active = this.badgeCount
      return active > 0 ? active + ' queued action' + (active === 1 ? '' : 's') : 'Action queue'
    },
    hiveauthStatusAnnouncement () {
      if (this.hiveauthStatus?.state === 'reconnecting') {
        const attempt = this.hiveauthStatus.attempt ? ' (attempt ' + this.hiveauthStatus.attempt + ')' : ''
        return 'Waiting for wallet… reconnecting' + attempt + '.'
      }
      if (this.hiveauthStatus?.state === 'resumed') {
        return 'Wallet connected. Waiting for approval in your phone wallet.'
      }
      if (this.hiveauthStatus?.state === 'expired') return 'The HiveAuth request expired.'
      return 'Waiting for wallet… approve on your phone.'
    },
    hiveauthCountdown () {
      if (!this.hiveauthStatus?.expiresAt || this.hiveauthStatus?.state === 'expired') return ''
      const seconds = Math.max(0, Math.ceil((this.hiveauthStatus.expiresAt - this.hiveauthClock) / 1000))
      return ' · expires in ' + seconds + 's'
    }
  },
  watch: {
    'queue.length' () {
      this.scheduleNext()
    }
  },
  mounted () {
    window.addEventListener('banksia:open-queue', this.openQueuePopup)
    if (consumePendingSigningQueue()) this.queueOpen = true
    if (this.$hiveStore.queueRestored) {
      const count = this.$hiveStore.restoredQueueCount || this.queue.length
      this.$q.notify({
        message: 'Restored ' + count + ' queued action' + (count === 1 ? '' : 's') + '. Auto-send is paused.',
        color: 'orange',
        icon: 'restore',
        position: 'top',
        timeout: 6000
      })
      // Never auto-broadcast operations restored from a previous session.
      this.timerEnabled = false
      this.$hiveStore.acknowledgeQueueRestored()
    }
    if (this.timerEnabled) this.scheduleNext()
  },
  beforeUnmount () {
    window.removeEventListener('banksia:open-queue', this.openQueuePopup)
    this.clearBroadcastTimer()
    for (const handles of this.accountRefreshTimers.values()) {
      handles.forEach(handle => clearTimeout(handle))
    }
    this.accountRefreshTimers.clear()
    this.stopHiveauthClock()
    this.dismissHiveauthToast()
  },
  methods: {
    openQueuePopup () {
      consumePendingSigningQueue(0)
      this.queueOpen = true
    },
    operationLabel,
    operationSummary,
    keyFor: keyRequirement,
    statusFor: statusMeta,
    canBroadcast,
    canRemove,
    metaFor (index) {
      return this.normalizedMeta[index] || { status: QUEUE_STATUS.PENDING, error: '', txId: '', addedAt: Date.now() }
    },
    actionKey (action, index) {
      return (action?.[0] || 'action') + '-' + index
    },
    avatarUrl (user) {
      return hiveAvatarUrl(user || 'null')
    },
    shortTx (txId) {
      const text = String(txId || '')
      return text.length > 12 ? text.slice(0, 8) + '…' + text.slice(-4) : text
    },
    timeAgo (value) {
      return value ? dayjs.utc(value).fromNow() : 'just now'
    },
    refreshQueueMeta () {
      this.$hiveStore.refreshQueueMeta()
      this.$q.notify({ message: 'Queue status refreshed.', color: 'primary', icon: 'refresh', timeout: 1500 })
    },
    clearBroadcastTimer () {
      if (this.broadcastTimer) {
        clearTimeout(this.broadcastTimer)
        this.broadcastTimer = null
      }
    },
    startHiveauthClock () {
      this.stopHiveauthClock()
      this.hiveauthClock = Date.now()
      this.hiveauthStatusTimer = setInterval(() => {
        this.hiveauthClock = Date.now()
      }, 1000)
    },
    stopHiveauthClock () {
      if (this.hiveauthStatusTimer) clearInterval(this.hiveauthStatusTimer)
      this.hiveauthStatusTimer = null
    },
    applyHiveauthStatus (status) {
      this.hiveauthStatus = status
      this.hiveauthClock = Date.now()
      const message = status?.state === 'reconnecting'
        ? 'HiveAuth: reconnecting to your wallet…'
        : status?.state === 'resumed'
          ? 'HiveAuth: wallet connected. Waiting for approval…'
          : 'HiveAuth: waiting for approval on your phone…'
      this.hiveauthToast?.()
      this.hiveauthToast = this.$q.notify({
        group: 'hiveauth-status',
        type: 'ongoing',
        spinner: true,
        timeout: 0,
        position: 'top',
        message,
        caption: 'Keep Keychain Mobile in the foreground.'
      })
    },
    dismissHiveauthToast () {
      this.hiveauthToast?.()
      this.hiveauthToast = null
    },
    scheduleNext () {
      this.clearBroadcastTimer()
      if (this.autoSendBlockedBySigner || this.recoveryModeActive) {
        this.bulkSending = false
        return
      }
      if (!this.timerEnabled && !this.bulkSending) return
      if (this.nextAutoIndex() < 0) {
        if (this.manualPendingCount > 0) {
          this.$q.notify({
            message: this.manualPendingCount + ' action' + (this.manualPendingCount === 1 ? '' : 's') + ' need individual review. Open the queue and press send.',
            color: 'orange',
            icon: 'bolt',
            position: 'top',
            timeout: 5000
          })
        }
        if (this.bulkSending) {
          this.bulkSending = false
          if (this.manualPendingCount === 0) {
            this.$q.notify({ message: 'All queued actions have been sent.', color: 'green', icon: 'done_all', timeout: 2500 })
          }
        }
        return
      }
      this.broadcastTimer = setTimeout(() => this.broadcastNext(), this.timerStart)
    },
    toggleTimer () {
      if (this.autoSendBlockedBySigner || this.recoveryModeActive) return
      this.timerEnabled = !this.timerEnabled
      if (this.timerEnabled) {
        this.scheduleNext()
      } else {
        this.clearBroadcastTimer()
        this.$q.notify({ message: 'Auto-send paused. Queued actions stay available.', color: 'orange', icon: 'pause', timeout: 2000 })
      }
    },
    nextAutoIndex () {
      // Walk in order and stop at the first item that cannot be auto-sent. A
      // failed or held item blocks everything behind it so a dependent action
      // cannot run first. Keychain and HiveAuth approve each broadcast in the
      // wallet, so active items are eligible; SmartLock is reviewed per action.
      if (this.autoSendBlockedBySigner || this.recoveryModeActive) return -1
      const meta = this.normalizedMeta
      for (let i = 0; i < meta.length; i++) {
        const entry = meta[i]
        if (entry.status === QUEUE_STATUS.SENT) continue
        if (entry.status !== QUEUE_STATUS.PENDING || entry.manualOnly) return -1
        return i
      }
      return -1
    },
    broadcastNext () {
      const index = this.nextAutoIndex()
      if (index >= 0) this.broadcastAt(index, { auto: true })
    },
    manualBroadcast (index) {
      return this.confirmManualBroadcast(index)
    },
    async confirmManualBroadcast (index) {
      const action = this.queue[index]
      if (!action) return
      if (this.recoveryModeActive) {
        const approved = await this.confirmRecoveryModeSend(action)
        if (!approved) return
      }
      return this.retryAfterReconcile(index)
    },
    confirmRecoveryModeSend (action) {
      return new Promise(resolve => {
        this.$q.dialog({
          title: 'Recovery mode: review this action',
          message: operationSummary(action) + ' Review the exact operation in the queue details before approving it in your wallet.',
          persistent: true,
          ok: { label: 'Continue to wallet', color: 'primary', noCaps: true },
          cancel: { label: 'Cancel', noCaps: true, flat: true }
        }).onOk(() => resolve(true)).onCancel(() => resolve(false))
      })
    },
    /**
     * A failed active broadcast may already be on chain. Check it before the
     * signer can build a second transaction. Found items become sent; an
     * inconclusive check fails closed and leaves Retry available for later.
     */
    async retryAfterReconcile (index) {
      if (this.broadcastingIndex !== null || this.reconcilingIndex !== null) return
      const action = this.queue[index]
      const meta = this.metaFor(index)
      const status = meta.status
      // Only an item that reached the signer can already be on chain. Items
      // that failed before any broadcast (offline, authority) are safe to
      // retry directly instead of paying for an inconclusive history check.
      if (action?.[1] === 'active' && status === QUEUE_STATUS.FAILED && meta.attempted === true) {
        const result = await this.reconcileFailedActive(index)
        if (result.verdict === 'found') {
          const currentIndex = this.queue.indexOf(action)
          if (currentIndex >= 0) {
            this.$hiveStore.setQueueStatus(currentIndex, QUEUE_STATUS.SENT)
            if (result.txId) this.$hiveStore.setQueueTxId(currentIndex, result.txId)
          }
          invalidateOperationCaches(action, { signer: action[0] })
          this.refreshAfterAction(action)
          this.$q.notify({
            message: 'Already sent as ' + operationSummary(action) + '. Nothing was re-broadcast.',
            caption: result.txId ? 'Transaction ' + this.shortTx(result.txId) : undefined,
            color: 'green',
            icon: 'verified',
            position: 'top',
            timeout: 6000
          })
          return
        }
        if (result.verdict === 'uncertain') {
          this.$q.notify({
            message: 'Could not verify the earlier broadcast, so nothing was sent.',
            caption: (result.reason || 'Retry when the chain lookup responds.') + ' Check @' + action[0] + ' activity first.',
            color: 'orange',
            icon: 'help_outline',
            position: 'top',
            timeout: 8000
          })
          return
        }
        // `absent`: the original did not land and a retry is safe. For single
        // operations, `unsupported` keeps the existing warning-and-retry path.
        // A batch has no safe history identity, so an unsupported lookup must
        // fail closed instead of risking a second transaction.
        if (isBatchAction(action) && result.verdict !== 'absent') {
          this.$q.notify({
            message: 'Could not verify whether this batch landed, so nothing was sent.',
            caption: (result.reason || 'A batch cannot be matched safely against history.') + ' Check @' + action[0] + ' activity first.',
            color: 'orange',
            icon: 'help_outline',
            position: 'top',
            timeout: 8000
          })
          return
        }
      }
      return this.broadcastAt(index, { auto: false })
    },
    async reconcileFailedActive (index) {
      const action = this.queue[index]
      if (!action) return { verdict: 'unsupported', txId: '', reason: '' }
      const meta = this.metaFor(index)
      this.reconcilingIndex = index
      try {
        const { HISTORY_LOOKUP_LIMIT, reconcileFailedBroadcast } = await import('src/services/queueReconcile')
        let tx = null
        if (meta.txId) {
          try {
            const status = await this.$hive.api.callAsync('transaction_status_api.find_transaction', {
              transaction_id: meta.txId
            })
            tx = { ok: true, status, txId: meta.txId }
          } catch {
            // An absent tx and an unreachable node both throw here; history is
            // the second opinion and the verdict fails closed if it is unclear.
            tx = { ok: false }
          }
        }
        let rows
        try {
          rows = await this.$hive.api.getAccountHistory(action[0], -1, HISTORY_LOOKUP_LIMIT)
        } catch {
          rows = undefined
        }
        return reconcileFailedBroadcast({
          action,
          // Legacy items have no recorded attempt time. Pass 0 rather than
          // `addedAt`: without an attempt time the history check cannot prove
          // this broadcast landed, so it fails closed instead of accepting an
          // older identical operation.
          attemptedAt: meta.attemptedAt || 0,
          tx,
          rows
        })
      } finally {
        this.reconcilingIndex = null
      }
    },
    async broadcastAt (index, { auto = false } = {}) {
      if (this.broadcastingIndex !== null || this.guardCheckingIndex !== null) return
      if (auto && this.recoveryModeActive) {
        this.$q.notify({
          message: 'Recovery mode is active. Auto-send is paused; send each action explicitly.',
          color: 'orange',
          icon: 'health_and_safety',
          position: 'top',
          timeout: 5000
        })
        this.timerEnabled = false
        this.bulkSending = false
        return
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.$hiveStore.setQueueStatus(index, QUEUE_STATUS.FAILED, 'You are offline. Reconnect and retry.')
        this.$q.notify({ message: 'You are offline. Reconnect before broadcasting.', color: 'orange', icon: 'cloud_off', position: 'top', timeout: 5000 })
        this.timerEnabled = false
        this.bulkSending = false
        return
      }
      const action = this.queue[index]
      if (!action) return
      const status = this.metaFor(index).status
      if (!canBroadcast(status)) return

      let guardChecked = false
      // Authority validation runs before the signer in sendAction. Skip the
      // guard dialog for authority-invalid items so that existing error path
      // remains the first thing the user sees.
      if (!queueAuthorityError(action, this.loggedInUser)) {
        this.guardCheckingIndex = index
        let gate
        try {
          gate = await this.checkSigningGuard(action, { auto })
        } finally {
          this.guardCheckingIndex = null
        }
        if (!gate.ok) {
          if (auto) {
            this.timerEnabled = false
            this.bulkSending = false
          }
          return
        }
        guardChecked = true
      }

      if (auto && this.loginType === 'hiveauth' && !this.hiveauthBatchWarned) {
        this.hiveauthBatchWarned = true
        this.$q.notify({
          type: 'info',
          icon: 'smartphone',
          position: 'top',
          timeout: 10000,
          message: 'HiveAuth auto-send: keep Keychain Mobile open in the foreground.',
          caption: 'Each request has a 60-second approval window and is approved one at a time.'
        })
      }

      this.broadcastingIndex = index
      this.$hiveStore.setQueueStatus(index, QUEUE_STATUS.BROADCASTING)
      this.clearBroadcastTimer()

      try {
        const result = await this.sendAction(action, { auto, guardChecked })
        // The queue may have been spliced while the wallet was open. Find the
        // original item instead of writing to a stale array index.
        const currentIndex = this.queue.indexOf(action)
        if (currentIndex < 0) return
        if (result.success) {
          this.$hiveStore.setQueueStatus(currentIndex, QUEUE_STATUS.SENT)
          this.$hiveStore.setQueueTxId(currentIndex, result.txId)
          invalidateOperationCaches(action, { signer: action[0] })
          this.$q.notify({
            message: 'Sent ' + operationSummary(action) + '.',
            color: 'green',
            avatar: this.avatarUrl(action[0]),
            icon: 'check_circle',
            position: 'top',
            progress: true
          })
          this.refreshAfterAction(action)
        } else {
          this.$hiveStore.setQueueStatus(currentIndex, QUEUE_STATUS.FAILED, result.error || 'Broadcast failed.')
          this.$q.notify({
            message: result.error || 'Broadcast failed.',
            color: 'red',
            icon: 'error',
            position: 'top',
            timeout: 6000
          })
          this.timerEnabled = false
          this.bulkSending = false
        }
      } catch (error) {
        const message = error?.message || 'Broadcast failed.'
        const currentIndex = this.queue.indexOf(action)
        if (currentIndex >= 0) this.$hiveStore.setQueueStatus(currentIndex, QUEUE_STATUS.FAILED, message)
        this.$q.notify({ message, color: 'red', icon: 'error', position: 'top', timeout: 6000 })
        this.timerEnabled = false
        this.bulkSending = false
      } finally {
        this.broadcastingIndex = null
        this.scheduleNext()
      }
    },
    async sendAction (action, { auto = false, guardChecked = false } = {}) {
      const authorityError = queueAuthorityError(action, this.loggedInUser)
      if (authorityError) return { success: false, error: authorityError }
      const user = this.loggedInUser
      const keyType = action[1]
      const operations = JSON.parse(JSON.stringify(queueOperations(action)))
      if (!operations.length) return { success: false, error: 'Malformed queue item.' }
      if (!guardChecked) {
        const gate = typeof this.checkSigningGuard === 'function'
          ? await this.checkSigningGuard(action, { auto })
          : await runGuardGate(this, action, { auto })
        if (!gate.ok) {
          return {
            success: false,
            error: 'Banksia Guard did not approve this action: ' + (gate.evaluation?.reasons?.[0] || 'signing policy blocked it.')
          }
        }
      }
      const batch = isBatchAction(action)

      if (this.loginType === 'keychain') {
        return this.sendWithKeychain(user, keyType, operations, { batch })
      }
      if (this.loginType === 'smartlock') {
        return this.sendWithSmartlock(user, keyType, operations, { auto })
      }
      if (this.loginType === 'hiveauth') {
        return this.sendWithHiveAuth(user, keyType, operations, { batch })
      }
      return { success: false, error: 'Log in with Keychain, SmartLock or HiveAuth before broadcasting.' }
    },
    checkSigningGuard (action, options = {}) {
      return runGuardGate(this, action, {
        ...options,
        confirm: (act, ev) => this.confirmGuard(act, ev)
      })
    },
    confirmGuard (action, evaluation) {
      return promptGuardConfirmation(this, action, evaluation)
    },
    async sendWithKeychain (user, keyType, operations, { batch = false } = {}) {
      let result
      if (batch) {
        // One requestBroadcast call keeps every operation in one transaction.
        result = await keychain(window, 'requestBroadcast', user, expandQueueOperations(operations, user), keyType)
        return this.normalizeKeychainResult(result)
      }
      // Direct callers historically pass a bare operation; Queue.vue passes a
      // one-element list. Support both so single-operation signer paths stay
      // unchanged.
      const operation = Array.isArray(operations) && typeof operations[0] === 'string'
        ? operations
        : operations[0]
      if (operation[0] === 'vote') {
        result = await keychain(window, 'requestVote', user, operation[1].permlink, operation[1].author, operation[1].weight)
      } else if (operation[0] === 'comment') {
        const broadcastMode = commentBroadcastMode(operation)
        // A post can ask for a self-reblog in the same transaction. Build the
        // exact operations instead of requestPost, which only carries one.
        if (operation[1]._reblog === true) {
          result = await keychain(window, 'requestBroadcast', user, expandQueueOperation(operation, user), keyType)
          return this.normalizeKeychainResult(result)
        }
        if (broadcastMode === 'raw') {
          // Edits, replies and comments without comment options go through
          // requestBroadcast. Expand the queue marker so a reply's separate
          // comment_options operation is not dropped.
          result = await keychain(window, 'requestBroadcast', user, expandQueueOperation(operation, user), keyType)
          return this.normalizeKeychainResult(result)
        }
        // Keychain parses this string and hands it to hive-tx, which cannot
        // serialise a comment_options operation without `extensions`. Always
        // send the array, even when there are no beneficiaries.
        const commentOptions = operation[1].comment_options
          ? {
              ...operation[1].comment_options,
              extensions: Array.isArray(operation[1].comment_options.extensions)
                ? operation[1].comment_options.extensions
                : []
            }
          : null
        delete operation[1].comment_options
        // Queue-only markers; not fields of the on-chain operation.
        delete operation[1]._edit
        delete operation[1]._reblog

        result = await keychain(
          window,
          'requestPost',
          user,
          operation[1].title,
          operation[1].body,
          operation[1].parent_permlink,
          operation[1].parent_author,
          postMetadataArgument(operation[1].json_metadata),
          operation[1].permlink,
          commentOptions ? JSON.stringify(commentOptions) : null
        )
      } else if (operation[0] === 'transfer' && String(operation[1].memo || '').startsWith('#')) {
        // Keychain's requestTransfer encrypts a `#` memo with the memo key and
        // automatically enforces the signed-in account. requestBroadcast would
        // publish the `#` text literally.
        const [amount, currency] = String(operation[1].amount || '').split(/\s+/)
        result = await keychain(window, 'requestTransfer', user, operation[1].to, amount, operation[1].memo, currency)
      } else {
        result = await keychain(window, 'requestBroadcast', user, [operation], keyType)
      }
      return this.normalizeKeychainResult(result)
    },
    normalizeKeychainResult (result) {
      if (!result) return { success: false, error: 'Keychain did not respond.' }
      if (result.success) {
        return {
          success: true,
          txId: result.result?.id || result.tx_id || result.txId || ''
        }
      }
      if (result.cancel) return { success: false, error: 'Cancelled in Keychain.' }
      if (result.notInstalled) return { success: false, error: 'Hive Keychain extension is not installed.' }
      if (result.notActive) return { success: false, error: 'Allow Hive Keychain to access this site.' }
      return { success: false, error: result.message || result.msg || result.error || 'Keychain did not approve the action.' }
    },
    async sendWithHiveAuth (user, keyType, operations, { batch = false } = {}) {
      this.hiveauthStatus = { state: 'waiting', attempt: 0, expiresAt: 0 }
      this.startHiveauthClock()
      this.applyHiveauthStatus(this.hiveauthStatus)
      try {
        const hiveauth = await loadHiveAuth()
        const input = batch
          ? operations
          : (Array.isArray(operations) && typeof operations[0] === 'string' ? operations : operations[0])
        const normalizedOperations = hiveauth.normalizeBroadcastOperation(input)
        const result = await hiveauth.broadcast(user, keyType, normalizedOperations, {
          onStatus: status => this.applyHiveauthStatus(status)
        })
        return { success: true, txId: result?.txId || '' }
      } catch (error) {
        return {
          success: false,
          error: error?.message || 'HiveAuth did not broadcast the action.'
        }
      } finally {
        this.hiveauthStatus = null
        this.stopHiveauthClock()
        this.dismissHiveauthToast()
      }
    },
    async sendWithSmartlock (user, keyType, operations, { auto } = {}) {
      const operationList = Array.isArray(operations) && typeof operations[0] === 'string'
        ? [operations]
        : operations
      if (keyType === 'posting') {
        if (!smartlock.isAccountUnlocked(user, this.smartlockTimeoutMs)) {
          if (auto) {
            return { success: false, error: 'SmartLock is locked. Unlock it and press retry.' }
          }
          const auth = await this.promptSmartlockAuth(user, 'Unlock SmartLock')
          if (auth.method === 'passkey') {
            await smartlock.unlockAccountWithPasskey(user)
          } else {
            await smartlock.unlockAccount(user, auth.password, false)
          }
        }
        const result = await smartlock.api.broadcastAsync(user, operationList, 'posting')
        return {
          success: Boolean(result?.success),
          txId: result?.result?.id || '',
          error: result?.success ? '' : 'SmartLock did not broadcast the action.'
        }
      }

      if (auto) {
        return {
          success: false,
          error: 'SmartLock needs individual review. Press send on this action.'
        }
      }
      const auth = await this.promptSmartlockAuth(user, 'Confirm active key')
      const result = auth.method === 'passkey'
        ? await smartlock.api.broadcastAsync(user, operationList, 'active', undefined, {
          passkey: true
        })
        : await smartlock.api.broadcastAsync(user, operationList, 'active', auth.password)
      return {
        success: Boolean(result?.success),
        txId: result?.result?.id || '',
        error: result?.success ? '' : 'SmartLock did not broadcast the action.'
      }
    },
    promptSmartlockAuth (user, title) {
      return promptSmartlockUnlock(this.$q, {
        username: user,
        title,
        passwordMessage: 'Enter the SmartLock password for @' + user + '. The password is only used to decrypt the key for this action.'
      })
    },
    /**
     * Refresh an account after its balance changed.
     *
     * Keychain and HiveAuth can acknowledge a broadcast before the operation is
     * included in a block. Reading the account immediately then caches the
     * pre-action balance for the cache TTL, so the wallet keeps showing the old
     * balance until its next poll or a manual refresh. Read right away when the
     * node is already up to date, then re-read after the next block(s).
     */
    refreshAccountAfterBroadcast (account) {
      if (!account) return
      const refresh = () => this.$hiveStore.getAccount(account, { force: true })
      refresh()
      const previous = this.accountRefreshTimers.get(account)
      if (previous) previous.forEach(handle => clearTimeout(handle))
      this.accountRefreshTimers.set(account, [4000, 12000].map(delay => setTimeout(refresh, delay)))
    },
    refreshAfterAction (action) {
      const operations = queueOperations(action)
      for (const op of operations) {
        if (!Array.isArray(op) || !op[1] || typeof op[1] !== 'object') continue
        if (['claim_reward_balance', 'account_update', 'account_update2', 'withdraw_vesting'].includes(op[0])) {
          this.refreshAccountAfterBroadcast(op[1].account)
        }
        if (['transfer', 'recurrent_transfer', 'transfer_to_savings', 'transfer_from_savings', 'transfer_to_vesting', 'cancel_transfer_from_savings'].includes(op[0])) {
          this.refreshAccountAfterBroadcast(op[1].from)
        }
        if (['delegate_vesting_shares'].includes(op[0])) {
          this.refreshAccountAfterBroadcast(op[1].delegator)
        }
        if (['convert', 'collateralized_convert', 'limit_order_cancel', 'limit_order_create'].includes(op[0])) {
          this.refreshAccountAfterBroadcast(op[1].owner)
        }
        if (['account_witness_vote', 'account_witness_proxy', 'witness_update'].includes(op[0])) {
          this.refreshAccountAfterBroadcast(op[1].account || op[1].owner)
        }
        if (op[0] === 'custom_json' && op[1]?.id === 'notify') {
          this.$hiveStore.markNotificationsReadLocally()
        }
        if (op[0] === 'custom_json' && op[1]?.id === 'community') {
          try {
            const [communityAction, body = {}] = JSON.parse(op[1].json)
            const community = body.community
            if (community) this.$hiveStore.getCommunityInfo(community, { force: true })
            if (['subscribe', 'unsubscribe', 'setRole'].includes(communityAction) && this.loggedInUser) {
              this.$hiveStore.getCommunitySubscriptions(this.loggedInUser)
            }
          } catch {
            // Malformed legacy queue items are ignored; the cache invalidation
            // above still removes the stale read.
          }
        }
      }
    },
    sendAll () {
      if (!this.canSendAll) return
      this.$hiveStore.resetFailedQueueStatuses()
      this.bulkSending = true
      this.timerEnabled = true
      this.clearBroadcastTimer()
      this.broadcastNext()
    },
    clearCompleted () {
      const count = this.counts.sent
      this.$hiveStore.clearCompletedQueue()
      this.$q.notify({ message: 'Cleared ' + count + ' sent action' + (count === 1 ? '' : 's') + '.', color: 'primary', icon: 'done_all', timeout: 2000 })
    },
    confirmClearAll () {
      this.$q.dialog({
        title: 'Clear the action queue?',
        message: 'This removes every queued action, including failed and sent items. It does not cancel anything already broadcast.',
        cancel: true,
        persistent: true
      }).onOk(() => {
        this.$hiveStore.clearQueue()
        this.bulkSending = false
        this.clearBroadcastTimer()
        this.$q.notify({ message: 'Action queue cleared.', color: 'orange', icon: 'delete_sweep', timeout: 2000 })
      })
    },
    removeItem (index) {
      this.$hiveStore.removeQueueItemAt(index)
    }
  }
}
</script>

<style scoped>
.queue-panel {
  width: 470px;
  max-width: 94vw;
  background: var(--c-surface-1);
}

.queue-summary {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  padding: 0.55rem 0.9rem 0.2rem;
}

.queue-chip {
  display: inline-flex;
  align-items: center;
  padding: 0.12rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.queue-chip--pending {
  border-color: color-mix(in srgb, var(--c-link) 35%, transparent);
  color: var(--c-link-hover);
}

.queue-chip--failed {
  border-color: color-mix(in srgb, var(--c-negative) 40%, transparent);
  color: var(--c-negative);
}

.queue-chip--sent {
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  color: var(--c-positive);
}

.queue-auto {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  margin-left: auto;
  color: var(--c-positive);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.queue-auto--paused {
  color: var(--c-warning);
}

.queue-offline {
  padding: 0.45rem 0.9rem 0;
}

.queue-recovery {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin: 0.45rem 0.9rem 0;
  padding: 0.35rem 0.5rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 34%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.queue-hiveauth {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin: 0.45rem 0.9rem 0;
  padding: 0.35rem 0.5rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 30%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.queue-hiveauth--hint {
  border-color: var(--border-subtle);
  color: var(--c-text-muted);
}

.queue-signer-hint {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin: 0.45rem 0.9rem 0;
  padding: 0.35rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.queue-toolbar {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
  padding: 0.45rem 0.9rem 0.6rem;
}

.queue-scroll {
  height: 52vh;
  max-height: 510px;
  min-height: 120px;
}

.queue-item {
  align-items: flex-start;
}

.queue-item__top {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  padding-top: 0.15rem;
}

.queue-item__title {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.queue-item__summary {
  margin-top: 0.1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.queue-item__meta {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
  margin-top: 0.1rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.queue-item__error {
  display: flex;
  align-items: flex-start;
  gap: 0.25rem;
  margin-top: 0.2rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.queue-item__actions {
  padding-top: 0.25rem;
}

.queue-details {
  margin: 0.1rem 0 0 -0.4rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.queue-footer {
  flex-wrap: wrap;
  gap: 0.2rem 0.7rem;
}

.queue-footer strong {
  color: var(--c-text-soft);
  font-weight: 600;
}

.queue-guard-link {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.queue-guard-link:hover,
.queue-guard-link:focus-visible {
  color: var(--c-link-hover);
  text-decoration: underline;
}
</style>
