<template>
  <q-page class="action-builder">
    <div class="action-builder__shell">
      <page-header
        eyebrow="Developers"
        title="Action link builder"
        intro="Build an unsigned Hive action packet and share it as a fragment-only link. The recipient reviews every operation and explicitly adds it to their own signing queue. Nothing here signs, broadcasts or contacts a server."
      >
        <template #actions>
          <q-btn no-caps flat color="primary" icon="fact_check" label="Review a link" to="/actions/review" />
        </template>
      </page-header>

      <div class="ab-grid">
        <div class="ab-column">
          <q-card flat bordered class="ab-card">
            <q-card-section>
              <h2 class="ab-section-title">1. Packet details</h2>
              <div class="ab-fields">
                <q-select
                  v-model="actionType"
                  outlined
                  dense
                  emit-value
                  map-options
                  label="Action"
                  :options="actionOptions"
                />
                <q-input
                  v-model="title"
                  outlined
                  dense
                  label="Title (optional)"
                  placeholder="Pay the design invoice"
                  maxlength="120"
                />
                <q-input
                  v-model="note"
                  outlined
                  dense
                  autogrow
                  type="textarea"
                  label="Note for the reviewer (optional)"
                  placeholder="Short context shown above the actions."
                  maxlength="280"
                />
                <q-input
                  v-model="origin"
                  outlined
                  dense
                  label="Origin (optional)"
                  placeholder="https://banksia.io"
                  maxlength="200"
                />
                <q-select
                  v-model="expiryHours"
                  outlined
                  dense
                  emit-value
                  map-options
                  label="Link expires after"
                  :options="expiryOptions"
                  hint="Maximum 7 days from creation."
                />
                <q-input
                  v-model="bindAccount"
                  outlined
                  dense
                  :label="bindFieldLabel + ' (optional)'"
                  placeholder="alice"
                  hint="Leave blank to let any signed-in account review this action. If set, only that account can queue it."
                />
              </div>
            </q-card-section>

            <q-separator />

            <q-card-section>
              <h2 class="ab-section-title">2. Action fields</h2>

              <div v-if="actionType === 'transfer'" class="ab-fields">
                <q-input v-model="to" outlined dense label="Recipient account" placeholder="bob" />
                <div class="ab-inline">
                  <q-input v-model="amount" outlined dense label="Amount" placeholder="1.000" inputmode="decimal" />
                  <q-select v-model="asset" outlined dense emit-value map-options label="Asset" :options="assetOptions" />
                </div>
                <q-input
                  v-model="memo"
                  outlined
                  dense
                  label="Memo (optional, public)"
                  placeholder="Invoice #42"
                  maxlength="120"
                  hint="Memos are public and visible on chain. Encrypted # memos are rejected."
                />
              </div>

              <div v-else-if="actionType === 'vote'" class="ab-fields">
                <q-input v-model="author" outlined dense label="Author account" placeholder="alice" />
                <q-input v-model="permlink" outlined dense label="Post permlink" placeholder="my-post-slug" />
                <q-input
                  v-model.number="weight"
                  outlined
                  dense
                  type="number"
                  label="Vote weight (0–10000)"
                  hint="10000 is a full vote, 0 removes an existing vote."
                  :min="0"
                  :max="10000"
                  step="100"
                />
              </div>

              <div v-else-if="actionType === 'follow'" class="ab-fields">
                <q-input v-model="followTarget" outlined dense label="Target account" placeholder="bob" />
                <q-checkbox v-model="unfollow" label="Unfollow instead of follow" />
              </div>

              <div v-else-if="actionType === 'proposal'" class="ab-fields">
                <q-input
                  v-model="proposalIds"
                  outlined
                  dense
                  label="Proposal ids"
                  placeholder="123, 456"
                  hint="Comma-separated positive integers, up to 20 per link."
                />
                <q-checkbox v-model="approveProposal" label="Approve these proposals (unchecked removes the votes)" />
              </div>

              <div v-else-if="actionType === 'witness'" class="ab-fields">
                <q-input v-model="witness" outlined dense label="Witness account" placeholder="good-witness" />
                <q-checkbox v-model="approveWitness" label="Vote for this witness (unchecked removes the vote)" />
              </div>

              <div v-else-if="actionType === 'limit_order_create'" class="ab-fields">
                <div class="ab-inline">
                  <q-input v-model="amountToSell" outlined dense label="Amount to sell" placeholder="10.000" inputmode="decimal" />
                  <q-select v-model="assetToSell" outlined dense emit-value map-options label="Sell asset" :options="assetOptions" />
                </div>
                <div class="ab-inline">
                  <q-input v-model="minToReceive" outlined dense label="Minimum to receive" placeholder="9.500" inputmode="decimal" />
                  <q-input :model-value="assetToReceive" outlined dense readonly label="Receive asset" />
                </div>
                <q-input
                  v-model="expiration"
                  outlined
                  dense
                  label="Order expiration (optional UTC ISO)"
                  placeholder="2026-12-24T12:00:00Z"
                  hint="Defaults to 7 days from queueing when left blank."
                />
              </div>

              <div v-else-if="actionType === 'limit_order_cancel'" class="ab-fields">
                <q-input v-model="orderId" outlined dense label="Order id" placeholder="123456" inputmode="numeric" />
              </div>

              <ul v-if="packetErrors.length" class="ab-errors" aria-live="polite">
                <li v-for="error in packetErrors" :key="error.path + error.code">
                  <code>{{ error.path || 'packet' }}</code>: {{ error.message }}
                </li>
              </ul>
            </q-card-section>
          </q-card>
        </div>

        <div class="ab-column">
          <q-card flat bordered class="ab-card">
            <q-card-section>
              <div class="ab-head-row">
                <h2 class="ab-section-title">JSON preview</h2>
                <span class="ab-badge" :class="packetErrors.length ? 'ab-badge--error' : 'ab-badge--ok'">
                  {{ packetErrors.length ? 'Needs fixes' : 'Valid packet' }}
                </span>
              </div>
              <pre class="ab-pre"><code>{{ packetJson }}</code></pre>
            </q-card-section>

            <q-separator />

            <q-card-section>
              <h2 class="ab-section-title">Generated link</h2>
              <template v-if="generatedLink">
                <q-input :model-value="generatedLink" outlined dense readonly class="ab-link-input" label="Fragment-only review link">
                  <template #after>
                    <q-btn no-caps unelevated color="primary" icon="content_copy" label="Copy" @click="copyLink" />
                  </template>
                </q-input>
              </template>
              <p v-else-if="expired" class="ab-copy ab-copy--expired" role="alert">
                This action link has expired. Generate a new packet id and time before copying.
              </p>
              <p v-else class="ab-copy">
                Fix the validation errors to generate a link. Links are built locally and never leave this page.
              </p>
              <p v-if="copyState" class="ab-copy-state" role="status">{{ copyState }}</p>
              <div class="ab-link-actions">
                <q-btn no-caps flat color="primary" icon="refresh" label="New packet id and time" @click="regenerate" />
              </div>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="ab-card ab-docs">
            <q-card-section>
              <h2 class="ab-section-title">Format and limits</h2>
              <p class="ab-copy">
                Packets use <code>HIVE-ACTION-1.&lt;base64url(JSON)&gt;</code> and must sit in the URL fragment
                (after <code>#</code>). The schema is
                <code>{ v: 1, id, createdAt, expiresAt, origin?, title?, note?, actions: [...] }</code>.
              </p>
              <ul class="ab-list">
                <li>Maximum packet: 4096 characters, with at most 3000 bytes of UTF-8 JSON.</li>
                <li>At most {{ maxActions }} actions per packet; at least one action is required.</li>
                <li>Expiry must be after creation and no more than {{ maxExpiryDays }} days after creation.</li>
                <li>Creation time may not be more than a small clock skew in the future.</li>
                <li>Amounts use at most 3 decimal places and must be greater than zero. Assets are HIVE or HBD.</li>
                <li>Memos are public, capped at {{ maxMemoChars }} characters, and encrypted <code>#</code> memos are rejected.</li>
                <li>Unknown fields, unknown operations and extra action keys fail closed.</li>
              </ul>
            </q-card-section>

            <q-separator />

            <q-card-section>
              <h2 class="ab-section-title">Allowlisted actions</h2>
              <ul class="ab-list">
                <li><strong>transfer</strong> — active key; optional <code>from</code>, <code>to</code>, <code>amount</code>, <code>asset</code>, public <code>memo</code>.</li>
                <li><strong>limit_order_create</strong> — active key; optional <code>owner</code>, amounts, complementary assets and optional <code>expiration</code>.</li>
                <li><strong>limit_order_cancel</strong> — active key; optional <code>owner</code> and <code>orderId</code>.</li>
                <li><strong>vote</strong> — posting key; optional <code>voter</code>, <code>author</code>, <code>permlink</code>, <code>weight</code> 0–10000.</li>
                <li><strong>custom_json</strong> — posting key; only the safe <code>follow</code> allowlist (follow/unfollow target) and standard <code>hive-XXXXXX</code> community subscribe/unsubscribe.</li>
                <li><strong>update_proposal_votes</strong> — active key; optional <code>voter</code>, unique <code>proposal_ids</code> and <code>approve</code>.</li>
                <li><strong>account_witness_vote</strong> — active key; optional <code>account</code>, <code>witness</code> and <code>approve</code>.</li>
              </ul>
            </q-card-section>

            <q-separator />

            <q-card-section>
              <h2 class="ab-section-title">Security model</h2>
              <ul class="ab-list">
                <li><strong>Unsigned.</strong> A link is only a request. It contains no signatures and no keys.</li>
                <li><strong>Fragment only.</strong> The packet lives after <code>#</code>, so browsers do not send it to the server or include it in HTTP requests. Never put it in a query string.</li>
                <li><strong>Authority stays explicit.</strong> Review shows whether each action needs a posting or active key. The queue later asks for that authority and wallet approval.</li>
                <li><strong>User review in queue.</strong> The review page never auto-adds. The recipient ticks a confirmation box, adds actions to their own queue, and still signs nothing until they approve each queue item.</li>
                <li><strong>Account binding.</strong> Optional <code>from</code>, <code>voter</code>, <code>owner</code> or <code>account</code> fields must match the signed-in account or be omitted.</li>
                <li><strong>Replay guard.</strong> Used packet ids and canonical SHA-256 digests are recorded locally in <code>banksia.actionLinks.seen.v1</code> after an explicit queue add.</li>
              </ul>
            </q-card-section>
          </q-card>
        </div>
      </div>
    </div>
  </q-page>
</template>

<script>
import PageHeader from 'components/ui/PageHeader.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import {
  ACTION_PACKET_VERSION,
  MAX_ACTIONS,
  MAX_EXPIRY_DAYS,
  MAX_MEMO_CHARS,
  createActionLink,
  encodeActionPacket,
  validateActionPacket
} from 'src/services/actions/actionLinks'

function randomPacketId () {
  const bytes = new Uint8Array(8)
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  return 'ACT-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

export default {
  name: 'ActionBuilderPage',
  components: { PageHeader },
  data () {
    return {
      createdAt: Date.now(),
      now: Date.now(),
      packetId: randomPacketId(),
      actionType: 'transfer',
      title: '',
      note: '',
      origin: typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
        ? window.location.origin
        : '',
      expiryHours: 24,
      bindAccount: '',
      actionOptions: [
        { label: 'Transfer HIVE/HBD', value: 'transfer' },
        { label: 'Vote on a post', value: 'vote' },
        { label: 'Follow / unfollow an account', value: 'follow' },
        { label: 'Vote on DHF proposals', value: 'proposal' },
        { label: 'Vote for a witness', value: 'witness' },
        { label: 'Create limit order', value: 'limit_order_create' },
        { label: 'Cancel limit order', value: 'limit_order_cancel' }
      ],
      expiryOptions: [
        { label: '1 hour', value: 1 },
        { label: '6 hours', value: 6 },
        { label: '24 hours', value: 24 },
        { label: '3 days', value: 72 },
        { label: '7 days', value: 168 }
      ],
      assetOptions: [
        { label: 'HIVE', value: 'HIVE' },
        { label: 'HBD', value: 'HBD' }
      ],
      to: '',
      amount: '',
      asset: 'HIVE',
      memo: '',
      author: '',
      permlink: '',
      weight: 10000,
      followTarget: '',
      unfollow: false,
      proposalIds: '',
      approveProposal: true,
      witness: '',
      approveWitness: true,
      amountToSell: '',
      assetToSell: 'HBD',
      minToReceive: '',
      expiration: '',
      orderId: '',
      copyState: '',
      maxActions: MAX_ACTIONS,
      maxExpiryDays: MAX_EXPIRY_DAYS,
      maxMemoChars: MAX_MEMO_CHARS
    }
  },
  computed: {
    assetToReceive () {
      return this.assetToSell === 'HIVE' ? 'HBD' : 'HIVE'
    },
    bindField () {
      switch (this.actionType) {
        case 'transfer':
          return 'from'
        case 'vote':
        case 'proposal':
          return 'voter'
        case 'follow':
        case 'witness':
          return 'account'
        case 'limit_order_create':
        case 'limit_order_cancel':
          return 'owner'
        default:
          return 'from'
      }
    },
    bindFieldLabel () {
      switch (this.bindField) {
        case 'from':
          return 'From account'
        case 'voter':
          return 'Voter account'
        case 'account':
          return 'Acting account'
        case 'owner':
          return 'Order owner'
        default:
          return 'Bound account'
      }
    },
    expiresAt () {
      return this.createdAt + this.expiryHours * 60 * 60 * 1000
    },
    packetContentKey () {
      return JSON.stringify({
        action: this.currentAction,
        origin: String(this.origin || '').trim(),
        title: String(this.title || '').trim(),
        note: String(this.note || '').trim(),
        expiryHours: this.expiryHours
      })
    },
    packetCheckNow () {
      return Math.max(this.now, this.createdAt)
    },
    currentAction () {
      const bound = String(this.bindAccount || '').trim()
      const withBound = (action) => {
        if (bound) action[this.bindField] = bound
        return action
      }
      switch (this.actionType) {
        case 'transfer': {
          const action = withBound({
            type: 'transfer',
            to: String(this.to || '').trim(),
            amount: String(this.amount || '').trim(),
            asset: this.asset
          })
          const memo = String(this.memo || '').trim()
          if (memo) action.memo = memo
          return action
        }
        case 'vote':
          return withBound({
            type: 'vote',
            author: String(this.author || '').trim(),
            permlink: String(this.permlink || '').trim(),
            weight: this.weight
          })
        case 'follow':
          return withBound({
            type: 'custom_json',
            id: 'follow',
            target: String(this.followTarget || '').trim(),
            unfollow: Boolean(this.unfollow)
          })
        case 'proposal': {
          const text = String(this.proposalIds || '').trim()
          const ids = text
            ? text.split(/[\s,]+/).filter(Boolean).map(part => (/^\d+$/.test(part) ? Number(part) : part))
            : []
          return withBound({
            type: 'update_proposal_votes',
            proposal_ids: ids,
            approve: Boolean(this.approveProposal)
          })
        }
        case 'witness':
          return withBound({
            type: 'account_witness_vote',
            witness: String(this.witness || '').trim(),
            approve: Boolean(this.approveWitness)
          })
        case 'limit_order_create': {
          const action = withBound({
            type: 'limit_order_create',
            amountToSell: String(this.amountToSell || '').trim(),
            minToReceive: String(this.minToReceive || '').trim(),
            assetToSell: this.assetToSell,
            assetToReceive: this.assetToReceive
          })
          const expiration = String(this.expiration || '').trim()
          if (expiration) action.expiration = expiration
          return action
        }
        case 'limit_order_cancel': {
          const raw = String(this.orderId || '').trim()
          return withBound({
            type: 'limit_order_cancel',
            orderId: /^\d+$/.test(raw) ? Number(raw) : raw
          })
        }
        default:
          return { type: this.actionType }
      }
    },
    packetCandidate () {
      const packet = {
        v: ACTION_PACKET_VERSION,
        id: this.packetId,
        createdAt: this.createdAt,
        expiresAt: this.expiresAt
      }
      const origin = String(this.origin || '').trim()
      const title = String(this.title || '').trim()
      const note = String(this.note || '').trim()
      if (origin) packet.origin = origin
      if (title) packet.title = title
      if (note) packet.note = note
      packet.actions = [this.currentAction]
      return packet
    },
    packetCheck () {
      return validateActionPacket(this.packetCandidate, {
        now: this.packetCheckNow,
        checkExpiry: true
      })
    },
    expired () {
      return this.packetErrors.some(error => error.code === 'expired')
    },
    packetErrors () {
      return this.packetCheck.errors
    },
    packetJson () {
      const value = this.packetCheck.valid ? this.packetCheck.packet : this.packetCandidate
      return JSON.stringify(value, null, 2)
    },
    reviewBaseUrl () {
      const origin = typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
        ? window.location.origin
        : 'https://banksia.io'
      return origin + '/actions/review'
    },
    generatedLink () {
      if (!this.packetCheck.valid) return ''
      try {
        encodeActionPacket(this.packetCheck.packet, { now: this.packetCheckNow })
        return createActionLink(this.packetCheck.packet, this.reviewBaseUrl)
      } catch {
        return ''
      }
    }
  },
  watch: {
    packetContentKey: {
      immediate: true,
      flush: 'sync',
      handler () {
        this.createdAt = Date.now()
        this.now = Date.now()
        this.copyState = ''
      }
    }
  },
  mounted () {
    setPageMeta({
      title: 'Action link builder — banksia.io',
      description: 'Build an unsigned Hive action packet and copy a fragment-only link for review before queueing.'
    })
    this.clockTimer = setInterval(() => this.refreshClock(), 30000)
    this.focusHandler = () => this.refreshClock()
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('focus', this.focusHandler)
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.focusHandler)
    }
    this.refreshClock()
  },
  beforeUnmount () {
    if (this.clockTimer) {
      clearInterval(this.clockTimer)
      this.clockTimer = null
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function' && this.focusHandler) {
      window.removeEventListener('focus', this.focusHandler)
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function' && this.focusHandler) {
      document.removeEventListener('visibilitychange', this.focusHandler)
    }
  },
  methods: {
    refreshClock () {
      this.now = Date.now()
    },
    regenerate () {
      this.now = Date.now()
      this.createdAt = this.now
      this.packetId = randomPacketId()
      this.copyState = ''
    },
    async copyLink () {
      this.refreshClock()
      const check = validateActionPacket(this.packetCandidate, {
        now: this.packetCheckNow,
        checkExpiry: true
      })
      if (!check.valid) {
        const expired = check.errors.some(error => error.code === 'expired')
        this.copyState = expired
          ? 'This action link has expired. Generate a new packet id and time before copying.'
          : 'Fix the validation errors before copying.'
        return
      }
      let text
      try {
        encodeActionPacket(check.packet, { now: this.packetCheckNow })
        text = createActionLink(check.packet, this.reviewBaseUrl)
      } catch {
        this.copyState = 'Fix the validation errors before copying.'
        return
      }
      try {
        if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
          throw new Error('Clipboard API unavailable')
        }
        await navigator.clipboard.writeText(text)
        this.copyState = 'Copied to clipboard.'
      } catch {
        this.copyState = 'Could not copy automatically. Select the link and copy it manually.'
      }
    }
  }
}
</script>

<style scoped>
.action-builder {
  background: var(--c-bg);
}

  .action-builder__shell {
    width: min(1180px, 100%);
    margin: 0 auto;
    padding: var(--space-5) var(--space-4) var(--space-6);
    display: grid;
    gap: var(--space-4);
  }

.ab-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.ab-column {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.ab-card {
  background: var(--c-surface);
  border-color: var(--c-border);
  border-radius: var(--radius-lg);
}

.ab-section-title {
  margin: 0 0 var(--space-3);
  font-size: var(--fs-lg);
  font-weight: 600;
  letter-spacing: -0.01em;
}

.ab-fields {
  display: grid;
  gap: var(--space-3);
}

.ab-inline {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(100px, 0.45fr);
  gap: var(--space-2);
}

.ab-errors {
  margin: var(--space-3) 0 0;
  padding: 0.65rem 0.8rem 0.65rem 1.6rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 40%, var(--c-border));
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--c-negative) 8%, var(--c-surface));
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.ab-head-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.ab-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  font-size: var(--fs-2xs);
  font-weight: 650;
}

.ab-badge--ok {
  background: color-mix(in srgb, var(--c-positive) 16%, transparent);
  color: var(--c-positive);
}

.ab-badge--error {
  background: color-mix(in srgb, var(--c-negative) 16%, transparent);
  color: var(--c-negative);
}

.ab-pre {
  margin: 0;
  max-height: 360px;
  overflow: auto;
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--c-bg) 70%, var(--c-surface));
  font-size: var(--fs-xs);
  line-height: 1.55;
  white-space: pre;
}

.ab-link-input {
  margin-bottom: var(--space-2);
}

.ab-copy-state {
  margin: 0 0 var(--space-2);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.ab-copy {
  margin: 0 0 var(--space-2);
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.ab-link-actions {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.ab-list {
  margin: 0;
  padding-left: 1.15rem;
  display: grid;
  gap: 0.45rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.ab-list strong {
  color: var(--c-text);
  font-weight: 600;
}

.ab-docs code {
  overflow-wrap: anywhere;
}

@media (max-width: 899px) {
  .ab-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 599px) {
  .action-builder__shell {
    padding: var(--space-4) var(--space-3) var(--space-6);
  }

  .ab-inline {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
