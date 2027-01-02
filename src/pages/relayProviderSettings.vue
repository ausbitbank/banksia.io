<template>
  <q-page class="relay-settings-page">
    <div class="relay-settings-shell">
      <nav class="relay-settings-crumb" :aria-label="$t('relayProviderSettings.breadcrumb')">
        <router-link to="/relays">{{ $t('palette.cmd.relays.label') }}</router-link>
        <span aria-hidden="true">/</span>
        <span>{{ $t('palette.cmd.relayProvider.label') }}</span>
      </nav>

      <header class="relay-settings-head">
        <p class="relay-settings-kicker">{{ $t('relayProviderSettings.eyebrow') }}</p>
        <h1 class="relay-settings-title">{{ $t('relayProviderSettings.title') }}</h1>
        <p class="relay-settings-lede">
          {{ $t('relayProviderSettings.ledeBefore') }}
          <router-link to="/relays">/relays</router-link>{{ $t('relayProviderSettings.ledeAfter') }}
        </p>
      </header>

      <div v-if="!loggedInUser" class="relay-settings-state">
        <q-icon name="login" size="26px" />
        <h2>{{ $t('relayProviderSettings.signInHeading') }}</h2>
        <p>{{ $t('relayProviderSettings.signInBody') }}</p>
        <q-btn outline no-caps color="primary" :label="$t('userLogin.signIn')" @click="signIn" />
      </div>

      <template v-else>
        <q-card flat bordered class="relay-settings-card">
          <q-card-section>
            <h2 class="relay-settings-subtitle">{{ $t('relayProviderSettings.yourOffer') }}</h2>
            <div class="relay-settings-grid">
              <q-input v-model="form.title" outlined dense :label="$t('relayProviderSettings.listingTitle')" maxlength="80" counter />
              <q-input v-model="form.price" outlined dense :label="$t('relayProviderSettings.price')" suffix="HBD" :hint="$t('relayProviderSettings.priceHint')" />
              <q-select v-model="form.recurrence" :options="recurrenceOptions" outlined dense emit-value map-options :label="$t('relayProviderSettings.billingPeriod')" />
            </div>

            <h2 class="relay-settings-subtitle">{{ $t('relayProviderSettings.relayAccount') }}</h2>
            <div class="relay-settings-grid">
              <q-input
                v-model="form.relayAccount"
                outlined
                dense
                :label="$t('relayProviderSettings.relayHiveAccount')"
                prefix="@"
                :hint="$t('relayProviderSettings.relayAccountHint')"
              />
            </div>

            <q-banner rounded class="relay-settings-banner">
              <template #avatar><q-icon name="info" /></template>
              {{ $t('relayProviderSettings.bannerBefore') }}
              <strong>@{{ form.relayAccount || $t('relayProviderSettings.relayAccountPlaceholder') }}</strong>{{ $t('relayProviderSettings.bannerAfter') }}
            </q-banner>

            <div class="relay-settings-actions">
              <q-btn
                unelevated
                no-caps
                color="primary"
                :label="$t('relayProviderSettings.queueListing')"
                :disable="!canPublish || queued"
                @click="publish"
              />
              <q-btn flat no-caps :label="$t('relayProviderSettings.viewDirectory')" to="/relays" />
              <q-btn
                v-if="operatorPath"
                flat
                no-caps
                :label="$t('relayProviderSettings.operatorConsole')"
                :to="operatorPath"
              />
              <a
                class="relay-settings-link"
                :href="selfHostUrl"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ $t('relayProviderSettings.selfHostInstead') }}
              </a>
            </div>
            <p v-if="error" class="relay-settings-error" role="alert">{{ error }}</p>
          </q-card-section>
        </q-card>

        <q-card v-if="queued" flat bordered class="relay-settings-card relay-settings-status" aria-live="polite">
          <q-card-section>
            <h2 class="relay-settings-subtitle">{{ $t('relayProviderSettings.queuedTitle') }}</h2>
            <p class="relay-settings-muted">
              {{ $t('relayProviderSettings.queuedBodyBefore') }}
              <router-link to="/relays">{{ $t('palette.cmd.relays.label') }}</router-link>.
            </p>
            <p v-if="productPath" class="relay-settings-note">
              {{ $t('relayProviderSettings.productPreviewPath') }} <router-link :to="productPath">{{ productPath }}</router-link>
            </p>
            <div v-if="operatorPath" class="relay-settings-actions">
              <q-btn outline no-caps color="primary" :label="$t('relayProviderSettings.openOperatorConsole')" :to="operatorPath" />
            </div>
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
import { t } from 'src/i18n'
import { useHiveStore } from 'src/stores/hive'
import { buildRelayProviderProductOperation } from 'src/services/vault/vaultRelayProvider'
import { VAULT_RELAY_REPO_URL } from 'src/config/relay'

export default {
  name: 'RelayProviderSettings',
  data () {
    return {
      form: {
        title: t('relayProviderSettings.defaultTitle'),
        price: '5.000 HBD',
        recurrence: 730,
        relayAccount: ''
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
        { label: t('relayProviderSettings.everyMonth'), value: 730 },
        { label: t('relayProviderSettings.everyWeek'), value: 168 },
        { label: t('relayProviderSettings.everyYear'), value: 8760 }
      ]
    },
    canPublish () {
      return Boolean(this.loggedInUser && this.form.relayAccount.trim() && this.form.price.trim())
    },
    operatorPath () {
      if (!this.loggedInUser) return ''
      const relay = this.form.relayAccount.trim().replace(/^@/, '').toLowerCase()
      const params = new URLSearchParams()
      if (relay) params.set('relay', relay)
      if (this.productPath) {
        const parts = this.productPath.split('/').filter(Boolean)
        if (parts.length === 3) params.set('provider', parts[1] + '/' + parts[2])
      }
      const query = params.toString()
      return '/relays/operator' + (query ? '?' + query : '')
    }
  },
  created () {
    setPageMeta({
      title: t('relayProviderSettings.metaTitle'),
      description: t('relayProviderSettings.metaDescription'),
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
        relayAccount: this.form.relayAccount
      })
      if (!operation) {
        this.error = t('relayProviderSettings.errorInvalid')
        return
      }
      this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
      this.productPath = '/relays/' + this.loggedInUser + '/' + operation[1].permlink
      this.queued = true
    }
  }
}
</script>
