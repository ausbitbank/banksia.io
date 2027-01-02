<template>
  <q-page class="legal-page">
    <div class="legal-shell">
      <page-header
        :eyebrow="$t('nav.footer.privacy')"
        :title="$t('privacyPage.title')"
        :intro="$t('privacyPage.intro')"
      />

      <section class="legal-section" aria-labelledby="privacy-short">
        <h2 id="privacy-short" class="legal-title">{{ $t('privacyPage.shortVersionTitle') }}</h2>
        <ul class="legal-list">
          <li><strong>{{ $t('privacyPage.noAccountTitle') }}</strong> {{ $t('privacyPage.noAccountBody') }}</li>
          <li><strong>{{ $t('privacyPage.noTrackersTitle') }}</strong> {{ $t('privacyPage.noTrackersBody') }}</li>
          <li><strong>{{ $t('privacyPage.deviceSettingsTitle') }}</strong> {{ $t('privacyPage.deviceSettingsBody') }}</li>
          <li><strong>{{ $t('privacyPage.keysTitle') }}</strong> {{ $t('privacyPage.keysBody') }}</li>
          <li><strong>{{ $t('privacyPage.chainDataTitle') }}</strong> {{ $t('privacyPage.chainDataBody') }}</li>
        </ul>
      </section>

      <section class="legal-section" aria-labelledby="privacy-local">
        <h2 id="privacy-local" class="legal-title">{{ $t('privacyPage.storedTitle') }}</h2>
        <p>{{ $t('privacyPage.storedBody1') }}</p>
        <p>{{ $t('privacyPage.storedBody2') }}</p>
      </section>

      <section class="legal-section" aria-labelledby="privacy-analytics">
        <h2 id="privacy-analytics" class="legal-title">{{ $t('privacyPage.analyticsTitle') }}</h2>
        <p>
          {{ $t('privacyPage.analyticsBody1Before') }}
          <strong>{{ $t('settingsIndex.allowAnalytics') }}</strong>
          {{ $t('privacyPage.analyticsBody1After') }}
        </p>
        <p>
          {{ $t('privacyPage.analyticsBody2Before') }}
          <code>sessionStorage</code>{{ $t('privacyPage.analyticsBody2After') }}
        </p>
        <p>
          {{ $t('privacyPage.analyticsBody3Before') }}
          <strong>{{ $t('privacyPage.essentialOnly') }}</strong>
          {{ $t('privacyPage.analyticsBody3Middle') }}
          <router-link to="/settings">{{ $t('settings.title') }}</router-link>.
        </p>
      </section>

      <section class="legal-section" aria-labelledby="privacy-third">
        <h2 id="privacy-third" class="legal-title">{{ $t('privacyPage.thirdPartyTitle') }}</h2>
        <p>{{ $t('privacyPage.thirdPartyBody1') }}</p>
        <p>{{ $t('privacyPage.thirdPartyBody2') }}</p>
      </section>

      <section class="legal-section" aria-labelledby="privacy-public">
        <h2 id="privacy-public" class="legal-title">{{ $t('privacyPage.publicDataTitle') }}</h2>
        <p>{{ $t('privacyPage.publicDataBody1') }}</p>
        <p>{{ $t('privacyPage.publicDataBody2') }}</p>
      </section>

      <section class="legal-section" aria-labelledby="privacy-contact">
        <h2 id="privacy-contact" class="legal-title">{{ $t('privacyPage.questionsTitle') }}</h2>
        <p>
          {{ $t('privacyPage.questionsBodyBefore') }}
          <a :href="brand.issueUrl" target="_blank" rel="noopener noreferrer">{{ $t('privacyPage.issueTrackerLink') }}</a>
          {{ $t('privacyPage.questionsBodyBetween') }}
          <a :href="brand.securityUrl" target="_blank" rel="noopener noreferrer">{{ $t('privacyPage.securityAdvisoryLink') }}</a>{{ $t('privacyPage.questionsBodyAfter') }}
        </p>
      </section>

      <p class="legal-updated">{{ $t('privacyPage.lastUpdated') }}</p>
    </div>
  </q-page>
</template>

<script>
import { t } from 'src/i18n'
import { BRAND } from 'src/config/brand'
import { setPageMeta } from 'src/utils/pageMeta'
import PageHeader from 'components/ui/PageHeader.vue'

export default {
  name: 'PrivacyPage',
  components: { PageHeader },
  data () {
    return { brand: BRAND }
  },
  mounted () {
    setPageMeta({
      title: t('privacyPage.metaTitle'),
      description: t('privacyPage.metaDescription'),
      url: '/privacy'
    })
  }
}
</script>

<style scoped>
.legal-page {
  padding-bottom: var(--space-6);
}

.legal-shell {
  width: min(820px, 100%);
  margin: 0 auto;
  padding: var(--space-5) var(--space-4);
}

.legal-section {
  margin-top: var(--space-5);
}

.legal-title {
  margin: 0 0 var(--space-2);
  font-size: var(--fs-md);
  font-weight: 600;
}

.legal-section p {
  margin: 0 0 var(--space-3);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.65;
}

.legal-list {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding-left: 1.15rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.legal-list strong {
  color: var(--c-text);
}

.legal-updated {
  margin: var(--space-5) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

@media (max-width: 599px) {
  .legal-shell {
    padding: var(--space-4) var(--space-3);
  }
}
</style>
