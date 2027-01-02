<template>
  <span>
  <q-btn flat dense round no-caps :aria-label="loggedInUser ? t('userLogin.accountMenuFor', { user: loggedInUser }) : t('userLogin.signIn')" :title="loggedInUser ? t('userLogin.accountMenuFor', { user: loggedInUser }) : t('userLogin.signIn')" class="account-trigger">
    <q-avatar class="account-trigger__avatar">
      <profile-avatar :account="account" :username="loggedInUser" size="medium" :alt="loggedInUser ? t('userLogin.avatarAlt', { user: loggedInUser }) : t('userLogin.signIn')" v-if="loggedInUser !== '' && loggedInUser !== null" />
      <q-icon name="login" color="primary" :title="t('userLogin.signIn')" v-else />
      <q-badge v-if="recoveryRequestActive" color="orange" floating label="!" :aria-label="t('userLogin.recoveryRequest')" />
    </q-avatar>
    <span v-if="!loggedInUser" class="account-trigger__name gt-xs">{{ t('userLogin.signIn') }}</span>
    <span v-else class="account-trigger__name gt-xs">{{ loggedInUser }}</span>
    <q-icon name="expand_more" size="16px" class="account-trigger__chevron gt-xs" aria-hidden="true" />
    <q-popup-proxy ref="menu" :breakpoint="0" :offset="[0, 6]" @before-show="onMenuOpen" @hide="onMenuClose" class="account-menu-popup">
      <q-card flat class="login-card">
      <template v-if="loggedInUser && !addingAccount">
        <div class="account-menu__head">
          <q-avatar size="44px" class="account-menu__avatar">
            <profile-avatar :account="account" :username="loggedInUser" size="medium" :alt="t('userLogin.avatarAlt', { user: loggedInUser })" />
          </q-avatar>
          <div class="account-menu__ident">
            <router-link :to="getAccountLink(loggedInUser)" class="account-menu__name" @click="closeMenu">@{{ loggedInUser }}</router-link>
            <span class="account-menu__meta">
              {{ loginTypeLabel }}
              <q-icon v-if="loginType === 'keychain'" name="info_outline" size="13px" class="account-menu__meta-info" :aria-label="t('userLogin.keychainInfoAria')">
                <q-tooltip class="account-menu__tooltip">{{ t('userLogin.keychainTooltip') }}</q-tooltip>
              </q-icon>
              <q-icon v-else-if="loginType === 'hiveauth'" name="info_outline" size="13px" class="account-menu__meta-info" :aria-label="t('userLogin.hiveauthInfoAria')">
                <q-tooltip class="account-menu__tooltip">{{ t('userLogin.hiveauthTooltip') }}</q-tooltip>
              </q-icon>
            </span>
          </div>
        </div>

        <div class="account-menu__voting" v-if="votePower !== null">
          <div class="account-menu__voting-row">
            <span class="account-menu__voting-label"><q-icon name="bolt" size="14px" aria-hidden="true" /> {{ t('userLogin.votingPower') }}</span>
            <span class="account-menu__voting-value">{{ votePower }}%</span>
          </div>
          <q-linear-progress rounded size="6px" :value="votePower / 100" color="primary" class="account-menu__voting-bar" :aria-label="t('userLogin.votingPower')" />
          <div class="account-menu__voting-meta">
            <span :title="t('userLogin.votingPowerTitle')">
              <q-icon name="paid" size="13px" aria-hidden="true" /> {{ t('userLogin.fullVote', { value: fullVoteLabel }) }}
            </span>
            <span :title="t('userLogin.rechargeTitle')">
              <q-icon name="schedule" size="13px" aria-hidden="true" /> {{ t('userLogin.recharge', { time: rechargeLabel }) }}
            </span>
          </div>
        </div>

        <div class="account-menu__body">
          <q-item v-if="loginType === 'smartlock'" class="login-smartlock-status">
            <q-item-section avatar>
              <q-icon :name="smartlockUnlocked ? 'lock_open' : 'lock'" :color="smartlockUnlocked ? 'green' : 'orange'" />
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ smartlockUnlocked ? t('userLogin.smartlockUnlocked') : t('userLogin.smartlockLocked') }}</q-item-label>
              <q-item-label caption>
                {{ smartlockUnlocked ? t('userLogin.smartlockPostingInMemory', { minutes: smartlockTimeout }) : t('userLogin.smartlockPostingUnavailable', { minutes: smartlockTimeout }) }}
              </q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-btn
                v-if="smartlockUnlocked"
                dense
                flat
                no-caps
                color="orange"
                :label="t('userLogin.lock')"
                :aria-label="t('userLogin.lockNowAria')"
                @click.stop="lockSmartlock"
              />
              <q-btn
                v-else
                dense
                flat
                no-caps
                color="green"
                :label="t('userLogin.unlock')"
                :aria-label="t('userLogin.unlockAria')"
                @click.stop="askUnlock(loggedInUser)"
              />
            </q-item-section>
          </q-item>

          <form v-if="unlockTarget" class="account-menu__unlock" @submit.prevent="submitUnlock">
            <div class="account-menu__unlock-title">
              <q-icon name="lock" size="15px" aria-hidden="true" />
              <span>{{ t('userLogin.unlockTarget', { user: unlockTarget }) }}</span>
            </div>
            <q-input
              ref="unlockInput"
              v-model="unlockPassword"
              type="password"
              filled
              dense
              autocomplete="current-password"
              :label="t('userLogin.smartlockPassword')"
              :error="Boolean(unlockError)"
              :error-message="unlockError"
            />
            <div class="account-menu__unlock-actions">
              <q-btn flat dense no-caps :label="t('common.cancel')" @click="cancelUnlock" />
              <q-btn v-if="unlockPasskeys.length" flat dense no-caps type="button" color="primary" icon="key" :label="t('userLogin.usePasskey')" :disable="unlockBusy" @click="submitUnlockWithPasskey" />
              <q-btn unelevated dense no-caps color="primary" :label="t('userLogin.unlock')" :loading="unlockBusy" @click="submitUnlock" />
            </div>
          </form>

          <nav class="account-menu" :aria-label="t('userLogin.accountMenuAria')">
            <div class="account-menu__heading-row">
              <span class="account-menu__heading">{{ t('userLogin.accountsHeading') }}</span>
              <q-btn flat dense no-caps size="sm" :label="t('userLogin.manage')" to="/accounts" @click="closeMenu" />
            </div>
            <saved-account-list
              :accounts="visibleAccounts"
              :loading="smartlockLoading"
              :empty-text="savedAccounts.length <= 1 ? t('userLogin.emptyAccounts') : ''"
              @select="selectSavedAccount"
              @use-method="switchWithMethod"
              @open-tab="openInNewTab"
              @forget="forgetAccount"
              @remove-keys="removeSmartlockKeys"
            />
            <div v-if="hiddenAccountCount > 0" class="account-menu__more-row">
              <q-btn flat dense no-caps :label="t('userLogin.viewAllAccounts', { count: savedAccounts.length })" to="/accounts" @click="closeMenu" />
            </div>
            <q-item clickable class="account-menu__tile account-menu__tile--row account-menu__add" @click="startAddAccount">
              <q-item-section avatar><q-icon name="person_add" aria-hidden="true" /></q-item-section>
              <q-item-section>{{ t('userLogin.addAnother') }}</q-item-section>
            </q-item>

            <div class="account-menu__rule" role="presentation" />
            <div class="account-menu__heading">{{ t('userLogin.yourHive') }}</div>
            <q-item
              v-if="recoveryRequestActive"
              clickable
              to="/recovery"
              class="account-menu__tile account-menu__tile--row account-menu__tile--warning"
              @click="closeMenu"
            >
              <q-item-section avatar><q-icon name="support_agent" aria-hidden="true" /></q-item-section>
              <q-item-section>
                <q-item-label>{{ t('userLogin.recoveryRequest') }}</q-item-label>
                <q-item-label caption>{{ recoveryRequestLabel }}</q-item-label>
              </q-item-section>
              <q-item-section side><q-badge color="orange" :label="t('userLogin.review')" /></q-item-section>
            </q-item>
            <div class="account-menu__grid">
              <q-item v-for="link in menuLinks" :key="link.titleKey" clickable :to="link.to" class="account-menu__tile" @click="closeMenu">
                <q-item-section avatar><q-icon :name="link.icon" aria-hidden="true" /></q-item-section>
                <q-item-section>{{ t(link.titleKey) }}</q-item-section>
                <q-item-section v-if="link.badge" side>
                  <q-badge
                    color="orange"
                    :label="link.badge"
                    :aria-label="link.badgeLabel || undefined"
                    :title="link.badgeLabel || undefined"
                  />
                </q-item-section>
              </q-item>
              <q-item v-if="account !== undefined && account.witness_votes && account.witness_votes.includes(loggedInUser)" clickable to="/witness" class="account-menu__tile account-menu__tile--wide" @click="closeMenu">
                <q-item-section avatar><q-icon name="admin_panel_settings" aria-hidden="true" /></q-item-section>
                <q-item-section>{{ t('userLogin.witness') }}</q-item-section>
              </q-item>
            </div>

            <div class="account-menu__rule" role="presentation" />
            <div class="account-menu__heading">{{ t('userLogin.accountHeading') }}</div>
            <q-item clickable to="/accounts" class="account-menu__tile account-menu__tile--row" @click="closeMenu">
              <q-item-section avatar><q-icon name="switch_account" aria-hidden="true" /></q-item-section>
              <q-item-section>{{ t('userLogin.manageAccounts') }}</q-item-section>
            </q-item>
            <q-item clickable class="account-menu__tile account-menu__tile--row" @click="openSettings">
              <q-item-section avatar><q-icon name="settings" aria-hidden="true" /></q-item-section>
              <q-item-section>{{ t('userLogin.settings') }}</q-item-section>
            </q-item>
            <q-item clickable class="account-menu__tile account-menu__tile--row account-menu__tile--danger" @click="logout()">
              <q-item-section avatar><q-icon name="logout" aria-hidden="true" /></q-item-section>
              <q-item-section>{{ t('userLogin.logout') }}</q-item-section>
            </q-item>
          </nav>
        </div>
      </template>

      <template v-else-if="!loggedInUser">
        <div class="account-menu--guest">
          <div class="account-menu__head account-menu__head--guest">
            <div class="account-menu__ident">
              <span class="account-menu__name">{{ t('userLogin.signInToHive') }}</span>
              <span class="account-menu__meta">{{ t('userLogin.chooseSignIn') }}</span>
            </div>
          </div>
          <div v-if="savedAccounts.length || smartlockLoading" class="account-menu__saved-list">
            <div class="account-menu__heading">{{ t('userLogin.accountsOnDevice') }}</div>
            <saved-account-list
              :accounts="savedAccounts"
              :loading="smartlockLoading"
              @select="selectSavedAccount"
              @use-method="switchWithMethod"
              @open-tab="openInNewTab"
              @forget="forgetAccount"
              @remove-keys="removeSmartlockKeys"
            />
          </div>
          <form v-if="unlockTarget" class="account-menu__unlock" @submit.prevent="submitUnlock">
            <div class="account-menu__unlock-title">
              <q-icon name="lock" size="15px" aria-hidden="true" />
              <span>{{ t('userLogin.unlockTarget', { user: unlockTarget }) }}</span>
            </div>
            <q-input
              ref="unlockInput"
              v-model="unlockPassword"
              type="password"
              filled
              dense
              autocomplete="current-password"
              :label="t('userLogin.smartlockPassword')"
              :error="Boolean(unlockError)"
              :error-message="unlockError"
            />
            <div class="account-menu__unlock-actions">
              <q-btn flat dense no-caps :label="t('common.cancel')" @click="cancelUnlock" />
              <q-btn v-if="unlockPasskeys.length" flat dense no-caps type="button" color="primary" icon="key" :label="t('userLogin.usePasskey')" :disable="unlockBusy" @click="submitUnlockWithPasskey" />
              <q-btn unelevated dense no-caps color="primary" :label="t('userLogin.unlock')" :loading="unlockBusy" @click="submitUnlock" />
            </div>
          </form>
          <account-login-form
            :initial-username="username"
            :switch-hint="switchHint"
            :keychain-busy="keychainBusy"
            @login="onLoginRequest"
            @open-smartlock="openSmartlockDialog"
          />
          <div class="account-menu__rule" role="presentation" />
          <nav class="account-menu account-menu__guest-footer" :aria-label="t('userLogin.joinHiveAria')">
            <q-item clickable to="/start" class="account-menu__tile account-menu__tile--row" @click="closeMenu">
              <q-item-section avatar><q-icon name="school" aria-hidden="true" /></q-item-section>
              <q-item-section>{{ t('userLogin.newToHive') }}</q-item-section>
            </q-item>
            <q-item clickable to="/join" class="account-menu__tile account-menu__tile--row" @click="closeMenu">
              <q-item-section avatar><q-icon name="person_add" aria-hidden="true" /></q-item-section>
              <q-item-section>{{ t('userLogin.joinHive') }}</q-item-section>
            </q-item>
          </nav>
        </div>
      </template>

      <template v-else>
        <account-login-form
          show-cancel
          :initial-username="username"
          :switch-hint="switchHint"
          :keychain-busy="keychainBusy"
          @login="onLoginRequest"
          @open-smartlock="openSmartlockDialog"
          @cancel="cancelAddAccount"
        />
      </template>
      </q-card>
    </q-popup-proxy>
    <q-dialog v-model="settingsDialog">
      <settings @hide="settingsDialog = false" />
    </q-dialog>
  </q-btn>
  <SmartLockImportDialog
    v-model="smartlockDialog"
    :initial-username="smartlockUsername"
    :smartlock-timeout="smartlockTimeout"
    @imported="onSmartlockImportedFromDialog"
    @dismissed="reopenLoginMenu"
  />
  <q-dialog v-model="hiveauthDialog" persistent @before-hide="cancelHiveAuth">
    <q-card class="login-hiveauth-card">
      <q-card-section>
        <div class="login-hiveauth-title">HiveAuth</div>
        <div class="login-hiveauth-subtitle">
          {{ t('userLogin.hiveauthSubtitle') }}
        </div>
      </q-card-section>
      <q-card-section class="login-hiveauth-body">
        <div v-if="hiveauthError" class="login-hiveauth-error" role="alert">{{ hiveauthError }}</div>
        <template v-else-if="hiveauthResuming">
          <div class="login-hiveauth-wait">
            <q-spinner color="primary" size="32px" />
            <span aria-live="polite">{{ hiveauthStatusAnnouncement }}</span>
            <span aria-hidden="true">{{ hiveauthCountdown }}</span>
          </div>
        </template>
        <template v-else-if="!hiveauthQr && !hiveauthQrError">
          <div class="login-hiveauth-wait">
            <q-spinner color="primary" size="32px" />
            <span>{{ t('userLogin.hiveauthConnecting') }}</span>
          </div>
        </template>
        <template v-else>
          <img v-if="hiveauthQr" :src="hiveauthQr" :alt="t('userLogin.hiveauthQrAlt', { account: hiveauthAccount })" class="login-hiveauth-qr" />
          <p class="login-hiveauth-copy">
            {{ hiveauthQr ? t('userLogin.hiveauthScan') : t('userLogin.hiveauthOpenLink') }}
          </p>
          <p class="login-hiveauth-expiry">
            <span aria-live="polite">{{ hiveauthStatusAnnouncement }}</span>
            <span aria-hidden="true">{{ hiveauthCountdown }}</span>
          </p>
          <p v-if="hiveauthQrError" class="login-hiveauth-hint">{{ hiveauthQrError }}</p>
          <div class="login-hiveauth-actions">
            <a class="login-hiveauth-link" :href="hiveauthUri">{{ t('userLogin.openKeychain') }}</a>
            <q-btn flat dense no-caps icon="content_copy" :label="t('userLogin.copyLink')" @click="copyHiveAuthLink" />
          </div>
        </template>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn v-if="hiveauthError" flat no-caps color="primary" :label="t('common.retry')" @click="checkLoginHiveAuth(hiveauthAccount)" />
        <q-btn flat no-caps :label="t('common.cancel')" @click="cancelHiveAuth" />
      </q-card-actions>
    </q-card>
  </q-dialog>
  </span>
</template>
<style scoped>
.account-trigger {
  gap: 0.4rem;
  min-height: 36px;
  padding: 0 0.5rem 0 0.25rem;
  border-radius: var(--radius-pill);
  color: var(--c-text);
}

.account-trigger:hover {
  background: color-mix(in srgb, var(--c-text) 6%, transparent);
}

.account-trigger__avatar {
  border: 1px solid color-mix(in srgb, var(--c-text) 14%, transparent);
}

.account-trigger__name {
  max-width: 140px;
  overflow: hidden;
  font-size: var(--fs-sm);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-trigger__chevron {
  color: var(--c-text-subtle);
}

.login-card {
  display: flex;
  flex-direction: column;
  width: 300px;
  max-width: 94vw;
  max-height: min(84vh, 620px);
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  box-shadow: var(--shadow-pop);
}

.account-menu__head {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.8rem 0.9rem 0.7rem;
  border-bottom: 1px solid var(--border-subtle);
}

.account-menu__head--guest {
  border-bottom: 0;
  padding-bottom: 0;
}

.account-menu__avatar {
  flex: none;
  border: 1px solid color-mix(in srgb, var(--c-text) 12%, transparent);
}

.account-menu__ident {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.account-menu__name {
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.3;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

a.account-menu__name:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.account-menu__meta {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  overflow: hidden;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-menu__meta-info {
  flex: none;
  color: var(--c-text-faint);
  cursor: help;
}

.account-menu__voting {
  padding: 0.55rem 0.9rem 0.6rem;
  border-bottom: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.account-menu__voting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.3rem;
}

.account-menu__voting-label {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.account-menu__voting-value {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.account-menu__voting-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.account-menu__voting-meta span {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  white-space: nowrap;
}

.account-menu__body,
.account-menu--guest {
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
}

.account-menu__body {
  padding: 0.2rem 0 0.35rem;
}

.account-menu {
  display: flex;
  flex-direction: column;
}

.account-menu__heading {
  padding: 0.55rem 0.9rem 0.2rem;
  min-height: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.07em;
  line-height: 1.3;
  text-transform: uppercase;
}

.account-menu__heading-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  padding-right: 0.55rem;
}

.account-menu__heading-row .account-menu__heading {
  padding-right: 0;
}

.account-menu__saved-list {
  padding-bottom: 0.15rem;
}

.account-menu__more-row {
  display: flex;
  justify-content: center;
  padding: 0 0.45rem 0.1rem;
}

.account-menu .q-item.account-menu__add {
  margin-top: 0.1rem;
  color: var(--c-link);
}

.account-menu .q-item.account-menu__add .q-item__section--avatar .q-icon {
  color: var(--c-link);
}

.account-menu__unlock {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin: 0.15rem 0.5rem 0.45rem;
  padding: 0.5rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 32%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 7%, transparent);
}

.account-menu__unlock-title {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.account-menu__unlock-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.3rem;
}

.account-menu__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1px 2px;
  padding: 0 0.5rem;
}

.account-menu .q-item.account-menu__tile {
  min-height: 33px;
  padding: 3px 6px;
  border-radius: 6px;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  font-weight: 500;
  text-decoration: none;
}

.account-menu .q-item.account-menu__tile--row {
  margin: 0 0.5rem;
}

.account-menu .q-item.account-menu__tile--wide {
  grid-column: 1 / -1;
}

.account-menu .account-menu__tile .q-item__section--avatar {
  min-width: 27px;
  padding-right: 3px;
}

.account-menu .account-menu__tile .q-item__section--avatar .q-icon {
  color: var(--c-text-faint);
  font-size: 18px;
}

.account-menu .account-menu__tile .q-item__section:not(.q-item__section--avatar) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-menu .q-item.account-menu__tile:hover,
.account-menu .q-item.account-menu__tile:focus-visible {
  background: color-mix(in srgb, var(--c-link) 9%, transparent);
  color: var(--c-text-strong);
  text-decoration: none;
}

.account-menu .q-item.account-menu__tile:hover .q-icon,
.account-menu .q-item.account-menu__tile:focus-visible .q-icon,
.account-menu .q-item.account-menu__tile.q-router-link--active .q-icon {
  color: var(--c-link);
}

.account-menu .q-item.account-menu__tile.q-router-link--active {
  color: var(--c-link-hover);
}

.account-menu__rule {
  height: 1px;
  margin: 5px 0.9rem 1px;
  background: var(--border-subtle);
}

.account-menu__guest-footer {
  padding-bottom: 0.35rem;
}

.account-menu .q-item.account-menu__tile--danger,
.account-menu .q-item.account-menu__tile--danger .q-item__section--avatar .q-icon {
  color: var(--c-negative);
}

.account-menu .q-item.account-menu__tile--danger:hover,
.account-menu .q-item.account-menu__tile--danger:focus-visible {
  background: color-mix(in srgb, var(--c-negative) 10%, transparent);
  color: var(--c-negative);
}

.account-menu .q-item.account-menu__tile--danger:hover .q-icon,
.account-menu .q-item.account-menu__tile--danger:focus-visible .q-icon {
  color: var(--c-negative);
}

.account-menu .q-item.account-menu__tile--warning {
  margin: 0.15rem 0.5rem 0.25rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 34%, transparent);
  background: color-mix(in srgb, var(--c-warning) 7%, transparent);
  color: var(--c-warning-soft);
}

.account-menu .q-item.account-menu__tile--warning .q-item__section--avatar .q-icon {
  color: var(--c-warning);
}

.account-menu .q-item.account-menu__tile--warning .q-item__label--caption {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  white-space: normal;
}

.account-menu .q-item.account-menu__tile--warning:hover,
.account-menu .q-item.account-menu__tile--warning:focus-visible {
  background: color-mix(in srgb, var(--c-warning) 12%, transparent);
  color: var(--c-text-strong);
}

.login-smartlock-status {
  margin: 0.2rem 0.5rem 0.35rem;
  padding: 6px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  text-align: left;
}

.login-smartlock-status .q-item__section--avatar {
  min-width: 27px;
  padding-right: 3px;
}

.login-smartlock-status .q-item__section--avatar .q-icon {
  font-size: 19px;
}

.login-smartlock-status :deep(.q-item__label) {
  text-align: left;
}

.login-smartlock-status :deep(.q-item__label:not(.q-item__label--caption)) {
  font-size: var(--fs-sm);
  font-weight: 500;
}

.login-smartlock-status :deep(.q-item__label--caption) {
  margin-top: 2px;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.login-hiveauth-card {
  width: 380px;
  max-width: 92vw;
}

.login-hiveauth-title {
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  text-align: center;
}

.login-hiveauth-subtitle {
  margin-top: 0.2rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.4;
  text-align: center;
}

.login-hiveauth-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
  text-align: center;
}

.login-hiveauth-wait {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
  padding: 1.2rem 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.login-hiveauth-qr {
  width: 240px;
  height: 240px;
  padding: 8px;
  border-radius: var(--radius-md);
  background: #fff;
}

.login-hiveauth-copy,
.login-hiveauth-expiry,
.login-hiveauth-hint {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.login-hiveauth-expiry {
  color: var(--c-text-subtle);
  font-variant-numeric: tabular-nums;
}

.login-hiveauth-hint {
  color: var(--c-warning);
}

.login-hiveauth-error {
  padding: 0.5rem 0.65rem;
  border-radius: 6px;
  background: color-mix(in srgb, var(--c-negative) 12%, transparent);
  color: var(--c-negative);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.login-hiveauth-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
}

.login-hiveauth-link {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-text) 18%, transparent);
  border-radius: var(--radius-pill);
  color: var(--c-text);
  font-size: var(--fs-xs);
  text-decoration: none;
}

.login-hiveauth-link:hover {
  background: color-mix(in srgb, var(--c-text) 6%, transparent);
}

@media (max-width: 599px) {
  .account-trigger {
    padding: 0;
  }
}
</style>
<script>
import { defineAsyncComponent } from 'vue'
import { copyToClipboard } from 'quasar'
import AccountLoginForm from 'components/account/AccountLoginForm.vue'
import SmartLockImportDialog from 'components/account/SmartLockImportDialog.vue'
import SavedAccountList from 'components/account/SavedAccountList.vue'
import { apiGetMedianHistoryPrice, apiGetRecoveryRequest, apiGetRewardFund } from 'src/services/api'
import { clearAllSessions as clearAllHiveAuthSessions, clearPending, clearSession as clearHiveAuthSession, loadPending, loadSession as loadHiveAuthSession } from 'src/services/hiveauth/session'
import {
  KEYCHAIN_INJECTION_TIMEOUT_MS,
  KEYCHAIN_RESPONSE_TIMEOUT_MS,
  requestHiveKeychain
} from 'src/services/hiveKeychain'
import {
  forgetSavedLogin,
  isRememberingAccounts,
  readSavedLogins,
  rememberAccountLogin,
  removeSavedLoginMethod,
  savedAccountsFor
} from 'src/services/savedLogins'
import { estimateVoteValueUsd, formatRecharge, formatVoteValue, vpRechargeSeconds } from 'src/services/voteValue'
import { accountRouteTarget } from 'src/utils/accountRoute'
import ProfileAvatar from 'components/ProfileAvatar.vue'
import { isValidAccountName } from 'src/services/hive/hiveNames'
import { t } from 'src/i18n'

// Settings is a large dialog and is not needed until the menu opens it.
const settings = defineAsyncComponent(() => import('components/SettingsPanel.vue'))

// SmartLock pulls in the legacy SJCL compatibility path and the signing stack.
// Keep it out of the initial shell; the account menu is the first surface that
// needs it.
let smartlockPromise = null
function loadSmartlock () {
  return (smartlockPromise ||= import('components/smartlock/index.js').then(module => module.default))
}

// HiveAuth pulls in the Web Crypto/MD5 signing adapter. Load it only when the
// user actually chooses HiveAuth.
let hiveauthPromise = null
function loadHiveAuth () {
  return (hiveauthPromise ||= import('src/services/hiveauth').then(module => module.default))
}

// Vault pending checks pull in the reader crypto/chain stack. Load them only
// when the account menu actually opens, never in the initial shell.
let vaultPendingPromise = null
function loadVaultPending () {
  return (vaultPendingPromise ||= import('src/services/vault/vaultPending'))
}

export default {
  name: 'userLogin',
  props: [],
  components: { ProfileAvatar, settings, AccountLoginForm, SmartLockImportDialog, SavedAccountList },
  data () {
    return {
      username: '',
      savedLogins: readSavedLogins(),
      savedUsersSmartLock: [],
      smartlockStates: {},
      hiveauthSessions: {},
      smartlockLoading: false,
      addingAccount: false,
      switchHint: '',
      settingsDialog: false,
      smartlockDialog: false,
      smartlockUsername: '',
      smartlockReturnToAdd: false,
      smartlockUnlocked: false,
      unlockTarget: '',
      unlockPassword: '',
      unlockPasskeys: [],
      unlockBusy: false,
      unlockError: '',
      rewardFund: null,
      medianHistory: null,
      votingStatsLoaded: false,
      hiveauthDialog: false,
      hiveauthAccount: '',
      hiveauthBusy: false,
      keychainBusy: false,
      keychainAttempt: 0,
      hiveauthError: '',
      hiveauthQr: '',
      hiveauthQrError: '',
      hiveauthUri: '',
      hiveauthExpiresAt: 0,
      hiveauthClock: Date.now(),
      hiveauthTimer: null,
      hiveauthExpiryTimer: null,
      hiveauthController: null,
      hiveauthStatus: null,
      hiveauthResuming: false,
      vaultPending: 0,
      recoveryRequest: null,
      recoveryRequestBusy: false
    }
  },
  computed: {
    loggedInUser: {
      get () { return this.$hiveStore.user.username },
      set (val) {
        this.$hiveStore.updateLoggedInUser(val)
      }
    },
    loginType: {
      get () { return this.$hiveStore.user.loginType },
      set (val) {
        this.$hiveStore.updateLoginType(val)
      }
    },
    smartlockTimeout () {
      const minutes = Number(this.$hiveStore.user?.settings?.smartlockSessionMinutes)
      return Number.isFinite(minutes) && minutes > 0 ? minutes : 15
    },
    smartlockTimeoutMs () {
      return this.smartlockTimeout * 60 * 1000
    },
    savedAccounts () {
      return savedAccountsFor(this.savedLogins, this.savedUsersSmartLock, this.loggedInUser)
        .map(record => ({
          ...record,
          smartlockUnlocked: Boolean(this.smartlockStates[record.username]),
          hiveauthReady: Boolean(this.hiveauthSessions[record.username])
        }))
    },
    otherAccounts () {
      return this.savedAccounts.filter(account => !account.isCurrent)
    },
    visibleAccounts () {
      if (!this.loggedInUser) return this.savedAccounts
      return this.otherAccounts.slice(0, 4)
    },
    hiddenAccountCount () {
      if (!this.loggedInUser) return 0
      return Math.max(0, this.otherAccounts.length - this.visibleAccounts.length)
    },
    votePower: function () {
      if (this.account !== undefined) {
        var secondsago = (new Date() - new Date(this.account.last_vote_time + 'Z')) / 1000
        var vpow = this.account.voting_power + (10000 * secondsago / 432000)
        return parseFloat(Math.min(vpow / 100, 100).toFixed(2))
      } else {
        return null
      }
    },
    fullVoteValue () {
      return estimateVoteValueUsd({
        account: this.account,
        rewardFund: this.rewardFund,
        medianHistory: this.medianHistory,
        votingPower: this.votePower
      })
    },
    fullVoteLabel () {
      if (!this.votingStatsLoaded) return '…'
      return formatVoteValue(this.fullVoteValue)
    },
    rechargeLabel () {
      if (this.votePower === null) return '—'
      return formatRecharge(vpRechargeSeconds(this.votePower))
    },
    loginTypeLabel () {
      if (this.loginType === 'smartlock') return t('userLogin.loginType.smartlock')
      if (this.loginType === 'keychain') return t('userLogin.loginType.keychain')
      if (this.loginType === 'hiveauth') return t('userLogin.loginType.hiveauth')
      return t('userLogin.loginType.account')
    },
    hiveauthSecondsLeft () {
      if (!this.hiveauthExpiresAt) return 0
      return Math.max(0, Math.ceil((this.hiveauthExpiresAt - this.hiveauthClock) / 1000))
    },
    hiveauthStatusAnnouncement () {
      if (this.hiveauthStatus?.state === 'reconnecting') {
        const attempt = this.hiveauthStatus.attempt ? t('userLogin.hiveauthAttempt', { attempt: this.hiveauthStatus.attempt }) : ''
        return t('userLogin.hiveauthReconnecting', { attempt })
      }
      if (this.hiveauthStatus?.state === 'resumed') {
        return t('userLogin.hiveauthConnected')
      }
      if (this.hiveauthStatus?.state === 'expired') return t('userLogin.hiveauthExpired')
      return t('userLogin.hiveauthWaiting')
    },
    hiveauthCountdown () {
      if (!this.hiveauthExpiresAt || this.hiveauthStatus?.state === 'expired') return ''
      return t('userLogin.hiveauthCountdown', { seconds: this.hiveauthSecondsLeft })
    },
    menuLinks () {
      const user = this.loggedInUser
      if (!user) return []
      const pending = Number(this.vaultPending) || 0
      const pendingLabel = pending
        ? t('userLogin.vaultSubscribers', { count: pending })
        : ''
      const recoveryBadge = this.recoveryRequestActive ? '!' : ''
      return [
        { titleKey: 'userLogin.menu.feed', icon: 'rss_feed', to: this.linkFeed(user) },
        { titleKey: 'userLogin.menu.blog', icon: 'menu_book', to: this.linkBlog(user) },
        { titleKey: 'userLogin.menu.blogSettings', icon: 'web', to: '/customise/blog?account=' + user },
        { titleKey: 'userLogin.menu.vaultDashboard', icon: 'lock', to: '/settings/blog/vault?account=' + user, badge: pending || '', badgeLabel: pendingLabel },
        { titleKey: 'userLogin.menu.posts', icon: 'library_books', to: this.linkPosts(user) },
        { titleKey: 'userLogin.menu.communities', icon: 'forum', to: this.linkCommunities(user) },
        { titleKey: 'userLogin.menu.replies', icon: 'comment', to: this.linkReplies(user) },
        { titleKey: 'userLogin.menu.savedPosts', icon: 'bookmark', to: '/saved' },
        { titleKey: 'userLogin.menu.profile', icon: 'perm_identity', to: this.getAccountLink(user) },
        { titleKey: 'userLogin.menu.memberships', icon: 'workspace_premium', to: '/subscriptions?account=' + user },
        { titleKey: 'userLogin.menu.wallet', icon: 'account_balance', to: this.getWalletLink(user) },
        { titleKey: 'userLogin.menu.internalMarket', icon: 'store', to: '/market' },
        { titleKey: 'userLogin.menu.crossChainSwap', icon: 'currency_exchange', to: '/swap' },
        { titleKey: 'userLogin.menu.recoveryCheck', icon: 'health_and_safety', to: '/recovery', badge: recoveryBadge, badgeLabel: this.recoveryRequestActive ? this.recoveryRequestLabel : '' }
      ]
    },
    recoveryRequestActive () {
      return Boolean(this.recoveryRequest && !this.recoveryRequest.expired)
    },
    recoveryRequestLabel () {
      if (!this.recoveryRequestActive) return ''
      const hours = Math.max(1, Math.ceil(this.recoveryRequest.hoursLeft || 0))
      return t('userLogin.recoveryExpires', { hours })
    },
    account: {
      cache: false,
      get () {
        return this.$hiveStore.accounts[this.loggedInUser]
      }
    }
  },
  watch: {
    loggedInUser (value) {
      if (value) this.refreshRecoveryRequest()
      else this.recoveryRequest = null
    }
  },
  methods: {
    t,
    openLoginMenu (event) {
      const detail = event?.detail || {}
      if (this.loggedInUser) {
        if (detail.addAccount) {
          this.addingAccount = true
          this.username = ''
        } else if (!detail.switch) {
          return
        }
      }
      this.$refs.menu?.show?.()
    },
    async onMenuOpen () {
      this.loadSavedLogins()
      await this.loadSmartlockUsers()
      this.refreshSmartlockStatus()
      this.refreshVotingStats()
      this.refreshVaultPending()
      this.refreshRecoveryRequest()
      this.refreshHiveAuthSessions()
    },
    onMenuClose () {
      this.unlockTarget = ''
      this.unlockPassword = ''
      this.unlockError = ''
      this.addingAccount = false
      this.switchHint = ''
      this.username = ''
    },
    loadSavedLogins () {
      this.savedLogins = readSavedLogins()
    },
    onSavedLoginsStorage (event) {
      if (!event?.key || String(event.key).includes('savedLogins') || event.key === 'savedUsers') {
        this.loadSavedLogins()
        this.refreshHiveAuthSessions()
      }
    },
    async refreshRecoveryRequest () {
      const user = this.loggedInUser
      if (!user) {
        this.recoveryRequest = null
        return
      }
      this.recoveryRequestBusy = true
      try {
        const raw = await apiGetRecoveryRequest(user)
        if (this.loggedInUser !== user) return
        const { normalizeRecoveryRequest } = await import('src/services/account/accountRecovery')
        this.recoveryRequest = normalizeRecoveryRequest(raw)
      } catch {
        if (this.loggedInUser !== user) return
        this.recoveryRequest = null
      } finally {
        if (this.loggedInUser === user) this.recoveryRequestBusy = false
      }
    },
    async refreshVaultPending () {
      const user = this.loggedInUser
      if (!user) {
        this.vaultPending = 0
        return
      }
      try {
        const module = await loadVaultPending()
        const pending = await module.getPendingGrantCount(user)
        if (this.loggedInUser !== user) return
        this.vaultPending = pending
      } catch {
        if (this.loggedInUser === user) this.vaultPending = 0
      }
    },
    async loadSmartlockUsers () {
      this.smartlockLoading = true
      try {
        const smartlock = await loadSmartlock()
        this.savedUsersSmartLock = smartlock.allAccounts()
        this.refreshSmartlockStates(smartlock)
      } catch (error) {
        console.error('Failed to load SmartLock accounts', error)
      } finally {
        this.smartlockLoading = false
      }
    },
    refreshSmartlockStates (smartlock = null) {
      const apply = module => {
        const states = {}
        for (const username of this.savedUsersSmartLock) {
          states[username] = module.isAccountUnlocked(username, this.smartlockTimeoutMs)
        }
        this.smartlockStates = states
      }
      if (smartlock) apply(smartlock)
      else loadSmartlock().then(apply).catch(() => {})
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
    async refreshVotingStats () {
      if (!this.loggedInUser) return
      try {
        const [fund, median] = await Promise.all([
          this.rewardFund || apiGetRewardFund('post'),
          this.medianHistory || apiGetMedianHistoryPrice()
        ])
        if (fund) this.rewardFund = fund
        if (median) this.medianHistory = median
      } catch (error) {
        console.error('Failed to load vote value data', error)
      } finally {
        this.votingStatsLoaded = true
      }
    },
    closeMenu () {
      this.$refs.menu?.hide?.()
    },
    openSettings () {
      this.closeMenu()
      this.settingsDialog = true
    },
    startAddAccount () {
      this.addingAccount = true
      this.username = ''
      this.switchHint = ''
    },
    cancelAddAccount () {
      this.addingAccount = false
      this.username = ''
      this.switchHint = ''
    },
    onLoginRequest ({ username, method }) {
      if (method === 'smartlock') this.checkLoginSmartLock(username)
      else if (method === 'hiveauth') this.checkLoginHiveAuth(username)
      else this.checkLoginKeychain(username)
    },
    openSmartlockDialog ({ username } = {}) {
      this.smartlockUsername = username || ''
      this.smartlockReturnToAdd = this.addingAccount
      this.closeMenu()
      this.smartlockDialog = true
    },
    onSmartlockImportedFromDialog (username) {
      this.smartlockDialog = false
      this.onSmartlockImported(username)
    },
    reopenLoginMenu () {
      // Return to the account menu after a setup cancel, keeping the username
      // the reader already typed and the "add another account" context. Wait
      // for the dialog's focus trap to finish hiding so the popup can take
      // focus back cleanly.
      this.username = this.smartlockUsername || this.username
      const returnToAdd = this.smartlockReturnToAdd
      this.smartlockReturnToAdd = false
      setTimeout(() => {
        if (returnToAdd) this.addingAccount = true
        this.$refs.menu?.show?.()
      }, 160)
    },
    onSmartlockImported (username) {
      this.loadSavedLogins()
      this.savedUsersSmartLock = []
      this.loadSmartlockUsers().then(() => this.checkLoginSmartLock(username))
    },
    forgetAccount (account) {
      const username = account.username
      const forgot = forgetSavedLogin(username)
      this.loadSavedLogins()
      if (!forgot) return
      this.$q.notify({
        message: t('userLogin.removedAccount', { username }),
        caption: account.hasSmartlockKeys ? t('userLogin.smartlockKeysRemain') : undefined,
        icon: 'visibility_off',
        position: 'top',
        timeout: 4000
      })
    },
    removeSmartlockKeys (account) {
      const username = account.username
      this.$q.dialog({
        title: t('userLogin.removeKeysTitle'),
        message: t('userLogin.removeKeysMessage', { username }),
        cancel: true,
        persistent: true,
        ok: { label: t('userLogin.removeKeysOk'), color: 'negative', noCaps: true }
      }).onOk(async () => {
        try {
          const smartlock = await loadSmartlock()
          await smartlock.removeAccount(username)
          this.savedUsersSmartLock = smartlock.allAccounts()
          this.refreshSmartlockStates(smartlock)
          if (this.loggedInUser === username && this.loginType === 'smartlock') {
            await this.logout()
            this.$q.notify({
              message: t('userLogin.smartlockKeysRemovedSignedOut', { username }),
              color: 'orange',
              icon: 'lock',
              position: 'top'
            })
            return
          }
          removeSavedLoginMethod(username, 'smartlock')
          this.loadSavedLogins()
          this.$q.notify({
            message: t('userLogin.smartlockKeysRemoved', { username }),
            icon: 'delete_forever',
            position: 'top'
          })
        } catch {
          this.$q.notify({ type: 'negative', message: t('userLogin.removeKeysError', { username }) })
        }
      })
    },
    async refreshSmartlockStatus () {
      if (!this.loggedInUser || this.loginType !== 'smartlock') {
        this.smartlockUnlocked = false
        return
      }
      try {
        const smartlock = await loadSmartlock()
        this.smartlockUnlocked = smartlock.isAccountUnlocked(this.loggedInUser, this.smartlockTimeoutMs)
        this.refreshSmartlockStates(smartlock)
      } catch {
        this.smartlockUnlocked = false
      }
    },
    async lockSmartlock () {
      if (!this.loggedInUser) return
      const smartlock = await loadSmartlock()
      smartlock.lockAccount(this.loggedInUser)
      this.smartlockUnlocked = false
      this.refreshSmartlockStates(smartlock)
      this.$q.notify({
        message: t('userLogin.smartlockLockedToast'),
        color: 'orange',
        icon: 'lock',
        position: 'top'
      })
    },
    askUnlock (user) {
      if (!user) return
      const target = String(user).toLowerCase()
      this.unlockTarget = target
      this.unlockPassword = ''
      this.unlockPasskeys = []
      this.unlockError = ''
      this.$refs.menu?.show?.()
      this.$nextTick(() => this.$refs.unlockInput?.focus?.())
      loadSmartlock().then(smartlock => {
        if (this.unlockTarget !== target) return
        this.unlockPasskeys = smartlock.listPasskeySlots(target)
      }).catch(() => {})
    },
    cancelUnlock () {
      this.unlockTarget = ''
      this.unlockPassword = ''
      this.unlockPasskeys = []
      this.unlockError = ''
    },
    async completeSmartlockUnlock (user, smartlock) {
      this.unlockTarget = ''
      this.unlockPassword = ''
      this.unlockPasskeys = []
      this.unlockError = ''
      this.smartlockStates = { ...this.smartlockStates, [user]: true }
      if (user === this.loggedInUser) {
        this.smartlockUnlocked = true
        this.refreshSmartlockStates(smartlock)
      } else {
        await this.completeLogin(user, 'smartlock')
      }
    },
    async submitUnlock () {
      const user = this.unlockTarget
      if (!user || this.unlockBusy) return
      const password = this.unlockPassword
      if (!password) {
        this.unlockError = t('userLogin.enterPassword')
        return
      }
      this.unlockBusy = true
      this.unlockError = ''
      try {
        const smartlock = await loadSmartlock()
        await smartlock.unlockAccount(user, password, false)
        await this.completeSmartlockUnlock(user, smartlock)
      } catch {
        this.unlockError = t('userLogin.unlockFailed', { username: user })
      } finally {
        this.unlockPassword = ''
        this.unlockBusy = false
      }
    },
    async submitUnlockWithPasskey () {
      const user = this.unlockTarget
      if (!user || this.unlockBusy) return
      this.unlockBusy = true
      this.unlockError = ''
      try {
        const smartlock = await loadSmartlock()
        await smartlock.unlockAccountWithPasskey(user)
        await this.completeSmartlockUnlock(user, smartlock)
      } catch (error) {
        this.unlockError = error?.message || t('userLogin.unlockPasskeyFailed', { username: user })
      } finally {
        this.unlockPassword = ''
        this.unlockBusy = false
      }
    },
    getAccountLink (user) { return '/@' + user },
    getWalletLink (user) { return '/@' + user + '/wallet' },
    async checkLoginSmartLock (user) {
      const account = String(user || '').trim().replace(/^@/, '').toLowerCase()
      if (!account) return
      const smartlock = await loadSmartlock()
      if (smartlock.isAccountUnlocked(account, this.smartlockTimeoutMs)) {
        this.smartlockUnlocked = true
        this.smartlockStates = { ...this.smartlockStates, [account]: true }
        await this.completeLogin(account, 'smartlock')
      } else {
        this.smartlockUnlocked = false
        this.askUnlock(account)
      }
    },
    selectSavedAccount (account) {
      if (!account || account.isCurrent) return
      this.switchToAccount(account)
    },
    switchToAccount (account) {
      if (!account) return
      const method = account.methods?.includes(account.lastMethod)
        ? account.lastMethod
        : account.methods?.[0]
      this.switchWithMethod({ account, method })
    },
    switchWithMethod ({ account, method } = {}) {
      const username = String(account?.username || '').trim().toLowerCase()
      if (!username || username === this.loggedInUser) return
      const preferred = method || account?.lastMethod || account?.methods?.[0]
      if (this.hiveauthBusy) this.cancelHiveAuth()
      if (preferred === 'smartlock') return this.checkLoginSmartLock(username)
      if (preferred === 'hiveauth') return this.checkLoginHiveAuth(username)
      return this.checkLoginKeychain(username)
    },
    openInNewTab (account) {
      if (!account?.username) return
      const target = this.$router.resolve({
        path: '/',
        query: { switch: account.username, method: account.lastMethod || '' }
      })
      this.closeMenu()
      window.open(target.href, '_blank', 'noopener,noreferrer')
    },
    async completeLogin (user, method, { silent = false } = {}) {
      const account = String(user || '').trim().replace(/^@/, '').toLowerCase()
      if (!isValidAccountName(account)) return
      this.keychainAttempt += 1
      const previous = String(this.loggedInUser || '').toLowerCase()
      const switching = Boolean(previous && previous !== account)
      if (this.hiveauthBusy && this.hiveauthAccount && this.hiveauthAccount !== account) {
        this.cancelHiveAuth()
      }

      this.loggedInUser = account
      this.loginType = method
      if (isRememberingAccounts()) rememberAccountLogin(account, method)
      this.loadSavedLogins()
      this.addingAccount = false
      this.username = ''
      this.switchHint = ''
      this.unlockTarget = ''
      this.unlockPassword = ''

      if (method === 'hiveauth') {
        this.restoreHiveAuthSession()
      } else if (this.hiveauthExpiryTimer) {
        clearTimeout(this.hiveauthExpiryTimer)
        this.hiveauthExpiryTimer = null
      }

      if (switching) {
        // A switch is not a logout: other SmartLock/HiveAuth sessions stay in
        // memory. The creator vault and v4v session are still scoped to one
        // identity and must be re-established for the incoming account.
        this.lockCreatorVaultOnLogout()
        window.dispatchEvent(new CustomEvent('hive:auth-logout'))
        this.routeToAccount(previous, account)
      }

      await this.refreshSmartlockStatus()
      this.refreshHiveAuthSessions()
      this.$hiveStore.getAccount(account, { force: true })
      this.closeMenu()

      if (switching && !silent) {
        this.$q.notify({
          message: t('userLogin.switchedTo', { account }),
          caption: this.loginTypeLabel,
          icon: 'swap_horiz',
          position: 'top',
          timeout: 2500
        })
      } else if (!switching && !silent) {
        this.$q.notify({
          message: t('userLogin.signedInAs', { account }),
          caption: this.loginTypeLabel,
          icon: 'login',
          position: 'top',
          timeout: 2500
        })
      }
    },
    routeToAccount (previous, next) {
      const target = accountRouteTarget(
        { path: this.$route?.path, query: this.$route?.query, hash: this.$route?.hash },
        previous,
        next
      )
      if (!target) return
      this.$router?.replace?.(target).catch(() => {})
    },
    async checkLoginKeychain (user) {
      const account = String(user || '').trim().replace(/^@/, '').toLowerCase()
      if (!account || this.keychainBusy) return
      const attempt = ++this.keychainAttempt
      this.keychainBusy = true
      let result
      try {
        result = await requestHiveKeychain(
          'requestSignBuffer',
          [account, 'banksia.io login for ' + account, 'Posting'],
          {
            waitMs: KEYCHAIN_INJECTION_TIMEOUT_MS,
            timeoutMs: KEYCHAIN_RESPONSE_TIMEOUT_MS,
            onLateResult: lateResult => {
              if (this.keychainAttempt !== attempt) return
              void this.handleKeychainLoginResult(account, lateResult, attempt)
            }
          }
        )
      } catch (error) {
        console.error('Hive Keychain login failed', error)
        this.$q.notify({ type: 'negative', message: t('userLogin.keychainLoginFailed'), position: 'top' })
        return
      } finally {
        if (this.keychainAttempt === attempt) this.keychainBusy = false
      }
      await this.handleKeychainLoginResult(account, result, attempt)
    },
    async handleKeychainLoginResult (account, result, attempt) {
      if (this.keychainAttempt !== attempt) return
      const { success, msg, cancel, notInstalled, notActive, timedOut, unavailable } = result || {}
      if (success) {
        await this.completeLogin(account, 'keychain')
        return
      }
      if (cancel) return
      if (notInstalled) {
        this.openKeychainInstallPage()
      } else if (timedOut || unavailable) {
        this.$q.notify({
          type: 'warning',
          message: timedOut
            ? t('userLogin.keychainNoRespondUnlock')
            : (msg || t('userLogin.keychainNoRespondReload')),
          position: 'top',
          timeout: 10000
        })
      } else if (notActive) {
        this.$q.notify({
          type: 'warning',
          message: t('userLogin.keychainAllow'),
          position: 'top',
          timeout: 6000
        })
      } else {
        this.$q.notify({ type: 'negative', message: msg || t('userLogin.keychainNotApproved'), position: 'top' })
      }
    },
    async checkLoginHiveAuth (user) {
      const account = String(user || '').trim().replace(/^@/, '').toLowerCase()
      if (!account || this.hiveauthBusy) return
      const existing = loadHiveAuthSession(account)
      if (existing) {
        await this.completeLogin(account, 'hiveauth')
        this.scheduleHiveAuthExpiry(existing)
        this.$q.notify({
          message: t('userLogin.hiveauthContinuing', { account }),
          caption: t('userLogin.hiveauthContinuingCaption'),
          icon: 'smartphone',
          position: 'top',
          timeout: 4000
        })
        return
      }
      const wasLoggedIn = Boolean(this.loggedInUser)
      this.hiveauthAccount = account
      this.hiveauthError = ''
      this.hiveauthQr = ''
      this.hiveauthQrError = ''
      this.hiveauthUri = ''
      this.hiveauthExpiresAt = 0
      this.hiveauthDialog = true
      this.hiveauthBusy = true
      this.startHiveAuthClock()
      const controller = new AbortController()
      this.hiveauthController = controller
      try {
        const hiveauth = await loadHiveAuth()
        if (!hiveauth.isAvailable()) {
          throw new Error(t('userLogin.hiveauthUnsupported'))
        }
        // HAS already validates key ownership during registration. The signed
        // challenge is kept in the response for future local verification
        // without adding another approval step.
        const challenge = 'banksia.io login for ' + account + ' at ' + new Date().toISOString()
        const session = await hiveauth.authenticate(account, {
          signal: controller.signal,
          challenge,
          onPayload: payload => this.prepareHiveAuthPayload(payload),
          onStatus: status => this.applyHiveAuthStatus(status)
        })
        this.hiveauthDialog = false
        await this.completeLogin(account, 'hiveauth')
        this.scheduleHiveAuthExpiry(session)
        if (!wasLoggedIn) {
          this.$q.notify({
            type: 'positive',
            message: t('userLogin.hiveauthSignedIn'),
            icon: 'smartphone',
            position: 'top',
            timeout: 6000
          })
        }
      } catch (error) {
        if (error?.code === 'cancelled') return
        this.hiveauthError = error?.message || t('userLogin.hiveauthLoginFailed')
        this.$q.notify({
          type: 'negative',
          message: this.hiveauthError,
          position: 'top'
        })
      } finally {
        this.hiveauthBusy = false
        this.hiveauthStatus = null
        if (this.hiveauthController === controller) this.hiveauthController = null
        this.stopHiveAuthClock()
      }
    },
    applyHiveAuthStatus (status) {
      this.hiveauthStatus = status
      if (status?.expiresAt) this.hiveauthExpiresAt = status.expiresAt
    },
    async inspectInterruptedHiveAuth () {
      const pending = loadPending({ includeExpired: true })
      if (!pending) return
      if (pending.expire <= Date.now()) {
        clearPending(pending.uuid)
        const isLogin = pending.kind === 'login'
        this.$q.notify({
          type: 'warning',
          icon: 'smartphone',
          message: isLogin
            ? t('userLogin.pendingLoginExpired')
            : t('userLogin.pendingRequestExpired'),
          caption: isLogin
            ? t('userLogin.pendingLoginRestart')
            : pending.kind === 'sign'
              ? t('userLogin.pendingSignCheck')
              : t('userLogin.pendingRetry'),
          position: 'top',
          timeout: 8000
        })
        return
      }
      if (pending.kind !== 'login') {
        clearPending(pending.uuid)
        this.$q.notify({
          type: 'warning',
          icon: 'smartphone',
          message: t('userLogin.requestInterrupted'),
          caption: pending.kind === 'sign'
            ? t('userLogin.interruptedSignCheck')
            : t('userLogin.interruptedRetry'),
          position: 'top',
          timeout: 10000
        })
        return
      }
      await this.resumeHiveAuthLogin(pending)
    },
    async resumeHiveAuthLogin (pending) {
      if (this.hiveauthBusy || this.hiveauthResuming) return
      this.hiveauthResuming = true
      this.hiveauthBusy = true
      this.hiveauthAccount = pending.account
      this.hiveauthError = ''
      this.hiveauthQr = ''
      this.hiveauthQrError = ''
      this.hiveauthUri = ''
      this.hiveauthExpiresAt = pending.expire
      this.hiveauthStatus = { state: 'reconnecting', attempt: 0, expiresAt: pending.expire }
      this.hiveauthDialog = true
      this.startHiveAuthClock()
      const controller = new AbortController()
      this.hiveauthController = controller
      try {
        const hiveauth = await loadHiveAuth()
        const session = await hiveauth.resumeAuthentication(pending.account, {
          signal: controller.signal,
          onStatus: status => this.applyHiveAuthStatus(status)
        })
        if (!session) {
          this.hiveauthError = t('userLogin.resumeExpired')
          this.hiveauthDialog = false
          this.$q.notify({
            type: 'warning',
            message: this.hiveauthError,
            icon: 'schedule',
            position: 'top',
            timeout: 6000
          })
          return
        }
        this.hiveauthDialog = false
        await this.completeLogin(pending.account, 'hiveauth', { silent: true })
        this.scheduleHiveAuthExpiry(session)
        this.$q.notify({
          type: 'positive',
          message: t('userLogin.loginResumed'),
          caption: t('userLogin.loginResumedCaption'),
          icon: 'smartphone',
          position: 'top',
          timeout: 6000
        })
      } catch (error) {
        if (error?.code === 'cancelled') return
        this.hiveauthError = error?.message || t('userLogin.resumeFailed')
      } finally {
        if (this.hiveauthController === controller) this.hiveauthController = null
        this.hiveauthResuming = false
        this.hiveauthBusy = false
        this.hiveauthStatus = null
        this.stopHiveAuthClock()
      }
    },
    prepareHiveAuthPayload (payload) {
      this.hiveauthExpiresAt = Number(payload.expire) || Date.now() + 60000
      this.hiveauthUri = payload.uri || ''
      this.hiveauthQrError = ''
      import('uqr').then(({ renderSVG }) => {
        if (!this.hiveauthDialog || this.hiveauthUri !== payload.uri) return
        this.hiveauthQr = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
          renderSVG(payload.uri, { ecc: 'M', pixelSize: 6, border: 2 })
        )
      }).catch(() => {
        if (this.hiveauthDialog) {
          this.hiveauthQrError = t('userLogin.qrFailed')
        }
      })
    },
    startHiveAuthClock () {
      this.stopHiveAuthClock()
      this.hiveauthClock = Date.now()
      this.hiveauthTimer = setInterval(() => {
        this.hiveauthClock = Date.now()
      }, 1000)
    },
    stopHiveAuthClock () {
      if (this.hiveauthTimer) clearInterval(this.hiveauthTimer)
      this.hiveauthTimer = null
    },
    async copyHiveAuthLink () {
      try {
        await copyToClipboard(this.hiveauthUri)
        this.$q.notify({
          message: t('userLogin.copiedLink'),
          color: 'primary',
          icon: 'content_copy',
          position: 'top',
          timeout: 2000
        })
      } catch {
        this.$q.notify({
          type: 'negative',
          message: t('userLogin.copyLinkFailed'),
          position: 'top'
        })
      }
    },
    cancelHiveAuth () {
      this.hiveauthController?.abort()
      this.hiveauthController = null
      this.hiveauthDialog = false
      this.hiveauthQr = ''
      this.hiveauthQrError = ''
      this.hiveauthUri = ''
      this.hiveauthError = ''
      this.hiveauthExpiresAt = 0
      this.stopHiveAuthClock()
    },
    restoreHiveAuthSession () {
      if (this.loginType !== 'hiveauth' || !this.loggedInUser) return
      const session = loadHiveAuthSession(this.loggedInUser)
      if (session) {
        this.scheduleHiveAuthExpiry(session)
        return
      }
      this.expireHiveAuthSession()
    },
    scheduleHiveAuthExpiry (session) {
      if (this.hiveauthExpiryTimer) clearTimeout(this.hiveauthExpiryTimer)
      this.hiveauthExpiryTimer = null
      const expire = Number(session?.expire)
      if (!Number.isFinite(expire) || expire <= 0) return
      const delay = Math.max(0, expire - Date.now())
      this.hiveauthExpiryTimer = setTimeout(() => this.expireHiveAuthSession(), Math.min(delay, 2 ** 31 - 1))
    },
    expireHiveAuthSession () {
      if (this.loginType !== 'hiveauth' || !this.loggedInUser) return
      const account = this.loggedInUser
      this.hiveauthExpiryTimer = null
      this.cancelHiveAuth()
      // Only this account's HiveAuth session expired. Other saved identities may
      // still have a usable in-memory session for a later switch.
      clearHiveAuthSession(account)
      this.keychainAttempt += 1
      this.keychainBusy = false
      this.loggedInUser = ''
      this.loginType = ''
      this.$hiveStore.clearNotificationsState()
      this.lockCreatorVaultOnLogout()
      this.refreshHiveAuthSessions()
      this.$q.notify({
        type: 'warning',
        message: t('userLogin.sessionExpired', { account }),
        position: 'top',
        timeout: 6000
      })
    },
    openKeychainInstallPage () {
      const installUrl = 'https://hive-keychain.com/'
      const openInstallPage = () => window.open(installUrl, '_blank', 'noopener,noreferrer')
      openInstallPage()
      this.$q.notify({
        type: 'info',
        message: t('userLogin.keychainNotInstalled'),
        position: 'top',
        timeout: 8000,
        actions: [{ label: t('userLogin.openInstallPage'), color: 'white', handler: openInstallPage }]
      })
    },
    linkBlog (username) { return '/@' + username + '/blog' },
    linkPosts (username) { return '/@' + username + '/posts' },
    linkComments (username) { return '/@' + username + '/comments' },
    linkReplies (username) { return '/@' + username + '/replies' },
    linkFeed (username) { return '/@' + username + '/feed' },
    linkCommunities (username) { return '/@' + username + '/communities' },
    login (username) {
      this.loggedInUser = username
      this.$hiveStore.getAccount(this.loggedInUser, { force: true })
    },
    async logout () {
      this.cancelHiveAuth()
      if (this.hiveauthExpiryTimer) clearTimeout(this.hiveauthExpiryTimer)
      this.hiveauthExpiryTimer = null
      clearAllHiveAuthSessions()
      // Logging out ends every SmartLock session this tab preserved, including
      // accounts the reader switched away from earlier.
      try {
        const smartlock = await loadSmartlock()
        for (const user of smartlock.allAccounts()) smartlock.lockAccount(user)
      } catch {}
      this.smartlockUnlocked = false
      this.smartlockStates = {}
      this.hiveauthSessions = {}
      this.unlockTarget = ''
      this.unlockPassword = ''
      this.unlockError = ''
      this.addingAccount = false
      this.username = ''
      this.switchHint = ''
      this.keychainAttempt += 1
      this.keychainBusy = false
      this.loggedInUser = ''
      this.loginType = ''
      this.$hiveStore.clearNotificationsState()
      this.lockCreatorVaultOnLogout()
      // The read-only v4v.app session lives in an async chunk; clear it if that
      // chunk is loaded without pulling it into the main bundle.
      window.dispatchEvent(new CustomEvent('hive:auth-logout'))
      this.closeMenu()
    },
    lockCreatorVaultOnLogout () {
      import('src/services/vault/vaultSession')
        .then(module => module.lockCreatorVault())
        .catch(() => {})
    },
    onSwitchRequest (event) {
      const username = String(event?.detail?.username || '').trim().replace(/^@/, '').toLowerCase()
      if (!username) return
      const method = String(event?.detail?.method || '').toLowerCase()
      const account = this.savedAccounts.find(entry => entry.username === username)
      if (account) {
        if (method) this.switchWithMethod({ account, method })
        else this.switchToAccount(account)
        return
      }
      if (username === this.loggedInUser) return
      if (method === 'smartlock') return this.checkLoginSmartLock(username)
      if (method === 'hiveauth') return this.checkLoginHiveAuth(username)
      if (method === 'keychain') return this.checkLoginKeychain(username)
      this.username = username
      this.$refs.menu?.show?.()
    },
    consumeSwitchLink () {
      const query = this.$route?.query || {}
      const raw = query.switch
      if (!raw) return
      const target = String(raw).trim().replace(/^@/, '').toLowerCase()
      const method = String(query.method || '').toLowerCase()
      const remaining = { ...query }
      delete remaining.switch
      delete remaining.method
      this.$router?.replace?.({ path: this.$route.path, query: remaining, hash: this.$route.hash }).catch(() => {})
      if (!isValidAccountName(target) || target === this.loggedInUser) return
      this.username = target
      this.switchHint = t('userLogin.switchHint', { account: target })
      this.addingAccount = true
      this.$nextTick(() => {
        const open = () => {
          this.$refs.menu?.show?.()
          if (method === 'smartlock') this.askUnlock(target)
        }
        // The toolbar and popup anchor are committed a frame after mount.
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => requestAnimationFrame(open))
        } else {
          setTimeout(open, 0)
        }
      })
    }
  },
  mounted () {
    const savedUser = this.$q.sessionStorage.getItem('loggedInUser')
    if (savedUser) {
      this.login(savedUser)
      this.refreshSmartlockStatus()
      this.restoreHiveAuthSession()
      this.refreshHiveAuthSessions()
    }
    this.inspectInterruptedHiveAuth().catch(() => {})
    this.consumeSwitchLink()
    window.addEventListener('banksia:open-login', this.openLoginMenu)
    window.addEventListener('banksia:switch-account', this.onSwitchRequest)
    window.addEventListener('banksia:logout', this.logout)
    window.addEventListener('storage', this.onSavedLoginsStorage)
  },
  beforeUnmount () {
    window.removeEventListener('banksia:open-login', this.openLoginMenu)
    window.removeEventListener('banksia:switch-account', this.onSwitchRequest)
    window.removeEventListener('banksia:logout', this.logout)
    window.removeEventListener('storage', this.onSavedLoginsStorage)
    this.stopHiveAuthClock()
    if (this.hiveauthExpiryTimer) clearTimeout(this.hiveauthExpiryTimer)
    this.hiveauthExpiryTimer = null
    this.hiveauthController?.abort()
    this.hiveauthController = null
  }
}
</script>
