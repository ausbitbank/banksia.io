<template>
  <q-page class="wallet-index-page">
    <div class="wallet-index-shell">
      <page-header
        :eyebrow="$t('walletIndex.eyebrow')"
        :title="$t('walletIndex.title')"
        :intro="$t('walletIndex.intro')"
      />

      <div class="wallet-index-grid">
        <section class="wallet-index-card" aria-labelledby="wallet-index-mine">
          <q-icon name="account_balance_wallet" size="24px" class="wallet-index-card__icon" aria-hidden="true" />
          <h2 id="wallet-index-mine" class="wallet-index-card__title">{{ $t('walletIndex.openYourWallet') }}</h2>
          <template v-if="signedInUser">
            <p class="wallet-index-card__copy">
              {{ $t('walletIndex.signedInAs', { account: '@' + signedInUser }) }}
            </p>
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="arrow_forward"
              :label="$t('walletIndex.openMyWallet')"
              :to="'/@' + signedInUser + '/wallet'"
            />
          </template>
          <template v-else>
            <p class="wallet-index-card__copy">
              {{ $t('walletIndex.guestCopy') }}
            </p>
            <div class="wallet-index-card__actions">
              <q-btn no-caps unelevated color="primary" icon="login" :label="$t('userLogin.signIn')" @click="openSignIn" />
              <q-btn no-caps outline color="primary" icon="school" :label="$t('guest.title')" to="/start" />
              <q-btn no-caps flat color="primary" icon="person_add" :label="$t('walletIndex.createAccount')" to="/join" />
            </div>
          </template>
        </section>

        <section class="wallet-index-card" aria-labelledby="wallet-index-lookup">
          <q-icon name="search" size="24px" class="wallet-index-card__icon" aria-hidden="true" />
          <h2 id="wallet-index-lookup" class="wallet-index-card__title">{{ $t('walletIndex.lookupTitle') }}</h2>
          <p class="wallet-index-card__copy">
            {{ $t('walletIndex.lookupCopy') }}
          </p>
          <form class="wallet-index-form" @submit.prevent="openLookup">
            <q-input
              v-model="lookup"
              outlined
              dense
              :label="$t('walletIndex.usernameLabel')"
              prefix="@"
              maxlength="16"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              :error="Boolean(lookupError)"
              :error-message="lookupError"
              @update:model-value="lookupError = ''"
            />
            <q-btn type="submit" no-caps unelevated color="primary" :label="$t('walletIndex.viewWallet')" :loading="checking" />
          </form>
        </section>
      </div>

      <section class="wallet-index-about" aria-labelledby="wallet-index-what">
        <h2 id="wallet-index-what" class="wallet-index-about__title">{{ $t('walletIndex.whatTitle') }}</h2>
        <div class="wallet-index-about__grid">
          <div>
            <h3><q-icon name="send" size="17px" aria-hidden="true" /> {{ $t('walletIndex.sendReceive') }}</h3>
            <p>{{ $t('walletIndex.sendReceiveCopy') }}</p>
          </div>
          <div>
            <h3><q-icon name="bolt" size="17px" aria-hidden="true" /> {{ $t('walletIndex.powerUp') }}</h3>
            <p>{{ $t('walletIndex.powerUpCopy') }}</p>
          </div>
          <div>
            <h3><q-icon name="savings" size="17px" aria-hidden="true" /> {{ $t('walletIndex.savings') }}</h3>
            <p>{{ $t('walletIndex.savingsCopy') }}</p>
          </div>
          <div>
            <h3><q-icon name="toll" size="17px" aria-hidden="true" /> {{ $t('walletIndex.tokensLightning') }}</h3>
            <p>{{ $t('walletIndex.tokensLightningCopy') }}</p>
          </div>
        </div>
      </section>

      <p class="wallet-index-note">
        <q-icon name="verified_user" size="15px" aria-hidden="true" />
        {{ $t('walletIndex.securityNote') }}
        <router-link to="/start#signing-in">{{ $t('walletIndex.howSigningWorks') }}</router-link>
      </p>
    </div>
  </q-page>
</template>

<script>
import { t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import { openLogin } from 'src/utils/openLogin'
import PageHeader from 'components/ui/PageHeader.vue'

const USERNAME_PATTERN = /^[a-z][a-z0-9.-]{2,15}$/

export default {
  name: 'WalletIndexPage',
  components: { PageHeader },
  data () {
    return {
      lookup: '',
      lookupError: '',
      checking: false
    }
  },
  computed: {
    signedInUser () {
      return this.$hiveStore?.user?.username || ''
    }
  },
  mounted () {
    setPageMeta({
      title: t('walletIndex.metaTitle'),
      description: t('walletIndex.metaDescription'),
      url: '/wallet'
    })
    if (this.signedInUser) {
      this.$router.replace('/@' + this.signedInUser + '/wallet').catch(() => {})
    }
  },
  methods: {
    openSignIn () {
      openLogin()
    },
    async openLookup () {
      if (this.checking) return
      const username = String(this.lookup || '').trim().replace(/^@/, '').toLowerCase()
      if (!USERNAME_PATTERN.test(username)) {
        this.lookupError = t('walletIndex.errorUsername')
        return
      }
      this.lookupError = ''
      this.checking = true
      try {
        const accounts = await this.$hive.api.getAccountsAsync([username])
        if (!Array.isArray(accounts) || accounts.length === 0) {
          this.lookupError = t('walletIndex.errorNotFound', { account: '@' + username })
          return
        }
        this.$router.push('/@' + username + '/wallet').catch(() => {})
      } catch {
        this.lookupError = t('walletIndex.errorLookup')
      } finally {
        this.checking = false
      }
    }
  }
}
</script>

<style scoped>
.wallet-index-page {
  padding-bottom: var(--space-6);
}

.wallet-index-shell {
  width: min(980px, 100%);
  margin: 0 auto;
  padding: var(--space-5) var(--space-4);
}

.wallet-index-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: var(--space-3);
}

.wallet-index-card {
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.wallet-index-card__icon {
  color: var(--c-primary-soft);
}

.wallet-index-card__title {
  margin: 0.45rem 0 0.25rem;
  font-size: var(--fs-md);
  font-weight: 600;
}

.wallet-index-card__copy {
  margin: 0 0 var(--space-3);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.wallet-index-card__actions {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.wallet-index-form {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
}

.wallet-index-form :deep(.q-field) {
  flex: 1;
  min-width: 0;
}

.wallet-index-about {
  margin-top: var(--space-5);
}

.wallet-index-about__title {
  margin: 0 0 var(--space-3);
  font-size: var(--fs-base);
  font-weight: 600;
}

.wallet-index-about__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: var(--space-3);
}

.wallet-index-about__grid > div {
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
}

.wallet-index-about__grid h3 {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0 0 0.25rem;
  font-size: var(--fs-sm);
  font-weight: 600;
}

.wallet-index-about__grid h3 .q-icon {
  color: var(--c-primary-soft);
}

.wallet-index-about__grid p {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.wallet-index-note {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin: var(--space-5) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.wallet-index-note .q-icon {
  color: var(--c-positive);
}

@media (max-width: 599px) {
  .wallet-index-shell {
    padding: var(--space-4) var(--space-3);
  }

  .wallet-index-form {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
