<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="onVisibility"
    @show="onShow"
    @before-hide="onBeforeHide"
  >
    <q-card class="smartlock-setup" role="dialog" aria-labelledby="smartlock-setup-title" aria-describedby="smartlock-setup-copy">
      <q-card-section class="smartlock-setup__head">
        <div class="smartlock-setup__heading">
          <span class="smartlock-setup__mark">
            <q-icon name="lock" size="20px" aria-hidden="true" />
          </span>
          <div class="smartlock-setup__ident">
            <h2 id="smartlock-setup-title" class="smartlock-setup__title">{{ $t('smartLockImportDialog.title') }}</h2>
            <p id="smartlock-setup-copy" class="smartlock-setup__subtitle">
              {{ $t('smartLockImportDialog.subtitle') }}
            </p>
          </div>
        </div>
        <q-btn flat dense round icon="close" :aria-label="$t('smartLockImportDialog.closeAria')" @click="close" />
      </q-card-section>

      <q-form ref="form" greedy class="smartlock-setup__form" @submit.prevent="submit">
        <q-card-section class="smartlock-setup__body">
          <q-banner v-if="error" class="smartlock-error" rounded role="alert">
            <template #avatar><q-icon name="error" aria-hidden="true" /></template>
            <div class="smartlock-error__copy">{{ error }}</div>
          </q-banner>

          <div class="smartlock-fields">
            <q-input
              ref="usernameInput"
              v-model="username"
              :label="$t('smartLockImportDialog.usernameLabel')"
              class="smartlock-username-field"
              outlined
              dense
              maxlength="16"
              autocomplete="off"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              prefix="@"
              :rules="[value => validateAccountName(normalise(value)) || true]"
              @update:model-value="setUsername"
            />

            <q-input
              ref="postingInput"
              v-model="postingKey"
              :label="$t('smartLockImportDialog.postingKeyLabel')"
              outlined
              dense
              :type="showPosting ? 'text' : 'password'"
              autocomplete="off"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              :hint="$t('smartLockImportDialog.postingKeyHint')"
              :rules="[value => String(value || '').trim() !== '' || $t('smartLockImportDialog.postingKeyRequired')]"
            >
              <template #append>
                <q-btn
                  flat
                  dense
                  round
                  :icon="showPosting ? 'visibility_off' : 'visibility'"
                  :aria-label="showPosting ? $t('smartLockImportDialog.hidePostingKey') : $t('smartLockImportDialog.showPostingKey')"
                  @click="showPosting = !showPosting"
                />
              </template>
            </q-input>

            <q-expansion-item
              class="smartlock-optional"
              dense
              icon="add_circle_outline"
              :label="$t('smartLockImportDialog.optionalLabel')"
              :caption="$t('smartLockImportDialog.optionalCaption')"
            >
              <div class="smartlock-optional__body">
                <q-input
                  v-model="activeKey"
                  :label="$t('smartLockImportDialog.activeKeyLabel')"
                  outlined
                  dense
                  :type="showActive ? 'text' : 'password'"
                  autocomplete="off"
                  autocapitalize="none"
                  autocorrect="off"
                  spellcheck="false"
                  :hint="$t('smartLockImportDialog.activeKeyHint')"
                >
                  <template #append>
                    <q-btn
                      flat
                      dense
                      round
                      :icon="showActive ? 'visibility_off' : 'visibility'"
                      :aria-label="showActive ? $t('smartLockImportDialog.hideActiveKey') : $t('smartLockImportDialog.showActiveKey')"
                      @click="showActive = !showActive"
                    />
                  </template>
                </q-input>

                <q-input
                  v-model="memoKey"
                  :label="$t('smartLockImportDialog.memoKeyLabel')"
                  outlined
                  dense
                  :type="showMemo ? 'text' : 'password'"
                  autocomplete="off"
                  autocapitalize="none"
                  autocorrect="off"
                  spellcheck="false"
                  :hint="$t('smartLockImportDialog.memoKeyHint')"
                >
                  <template #append>
                    <q-btn
                      flat
                      dense
                      round
                      :icon="showMemo ? 'visibility_off' : 'visibility'"
                      :aria-label="showMemo ? $t('smartLockImportDialog.hideMemoKey') : $t('smartLockImportDialog.showMemoKey')"
                      @click="showMemo = !showMemo"
                    />
                  </template>
                </q-input>
              </div>
            </q-expansion-item>

            <q-input
              v-model="password"
              :label="$t('smartLockImportDialog.passwordLabel')"
              outlined
              dense
              :type="showPassword ? 'text' : 'password'"
              autocomplete="new-password"
              :hint="$t('smartLockImportDialog.passwordHint')"
              :rules="[value => String(value || '').length >= 8 || $t('smartLockImportDialog.passwordTooShort')]"
            >
              <template #append>
                <q-btn
                  flat
                  dense
                  round
                  :icon="showPassword ? 'visibility_off' : 'visibility'"
                  :aria-label="showPassword ? $t('smartLockImportDialog.hidePassword') : $t('smartLockImportDialog.showPassword')"
                  @click="showPassword = !showPassword"
                />
              </template>
            </q-input>

            <q-input
              v-model="confirmPassword"
              :label="$t('smartLockImportDialog.confirmPasswordLabel')"
              outlined
              dense
              type="password"
              autocomplete="new-password"
              :rules="[value => value === password || $t('smartLockImportDialog.passwordMismatch')]"
            />

            <div class="smartlock-timeout">
              <q-icon name="lock_clock" size="15px" aria-hidden="true" />
              <span>{{ $t('smartLockImportDialog.timeoutNote', { minutes: smartlockTimeout }) }}</span>
            </div>
          </div>
        </q-card-section>

        <q-separator />

        <q-card-actions class="smartlock-setup__actions">
          <q-btn flat no-caps :label="$t('common.cancel')" @click="close" />
          <q-btn
            unelevated
            no-caps
            color="primary"
            type="submit"
            icon="lock"
            :label="$t('smartLockImportDialog.submit')"
            :loading="submitting"
            :disable="submitting"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script>
import { t } from 'src/i18n'
import { validateAccountName } from 'src/services/hive/hiveNames'

// SmartLock pulls in the legacy SJCL compatibility path and the signing stack.
// Load it only once the reader commits to encrypting a key.
let smartlockPromise = null
function loadSmartlock () {
  return (smartlockPromise ||= import('components/smartlock/index.js').then(module => module.default))
}

export default {
  name: 'SmartLockImportDialog',
  props: {
    modelValue: { type: Boolean, default: false },
    initialUsername: { type: String, default: '' },
    smartlockTimeout: { type: Number, default: 15 }
  },
  emits: ['update:modelValue', 'imported', 'dismissed'],
  data () {
    return {
      username: '',
      postingKey: '',
      activeKey: '',
      memoKey: '',
      password: '',
      confirmPassword: '',
      showPosting: false,
      showActive: false,
      showMemo: false,
      showPassword: false,
      submitting: false,
      completed: false,
      error: ''
    }
  },
  watch: {
    initialUsername (value) {
      if (!this.username) this.username = value || ''
    },
    modelValue (value) {
      if (value) this.username = this.username || this.initialUsername
    }
  },
  methods: {
    validateAccountName,
    normalise (value) {
      return String(value || '').trim().replace(/^@/, '').toLowerCase()
    },
    setUsername (value) {
      this.username = this.normalise(value)
    },
    onVisibility (value) {
      this.$emit('update:modelValue', value)
    },
    onShow () {
      const target = this.username ? this.$refs.postingInput : this.$refs.usernameInput
      this.$nextTick(() => target?.focus?.())
    },
    onBeforeHide () {
      const wasCompleted = this.completed
      this.completed = false
      this.resetSensitive()
      if (!wasCompleted) this.$emit('dismissed')
    },
    clearSecrets () {
      this.postingKey = ''
      this.activeKey = ''
      this.memoKey = ''
      this.password = ''
      this.confirmPassword = ''
      this.showPosting = false
      this.showActive = false
      this.showMemo = false
      this.showPassword = false
    },
    resetSensitive () {
      this.clearSecrets()
      this.error = ''
    },
    close () {
      this.$emit('update:modelValue', false)
    },
    async submit () {
      if (this.submitting) return
      const username = this.normalise(this.username)
      this.username = username
      this.submitting = true
      this.error = ''
      try {
        const smartlock = await loadSmartlock()
        const saved = await smartlock.importAccount(
          username,
          this.password,
          this.postingKey.trim(),
          this.activeKey.trim(),
          this.memoKey.trim()
        )
        if (saved === false) {
          throw new Error(t('smartLockImportDialog.localStorageError'))
        }
        this.completed = true
        this.$emit('imported', username)
        this.close()
      } catch (error) {
        this.error = error?.message || t('smartLockImportDialog.importError')
      } finally {
        // Never leave plaintext WIFs or the unlock password in reactive state.
        // Keep the error banner visible, but clear the now-stale "required"
        // field errors so they do not contradict the real import error.
        this.clearSecrets()
        this.$refs.form?.resetValidation()
        this.submitting = false
      }
    }
  }
}
</script>

<style scoped>
.smartlock-setup {
  display: flex;
  flex-direction: column;
  width: 460px;
  max-width: 94vw;
  max-height: min(88vh, 760px);
  overflow: hidden;
  background: var(--c-card);
}

.smartlock-setup__form {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

.smartlock-setup__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-3) var(--space-3) var(--space-4);
}

.smartlock-setup__heading {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  min-width: 0;
}

.smartlock-setup__mark {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: var(--radius-md);
  color: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 14%, transparent);
}

.smartlock-setup__ident {
  min-width: 0;
}

.smartlock-setup__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.3;
}

.smartlock-setup__subtitle {
  margin: 0.15rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.smartlock-setup__body {
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-3) var(--space-4) var(--space-3);
}

.smartlock-error {
  margin-bottom: var(--space-3);
  border: 1px solid color-mix(in srgb, var(--c-negative) 35%, transparent);
  background: color-mix(in srgb, var(--c-negative) 12%, transparent);
  color: var(--c-text);
  font-size: var(--fs-xs);
}

.smartlock-error :deep(.q-banner__avatar) {
  color: var(--c-negative);
}

.smartlock-error__copy {
  color: var(--c-text-subtle);
  line-height: 1.45;
}

.smartlock-fields {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.smartlock-username-field :deep(.q-field__prefix) {
  padding-right: 0;
}

.smartlock-fields :deep(.q-field--with-bottom) {
  padding-bottom: 0.15rem;
}

.smartlock-optional {
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.smartlock-optional :deep(.q-item) {
  min-height: 42px;
  padding: 0 var(--space-2);
}

.smartlock-optional :deep(.q-expansion-item__container > .q-item) {
  color: var(--c-text-soft);
}

.smartlock-optional__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-2) var(--space-3);
}

.smartlock-timeout {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin-top: 0.15rem;
  padding: 0 0.1rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.smartlock-setup__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
}

@media (max-width: 599px) {
  .smartlock-setup {
    max-height: 90vh;
  }

  .smartlock-setup__head {
    padding: var(--space-3);
  }

  .smartlock-setup__body {
    padding: var(--space-3);
  }

  .smartlock-setup__actions {
    padding: var(--space-2) var(--space-3);
  }

  .smartlock-setup__actions .q-btn {
    flex: 1 1 auto;
  }
}
</style>
