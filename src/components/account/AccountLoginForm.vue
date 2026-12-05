<template>
  <div class="account-login">
    <div v-if="showCancel" class="account-login__head">
      <span class="account-login__title">Add another account</span>
      <q-btn flat dense round icon="close" aria-label="Cancel adding an account" @click="$emit('cancel')" />
    </div>

    <div v-if="switchHint" class="account-login__switch" role="status">
      <q-icon name="swap_horiz" size="15px" aria-hidden="true" />
      <span>{{ switchHint }}</span>
    </div>

    <q-item class="account-login__username login-username">
      <q-input
        :model-value="username"
        label="Username"
        filled
        dense
        maxlength="16"
        autocapitalize="none"
        autocorrect="off"
        spellcheck="false"
        class="login-username__input"
        @update:model-value="setUsername"
      />
    </q-item>

    <template v-if="hasUsername">
      <q-item dense class="login-method">
        <q-btn flat no-caps class="login-method__btn" label="Hive Keychain" icon="img:/statics/hive-keychain.svg" :loading="keychainBusy" :disable="keychainBusy" @click="login('keychain')" />
      </q-item>
      <q-item dense class="login-method">
        <q-btn flat no-caps class="login-method__btn" label="SmartLock (this browser)" icon="lock" :disable="keychainBusy">
          <q-popup-proxy>
            <q-card class="q-pa-lg rounded-borders login-smartlock-card">
              <div class="login-smartlock-card__title">Import keys into SmartLock</div>
              <p class="login-smartlock-card__hint">
                Keys are encrypted locally with your unlock password. The posting key stays in memory while unlocked; the active key asks for the password each time it is used.
              </p>
              <div class="login-key-guide">
                <div class="login-key-guide__title">Which key do you need?</div>
                <div class="login-key-guide__row">
                  <q-icon name="lock" color="green" size="16px" aria-hidden="true" />
                  <span><strong>Posting key</strong> — votes, comments, follows and notification read markers. It cannot move funds.</span>
                </div>
                <div class="login-key-guide__row">
                  <q-icon name="lock" color="orange" size="16px" aria-hidden="true" />
                  <span><strong>Active key</strong> — transfers, power, savings, market orders and witness/authority changes.</span>
                </div>
                <div class="login-key-guide__row">
                  <q-icon name="key" color="primary" size="16px" aria-hidden="true" />
                  <span><strong>Keychain</strong> keeps keys in the browser extension and asks for approval on each action.</span>
                </div>
                <div class="login-key-guide__row">
                  <q-icon name="smartphone" color="primary" size="16px" aria-hidden="true" />
                  <span><strong>HiveAuth</strong> keeps keys in your phone wallet and asks you to approve each action there.</span>
                </div>
              </div>
              <q-input v-model="username" label="Username" />
              <q-input v-model="postkey" label="Posting key (required)" filled type="password" :rules="[val => !!val || 'Field is required']" />
              <q-input v-model="activekey" label="Active key (optional)" filled type="password" />
              <q-input v-model="memokey" label="Memo key (optional)" filled type="password" />
              <q-input v-model="password" label="Unlock password (8+ characters)" filled type="password" :rules="[val => !!val && val.length >= 8 || 'At least 8 characters']" />
              <div class="login-timeout">
                <q-icon name="lock_clock" size="15px" aria-hidden="true" />
                SmartLock auto-locks after {{ smartlockTimeout }} minutes idle. Change this in Settings.
              </div>
              <q-btn flat glossy dense no-caps label="Save and log in" icon="save" color="primary" :loading="importing" @click="smartLockImportAccount" />
            </q-card>
          </q-popup-proxy>
        </q-btn>
      </q-item>
      <q-item dense class="login-method">
        <q-btn flat no-caps class="login-method__btn" label="HiveAuth" icon="smartphone" :disable="keychainBusy" @click="login('hiveauth')">
          <q-tooltip>Approve in Hive Keychain Mobile. Keys stay on your phone.</q-tooltip>
        </q-btn>
      </q-item>
    </template>

    <p class="account-login__hint">
      Accounts you sign in to stay on this device for one-click switching. Keys stay with the method you choose.
    </p>
  </div>
</template>

<script>
// SmartLock pulls in the legacy SJCL compatibility path and the signing stack.
// Keep it out of the login form until the reader actually imports a key.
let smartlockPromise = null
function loadSmartlock () {
  return (smartlockPromise ||= import('components/smartlock/index.js').then(module => module.default))
}

export default {
  name: 'AccountLoginForm',
  props: {
    initialUsername: { type: String, default: '' },
    showCancel: { type: Boolean, default: false },
    smartlockTimeout: { type: Number, default: 15 },
    switchHint: { type: String, default: '' },
    keychainBusy: { type: Boolean, default: false }
  },
  emits: ['login', 'imported', 'cancel'],
  data () {
    return {
      username: this.initialUsername,
      postkey: '',
      activekey: '',
      memokey: '',
      password: '',
      importing: false
    }
  },
  computed: {
    hasUsername () {
      return String(this.username || '').trim() !== ''
    }
  },
  watch: {
    initialUsername (value) {
      if (value !== this.username) this.username = value || ''
    }
  },
  methods: {
    setUsername (value) {
      this.username = String(value || '').trim().replace(/^@/, '')
    },
    login (method) {
      const username = String(this.username || '').trim().replace(/^@/, '').toLowerCase()
      if (!username) return
      this.$emit('login', { username, method })
    },
    async smartLockImportAccount () {
      if (this.importing) return
      const username = String(this.username || '').trim().replace(/^@/, '').toLowerCase()
      this.importing = true
      try {
        const smartlock = await loadSmartlock()
        await smartlock.importAccount(username, this.password, this.postkey, this.activekey, this.memokey)
        this.$emit('imported', username)
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not import the SmartLock account' })
      } finally {
        // Do not leave plaintext WIFs or the unlock password in reactive state.
        this.password = ''
        this.postkey = ''
        this.activekey = ''
        this.memokey = ''
        this.importing = false
      }
    }
  }
}
</script>

<style scoped>
.account-login {
  padding-bottom: 0.2rem;
}

.account-login__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.65rem 0.9rem 0.35rem;
}

.account-login__title {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.account-login__switch {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0.45rem 0.6rem 0.1rem;
  padding: 0.4rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 30%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.account-login__username {
  justify-content: center;
}

.login-username__input {
  width: 220px;
  max-width: 100%;
}

.login-method {
  justify-content: center;
}

.login-method__btn {
  width: 100%;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.login-method__btn:hover {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.account-login__hint {
  margin: 0.35rem 0.9rem 0.5rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
  text-align: center;
}

.login-key-guide {
  margin: 0 0 0.6rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  text-align: left;
}

.login-key-guide__title {
  margin-bottom: 0.35rem;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.login-key-guide__row {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.login-key-guide__row + .login-key-guide__row {
  margin-top: 0.28rem;
}

.login-key-guide__row strong {
  color: var(--c-text-soft);
  font-weight: 600;
}

.login-smartlock-card {
  width: 360px;
  max-width: 92vw;
  max-height: min(84vh, 620px);
  overflow-y: auto;
}

.login-smartlock-card__title {
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  text-align: center;
}

.login-smartlock-card__hint {
  margin: 0.35rem 0 0.6rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
  text-align: center;
}

.login-timeout {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  margin: 0.5rem 0 0.6rem;
  padding: 0 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
  text-align: center;
}

@media (max-width: 599px) {
  .login-key-guide {
    margin: 0 0 0.5rem;
  }
}
</style>
