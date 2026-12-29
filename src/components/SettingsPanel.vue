<template>
  <q-card flat bordered class="home-card home-panel settings-card" :lang="lang">
    <q-card-section v-if="!inline" class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ t('settings.eyebrow') }}</div>
        <h2 class="home-panel__title">{{ t('settings.title') }}</h2>
      </div>
      <q-btn flat dense round icon="close" :aria-label="t('settings.close')" :title="t('settings.close')" v-close-popup />
    </q-card-section>

    <div class="settings-scroll">
      <section class="settings-section" aria-labelledby="settings-appearance-title">
        <div class="settings-section__head">
          <q-icon name="palette" size="18px" color="primary" aria-hidden="true" />
          <div>
            <h3 id="settings-appearance-title" class="settings-section__title">{{ t('settings.appearance.title') }}</h3>
            <p class="settings-section__hint">{{ t('settings.appearance.hint') }}</p>
          </div>
        </div>
        <div class="settings-fields">
          <q-select
            :model-value="$appearance.effectiveThemeId"
            :options="themeSelectOptions"
            emit-value
            map-options
            dense
            outlined
            :label="t('settings.appearance.siteTheme')"
            :aria-label="t('settings.appearance.siteTheme')"
            @update:model-value="$appearance.setTheme($event)"
          />
          <q-select
            :model-value="currentLocale"
            :options="languageOptions"
            emit-value
            map-options
            dense
            outlined
            :label="t('settings.appearance.interfaceLanguage')"
            :aria-label="t('settings.appearance.interfaceLanguage')"
            @update:model-value="changeLocale"
          />
          <p class="settings-section__hint">
            {{ t('settings.appearance.languageHint') }}
          </p>
          <q-btn
            outline
            no-caps
            color="primary"
            icon="tune"
            label="Customise"
            to="/customise"
            v-close-popup
          />
          <q-btn
            outline
            no-caps
            color="primary"
            icon="collections"
            :label="t('settings.appearance.browseThemes')"
            to="/customise/library"
            v-close-popup
          />
          <q-btn
            flat
            dense
            no-caps
            icon="tune"
            :label="t('settings.appearance.options')"
            to="/customise/appearance"
            v-close-popup
          />
          <q-btn
            flat
            dense
            no-caps
            icon="shield"
            :label="t('settings.appearance.moderation')"
            to="/settings/moderation"
            v-close-popup
          />
          <q-btn
            flat
            dense
            no-caps
            icon="palette"
            :label="t('settings.appearance.skinSafety')"
            to="/customise/appearance#skin-safety"
            v-close-popup
          />
        </div>
      </section>

      <section class="settings-section" aria-labelledby="settings-security-title">
        <div class="settings-section__head">
          <q-icon name="health_and_safety" size="18px" color="red" aria-hidden="true" />
          <div>
            <h3 id="settings-security-title" class="settings-section__title">{{ t('settings.security.title') }}</h3>
            <p class="settings-section__hint">{{ t('settings.security.hint') }}</p>
          </div>
        </div>
        <div class="settings-fields">
          <q-btn
            outline
            no-caps
            color="primary"
            icon="shield"
            :label="t('settings.security.guard')"
            to="/guard"
            v-close-popup
          />
          <q-btn
            outline
            no-caps
            color="primary"
            icon="health_and_safety"
            :label="t('settings.security.recovery')"
            to="/recovery"
            v-close-popup
          />
          <q-btn
            flat
            dense
            no-caps
            icon="gavel"
            :label="t('settings.security.witness')"
            to="/witness"
            v-close-popup
          />
        </div>
      </section>

      <section class="settings-section" aria-labelledby="settings-blog-title">
        <div class="settings-section__head">
          <q-icon name="web" size="18px" color="primary" aria-hidden="true" />
          <div>
            <h3 id="settings-blog-title" class="settings-section__title">{{ t('settings.blog.title') }}</h3>
            <p class="settings-section__hint">{{ t('settings.blog.hint') }}</p>
          </div>
        </div>
        <q-btn
          outline
          no-caps
          color="primary"
          icon="web"
          :label="t('settings.blog.open')"
          to="/customise/blog"
          v-close-popup
        />
      </section>

      <section class="settings-section" aria-labelledby="settings-images-title">
        <div class="settings-section__head">
          <q-icon name="image" size="18px" color="teal" aria-hidden="true" />
          <div>
            <h3 id="settings-images-title" class="settings-section__title">{{ t('settings.images.title') }}</h3>
            <p class="settings-section__hint">{{ t('settings.images.hint') }}</p>
          </div>
        </div>
        <q-option-group
          v-model="imageProxy"
          :options="imageProxyOptions"
          color="primary"
          class="settings-image-proxy"
          :aria-label="t('settings.images.proxyLabel')"
        />
        <p class="settings-section__hint settings-image-proxy__hint">{{ selectedImageProxyHint }}</p>
      </section>

      <section class="settings-section" aria-labelledby="settings-polls-title">
        <div class="settings-section__head">
          <q-icon name="how_to_vote" size="18px" color="primary" aria-hidden="true" />
          <div>
            <h3 id="settings-polls-title" class="settings-section__title">{{ t('settings.polls.title') }}</h3>
            <p class="settings-section__hint">{{ t('settings.polls.hint') }}</p>
          </div>
        </div>
        <div class="settings-fields">
          <q-toggle
            v-model="pollsRemoteResults"
            :label="t('settings.polls.remote')"
            :aria-label="t('settings.polls.remote')"
            dense
          />
        </div>
      </section>

      <section class="settings-section" aria-labelledby="settings-voting-title">
        <div class="settings-section__head">
          <q-icon name="how_to_vote" size="18px" color="primary" aria-hidden="true" />
          <div>
            <h3 id="settings-voting-title" class="settings-section__title">{{ t('settings.voting.title') }}</h3>
            <p class="settings-section__hint">{{ t('settings.voting.hint') }}</p>
          </div>
        </div>
        <div class="settings-vote">
          <q-slider
            v-model="voteWeightPost"
            :min="-100"
            :max="100"
            :step="1"
            :color="voteColor"
            label
            label-text-color="black"
            :aria-label="t('settings.voting.defaultWeight')"
          />
          <span class="settings-vote__value" :class="'text-' + voteColor">{{ voteWeightPost }}%</span>
        </div>
      </section>

      <section class="settings-section" aria-labelledby="settings-beneficiaries-title">
        <div class="settings-section__head">
          <q-icon name="volunteer_activism" size="18px" color="green" aria-hidden="true" />
          <div>
            <h3 id="settings-beneficiaries-title" class="settings-section__title">{{ t('settings.beneficiaries.title') }}</h3>
            <p class="settings-section__hint">{{ t('settings.beneficiaries.hint') }}</p>
          </div>
        </div>

        <ul v-if="beneficiaries.length" class="settings-bene-list" :aria-label="t('settings.beneficiaries.listLabel')">
          <li v-for="bene in beneficiaries" :key="bene.account" class="settings-bene-row">
            <q-avatar size="26px">
              <q-img :src="avatarUrl(bene.account)" :alt="t('settings.beneficiaries.avatarAlt', { account: bene.account })" />
            </q-avatar>
            <span class="settings-bene-row__account">@{{ bene.account }}</span>
            <q-input
              v-model.number="bene.percent"
              class="settings-bene-row__percent"
              type="number"
              min="0"
              max="100"
              suffix="%"
              dense
              outlined
              :aria-label="t('settings.beneficiaries.shareAria', { account: bene.account })"
              @blur="clampPercent(bene)"
            />
            <q-btn
              flat
              dense
              round
              icon="delete_outline"
              color="red-4"
              :aria-label="t('settings.beneficiaries.removeAria', { account: bene.account })"
              :title="t('settings.beneficiaries.removeTitle', { account: bene.account })"
              @click="removeBene(bene.account)"
            />
          </li>
        </ul>
        <div v-else class="settings-empty">
          <q-icon name="person_off" size="18px" aria-hidden="true" />
          <span>{{ t('settings.beneficiaries.empty') }}</span>
        </div>

        <div class="settings-bene-add">
          <q-input
            v-model.trim="newBeneAccount"
            class="settings-bene-add__account"
            :label="t('settings.beneficiaries.account')"
            maxlength="16"
            dense
            outlined
            :aria-label="t('settings.beneficiaries.accountAria')"
            @keyup.enter="addBene"
          />
          <q-input
            v-model.number="newBenePercent"
            class="settings-bene-add__percent"
            :label="t('settings.beneficiaries.sharePercent')"
            type="number"
            min="0"
            max="100"
            suffix="%"
            dense
            outlined
            :aria-label="t('settings.beneficiaries.shareAriaNew')"
            @keyup.enter="addBene"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="add"
            :label="t('settings.beneficiaries.add')"
            :disable="!canAddBene"
            @click="addBene"
          />
        </div>
        <div v-if="beneficiaryTotal > 100" class="settings-warning" role="alert">
          <q-icon name="warning" size="16px" aria-hidden="true" />
          <span>{{ t('settings.beneficiaries.warning') }}</span>
        </div>
        <div v-else-if="beneficiaries.length" class="settings-total">
          {{ t('settings.beneficiaries.total', { total: beneficiaryTotal }) }}
        </div>
      </section>

      <section class="settings-section" aria-labelledby="settings-network-title">
        <div class="settings-section__head">
          <q-icon name="dns" size="18px" color="blue" aria-hidden="true" />
          <div>
            <h3 id="settings-network-title" class="settings-section__title">{{ t('settings.network.title') }}</h3>
            <p class="settings-section__hint">{{ t('settings.network.hint') }}</p>
          </div>
        </div>
        <div class="settings-fields">
          <q-input v-model.trim="apiNode" :label="t('settings.network.hive')" dense outlined :aria-label="t('settings.network.hive')" />
          <q-input v-model.trim="ahNode" :label="t('settings.network.ah')" dense outlined :aria-label="t('settings.network.ahAria')" />
          <q-input v-model.trim="heApiNode" :label="t('settings.network.he')" dense outlined :aria-label="t('settings.network.heAria')" />
          <q-select
            v-model="magiApiNode"
            :options="magiNodeOptions"
            :label="t('settings.network.magi')"
            :hint="t('settings.network.magiHint')"
            use-input
            hide-selected
            fill-input
            new-value-mode="add-unique"
            dense
            outlined
            :aria-label="t('settings.network.magi')"
          />
        </div>
      </section>

      <section class="settings-section" aria-labelledby="settings-accounts-title">
        <div class="settings-section__head">
          <q-icon name="switch_account" size="18px" color="primary" aria-hidden="true" />
          <div>
            <h3 id="settings-accounts-title" class="settings-section__title">{{ t('settings.accounts.title') }}</h3>
            <p class="settings-section__hint">{{ t('settings.accounts.hint') }}</p>
          </div>
        </div>
        <q-toggle
          v-model="rememberAccounts"
          :label="t('settings.accounts.remember')"
          @update:model-value="setRememberAccounts"
        />
        <p class="settings-section__hint settings-section__hint--tight">
          {{ t('settings.accounts.rememberHint') }}
        </p>
        <div class="settings-accounts__actions">
          <q-btn flat no-caps icon="manage_accounts" :label="t('settings.accounts.manage')" @click="openAccountsPage" />
          <q-btn
            flat
            no-caps
            color="negative"
            icon="delete_sweep"
            :label="t('settings.accounts.clear')"
            @click="clearSavedAccounts"
          />
        </div>
      </section>

      <section class="settings-section" aria-labelledby="settings-smartlock-title">
        <div class="settings-section__head">
          <q-icon name="lock_clock" size="18px" color="orange" aria-hidden="true" />
          <div>
            <h3 id="settings-smartlock-title" class="settings-section__title">{{ t('settings.smartlock.title') }}</h3>
            <p class="settings-section__hint">{{ t('settings.smartlock.hint') }}</p>
          </div>
        </div>
        <q-select
          v-model.number="smartlockSessionMinutes"
          class="settings-select"
          :options="smartlockTimeoutOptions"
          emit-value
          map-options
          dense
          outlined
          :label="t('settings.smartlock.autoLock')"
          :aria-label="t('settings.smartlock.autoLockAria')"
        />
        <smart-lock-device-card />
      </section>
    </div>

    <q-card-section class="settings-footer">
      <span class="settings-footer__note">{{ t('settings.footer.saved') }}</span>
      <div class="settings-footer__actions">
        <q-btn v-if="!inline" flat no-caps :label="t('settings.footer.cancel')" v-close-popup />
        <q-btn
          unelevated
          no-caps
          color="primary"
          icon="save"
          :label="t('settings.footer.save')"
          :disable="beneficiaryTotal > 100"
          @click="saveSettings"
          v-close-popup
        />
      </div>
    </q-card-section>
  </q-card>
</template>
<style scoped>
.settings-card {
  display: flex;
  flex-direction: column;
  width: 470px;
  max-width: 94vw;
  max-height: min(680px, calc(100vh - 72px));
  background: var(--c-surface-1);
}

.settings-card :deep(.home-panel__head) {
  flex: none;
}

.settings-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.settings-section {
  padding: 0.8rem 1rem 0.9rem;
  border-bottom: 1px solid var(--border-subtle);
}

.settings-section:last-child {
  border-bottom: 0;
}

.settings-section__head {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
}

.settings-section__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.3;
}

.settings-section__hint {
  margin: 0.15rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.settings-vote {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  margin-top: 0.7rem;
  padding: 0 0.15rem;
}

.settings-vote :deep(.q-slider) {
  flex: 1 1 auto;
  min-width: 0;
}

.settings-vote__value {
  min-width: 48px;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.settings-image-proxy {
  display: grid;
  gap: 0.15rem;
  margin-top: 0.5rem;
}

.settings-image-proxy__hint {
  margin-top: 0.4rem;
}

.settings-section__hint--tight {
  margin-top: 0.3rem;
}

.settings-accounts__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: 0.45rem;
}

.settings-bene-list,
.settings-fields,
.settings-bene-add {
  margin: 0.65rem 0 0;
  padding: 0;
  list-style: none;
}

.settings-bene-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.settings-bene-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.settings-bene-row__account {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-bene-row__percent {
  flex: 0 0 88px;
}

.settings-bene-row__percent :deep(.q-field__control) {
  min-height: 34px;
}

.settings-bene-add {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 96px auto;
  gap: 0.4rem;
  align-items: center;
}

.settings-fields {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.settings-empty {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.65rem;
  padding: 0.55rem 0.6rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.settings-total,
.settings-warning {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-top: 0.5rem;
  font-size: var(--fs-2xs);
}

.settings-total {
  color: var(--c-positive);
}

.settings-warning {
  color: var(--c-warning);
}

.settings-select {
  margin-top: 0.65rem;
}

.settings-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
  flex: none;
  padding: 0.6rem 1rem 0.7rem;
  border-top: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.settings-footer__note {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.settings-footer__actions {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-left: auto;
}

@media (max-width: 599px) {
  .settings-card {
    max-height: calc(100vh - 72px);
  }

  .settings-section {
    padding: 0.7rem 0.8rem;
  }

  .settings-bene-row {
    gap: 0.35rem;
    padding: 0.3rem 0.35rem;
  }

  .settings-bene-row__percent {
    flex-basis: 76px;
  }

  .settings-bene-add {
    grid-template-columns: minmax(0, 1fr) 84px;
  }

  .settings-bene-add .q-btn {
    grid-column: 1 / -1;
    justify-self: end;
  }

  .settings-footer {
    padding: 0.55rem 0.8rem 0.65rem;
  }
}
</style>
<script>
import { setHiveNode } from 'src/services/hive/hive'
import { setHiveEngineNode } from 'src/services/hive/hiveEngine'
import { setMagiEndpoint } from 'src/services/magi'
import { DEFAULT_HIVE_ENGINE_NODE, DEFAULT_MAGI_NODE, MAGI_NODES } from 'src/services/hive/hiveNodes'
import {
  IMAGE_PROXY_OPTIONS,
  normalizeImageProxyMode
} from 'src/services/imageProxy'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { themeOptions } from 'src/themes/registry'
import {
  clearSavedLogins,
  isRememberingAccounts,
  setRememberingAccounts
} from 'src/services/savedLogins'
import SmartLockDeviceCard from 'components/settings/SmartLockDeviceCard.vue'
import { locale, localeTag, setLocale, SUPPORTED_LOCALES, t } from 'src/i18n'

function weightToPercent (weight) {
  const value = Number(weight)
  return Number.isFinite(value) ? Math.round(value / 100) : 0
}

export default {
  name: 'settings',
  components: { SmartLockDeviceCard },
  props: {
    // Standalone page mode: no close control and no fixed popup dimensions.
    inline: { type: Boolean, default: false }
  },
  emits: ['hide'],
  data () {
    return {
      voteWeightPost: Number(this.$hiveStore.user.settings.voteWeightPost) || 0,
      beneficiaries: (this.$hiveStore.user.settings.beneficiary || []).map(bene => ({
        account: bene.account,
        percent: weightToPercent(bene.weight)
      })),
      newBeneAccount: '',
      newBenePercent: 10,
      apiNode: this.$hiveStore.user.settings.apiNode || 'https://api.hive.blog',
      heApiNode: this.$hiveStore.user.settings.heApiNode || DEFAULT_HIVE_ENGINE_NODE,
      magiApiNode: this.$hiveStore.user.settings.magiApiNode || DEFAULT_MAGI_NODE,
      magiNodeOptions: [...MAGI_NODES],
      ahNode: this.$hiveStore.user.settings.ahNode || 'https://api.hive.blog',
      imageProxy: normalizeImageProxyMode(this.$hiveStore.user.settings.imageProxy),
      smartlockSessionMinutes: Number(this.$hiveStore.user.settings.smartlockSessionMinutes) || 15,
      pollsRemoteResults: this.$hiveStore.user.settings.pollsRemoteResults !== false,
      rememberAccounts: isRememberingAccounts(),
      themeSelectOptions: themeOptions(),
      languageOptions: SUPPORTED_LOCALES
    }
  },
  computed: {
    lang () {
      return localeTag()
    },
    currentLocale () {
      return locale.value
    },
    imageProxyOptions () {
      return IMAGE_PROXY_OPTIONS.map(option => ({
        value: option.value,
        label: this.t('settings.images.option.' + option.value)
      }))
    },
    smartlockTimeoutOptions () {
      return [5, 15, 30, 60].map(value => ({
        value,
        label: this.t('settings.timeout', { count: value })
      }))
    },
    voteColor () {
      if (this.voteWeightPost > 0) return 'green'
      if (this.voteWeightPost < 0) return 'red'
      return 'grey'
    },
    beneficiaryTotal () {
      return this.beneficiaries.reduce((total, bene) => {
        const value = Number(bene.percent)
        return total + (Number.isFinite(value) ? Math.max(0, value) : 0)
      }, 0)
    },
    canAddBene () {
      const account = this.newBeneAccount.trim()
      const percent = Number(this.newBenePercent)
      return /^[a-z][a-z0-9.-]{2,15}$/.test(account) &&
        !this.beneficiaries.some(bene => bene.account === account) &&
        Number.isFinite(percent) && percent > 0 && percent <= 100 &&
        this.beneficiaryTotal + percent <= 100
    },
    selectedImageProxyHint () {
      return this.t('settings.images.hint.' + normalizeImageProxyMode(this.imageProxy))
    }
  },
  methods: {
    t (key, params) {
      return t(key, params)
    },
    changeLocale (value) {
      setLocale(value)
    },
    avatarUrl (user) {
      return hiveAvatarUrl(user)
    },
    addBene () {
      if (!this.canAddBene) return
      this.beneficiaries.push({
        account: this.newBeneAccount.trim(),
        percent: Math.round(Number(this.newBenePercent))
      })
      this.newBeneAccount = ''
      this.newBenePercent = 10
    },
    removeBene (account) {
      this.beneficiaries = this.beneficiaries.filter(bene => bene.account !== account)
    },
    setRememberAccounts (value) {
      this.rememberAccounts = Boolean(value)
      setRememberingAccounts(this.rememberAccounts)
    },
    openAccountsPage () {
      this.$emit('hide')
      this.$router.push('/accounts').catch(() => {})
    },
    clearSavedAccounts () {
      this.$q.dialog({
        title: this.t('settings.dialog.clearTitle'),
        message: this.t('settings.dialog.clearMessage'),
        cancel: true,
        persistent: true,
        ok: { label: this.t('settings.dialog.clearOk'), color: 'negative', noCaps: true }
      }).onOk(() => {
        clearSavedLogins()
        this.$q.notify({
          message: this.t('settings.notify.cleared'),
          icon: 'visibility_off',
          position: 'top',
          timeout: 4000
        })
      })
    },
    clampPercent (bene) {
      const value = Number(bene.percent)
      bene.percent = Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 0
    },
    saveSettings () {
      this.beneficiaries.forEach(bene => this.clampPercent(bene))
      if (this.beneficiaryTotal > 100) {
        this.$q.notify({ type: 'negative', message: this.t('settings.notify.beneMax') })
        return
      }

      const apiNode = this.apiNode.trim() || 'https://api.hive.blog'
      const ahNode = this.ahNode.trim() || 'https://api.hive.blog'
      const heApiNode = this.heApiNode.trim() || DEFAULT_HIVE_ENGINE_NODE
      const magiApiNode = String(this.magiApiNode || '').trim() || DEFAULT_MAGI_NODE
      if (![apiNode, ahNode, heApiNode, magiApiNode].every(this.isHttpNodeUrl)) {
        this.$q.notify({
          type: 'negative',
          message: this.t('settings.notify.nodeInvalid'),
          position: 'top'
        })
        return
      }

      const voteWeight = Number(this.voteWeightPost)
      const settings = {
        voteWeightPost: Number.isFinite(voteWeight) ? Math.min(100, Math.max(-100, voteWeight)) : 0,
        beneficiary: this.beneficiaries.map(bene => ({
          account: bene.account,
          weight: Math.round(Number(bene.percent) * 100)
        })),
        apiNode,
        ahNode,
        heApiNode,
        magiApiNode,
        imageProxy: normalizeImageProxyMode(this.imageProxy),
        smartlockSessionMinutes: Number(this.smartlockSessionMinutes) || 15,
        pollsRemoteResults: this.pollsRemoteResults !== false
      }
      this.$hiveStore.updateSettings(settings)
      setHiveNode(settings.apiNode)
      setHiveEngineNode(settings.heApiNode)
      setMagiEndpoint(settings.magiApiNode)
      this.$emit('hide')
    },
    isHttpNodeUrl (value) {
      try {
        const url = new URL(String(value || ''))
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return false
        return /^(?:[a-z0-9.-]+|\[[0-9a-f:.]+\])$/i.test(url.hostname)
      } catch {
        return false
      }
    }
  }
}
</script>
