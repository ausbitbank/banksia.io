<template>
  <q-page class="start-page">
    <div class="start-shell">
      <header class="start-hero">
        <p class="start-eyebrow">
          <span class="home-live-dot is-live" aria-hidden="true"></span>
          Start here · New to Hive
        </p>
        <h1 class="start-title">Hive, without the jargon.</h1>
        <p class="start-lede">
          Hive is a social blockchain: a place to publish, read, vote and earn
          where your account, followers and wallet belong to you — not to a
          platform. Banksia is an independent, fast way to use it. You can look
          around without an account.
        </p>
        <div class="start-hero__actions">
          <q-btn unelevated no-caps color="primary" icon="explore" label="Explore Hive" to="/created" />
          <q-btn outline no-caps color="primary" icon="person_add" label="Create a free account" to="/join" />
          <a class="start-textlink" href="#glossary">Jump to the glossary <span aria-hidden="true">↓</span></a>
        </div>
        <p class="start-hero__note">
          <q-icon name="lock" size="14px" aria-hidden="true" />
          No account needed to read. Banksia never asks for your keys.
        </p>
      </header>

      <section class="start-section" aria-labelledby="start-paths-title">
        <div class="start-section__head">
          <p class="start-kicker">Three ways in</p>
          <h2 id="start-paths-title" class="start-h2">Pick your starting point</h2>
        </div>
        <div class="start-paths">
          <article class="start-card">
            <q-icon name="visibility" size="22px" class="start-card__icon" aria-hidden="true" />
            <h3 class="start-card__title">Just looking</h3>
            <p class="start-card__copy">
              Read posts, browse communities and watch the chain move. No
              account, no wallet, no sign-up.
            </p>
            <router-link class="start-card__link" to="/created">Explore posts <span aria-hidden="true">→</span></router-link>
          </article>
          <article class="start-card">
            <q-icon name="person_add" size="22px" class="start-card__icon" aria-hidden="true" />
            <h3 class="start-card__title">Ready to join</h3>
            <p class="start-card__copy">
              Get a Hive username so you can post, vote and hold a balance.
              Use a verified free or paid service, or generate keys at
              <router-link to="/join/keys">/join/keys</router-link> and post a
              public-key-only claim link in the Banksia Discord
              <a :href="brand.discordAccountCreationUrl" target="_blank" rel="noopener noreferrer">#account-creation</a>
              channel for manual free-pool review — there is no guaranteed turnaround.
            </p>
            <router-link class="start-card__link" to="/join">See account options <span aria-hidden="true">→</span></router-link>
            <router-link class="start-card__subLink" to="/join#free-sponsor-pool">How the free sponsor pool works</router-link>
          </article>
          <article class="start-card">
            <q-icon name="login" size="22px" class="start-card__icon" aria-hidden="true" />
            <h3 class="start-card__title">Already on Hive</h3>
            <p class="start-card__copy">
              Sign in with Hive Keychain, HiveAuth on your phone, or the
              built-in SmartLock. Your keys stay under your control.
            </p>
            <button type="button" class="start-card__link" @click="openSignIn">Sign in now <span aria-hidden="true">→</span></button>
            <a class="start-card__subLink" href="#signing-in">How signing in works</a>
          </article>
        </div>
      </section>

      <section class="start-section" aria-labelledby="start-minutes-title">
        <div class="start-section__head">
          <p class="start-kicker">First steps</p>
          <h2 id="start-minutes-title" class="start-h2">Your first ten minutes</h2>
        </div>
        <ol class="start-steps">
          <li class="start-step">
            <span class="start-step__number" aria-hidden="true">1</span>
            <div>
              <h3 class="start-step__title">Read something</h3>
              <p class="start-step__copy">Open a post or a community feed. Everything public works without an account.</p>
            </div>
          </li>
          <li class="start-step">
            <span class="start-step__number" aria-hidden="true">2</span>
            <div>
              <h3 class="start-step__title">Find your people</h3>
              <p class="start-step__copy">Browse <router-link to="/communities">communities</router-link> and <router-link to="/trending">trending tags</router-link> to see where your interests already live.</p>
            </div>
          </li>
          <li class="start-step">
            <span class="start-step__number" aria-hidden="true">3</span>
            <div>
              <h3 class="start-step__title">Choose how to join</h3>
              <p class="start-step__copy">
                Use a verified free or paid service, or generate keys at
                <router-link to="/join/keys">/join/keys</router-link> and post a
                public-key-only claim link in the Banksia Discord
                <a :href="brand.discordAccountCreationUrl" target="_blank" rel="noopener noreferrer">#account-creation</a>
                channel for manual free-pool review (no guaranteed turnaround).
                <router-link to="/join#free-sponsor-pool">How the free sponsor pool works</router-link>.
              </p>
            </div>
          </li>
          <li class="start-step">
            <span class="start-step__number" aria-hidden="true">4</span>
            <div>
              <h3 class="start-step__title">Save your keys</h3>
              <p class="start-step__copy">Download the key file, keep it offline, and never share it. This is the one step you cannot skip.</p>
            </div>
          </li>
          <li class="start-step">
            <span class="start-step__number" aria-hidden="true">5</span>
            <div>
              <h3 class="start-step__title">Say hello</h3>
              <p class="start-step__copy">Write your first post in <router-link to="/compose">the composer</router-link>. Drafts save in this browser as you type.</p>
            </div>
          </li>
        </ol>
      </section>

      <section id="glossary" class="start-section start-section--glossary" aria-labelledby="start-glossary-title">
        <div class="start-section__head">
          <p class="start-kicker">Plain English</p>
          <h2 id="start-glossary-title" class="start-h2">The words you will see</h2>
          <p class="start-section__intro">
            Hive has its own vocabulary. These are the terms that come up most,
            explained without the protocol details.
          </p>
        </div>
        <dl class="start-glossary">
          <div class="start-glossary__item">
            <dt>Hive</dt>
            <dd>The public network where all of this lives. Anyone can read it; you need an account to write to it.</dd>
          </div>
          <div class="start-glossary__item">
            <dt>HIVE</dt>
            <dd>The main token. It can be traded, used to create accounts, or powered up for influence.</dd>
          </div>
          <div class="start-glossary__item">
            <dt>HBD</dt>
            <dd>A token designed to stay close to one US dollar. Hive uses it for payouts, savings and transfers.</dd>
          </div>
          <div class="start-glossary__item">
            <dt>Hive Power (HP)</dt>
            <dd>HIVE locked up for voting strength and a share of rewards. It can be powered down over time.</dd>
          </div>
          <div class="start-glossary__item">
            <dt>Wallet</dt>
            <dd>Your balances and transaction history on Hive. Banksia shows it; it never holds your funds or keys.</dd>
          </div>
          <div class="start-glossary__item">
            <dt>Posting key</dt>
            <dd>The everyday key for posting, voting, commenting and following. It cannot move your money.</dd>
          </div>
          <div class="start-glossary__item">
            <dt>Active key</dt>
            <dd>The key for transfers and other money actions. Use it only when you are actually moving value.</dd>
          </div>
          <div class="start-glossary__item">
            <dt>Owner key</dt>
            <dd>The master key for changing account security. Keep it offline and use it as rarely as possible.</dd>
          </div>
          <div class="start-glossary__item">
            <dt>Witness</dt>
            <dd>A computer that helps run Hive. Account holders vote for the witnesses they trust.</dd>
          </div>
          <div class="start-glossary__item">
            <dt>Resource Credits (RC)</dt>
            <dd>Free daily capacity for posting and voting. It refills over time, so normal use rarely costs anything.</dd>
          </div>
          <div class="start-glossary__item">
            <dt>Community</dt>
            <dd>A topic or group with its own feed, rules and moderators — like a forum inside Hive.</dd>
          </div>
          <div class="start-glossary__item">
            <dt>Delegation</dt>
            <dd>Lending Hive Power to another account without giving it away. You can take it back later.</dd>
          </div>
        </dl>
      </section>

      <section id="signing-in" class="start-section" aria-labelledby="start-signin-title">
        <div class="start-section__head">
          <p class="start-kicker">Signing in</p>
          <h2 id="start-signin-title" class="start-h2">Three ways to keep your keys</h2>
          <p class="start-section__intro">
            Banksia never receives your private keys. Pick the option that
            matches how you already use Hive — you can switch later.
          </p>
        </div>
        <div class="start-methods">
          <article class="start-method">
            <q-icon name="extension" size="20px" class="start-method__icon" aria-hidden="true" />
            <h3 class="start-method__title">Hive Keychain</h3>
            <p class="start-method__copy">A browser extension that keeps your keys and asks you to approve each action. Best if you already use it.</p>
          </article>
          <article class="start-method">
            <q-icon name="smartphone" size="20px" class="start-method__icon" aria-hidden="true" />
            <h3 class="start-method__title">HiveAuth</h3>
            <p class="start-method__copy">Keys stay in a wallet app on your phone. You scan and approve on mobile, so nothing sensitive touches this browser.</p>
          </article>
          <article class="start-method">
            <q-icon name="lock" size="20px" class="start-method__icon" aria-hidden="true" />
            <h3 class="start-method__title">SmartLock</h3>
            <p class="start-method__copy">Encrypted keys stored in this browser and unlocked with a password. Convenient on a device you trust.</p>
          </article>
        </div>
        <p class="start-section__note">
          Use the <strong>Sign in</strong> button in the top bar when you are ready,
          or open the sign-in menu here.
        </p>
        <div class="start-section__actions">
          <q-btn unelevated no-caps color="primary" icon="login" label="Sign in" @click="openSignIn" />
          <q-btn outline no-caps color="primary" icon="person_add" label="Create a free account" to="/join" />
        </div>
      </section>

      <section class="start-section start-section--safety" aria-labelledby="start-safety-title">
        <div class="start-section__head">
          <p class="start-kicker">Stay safe</p>
          <h2 id="start-safety-title" class="start-h2">Three rules that protect your account</h2>
        </div>
        <ol class="start-rules">
          <li class="start-rule">
            <q-icon name="shield" size="20px" class="start-rule__icon" aria-hidden="true" />
            <div>
              <h3 class="start-rule__title">Never share your password or keys</h3>
              <p class="start-rule__copy">No support person, moderator, giveaway or “verification” needs them. Anyone who asks is trying to take your account.</p>
            </div>
          </li>
          <li class="start-rule">
            <q-icon name="key" size="20px" class="start-rule__icon" aria-hidden="true" />
            <div>
              <h3 class="start-rule__title">Use the smallest key for the job</h3>
              <p class="start-rule__copy">Posting key for everyday actions, active key only for money, owner key kept offline. Banksia separates posting and money actions for this reason.</p>
            </div>
          </li>
          <li class="start-rule">
            <q-icon name="save" size="20px" class="start-rule__icon" aria-hidden="true" />
            <div>
              <h3 class="start-rule__title">Back up before you need it</h3>
              <p class="start-rule__copy">Keep the key file in two safe places — a password manager and an offline drive. Hive has no password reset.</p>
            </div>
          </li>
        </ol>
        <aside class="start-callout">
          <q-icon name="verified_user" size="22px" class="start-callout__icon" aria-hidden="true" />
          <p>
            <strong>Banksia never holds your keys.</strong> Keychain keeps them in
            your extension, HiveAuth keeps them on your phone, and SmartLock keeps
            them encrypted in this browser. Your drafts, theme and saved searches
            stay in this browser too.
          </p>
        </aside>
      </section>

      <section class="start-section" aria-labelledby="start-faq-title">
        <div class="start-section__head">
          <p class="start-kicker">Questions</p>
          <h2 id="start-faq-title" class="start-h2">What people ask first</h2>
        </div>
        <div class="start-faq">
          <details class="start-faq__item">
            <summary>Do I need to pay to use Banksia?</summary>
            <p>No. Reading, searching and exploring are free and need no account. A Hive account may cost a small fee depending on how you create it, and some services sponsor free accounts.</p>
          </details>
          <details class="start-faq__item">
            <summary>Do I need to buy cryptocurrency first?</summary>
            <p>Not to look around. To create an account through some services you may need HIVE or a card, but free options exist. You can explore for as long as you like before deciding.</p>
          </details>
          <details class="start-faq__item">
            <summary>Is Banksia a bank or an exchange?</summary>
            <p>No. Banksia is an independent interface to Hive. It does not hold funds or keys and cannot move your money. Your wallet lives on the blockchain, and every transfer is approved by you.</p>
          </details>
          <details class="start-faq__item">
            <summary>I don't know any Hive members</summary>
            <p>You can use a verified free or paid service, or generate your keys at <router-link to="/join/keys">/join/keys</router-link> and post a public-key-only claim link in the Banksia Discord <a :href="brand.discordAccountCreationUrl" target="_blank" rel="noopener noreferrer">#account-creation</a> channel. A volunteer manually reviews requests with no guaranteed turnaround. Read <router-link to="/join#free-sponsor-pool">how the free sponsor pool works</router-link>.</p>
          </details>
          <details class="start-faq__item">
            <summary>What happens if I lose my keys?</summary>
            <p>Hive has no password reset. If you set a recovery account — often the person who created your account — it can help within a 30-day window. Otherwise the account cannot be recovered. Read the <router-link to="/join#recovery">recovery policy</router-link>. Back up your keys as soon as you get them.</p>
          </details>
          <details class="start-faq__item">
            <summary>Can I delete my account later?</summary>
            <p>Your username is permanent on the blockchain. You can stop using it, clear your public profile and remove local data from this browser, but posts already published may remain on Hive.</p>
          </details>
          <details class="start-faq__item">
            <summary>Where are my drafts and settings stored?</summary>
            <p>In this browser on this device. Clearing site data removes them, so export anything important. Keys are stored only by the signing method you choose.</p>
          </details>
          <details class="start-faq__item">
            <summary>Is my reading private?</summary>
            <p>Reading is public, like any website. Banksia does not require an account to browse and keeps your preferences on your device. It does not build a site-wide profile of you.</p>
          </details>
        </div>
      </section>

      <section class="start-cta" aria-labelledby="start-cta-title">
        <div>
          <h2 id="start-cta-title" class="start-cta__title">Start with a look around.</h2>
          <p class="start-cta__copy">You do not need an account to see what Hive is about. When you are ready to post or hold a balance, we will help you make one.</p>
        </div>
        <div class="start-cta__actions">
          <q-btn unelevated no-caps color="primary" icon="explore" label="Explore Hive" to="/created" />
          <q-btn outline no-caps color="primary" icon="person_add" label="Create an account" to="/join" />
          <q-btn
            flat
            no-caps
            color="primary"
            icon="img:/statics/discord.svg"
            label="Ask in the Discord"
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
      title: 'New to Hive? Start here — banksia.io',
      description: 'A plain-English guide to Hive: what it is, how to read without an account, how to join, how keys work and how to stay safe. Banksia is an independent Hive explorer, wallet and publishing tool.',
      url: '/start',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Do I need to pay to use Banksia?',
            acceptedAnswer: { '@type': 'Answer', text: 'No. Reading, searching and exploring are free and need no account. A Hive account may cost a small fee depending on how you create it, and some services sponsor free accounts.' }
          },
          {
            '@type': 'Question',
            name: 'Do I need to buy cryptocurrency first?',
            acceptedAnswer: { '@type': 'Answer', text: 'Not to look around. To create an account through some services you may need HIVE or a card, but free options exist.' }
          },
          {
            '@type': 'Question',
            name: 'Is Banksia a bank or an exchange?',
            acceptedAnswer: { '@type': 'Answer', text: 'No. Banksia is an independent interface to Hive. It does not hold funds or keys and cannot move your money.' }
          },
          {
            '@type': 'Question',
            name: 'I don\'t know any Hive members',
            acceptedAnswer: { '@type': 'Answer', text: 'Use a verified free or paid service, or generate keys at /join/keys and post a public-key-only claim link in the Banksia Discord #account-creation channel for manual free-pool review. There is no guaranteed turnaround.' }
          },
          {
            '@type': 'Question',
            name: 'What happens if I lose my keys?',
            acceptedAnswer: { '@type': 'Answer', text: 'Hive has no password reset. A recovery account, often the person who created your account, can help within a 30-day window. Otherwise the account cannot be recovered. For free-pool accounts @ausbitbank is the recovery account; recovery is not a password reset and never involves sharing keys or passwords.' }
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
