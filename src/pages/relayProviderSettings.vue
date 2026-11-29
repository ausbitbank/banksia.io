<template>
  <q-page class="relay-settings-page">
    <div class="relay-settings-shell">
      <nav class="relay-settings-crumb" aria-label="Breadcrumb">
        <router-link to="/relays">Vault relays</router-link>
        <span aria-hidden="true">/</span>
        <span>Offer a relay service</span>
      </nav>

      <header class="relay-settings-head">
        <p class="relay-settings-kicker">Relay operator</p>
        <h1 class="relay-settings-title">Offer a managed Vault relay</h1>
        <p class="relay-settings-lede">
          Publish a standard Hive Open Market subscription that creators can find
          on <router-link to="/relays">/relays</router-link>. The listing is a
          normal product post signed with your posting key; running the relay is
          separate.
        </p>
      </header>

      <div v-if="!loggedInUser" class="relay-settings-state">
        <q-icon name="login" size="26px" />
        <h2>Sign in to publish a listing</h2>
        <p>Use the account that will receive the relay subscription.</p>
        <q-btn outline no-caps color="primary" label="Sign in" @click="signIn" />
      </div>

      <template v-else>
        <q-card flat bordered class="relay-settings-card">
          <q-card-section>
            <h2 class="relay-settings-subtitle">Your offer</h2>
            <div class="relay-settings-grid">
              <q-input v-model="form.title" outlined dense label="Listing title" maxlength="80" counter />
              <q-input v-model="form.price" outlined dense label="Price" suffix="HBD" hint="Example: 3.000 HBD" />
              <q-select v-model="form.recurrence" :options="recurrenceOptions" outlined dense emit-value map-options label="Billing period" />
              <q-input v-model.number="form.maxBlogs" type="number" outlined dense label="Blogs per subscription" min="1" max="100" />
            </div>

            <h2 class="relay-settings-subtitle">Relay details</h2>
            <div class="relay-settings-grid">
              <q-input v-model="form.relayAccount" outlined dense label="Relay Hive account" prefix="@" hint="Read from the listing; never enter a posting key here." />
              <q-input v-model="form.region" outlined dense label="Region (optional)" maxlength="40" />
              <q-select v-model="form.onboarding" :options="onboardingOptions" outlined dense emit-value map-options label="Onboarding" />
            </div>
            <div class="relay-settings-grid">
              <q-input v-model="form.endpoint" outlined dense label="Service URL (optional)" placeholder="https://relay.example" />
              <q-input v-if="form.onboarding === 'upload'" v-model="form.uploadUrl" outlined dense label="Bundle upload URL" placeholder="https://relay.example/upload" />
              <q-input v-model="form.support" outlined dense label="Support URL (optional)" placeholder="https://relay.example/support" />
              <q-input v-model="form.docs" outlined dense label="Docs URL (optional)" placeholder="https://relay.example/docs" />
            </div>

            <q-input
              v-model="form.featuresText"
              type="textarea"
              autogrow
              outlined
              dense
              label="Features (one per line, up to 8)"
              hint="Shown on the provider card and detail page."
            />

            <q-banner rounded class="relay-settings-banner">
              <template #avatar><q-icon name="info" /></template>
              The listing does not include your bundle or keys. Creators authorise
              <strong>@{{ form.relayAccount || 'your-relay-account' }}</strong>,
              export their encrypted bundle and hand it to you through the
              onboarding channel you list here.
            </q-banner>

            <div class="relay-settings-actions">
              <q-btn
                unelevated
                no-caps
                color="primary"
                label="Queue relay listing"
                :disable="!canPublish || queued"
                @click="publish"
              />
              <q-btn flat no-caps label="View relay directory" to="/relays" />
              <a
                class="relay-settings-link"
                :href="selfHostUrl"
                target="_blank"
                rel="noopener noreferrer"
              >
                Self-host instead
              </a>
            </div>
            <p v-if="error" class="relay-settings-error" role="alert">{{ error }}</p>
          </q-card-section>
        </q-card>

        <q-card v-if="queued" flat bordered class="relay-settings-card relay-settings-status" aria-live="polite">
          <q-card-section>
            <h2 class="relay-settings-subtitle">Listing queued</h2>
            <p class="relay-settings-muted">
              Approve the posting-key comment in your signing queue. Once it is on
              chain and indexed, it will appear under
              <router-link to="/relays">Vault relays</router-link>.
            </p>
            <p v-if="productPath" class="relay-settings-note">
              Product preview path: <router-link :to="productPath">{{ productPath }}</router-link>
            </p>
          </q-card-section>
        </q-card>
      </template>
    </div>
  </q-page>
</template>

<style scoped>
.relay-settings-page {
  background: var(--c-bg);
}

.relay-settings-shell {
  max-width: 820px;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
}

.relay-settings-crumb {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin-bottom: 1rem;
  color: var(--c-text-muted);
  font-size: 0.8rem;
}

.relay-settings-crumb a {
  color: var(--c-link);
  text-decoration: none;
}

.relay-settings-head {
  margin-bottom: 1.2rem;
}

.relay-settings-kicker {
  margin: 0 0 0.25rem;
  color: var(--c-primary);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.relay-settings-title {
  margin: 0;
  font-size: clamp(1.5rem, 3vw, 2rem);
  line-height: 1.2;
}

.relay-settings-lede {
  margin: 0.5rem 0 0;
  max-width: 70ch;
  color: var(--c-text-muted);
  font-size: 0.9rem;
  line-height: 1.5;
}

.relay-settings-lede a {
  color: var(--c-link);
}

.relay-settings-state {
  display: grid;
  justify-items: start;
  gap: 0.5rem;
  padding: 1.2rem;
  border: 1px solid var(--c-border);
  border-radius: 12px;
  background: var(--c-surface);
}

.relay-settings-state h2 {
  margin: 0;
  font-size: 1.05rem;
}

.relay-settings-state p {
  margin: 0;
  color: var(--c-text-muted);
  font-size: 0.86rem;
}

.relay-settings-card {
  margin-bottom: 1rem;
  background: var(--c-surface);
  border-color: var(--c-border);
}

.relay-settings-subtitle {
  margin: 1.1rem 0 0.6rem;
  font-size: 1rem;
}

.relay-settings-subtitle:first-child {
  margin-top: 0;
}

.relay-settings-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 0.7rem;
  margin-bottom: 0.7rem;
}

.relay-settings-banner {
  margin-top: 0.8rem;
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
  color: var(--c-text);
  font-size: 0.84rem;
}

.relay-settings-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin-top: 0.9rem;
}

.relay-settings-link {
  color: var(--c-link);
  font-size: 0.82rem;
}

.relay-settings-error {
  margin: 0.7rem 0 0;
  color: var(--c-warning);
  font-size: 0.84rem;
}

.relay-settings-status {
  border-color: var(--c-positive);
}

.relay-settings-muted {
  margin: 0.4rem 0 0;
  color: var(--c-text-muted);
  font-size: 0.9rem;
  line-height: 1.5;
}

.relay-settings-muted a,
.relay-settings-note a {
  color: var(--c-link);
}

.relay-settings-note {
  margin: 0.6rem 0 0;
  color: var(--c-text-muted);
  font-size: 0.82rem;
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { openLogin } from 'src/utils/openLogin'
import { useHiveStore } from 'src/stores/hive'
import { buildRelayProviderProductOperation } from 'src/services/vaultRelayProvider'
import { VAULT_RELAY_REPO_URL } from 'src/config/relay'

const FEATURE_LIMIT = 8

export default {
  name: 'RelayProviderSettings',
  data () {
    return {
      form: {
        title: 'Managed Vault relay',
        price: '3.000 HBD',
        recurrence: 730,
        maxBlogs: 1,
        relayAccount: '',
        region: '',
        onboarding: 'manual',
        endpoint: '',
        uploadUrl: '',
        support: '',
        docs: '',
        featuresText: 'Sharded bulletins\nReader-device keys\nCertificate revocation'
      },
      queued: false,
      error: '',
      productPath: ''
    }
  },
  computed: {
    loggedInUser () {
      return useHiveStore().user.username || ''
    },
    selfHostUrl () {
      return VAULT_RELAY_REPO_URL
    },
    recurrenceOptions () {
      return [
        { label: 'Every month', value: 730 },
        { label: 'Every week', value: 168 },
        { label: 'Every year', value: 8760 }
      ]
    },
    onboardingOptions () {
      return [
        { label: 'Operator handoff', value: 'manual' },
        { label: 'Upload portal', value: 'upload' }
      ]
    },
    features () {
      return String(this.form.featuresText || '')
        .split('\n')
        .map(item => item.trim())
        .filter(Boolean)
        .slice(0, FEATURE_LIMIT)
    },
    canPublish () {
      return Boolean(this.loggedInUser && this.form.relayAccount.trim() && this.form.price.trim())
    }
  },
  created () {
    setPageMeta({
      title: 'Offer a Vault relay — Banksia',
      description: 'Publish a managed Banksia Vault relay listing on Hive Open Market.',
      url: '/settings/relay-provider',
      type: 'website',
      noindex: true
    })
  },
  methods: {
    signIn () {
      openLogin()
    },
    publish () {
      this.error = ''
      this.queued = false
      const operation = buildRelayProviderProductOperation({
        account: this.loggedInUser,
        title: this.form.title,
        price: this.form.price,
        recurrenceHours: this.form.recurrence,
        relayAccount: this.form.relayAccount,
        endpoint: this.form.endpoint,
        uploadUrl: this.form.uploadUrl,
        support: this.form.support,
        docs: this.form.docs,
        region: this.form.region,
        features: this.features,
        onboarding: this.form.onboarding,
        maxBlogs: this.form.maxBlogs
      })
      if (!operation) {
        this.error = 'Check the price, relay account and HTTPS links before publishing.'
        return
      }
      this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
      this.productPath = '/relays/' + this.loggedInUser + '/' + operation[1].permlink
      this.queued = true
    }
  }
}
</script>
