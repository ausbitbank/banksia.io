<template>
  <q-page class="legal-page">
    <div class="legal-shell">
      <page-header
        :eyebrow="$t('nav.footer.terms')"
        :title="$t('termsPage.title')"
        :intro="$t('termsPage.intro')"
      />

      <section class="legal-section" aria-labelledby="terms-software">
        <h2 id="terms-software" class="legal-title">{{ $t('termsPage.softwareTitle') }}</h2>
        <p>
          {{ $t('termsPage.softwareBody') }}
        </p>
      </section>

      <section class="legal-section" aria-labelledby="terms-keys">
        <h2 id="terms-keys" class="legal-title">{{ $t('termsPage.keysTitle') }}</h2>
        <ul class="legal-list">
          <li>{{ $t('termsPage.keysAccount') }}</li>
          <li>{{ $t('termsPage.keysCustody') }}</li>
          <li>{{ $t('termsPage.keysSigning') }}</li>
          <li>{{ $t('termsPage.keysReset') }}</li>
        </ul>
      </section>

      <section class="legal-section" aria-labelledby="terms-chain">
        <h2 id="terms-chain" class="legal-title">{{ $t('termsPage.chainTitle') }}</h2>
        <p>
          {{ $t('termsPage.chainBody') }}
        </p>
      </section>

      <section class="legal-section" aria-labelledby="terms-third">
        <h2 id="terms-third" class="legal-title">{{ $t('termsPage.thirdTitle') }}</h2>
        <p>
          {{ $t('termsPage.thirdBody') }}
        </p>
      </section>

      <section class="legal-section" aria-labelledby="terms-money">
        <h2 id="terms-money" class="legal-title">{{ $t('termsPage.moneyTitle') }}</h2>
        <p>
          {{ $t('termsPage.moneyBody') }}
        </p>
      </section>

      <section class="legal-section" aria-labelledby="terms-content">
        <h2 id="terms-content" class="legal-title">{{ $t('termsPage.contentTitle') }}</h2>
        <p>
          {{ $t('termsPage.contentBody') }}
        </p>
      </section>

      <section class="legal-section" aria-labelledby="terms-contact">
        <h2 id="terms-contact" class="legal-title">{{ $t('termsPage.contactTitle') }}</h2>
        <p>
          {{ $t('termsPage.contactBefore') }}
          <a :href="brand.issueUrl" target="_blank" rel="noopener noreferrer">{{ $t('termsPage.issueTracker') }}</a>
          {{ $t('termsPage.contactBetween') }}
          <a :href="brand.securityUrl" target="_blank" rel="noopener noreferrer">{{ $t('termsPage.securityAdvisory') }}</a>{{ $t('termsPage.contactAfter') }}
        </p>
      </section>

      <p class="legal-updated">{{ $t('termsPage.lastUpdated') }}</p>
    </div>
  </q-page>
</template>

<script>
import { BRAND } from 'src/config/brand'
import { setPageMeta } from 'src/utils/pageMeta'
import { t } from 'src/i18n'
import PageHeader from 'components/ui/PageHeader.vue'

export default {
  name: 'TermsPage',
  components: { PageHeader },
  data () {
    return { brand: BRAND }
  },
  mounted () {
    setPageMeta({
      title: t('termsPage.metaTitle'),
      description: t('termsPage.metaDescription'),
      url: '/terms'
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
