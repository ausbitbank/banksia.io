<template>
  <q-page class="action-review">
    <div class="action-review__shell">
      <page-header
        eyebrow="Action links"
        title="Review shared actions"
        intro="Unsigned actions shared through a link fragment. Read every action, confirm you trust the sender, then add them to your signing queue. Nothing is signed or broadcast from this page."
      >
        <template #actions>
          <q-btn no-caps flat color="primary" icon="build" label="Build a link" to="/developers/actions" />
        </template>
      </page-header>

      <q-card v-if="!rawHash" flat bordered class="ar-card">
        <q-card-section>
          <h2 class="ar-section-title">Open an action link</h2>
          <p class="ar-copy">
            Action links contain a packet after the <code>#</code> in the URL, for example
            <code>/actions/review#HIVE-ACTION-1.…</code>. The fragment never reaches a server.
            Paste a link below if it did not open here automatically.
          </p>
          <div class="ar-paste">
            <q-input
              v-model="pastedLink"
              outlined
              dense
              label="Action link"
              placeholder="https://banksia.io/actions/review#HIVE-ACTION-1.…"
              @keyup.enter="reviewPasted"
            />
            <q-btn no-caps unelevated color="primary" icon="manage_search" label="Review pasted link" @click="reviewPasted" />
          </div>
          <q-banner v-if="pasteError" class="ar-banner ar-banner--error" rounded>
            <template #avatar><q-icon name="error" color="negative" aria-hidden="true" /></template>
            {{ pasteError }}
          </q-banner>
        </q-card-section>
      </q-card>

      <q-card v-else-if="parseError" flat bordered class="ar-card">
        <q-card-section>
          <q-banner class="ar-banner ar-banner--error" rounded>
            <template #avatar><q-icon name="error" color="negative" aria-hidden="true" /></template>
            <strong>{{ parseError.title }}</strong>
            <div class="ar-banner__copy">{{ parseError.message }}</div>
            <code class="ar-error-code">{{ parseError.code }}</code>
          </q-banner>
          <p class="ar-copy ar-copy--top">
            No actions were added to your queue. Check that you copied the whole link, or paste a fresh action link below.
          </p>
          <div class="ar-paste">
            <q-input
              v-model="pastedLink"
              outlined
              dense
              label="Action link"
              placeholder="https://banksia.io/actions/review#HIVE-ACTION-1.…"
              @keyup.enter="reviewPasted"
            />
            <q-btn no-caps unelevated color="primary" icon="manage_search" label="Review pasted link" @click="reviewPasted" />
          </div>
          <q-banner v-if="pasteError" class="ar-banner ar-banner--error" rounded>
            <template #avatar><q-icon name="error" color="negative" aria-hidden="true" /></template>
            {{ pasteError }}
          </q-banner>
        </q-card-section>
      </q-card>

      <template v-else-if="packet">
        <q-card flat bordered class="ar-card">
          <q-card-section>
            <div class="ar-packet-head">
              <div>
                <div class="ar-eyebrow">Shared action packet</div>
                <h2 class="ar-section-title">{{ packet.title || 'Untitled action request' }}</h2>
                <p v-if="packet.note" class="ar-copy">{{ packet.note }}</p>
              </div>
              <q-chip dense square outline color="primary" icon="link" :label="actionCount + (actionCount === 1 ? ' action' : ' actions')" />
            </div>
            <dl class="ar-meta">
              <div>
                <dt>Origin</dt>
                <dd>{{ packet.origin || 'Not specified' }}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{{ formatDate(packet.createdAt) }}</dd>
              </div>
              <div>
                <dt>Expires</dt>
                <dd>{{ formatDate(packet.expiresAt) }}</dd>
              </div>
              <div>
                <dt>Packet id</dt>
                <dd><code>{{ packet.id }}</code></dd>
              </div>
            </dl>
          </q-card-section>
        </q-card>

        <q-banner v-if="used" class="ar-banner ar-banner--info" rounded>
          <template #avatar><q-icon name="history" color="primary" aria-hidden="true" /></template>
          <strong>This link was already added on this device.</strong>
          <div class="ar-banner__copy">
            It cannot be queued a second time. You can still review the actions below, but this page will not add them again.
          </div>
        </q-banner>

        <q-banner v-if="queued" class="ar-banner ar-banner--success" rounded>
          <template #avatar><q-icon name="check_circle" color="positive" aria-hidden="true" /></template>
          <strong>Added {{ queuedCount }} action{{ queuedCount === 1 ? '' : 's' }} to your signing queue.</strong>
          <div class="ar-banner__copy">
            Nothing was signed or broadcast. Review each item in your signing queue and approve it with your own wallet.
          </div>
        </q-banner>

        <q-banner v-else-if="!isSignedIn" class="ar-banner ar-banner--warning" rounded>
          <template #avatar><q-icon name="warning" color="warning" aria-hidden="true" /></template>
          <strong>Sign in to queue these actions.</strong>
          <div class="ar-banner__copy">
            {{ accountRequired.length
              ? 'These actions are bound to ' + requiredAccountsLabel + '. Sign in with that account to continue.'
              : 'Sign in with the Hive account that should sign these actions.' }}
          </div>
          <q-btn no-caps flat color="primary" icon="login" label="Sign in" @click="openLogin()" />
        </q-banner>

        <q-banner v-else-if="accountMismatches.length" class="ar-banner ar-banner--warning" rounded>
          <template #avatar><q-icon name="warning" color="warning" aria-hidden="true" /></template>
          <strong>These actions belong to a different account.</strong>
          <ul class="ar-error-list">
            <li v-for="error in accountMismatches" :key="error.path">{{ error.message }}</li>
          </ul>
        </q-banner>

        <q-banner v-if="otherAccountErrors.length" class="ar-banner ar-banner--warning" rounded>
          <template #avatar><q-icon name="warning" color="warning" aria-hidden="true" /></template>
          <strong>Account check failed.</strong>
          <ul class="ar-error-list">
            <li v-for="error in otherAccountErrors" :key="error.path">{{ error.message }}</li>
          </ul>
        </q-banner>

        <q-banner v-if="queueError" class="ar-banner ar-banner--error" rounded>
          <template #avatar><q-icon name="error" color="negative" aria-hidden="true" /></template>
          <strong>Could not add to the queue.</strong>
          <div class="ar-banner__copy">{{ queueError }}</div>
        </q-banner>

        <section class="ar-actions" aria-label="Actions in this link">
          <article v-for="(row, index) in rows" :key="index" class="ar-action-card">
            <header class="ar-action-card__head">
              <span class="ar-action-index">{{ index + 1 }}</span>
              <div class="ar-action-card__titles">
                <h3>{{ row.label }}</h3>
                <p>{{ row.detail }}</p>
              </div>
              <div class="ar-action-card__chips">
                <q-chip dense square outline color="primary" :label="row.keyType + ' key'" />
                <q-chip dense square :color="riskColor(row.risk)" text-color="white" :label="row.risk + ' risk'" />
              </div>
            </header>
          </article>
        </section>

        <q-card flat bordered class="ar-card">
          <q-card-section>
            <h2 class="ar-section-title">Confirm before queueing</h2>
            <p class="ar-copy">
              These actions are unsigned. Adding them to the queue does not sign or broadcast anything:
              you still approve every item inside your wallet. Only continue if you trust where this link came from
              and you understand each action above.
            </p>
            <q-checkbox
              v-model="confirmed"
              class="ar-confirm"
              :disable="!canConfirm"
              label="I reviewed every action and want to add them to my signing queue."
            />
            <div class="ar-queue-actions">
              <q-btn
                no-caps
                unelevated
                color="primary"
                icon="playlist_add"
                :label="queued ? 'Added to queue' : 'Add to queue'"
                :loading="submitting"
                :disable="!canAdd"
                @click="addToQueue"
              />
              <span class="ar-hint">
                {{ canAddHint }}
              </span>
            </div>
          </q-card-section>
        </q-card>
      </template>
    </div>
  </q-page>
</template>

<script>
import PageHeader from 'components/ui/PageHeader.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { formatDate } from 'src/i18n'
import { openLogin } from 'src/utils/openLogin'
import { isOnline } from 'src/services/connectivity'
import {
  checkPacketForAccount,
  computePacketDigest,
  decodeActionLink,
  encodeActionPacket,
  isPacketUsed,
  markPacketUsed,
  packetToQueueActions,
  summarizePacket
} from 'src/services/actions/actionLinks'

export default {
  name: 'ActionReviewPage',
  components: { PageHeader },
  data () {
    return {
      rawHash: '',
      packet: null,
      parseError: null,
      pastedLink: '',
      pasteError: '',
      confirmed: false,
      submitting: false,
      queued: false,
      queuedCount: 0,
      queueError: '',
      digest: '',
      used: false,
      reviewNow: Date.now()
    }
  },
  computed: {
    username () {
      return this.$hiveStore?.user?.username || ''
    },
    isSignedIn () {
      return Boolean(this.username)
    },
    rows () {
      if (!this.packet) return []
      try {
        return summarizePacket(this.packet, { account: this.username })
      } catch {
        return []
      }
    },
    actionCount () {
      return this.packet?.actions?.length || 0
    },
    accountErrors () {
      if (!this.packet) return []
      return checkPacketForAccount(this.packet, { account: this.username, now: this.reviewNow })
    },
    accountMismatches () {
      return this.accountErrors.filter(error => error.code === 'account-mismatch')
    },
    accountRequired () {
      return this.accountErrors.filter(error => error.code === 'account-required')
    },
    otherAccountErrors () {
      return this.accountErrors.filter(error => error.code !== 'account-mismatch' && error.code !== 'account-required')
    },
    requiredAccountsLabel () {
      const names = []
      for (const error of this.accountRequired) {
        const match = String(error.message || '').match(/@([a-z0-9.-]+)/)
        if (match && !names.includes(match[1])) names.push(match[1])
      }
      return names.length ? names.map(name => '@' + name).join(', ') : 'another account'
    },
    canConfirm () {
      return Boolean(this.packet && !this.used && !this.queued && this.isSignedIn && this.accountErrors.length === 0)
    },
    canAdd () {
      return this.canConfirm && this.confirmed && !this.submitting
    },
    canAddHint () {
      if (this.used) return 'This link was already added on this device.'
      if (this.queued) return 'Open the signing queue to approve the items.'
      if (!this.isSignedIn) return 'Sign in with the required account first.'
      if (this.accountErrors.length) return 'Resolve the account warning before adding these actions.'
      if (!this.confirmed) return 'Tick the confirmation box to enable queueing.'
      return 'Adds the reviewed operations to your queue only; nothing is signed or broadcast.'
    }
  },
  watch: {
    '$route.hash' () {
      this.loadFromHash()
    }
  },
  mounted () {
    setPageMeta({
      title: 'Review shared actions — banksia.io',
      description: 'Review unsigned Hive actions shared through a fragment-only link before adding them to your own signing queue.'
    })
    this.loadFromHash()
    if (typeof window !== 'undefined') window.addEventListener('hashchange', this.loadFromHash)
  },
  beforeUnmount () {
    if (typeof window !== 'undefined') window.removeEventListener('hashchange', this.loadFromHash)
  },
  methods: {
    readLocationHash () {
      const routeHash = this.$route?.hash || ''
      const windowHash = typeof window !== 'undefined' ? window.location.hash : ''
      return windowHash || routeHash || ''
    },
    loadFromHash () {
      const hash = this.readLocationHash()
      this.rawHash = hash || ''
      this.packet = null
      this.parseError = null
      this.pasteError = ''
      this.queueError = ''
      this.confirmed = false
      this.queued = false
      this.queuedCount = 0
      this.used = false
      this.digest = ''
      this.reviewNow = Date.now()
      if (!hash) return
      try {
        const packet = decodeActionLink(hash, { now: this.reviewNow })
        this.packet = packet
        this.digest = computePacketDigest(packet)
        this.used = isPacketUsed(packet.id, this.digest)
      } catch (error) {
        this.parseError = {
          code: error?.code || 'invalid-link',
          message: error?.message || 'This action link could not be read.',
          title: this.errorTitle(error?.code)
        }
      }
    },
    errorTitle (code) {
      if (code === 'expired') return 'This action link has expired.'
      if (code === 'missing-fragment' || code === 'invalid-prefix') return 'No action packet was found in this link.'
      if (code === 'packet-too-large' || code === 'too-large') return 'This action link is too large.'
      if (code === 'unsupported-version') return 'This action link uses an unsupported version.'
      return 'This action link could not be read.'
    },
    reviewPasted () {
      this.pasteError = ''
      const text = String(this.pastedLink || '').trim()
      if (!text) {
        this.pasteError = 'Paste an action link first.'
        return
      }
      try {
        const packet = decodeActionLink(text, { now: Date.now() })
        const encoded = encodeActionPacket(packet)
        if (typeof window !== 'undefined') {
          window.location.hash = '#' + encoded
        }
        this.loadFromHash()
      } catch (error) {
        this.pasteError = error?.message || 'This action link could not be read.'
      }
    },
    formatDate (value) {
      if (!Number.isFinite(value)) return ''
      try {
        return formatDate(value, { dateStyle: 'medium', timeStyle: 'short' })
      } catch {
        return new Date(value).toISOString()
      }
    },
    riskColor (risk) {
      if (risk === 'high') return 'negative'
      if (risk === 'medium') return 'warning'
      return 'primary'
    },
    openLogin () {
      openLogin()
    },
    addToQueue () {
      if (!this.canAdd) return
      this.submitting = true
      this.queueError = ''
      this.queued = false
      this.queuedCount = 0
      const added = []
      try {
        if (!isOnline()) {
          throw new Error('You are offline. Reconnect before adding these actions to the signing queue.')
        }
        if (typeof this.$hiveStore?.addToQueue !== 'function') {
          throw new Error('The signing queue is unavailable.')
        }
        const actions = packetToQueueActions(this.packet, { account: this.username, now: Date.now() })
        for (const action of actions) {
          const result = this.$hiveStore.addToQueue(action)
          const status = result?.status ?? result?.meta?.status ?? ''
          const error = result?.error ?? result?.meta?.error ?? ''
          const queuedAction = result?.action || (Array.isArray(result) ? result : action)
          if (result?.ok === false || status === 'failed') {
            if (typeof this.$hiveStore.removeFromQueue === 'function') {
              try { this.$hiveStore.removeFromQueue(queuedAction) } catch {}
            }
            throw new Error(error || 'Could not add this action to the queue.')
          }
          added.push(queuedAction)
        }
        markPacketUsed(this.packet.id, this.digest, { now: Date.now() })
        this.used = true
        this.queued = true
        this.queuedCount = actions.length
        this.confirmed = false
      } catch (error) {
        if (added.length && typeof this.$hiveStore?.removeFromQueue === 'function') {
          for (const action of added.reverse()) {
            try { this.$hiveStore.removeFromQueue(action) } catch {}
          }
        }
        this.queued = false
        this.queuedCount = 0
        this.queueError = error?.message || 'Could not add these actions to the queue.'
      } finally {
        this.submitting = false
      }
    }
  }
}
</script>

<style scoped>
.action-review {
  background: var(--c-bg);
}

  .action-review__shell {
    width: min(920px, 100%);
    margin: 0 auto;
    padding: var(--space-5) var(--space-4) var(--space-6);
    display: grid;
    gap: var(--space-4);
  }

.ar-card {
  background: var(--c-surface);
  border-color: var(--c-border);
  border-radius: var(--radius-lg);
}

.ar-section-title {
  margin: 0 0 var(--space-2);
  font-size: var(--fs-lg);
  font-weight: 600;
  letter-spacing: -0.01em;
}

.ar-copy {
  margin: 0 0 var(--space-3);
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.ar-copy--top {
  margin-top: var(--space-3);
}

.ar-paste {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.ar-paste .q-input {
  flex: 1 1 320px;
  min-width: 0;
}

.ar-banner {
  background: var(--c-surface-2);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  gap: var(--space-2);
}

.ar-banner--error {
  border-color: color-mix(in srgb, var(--c-negative) 40%, var(--c-border));
}

.ar-banner--warning {
  border-color: color-mix(in srgb, var(--c-warning) 45%, var(--c-border));
}

.ar-banner--success {
  border-color: color-mix(in srgb, var(--c-positive) 45%, var(--c-border));
}

.ar-banner--info {
  border-color: color-mix(in srgb, var(--c-primary) 35%, var(--c-border));
}

.ar-banner__copy {
  margin-top: 0.25rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.ar-error-code {
  display: inline-block;
  margin-top: 0.35rem;
  padding: 0.1rem 0.35rem;
  border-radius: 6px;
  background: color-mix(in srgb, var(--c-negative) 12%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.ar-error-list {
  margin: 0.35rem 0 0;
  padding-left: 1.1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.ar-packet-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.ar-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.ar-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: var(--space-3);
  margin: var(--space-3) 0 0;
}

.ar-meta dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.ar-meta dd {
  margin: 0.15rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
}

.ar-actions {
  display: grid;
  gap: var(--space-2);
}

.ar-action-card {
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  padding: var(--space-3);
}

.ar-action-card__head {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.ar-action-index {
  display: inline-grid;
  place-items: center;
  width: 1.6rem;
  height: 1.6rem;
  flex: 0 0 auto;
  border-radius: 999px;
  background: color-mix(in srgb, var(--c-primary) 14%, transparent);
  color: var(--c-primary);
  font-size: var(--fs-xs);
  font-weight: 650;
}

.ar-action-card__titles {
  flex: 1 1 260px;
  min-width: 0;
}

.ar-action-card__titles h3 {
  margin: 0;
  font-size: var(--fs-md);
  font-weight: 600;
}

.ar-action-card__titles p {
  margin: 0.2rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.ar-action-card__chips {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.ar-confirm {
  margin: var(--space-2) 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.ar-queue-actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.ar-hint {
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

@media (max-width: 599px) {
  .action-review__shell {
    padding: var(--space-4) var(--space-3) var(--space-6);
  }

  .ar-paste {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
