<template>
  <q-card flat bordered class="security-card key-rotation-card">
    <q-card-section>
      <div class="security-card__head">
        <div>
          <div class="security-card__eyebrow">{{ $t('keyRotationCard.eyebrow') }}</div>
          <h3 class="security-card__title">{{ $t('keyRotationCard.title') }}</h3>
        </div>
      </div>

      <p class="security-card__hint">
        {{ $t('keyRotationCard.hint') }}
      </p>

      <div v-if="!account" class="security-card__empty">
        {{ $t('keyRotationCard.empty') }}
      </div>

      <template v-else>
        <div class="key-rotation-card__grid">
          <q-select
            v-model="permission"
            dense
            outlined
            :label="$t('keyRotationCard.permissionLabel')"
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
            :label="$t('keyRotationCard.oldKeyLabel')"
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
          :label="$t('keyRotationCard.generate')"
          :loading="busy"
          :disable="!oldKey"
          @click="generate"
        />

        <template v-if="plan">
          <div class="key-rotation-card__summary q-mt-md">
            <q-badge color="warning" text-color="black" :label="$t('keyRotationCard.ownerUntouched')" />
            <q-badge color="info" :label="$t('keyRotationCard.queuedBadge')" />
          </div>

          <q-banner dense rounded class="bg-orange-1 text-orange-10 q-mt-sm" role="alert">
            {{ $t('keyRotationCard.saveBanner', { permission: plan.permission }) }}
          </q-banner>

          <q-input
            :model-value="plan.publicKey"
            dense
            outlined
            readonly
            class="q-mt-sm"
            :label="$t('keyRotationCard.newPublicKey')"
          />
          <div class="key-rotation-card__secret q-mt-sm">
            <div class="key-rotation-card__secret-label">{{ $t('keyRotationCard.newPrivateKey') }}</div>
            <code>{{ plan.privateKey }}</code>
            <q-btn flat dense no-caps size="sm" icon="content_copy" :label="$t('keyRotationCard.copyKey')" @click="copyPrivateKey" />
          </div>

          <div class="key-rotation-card__preflight q-mt-md">
            <div class="key-rotation-card__preflight-title">{{ $t('keyRotationCard.preflightTitle') }}</div>
            <div>
              {{ $t('keyRotationCard.thresholdLine', {
                permission: plan.permission,
                beforeThreshold: plan.preflight.before.threshold,
                beforeWeight: plan.preflight.before.totalWeight,
                afterThreshold: plan.preflight.after.threshold,
                afterWeight: plan.preflight.after.totalWeight
              }) }}
            </div>
            <div>
              {{ $t('keyRotationCard.thresholdMet', {
                before: plan.preflight.before.satisfied ? $t('keyRotationCard.yes') : $t('keyRotationCard.no'),
                after: plan.preflight.after.satisfied ? $t('keyRotationCard.yes') : $t('keyRotationCard.no')
              }) }}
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
            :label="$t('keyRotationCard.confirmLabel')"
          />
          <div class="key-rotation-card__actions">
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="playlist_add"
              :label="$t('keyRotationCard.queueRotation')"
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
              :label="$t('keyRotationCard.checkStatus')"
              :loading="checking"
              @click="checkLive"
            />
            <q-btn flat dense no-caps color="negative" icon="delete_sweep" :label="$t('keyRotationCard.clearMemory')" @click="clearMemory" />
          </div>

          <div v-if="queued" class="key-rotation-card__status q-mt-sm" role="status">
            {{ $t(live ? 'keyRotationCard.statusLive' : checked ? 'keyRotationCard.statusNotLive' : 'keyRotationCard.statusQueued') }}
          </div>

          <template v-if="live">
            <div class="key-rotation-card__import">
              <div class="key-rotation-card__preflight-title q-mt-md">{{ $t('keyRotationCard.optionalImport') }}</div>

              <div v-if="smartlockAvailable" class="q-mt-sm">
                <q-input
                  v-model="smartlockPassword"
                  dense
                  outlined
                  type="password"
                  autocomplete="off"
                   :label="$t('keyRotationCard.smartlockPasswordLabel', { permission: plan.permission })"
                  :disable="importing"
                />
                <q-btn
                  unelevated
                  no-caps
                  color="secondary"
                  icon="lock"
                  :label="$t('keyRotationCard.saveSmartlock')"
                  :loading="importing"
                  :disable="!smartlockPassword"
                  @click="importToSmartLock"
                />
              </div>
              <p v-else class="security-card__hint">
                {{ $t('keyRotationCard.notInSmartlock') }}
              </p>

              <q-expansion-item dense header-class="text-primary" :label="$t('keyRotationCard.importKeychain')" icon="key">
                <p class="security-card__hint">
                  {{ $t('keyRotationCard.keychainHint') }}
                </p>
                <q-input
                  v-model.trim="keychainKeys.active"
                  dense
                  outlined
                  type="password"
                  autocomplete="off"
                  :label="$t('keyRotationCard.activePrivateKey')"
                  :disable="importing || plan.permission === 'active'"
                />
                <q-input
                  v-model.trim="keychainKeys.posting"
                  dense
                  outlined
                  type="password"
                  autocomplete="off"
                  :label="$t('keyRotationCard.postingPrivateKey')"
                  :disable="importing || plan.permission === 'posting'"
                />
                <q-input
                  v-model.trim="keychainKeys.memo"
                  dense
                  outlined
                  type="password"
                  autocomplete="off"
                  :label="$t('keyRotationCard.memoPrivateKey')"
                  :disable="importing || plan.permission === 'memo'"
                />
                <q-btn
                  flat
                  no-caps
                  color="primary"
                  icon="vpn_key"
                  :label="$t('keyRotationCard.importKeys')"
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
import { t } from 'src/i18n'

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
        { label: t('keyRotationCard.permissionPosting'), value: 'posting' },
        { label: t('keyRotationCard.permissionActive'), value: 'active' },
        { label: t('keyRotationCard.permissionMemo'), value: 'memo' }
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
        this.$q.notify({ type: 'negative', message: t('keyRotationCard.signInPrepare', { username: this.username }) })
        return
      }
      this.busy = true
      try {
        const plan = await planKeyRotation({
          account: this.account,
          permission: this.permission,
          oldKey: this.oldKey
        })
        if (plan.account !== this.username) throw new Error(t('keyRotationCard.planMismatch'))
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
        this.$q.notify({ type: 'negative', message: error?.message || t('keyRotationCard.prepareFailed') })
      } finally {
        this.busy = false
      }
    },
    copyPrivateKey () {
      if (!this.plan?.privateKey) return
      const done = () => this.$q.notify({ type: 'info', message: t('keyRotationCard.copiedKey') })
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(this.plan.privateKey).then(done).catch(() => {
          this.$q.notify({ type: 'warning', message: t('keyRotationCard.copyFailed') })
        })
      } else {
        this.$q.notify({ type: 'warning', message: t('keyRotationCard.clipboardUnavailable') })
      }
    },
    queueRotation () {
      if (!this.plan || this.queued) return
      if (this.plan.account !== this.username) {
        this.$q.notify({ type: 'negative', message: t('keyRotationCard.planStale') })
        return
      }
      if (!this.signedIn) {
        this.$q.notify({ type: 'negative', message: t('keyRotationCard.signInQueue', { username: this.username }) })
        return
      }
      if (!this.confirmed) {
        this.$q.notify({ type: 'warning', message: t('keyRotationCard.confirmFirst') })
        return
      }
      const p = this.plan
      this.$q.dialog({
        title: t('keyRotationCard.dialogTitle'),
        message: t('keyRotationCard.dialogMessage', {
          permission: p.permission,
          username: this.username,
          beforeThreshold: p.preflight.before.threshold,
          beforeWeight: p.preflight.before.totalWeight,
          afterThreshold: p.preflight.after.threshold,
          afterWeight: p.preflight.after.totalWeight
        }),
        ok: { label: t('keyRotationCard.queueRotationOk'), color: 'primary', unelevated: true },
        cancel: { label: t('common.cancel'), flat: true },
        persistent: true
      }).onOk(() => {
        if (!this.confirmed || !this.plan) return
        this.$hiveStore.addToQueue([this.username, 'active', this.plan.operation])
        this.queued = true
        this.$q.notify({
          type: 'positive',
          message: t('keyRotationCard.queued'),
          caption: t('keyRotationCard.queuedCaption')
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
          this.$q.notify({ type: 'warning', message: t('keyRotationCard.notLive') })
        }
      } catch (error) {
        this.live = false
        this.$q.notify({ type: 'negative', message: error?.message || t('keyRotationCard.loadAccountFailed') })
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
        this.$q.notify({ type: 'positive', message: t('keyRotationCard.smartlockSaved') })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || t('keyRotationCard.smartlockFailed') })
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
        this.$q.notify({ type: 'negative', message: error?.message || t('keyRotationCard.keychainFailed') })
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
      this.$q.notify({ type: 'info', message: t('keyRotationCard.cleared') })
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
