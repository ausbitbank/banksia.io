<template>
  <q-page class="action-builder">
    <div class="action-builder__shell">
      <page-header
        :eyebrow="$t('actionBuilder.eyebrow')"
        :title="$t('actionBuilder.title')"
        :intro="$t('actionBuilder.intro')"
      >
        <template #actions>
          <q-btn no-caps flat color="primary" icon="fact_check" :label="$t('actionBuilder.reviewLink')" to="/actions/review" />
        </template>
      </page-header>

      <div class="ab-grid">
        <div class="ab-column">
          <q-card flat bordered class="ab-card">
            <q-card-section>
              <h2 class="ab-section-title">{{ $t('actionBuilder.packetDetails') }}</h2>
              <div class="ab-fields">
                <q-select
                  v-model="actionType"
                  outlined
                  dense
                  emit-value
                  map-options
                  :label="$t('actionBuilder.actionLabel')"
                  :options="actionOptions"
                />
                <q-input
                  v-model="title"
                  outlined
                  dense
                  :label="$t('actionBuilder.titleOptional')"
                  :placeholder="$t('actionBuilder.titlePlaceholder')"
                  maxlength="120"
                />
                <q-input
                  v-model="note"
                  outlined
                  dense
                  autogrow
                  type="textarea"
                  :label="$t('actionBuilder.noteOptional')"
                  :placeholder="$t('actionBuilder.notePlaceholder')"
                  maxlength="280"
                />
                <q-input
                  v-model="origin"
                  outlined
                  dense
                  :label="$t('actionBuilder.originOptional')"
                  placeholder="https://banksia.io"
                  maxlength="200"
                />
                <q-select
                  v-model="expiryHours"
                  outlined
                  dense
                  emit-value
                  map-options
                  :label="$t('actionBuilder.expiresLabel')"
                  :options="expiryOptions"
                  :hint="$t('actionBuilder.expiresHint')"
                />
                <q-input
                  v-model="bindAccount"
                  outlined
                  dense
                  :label="$t('actionBuilder.fieldWithOptional', { field: bindFieldLabel })"
                  placeholder="alice"
                  :hint="$t('actionBuilder.bindHint')"
                />
              </div>
            </q-card-section>

            <q-separator />

            <q-card-section>
              <h2 class="ab-section-title">{{ $t('actionBuilder.actionFields') }}</h2>

              <div v-if="actionType === 'transfer'" class="ab-fields">
                <q-input v-model="to" outlined dense :label="$t('actionBuilder.recipientAccount')" placeholder="bob" />
                <div class="ab-inline">
                  <q-input v-model="amount" outlined dense :label="$t('actionBuilder.amountLabel')" placeholder="1.000" inputmode="decimal" />
                  <q-select v-model="asset" outlined dense emit-value map-options :label="$t('actionBuilder.assetLabel')" :options="assetOptions" />
                </div>
                <q-input
                  v-model="memo"
                  outlined
                  dense
                  :label="$t('actionBuilder.memoOptional')"
                  :placeholder="$t('actionBuilder.memoPlaceholder')"
                  maxlength="120"
                  :hint="$t('actionBuilder.memoHint')"
                />
              </div>

              <div v-else-if="actionType === 'vote'" class="ab-fields">
                <q-input v-model="author" outlined dense :label="$t('actionBuilder.authorAccount')" placeholder="alice" />
                <q-input v-model="permlink" outlined dense :label="$t('actionBuilder.postPermlink')" placeholder="my-post-slug" />
                <q-input
                  v-model.number="weight"
                  outlined
                  dense
                  type="number"
                  :label="$t('actionBuilder.voteWeight')"
                  :hint="$t('actionBuilder.voteWeightHint')"
                  :min="0"
                  :max="10000"
                  step="100"
                />
              </div>

              <div v-else-if="actionType === 'follow'" class="ab-fields">
                <q-input v-model="followTarget" outlined dense :label="$t('actionBuilder.targetAccount')" placeholder="bob" />
                <q-checkbox v-model="unfollow" :label="$t('actionBuilder.unfollowLabel')" />
              </div>

              <div v-else-if="actionType === 'proposal'" class="ab-fields">
                <q-input
                  v-model="proposalIds"
                  outlined
                  dense
                  :label="$t('actionBuilder.proposalIdsLabel')"
                  placeholder="123, 456"
                  :hint="$t('actionBuilder.proposalIdsHint')"
                />
                <q-checkbox v-model="approveProposal" :label="$t('actionBuilder.approveProposals')" />
              </div>

              <div v-else-if="actionType === 'witness'" class="ab-fields">
                <q-input v-model="witness" outlined dense :label="$t('actionBuilder.witnessAccount')" placeholder="good-witness" />
                <q-checkbox v-model="approveWitness" :label="$t('actionBuilder.approveWitness')" />
              </div>

              <div v-else-if="actionType === 'limit_order_create'" class="ab-fields">
                <div class="ab-inline">
                  <q-input v-model="amountToSell" outlined dense :label="$t('actionBuilder.amountToSell')" placeholder="10.000" inputmode="decimal" />
                  <q-select v-model="assetToSell" outlined dense emit-value map-options :label="$t('actionBuilder.sellAsset')" :options="assetOptions" />
                </div>
                <div class="ab-inline">
                  <q-input v-model="minToReceive" outlined dense :label="$t('actionBuilder.minToReceive')" placeholder="9.500" inputmode="decimal" />
                  <q-input :model-value="assetToReceive" outlined dense readonly :label="$t('actionBuilder.receiveAsset')" />
                </div>
                <q-input
                  v-model="expiration"
                  outlined
                  dense
                  :label="$t('actionBuilder.orderExpiration')"
                  placeholder="2026-12-24T12:00:00Z"
                  :hint="$t('actionBuilder.expirationHint')"
                />
              </div>

              <div v-else-if="actionType === 'limit_order_cancel'" class="ab-fields">
                <q-input v-model="orderId" outlined dense :label="$t('actionBuilder.orderId')" placeholder="123456" inputmode="numeric" />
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
                <h2 class="ab-section-title">{{ $t('actionBuilder.jsonPreview') }}</h2>
                <span class="ab-badge" :class="packetErrors.length ? 'ab-badge--error' : 'ab-badge--ok'">
                  {{ packetErrors.length ? $t('actionBuilder.needsFixes') : $t('actionBuilder.validPacket') }}
                </span>
              </div>
              <pre class="ab-pre"><code>{{ packetJson }}</code></pre>
            </q-card-section>

            <q-separator />

            <q-card-section>
              <h2 class="ab-section-title">{{ $t('actionBuilder.generatedLink') }}</h2>
              <template v-if="generatedLink">
                <q-input :model-value="generatedLink" outlined dense readonly class="ab-link-input" :label="$t('actionBuilder.fragmentReviewLink')">
                  <template #after>
                    <q-btn no-caps unelevated color="primary" icon="content_copy" :label="$t('actionBuilder.copy')" @click="copyLink" />
                  </template>
                </q-input>
              </template>
              <p v-else-if="expired" class="ab-copy ab-copy--expired" role="alert">
                {{ $t('actionBuilder.expiredNotice') }}
              </p>
              <p v-else class="ab-copy">
                {{ $t('actionBuilder.fixErrorsToGenerate') }}
              </p>
              <p v-if="copyState" class="ab-copy-state" role="status">{{ copyState }}</p>
              <div class="ab-link-actions">
                <q-btn no-caps flat color="primary" icon="refresh" :label="$t('actionBuilder.newPacketId')" @click="regenerate" />
              </div>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="ab-card ab-docs">
            <q-card-section>
              <h2 class="ab-section-title">{{ $t('actionBuilder.formatAndLimits') }}</h2>
              <p class="ab-copy">
                {{ $t('actionBuilder.formatIntroBefore') }} <code>HIVE-ACTION-1.&lt;base64url(JSON)&gt;</code> {{ $t('actionBuilder.formatIntroMiddle') }} <code>#</code>{{ $t('actionBuilder.formatIntroAfter') }}
                <code>{ v: 1, id, createdAt, expiresAt, origin?, title?, note?, actions: [...] }</code>.
              </p>
              <ul class="ab-list">
                <li>{{ $t('actionBuilder.limitPacketLength') }}</li>
                <li>{{ $t('actionBuilder.limitActions', { maxActions }) }}</li>
                <li>{{ $t('actionBuilder.limitExpiry', { maxDays: maxExpiryDays }) }}</li>
                <li>{{ $t('actionBuilder.limitClock') }}</li>
                <li>{{ $t('actionBuilder.limitAmounts') }}</li>
                <li>{{ $t('actionBuilder.limitMemosBefore', { maxChars: maxMemoChars }) }} <code>#</code> {{ $t('actionBuilder.limitMemosAfter') }}</li>
                <li>{{ $t('actionBuilder.limitUnknown') }}</li>
              </ul>
            </q-card-section>

            <q-separator />

            <q-card-section>
              <h2 class="ab-section-title">{{ $t('actionBuilder.allowlistedActions') }}</h2>
              <ul class="ab-list">
                <li><strong>transfer</strong> — {{ $t('actionBuilder.docTransferBefore') }} <code>from</code>, <code>to</code>, <code>amount</code>, <code>asset</code>, {{ $t('actionBuilder.docTransferPublic') }} <code>memo</code>.</li>
                <li><strong>limit_order_create</strong> — {{ $t('actionBuilder.docLimitCreateBefore') }} <code>owner</code>{{ $t('actionBuilder.docLimitCreateMiddle') }} <code>expiration</code>.</li>
                <li><strong>limit_order_cancel</strong> — {{ $t('actionBuilder.docLimitCancelBefore') }} <code>owner</code> {{ $t('actionBuilder.docAnd') }} <code>orderId</code>.</li>
                <li><strong>vote</strong> — {{ $t('actionBuilder.docVoteBefore') }} <code>voter</code>, <code>author</code>, <code>permlink</code>, <code>weight</code> {{ $t('actionBuilder.docVoteAfter') }}.</li>
                <li><strong>custom_json</strong> — {{ $t('actionBuilder.docCustomJsonBefore') }} <code>follow</code> {{ $t('actionBuilder.docCustomJsonAfter') }} <code>hive-XXXXXX</code> {{ $t('actionBuilder.docCustomJsonEnd') }}</li>
                <li><strong>update_proposal_votes</strong> — {{ $t('actionBuilder.docProposalVotesBefore') }} <code>voter</code>{{ $t('actionBuilder.docProposalVotesMiddle') }} <code>proposal_ids</code> {{ $t('actionBuilder.docAnd') }} <code>approve</code>.</li>
                <li><strong>account_witness_vote</strong> — {{ $t('actionBuilder.docWitnessVoteBefore') }} <code>account</code>, <code>witness</code> {{ $t('actionBuilder.docAnd') }} <code>approve</code>.</li>
              </ul>
            </q-card-section>

            <q-separator />

            <q-card-section>
              <h2 class="ab-section-title">{{ $t('actionBuilder.securityModel') }}</h2>
              <ul class="ab-list">
                <li><strong>{{ $t('actionBuilder.secUnsignedTitle') }}</strong> {{ $t('actionBuilder.secUnsignedBody') }}</li>
                <li><strong>{{ $t('actionBuilder.secFragmentTitle') }}</strong> {{ $t('actionBuilder.secFragmentBefore') }} <code>#</code>{{ $t('actionBuilder.secFragmentAfter') }}</li>
                <li><strong>{{ $t('actionBuilder.secAuthorityTitle') }}</strong> {{ $t('actionBuilder.secAuthorityBody') }}</li>
                <li><strong>{{ $t('actionBuilder.secReviewTitle') }}</strong> {{ $t('actionBuilder.secReviewBody') }}</li>
                <li><strong>{{ $t('actionBuilder.secBindingTitle') }}</strong> {{ $t('actionBuilder.secBindingBefore') }} <code>from</code>, <code>voter</code>, <code>owner</code> {{ $t('actionBuilder.secBindingOr') }} <code>account</code> {{ $t('actionBuilder.secBindingAfter') }}</li>
                <li><strong>{{ $t('actionBuilder.secReplayTitle') }}</strong> {{ $t('actionBuilder.secReplayBefore') }} <code>banksia.actionLinks.seen.v1</code> {{ $t('actionBuilder.secReplayAfter') }}</li>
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
    actionOptions () {
      return [
        { label: this.$t('actionBuilder.actionTransfer'), value: 'transfer' },
        { label: this.$t('actionBuilder.actionVotePost'), value: 'vote' },
        { label: this.$t('actionBuilder.actionFollow'), value: 'follow' },
        { label: this.$t('actionBuilder.actionProposal'), value: 'proposal' },
        { label: this.$t('actionBuilder.actionWitness'), value: 'witness' },
        { label: this.$t('actionBuilder.actionLimitCreate'), value: 'limit_order_create' },
        { label: this.$t('actionBuilder.actionLimitCancel'), value: 'limit_order_cancel' }
      ]
    },
    expiryOptions () {
      return [
        { label: this.$t('actionBuilder.expiryHours', { count: 1 }), value: 1 },
        { label: this.$t('actionBuilder.expiryHours', { count: 6 }), value: 6 },
        { label: this.$t('actionBuilder.expiryHours', { count: 24 }), value: 24 },
        { label: this.$t('actionBuilder.expiryDays', { count: 3 }), value: 72 },
        { label: this.$t('actionBuilder.expiryDays', { count: 7 }), value: 168 }
      ]
    },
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
          return this.$t('actionBuilder.bindFieldFrom')
        case 'voter':
          return this.$t('actionBuilder.bindFieldVoter')
        case 'account':
          return this.$t('actionBuilder.bindFieldAccount')
        case 'owner':
          return this.$t('actionBuilder.bindFieldOwner')
        default:
          return this.$t('actionBuilder.bindFieldDefault')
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
      title: this.$t('actionBuilder.metaTitle'),
      description: this.$t('actionBuilder.metaDescription')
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
          ? this.$t('actionBuilder.expiredNotice')
          : this.$t('actionBuilder.fixBeforeCopying')
        return
      }
      let text
      try {
        encodeActionPacket(check.packet, { now: this.packetCheckNow })
        text = createActionLink(check.packet, this.reviewBaseUrl)
      } catch {
        this.copyState = this.$t('actionBuilder.fixBeforeCopying')
        return
      }
      try {
        if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
          throw new Error('Clipboard API unavailable')
        }
        await navigator.clipboard.writeText(text)
        this.copyState = this.$t('actionBuilder.copied')
      } catch {
        this.copyState = this.$t('actionBuilder.copyManual')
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
