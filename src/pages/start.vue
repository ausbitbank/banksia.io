<template>
  <q-page class="start-page">
    <div class="start-shell">
      <header class="start-hero">
        <p class="start-eyebrow">
          <span class="home-live-dot is-live" aria-hidden="true"></span>
          {{ $t('startPage.eyebrow') }}
        </p>
        <h1 class="start-title">{{ $t('startPage.title') }}</h1>
        <p class="start-lede">
          {{ $t('startPage.lede') }}
        </p>
        <div class="start-hero__actions">
          <q-btn unelevated no-caps color="primary" icon="explore" :label="$t('startPage.exploreHive')" to="/created" />
          <q-btn outline no-caps color="primary" icon="person_add" :label="$t('guest.cta')" to="/join" />
          <a class="start-textlink" href="#glossary">{{ $t('startPage.jumpToGlossary') }} <span aria-hidden="true">↓</span></a>
        </div>
        <p class="start-hero__note">
          <q-icon name="lock" size="14px" aria-hidden="true" />
          {{ $t('startPage.noAccountNeeded') }}
        </p>
      </header>

      <section class="start-section" aria-labelledby="start-paths-title">
        <div class="start-section__head">
          <p class="start-kicker">{{ $t('startPage.threeWaysIn') }}</p>
          <h2 id="start-paths-title" class="start-h2">{{ $t('startPage.pickStartingPoint') }}</h2>
        </div>
        <div class="start-paths">
          <article class="start-card">
            <q-icon name="visibility" size="22px" class="start-card__icon" aria-hidden="true" />
            <h3 class="start-card__title">{{ $t('startPage.justLooking') }}</h3>
            <p class="start-card__copy">
              {{ $t('startPage.justLookingCopy') }}
            </p>
            <router-link class="start-card__link" to="/created">{{ $t('shortcuts.go.explore') }} <span aria-hidden="true">→</span></router-link>
          </article>
          <article class="start-card">
            <q-icon name="person_add" size="22px" class="start-card__icon" aria-hidden="true" />
            <h3 class="start-card__title">{{ $t('startPage.readyToJoin') }}</h3>
            <p class="start-card__copy">
              {{ $t('startPage.readyToJoinCopyBefore') }}
              <router-link to="/join/keys">/join/keys</router-link>
              {{ $t('startPage.readyToJoinCopyDiscord') }}
              <a :href="brand.discordAccountCreationUrl" target="_blank" rel="noopener noreferrer">#account-creation</a>
              {{ $t('startPage.readyToJoinCopyAfter') }}
            </p>
            <router-link class="start-card__link" to="/join">{{ $t('startPage.seeAccountOptions') }} <span aria-hidden="true">→</span></router-link>
            <router-link class="start-card__subLink" to="/join#free-sponsor-pool">{{ $t('startPage.howSponsorPoolWorks') }}</router-link>
          </article>
          <article class="start-card">
            <q-icon name="login" size="22px" class="start-card__icon" aria-hidden="true" />
            <h3 class="start-card__title">{{ $t('startPage.alreadyOnHive') }}</h3>
            <p class="start-card__copy">
              {{ $t('startPage.alreadyOnHiveCopy') }}
            </p>
            <button type="button" class="start-card__link" @click="openSignIn">{{ $t('startPage.signInNow') }} <span aria-hidden="true">→</span></button>
            <a class="start-card__subLink" href="#signing-in">{{ $t('startPage.howSigningInWorks') }}</a>
          </article>
        </div>
      </section>

      <section class="start-section" aria-labelledby="start-minutes-title">
        <div class="start-section__head">
          <p class="start-kicker">{{ $t('startPage.firstSteps') }}</p>
          <h2 id="start-minutes-title" class="start-h2">{{ $t('startPage.firstTenMinutes') }}</h2>
        </div>
        <ol class="start-steps">
          <li class="start-step">
            <span class="start-step__number" aria-hidden="true">1</span>
            <div>
              <h3 class="start-step__title">{{ $t('startPage.readSomething') }}</h3>
              <p class="start-step__copy">{{ $t('startPage.readSomethingCopy') }}</p>
            </div>
          </li>
          <li class="start-step">
            <span class="start-step__number" aria-hidden="true">2</span>
            <div>
              <h3 class="start-step__title">{{ $t('startPage.findYourPeople') }}</h3>
              <p class="start-step__copy">{{ $t('nav.footer.browse') }} <router-link to="/communities">{{ $t('startPage.communitiesLink') }}</router-link> {{ $t('startPage.findYourPeopleCopyBetween') }} <router-link to="/trending">{{ $t('startPage.trendingTagsLink') }}</router-link> {{ $t('startPage.findYourPeopleCopyAfter') }}</p>
            </div>
          </li>
          <li class="start-step">
            <span class="start-step__number" aria-hidden="true">3</span>
            <div>
              <h3 class="start-step__title">{{ $t('startPage.chooseHowToJoin') }}</h3>
              <p class="start-step__copy">
                {{ $t('startPage.chooseHowToJoinCopyBefore') }}
                <router-link to="/join/keys">/join/keys</router-link>
                {{ $t('startPage.chooseHowToJoinCopyDiscord') }}
                <a :href="brand.discordAccountCreationUrl" target="_blank" rel="noopener noreferrer">#account-creation</a>
                {{ $t('startPage.chooseHowToJoinCopyAfter') }}
                <router-link to="/join#free-sponsor-pool">{{ $t('startPage.howSponsorPoolWorks') }}</router-link>.
              </p>
            </div>
          </li>
          <li class="start-step">
            <span class="start-step__number" aria-hidden="true">4</span>
            <div>
              <h3 class="start-step__title">{{ $t('startPage.saveYourKeys') }}</h3>
              <p class="start-step__copy">{{ $t('startPage.saveYourKeysCopy') }}</p>
            </div>
          </li>
          <li class="start-step">
            <span class="start-step__number" aria-hidden="true">5</span>
            <div>
              <h3 class="start-step__title">{{ $t('startPage.sayHello') }}</h3>
              <p class="start-step__copy">{{ $t('startPage.sayHelloCopyBefore') }} <router-link to="/compose">{{ $t('startPage.composerLink') }}</router-link>. {{ $t('startPage.sayHelloCopyAfter') }}</p>
            </div>
          </li>
        </ol>
      </section>

      <section id="glossary" class="start-section start-section--glossary" aria-labelledby="start-glossary-title">
        <div class="start-section__head">
          <p class="start-kicker">{{ $t('startPage.plainEnglish') }}</p>
          <h2 id="start-glossary-title" class="start-h2">{{ $t('startPage.wordsYouWillSee') }}</h2>
          <p class="start-section__intro">
            {{ $t('startPage.glossaryIntro') }}
          </p>
        </div>
        <dl class="start-glossary">
          <div class="start-glossary__item">
            <dt>Hive</dt>
            <dd>{{ $t('startPage.glossaryHive') }}</dd>
          </div>
          <div class="start-glossary__item">
            <dt>HIVE</dt>
            <dd>{{ $t('startPage.glossaryHiveToken') }}</dd>
          </div>
          <div class="start-glossary__item">
            <dt>HBD</dt>
            <dd>{{ $t('startPage.glossaryHbd') }}</dd>
          </div>
          <div class="start-glossary__item">
            <dt>{{ $t('startPage.hivePowerTerm') }}</dt>
            <dd>{{ $t('startPage.glossaryHivePower') }}</dd>
          </div>
          <div class="start-glossary__item">
            <dt>{{ $t('nav.links.wallet.title') }}</dt>
            <dd>{{ $t('startPage.glossaryWallet') }}</dd>
          </div>
          <div class="start-glossary__item">
            <dt>{{ $t('queue.postingKey') }}</dt>
            <dd>{{ $t('startPage.glossaryPostingKey') }}</dd>
          </div>
          <div class="start-glossary__item">
            <dt>{{ $t('queue.activeKey') }}</dt>
            <dd>{{ $t('startPage.glossaryActiveKey') }}</dd>
          </div>
          <div class="start-glossary__item">
            <dt>{{ $t('startPage.ownerKeyTerm') }}</dt>
            <dd>{{ $t('startPage.glossaryOwnerKey') }}</dd>
          </div>
          <div class="start-glossary__item">
            <dt>{{ $t('userLogin.witness') }}</dt>
            <dd>{{ $t('startPage.glossaryWitness') }}</dd>
          </div>
          <div class="start-glossary__item">
            <dt>{{ $t('startPage.resourceCreditsTerm') }}</dt>
            <dd>{{ $t('startPage.glossaryResourceCredits') }}</dd>
          </div>
          <div class="start-glossary__item">
            <dt>{{ $t('queue.customJson.community') }}</dt>
            <dd>{{ $t('startPage.glossaryCommunity') }}</dd>
          </div>
          <div class="start-glossary__item">
            <dt>{{ $t('startPage.delegationTerm') }}</dt>
            <dd>{{ $t('startPage.glossaryDelegation') }}</dd>
          </div>
        </dl>
      </section>

      <section id="signing-in" class="start-section" aria-labelledby="start-signin-title">
        <div class="start-section__head">
          <p class="start-kicker">{{ $t('startPage.signingIn') }}</p>
          <h2 id="start-signin-title" class="start-h2">{{ $t('startPage.threeWaysToKeepKeys') }}</h2>
          <p class="start-section__intro">
            {{ $t('startPage.signingInIntro') }}
          </p>
        </div>
        <div class="start-methods">
          <article class="start-method">
            <q-icon name="extension" size="20px" class="start-method__icon" aria-hidden="true" />
            <h3 class="start-method__title">Hive Keychain</h3>
            <p class="start-method__copy">{{ $t('startPage.keychainCopy') }}</p>
          </article>
          <article class="start-method">
            <q-icon name="smartphone" size="20px" class="start-method__icon" aria-hidden="true" />
            <h3 class="start-method__title">HiveAuth</h3>
            <p class="start-method__copy">{{ $t('startPage.hiveauthCopy') }}</p>
          </article>
          <article class="start-method">
            <q-icon name="lock" size="20px" class="start-method__icon" aria-hidden="true" />
            <h3 class="start-method__title">SmartLock</h3>
            <p class="start-method__copy">{{ $t('startPage.smartlockCopy') }}</p>
          </article>
        </div>
        <p class="start-section__note">
          {{ $t('startPage.signInNoteBefore') }} <strong>{{ $t('userLogin.signIn') }}</strong> {{ $t('startPage.signInNoteAfter') }}
        </p>
        <div class="start-section__actions">
          <q-btn unelevated no-caps color="primary" icon="login" :label="$t('userLogin.signIn')" @click="openSignIn" />
          <q-btn outline no-caps color="primary" icon="person_add" :label="$t('guest.cta')" to="/join" />
        </div>
      </section>

      <section class="start-section start-section--safety" aria-labelledby="start-safety-title">
        <div class="start-section__head">
          <p class="start-kicker">{{ $t('startPage.staySafe') }}</p>
          <h2 id="start-safety-title" class="start-h2">{{ $t('startPage.threeRules') }}</h2>
        </div>
        <ol class="start-rules">
          <li class="start-rule">
            <q-icon name="shield" size="20px" class="start-rule__icon" aria-hidden="true" />
            <div>
              <h3 class="start-rule__title">{{ $t('startPage.neverShareTitle') }}</h3>
              <p class="start-rule__copy">{{ $t('startPage.neverShareCopy') }}</p>
            </div>
          </li>
          <li class="start-rule">
            <q-icon name="key" size="20px" class="start-rule__icon" aria-hidden="true" />
            <div>
              <h3 class="start-rule__title">{{ $t('startPage.smallestKeyTitle') }}</h3>
              <p class="start-rule__copy">{{ $t('startPage.smallestKeyCopy') }}</p>
            </div>
          </li>
          <li class="start-rule">
            <q-icon name="save" size="20px" class="start-rule__icon" aria-hidden="true" />
            <div>
              <h3 class="start-rule__title">{{ $t('startPage.backUpTitle') }}</h3>
              <p class="start-rule__copy">{{ $t('startPage.backUpCopy') }}</p>
            </div>
          </li>
        </ol>
        <aside class="start-callout">
          <q-icon name="verified_user" size="22px" class="start-callout__icon" aria-hidden="true" />
          <p>
            <strong>{{ $t('startPage.calloutTitle') }}</strong> {{ $t('startPage.calloutBody') }}
          </p>
        </aside>
      </section>

      <section class="start-section" aria-labelledby="start-faq-title">
        <div class="start-section__head">
          <p class="start-kicker">{{ $t('startPage.questions') }}</p>
          <h2 id="start-faq-title" class="start-h2">{{ $t('startPage.whatPeopleAsk') }}</h2>
        </div>
        <div class="start-faq">
          <details class="start-faq__item">
            <summary>{{ $t('startPage.faqPayQuestion') }}</summary>
            <p>{{ $t('startPage.faqPayAnswer') }}</p>
          </details>
          <details class="start-faq__item">
            <summary>{{ $t('startPage.faqCryptoQuestion') }}</summary>
            <p>{{ $t('startPage.faqCryptoAnswer') }}</p>
          </details>
          <details class="start-faq__item">
            <summary>{{ $t('startPage.faqBankQuestion') }}</summary>
            <p>{{ $t('startPage.faqBankAnswer') }}</p>
          </details>
          <details class="start-faq__item">
            <summary>{{ $t('startPage.faqNoMembersQuestion') }}</summary>
            <p>{{ $t('startPage.faqNoMembersCopyBefore') }} <router-link to="/join/keys">/join/keys</router-link> {{ $t('startPage.faqNoMembersCopyDiscord') }} <a :href="brand.discordAccountCreationUrl" target="_blank" rel="noopener noreferrer">#account-creation</a> {{ $t('startPage.faqNoMembersCopyAfter') }} <router-link to="/join#free-sponsor-pool">{{ $t('startPage.howSponsorPoolWorksLower') }}</router-link>.</p>
          </details>
          <details class="start-faq__item">
            <summary>{{ $t('startPage.faqLoseKeysQuestion') }}</summary>
            <p>{{ $t('startPage.faqLoseKeysCopyBefore') }} <router-link to="/join#recovery">{{ $t('startPage.recoveryPolicyLink') }}</router-link>. {{ $t('startPage.faqLoseKeysCopyAfter') }}</p>
          </details>
          <details class="start-faq__item">
            <summary>{{ $t('startPage.faqDeleteQuestion') }}</summary>
            <p>{{ $t('startPage.faqDeleteAnswer') }}</p>
          </details>
          <details class="start-faq__item">
            <summary>{{ $t('startPage.faqStorageQuestion') }}</summary>
            <p>{{ $t('startPage.faqStorageAnswer') }}</p>
          </details>
          <details class="start-faq__item">
            <summary>{{ $t('startPage.faqPrivacyQuestion') }}</summary>
            <p>{{ $t('startPage.faqPrivacyAnswer') }}</p>
          </details>
        </div>
      </section>

      <section class="start-cta" aria-labelledby="start-cta-title">
        <div>
          <h2 id="start-cta-title" class="start-cta__title">{{ $t('startPage.ctaTitle') }}</h2>
          <p class="start-cta__copy">{{ $t('startPage.ctaCopy') }}</p>
        </div>
        <div class="start-cta__actions">
          <q-btn unelevated no-caps color="primary" icon="explore" :label="$t('startPage.exploreHive')" to="/created" />
          <q-btn outline no-caps color="primary" icon="person_add" :label="$t('startPage.createAccount')" to="/join" />
          <q-btn
            flat
            no-caps
            color="primary"
            icon="img:/statics/discord.svg"
            :label="$t('startPage.askInDiscord')"
            :href="brand.discordUrl"
            target="_blank"
            rel="noopener noreferrer"
          />
        </div>
      </section>
    </div>
  </q-page>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { openLogin } from 'src/utils/openLogin'
import { BRAND } from 'src/config/brand'
import { t } from 'src/i18n'

export default {
  name: 'StartHerePage',
  data () {
    return {
      brand: BRAND
    }
  },
  methods: {
    openSignIn () {
      openLogin()
    }
  },
  mounted () {
    setPageMeta({
      title: t('startPage.metaTitle'),
      description: t('startPage.metaDescription'),
      url: '/start',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: t('startPage.faqPayQuestion'),
            acceptedAnswer: { '@type': 'Answer', text: t('startPage.faqPayAnswer') }
          },
          {
            '@type': 'Question',
            name: t('startPage.faqCryptoQuestion'),
            acceptedAnswer: { '@type': 'Answer', text: t('startPage.metaFaqCryptoAnswer') }
          },
          {
            '@type': 'Question',
            name: t('startPage.faqBankQuestion'),
            acceptedAnswer: { '@type': 'Answer', text: t('startPage.metaFaqBankAnswer') }
          },
          {
            '@type': 'Question',
            name: t('startPage.faqNoMembersQuestion'),
            acceptedAnswer: { '@type': 'Answer', text: t('startPage.metaFaqNoMembersAnswer') }
          },
          {
            '@type': 'Question',
            name: t('startPage.faqLoseKeysQuestion'),
            acceptedAnswer: { '@type': 'Answer', text: t('startPage.metaFaqLoseKeysAnswer') }
          }
        ]
      }
    })
  }
}
</script>

<style scoped>
.start-page {
  padding-bottom: var(--space-6);
}

.start-shell {
  width: 100%;
  max-width: 1040px;
  margin: 0 auto;
  padding: var(--space-6) var(--space-4);
}

.start-hero {
  padding: var(--space-6);
  border: 1px solid color-mix(in srgb, var(--c-link) 24%, transparent);
  border-radius: var(--radius-lg);
  background:
    radial-gradient(120% 140% at 100% 0%, color-mix(in srgb, var(--c-link) 12%, transparent), transparent 55%),
    linear-gradient(140deg, color-mix(in srgb, var(--c-link) 6%, transparent), transparent 70%);
}

.start-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.start-title {
  margin: 0.45rem 0 0.55rem;
  font-size: clamp(2rem, 5vw, 3.1rem);
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.035em;
}

.start-lede {
  max-width: 66ch;
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-md);
  line-height: 1.6;
}

.start-hero__actions {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
  margin-top: var(--space-4);
}

.start-textlink {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-left: 0.35rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  text-decoration: none;
  white-space: nowrap;
}

.start-textlink:hover {
  color: var(--c-link);
  text-decoration: underline;
}

.start-hero__note {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0.9rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.start-section {
  margin-top: var(--space-6);
}

.start-section__head {
  margin-bottom: var(--space-4);
}

.start-kicker {
  margin: 0 0 0.2rem;
  color: var(--c-primary-soft);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.start-h2 {
  margin: 0;
  font-size: clamp(1.35rem, 2.4vw, 1.7rem);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.015em;
}

.start-section__intro {
  max-width: 70ch;
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.start-section__note {
  margin: var(--space-3) 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.start-paths,
.start-methods {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
}

.start-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.45rem;
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.start-card__icon,
.start-method__icon {
  color: var(--c-primary-soft);
}

.start-card__title,
.start-method__title,
.start-step__title,
.start-rule__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.start-card__copy,
.start-method__copy,
.start-step__copy,
.start-rule__copy {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.start-card__copy {
  flex: 1;
}

.start-card__copy a,
.start-step__copy a,
.start-faq__item p a {
  color: var(--c-link);
  font-weight: 600;
}

.start-card__link {
  margin-top: 0.25rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--c-link);
  font: inherit;
  font-size: var(--fs-xs);
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  text-decoration: none;
}

.start-card__link:hover {
  text-decoration: underline;
}

.start-card__subLink {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.start-card__subLink:hover {
  color: var(--c-link);
  text-decoration: underline;
}

.start-section__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: var(--space-3);
}

.start-steps {
  display: grid;
  gap: 0.55rem;
  margin: 0;
  padding: 0;
  list-style: none;
  counter-reset: start-step;
}

.start-step {
  display: flex;
  align-items: flex-start;
  gap: 0.8rem;
  padding: 0.8rem 0.9rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.start-step__number {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--c-primary) 18%, transparent);
  color: var(--c-primary-soft);
  font-size: var(--fs-xs);
  font-weight: 700;
}

.start-step__title {
  margin-bottom: 0.1rem;
}

.start-glossary {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.15rem var(--space-4);
  margin: 0;
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.start-glossary__item {
  padding: 0.55rem 0;
  border-bottom: 1px solid var(--border-subtle);
}

.start-glossary__item:nth-last-child(-n + 2) {
  border-bottom: 0;
}

.start-glossary dt {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.start-glossary dd {
  margin: 0.12rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.start-method {
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.start-method__title {
  margin-top: 0.35rem;
  margin-bottom: 0.2rem;
}

.start-rules {
  display: grid;
  gap: 0.55rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.start-rule {
  display: flex;
  align-items: flex-start;
  gap: 0.8rem;
  padding: 0.8rem 0.9rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.start-rule__icon {
  flex: none;
  margin-top: 0.1rem;
  color: var(--c-positive);
}

.start-rule__title {
  margin-bottom: 0.1rem;
}

.start-callout {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  margin-top: var(--space-3);
  padding: 0.85rem 1rem;
  border: 1px solid color-mix(in srgb, var(--c-positive) 28%, transparent);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-positive) 7%, transparent);
}

.start-callout__icon {
  flex: none;
  color: var(--c-positive);
}

.start-callout p {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.start-faq {
  display: grid;
  gap: 0.4rem;
}

.start-faq__item {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.start-faq__item summary {
  padding: 0.75rem 0.9rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  cursor: pointer;
}

.start-faq__item summary:hover {
  color: var(--c-link);
}

.start-faq__item[open] summary {
  border-bottom: 1px solid var(--border-subtle);
}

.start-faq__item p {
  margin: 0;
  padding: 0.75rem 0.9rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.start-cta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  margin-top: var(--space-6);
  padding: var(--space-5);
  border: 1px solid color-mix(in srgb, var(--c-link) 24%, transparent);
  border-radius: var(--radius-lg);
  background: linear-gradient(135deg, color-mix(in srgb, var(--c-link) 8%, transparent), color-mix(in srgb, var(--c-link) 2%, transparent));
}

.start-cta__title {
  margin: 0;
  font-size: var(--fs-xl);
  font-weight: 600;
}

.start-cta__copy {
  max-width: 60ch;
  margin: 0.3rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.start-cta__actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

@media (max-width: 899px) {
  .start-paths,
  .start-methods {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 599px) {
  .start-shell {
    padding-top: var(--space-5);
  }

  .start-hero {
    padding: var(--space-4);
  }

  .start-glossary {
    grid-template-columns: 1fr;
  }

  .start-glossary__item:nth-last-child(-n + 2) {
    border-bottom: 1px solid var(--border-subtle);
  }

  .start-glossary__item:last-child {
    border-bottom: 0;
  }

  .start-cta {
    padding: var(--space-4);
  }
}
</style>
