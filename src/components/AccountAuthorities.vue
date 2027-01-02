<template>
<div class="authorities">
  <div class="authorities__head">
    <div>
      <div class="authorities__eyebrow">{{ $t('accountAuthorities.eyebrow') }}</div>
      <h2 class="authorities__title">{{ $t('accountAuthorities.title') }}</h2>
    </div>
    <q-btn
      v-if="loggedInUser === account.name"
      flat
      dense
      round
      size="sm"
      icon="health_and_safety"
      color="primary"
      :title="$t('accountAuthorities.openRecovery')"
      :aria-label="$t('accountAuthorities.openRecovery')"
      class="authorities__edit"
      :to="'/recovery/@' + account.name"
    />
    <q-btn
      v-if="loggedInUser === account.name"
      flat
      dense
      round
      size="sm"
      :icon="editorEnabled ? 'close' : 'edit'"
      :color="editorEnabled ? 'grey' : 'primary'"
      :title="$t(editorEnabled ? 'accountAuthorities.stopEditing' : 'accountAuthorities.editAuthorities')"
      :aria-label="$t(editorEnabled ? 'accountAuthorities.stopEditing' : 'accountAuthorities.editAuthorities')"
      class="authorities__edit"
      @click="editorEnabled = !editorEnabled"
    />
  </div>

  <section v-for="permission in permissionList" :key="permission.name" class="authorities__section">
    <div class="authorities__section-head">
      <q-icon :name="permission.icon" size="15px" class="authorities__section-icon" aria-hidden="true" />
      <h3 class="authorities__section-title">{{ permission.label }}</h3>
      <span class="authorities__threshold" :title="$t('accountAuthorities.weightThresholdTitle', { weight: permission.weightThreshold })">
        {{ $t('accountAuthorities.threshold', { weight: permission.weightThreshold }) }}
      </span>
      <q-icon name="info" size="14px" class="authorities__info" :title="permission.hint" :aria-label="permission.hint" />
    </div>

    <ul class="authorities__keys">
      <li v-for="auth in permission.keys" :key="'key-' + auth[0]" class="authorities__row">
        <q-icon name="vpn_key" size="14px" class="authorities__row-icon" aria-hidden="true" />
        <code class="authorities__key" tabindex="0" :title="auth[0]">{{ shortKey(auth[0]) }}</code>
        <span class="authorities__weight" :title="$t('accountAuthorities.weight')">{{ auth[1] }}</span>
        <q-btn
          v-if="loggedInUser === account.name && editorEnabled && permission.name !== 'owner'"
          flat
          dense
          round
          size="sm"
          icon="delete_outline"
          color="red-4"
          class="authorities__remove"
          :aria-label="$t('accountAuthorities.removeKeyAria', { permission: permission.name, key: shortKey(auth[0]) })"
          :title="$t('accountAuthorities.removeKey')"
          @click="removeKeyAuth(permission.name, auth[0])"
        />
      </li>

      <li v-for="auth in permission.accounts" :key="'account-' + auth[0]" class="authorities__row authorities__row--account">
        <q-icon name="person" size="14px" class="authorities__row-icon" aria-hidden="true" />
        <router-link :to="accountLink(auth[0])" class="authorities__account">@{{ auth[0] }}</router-link>
        <span class="authorities__weight" :title="$t('accountAuthorities.weight')">{{ auth[1] }}</span>
        <q-btn
          v-if="loggedInUser === account.name && editorEnabled && permission.name !== 'owner'"
          flat
          dense
          round
          size="sm"
          icon="delete_outline"
          color="red-4"
          class="authorities__remove"
          :aria-label="$t('accountAuthorities.removeAccountAria', { permission: permission.name, account: auth[0] })"
          :title="$t('accountAuthorities.removeAuthority')"
          @click="removeAuth(permission.name, 'account', account.name, auth[0])"
        />
      </li>

      <li v-if="!permission.keys.length && !permission.accounts.length" class="authorities__none">
        {{ $t('accountAuthorities.none') }}
      </li>
    </ul>

    <div v-if="loggedInUser === account.name && editorEnabled && permission.name === 'owner'" class="authorities__note" role="note">
      <q-icon name="info" size="14px" aria-hidden="true" />
      <span>{{ $t('accountAuthorities.ownerNote') }}</span>
    </div>

    <div v-if="loggedInUser === account.name && editorEnabled && permission.name !== 'owner'" class="authorities__add">
      <q-btn flat dense no-caps icon="person_add" color="primary" class="authorities__add-btn" :title="$t('accountAuthorities.addAuthorityTitle', { permission: permission.label })">
        <q-popup-proxy>
          <q-card flat class="authorities__editor">
            <div class="authorities__editor-head">
              <div class="authorities__eyebrow">{{ $t('accountAuthorities.grantAccess') }}</div>
              <h4 class="authorities__editor-title">{{ $t('accountAuthorities.addAuthorityHeading', { permission: permission.label }) }}</h4>
            </div>
            <div class="authorities__editor-body">
              <q-input dense outlined v-model="newAuth[permission.name].account" :label="$t('accountAuthorities.account')" />
              <q-input dense outlined v-model="newAuth[permission.name].weight" :label="$t('accountAuthorities.weight')" type="number" min="1" />
              <p class="authorities__editor-hint">
                <q-icon name="warning_amber" size="14px" aria-hidden="true" />
                <span>{{ permission.warning }}</span>
              </p>
              <div v-if="accountPreflight(permission)" class="authorities__preflight" role="status">
                <template v-if="accountPreflight(permission).before && accountPreflight(permission).after">
                  <span>{{ $t('accountAuthorities.preflightThreshold', { beforeThreshold: accountPreflight(permission).before.threshold, beforeWeight: accountPreflight(permission).before.totalWeight, afterThreshold: accountPreflight(permission).after.threshold, afterWeight: accountPreflight(permission).after.totalWeight }) }}</span>
                  <span>{{ $t('accountAuthorities.preflightMet', { before: accountPreflight(permission).before.satisfied ? $t('accountAuthorities.yes') : $t('accountAuthorities.no'), after: accountPreflight(permission).after.satisfied ? $t('accountAuthorities.yes') : $t('accountAuthorities.no') }) }}</span>
                </template>
                <span v-for="warning in accountPreflight(permission).warnings" :key="warning.code" class="authorities__preflight-warning">{{ warning.message }}</span>
                <span v-for="error in accountPreflight(permission).errors" :key="error" class="authorities__preflight-error">{{ error }}</span>
              </div>
            </div>
            <div class="authorities__editor-actions">
              <q-btn flat dense no-caps :label="$t('common.cancel')" color="grey" v-close-popup />
              <q-btn
                unelevated
                dense
                no-caps
                :label="$t('accountAuthorities.addLabel', { permission: permission.label })"
                color="primary"
                @click="addAuth(permission.name, 'account', account.name, newAuth[permission.name].account, newAuth[permission.name].weight)"
                v-close-popup
              />
            </div>
          </q-card>
        </q-popup-proxy>
      </q-btn>

      <q-btn
        v-if="permission.name !== 'owner'"
        flat
        dense
        no-caps
        icon="vpn_key"
        color="primary"
        class="authorities__add-btn"
        :title="$t('accountAuthorities.addKeyTitle', { permission: permission.label })"
      >
        <q-popup-proxy>
          <q-card flat class="authorities__editor">
            <div class="authorities__editor-head">
              <div class="authorities__eyebrow">{{ $t('accountAuthorities.addKeyEyebrow') }}</div>
              <h4 class="authorities__editor-title">{{ $t('accountAuthorities.addKeyHeading', { permission: permission.label }) }}</h4>
            </div>
            <div class="authorities__editor-body">
              <q-input dense outlined v-model="newKey[permission.name].key" :label="$t('accountAuthorities.publicKeyLabel')" />
              <q-input dense outlined v-model.number="newKey[permission.name].weight" :label="$t('accountAuthorities.weight')" type="number" min="1" />
              <p class="authorities__editor-hint">
                <q-icon name="warning_amber" size="14px" aria-hidden="true" />
                <span>{{ permission.warning }}</span>
              </p>
              <div v-if="keyPreflight(permission)" class="authorities__preflight" role="status">
                <template v-if="keyPreflight(permission).before && keyPreflight(permission).after">
                  <span>{{ $t('accountAuthorities.preflightThreshold', { beforeThreshold: keyPreflight(permission).before.threshold, beforeWeight: keyPreflight(permission).before.totalWeight, afterThreshold: keyPreflight(permission).after.threshold, afterWeight: keyPreflight(permission).after.totalWeight }) }}</span>
                  <span>{{ $t('accountAuthorities.preflightMet', { before: keyPreflight(permission).before.satisfied ? $t('accountAuthorities.yes') : $t('accountAuthorities.no'), after: keyPreflight(permission).after.satisfied ? $t('accountAuthorities.yes') : $t('accountAuthorities.no') }) }}</span>
                </template>
                <span v-for="warning in keyPreflight(permission).warnings" :key="warning.code" class="authorities__preflight-warning">{{ warning.message }}</span>
                <span v-for="error in keyPreflight(permission).errors" :key="error" class="authorities__preflight-error">{{ error }}</span>
              </div>
            </div>
            <div class="authorities__editor-actions">
              <q-btn flat dense no-caps :label="$t('common.cancel')" color="grey" v-close-popup />
              <q-btn
                unelevated
                dense
                no-caps
                :label="$t('accountAuthorities.queueKeyChange')"
                color="primary"
                @click="addKeyAuth(permission.name, newKey[permission.name].key, newKey[permission.name].weight)"
                v-close-popup
              />
            </div>
          </q-card>
        </q-popup-proxy>
      </q-btn>
    </div>
  </section>

  <section v-if="witness" class="authorities__section">
    <div class="authorities__section-head">
      <q-icon name="gavel" size="15px" class="authorities__section-icon" aria-hidden="true" />
      <h3 class="authorities__section-title">{{ $t('accountAuthorities.signing') }}</h3>
      <span class="authorities__threshold">{{ $t('accountAuthorities.witness') }}</span>
      <q-icon name="info" size="14px" class="authorities__info" :title="$t('accountAuthorities.signingHint')" />
    </div>
    <ul class="authorities__keys">
      <li class="authorities__row">
        <q-icon name="vpn_key" size="14px" class="authorities__row-icon" aria-hidden="true" />
        <code class="authorities__key" tabindex="0" :title="witness.signing_key">{{ shortKey(witness.signing_key) }}</code>
        <span class="authorities__weight" :title="$t('accountAuthorities.weight')">1</span>
      </li>
    </ul>
  </section>

  <section class="authorities__section">
    <div class="authorities__section-head">
      <q-icon name="mail_lock" size="15px" class="authorities__section-icon" aria-hidden="true" />
      <h3 class="authorities__section-title">{{ $t('accountAuthorities.memo') }}</h3>
      <q-icon name="info" size="14px" class="authorities__info" :title="$t('accountAuthorities.memoHint')" />
    </div>
    <ul class="authorities__keys">
      <li class="authorities__row">
        <q-icon name="vpn_key" size="14px" class="authorities__row-icon" aria-hidden="true" />
        <code class="authorities__key" tabindex="0" :title="account.memo_key">{{ shortKey(account.memo_key) }}</code>
        <span class="authorities__weight" :title="$t('accountAuthorities.weight')">1</span>
      </li>
    </ul>
  </section>

  <KeyRotationCard v-if="account && loggedInUser === account.name" :account="account" class="authorities__rotation" />
</div>
</template>
<script>
import { accountAuthorityKeyUpdate, accountAuthorityUpdate } from 'src/services/authority'
import { preflightAuthorityChange, preflightMessage } from 'src/services/security/authorityPreflight'
import KeyRotationCard from 'src/components/security/KeyRotationCard.vue'
import { t } from 'src/i18n'

const PERMISSION_META = {
  owner: {
    labelKey: 'accountAuthorities.permissionOwner',
    icon: 'shield',
    hintKey: 'accountAuthorities.ownerHint',
    warningKey: 'accountAuthorities.ownerWarning'
  },
  active: {
    labelKey: 'accountAuthorities.permissionActive',
    icon: 'account_balance_wallet',
    hintKey: 'accountAuthorities.activeHint',
    warningKey: 'accountAuthorities.activeWarning'
  },
  posting: {
    labelKey: 'accountAuthorities.permissionPosting',
    icon: 'edit_note',
    hintKey: 'accountAuthorities.postingHint',
    warningKey: 'accountAuthorities.postingWarning'
  }
}

export default {
  name: 'accountAuthorities',
  components: { KeyRotationCard },
  props: ['account', 'witness'],
  data () {
    return {
      editorEnabled: false,
      newAuth: {
        owner: { account: '', weight: 1 },
        active: { account: '', weight: 1 },
        posting: { account: '', weight: 1 }
      },
      newKey: {
        active: { key: '', weight: 1 },
        posting: { key: '', weight: 1 }
      }
    }
  },
  computed: {
    loggedInUser: {
      get () { return this.$hiveStore.user.username }
    },
    permissionList () {
      return ['owner', 'active', 'posting'].map(name => {
        const meta = PERMISSION_META[name]
        const permission = this.account?.[name] || {}
        return {
          name,
          icon: meta.icon,
          label: t(meta.labelKey),
          hint: t(meta.hintKey),
          warning: t(meta.warningKey),
          keys: permission.key_auths || [],
          accounts: permission.account_auths || [],
          weightThreshold: permission.weight_threshold ?? 0
        }
      })
    }
  },
  methods: {
    accountLink (username) { return '/@' + username },
    shortKey (key) {
      if (typeof key !== 'string' || key.length < 22) return key || '—'
      return key.slice(0, 11) + '…' + key.slice(-6)
    },
    keyPreflight (permission) {
      try {
        const input = this.newKey?.[permission] || {}
        if (!input.key) return null
        const operation = accountAuthorityKeyUpdate(this.account, permission, { add: true, key: input.key, weight: input.weight })
        return preflightAuthorityChange({ account: this.account, permission, operation })
      } catch (error) {
        return {
          blocked: true,
          requiresConfirmation: false,
          before: null,
          after: null,
          warnings: [],
          errors: [error?.message || t('accountAuthorities.invalidKeyChange')]
        }
      }
    },
    accountPreflight (permission) {
      try {
        const input = this.newAuth?.[permission] || {}
        if (!input.account) return null
        const operation = accountAuthorityUpdate(this.account, permission, { add: true, target: input.account, weight: input.weight })
        return preflightAuthorityChange({ account: this.account, permission, operation })
      } catch (error) {
        return {
          blocked: true,
          requiresConfirmation: false,
          before: null,
          after: null,
          warnings: [],
          errors: [error?.message || t('accountAuthorities.invalidAuthorityChange')]
        }
      }
    },
    async removeAuth (keyType, authType, accountToModify, toRemove) {
      if (authType !== 'account') return
      this.queueAuthorityChange(keyType, { add: false, target: toRemove })
    },
    async addAuth (keyType, authType, accountToModify, toAdd, weight) {
      if (authType !== 'account') return
      this.queueAuthorityChange(keyType, { add: true, target: toAdd, weight })
    },
    removeKeyAuth (permission, key) {
      this.queueKeyChange(permission, { add: false, key })
    },
    addKeyAuth (permission, key, weight) {
      this.queueKeyChange(permission, { add: true, key, weight })
    },
    queueKeyChange (permission, options) {
      const username = this.$hiveStore.user.username
      if (!username || username !== this.account?.name) {
        this.$q.notify({ type: 'negative', message: t('accountAuthorities.signInKeys', { account: this.account?.name || t('accountAuthorities.thisAccount') }) })
        return
      }
      try {
        const operation = accountAuthorityKeyUpdate(this.account, permission, options)
        const preflight = preflightAuthorityChange({ account: this.account, permission, operation })
        if (preflight.blocked) {
          this.$q.notify({
            type: 'negative',
            message: preflight.errors[0] || t('accountAuthorities.invalidKeyChange'),
            timeout: 7000
          })
          return
        }
        const enqueue = () => {
          this.$hiveStore.addToQueue([username, 'active', operation])
          this.$q.notify({
            type: 'positive',
            message: t('accountAuthorities.keyChangeQueued'),
            caption: t('accountAuthorities.changeQueuedCaption'),
            timeout: 6000
          })
          if (options.add) this.newKey[permission].key = ''
        }
        if (preflight.requiresConfirmation) {
          if (typeof this.$q?.dialog !== 'function') {
            this.$q.notify({ type: 'warning', message: t('accountAuthorities.riskyKeyChange'), timeout: 7000 })
            return
          }
          this.$q.dialog({
            title: t('accountAuthorities.confirmRiskyKeyChange'),
            message: preflightMessage(preflight) + '\n\n' + t('accountAuthorities.confirmSuffix'),
            ok: { label: t('accountAuthorities.queueAnyway'), color: 'negative', unelevated: true },
            cancel: { label: t('common.cancel'), flat: true },
            persistent: true
          }).onOk(enqueue)
          return
        }
        enqueue()
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: error?.message || t('accountAuthorities.invalidKeyChange'),
          timeout: 6000
        })
      }
    },
    queueAuthorityChange (permission, options) {
      const username = this.$hiveStore.user.username
      if (!username || username !== this.account?.name) {
        this.$q.notify({ type: 'negative', message: t('accountAuthorities.signInAuthorities', { account: this.account?.name || t('accountAuthorities.thisAccount') }) })
        return
      }
      if (permission === 'owner') {
        return this.ownerEditBlocked()
      }
      try {
        const operation = accountAuthorityUpdate(this.account, permission, options)
        const preflight = preflightAuthorityChange({ account: this.account, permission, operation })
        if (preflight.blocked) {
          this.$q.notify({
            type: 'negative',
            message: preflight.errors[0] || t('accountAuthorities.invalidAuthorityChange'),
            timeout: 7000
          })
          return
        }
        const enqueue = () => {
          this.$hiveStore.addToQueue([username, 'active', operation])
          this.$q.notify({
            type: 'positive',
            message: t('accountAuthorities.authorityChangeQueued'),
            caption: t('accountAuthorities.changeQueuedCaption'),
            timeout: 6000
          })
        }
        if (preflight.requiresConfirmation) {
          if (typeof this.$q?.dialog !== 'function') {
            this.$q.notify({ type: 'warning', message: t('accountAuthorities.riskyAuthorityChange'), timeout: 7000 })
            return
          }
          this.$q.dialog({
            title: t('accountAuthorities.confirmRiskyAuthorityChange'),
            message: preflightMessage(preflight) + '\n\n' + t('accountAuthorities.confirmSuffix'),
            ok: { label: t('accountAuthorities.queueAnyway'), color: 'negative', unelevated: true },
            cancel: { label: t('common.cancel'), flat: true },
            persistent: true
          }).onOk(enqueue)
          return
        }
        enqueue()
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: error?.message || t('accountAuthorities.invalidAuthorityChange'),
          timeout: 6000
        })
      }
    },
    ownerEditBlocked () {
      this.$q.notify({
        type: 'negative',
        message: t('accountAuthorities.ownerReadOnly'),
        caption: t('accountAuthorities.ownerReadOnlyCaption'),
        timeout: 8000
      })
    }
  }
}
</script>

<style scoped>
.authorities {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.authorities__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.authorities__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.authorities__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.25;
}

.authorities__edit {
  color: var(--c-text-subtle);
}

.authorities__section {
  padding: 0.5rem 0.6rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.authorities__section-head {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  min-width: 0;
}

.authorities__section-icon {
  flex: none;
  color: var(--c-text-faint);
}

.authorities__section-title {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
  line-height: 1.3;
}

.authorities__threshold {
  flex: none;
  margin-left: auto;
  padding: 0.02rem 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.authorities__info {
  flex: none;
  color: var(--c-text-faint);
  cursor: help;
}

.authorities__keys {
  margin: 0.35rem 0 0;
  padding: 0;
  list-style: none;
}

.authorities__row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
  padding: 0.22rem 0;
  border-top: 1px solid color-mix(in srgb, var(--c-text) 5%, transparent);
}

.authorities__row:first-child {
  border-top: 0;
}

.authorities__row-icon {
  flex: none;
  color: var(--c-text-faint);
}

.authorities__key {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  padding: 0.05rem 0.3rem;
  border: 1px solid color-mix(in srgb, var(--c-text) 6%, transparent);
  border-radius: 4px;
  background: color-mix(in srgb, var(--c-shadow) 22%, transparent);
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.authorities__account {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.authorities__account:hover {
  text-decoration: underline;
}

.authorities__weight {
  flex: none;
  min-width: 1.4rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.authorities__remove {
  flex: none;
}

.authorities__none {
  padding: 0.25rem 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-style: italic;
}

.authorities__add {
  margin-top: 0.35rem;
}

.authorities__note {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin-top: 0.45rem;
  padding: 0.4rem 0.5rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 32%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.authorities__note .q-icon {
  flex: none;
  margin-top: 0.1rem;
  color: var(--c-warning);
}

.authorities__add-btn {
  border: 1px dashed color-mix(in srgb, var(--c-link) 35%, transparent);
  border-radius: var(--radius-pill);
  padding: 0 0.6rem;
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.authorities__add-btn:hover {
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.authorities__editor {
  width: min(320px, 92vw);
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  box-shadow: var(--shadow-pop);
}

.authorities__editor-head {
  padding: var(--space-3) var(--space-3) 0;
}

.authorities__editor-title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.authorities__editor-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
}

.authorities__editor-hint {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin: 0;
  padding: 0.4rem 0.5rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 30%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.authorities__editor-hint .q-icon {
  flex: none;
  margin-top: 1px;
}

.authorities__editor-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.3rem;
  padding: 0 var(--space-3) var(--space-3);
}

.authorities__preflight {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.authorities__preflight-warning {
  color: var(--c-warning-soft);
}

.authorities__preflight-error {
  color: var(--c-negative);
}

.authorities__rotation {
  margin-top: var(--space-2);
}
</style>
