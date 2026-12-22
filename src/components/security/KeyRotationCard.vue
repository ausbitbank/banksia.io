<template>
  <q-card flat bordered class="security-card key-rotation-card">
    <q-card-section>
      <div class="security-card__head">
        <div>
          <div class="security-card__eyebrow">Guided authority preparation</div>
          <h3 class="security-card__title">Rotate an active, posting or memo key</h3>
        </div>
      </div>

      <p class="security-card__hint">
        Generates a fresh keypair in this browser, replaces one key in the chosen authority while preserving existing weights and thresholds, and queues the account_update for explicit active approval. Owner authority is never touched or included.
      </p>

      <div v-if="!account" class="security-card__empty">
        Load an account to prepare a key rotation.
      </div>

      <template v-else>
        <div class="key-rotation-card__grid">
          <q-select
            v-model="permission"
            dense
            outlined
            label="Permission"
            :options="permissionOptions"
            emit-value
            map-options
            :disable="busy"
            @update:model-value="resetPlan"
          />
          <q-select
            v-model="oldKey"
            dense
            outlined
            label="Current key to replace"
            :options="oldKeyOptions"
            emit-value
            map-options
            :disable="busy || !oldKeyOptions.length"
            @update:model-value="resetPlan"
          />
        </div>

        <q-btn
          unelevated
          no-caps
          color="primary"
          icon="autorenew"
          label="Generate replacement keypair"
          :loading="busy"
          :disable="!oldKey"
          @click="generate"
        />

        <template v-if="plan">
          <div class="key-rotation-card__summary q-mt-md">
            <q-badge color="warning" text-color="black" label="Owner untouched" />
            <q-badge color="info" label="Queued for explicit active approval" />
          </div>

          <q-banner dense rounded class="bg-orange-1 text-orange-10 q-mt-sm" role="alert">
            Save this new {{ plan.permission }} private key offline before broadcasting. It is shown once in memory and is not stored by Banksia. The old key stops being accepted for this permission once the update is live.
          </q-banner>

          <q-input
            :model-value="plan.publicKey"
            dense
            outlined
            readonly
            class="q-mt-sm"
            label="New public key"
          />
          <div class="key-rotation-card__secret q-mt-sm">
            <div class="key-rotation-card__secret-label">New private key (memory only)</div>
            <code>{{ plan.privateKey }}</code>
            <q-btn flat dense no-caps size="sm" icon="content_copy" label="Copy key" @click="copyPrivateKey" />
          </div>

          <div class="key-rotation-card__preflight q-mt-md">
            <div class="key-rotation-card__preflight-title">Authority preflight</div>
            <div>
              {{ plan.permission }} threshold: {{ plan.preflight.before.threshold }} / {{ plan.preflight.before.totalWeight }} weight
              → {{ plan.preflight.after.threshold }} / {{ plan.preflight.after.totalWeight }} weight
            </div>
            <div>
              Threshold met before: {{ plan.preflight.before.satisfied ? 'yes' : 'no' }} ·
              after: {{ plan.preflight.after.satisfied ? 'yes' : 'no' }}
            </div>
            <ul v-if="plan.preflight.warnings.length" class="key-rotation-card__list">
              <li v-for="row in plan.preflight.warnings" :key="row.code + row.message">{{ row.message }}</li>
            </ul>
          </div>

          <q-checkbox
            v-model="confirmed"
            dense
            class="q-mt-sm"
            :disable="busy || queued"
            label="I saved the new private key offline and understand the old key will stop signing once the update is live."
          />
          <div class="key-rotation-card__actions">
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="playlist_add"
              label="Queue rotation for active approval"
              :disable="!confirmed || busy || queued"
              @click="queueRotation"
            />
            <q-btn
              v-if="queued"
              flat
              dense
              no-caps
              color="primary"
              icon="verified"
              label="Check on-chain status"
              :loading="checking"
              @click="checkLive"
            />
            <q-btn flat dense no-caps color="negative" icon="delete_sweep" label="Clear new key from memory" @click="clearMemory" />
          </div>

          <div v-if="queued" class="key-rotation-card__status q-mt-sm" role="status">
            {{ live ? 'The new key is live on-chain.' : checked ? 'The rotation is not live on-chain yet. Approve and broadcast it from the signing queue first.' : 'Queued in the signing queue. Approve and broadcast it, then check on-chain status before importing the new key.' }}
          </div>

          <template v-if="live">
            <div class="key-rotation-card__import">
              <div class="key-rotation-card__preflight-title q-mt-md">Optional: import the live key</div>

              <div v-if="smartlockAvailable" class="q-mt-sm">
                <q-input
                  v-model="smartlockPassword"
                  dense
                  outlined
                  type="password"
                  autocomplete="off"
                   :label="'SmartLock password to replace the stored ' + plan.permission + ' key'"
                  :disable="importing"
                />
                <q-btn
                  unelevated
                  no-caps
                  color="secondary"
                  icon="lock"
                  label="Save new key in SmartLock"
                  :loading="importing"
                  :disable="!smartlockPassword"
                  @click="importToSmartLock"
                />
              </div>
              <p v-else class="security-card__hint">
                This account is not stored in SmartLock on this browser. Add it to SmartLock first if you want to import the rotated key there.
              </p>

              <q-expansion-item dense header-class="text-primary" label="Import into Hive Keychain" icon="key">
                <p class="security-card__hint">
                  Hive Keychain accepts an account's active, posting and memo keys together. The rotated key is filled in; enter the other role keys from your offline backup if you want to update Keychain. Nothing is stored by Banksia.
                </p>
                <q-input
                  v-model.trim="keychainKeys.active"
                  dense
                  outlined
                  type="password"
                  autocomplete="off"
                  label="Active private key"
                  :disable="importing || plan.permission === 'active'"
                />
                <q-input
                  v-model.trim="keychainKeys.posting"
                  dense
                  outlined
                  type="password"
                  autocomplete="off"
                  label="Posting private key"
                  :disable="importing || plan.permission === 'posting'"
                />
                <q-input
                  v-model.trim="keychainKeys.memo"
                  dense
                  outlined
                  type="password"
                  autocomplete="off"
                  label="Memo private key"
                  :disable="importing || plan.permission === 'memo'"
                />
                <q-btn
                  flat
                  no-caps
                  color="primary"
                  icon="vpn_key"
                  label="Import keys into Hive Keychain"
                  :loading="importing"
                  :disable="!keychainKeysComplete"
                  @click="importToKeychain"
                />
              </q-expansion-item>
            </div>
          </template>
        </template>
      </template>
    </q-card-section>
  </q-card>
</template>

<script>
import { keychainRotationKeys, planKeyRotation, rotationIsLive, rotationMatchesAccount } from 'src/services/security/keyRotation'
import { importKeysToKeychain } from 'src/services/keychainAccounts'

export default {
  name: 'KeyRotationCard',
  props: {
    account: { type: Object, default: null }
  },
  data () {
    return {
      permission: 'posting',
      oldKey: '',
      plan: null,
      busy: false,
      checking: false,
      importing: false,
      confirmed: false,
      queued: false,
      checked: false,
      live: false,
      smartlockAvailable: false,
      smartlockHasPasskey: false,
      smartlockPassword: '',
      keychainKeys: { active: '', posting: '', memo: '' }
    }
  },
  computed: {
    username () {
      return String(this.account?.name || '').trim()
    },
    signedIn () {
      const user = String(this.$hiveStore?.user?.username || '').trim()
      return Boolean(user && user === this.username)
    },
    permissionOptions () {
      return [
        { label: 'Posting', value: 'posting' },
        { label: 'Active', value: 'active' },
        { label: 'Memo', value: 'memo' }
      ]
    },
    oldKeyOptions () {
      if (!this.account) return []
      if (this.permission === 'memo') {
        return this.account.memo_key ? [{ label: this.account.memo_key, value: this.account.memo_key }] : []
      }
      const auth = this.account[this.permission]
      return (Array.isArray(auth?.key_auths) ? auth.key_auths : [])
        .map(row => String(row?.[0] || ''))
        .filter(Boolean)
        .map(key => ({ label: key, value: key }))
    },
    keychainKeysComplete () {
      const keys = this.keychainKeys
      return Boolean(keys.active && keys.posting && keys.memo)
    }
  },
  watch: {
    username () {
      this.resetPlan()
    },
    account: {
      handler () {
        if (!this.plan) this.initializeOldKey()
      },
      deep: false
    }
  },
  mounted () {
    this.initializeOldKey()
  },
  methods: {
    initializeOldKey () {
      const options = this.oldKeyOptions
      if (!options.some(row => row.value === this.oldKey)) {
        this.oldKey = options[0]?.value || ''
      }
    },
    resetPlan () {
      this.plan = null
      this.confirmed = false
      this.queued = false
      this.checked = false
      this.live = false
      this.smartlockAvailable = false
      this.smartlockHasPasskey = false
      this.smartlockPassword = ''
      this.keychainKeys = { active: '', posting: '', memo: '' }
      this.initializeOldKey()
    },
    async generate () {
      if (!this.account || this.busy) return
      if (!this.signedIn) {
        this.$q.notify({ type: 'negative', message: 'Sign in to @' + this.username + ' before preparing a key rotation.' })
        return
      }
      this.busy = true
      try {
        const plan = await planKeyRotation({
          account: this.account,
          permission: this.permission,
          oldKey: this.oldKey
        })
        if (plan.account !== this.username) throw new Error('The rotation plan does not match the loaded account.')
        this.plan = plan
        this.confirmed = false
        this.queued = false
        this.checked = false
        this.live = false
        this.keychainKeys = {
          active: plan.permission === 'active' ? plan.privateKey : '',
          posting: plan.permission === 'posting' ? plan.privateKey : '',
          memo: plan.permission === 'memo' ? plan.privateKey : ''
        }
        try {
          const smartlock = (await import('src/components/smartlock/index.js')).default
          const names = smartlock.allAccounts ? await smartlock.allAccounts() : []
          this.smartlockAvailable = names.includes(this.username)
          this.smartlockHasPasskey = this.smartlockAvailable && Boolean(smartlock.hasPasskey?.(this.username))
        } catch {
          this.smartlockAvailable = false
          this.smartlockHasPasskey = false
        }
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'The replacement keypair could not be prepared.' })
      } finally {
        this.busy = false
      }
    },
    copyPrivateKey () {
      if (!this.plan?.privateKey) return
      const done = () => this.$q.notify({ type: 'info', message: 'Copied the new private key. Store it offline and clear it from the clipboard.' })
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(this.plan.privateKey).then(done).catch(() => {
          this.$q.notify({ type: 'warning', message: 'Copy failed. Select and copy the key manually.' })
        })
      } else {
        this.$q.notify({ type: 'warning', message: 'Clipboard is unavailable. Select and copy the key manually.' })
      }
    },
    queueRotation () {
      if (!this.plan || this.queued) return
      if (this.plan.account !== this.username) {
        this.$q.notify({ type: 'negative', message: 'The rotation plan no longer matches the loaded account. Generate a fresh plan.' })
        return
      }
      if (!this.signedIn) {
        this.$q.notify({ type: 'negative', message: 'Sign in to @' + this.username + ' before queueing this key rotation.' })
        return
      }
      if (!this.confirmed) {
        this.$q.notify({ type: 'warning', message: 'Confirm that you saved the new private key offline first.' })
        return
      }
      const p = this.plan
      this.$q.dialog({
        title: 'Queue key rotation?',
        message: 'Queue ' + p.permission + ' key replacement for @' + this.username + '?\n\n' +
          'Threshold: ' + p.preflight.before.threshold + ' / ' + p.preflight.before.totalWeight + ' → ' +
          p.preflight.after.threshold + ' / ' + p.preflight.after.totalWeight + '.\n' +
          'The owner authority is not included. The update joins the signing queue and is not broadcast until you explicitly approve it.',
        ok: { label: 'Queue rotation', color: 'primary', unelevated: true },
        cancel: { label: 'Cancel', flat: true },
        persistent: true
      }).onOk(() => {
        if (!this.confirmed || !this.plan) return
        this.$hiveStore.addToQueue([this.username, 'active', this.plan.operation])
        this.queued = true
        this.$q.notify({
          type: 'positive',
          message: 'Key rotation queued for explicit active approval.',
          caption: 'Broadcast it from the signing queue, then verify the new key is live before importing it.'
        })
      })
    },
    async checkLive () {
      if (!this.plan || this.checking) return
      this.checking = true
      this.checked = true
      try {
        const rows = await this.$hive.api.getAccountsAsync([this.username])
        const chainAccount = rows?.[0] || null
        this.live = rotationIsLive(this.plan, chainAccount) && rotationMatchesAccount(this.plan, chainAccount)
        if (!this.live) {
          this.$q.notify({ type: 'warning', message: 'The rotation is not live on-chain yet. Do not import the new key until it is.' })
        }
      } catch (error) {
        this.live = false
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not load the current on-chain account.' })
      } finally {
        this.checking = false
      }
    },
    async importToSmartLock () {
      if (!this.plan || !this.live || this.importing) return
      if (!this.signedIn || this.plan.account !== this.username) return
      if (!this.smartlockPassword) return
      this.importing = true
      try {
        const smartlock = (await import('src/components/smartlock/index.js')).default
        await smartlock.updateAccountKey(this.username, this.smartlockPassword, this.plan.permission, this.plan.privateKey)
        this.smartlockPassword = ''
        this.$q.notify({ type: 'positive', message: 'Saved the rotated key in SmartLock. Unlock the account again with your SmartLock password.' })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'SmartLock could not update the stored key.' })
      } finally {
        this.importing = false
      }
    },
    async importToKeychain () {
      if (!this.plan || !this.live || this.importing) return
      if (!this.signedIn || this.plan.account !== this.username) return
      this.importing = true
      try {
        const keys = keychainRotationKeys(this.plan, this.keychainKeys)
        const result = await importKeysToKeychain({
          username: this.username,
          ...keys
        })
        this.$q.notify({ type: result.success ? 'positive' : 'negative', message: result.message })
        if (result.success) this.keychainKeys = { active: '', posting: '', memo: '' }
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Hive Keychain import failed.' })
      } finally {
        this.importing = false
      }
    },
    clearMemory () {
      this.plan = null
      this.confirmed = false
      this.checked = false
      this.live = false
      this.smartlockPassword = ''
      this.keychainKeys = { active: '', posting: '', memo: '' }
      this.initializeOldKey()
      this.$q.notify({ type: 'info', message: 'Cleared the generated private key from this page.' })
    }
  }
}
</script>

<style scoped>
.key-rotation-card__grid {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  margin-bottom: 12px;
}
.key-rotation-card__summary,
.key-rotation-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.key-rotation-card__secret {
  padding: 10px 12px;
  border: 1px solid var(--c-warning);
  border-radius: 8px;
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  overflow-wrap: anywhere;
}
.key-rotation-card__secret-label,
.key-rotation-card__preflight-title {
  font-weight: 600;
  margin-bottom: 4px;
}
.key-rotation-card__secret code {
  display: block;
  margin-bottom: 6px;
  white-space: pre-wrap;
}
.key-rotation-card__list {
  margin: 6px 0 0;
  padding-left: 18px;
}
.key-rotation-card__status {
  font-size: 0.9rem;
}
.key-rotation-card__import {
  padding-top: 8px;
  border-top: 1px solid var(--c-border);
}
</style>
