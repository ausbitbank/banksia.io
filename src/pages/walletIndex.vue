<template>
  <q-page class="wallet-index-page">
    <div class="wallet-index-shell">
      <page-header
        eyebrow="Wallet"
        title="Your Hive wallet"
        intro="Balances, history and transfers live on your Hive account. Banksia shows them and helps you approve each action — it never holds your funds or keys."
      />

      <div class="wallet-index-grid">
        <section class="wallet-index-card" aria-labelledby="wallet-index-mine">
          <q-icon name="account_balance_wallet" size="24px" class="wallet-index-card__icon" aria-hidden="true" />
          <h2 id="wallet-index-mine" class="wallet-index-card__title">Open your wallet</h2>
          <template v-if="signedInUser">
            <p class="wallet-index-card__copy">
              You are signed in as <strong>@{{ signedInUser }}</strong>.
            </p>
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="arrow_forward"
              label="Open my wallet"
              :to="'/@' + signedInUser + '/wallet'"
            />
          </template>
          <template v-else>
            <p class="wallet-index-card__copy">
              Sign in with the button in the top bar to see your own balances and
              approve transfers. Your keys stay with Keychain, HiveAuth or SmartLock.
            </p>
            <div class="wallet-index-card__actions">
              <q-btn no-caps unelevated color="primary" icon="login" label="Sign in" @click="openSignIn" />
              <q-btn no-caps outline color="primary" icon="school" label="New to Hive?" to="/start" />
              <q-btn no-caps flat color="primary" icon="person_add" label="Create an account" to="/join" />
            </div>
          </template>
        </section>

        <section class="wallet-index-card" aria-labelledby="wallet-index-lookup">
          <q-icon name="search" size="24px" class="wallet-index-card__icon" aria-hidden="true" />
          <h2 id="wallet-index-lookup" class="wallet-index-card__title">Look up any account</h2>
          <p class="wallet-index-card__copy">
            Public balances and history are visible without signing in.
          </p>
          <form class="wallet-index-form" @submit.prevent="openLookup">
            <q-input
              v-model="lookup"
              outlined
              dense
              label="Hive username"
              prefix="@"
              maxlength="16"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              :error="Boolean(lookupError)"
              :error-message="lookupError"
              @update:model-value="lookupError = ''"
            />
            <q-btn type="submit" no-caps unelevated color="primary" label="View wallet" :loading="checking" />
          </form>
        </section>
      </div>

      <section class="wallet-index-about" aria-labelledby="wallet-index-what">
        <h2 id="wallet-index-what" class="wallet-index-about__title">What you can do here</h2>
        <div class="wallet-index-about__grid">
          <div>
            <h3><q-icon name="send" size="17px" aria-hidden="true" /> Send and receive</h3>
            <p>Send HIVE or HBD, review the amount and memo, then approve it in your wallet.</p>
          </div>
          <div>
            <h3><q-icon name="bolt" size="17px" aria-hidden="true" /> Power up</h3>
            <p>Lock HIVE as Hive Power for voting strength and a share of rewards, or power it down later.</p>
          </div>
          <div>
            <h3><q-icon name="savings" size="17px" aria-hidden="true" /> Savings</h3>
            <p>Move HBD into savings for interest, or keep funds out of everyday spending.</p>
          </div>
          <div>
            <h3><q-icon name="toll" size="17px" aria-hidden="true" /> Tokens and Lightning</h3>
            <p>See Hive-Engine tokens, recurring payments and Lightning balances beside your main funds.</p>
          </div>
        </div>
      </section>

      <p class="wallet-index-note">
        <q-icon name="verified_user" size="15px" aria-hidden="true" />
        Never share your password or keys. No support person will ever ask for them.
        <router-link to="/start#signing-in">How signing in works</router-link>
      </p>
    </div>
  </q-page>
</template>

<script>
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
      title: 'Wallet — balances, history and transfers',
      description: 'Open your Hive wallet or look up any account. See HIVE, Hive Power, HBD, savings, tokens and Lightning balances, then approve transfers with your own keys.',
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
        this.lookupError = 'Enter a Hive username: 3–16 lowercase letters, numbers, dots or hyphens.'
        return
      }
      this.lookupError = ''
      this.checking = true
      try {
        const accounts = await this.$hive.api.getAccountsAsync([username])
        if (!Array.isArray(accounts) || accounts.length === 0) {
          this.lookupError = 'No Hive account called @' + username + '. Check the spelling?'
          return
        }
        this.$router.push('/@' + username + '/wallet').catch(() => {})
      } catch {
        this.lookupError = 'Could not check that account right now. Try again in a moment.'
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
