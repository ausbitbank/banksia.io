<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="$emit('update:modelValue', $event)">
    <q-card class="witness-key-dialog">
      <q-card-section class="witness-key-dialog__head">
        <div>
          <div class="witness-key-dialog__eyebrow">Witness signing</div>
          <h2 class="witness-key-dialog__title">Generate a fresh keypair</h2>
        </div>
        <q-btn flat dense round icon="close" aria-label="Close" @click="close" />
      </q-card-section>

      <q-card-section class="witness-key-dialog__body">
        <p class="witness-key-dialog__copy">
          This key is generated in this browser. The public half goes on chain with `witness_update`; the private half goes into your node’s signing configuration. Banksia never stores it.
        </p>

        <q-banner class="witness-key-dialog__warning" rounded>
          <template #avatar><q-icon name="warning" color="warning" aria-hidden="true" /></template>
          <strong>Treat the private key as a secret.</strong>
          <div>
            Anyone with it can sign blocks as this witness. Copy it once, store it offline, and remove it from any shared clipboard.
          </div>
        </q-banner>

        <div v-if="!pair" class="witness-key-dialog__empty">
          <q-btn no-caps unelevated color="primary" icon="enhanced_encryption" label="Generate keypair" :loading="loading" @click="generate" />
          <span>Uses the browser’s secure random generator through hive-tx.</span>
        </div>

        <template v-else>
          <div class="witness-key-dialog__result">
            <div class="witness-key-dialog__row">
              <span>Public signing key</span>
              <code>{{ pair.publicKey }}</code>
              <q-btn dense flat round icon="content_copy" aria-label="Copy public signing key" @click="copy(pair.publicKey, 'Public signing key')" />
            </div>
            <div class="witness-key-dialog__row witness-key-dialog__row--secret">
              <span>Private key (WIF)</span>
              <code v-if="reveal">{{ pair.privateKey }}</code>
              <code v-else>••••••••••••••••••••••••••••••••</code>
              <q-btn dense flat round :icon="reveal ? 'visibility_off' : 'visibility'" :aria-label="reveal ? 'Hide private key' : 'Reveal private key'" @click="reveal = !reveal" />
              <q-btn v-if="reveal" dense flat round icon="content_copy" aria-label="Copy private key" @click="copy(pair.privateKey, 'Private key')" />
            </div>
            <div class="witness-key-dialog__meta">
              <span>Generated {{ generatedLabel }}</span>
              <q-btn flat dense no-caps color="primary" icon="fact_check" label="Verify keypair" :loading="verifying" @click="verify" />
            </div>
            <p v-if="verifyMessage" class="witness-key-dialog__verify" :class="verifyOk ? 'witness-key-dialog__verify--ok' : 'witness-key-dialog__verify--bad'">
              {{ verifyMessage }}
            </p>
          </div>

          <ul v-if="warnings.length" class="witness-key-dialog__warnings">
            <li v-for="warning in warnings" :key="warning.id" :class="'witness-key-dialog__warning-row--' + warning.severity">
              <q-icon :name="warning.severity === 'critical' ? 'error' : 'warning'" size="15px" aria-hidden="true" />
              <span>{{ warning.message }}</span>
            </li>
          </ul>

          <q-checkbox v-model="confirmed" label="I saved the private key in a secure place" class="witness-key-dialog__confirm" />

          <div class="witness-key-dialog__actions">
            <q-btn no-caps outline color="primary" icon="download" label="Download key file" @click="download" />
            <q-btn no-caps outline color="primary" icon="refresh" label="Generate another" :loading="loading" @click="generate" />
            <q-btn no-caps unelevated color="primary" icon="check" label="Use public key" :disable="!confirmed" @click="useKey" />
          </div>

          <ol class="witness-key-dialog__steps">
            <li>Save the WIF securely.</li>
            <li>Configure the node with the new private key.</li>
            <li>Publish the public key with a witness update and verify signing resumes.</li>
            <li>Remove the old key from the node.</li>
          </ol>
        </template>

        <p v-if="error" class="witness-key-dialog__error" role="alert">{{ error }}</p>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { copyToClipboard, exportFile } from 'quasar'
import moment from 'src/utils/time'
import { createWitnessSigningKeypair, verifyKeypair, witnessSigningKeyWarnings } from 'src/services/keyTools'

export default {
  name: 'WitnessSigningKeyDialog',
  props: {
    modelValue: { type: Boolean, default: false },
    account: { type: Object, default: null },
    keyReferences: { type: Array, default: () => [] }
  },
  emits: ['update:modelValue', 'use'],
  data () {
    return {
      pair: null,
      loading: false,
      verifying: false,
      reveal: false,
      confirmed: false,
      verifyMessage: '',
      verifyOk: false,
      error: ''
    }
  },
  computed: {
    warnings () {
      if (!this.pair) return []
      return witnessSigningKeyWarnings({
        publicKey: this.pair.publicKey,
        account: this.account,
        keyReferences: this.keyReferences
      })
    },
    generatedLabel () {
      return this.pair?.createdAt ? moment.utc(this.pair.createdAt).fromNow() : ''
    }
  },
  watch: {
    modelValue (open) {
      if (open && !this.pair) this.generate()
    }
  },
  methods: {
    async generate () {
      this.loading = true
      this.error = ''
      this.verifyMessage = ''
      this.reveal = false
      this.confirmed = false
      try {
        this.pair = await createWitnessSigningKeypair()
      } catch (error) {
        this.error = error?.message || 'Could not generate a keypair.'
        this.pair = null
      } finally {
        this.loading = false
      }
    },
    async verify () {
      if (!this.pair) return
      this.verifying = true
      this.verifyMessage = ''
      try {
        const result = await verifyKeypair(this.pair.privateKey, this.pair.publicKey)
        this.verifyOk = result.valid
        this.verifyMessage = result.valid
          ? 'The private key matches the public key.'
          : 'The private key does not match the public key. Generate a new pair.'
      } catch (error) {
        this.verifyOk = false
        this.verifyMessage = error?.message || 'Could not verify the keypair.'
      } finally {
        this.verifying = false
      }
    },
    copy (value, label) {
      copyToClipboard(String(value || ''))
      this.$q.notify({
        type: label === 'Private key' ? 'warning' : 'positive',
        message: label + ' copied.',
        caption: label === 'Private key' ? 'Clear your clipboard after moving it to a safe place.' : ''
      })
    },
    download () {
      if (!this.pair) return
      const name = (this.account?.name || 'witness') + '-signing-key.txt'
      const body = [
        'Hive witness signing key',
        'Account: @' + (this.account?.name || ''),
        'Generated: ' + new Date(this.pair.createdAt).toISOString(),
        'Public key: ' + this.pair.publicKey,
        'Private key (WIF): ' + this.pair.privateKey,
        '',
        'Store this file offline. Anyone with the private key can sign blocks as this witness.'
      ].join('\n')
      const status = exportFile(name, body, 'text/plain')
      if (status !== true) this.error = 'The browser could not download the key file.'
    },
    useKey () {
      if (!this.confirmed || !this.pair) return
      this.$emit('use', this.pair.publicKey)
      this.close()
    },
    close () {
      this.pair = null
      this.reveal = false
      this.confirmed = false
      this.verifyMessage = ''
      this.error = ''
      this.$emit('update:modelValue', false)
    }
  }
}
</script>

<style scoped>
.witness-key-dialog {
  width: min(680px, 94vw);
  max-width: 680px;
  overflow: hidden;
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.witness-key-dialog__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.witness-key-dialog__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.witness-key-dialog__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.witness-key-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.witness-key-dialog__copy,
.witness-key-dialog__steps {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.witness-key-dialog__warning {
  border: 1px solid color-mix(in srgb, var(--c-warning) 30%, transparent);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.witness-key-dialog__warning strong {
  display: block;
  color: var(--c-text);
}

.witness-key-dialog__empty {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
  padding: 0.6rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-sm);
}

.witness-key-dialog__empty span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.witness-key-dialog__result {
  padding: 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.witness-key-dialog__row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
  padding: 0.25rem 0;
  border-top: 1px solid color-mix(in srgb, var(--c-text) 5%, transparent);
}

.witness-key-dialog__row:first-child {
  border-top: 0;
}

.witness-key-dialog__row > span {
  flex: none;
  width: 8.5rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.witness-key-dialog__row code {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  padding: 0.1rem 0.3rem;
  border: 1px solid color-mix(in srgb, var(--c-text) 8%, transparent);
  border-radius: 4px;
  background: color-mix(in srgb, var(--c-shadow) 22%, transparent);
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.witness-key-dialog__row--secret code {
  color: var(--c-negative-soft);
}

.witness-key-dialog__meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.witness-key-dialog__verify {
  margin: 0.25rem 0 0;
  font-size: var(--fs-2xs);
}

.witness-key-dialog__verify--ok { color: var(--c-positive); }
.witness-key-dialog__verify--bad { color: var(--c-negative-soft); }

.witness-key-dialog__warnings {
  margin: 0;
  padding: 0;
  list-style: none;
}

.witness-key-dialog__warnings li {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 0.35rem 0;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.witness-key-dialog__warning-row--critical { color: var(--c-negative-soft); }

.witness-key-dialog__confirm {
  font-size: var(--fs-xs);
}

.witness-key-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.witness-key-dialog__steps {
  padding-left: 1.1rem;
}

.witness-key-dialog__error {
  margin: 0;
  color: var(--c-negative-soft);
  font-size: var(--fs-2xs);
}
</style>
