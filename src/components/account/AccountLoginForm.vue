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
        <q-btn flat no-caps class="login-method__btn" label="SmartLock (this browser)" icon="lock" :disable="keychainBusy" @click="openSmartlock">
          <q-tooltip>Encrypt your posting key in this browser and sign in without an extension.</q-tooltip>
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
export default {
  name: 'AccountLoginForm',
  props: {
    initialUsername: { type: String, default: '' },
    showCancel: { type: Boolean, default: false },
    switchHint: { type: String, default: '' },
    keychainBusy: { type: Boolean, default: false }
  },
  emits: ['login', 'open-smartlock', 'cancel'],
  data () {
    return {
      username: this.initialUsername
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
    openSmartlock () {
      const username = String(this.username || '').trim().replace(/^@/, '').toLowerCase()
      this.$emit('open-smartlock', { username })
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

</style>
