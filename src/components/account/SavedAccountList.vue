<template>
  <div class="saved-accounts">
    <div v-if="loading && accounts.length === 0" class="saved-accounts__loading" role="status">
      <q-spinner size="16px" color="primary" />
      <span>{{ $t('savedAccountList.checking') }}</span>
    </div>
    <div v-else-if="accounts.length === 0 && emptyText" class="saved-accounts__empty">
      {{ emptyText }}
    </div>

    <div
      v-for="account in accounts"
      :key="account.username"
      class="saved-account"
      :class="{ 'saved-account--current': account.isCurrent }"
    >
      <component
        :is="account.isCurrent ? 'div' : 'button'"
        class="saved-account__main"
        :type="account.isCurrent ? undefined : 'button'"
        :disabled="account.isCurrent ? undefined : false"
        :aria-current="account.isCurrent ? 'true' : undefined"
        :aria-label="account.isCurrent ? $t('savedAccountList.currentAccountAria', { account: account.username }) : $t('savedAccountList.switchAria', { account: account.username })"
        @click="select(account)"
      >
        <q-avatar size="30px" class="saved-account__avatar">
          <q-img :src="avatarUrl(account.username)" :alt="$t('savedAccountList.avatarAlt', { account: account.username })" />
        </q-avatar>
        <span class="saved-account__text">
          <span class="saved-account__name">@{{ account.username }}</span>
          <span class="saved-account__meta">
            <span class="saved-account__methods" aria-hidden="true">
              <q-icon
                v-for="method in account.methods"
                :key="method"
                :name="methodIcon(method)"
                size="13px"
              />
            </span>
            <span class="saved-account__status" :class="'saved-account__status--' + statusTone(account)">
              {{ statusLabel(account) }}
            </span>
          </span>
        </span>
        <q-icon
          v-if="account.isCurrent"
          name="check_circle"
          size="17px"
          class="saved-account__check"
          aria-hidden="true"
        />
        <q-icon
          v-else
          :name="preferredMethod(account) === 'smartlock' && !account.smartlockUnlocked ? 'lock' : 'chevron_right'"
          size="15px"
          class="saved-account__go"
          aria-hidden="true"
        />
      </component>

      <q-btn
        v-if="showActions(account)"
        flat
        dense
        round
        size="sm"
        icon="more_vert"
        class="saved-account__more"
        :aria-label="$t('savedAccountList.optionsAria', { account: account.username })"
      >
        <q-menu anchor="bottom right" self="top right" class="saved-account__menu">
          <q-list dense>
            <q-item
              v-for="method in alternativeMethods(account)"
              :key="method"
              clickable
              v-close-popup
              @click="$emit('use-method', { account, method })"
            >
              <q-item-section avatar><q-icon :name="methodIcon(method)" size="18px" /></q-item-section>
              <q-item-section>{{ $t('savedAccountList.switchWith', { method: methodLabel(method) }) }}</q-item-section>
            </q-item>
            <q-item v-if="!account.isCurrent" clickable v-close-popup @click="$emit('open-tab', account)">
              <q-item-section avatar><q-icon name="open_in_new" size="18px" /></q-item-section>
              <q-item-section>{{ $t('savedAccountList.openNewTab') }}</q-item-section>
            </q-item>
            <q-item
              v-if="canForget(account)"
              clickable
              v-close-popup
              @click="$emit('forget', account)"
            >
              <q-item-section avatar><q-icon name="visibility_off" size="18px" /></q-item-section>
              <q-item-section>{{ $t('savedAccountList.forget') }}</q-item-section>
            </q-item>
            <q-item
              v-if="account.hasSmartlockKeys"
              clickable
              v-close-popup
              class="saved-account__danger"
              @click="$emit('remove-keys', account)"
            >
              <q-item-section avatar><q-icon name="delete_forever" size="18px" /></q-item-section>
              <q-item-section>{{ $t('savedAccountList.removeSmartlockKeys') }}</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
      </q-btn>
    </div>
  </div>
</template>

<script>
import { t } from 'src/i18n'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { METHOD_LABELS } from 'src/services/savedLogins'

export default {
  name: 'SavedAccountList',
  props: {
    accounts: { type: Array, default: () => [] },
    loading: { type: Boolean, default: false },
    emptyText: { type: String, default: '' }
  },
  emits: ['select', 'use-method', 'open-tab', 'forget', 'remove-keys'],
  methods: {
    avatarUrl (username) {
      return hiveAvatarUrl(username)
    },
    methodLabel (method) {
      return METHOD_LABELS[method] || method
    },
    methodIcon (method) {
      if (method === 'keychain') return 'img:/statics/hive-keychain.svg'
      if (method === 'smartlock') return 'lock'
      return 'smartphone'
    },
    preferredMethod (account) {
      const methods = account?.methods || []
      return methods.includes(account.lastMethod) ? account.lastMethod : methods[0]
    },
    alternativeMethods (account) {
      const preferred = this.preferredMethod(account)
      return (account.methods || []).filter(method => method !== preferred)
    },
    statusLabel (account) {
      if (account.isCurrent) return t('savedAccountList.statusCurrent')
      const method = this.preferredMethod(account)
      if (method === 'smartlock') {
        return account.smartlockUnlocked
          ? t('savedAccountList.statusSmartlockUnlocked')
          : t('savedAccountList.statusNeedsPassword')
      }
      if (method === 'hiveauth') {
        return account.hiveauthReady
          ? t('savedAccountList.statusPhoneSessionActive')
          : t('savedAccountList.statusNeedsPhoneApproval')
      }
      return 'Hive Keychain'
    },
    statusTone (account) {
      if (account.isCurrent) return 'current'
      const method = this.preferredMethod(account)
      if (method === 'smartlock' && !account.smartlockUnlocked) return 'waiting'
      if (method === 'hiveauth' && !account.hiveauthReady) return 'waiting'
      return 'ready'
    },
    canForget (account) {
      return Boolean(account.methods?.some(method => method !== 'smartlock'))
    },
    showActions (account) {
      if (!account.isCurrent) return true
      return Boolean(account.hasSmartlockKeys)
    },
    select (account) {
      if (account.isCurrent) return
      this.$emit('select', account)
    }
  }
}
</script>

<style scoped>
.saved-accounts {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 0 0.4rem;
  text-align: left;
}

.saved-accounts__loading,
.saved-accounts__empty {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.5rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.saved-account {
  display: flex;
  align-items: center;
  gap: 2px;
  border-radius: 7px;
}

.saved-account:hover,
.saved-account:focus-within {
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.saved-account__main {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  min-height: 38px;
  padding: 3px 4px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--c-text-soft);
  font: inherit;
  text-align: left;
}

.saved-account__main:not(div) {
  cursor: pointer;
}

.saved-account__main:not(div):hover .saved-account__name,
.saved-account__main:not(div):focus-visible .saved-account__name {
  color: var(--c-text-strong);
}

.saved-account__main:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: -2px;
}

.saved-account__avatar {
  flex: none;
  border: 1px solid color-mix(in srgb, var(--c-text) 12%, transparent);
}

.saved-account__text {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.saved-account__name {
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.saved-account__meta {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.3;
}

.saved-account__methods {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  flex: none;
}

.saved-account__status {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.saved-account__status--ready {
  color: var(--c-text-subtle);
}

.saved-account__status--waiting {
  color: var(--c-warning);
}

.saved-account__status--current {
  color: var(--c-positive, var(--c-link));
}

.saved-account__check {
  flex: none;
  color: var(--c-positive, var(--c-link));
}

.saved-account__go {
  flex: none;
  color: var(--c-text-faint);
}

.saved-account__more {
  flex: none;
  color: var(--c-text-faint);
}

.saved-account__danger,
.saved-account__danger .q-icon {
  color: var(--c-negative);
}

.saved-account__menu {
  font-size: var(--fs-xs);
}
</style>
