<template>
  <q-page class="relays-page">
    <div class="relays-shell">
      <nav class="relays-crumb" aria-label="Breadcrumb">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>Vault relays</span>
      </nav>

      <header class="relays-head">
        <p class="relays-kicker">Banksia Vault</p>
        <h1 class="relays-title">Run your own relay — or let someone run it for you.</h1>
        <p class="relays-lede">
          A relay issues access while your dashboard is offline. The open-source
          relay is the self-custody path. Managed providers are ordinary Hive
          Open Market subscriptions you can compare and pay for from this page.
        </p>
      </header>

      <section class="relays-selfhost" aria-labelledby="relays-selfhost-title">
        <div class="relays-selfhost__copy">
          <p class="relays-selfhost__kicker">Recommended for technical creators</p>
          <h2 id="relays-selfhost-title" class="relays-selfhost__title">Self-host the open-source relay</h2>
          <p class="relays-selfhost__lede">
            You keep the encrypted bundle, the SQLite state and the relay account.
            Banksia never needs to hold your content keys. Node or Docker is enough.
          </p>
          <ul class="relays-selfhost__list">
            <li>Dedicated Hive posting account; no creator keys and no funds.</li>
            <li>Certificate revocation, sharded bulletins and reader-device keys.</li>
            <li>The dashboard generates the exact <code>init</code> / <code>doctor</code> / <code>run</code> commands.</li>
          </ul>
        </div>
        <div class="relays-selfhost__actions">
          <a
            class="relays-button relays-button--primary"
            :href="selfHostUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            View the relay repository
          </a>
          <a
            class="relays-button"
            :href="opsUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            Operator guide
          </a>
          <p class="relays-selfhost__hint">
            Already self-hosting? Open your Vault dashboard to authorise the relay
            account and export the bundle.
          </p>
        </div>
      </section>

      <section aria-labelledby="relays-providers-title">
        <div class="relays-section-head">
          <div>
            <h2 id="relays-providers-title" class="relays-section-title">Managed providers</h2>
            <p class="relays-muted">
              Hive Open Market subscriptions from independent operators. Each
              listing names the relay account you authorise and how to hand over
              the encrypted bundle.
            </p>
          </div>
          <div class="relays-section-actions">
            <q-btn v-if="loggedInUser" flat no-caps color="primary" label="Offer a relay service" to="/settings/relay-provider" />
            <q-btn flat no-caps color="primary" icon="refresh" label="Refresh" :loading="loading" @click="load(true)" />
          </div>
        </div>

        <div v-if="loading" class="relays-grid" aria-busy="true" aria-label="Loading relay providers">
          <q-card v-for="n in 2" :key="n" flat bordered class="relays-card">
            <q-card-section>
              <q-skeleton type="rect" height="20px" width="45%" />
              <q-skeleton type="rect" height="14px" class="q-mt-md" />
              <q-skeleton type="rect" height="14px" width="65%" class="q-mt-sm" />
            </q-card-section>
          </q-card>
        </div>

        <q-banner v-else-if="error" rounded class="relays-banner relays-banner--warning" role="alert">
          <template #avatar><q-icon name="error_outline" /></template>
          {{ error }}
        </q-banner>

        <div v-else-if="!providers.length" class="relays-empty">
          <h3>No managed providers listed yet</h3>
          <p>
            The self-hosted relay is available today. A provider listing is a
            normal Hive Open Market product tagged <code>vault-relay</code>; it
            will appear here when an operator publishes one.
          </p>
          <a class="relays-button" :href="selfHostUrl" target="_blank" rel="noopener noreferrer">
            Start with the open-source relay
          </a>
        </div>

        <div v-else class="relays-grid">
          <article
            v-for="provider in providers"
            :key="provider.author + '/' + provider.permlink"
            class="relays-card"
          >
            <div class="relays-card__head">
              <div>
                <p class="relays-card__eyebrow">Managed relay</p>
                <h3 class="relays-card__title">
                  <router-link :to="providerPath(provider)">{{ provider.title }}</router-link>
                </h3>
                <p class="relays-card__author">
                  by <router-link :to="'/@' + provider.author">@{{ provider.author }}</router-link>
                  <template v-if="provider.relay.region">
                    <span aria-hidden="true"> · </span>{{ provider.relay.region }}
                  </template>
                </p>
                <p v-if="statusFor(provider)" class="relays-card__live">
                  <span class="relays-live-dot" :class="{ 'relays-live-dot--warn': !relayHealthy(provider) }" aria-hidden="true"></span>
                  {{ statusLabel(provider) }}
                </p>
              </div>
              <p class="relays-card__price">
                {{ provider.priceLabel }}
                <span>{{ cadence(provider) }}</span>
              </p>
            </div>

            <p v-if="provider.relay.features.length" class="relays-card__features">
              <span v-for="feature in provider.relay.features.slice(0, 3)" :key="feature">{{ feature }}</span>
            </p>

            <dl class="relays-card__facts">
              <div><dt>Relay account</dt><dd>@{{ provider.relay.relayAccount }}</dd></div>
              <div><dt>Onboarding</dt><dd>{{ onboardingLabel(provider) }}</dd></div>
              <div><dt>Capacity</dt><dd>{{ provider.relay.maxBlogs }} blog{{ provider.relay.maxBlogs === 1 ? '' : 's' }}</dd></div>
            </dl>

            <div class="relays-card__actions">
              <router-link class="relays-button relays-button--primary" :to="providerPath(provider)">
                View relay plan
              </router-link>
              <a
                v-if="provider.relay.support"
                class="relays-link"
                :href="provider.relay.support"
                target="_blank"
                rel="noopener noreferrer"
              >
                Support
              </a>
            </div>
          </article>
        </div>
      </section>

      <section class="relays-resources" aria-labelledby="relays-resources-title">
        <div class="relays-section-head">
          <div>
            <h2 id="relays-resources-title" class="relays-section-title">Relay resources at scale</h2>
            <p class="relays-muted">
              A relay spends RC only when it publishes a grant bulletin, not per
              subscriber. Estimates use the chain's current comment cost and the
              five-day RC regeneration window.
            </p>
          </div>
        </div>
        <div class="relays-resources__grid">
          <div class="relays-resources__form">
            <label for="capacity-tenants">Blogs</label>
            <input id="capacity-tenants" v-model.number="capacity.tenants" type="number" min="1" max="1000" />
            <label for="capacity-bulletins">Bulletins per blog per day</label>
            <input id="capacity-bulletins" v-model.number="capacity.bulletinsPerTenantPerDay" type="number" min="1" max="48" />
            <label for="capacity-shards">Shards per bulletin</label>
            <input id="capacity-shards" v-model.number="capacity.shardsPerBulletin" type="number" min="1" max="10" />
            <label for="capacity-hp">Relay HP</label>
            <input id="capacity-hp" v-model.number="capacity.hp" type="number" min="1" max="10000000" />
            <p class="relays-resources__result" aria-live="polite">
              <strong>{{ Math.ceil(capacityEstimate.hpNeeded) }} HP</strong>
              for {{ capacity.tenants }} blog{{ capacity.tenants === 1 ? '' : 's' }},
              about {{ compactRc(capacityEstimate.rcPerDay) }} RC/day.
              Your {{ capacity.hp }} HP supports about
              <strong>{{ capacityEstimate.maxTenants }}</strong> blogs at this rate.
            </p>
            <p class="relays-resources__source">
              <template v-if="capacityInputs">
                Live chain data: {{ compactRc(capacityInputs.commentCost) }} RC per comment,
                {{ compactRc(capacityInputs.rcPerHp) }} RC per HP.
              </template>
              <template v-else>Using conservative defaults; live chain data unavailable.</template>
            </p>
          </div>
          <table class="relays-resources__table">
            <caption>HP needed at {{ capacity.bulletinsPerTenantPerDay }} bulletin(s) per blog per day</caption>
            <thead>
              <tr><th scope="col">Blogs</th><th scope="col">HP</th><th scope="col">RC/day</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in capacityScales" :key="row.tenants">
                <th scope="row">{{ row.tenants }}</th>
                <td>{{ Math.ceil(row.estimate.hpNeeded) }}</td>
                <td>{{ compactRc(row.estimate.rcPerDay) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="relays-how" aria-labelledby="relays-how-title">
        <h2 id="relays-how-title" class="relays-section-title">How a managed relay works</h2>
        <ol class="relays-steps">
          <li>
            <strong>Pay the provider.</strong>
            The listing is a Hive Open Market subscription, paid directly in HBD
            with the same signing queue as any other purchase.
          </li>
          <li>
            <strong>Authorise their relay account.</strong>
            Your dashboard reads the relay account's on-chain posting key and
            signs a 90-day certificate. You never share a Hive key.
          </li>
          <li>
            <strong>Hand over this period's bundle.</strong>
            The bundle is encrypted; the provider uses it to issue grants. You can
            revoke the certificate at any time.
          </li>
          <li>
            <strong>Keep the escape hatch.</strong>
            The relay is optional. If the provider disappears, revoke the
            certificate and the normal paywall/manual issuance still works.
          </li>
        </ol>
      </section>
    </div>
  </q-page>
</template>

<style scoped>
.relays-page {
  background: var(--c-bg);
}

.relays-shell {
  max-width: 1080px;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
}

.relays-crumb {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin-bottom: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.relays-crumb a {
  color: var(--c-link);
  text-decoration: none;
}

.relays-head {
  margin-bottom: 1.4rem;
}

.relays-kicker {
  margin: 0 0 0.35rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.relays-title {
  margin: 0;
  max-width: 24ch;
  font-size: clamp(1.7rem, 4vw, 2.5rem);
  line-height: 1.15;
}

.relays-lede {
  margin: 0.7rem 0 0;
  max-width: 70ch;
  color: var(--c-text-muted);
  font-size: var(--fs-base);
  line-height: 1.6;
}

.relays-selfhost {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 1.5rem;
  align-items: center;
  margin: 1.5rem 0 2rem;
  padding: 1.5rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 28%, var(--c-border));
  border-radius: var(--skin-radius-card, 12px);
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--c-primary) 9%, var(--c-surface)), var(--c-surface) 62%);
}

.relays-selfhost__kicker {
  margin: 0 0 0.35rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.relays-selfhost__title {
  margin: 0;
  font-size: clamp(1.3rem, 2.6vw, 1.8rem);
}

.relays-selfhost__lede {
  margin: 0.5rem 0 0;
  max-width: 62ch;
  color: var(--c-text-soft);
  font-size: var(--fs-base);
  line-height: 1.55;
}

.relays-selfhost__list {
  display: grid;
  gap: 0.3rem;
  margin: 0.8rem 0 0;
  padding-left: 1.1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.relays-selfhost__list code {
  padding: 0.05rem 0.2rem;
  border-radius: 4px;
  background: var(--c-surface-2);
}

.relays-selfhost__actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.5rem;
  min-width: 220px;
}

.relays-selfhost__hint {
  margin: 0.2rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.relays-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.8rem;
}

.relays-section-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.relays-section-title {
  margin: 0;
  font-size: var(--fs-md);
}

.relays-muted {
  margin: 0.35rem 0 0;
  max-width: 70ch;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.relays-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 1rem;
}

.relays-card {
  padding: 1rem 1.1rem;
  border: 1px solid var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  background: var(--c-surface);
}

.relays-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.8rem;
}

.relays-card__eyebrow {
  margin: 0 0 0.2rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.relays-card__title {
  margin: 0;
  font-size: var(--fs-base);
  line-height: 1.3;
}

.relays-card__title a {
  color: var(--c-text);
  text-decoration: none;
}

.relays-card__title a:hover {
  color: var(--c-link);
}

.relays-card__author {
  margin: 0.25rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.relays-card__author a {
  color: var(--c-link);
}

.relays-card__price {
  flex: none;
  margin: 0;
  text-align: right;
  font-weight: 700;
}

.relays-card__price span {
  display: block;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 500;
}

.relays-card__features {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin: 0.75rem 0 0;
}

.relays-card__features span {
  padding: 0.1rem 0.45rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.relays-card__facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 0.6rem;
  margin: 0.8rem 0 0;
}

.relays-card__facts dt {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.relays-card__facts dd {
  margin: 0.15rem 0 0;
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
}

.relays-card__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-top: 0.9rem;
}

.relays-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 0.5rem 0.9rem;
  border: 1px solid var(--c-border-strong);
  border-radius: 999px;
  background: transparent;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  text-align: center;
  text-decoration: none;
}

.relays-button--primary {
  border-color: var(--c-primary);
  background: var(--c-primary);
  color: var(--c-on-primary);
}

.relays-button:hover {
  filter: brightness(1.05);
}

.relays-link {
  color: var(--c-link);
  font-size: var(--fs-xs);
}

.relays-banner {
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.relays-banner--warning {
  border-color: var(--c-warning);
}

.relays-empty {
  padding: 1.2rem;
  border: 1px dashed var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  color: var(--c-text-muted);
}

.relays-empty h3 {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
}

.relays-empty p {
  margin: 0.4rem 0 0;
  max-width: 70ch;
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.relays-empty code {
  padding: 0.05rem 0.2rem;
  border-radius: 4px;
  background: var(--c-surface-2);
}

.relays-empty .relays-button {
  margin-top: 0.8rem;
}

.relays-how {
  margin-top: 2rem;
  padding-top: 1.4rem;
  border-top: 1px solid var(--c-border);
}

.relays-steps {
  display: grid;
  gap: 0.8rem;
  margin: 0.8rem 0 0;
  padding-left: 1.2rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.relays-steps strong {
  color: var(--c-text);
}

@media (max-width: 700px) {
  .relays-selfhost {
    grid-template-columns: minmax(0, 1fr);
  }

  .relays-selfhost__actions {
    min-width: 0;
  }

  .relays-card__head {
    flex-direction: column;
  }

  .relays-card__price {
    text-align: left;
  }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { fetchAccounts, fetchRankedPosts } from 'src/services/chainData'
import { useHiveStore } from 'src/stores/hive'
import {
  RELAY_PROVIDER_TAG,
  isRelayProviderAvailable,
  parseRelayAccountStatus,
  parseRelayProvider,
  relayProviderBilling,
  relayProviderStatusLabel
} from 'src/services/vaultRelayProvider'
import {
  estimateRelayCapacity,
  fetchRelayCapacityInputs
} from 'src/services/relayCapacity'
import { VAULT_RELAY_OPS_URL, VAULT_RELAY_REPO_URL } from 'src/config/relay'

export default {
  name: 'RelayDirectory',
  data () {
    return {
      loading: true,
      error: '',
      providers: [],
      statuses: {},
      capacityInputs: null,
      capacity: {
        hp: 100,
        tenants: 25,
        bulletinsPerTenantPerDay: 1,
        shardsPerBulletin: 1
      }
    }
  },
  computed: {
    loggedInUser () {
      return useHiveStore().user.username || ''
    },
    selfHostUrl () {
      return VAULT_RELAY_REPO_URL
    },
    opsUrl () {
      return VAULT_RELAY_OPS_URL
    },
    capacityEstimate () {
      return estimateRelayCapacity({
        hp: this.capacity.hp,
        tenants: this.capacity.tenants,
        bulletinsPerTenantPerDay: this.capacity.bulletinsPerTenantPerDay,
        shardsPerBulletin: this.capacity.shardsPerBulletin,
        commentCost: this.capacityInputs ? this.capacityInputs.commentCost : undefined,
        rcPerHp: this.capacityInputs ? this.capacityInputs.rcPerHp : undefined
      })
    },
    capacityScales () {
      return [1, 10, 25, 100].map(tenants => ({
        tenants,
        estimate: estimateRelayCapacity({
          hp: this.capacity.hp,
          tenants,
          bulletinsPerTenantPerDay: this.capacity.bulletinsPerTenantPerDay,
          shardsPerBulletin: this.capacity.shardsPerBulletin,
          commentCost: this.capacityInputs ? this.capacityInputs.commentCost : undefined,
          rcPerHp: this.capacityInputs ? this.capacityInputs.rcPerHp : undefined
        })
      }))
    }
  },
  created () {
    this.updateMeta()
    this.load()
    this.loadCapacityInputs()
  },
  methods: {
    async load (force = false) {
      this.loading = true
      this.error = ''
      try {
        // Hivemind caps get_ranked_posts at 20 per page. Page with the last
        // post cursor so a growing directory is not silently truncated.
        const observer = useHiveStore().user.username || ''
        const seen = new Set()
        const providers = []
        let cursor = null
        for (let page = 0; page < 5; page++) {
          const params = {
            sort: 'created',
            tag: RELAY_PROVIDER_TAG,
            observer,
            limit: 20
          }
          if (cursor) {
            params.start_author = cursor.author
            params.start_permlink = cursor.permlink
          }
          const posts = await fetchRankedPosts(params, { force })
          const rows = Array.isArray(posts) ? posts : []
          for (const post of rows) {
            const provider = parseRelayProvider(post)
            if (!provider || !isRelayProviderAvailable(provider)) continue
            const key = provider.author + '/' + provider.permlink
            if (seen.has(key)) continue
            seen.add(key)
            providers.push(provider)
          }
          if (rows.length < 20) break
          const last = rows[rows.length - 1]
          if (!last || !last.author || !last.permlink) break
          cursor = { author: last.author, permlink: last.permlink }
        }
        this.providers = providers
        this.loadStatuses()
      } catch (error) {
        const message = error && error.message ? error.message : ''
        // Hivemind refuses get_ranked_posts for a tag that no post has used
        // yet. That is an empty directory, not a broken page.
        if (/tag .* does not exist/i.test(message)) {
          this.providers = []
          this.error = ''
        } else {
          this.error = message || 'Relay providers could not be loaded.'
        }
      } finally {
        this.loading = false
      }
    },
    async loadStatuses () {
      if (!this.providers.length) {
        this.statuses = {}
        return
      }
      const names = [...new Set(this.providers.map(provider => provider.relay.relayAccount))]
      let accounts
      try {
        accounts = await fetchAccounts(names)
      } catch {
        accounts = []
      }
      const byName = new Map((accounts || []).map(account => [String(account.name || '').toLowerCase(), account]))
      const statuses = {}
      for (const provider of this.providers) {
        const account = byName.get(provider.relay.relayAccount)
        const status = parseRelayAccountStatus(account)
        if (status) statuses[provider.author + '/' + provider.permlink] = status
      }
      this.statuses = statuses
    },
    async loadCapacityInputs () {
      try {
        this.capacityInputs = await fetchRelayCapacityInputs()
      } catch {
        this.capacityInputs = null
      }
    },
    providerKey (provider) {
      return provider.author + '/' + provider.permlink
    },
    statusFor (provider) {
      return this.statuses[this.providerKey(provider)] || null
    },
    statusLabel (provider) {
      return relayProviderStatusLabel(this.statusFor(provider))
    },
    relayHealthy (provider) {
      const status = this.statusFor(provider)
      return Boolean(status && status.ok)
    },
    compactRc (value) {
      const number = Number(value) || 0
      if (number >= 1e12) return (number / 1e12).toFixed(1) + 'T'
      if (number >= 1e9) return (number / 1e9).toFixed(1) + 'B'
      if (number >= 1e6) return (number / 1e6).toFixed(1) + 'M'
      return String(Math.round(number))
    },
    providerPath (provider) {
      return '/relays/' + encodeURIComponent(provider.author) + '/' + encodeURIComponent(provider.permlink)
    },
    cadence (provider) {
      return relayProviderBilling(provider).replace(provider.priceLabel + ' ', '')
    },
    onboardingLabel (provider) {
      return provider.relay.onboarding === 'upload' ? 'Upload portal' : 'Operator handoff'
    },
    updateMeta () {
      setPageMeta({
        title: 'Vault relays — Banksia',
        description: 'Run your own Banksia Vault relay or compare managed relay providers paid through Hive Open Market.',
        url: '/relays',
        type: 'website',
        noindex: false
      })
    }
  }
}
</script>

<style scoped>
.relays-card__live {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin: 0.35rem 0 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
}

.relays-live-dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: var(--c-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--c-primary) 18%, transparent);
}

.relays-live-dot--warn {
  background: var(--c-warning);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--c-warning) 18%, transparent);
}

.relays-resources {
  margin-top: 2rem;
}

.relays-resources__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 1rem;
  margin-top: 0.8rem;
}

.relays-resources__form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 7rem;
  gap: 0.5rem 0.8rem;
  align-items: center;
  padding: 1rem;
  border: 1px solid var(--c-border);
  border-radius: 12px;
  background: var(--c-surface);
}

.relays-resources__form label {
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
}

.relays-resources__form input {
  width: 100%;
  padding: 0.35rem 0.5rem;
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  background: var(--c-bg);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-sm);
}

.relays-resources__result {
  grid-column: 1 / -1;
  margin: 0.4rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.relays-resources__source {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.relays-resources__table {
  width: 100%;
  border-collapse: collapse;
  border: 1px solid var(--c-border);
  border-radius: 12px;
  background: var(--c-surface);
  font-size: var(--fs-sm);
}

.relays-resources__table caption {
  padding: 0.8rem 0.8rem 0.4rem;
  color: var(--c-text-muted);
  text-align: left;
  font-size: var(--fs-xs);
}

.relays-resources__table th,
.relays-resources__table td {
  padding: 0.5rem 0.8rem;
  border-top: 1px solid var(--c-border);
  text-align: left;
}

.relays-resources__table td {
  font-variant-numeric: tabular-nums;
}

@media (max-width: 720px) {
  .relays-resources__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
