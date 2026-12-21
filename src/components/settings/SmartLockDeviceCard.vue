<template>
  <div class="smartlock-device">
    <div class="smartlock-device__head">
      <div>
        <div class="home-eyebrow">{{ t('smartlock.eyebrow') }}</div>
        <h4 class="smartlock-device__title">{{ t('smartlock.title') }}</h4>
      </div>
      <q-badge v-if="summary" color="grey-7" :label="t('smartlock.stored', { count: summary.count })" />
    </div>

    <p class="smartlock-device__hint">
      {{ t('smartlock.hint') }}
    </p>

    <q-banner v-if="error" rounded class="smartlock-device__error" role="alert">
      {{ error }}
    </q-banner>

    <p v-else-if="loading" class="smartlock-device__hint">{{ t('smartlock.loading') }}</p>

    <template v-else-if="!summary?.count">
      <div class="smartlock-device__empty">
        <q-icon name="phonelink_lock" size="22px" aria-hidden="true" />
        <span>{{ t('smartlock.empty') }}</span>
      </div>
    </template>

    <ul v-else class="smartlock-device__list">
      <li v-for="row in summary.rows" :key="row.account" class="smartlock-device__row">
        <div class="smartlock-device__ident">
          <span class="smartlock-device__name">@{{ row.account }}</span>
          <span class="smartlock-device__session" :class="{ 'smartlock-device__session--open': row.unlocked }">
            <q-icon :name="row.unlocked ? 'lock_open' : 'lock'" size="12px" aria-hidden="true" />
            {{ sessionLabel(row) }}
          </span>
        </div>
        <div class="smartlock-device__perms">
          <q-badge v-for="label in row.permissionLabels" :key="label" color="grey-8" :label="label" />
          <span v-if="!row.permissionLabels.length" class="smartlock-device__muted">{{ t('smartlock.noPermissions') }}</span>
        </div>
        <div v-if="row.hasPasskeys" class="smartlock-device__passkeys">
          <div v-for="slot in row.passkeys" :key="slot.credentialId" class="smartlock-device__passkey">
            <q-icon name="key" size="12px" aria-hidden="true" />
            <span>{{ slot.label || t('smartlock.passkey.defaultLabel') }}</span>
            <q-btn
              flat
              dense
              round
              size="xs"
              icon="close"
              :aria-label="t('smartlock.passkey.remove', { label: slot.label || t('smartlock.passkey.defaultLabel'), account: row.account })"
              @click="removePasskey(row.account, slot)"
            />
          </div>
        </div>
        <div class="smartlock-device__actions">
          <q-btn
            v-if="row.hasPosting"
            flat
            dense
            no-caps
            size="sm"
            color="primary"
            icon="qr_code_2"
            :label="t('pairing.transfer')"
            :aria-label="t('pairing.transferAria', { account: row.account })"
            @click="openSmartlockTransfer(row.account)"
          />
          <q-btn
            v-if="passkeySupported"
            flat
            dense
            no-caps
            size="sm"
            color="primary"
            icon="key"
            :label="t('smartlock.passkey.add')"
            :aria-label="t('smartlock.passkey.addAria', { account: row.account })"
            @click="addPasskey(row.account)"
          />
          <q-btn
            flat
            dense
            no-caps
            size="sm"
            color="primary"
            icon="lock"
            :label="t('smartlock.lock')"
            :disable="!row.unlocked"
            :aria-label="t('smartlock.lockAria', { account: row.account })"
            @click="lock(row.account)"
          />
          <q-btn
            flat
            dense
            no-caps
            size="sm"
            color="negative"
            icon="delete_outline"
            :label="t('smartlock.remove')"
            :aria-label="t('smartlock.removeAria', { account: row.account })"
            @click="confirmRemove(row.account)"
          />
        </div>
      </li>
    </ul>

    <p v-if="summary?.hasAccounts" class="smartlock-device__hint">
      {{ t('smartlock.removeHint') }}
    </p>

    <div v-if="!loading && !error" class="smartlock-device__pairing-actions">
      <q-btn
        flat
        dense
        no-caps
        size="sm"
        color="primary"
        icon="qr_code_2"
        :label="t('pairing.receive')"
        :disable="!passkeySupported"
        @click="openSmartlockReceive"
      />
    </div>
    <p v-if="!passkeySupported" class="smartlock-device__hint">
      {{ t('pairing.requiresPasskey') }}
    </p>

    <DevicePairingDialog
      v-model="pairingOpen"
      :mode="pairingMode"
      :scope="'smartlock'"
      :context="pairingContext"
      :title="pairingTitle"
      :complete-target="completeSmartlockPairing"
      :source-payload="buildSmartlockPairingPayload"
    />
  </div>
</template>

<script>
import { t } from 'src/i18n'
import { isPasskeySupported } from 'src/services/passkeyPrf'
import { normalizePairingContext } from 'src/services/devicePairing'
import DevicePairingDialog from 'src/components/DevicePairingDialog.vue'

export default {
  name: 'SmartLockDeviceCard',
  components: { DevicePairingDialog },
  data () {
    return {
      summary: null,
      loading: false,
      passkeySupported: isPasskeySupported(),
      error: '',
      pairingOpen: false,
      pairingMode: 'target',
      pairingContext: {},
      pairingTitle: '',
      pairingTargetPassword: ''
    }
  },
  watch: {
    pairingOpen (open) {
      if (!open) {
        this.pairingTargetPassword = ''
        this.pairingContext = {}
      }
    }
  },
  mounted () {
    this.reload()
  },
  methods: {
    t (key, params) {
      return t(key, params)
    },
    pairingPasswordTitle (username) {
      return this.t('pairing.smartlockPasswordTitle', { username })
    },
    promptPairingUsername () {
      const suggested = String(this.$hiveStore?.user?.username || '').trim()
      return new Promise((resolve, reject) => {
        this.$q.dialog({
          title: this.t('pairing.smartlockReceiveTitle'),
          message: this.t('pairing.smartlockReceivePrompt'),
          prompt: { model: suggested, label: this.t('pairing.smartlockUsernameLabel') },
          cancel: true,
          persistent: true
        }).onOk(resolve).onCancel(() => reject(new Error('Cancelled by user.')))
      })
    },
    promptNewPairingPassword (username) {
      return new Promise((resolve, reject) => {
        this.$q.dialog({
          title: this.pairingPasswordTitle(username),
          message: this.t('pairing.smartlockNewPasswordMessage', { username }),
          prompt: {
            model: '',
            type: 'password',
            outlined: true,
            label: this.t('pairing.newPasswordLabel')
          },
          cancel: true,
          persistent: true
        }).onOk(resolve).onCancel(() => reject(new Error('Cancelled by user.')))
      })
    },
    async openSmartlockReceive () {
      if (!this.passkeySupported) {
        this.$q.notify({ type: 'warning', message: this.t('pairing.requiresPasskey') })
        return
      }
      try {
        const raw = await this.promptPairingUsername()
        const context = normalizePairingContext('smartlock', { username: raw })
        if (this.summary?.rows?.some(row => row.account === context.username)) {
          this.$q.notify({ type: 'warning', message: this.t('pairing.smartlockAccountExists', { username: context.username }) })
          return
        }
        const password = await this.promptNewPairingPassword(context.username)
        if (!password) throw new Error(this.t('smartlock.error.passwordRequired'))
        this.pairingTargetPassword = password
        this.pairingMode = 'target'
        this.pairingContext = context
        this.pairingTitle = this.t('pairing.smartlockReceiveTitle')
        this.pairingOpen = true
      } catch (error) {
        if (error?.message === 'Cancelled by user.') return
        this.$q.notify({ type: 'negative', message: error?.message || this.t('pairing.errorGeneric') })
      }
    },
    openSmartlockTransfer (account) {
      this.pairingMode = 'source'
      this.pairingContext = { username: account }
      this.pairingTitle = this.t('pairing.smartlockTransferTitle', { account })
      this.pairingOpen = true
    },
    async completeSmartlockPairing (payload) {
      const username = String(payload?.username || this.pairingContext?.username || '').trim()
      try {
        const smartlock = await this.loadSmartlock()
        const label = this.t('smartlock.passkey.defaultLabel') + ' 1'
        await smartlock.importAccountForTransfer(payload, this.pairingTargetPassword, { label })
        this.pairingTargetPassword = ''
        await this.reload()
        const message = this.t('pairing.smartlockReceived', { username })
        this.$q.notify({ type: 'positive', message })
        return message
      } catch (error) {
        throw error instanceof Error ? error : new Error(this.t('pairing.errorGeneric'))
      }
    },
    async buildSmartlockPairingPayload (request) {
      const username = String(request?.c?.username || '').trim()
      const password = await new Promise((resolve, reject) => {
        this.$q.dialog({
          title: this.pairingPasswordTitle(username),
          message: this.t('smartlock.passkey.passwordMessage', { account: username }),
          prompt: { model: '', type: 'password' },
          cancel: true,
          persistent: true
        }).onOk(resolve).onCancel(() => reject(new Error('Cancelled by user.')))
      })
      if (!password) throw new Error(this.t('smartlock.error.passwordRequired'))
      const smartlock = await this.loadSmartlock()
      return smartlock.exportAccountForTransfer(username, password)
    },
    sessionLabel (row) {
      if (!row?.unlocked) return this.t('smartlock.session.locked')
      const minutes = Number(row.idleMinutes)
      if (!Number.isFinite(minutes)) return this.t('smartlock.session.unlocked')
      if (minutes < 1) return this.t('smartlock.session.justNow')
      return this.t('smartlock.session.idle', { count: minutes })
    },
    async loadSmartlock () {
      const module = await import('components/smartlock/index.js')
      return module.default
    },
    async reload () {
      this.loading = true
      this.error = ''
      try {
        const smartlock = await this.loadSmartlock()
        this.summary = smartlock.deviceAccounts({
          timeoutMs: this.timeoutMs()
        })
      } catch (error) {
        this.error = error?.message || this.t('smartlock.error.read')
      } finally {
        this.loading = false
      }
    },
    timeoutMs () {
      const minutes = Number(this.$hiveStore?.user?.settings?.smartlockSessionMinutes)
      return (Number.isFinite(minutes) && minutes > 0 ? minutes : 15) * 60 * 1000
    },
    async lock (account) {
      try {
        const smartlock = await this.loadSmartlock()
        await smartlock.lockAccount(account)
        this.$q.notify({ type: 'info', message: this.t('smartlock.notify.locked', { account }) })
        await this.reload()
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || this.t('smartlock.error.lock') })
      }
    },
    promptPasskeyPassword (account, title) {
      return new Promise((resolve, reject) => {
        this.$q.dialog({
          title,
          message: this.t('smartlock.passkey.passwordMessage', { account }),
          prompt: { model: '', type: 'password' },
          cancel: true,
          persistent: true
        }).onOk(resolve).onCancel(() => reject(new Error('Cancelled by user.')))
      })
    },
    async addPasskey (account) {
      try {
        const password = await this.promptPasskeyPassword(account, this.t('smartlock.passkey.addTitle', { account }))
        if (!password) throw new Error(this.t('smartlock.error.passwordRequired'))
        const smartlock = await this.loadSmartlock()
        const label = this.t('smartlock.passkey.defaultLabel') + ' ' + (smartlock.listPasskeySlots(account).length + 1)
        await smartlock.enrollPasskey(account, password, { label })
        this.$q.notify({ type: 'positive', message: this.t('smartlock.passkey.added', { account }) })
        await this.reload()
      } catch (error) {
        if (error?.message === 'Cancelled by user.') return
        this.$q.notify({ type: 'negative', message: error?.message || this.t('smartlock.passkey.addFailed') })
      }
    },
    async removePasskey (account, slot) {
      try {
        const password = await this.promptPasskeyPassword(account, this.t('smartlock.passkey.removeTitle', { account }))
        if (!password) throw new Error(this.t('smartlock.error.passwordRequired'))
        const smartlock = await this.loadSmartlock()
        await smartlock.removePasskeySlot(account, slot.credentialId, password)
        this.$q.notify({ type: 'positive', message: this.t('smartlock.passkey.removed', { account }) })
        await this.reload()
      } catch (error) {
        if (error?.message === 'Cancelled by user.') return
        this.$q.notify({ type: 'negative', message: error?.message || this.t('smartlock.passkey.removeFailed') })
      }
    },
    confirmRemove (account) {
      this.$q.dialog({
        title: this.t('smartlock.dialog.title', { account }),
        message: this.t('smartlock.dialog.message'),
        cancel: true,
        persistent: true
      }).onOk(async () => {
        try {
          const smartlock = await this.loadSmartlock()
          await smartlock.removeAccount(account)
          this.$q.notify({ type: 'info', message: this.t('smartlock.notify.removed', { account }) })
          await this.reload()
        } catch (error) {
          this.$q.notify({ type: 'negative', message: error?.message || this.t('smartlock.error.remove') })
        }
      })
    }
  }
}
</script>

<style scoped>
.smartlock-device {
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
}

.smartlock-device__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.smartlock-device__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.smartlock-device__hint {
  margin: 0.45rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.smartlock-device__error {
  margin-top: 0.5rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 32%, transparent);
  background: color-mix(in srgb, var(--c-negative) 5%, transparent);
  color: var(--c-negative-soft);
  font-size: var(--fs-2xs);
}

 .smartlock-device__empty {
   display: flex;
   align-items: center;
   gap: 0.4rem;
   margin-top: 0.6rem;
   padding: 0.55rem 0.6rem;
   border: 1px dashed var(--border-subtle);
   border-radius: var(--radius-sm);
   color: var(--c-text-subtle);
   font-size: var(--fs-2xs);
 }

 .smartlock-device__pairing-actions {
   display: flex;
   flex-wrap: wrap;
   gap: 0.35rem;
   margin-top: 0.6rem;
 }

.smartlock-device__list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin: 0.6rem 0 0;
  padding: 0;
  list-style: none;
}

.smartlock-device__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.2rem 0.6rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.smartlock-device__ident {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  flex-wrap: wrap;
  min-width: 0;
}

.smartlock-device__name {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.smartlock-device__session {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.smartlock-device__session--open {
  color: var(--c-positive);
}

.smartlock-device__perms {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
  grid-column: 1;
}

.smartlock-device__muted {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.smartlock-device__passkeys {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
  grid-column: 1;
}

.smartlock-device__passkey {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  padding: 0.05rem 0.15rem 0.05rem 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill, 999px);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.smartlock-device__actions {
  grid-row: 1 / span 2;
  grid-column: 2;
  display: flex;
  align-items: center;
  gap: 0.15rem;
}

@media (max-width: 599px) {
  .smartlock-device__row {
    grid-template-columns: minmax(0, 1fr);
  }

  .smartlock-device__actions {
    grid-row: auto;
    grid-column: 1;
    justify-content: flex-end;
  }
}
</style>
