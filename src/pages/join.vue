<template>
  <q-page class="join-page">
    <div class="join-shell">
      <page-header
        :eyebrow="$t('join.eyebrow')"
        :title="$t('join.title')"
        :intro="$t('join.intro')"
      >
        <template #actions>
          <q-btn no-caps outline color="primary" icon="key" :label="$t('join.createKeys')" to="/join/keys" />
          <q-btn no-caps outline color="primary" icon="paid" :label="$t('join.buyCrypto')" to="/join/hivedex" />
          <q-btn no-caps flat color="primary" icon="login" :label="$t('join.alreadyHave')" @click="signIn" />
        </template>
      </page-header>

      <p class="join-start">
        <q-icon name="school" size="16px" aria-hidden="true" />
        {{ $t('join.newToHive') }} <router-link to="/start">{{ $t('join.guideFirst') }}</router-link>.
      </p>

      <section class="join-paths" :aria-label="$t('join.chooseAria')">
        <router-link to="/join/keys" class="join-path">
          <div class="join-path__icon"><q-icon name="key" size="26px" aria-hidden="true" /></div>
          <div>
            <div class="join-path__eyebrow">{{ $t('join.sponsorEyebrow') }}</div>
            <h2 class="join-path__title">{{ $t('join.sponsorTitle') }}</h2>
            <p class="join-path__copy">
              {{ $t('join.sponsorCopy') }}
            </p>
          </div>
          <q-icon name="arrow_forward" size="20px" aria-hidden="true" />
        </router-link>

        <router-link to="/create" class="join-path">
          <div class="join-path__icon"><q-icon name="group_add" size="26px" aria-hidden="true" /></div>
          <div>
            <div class="join-path__eyebrow">{{ $t('join.existingEyebrow') }}</div>
            <h2 class="join-path__title">{{ $t('join.existingTitle') }}</h2>
            <p class="join-path__copy">
              {{ $t('join.existingCopy') }}
            </p>
          </div>
          <q-icon name="arrow_forward" size="20px" aria-hidden="true" />
        </router-link>
      </section>

      <section
        id="free-sponsor-pool"
        class="join-section join-sponsor"
        aria-labelledby="free-sponsor-pool-title"
      >
        <div class="join-section__head">
          <div>
            <div class="join-eyebrow">{{ $t('join.poolEyebrow') }}</div>
            <h2 id="free-sponsor-pool-title" class="join-title">{{ $t('join.poolTitle') }}</h2>
          </div>
        </div>

        <p class="join-sponsor__intro">
          {{ $t('join.poolIntro') }}
        </p>

        <ol class="join-sponsor__steps">
          <li>
            <h3>{{ $t('join.step1Title') }}</h3>
            <p>
              {{ $t('join.step1BodyBefore') }}
              <router-link to="/join/keys">/join/keys</router-link>{{ $t('join.step1BodyAfter') }}
            </p>
          </li>
          <li>
            <h3>{{ $t('join.step2Title') }}</h3>
            <p>
              {{ $t('join.step2Lead') }} <strong>#account-creation</strong> {{ $t('join.step2Mid') }}
              <em>{{ $t('join.step2CopyLabel') }}</em> {{ $t('join.step2Tail') }}
            </p>
          </li>
          <li>
            <h3>{{ $t('join.step3Title') }}</h3>
            <p>
              {{ $t('join.step3Body') }}
            </p>
          </li>
          <li>
            <h3>{{ $t('join.step4Title') }}</h3>
            <p>
              {{ $t('join.step4BodyBefore') }}
              <router-link to="/join/claim-status">/join/claim-status</router-link> {{ $t('join.step4BodyMid') }}
              <em>{{ $t('join.step4CheckLabel') }}</em>{{ $t('join.step4BodyAfter') }}
            </p>
          </li>
        </ol>

        <ul class="join-safety">
          <li>{{ $t('join.safety1') }}</li>
          <li>{{ $t('join.safety2') }}</li>
          <li>{{ $t('join.safety3') }}</li>
        </ul>

        <div class="join-sponsor__actions">
          <q-btn no-caps unelevated color="primary" icon="key" :label="$t('join.createKeys')" to="/join/keys" />
          <q-btn
            no-caps
            outline
            color="primary"
            icon="chat"
            :label="$t('join.openDiscord')"
            :href="brand.discordAccountCreationUrl"
            target="_blank"
            rel="noopener noreferrer"
          />
        </div>
      </section>

      <section class="join-section" aria-labelledby="join-providers">
        <div class="join-section__head">
          <div>
            <div class="join-eyebrow">{{ $t('join.providersEyebrow') }}</div>
            <h2 id="join-providers" class="join-title">{{ $t('join.providersTitle') }}</h2>
          </div>
          <span class="join-verified">{{ $t('join.verifiedDate') }}</span>
        </div>

        <div class="join-provider-grid">
          <q-card v-for="provider in providers" :key="provider.id" flat bordered class="join-provider">
            <q-card-section class="join-provider__body">
              <div class="join-provider__head">
                <div class="join-provider__icon" :style="{ '--provider-accent': provider.accent }">
                  <q-icon :name="provider.icon" size="24px" aria-hidden="true" />
                </div>
                <div class="join-provider__ident">
                  <h3 class="join-provider__name">{{ provider.name }}</h3>
                  <span class="join-provider__badge">{{ provider.badge }}</span>
                </div>
              </div>

              <div class="join-provider__price">
                {{ provider.id === 'hivedex' ? '$' + hivedexPrice : provider.price }}
                <span v-if="provider.id === 'hivedex' && !hivedexLive" class="join-provider__fallback" :title="$t('join.lastKnownTitle')">{{ $t('join.lastKnown') }}</span>
              </div>

              <p class="join-provider__copy">{{ provider.description }}</p>

              <dl class="join-provider__facts">
                <div><dt>{{ $t('join.providerSpeed') }}</dt><dd>{{ provider.speed }}</dd></div>
                <div><dt>{{ $t('join.providerVerification') }}</dt><dd>{{ provider.verification }}</dd></div>
                <div><dt>{{ $t('join.providerKeys') }}</dt><dd>{{ provider.keys }}</dd></div>
              </dl>
            </q-card-section>
            <q-card-actions class="join-provider__actions">
              <q-btn
                v-if="provider.id === 'hivedex'"
                no-caps
                unelevated
                color="primary"
                icon="paid"
                :label="$t('join.payHere')"
                to="/join/hivedex"
                class="join-provider__cta"
              />
              <q-btn
                no-caps
                :unelevated="provider.id !== 'hivedex'"
                :outline="provider.id === 'hivedex'"
                color="primary"
                :label="provider.id === 'hivedex' ? $t('join.openHivedex') : $t('join.openProvider', { provider: provider.name })"
                :href="provider.url"
                target="_blank"
                rel="noopener noreferrer"
                :icon-right="provider.id === 'hivedapps' ? '' : 'open_in_new'"
                class="join-provider__cta"
              />
            </q-card-actions>
          </q-card>
        </div>

        <p class="join-note">
          {{ $t('join.providersNote') }}
        </p>
      </section>

      <section class="join-section join-secondary" :aria-label="$t('join.moreWaysAria')">
        <q-card flat bordered class="join-claim-card">
          <q-card-section>
            <div class="join-eyebrow">{{ $t('join.claimEyebrow') }}</div>
            <h2 class="join-title">{{ $t('join.claimTitle') }}</h2>
            <p class="join-card__copy">
              {{ $t('join.claimCopy') }}
            </p>
          </q-card-section>
          <q-card-actions class="join-claim-card__actions">
            <q-btn no-caps outline color="primary" icon="link" :label="$t('join.openClaim')" to="/create/claim" />
          </q-card-actions>
        </q-card>

        <q-card flat bordered class="join-claim-card">
          <q-card-section>
            <div class="join-eyebrow">{{ $t('join.otherEyebrow') }}</div>
            <h2 class="join-title">{{ $t('join.otherTitle') }}</h2>
            <p class="join-card__copy">
              {{ $t('join.otherCopy') }}
            </p>
          </q-card-section>
          <q-card-actions class="join-claim-card__actions">
            <q-btn
              no-caps
              outline
              color="primary"
              icon="open_in_new"
              :label="$t('join.openSignup')"
              href="https://signup.hive.io/"
              target="_blank"
              rel="noopener noreferrer"
            />
          </q-card-actions>
        </q-card>
      </section>

      <section class="join-explain" aria-labelledby="join-explain-title">
        <h2 id="join-explain-title" class="join-title">{{ $t('join.beforeTitle') }}</h2>
        <div class="join-explain__grid">
          <div>
            <h3>{{ $t('join.keysTitle') }}</h3>
            <p>{{ $t('join.keysBody') }}</p>
          </div>
          <div>
            <h3>{{ $t('join.paysTitle') }}</h3>
            <p>{{ $t('join.paysBody') }}</p>
          </div>
          <div>
            <h3>{{ $t('join.recoverTitle') }}</h3>
            <p>{{ $t('join.recoverBody') }} <router-link to="/join#recovery">{{ $t('join.readRecoveryPolicy') }}</router-link>.</p>
          </div>
        </div>
      </section>

      <section id="recovery" class="join-section join-recovery" aria-labelledby="recovery-title">
        <div class="join-eyebrow">{{ $t('join.recoveryEyebrow') }}</div>
        <h2 id="recovery-title" class="join-title">{{ $t('join.recoveryTitle') }}</h2>
        <p class="join-recovery__intro">
          {{ $t('join.recoveryIntro') }}
        </p>
        <div class="join-recovery__grid">
          <div class="join-recovery__item">
            <h3>{{ $t('join.recoveryStep1Title') }}</h3>
            <p>
              {{ $t('join.recoveryStep1Body') }}
            </p>
          </div>
          <div class="join-recovery__item">
            <h3>{{ $t('join.recoveryStep2Title') }}</h3>
            <p>
              {{ $t('join.recoveryStep2Before') }}
              <strong>@ausbitbank</strong> {{ $t('join.recoveryStep2After') }}
            </p>
          </div>
          <div class="join-recovery__item">
            <h3>{{ $t('join.recoveryStep3Title') }}</h3>
            <p>
              {{ $t('join.recoveryStep3Body') }}
            </p>
          </div>
          <div class="join-recovery__item">
            <h3>{{ $t('join.recoveryStep4Title') }}</h3>
            <p>
              {{ $t('join.recoveryStep4Body') }}
            </p>
          </div>
          <div class="join-recovery__item">
            <h3>{{ $t('join.recoveryStep5Title') }}</h3>
            <p>
              {{ $t('join.recoveryStep5Before') }}
              <a
                :href="brand.discordAccountCreationUrl"
                target="_blank"
                rel="noopener noreferrer"
              >{{ $t('join.discordChannel') }}</a>
              {{ $t('join.recoveryStep5After') }}
            </p>
          </div>
        </div>
      </section>
    </div>
  </q-page>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { openLogin } from 'src/utils/openLogin'
import { BRAND } from 'src/config/brand'
import PageHeader from 'components/ui/PageHeader.vue'
import { t } from 'src/i18n'

const HIDEDEX_PRICE_FALLBACK = '0.49'

export default {
  name: 'joinHivePage',
  components: { PageHeader },
  data () {
    return {
      brand: BRAND,
      hivedexPrice: HIDEDEX_PRICE_FALLBACK,
      hivedexLive: false
    }
  },
  computed: {
    providers () {
      return [
        {
          id: 'ecency',
          name: 'Ecency',
          badge: t('join.provider.ecency.badge'),
          icon: 'mail',
          accent: 'var(--c-primary)',
          price: t('join.provider.ecency.price'),
          speed: t('join.provider.ecency.speed'),
          verification: t('join.provider.ecency.verification'),
          keys: t('join.provider.ecency.keys'),
          description: t('join.provider.ecency.description'),
          url: 'https://ecency.com/signup?referral=ausbitbank'
        },
        {
          id: 'hivedex',
          name: 'Hivedex',
          badge: t('join.provider.hivedex.badge'),
          icon: 'currency_bitcoin',
          accent: 'var(--c-warning)',
          price: t('join.provider.hivedex.price'),
          speed: t('join.provider.hivedex.speed'),
          verification: t('join.provider.hivedex.verification'),
          keys: t('join.provider.hivedex.keys'),
          description: t('join.provider.hivedex.description'),
          url: 'https://hivedex.io/signup'
        },
        {
          id: 'hivedapps',
          name: 'HiveDapps',
          badge: t('join.provider.hivedapps.badge'),
          icon: 'groups',
          accent: 'var(--c-positive)',
          price: t('join.provider.hivedapps.price'),
          speed: t('join.provider.hivedapps.speed'),
          verification: t('join.provider.hivedapps.verification'),
          keys: t('join.provider.hivedapps.keys'),
          description: t('join.provider.hivedapps.description'),
          url: 'https://hivedapps.com'
        },
        {
          id: 'actifit',
          name: 'Actifit',
          badge: t('join.provider.actifit.badge'),
          icon: 'directions_run',
          accent: 'var(--c-secondary)',
          price: t('join.provider.actifit.price'),
          speed: t('join.provider.actifit.speed'),
          verification: t('join.provider.actifit.verification'),
          keys: t('join.provider.actifit.keys'),
          description: t('join.provider.actifit.description'),
          url: 'https://actifit.io/signup'
        }
      ]
    }
  },
  mounted () {
    setPageMeta({
      title: t('join.metaTitle'),
      description: t('join.metaDescription'),
      url: '/join'
    })
    this.loadHivedexPrice()
  },
  methods: {
    signIn () {
      openLogin()
    },
    async loadHivedexPrice () {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 6000)
      try {
        const response = await fetch('https://api2.hivedex.io/price', {
          signal: controller.signal,
          headers: { Accept: 'application/json' }
        })
        if (!response.ok) return
        const data = await response.json()
        const price = Number(data?.price)
        if (Number.isFinite(price) && price > 0) {
          this.hivedexPrice = price.toFixed(2)
          this.hivedexLive = true
        }
      } catch {
        // Keep the last-known fallback; the card labels it as such.
      } finally {
        clearTimeout(timer)
      }
    }
  }
}
</script>

<style scoped>
.join-page {
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.join-shell {
  width: min(1120px, 100%);
  margin: 0 auto;
}

.join-start {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin: var(--space-3) 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.join-start a {
  color: var(--c-link);
  font-weight: 600;
}

.join-paths {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: var(--space-4);
  margin: var(--space-5) 0 var(--space-6);
}

.join-path {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background:
    linear-gradient(145deg, color-mix(in srgb, var(--c-primary) 10%, transparent), transparent 55%),
    var(--c-card);
  color: inherit;
  text-decoration: none;
  transition: border-color 0.16s ease, transform 0.16s ease, background 0.16s ease;
}

.join-path:hover {
  border-color: color-mix(in srgb, var(--c-primary) 45%, var(--c-border));
  background:
    linear-gradient(145deg, color-mix(in srgb, var(--c-primary) 15%, transparent), transparent 55%),
    var(--c-card);
  transform: translateY(-1px);
}

.join-path__icon {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: var(--radius-lg);
  color: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 12%, transparent);
}

.join-path__eyebrow,
.join-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.join-path__title {
  margin: 0.15rem 0 0.35rem;
  font-size: var(--fs-base);
  font-weight: 600;
}

.join-path__copy {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.join-section {
  margin-top: var(--space-6);
}

.join-section__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.join-title {
  margin: 0.2rem 0 0;
  font-size: var(--fs-lg);
  font-weight: 600;
}

.join-verified {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.join-provider-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: var(--space-4);
}

.join-provider {
  display: flex;
  flex-direction: column;
  background: var(--c-card);
}

.join-provider__body {
  flex: 1;
}

.join-provider__head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.join-provider__icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 11px;
  color: var(--provider-accent, var(--c-primary));
  background: color-mix(in srgb, var(--provider-accent, var(--c-primary)) 12%, transparent);
}

.join-provider__name {
  margin: 0;
  font-size: var(--fs-base);
  font-weight: 600;
}

.join-provider__badge {
  display: inline-block;
  margin-top: 2px;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.join-provider__price {
  margin: var(--space-3) 0 var(--space-2);
  font-size: var(--fs-lg);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.join-provider__fallback {
  display: inline-block;
  margin-left: 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 400;
  vertical-align: middle;
}

.join-provider__copy {
  margin: 0 0 var(--space-3);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.join-provider__facts {
  display: grid;
  gap: 0.35rem;
  margin: 0;
  font-size: var(--fs-xs);
}

.join-provider__facts div {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  border-top: 1px solid var(--c-border-subtle);
  padding-top: 0.35rem;
}

.join-provider__facts dt {
  color: var(--c-text-faint);
}

.join-provider__facts dd {
  margin: 0;
  color: var(--c-text);
  text-align: right;
}

.join-provider__actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0 var(--space-4) var(--space-4);
}

.join-provider__cta {
  width: 100%;
}

.join-note {
  margin: var(--space-3) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.join-secondary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: var(--space-4);
}

.join-claim-card {
  background: var(--c-card);
}

.join-card__copy {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.join-claim-card__actions {
  padding: 0 var(--space-4) var(--space-4);
}

.join-explain {
  margin-top: var(--space-6);
  padding-top: var(--space-4);
  border-top: 1px solid var(--c-border-subtle);
}

.join-explain a,
.join-recovery__item a {
  color: var(--c-link);
  font-weight: 600;
}

.join-sponsor,
.join-recovery {
  padding: var(--space-4);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-card);
}

.join-sponsor__intro,
.join-recovery__intro {
  margin: 0 0 var(--space-3);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.join-sponsor__steps {
  display: grid;
  gap: var(--space-3);
  margin: 0;
  padding-left: 1.25rem;
}

.join-sponsor__steps h3 {
  margin: 0 0 0.2rem;
  font-size: var(--fs-sm);
  font-weight: 600;
}

.join-sponsor__steps p {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.join-sponsor__steps a {
  color: var(--c-link);
  font-weight: 600;
}

.join-safety {
  display: grid;
  gap: 0.3rem;
  margin: var(--space-3) 0 0;
  padding: var(--space-3) var(--space-3) var(--space-3) 2rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 30%, transparent);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.join-sponsor__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-4);
}

.join-recovery__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: var(--space-4);
  margin-top: var(--space-3);
}

.join-recovery__item h3 {
  margin: 0 0 0.3rem;
  font-size: var(--fs-sm);
  font-weight: 600;
}

.join-recovery__item p {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.join-explain__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: var(--space-4);
  margin-top: var(--space-3);
}

.join-explain h3 {
  margin: 0 0 0.3rem;
  font-size: var(--fs-sm);
  font-weight: 600;
}

.join-explain p {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

@media (max-width: 599px) {
  .join-page {
    padding: var(--space-4) var(--space-3) var(--space-5);
  }

  .join-path {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .join-path > .q-icon:last-child {
    display: none;
  }
}
</style>
