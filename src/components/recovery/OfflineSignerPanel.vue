<template>
  <q-card flat bordered class="home-card offline-signer">
    <q-card-section>
      <div class="offline-signer__head">
        <div>
          <div class="recovery-card__eyebrow">Offline owner signer</div>
          <h2 class="recovery-card__title">Sign without the live origin</h2>
        </div>
        <q-badge color="green-9" label="No owner WIF here" />
      </div>

      <p class="offline-signer__copy">
        Export the exact transaction with TAPOS and an expiry, sign its digest on an offline machine, then paste the signature back. Banksia verifies the signer keys against your owner authority before broadcasting. The owner key never touches banksia.io.
      </p>

      <p v-if="!operation" class="offline-signer__empty">
        Prepare an owner operation above first. The packet uses that exact operation.
      </p>

      <template v-else>
        <div class="offline-signer__why">
          <span><strong>Why:</strong> Keychain, HiveAuth and SmartLock dApp sessions cannot sign owner operations.</span>
          <span><strong>Safety:</strong> only a public transaction, a digest and signatures cross between machines.</span>
        </div>

        <div class="offline-signer__controls">
          <q-select
            v-model.number="ttlMs"
            dense
            outlined
            emit-value
            map-options
            :options="ttlOptions"
            label="Packet expiry"
            class="offline-signer__ttl"
          />
          <q-btn
            no-caps
            outline
            color="primary"
            icon="science"
            label="Prepare offline packet"
            :loading="preparing"
            @click="prepare"
          />
        </div>

        <p v-if="prepareError" class="offline-signer__error" role="alert">{{ prepareError }}</p>

        <p v-else-if="!packet" class="offline-signer__hint">
          Press <strong>Prepare offline packet</strong> first. Then download the signing packet
          (<code>{{ packetFilename }}</code>) for the script. The operation JSON from step 1 will not work with the signer.
        </p>

        <div v-if="packet" class="offline-signer__packet">
          <div class="offline-signer__grid">
            <div><span>Account</span><strong>@{{ packet.account }}</strong></div>
            <div><span>Expires (chain UTC)</span><strong>{{ expirationLabel }}</strong></div>
            <div><span>Ref block</span><strong>{{ packet.transaction.ref_block_num }} / {{ packet.transaction.ref_block_prefix }}</strong></div>
            <div><span>Pre-broadcast tx id</span><code>{{ packet.txId || '—' }}</code></div>
          </div>
          <div class="offline-signer__digest">
            <span>Digest to sign</span>
            <code>{{ packet.digest }}</code>
          </div>
          <div class="offline-signer__actions">
            <q-btn no-caps dense outline color="primary" icon="content_copy" label="Copy signing packet" @click="copyPacket" />
            <q-btn no-caps dense outline color="primary" icon="download" label="Download signing packet + instructions" @click="downloadPacket" />
          </div>

          <ol class="offline-signer__steps">
            <li>
              On the offline machine, install Node 20+ and the only dependency:
              <code>npm install hive-tx</code>
            </li>
            <li>
              Download the signer script below and put it in the same folder as the signing packet
              (<code>{{ packetFilename }}</code>). The operation JSON from step 1 is not a signing packet.
            </li>
            <li>
              Run:
              <code>{{ signerCommand }}</code>
            </li>
            <li>
              Type the owner WIF when prompted. It is hidden, never written to disk and never sent anywhere.
            </li>
            <li>
              Move <code>signed-transaction.json</code> back to this machine and paste it below.
            </li>
          </ol>

          <div class="offline-signer__actions">
            <q-btn no-caps outline color="primary" icon="download" label="Download signer script" @click="downloadSigner" />
            <q-btn no-caps flat color="primary" icon="content_copy" label="Copy run command" @click="copyCommand" />
            <q-btn
              no-caps
              flat
              color="primary"
              icon="open_in_new"
              label="Signer source on GitHub"
              href="https://github.com/ausbitbank/banksia.io/blob/master/scripts/offline-owner-sign.mjs"
              target="_blank"
              rel="noopener noreferrer"
            />
          </div>
        </div>

        <div class="offline-signer__paste">
          <div class="recovery-owner__section-head">
            <h3>Paste the signed transaction</h3>
            <span>Signatures are public</span>
          </div>
          <q-input
            v-model="signedText"
            type="textarea"
            outlined
            dense
            autogrow
            :input-style="{ minHeight: '84px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '12px' }"
            label="Signed transaction JSON or signature list"
            placeholder='{"signatures":["1f..."]}'
          />
          <div class="offline-signer__actions">
            <q-btn
              no-caps
              outline
              color="primary"
              icon="fact_check"
              label="Verify signatures"
              :loading="verifying"
              :disable="!packet || !signedText"
              @click="verify"
            />
            <q-btn
              no-caps
              unelevated
              color="primary"
              icon="send"
              label="Broadcast signed transaction"
              :loading="broadcasting"
              :disable="!verification?.ok || expired"
              @click="broadcast"
            />
          </div>
          <p v-if="expired" class="offline-signer__error" role="alert">
            This packet expired. Prepare a new packet and sign it again.
          </p>
          <div
            v-if="verification"
            class="offline-signer__verify"
            :class="verification.ok ? 'offline-signer__verify--ok' : 'offline-signer__verify--bad'"
            role="status"
          >
            <strong>{{ verification.ok ? 'Signatures match the prepared owner authority.' : 'Not safe to broadcast.' }}</strong>
            <span v-if="verification.reason">{{ verification.reason }}</span>
            <span v-if="verification.matched?.length">Matched owner key{{ verification.matched.length === 1 ? '' : 's' }}: <code>{{ verification.matched.join(', ') }}</code></span>
            <span v-if="verification.recovered?.length && verification.matched?.length !== verification.recovered.length">
              Other recovered keys: <code>{{ verification.recovered.join(', ') }}</code>
            </span>
          </div>
          <div v-if="broadcastResult" class="offline-signer__broadcast" :class="'offline-signer__broadcast--' + broadcastResult.state" role="status">
            {{ broadcastResult.message }}
            <router-link v-if="broadcastResult.txId" :to="'/tx/' + broadcastResult.txId">Open transaction</router-link>
          </div>
        </div>
      </template>

      <p class="offline-signer__note">
        Do not paste an owner private key into this page, a chat, a browser extension prompt, or a QR code. Banksia never asks for one.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import { copyToClipboard, exportFile } from 'quasar'
import {
  OFFLINE_SIGNING_TTL_MS,
  buildOfflineSigningPacket,
  buildTransactionSkeleton,
  digestTransaction,
  extractSignatures,
  offlineSigningInstructions,
  transactionWithOperation,
  verifyOfflineSignedTransaction
} from 'src/services/offlineOwnerSigner'
import { normalizeAuthority } from 'src/services/authority'
import { apiBroadcastTransaction, apiGetGlobalProps, apiGetTransaction } from 'src/services/api'
import { verifyOperationInTransaction } from 'src/services/ownerOperationVerification'
import signerScript from '../../../scripts/offline-owner-sign.mjs?raw'

const TTL_OPTIONS = [
  { label: '15 minutes', value: 15 * 60 * 1000 },
  { label: '30 minutes', value: 30 * 60 * 1000 },
  { label: '1 hour', value: 60 * 60 * 1000 },
  { label: '4 hours', value: 4 * 60 * 60 * 1000 }
]

const CHAIN_ID = 'beeab0de00000000000000000000000000000000000000000000000000000000'

export default {
  name: 'OfflineSignerPanel',
  props: {
    account: { type: Object, default: null },
    operation: { type: Array, default: null },
    ownerHistory: { type: Array, default: () => [] }
  },
  data () {
    return {
      ttlMs: OFFLINE_SIGNING_TTL_MS,
      ttlOptions: TTL_OPTIONS,
      preparing: false,
      prepareError: '',
      packet: null,
      signedText: '',
      verifying: false,
      verification: null,
      broadcasting: false,
      broadcastResult: null,
      clock: Date.now()
    }
  },
  computed: {
    expirationLabel () {
      const raw = String(this.packet?.transaction?.expiration || '')
      if (!raw) return '—'
      const date = new Date(raw + 'Z')
      return Number.isFinite(date.getTime()) ? date.toISOString().replace('.000Z', 'Z') : raw
    },
    expired () {
      const raw = String(this.packet?.transaction?.expiration || '')
      if (!raw) return false
      const date = new Date(raw + 'Z')
      return Number.isFinite(date.getTime()) ? date.getTime() <= this.clock : false
    },
    isCompleteRecovery () {
      return String(this.operation?.[0] || '') === 'recover_account'
    },
    expectedAuthorityRows () {
      const rows = []
      const add = (authority, label) => {
        const normalized = normalizeAuthority(authority)
        if (normalized.keyCount) {
          rows.push({
            label,
            keys: normalized.keys.map(entry => entry.key),
            weights: Object.fromEntries(normalized.keys.map(entry => [entry.key, Math.max(1, entry.weight)])),
            threshold: Math.max(1, normalized.weight_threshold),
            accountKeys: normalized.accounts.length
          })
        }
      }
      add(this.account?.owner, 'Current owner')
      for (const entry of Array.isArray(this.ownerHistory) ? this.ownerHistory : []) {
        if (entry?.eligible && entry?.previousOwnerAuthority) add(entry.previousOwnerAuthority, 'Recent owner')
      }
      return rows
    },
    expectedKeys () {
      return [...new Set(this.expectedAuthorityRows.flatMap(row => row.keys))]
    },
    expectedThreshold () {
      return this.isCompleteRecovery ? 1 : Math.max(1, ...this.expectedAuthorityRows.map(row => row.threshold), 1)
    },
    minimumSignatures () {
      return this.isCompleteRecovery ? 2 : 1
    },
    packetFilename () {
      return (this.packet?.account || this.account?.name || 'account') + '-owner-signing-packet.json'
    },
    signerCommand () {
      return 'node offline-owner-sign.mjs ' + this.packetFilename
    },
    expectedKeyWeights () {
      const weights = {}
      for (const row of this.expectedAuthorityRows) {
        for (const [key, weight] of Object.entries(row.weights || {})) {
          weights[key] = Math.max(weights[key] || 1, weight)
        }
      }
      return weights
    }
  },
  watch: {
    operation () {
      this.packet = null
      this.prepareError = ''
      this.signedText = ''
      this.verification = null
      this.broadcastResult = null
    }
  },
  mounted () {
    this.clockTimer = setInterval(() => { this.clock = Date.now() }, 30000)
  },
  beforeUnmount () {
    clearInterval(this.clockTimer)
  },
  methods: {
    async prepare () {
      if (!this.operation || !this.account?.name) return
      this.preparing = true
      this.prepareError = ''
      this.verification = null
      this.broadcastResult = null
      try {
        const props = await apiGetGlobalProps()
        const skeleton = buildTransactionSkeleton({
          headBlockNumber: props?.head_block_number,
          headBlockId: props?.head_block_id,
          chainTime: props?.time,
          expirationMs: this.ttlMs
        })
        const transaction = transactionWithOperation(skeleton, this.operation)
        const { digest, txId } = await digestTransaction(transaction)
        this.packet = buildOfflineSigningPacket({
          transaction,
          account: this.account.name,
          authority: 'owner',
          operation: transaction.operations[0],
          digest,
          txId,
          chainId: CHAIN_ID,
          authorityKeys: this.expectedKeys,
          authorityThreshold: 1
        })
        this.clock = Date.now()
      } catch (error) {
        this.packet = null
        this.prepareError = error?.message || 'Could not prepare the signing packet.'
      } finally {
        this.preparing = false
      }
    },
    async verify () {
      if (!this.packet) return
      this.verifying = true
      this.verification = null
      try {
        const signatures = extractSignatures(this.signedText)
        this.verification = await verifyOfflineSignedTransaction({
          packet: this.packet,
          signatures,
          expectedKeys: this.expectedKeys,
          expectedThreshold: this.expectedThreshold,
          expectedKeyWeights: this.expectedKeyWeights,
          minimumSignatures: this.minimumSignatures
        })
      } catch (error) {
        this.verification = { ok: false, reason: error?.message || 'Could not verify those signatures.' }
      } finally {
        this.verifying = false
      }
    },
    async broadcast () {
      if (!this.packet || !this.verification?.ok) return
      this.broadcasting = true
      this.broadcastResult = null
      try {
        const signatures = extractSignatures(this.signedText)
        const transaction = {
          ...this.packet.transaction,
          signatures
        }
        let result
        try {
          result = await apiBroadcastTransaction(transaction)
        } catch (error) {
          // A duplicate-signature error can mean the transaction already
          // landed. Check the prepared id before reporting a hard failure.
          const expected = this.packet.txId
          if (expected) {
            const landed = await apiGetTransaction(expected).catch(() => null)
            if (landed) {
              this.broadcastResult = { state: 'ok', txId: expected, message: 'This transaction is already on chain.' }
              return
            }
          }
          throw error
        }
        const txId = String(result?.id || result?.tx_id || this.packet.txId || '')
        const onChain = txId ? await apiGetTransaction(txId).catch(() => null) : null
        const check = onChain ? verifyOperationInTransaction(this.operation, onChain) : null
        this.broadcastResult = {
          state: check && !check.match ? 'bad' : 'ok',
          txId,
          message: check && !check.match
            ? 'The transaction landed but does not contain the prepared operation. Review it now.'
            : 'Signed owner transaction broadcast' + (txId ? ' as ' + txId.slice(0, 12) + '…' : '') + '.'
        }
      } catch (error) {
        this.broadcastResult = {
          state: 'bad',
          txId: '',
          message: error?.message || 'The node did not accept the signed transaction.'
        }
      } finally {
        this.broadcasting = false
      }
    },
    copyPacket () {
      if (!this.packet) return
      copyToClipboard(JSON.stringify(this.packet, null, 2))
      this.$q.notify({ type: 'positive', message: 'Public signing packet copied.' })
    },
    downloadPacket () {
      if (!this.packet) return
      const payload = {
        ...this.packet,
        instructions: offlineSigningInstructions(this.packet)
      }
      const status = exportFile(this.packetFilename, JSON.stringify(payload, null, 2), 'application/json')
      if (status !== true) this.$q.notify({ type: 'negative', message: 'The browser could not download the packet.' })
    },
    downloadSigner () {
      const status = exportFile('offline-owner-sign.mjs', signerScript, 'text/plain')
      if (status !== true) {
        this.$q.notify({ type: 'negative', message: 'The browser could not download the signer script.' })
        return
      }
      this.$q.notify({
        type: 'positive',
        message: 'Signer script downloaded.',
        caption: 'Install Node 20+ and run npm install hive-tx on the offline machine.'
      })
    },
    copyCommand () {
      copyToClipboard(this.signerCommand)
      this.$q.notify({ type: 'positive', message: 'Run command copied.' })
    }
  }
}
</script>

<style scoped>
.offline-signer {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.offline-signer__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.offline-signer__copy,
.offline-signer__hint,
.offline-signer__note {
  margin: 0.5rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.offline-signer__empty {
  margin: 0.6rem 0 0;
  padding: 0.5rem 0.6rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.offline-signer__why {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  margin-top: 0.6rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.offline-signer__controls {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.6rem;
}

.offline-signer__ttl {
  width: 170px;
}

.offline-signer__error {
  margin: 0.5rem 0 0;
  padding: 0.45rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-negative) 6%, transparent);
  color: var(--c-negative-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.offline-signer__packet {
  margin-top: 0.7rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.offline-signer__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem 0.8rem;
}

.offline-signer__grid div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.offline-signer__grid span,
.offline-signer__digest span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.offline-signer__grid strong,
.offline-signer__grid code {
  overflow-wrap: anywhere;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.offline-signer__digest {
  margin-top: 0.5rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-shadow) 20%, transparent);
}

.offline-signer__digest code {
  display: block;
  margin-top: 0.15rem;
  overflow-wrap: anywhere;
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
}

.offline-signer__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.55rem;
}

.offline-signer__steps {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0.6rem 0 0;
  padding-left: 1.2rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.offline-signer__steps code {
  display: inline-block;
  margin-top: 0.1rem;
  padding: 0.1rem 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-shadow) 20%, transparent);
  color: var(--c-text-soft);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.offline-signer__paste {
  margin-top: 0.7rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.offline-signer__paste .recovery-owner__section-head h3 {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.offline-signer__verify {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  margin-top: 0.5rem;
  padding: 0.45rem 0.55rem;
  border-radius: var(--radius-sm);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.offline-signer__verify code {
  overflow-wrap: anywhere;
  font-size: var(--fs-2xs);
}

.offline-signer__verify--ok {
  border: 1px solid color-mix(in srgb, var(--c-positive) 32%, transparent);
  background: color-mix(in srgb, var(--c-positive) 5%, transparent);
  color: var(--c-text-muted);
}

.offline-signer__verify--bad {
  border: 1px solid color-mix(in srgb, var(--c-negative) 35%, transparent);
  background: color-mix(in srgb, var(--c-negative) 5%, transparent);
  color: var(--c-negative-soft);
}

.offline-signer__broadcast {
  margin-top: 0.5rem;
  padding: 0.45rem 0.55rem;
  border-radius: var(--radius-sm);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.offline-signer__broadcast a {
  margin-left: 0.35rem;
  color: var(--c-link);
  font-weight: 600;
}

.offline-signer__broadcast--ok {
  border: 1px solid color-mix(in srgb, var(--c-positive) 32%, transparent);
  background: color-mix(in srgb, var(--c-positive) 5%, transparent);
  color: var(--c-text-muted);
}

.offline-signer__broadcast--bad {
  border: 1px solid color-mix(in srgb, var(--c-negative) 35%, transparent);
  background: color-mix(in srgb, var(--c-negative) 5%, transparent);
  color: var(--c-negative-soft);
}

.offline-signer__note {
  padding-top: 0.5rem;
  border-top: 1px solid var(--border-subtle);
}

@media (max-width: 599px) {
  .offline-signer__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .offline-signer__ttl {
    width: 100%;
  }
}
</style>
