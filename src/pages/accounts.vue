<template>
  <q-page class="accounts-page">
    <div class="accounts-shell">
      <page-header
        :eyebrow="$t('nav.links.accounts.title')"
        :title="$t('accounts.title')"
        :intro="$t('accounts.intro')"
      >
        <template #actions>
          <q-btn no-caps unelevated color="primary" icon="person_add" :label="$t('accounts.addAccount')" @click="addAccount" />
          <q-btn v-if="loggedInUser" no-caps flat color="negative" icon="logout" :label="$t('accounts.signOut')" @click="signOut" />
        </template>
      </page-header>

      <section v-if="loading" class="accounts-state" aria-live="polite">
        <q-spinner color="primary" size="28px" />
        <span>{{ $t('accounts.loading') }}</span>
      </section>

      <section v-else-if="accounts.length === 0" class="accounts-state accounts-state--empty">
        <q-icon name="switch_account" size="34px" aria-hidden="true" />
        <div>
          <h2>{{ $t('accounts.emptyTitle') }}</h2>
          <p>{{ $t('accounts.emptyBody') }}</p>
        </div>
        <q-btn no-caps unelevated color="primary" icon="login" :label="$t('userLogin.signIn')" @click="addAccount" />
      </section>

      <section v-else class="accounts-list" :aria-label="$t('accounts.listAria')">
        <article
          v-for="account in accounts"
          :key="account.username"
          class="accounts-row"
          :class="{ 'accounts-row--current': account.isCurrent }"
        >
          <q-avatar size="44px" class="accounts-row__avatar">
            <q-img :src="avatarUrl(account.username)" :alt="$t('settings.beneficiaries.avatarAlt', { account: account.username })" />
          </q-avatar>

          <div class="accounts-row__ident">
            <div class="accounts-row__name-line">
              <router-link :to="'/@' + account.username" class="accounts-row__name">@{{ account.username }}</router-link>
              <q-badge v-if="account.isCurrent" color="primary" :label="$t('savedAccountList.statusCurrent')" class="accounts-row__current" />
            </div>
            <div class="accounts-row__methods">
              <span
                v-for="method in account.methods"
                :key="method"
                class="accounts-row__method"
                :class="'accounts-row__method--' + method"
              >
                <q-icon :name="methodIcon(method)" size="14px" aria-hidden="true" />
                {{ methodStatus(account, method) }}
              </span>
            </div>
            <p class="accounts-row__used">{{ usedLabel(account) }}</p>
          </div>

          <div class="accounts-row__actions">
            <q-btn
              v-if="!account.isCurrent"
              no-caps
              unelevated
              dense
              color="primary"
              :label="$t('accounts.switchTo', { username: account.username })"
              :loading="busyUser === account.username"
              @click="switchTo(account)"
            />
            <q-btn
              dense
              flat
              round
              icon="more_vert"
              :aria-label="$t('accounts.optionsAria', { username: account.username })"
            >
              <q-menu anchor="bottom right" self="top right">
                <q-list dense class="accounts-row__menu">
                  <q-item
                    v-for="method in otherMethods(account)"
                    :key="method"
                    clickable
                    v-close-popup
                    @click="useMethod(account, method)"
                  >
                    <q-item-section avatar><q-icon :name="methodIcon(method)" size="18px" /></q-item-section>
                    <q-item-section>{{ $t('savedAccountList.switchWith', { method: methodLabel(method) }) }}</q-item-section>
                  </q-item>
                  <q-item v-if="!account.isCurrent" clickable v-close-popup @click="openInNewTab(account)">
                    <q-item-section avatar><q-icon name="open_in_new" size="18px" /></q-item-section>
                    <q-item-section>{{ $t('savedAccountList.openNewTab') }}</q-item-section>
                  </q-item>
                  <q-item v-if="canForget(account)" clickable v-close-popup @click="forget(account)">
                    <q-item-section avatar><q-icon name="visibility_off" size="18px" /></q-item-section>
                    <q-item-section>{{ $t('savedAccountList.forget') }}</q-item-section>
                  </q-item>
                  <q-item
                    v-if="account.hasSmartlockKeys"
                    clickable
                    v-close-popup
                    class="accounts-row__danger"
                    @click="removeKeys(account)"
                  >
                    <q-item-section avatar><q-icon name="delete_forever" size="18px" /></q-item-section>
                    <q-item-section>{{ $t('savedAccountList.removeSmartlockKeys') }}</q-item-section>
                  </q-item>
                </q-list>
              </q-menu>
            </q-btn>
          </div>
        </article>
      </section>

      <template v-if="!loading">
        <saved-portfolio :accounts="accounts" />
        <hive-auth-sessions-card />
      </template>

      <footer class="accounts-note">
        <q-icon name="info" size="16px" aria-hidden="true" />
        <p>
          {{ $t('accounts.footerNote') }}
        </p>
      </footer>
    </div>
  </q-page>
</template>

<script>
import PageHeader from 'components/ui/PageHeader.vue'
import SavedPortfolio from 'components/account/SavedPortfolio.vue'
import HiveAuthSessionsCard from 'components/account/HiveAuthSessionsCard.vue'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { setPageMeta } from 'src/utils/pageMeta'
import {
  METHOD_LABELS,
  forgetSavedLogin,
  readSavedLogins,
  removeSavedLoginMethod,
  savedAccountsFor
} from 'src/services/savedLogins'
import { loadSession as loadHiveAuthSession } from 'src/services/hiveauth/session'
import { t } from 'src/i18n'

let smartlockPromise = null
function loadSmartlock () {
  return (smartlockPromise ||= import('components/smartlock/index.js').then(module => module.default))
}

export default {
  name: 'AccountsPage',
  components: { PageHeader, SavedPortfolio, HiveAuthSessionsCard },
  data () {
    return {
      savedLogins: readSavedLogins(),
      smartlockNames: [],
      smartlockStates: {},
      hiveauthSessions: {},
      loading: true,
      busyUser: ''
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    loginType () {
      return this.$hiveStore.user.loginType || ''
    },
    smartlockTimeoutMs () {
      const minutes = Number(this.$hiveStore.user?.settings?.smartlockSessionMinutes)
      return (Number.isFinite(minutes) && minutes > 0 ? minutes : 15) * 60 * 1000
    },
    accounts () {
      return savedAccountsFor(this.savedLogins, this.smartlockNames, this.loggedInUser)
        .map(record => ({
          ...record,
          smartlockUnlocked: Boolean(this.smartlockStates[record.username]),
          hiveauthReady: Boolean(this.hiveauthSessions[record.username])
        }))
    }
  },
  watch: {
    loggedInUser () {
      this.refreshSessions()
    }
  },
  async mounted () {
    setPageMeta({
      title: t('accounts.metaTitle'),
      description: t('accounts.metaDescription'),
      url: '/accounts'
    })
    await this.refresh()
    window.addEventListener('focus', this.refreshSessions)
  },
  beforeUnmount () {
    window.removeEventListener('focus', this.refreshSessions)
  },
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
    methodStatus (account, method) {
      if (method === 'smartlock') {
        return account.smartlockUnlocked ? t('accounts.smartlockUnlocked') : t('accounts.smartlockLocked')
      }
      if (method === 'hiveauth') {
        return account.hiveauthReady ? t('accounts.hiveauthPhoneSession') : t('accounts.hiveauthPhoneApproval')
      }
      return 'Hive Keychain'
    },
    preferredMethod (account) {
      return account.methods.includes(account.lastMethod) ? account.lastMethod : account.methods[0]
    },
    otherMethods (account) {
      const preferred = this.preferredMethod(account)
      return account.methods.filter(method => method !== preferred)
    },
    canForget (account) {
      return Boolean(account.methods.some(method => method !== 'smartlock'))
    },
    usedLabel (account) {
      if (account.isCurrent) return t('accounts.usedCurrent')
      const used = Number(account.lastUsedAt) || 0
      if (!used) return t('accounts.usedSmartlockAvailable')
      const minutes = Math.floor(Math.max(0, Date.now() - used) / 60000)
      if (minutes < 1) return t('accounts.usedJustNow')
      if (minutes < 60) return t('accounts.usedMinutesAgo', { count: minutes })
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return t('accounts.usedHoursAgo', { count: hours })
      const days = Math.floor(hours / 24)
      return t('accounts.usedDaysAgo', { count: days })
    },
    async refresh () {
      this.loading = true
      this.savedLogins = readSavedLogins()
      try {
        const smartlock = await loadSmartlock()
        this.smartlockNames = smartlock.allAccounts()
        this.refreshSmartlockStates(smartlock)
      } catch {
        this.smartlockNames = []
      }
      this.refreshHiveAuthSessions()
      this.loading = false
    },
    refreshSmartlockStates (smartlock) {
      const states = {}
      for (const username of this.smartlockNames) {
        states[username] = smartlock.isAccountUnlocked(username, this.smartlockTimeoutMs)
      }
      this.smartlockStates = states
    },
    refreshHiveAuthSessions () {
      const sessions = {}
      for (const record of this.savedLogins) {
        if (record.methods.includes('hiveauth')) {
          sessions[record.username] = Boolean(loadHiveAuthSession(record.username))
        }
      }
      this.hiveauthSessions = sessions
    },
    async refreshSessions () {
      this.savedLogins = readSavedLogins()
      try {
        const smartlock = await loadSmartlock()
        this.smartlockNames = smartlock.allAccounts()
        this.refreshSmartlockStates(smartlock)
      } catch {}
      this.refreshHiveAuthSessions()
    },
    switchTo (account) {
      this.requestSwitch(account.username, this.preferredMethod(account))
    },
    useMethod (account, method) {
      this.requestSwitch(account.username, method)
    },
    requestSwitch (username, method) {
      if (!username || username === this.loggedInUser) return
      this.busyUser = username
      window.dispatchEvent(new CustomEvent('banksia:switch-account', {
        detail: { username, method }
      }))
      setTimeout(() => { if (this.busyUser === username) this.busyUser = '' }, 1200)
    },
    openInNewTab (account) {
      const target = this.$router.resolve({ path: '/', query: { switch: account.username, method: this.preferredMethod(account) } })
      window.open(target.href, '_blank', 'noopener,noreferrer')
    },
    addAccount () {
      window.dispatchEvent(new CustomEvent('banksia:open-login', { detail: { addAccount: true } }))
    },
    signOut () {
      window.dispatchEvent(new CustomEvent('banksia:logout'))
    },
    forget (account) {
      const removed = forgetSavedLogin(account.username)
      this.refreshSessions()
      if (!removed) return
      this.$q.notify({
        message: t('userLogin.removedAccount', { username: account.username }),
        caption: account.hasSmartlockKeys ? t('userLogin.smartlockKeysRemain') : undefined,
        icon: 'visibility_off',
        position: 'top',
        timeout: 4000
      })
    },
    removeKeys (account) {
      this.$q.dialog({
        title: t('userLogin.removeKeysTitle'),
        message: t('userLogin.removeKeysMessage', { username: account.username }),
        cancel: true,
        persistent: true,
        ok: { label: t('userLogin.removeKeysOk'), color: 'negative', noCaps: true }
      }).onOk(async () => {
        try {
          const smartlock = await loadSmartlock()
          await smartlock.removeAccount(account.username)
          this.smartlockNames = smartlock.allAccounts()
          this.refreshSmartlockStates(smartlock)
          removeSavedLoginMethod(account.username, 'smartlock')
          this.refreshSessions()
          if (account.username === this.loggedInUser && this.loginType === 'smartlock') {
            this.signOut()
            this.$q.notify({
              message: t('userLogin.smartlockKeysRemovedSignedOut', { username: account.username }),
              color: 'orange',
              icon: 'lock',
              position: 'top'
            })
            return
          }
          this.$q.notify({
            message: t('userLogin.smartlockKeysRemoved', { username: account.username }),
            icon: 'delete_forever',
            position: 'top'
          })
        } catch {
          this.$q.notify({ type: 'negative', message: t('userLogin.removeKeysError', { username: account.username }) })
        }
      })
    }
  }
}
</script>

<style scoped>
.accounts-page {
  padding: 1.2rem 0 3rem;
}

.accounts-shell {
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
  padding: 0 1rem;
}

.accounts-state {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 1rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.accounts-state--empty {
  align-items: flex-start;
  flex-wrap: wrap;
}

.accounts-state--empty h2 {
  margin: 0 0 0.2rem;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.accounts-state--empty p {
  max-width: 520px;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.accounts-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.accounts-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.7rem 0.8rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
}

.accounts-row--current {
  border-color: color-mix(in srgb, var(--c-link) 42%, transparent);
  background: color-mix(in srgb, var(--c-link) 6%, var(--c-surface-1));
}

.accounts-row__avatar {
  flex: none;
  border: 1px solid color-mix(in srgb, var(--c-text) 12%, transparent);
}

.accounts-row__ident {
  flex: 1 1 auto;
  min-width: 0;
}

.accounts-row__name-line {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.accounts-row__name {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  text-decoration: none;
}

.accounts-row__name:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.accounts-row__current {
  font-size: var(--fs-2xs);
}

.accounts-row__methods {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: 0.2rem;
}

.accounts-row__method {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 1px 0.4rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.accounts-row__used {
  margin: 0.25rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.accounts-row__actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex: none;
}

.accounts-row__danger,
.accounts-row__danger .q-icon {
  color: var(--c-negative);
}

.accounts-row__menu {
  font-size: var(--fs-xs);
}

.accounts-note {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  margin-top: 1rem;
  padding: 0.7rem 0.8rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
  color: var(--c-text-faint);
}

.accounts-note p {
  margin: 0;
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

@media (max-width: 599px) {
  .accounts-row {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .accounts-row__actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
