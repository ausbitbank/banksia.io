<template>
  <q-page class="legal-page">
    <div class="legal-shell">
      <page-header
        eyebrow="Privacy"
        title="What Banksia knows"
        intro="Banksia is an independent, local-first interface to the public Hive blockchain. It has no Banksia account, no advertising tracker and no server-side profile of you."
      />

      <section class="legal-section" aria-labelledby="privacy-short">
        <h2 id="privacy-short" class="legal-title">The short version</h2>
        <ul class="legal-list">
          <li><strong>No Banksia account.</strong> We do not ask for an email, password or phone number.</li>
          <li><strong>No third-party advertising or analytics trackers.</strong> The app does not load a third-party analytics or advertising script. Optional first-party usage analytics is consent-gated and described below.</li>
          <li><strong>Your settings stay on your device.</strong> Themes, drafts, layouts, saved searches, moderation choices and saved account names live in this browser.</li>
          <li><strong>Keys are never sent to Banksia.</strong> Keychain, HiveAuth and SmartLock keep them under your control.</li>
          <li><strong>Chain data is public.</strong> Posts, votes, transfers and account history are visible to anyone reading Hive.</li>
        </ul>
      </section>

      <section class="legal-section" aria-labelledby="privacy-local">
        <h2 id="privacy-local" class="legal-title">What is stored in this browser</h2>
        <p>
          Banksia uses browser storage to remember your choices. This can include your
          site theme and language, dashboard layout, drafts, draft history, saved searches,
          moderation policy and overrides, watchlists, recently viewed accounts, cart
          contents, and the names of accounts you chose to remember. If you use SmartLock,
          encrypted keys are stored in this browser and unlocked with your password.
        </p>
        <p>
          You can clear this at any time through your browser's site-data settings. Clearing
          site data removes local drafts and preferences; it does not delete anything from
          the Hive blockchain.
        </p>
      </section>

      <section class="legal-section" aria-labelledby="privacy-analytics">
        <h2 id="privacy-analytics" class="legal-title">Optional usage analytics</h2>
        <p>
          If you choose <strong>Allow analytics</strong> in the consent banner, Banksia
          records first-party usage events: which route or content you opened, the
          content or product owner, a referrer host, a coarse country and a device
          type. It does not record account names, wallet contents, keys, memos,
          search terms or a third-party identifier.
        </p>
        <p>
          The app uses no analytics cookies. A random per-tab session id lives in
          <code>sessionStorage</code>, and the server groups repeat views with a
          daily-rotating hash. Both are cleared or rotated without identifying you.
          Raw events are kept for 30 days and daily totals for up to a year.
        </p>
        <p>
          Choosing <strong>Essential only</strong> disables analytics collection.
          You can change the choice at any time in
          <router-link to="/settings">Settings</router-link>.
        </p>
      </section>

      <section class="legal-section" aria-labelledby="privacy-third">
        <h2 id="privacy-third" class="legal-title">Third-party services</h2>
        <p>
          To show live data, the app requests public information from services such as Hive
          API nodes, Hive image hosts, Hive-Engine, CoinGecko, v4v.app and other public
          providers. Those requests necessarily reveal standard technical information such as
          your IP address, browser and the page making the request to the service you contact.
          Each provider has its own privacy practices.
        </p>
        <p>
          Signing in uses the method you choose. Hive Keychain is a browser extension;
          HiveAuth communicates with a wallet app on your phone; SmartLock encrypts keys in
          this browser. Banksia does not receive your private keys in any of these flows.
        </p>
      </section>

      <section class="legal-section" aria-labelledby="privacy-public">
        <h2 id="privacy-public" class="legal-title">Public blockchain data</h2>
        <p>
          Hive is a public blockchain. Anything you publish or sign — posts, comments, votes,
          follows, profile fields, transfers and memos — is public, replicated and generally
          permanent. Banksia cannot delete chain data, and neither can any single app.
        </p>
        <p>
          Your Banksia reading activity is not sent to a Banksia account because no such
          account exists. Requests to public APIs are still visible to those API operators.
        </p>
      </section>

      <section class="legal-section" aria-labelledby="privacy-contact">
        <h2 id="privacy-contact" class="legal-title">Questions</h2>
        <p>
          Banksia is open source. For privacy questions, bug reports or security issues, use
          the project's
          <a :href="brand.issueUrl" target="_blank" rel="noopener noreferrer">issue tracker</a>
          or the <a :href="brand.securityUrl" target="_blank" rel="noopener noreferrer">security advisory page</a>.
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
  name: 'PrivacyPage',
  components: { PageHeader },
  data () {
    return { brand: BRAND }
  },
  mounted () {
    setPageMeta({
      title: 'Privacy — banksia.io',
      description: 'What Banksia stores in your browser, what stays on the public Hive blockchain, and which third-party services the app contacts.',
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
