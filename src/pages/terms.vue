<template>
  <q-page class="legal-page">
    <div class="legal-shell">
      <page-header
        eyebrow="Terms"
        title="Using Banksia"
        intro="Banksia is free, open-source software that helps you read and use the public Hive blockchain. These are the practical terms of that use, in plain English."
      />

      <section class="legal-section" aria-labelledby="terms-software">
        <h2 id="terms-software" class="legal-title">The software</h2>
        <p>
          Banksia is released under the Unlicense and provided “as is”, without warranty of
          any kind. You are free to use, copy, modify and share it. The people who maintain
          the public site do not guarantee that it will always be available, accurate or free
          of errors.
        </p>
      </section>

      <section class="legal-section" aria-labelledby="terms-keys">
        <h2 id="terms-keys" class="legal-title">Your account and keys</h2>
        <ul class="legal-list">
          <li>You are responsible for your Hive account, passwords, keys and backups.</li>
          <li>Banksia is non-custodial. It does not hold, control or recover your funds or keys.</li>
          <li>Every transfer, vote, post or account change is approved with your signing method before it is broadcast.</li>
          <li>Hive has no password reset. Keep your keys offline and never share them with anyone.</li>
        </ul>
      </section>

      <section class="legal-section" aria-labelledby="terms-chain">
        <h2 id="terms-chain" class="legal-title">The blockchain is public and permanent</h2>
        <p>
          Actions you sign are written to the public Hive blockchain. They may be copied,
          indexed and shown by other apps and services, and they generally cannot be deleted.
          Banksia cannot reverse a transaction, restore a deleted post or remove content from
          the chain.
        </p>
      </section>

      <section class="legal-section" aria-labelledby="terms-third">
        <h2 id="terms-third" class="legal-title">Third-party services and links</h2>
        <p>
          Banksia links to independent services such as account providers, exchanges, wallets,
          image hosts, price feeds and Lightning bridges. Those services are not operated by
          Banksia, and their terms, fees and risks apply. Some links may carry a referral
          parameter; where that is the case, it is disclosed at the point of use where
          practical.
        </p>
      </section>

      <section class="legal-section" aria-labelledby="terms-money">
        <h2 id="terms-money" class="legal-title">Not financial advice</h2>
        <p>
          Prices, balances, reward estimates and conversion tools are provided for information.
          They are not financial, investment, tax or legal advice. Crypto assets can lose value
          quickly, and you should make your own decisions and seek professional advice where
          needed.
        </p>
      </section>

      <section class="legal-section" aria-labelledby="terms-content">
        <h2 id="terms-content" class="legal-title">Content and moderation</h2>
        <p>
          You are responsible for what you publish. Banksia does not run a site-wide ban list
          and does not control the Hive chain. Moderation controls in the app are local reading
          preferences, not a network-wide decision. You can review and override them at any
          time.
        </p>
      </section>

      <section class="legal-section" aria-labelledby="terms-contact">
        <h2 id="terms-contact" class="legal-title">Questions</h2>
        <p>
          For bugs, feature requests or security reports, use the project's
          <a :href="brand.issueUrl" target="_blank" rel="noopener noreferrer">issue tracker</a>
          or the <a :href="brand.securityUrl" target="_blank" rel="noopener noreferrer">security advisory page</a>.
          For unofficial community help, ask on Hive itself.
        </p>
      </section>

      <p class="legal-updated">Last updated 3 December 2026.</p>
    </div>
  </q-page>
</template>

<script>
import { BRAND } from 'src/config/brand'
import { setPageMeta } from 'src/utils/pageMeta'
import PageHeader from 'components/ui/PageHeader.vue'

export default {
  name: 'TermsPage',
  components: { PageHeader },
  data () {
    return { brand: BRAND }
  },
  mounted () {
    setPageMeta({
      title: 'Terms — banksia.io',
      description: 'Practical terms for using Banksia, a free, non-custodial interface to the public Hive blockchain.',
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
