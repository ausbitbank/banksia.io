<template>
  <q-page class="customise-page">
    <div class="customise-shell">
      <page-header
        eyebrow="Design"
        title="Customise Banksia"
        intro="Three different things can change how Banksia looks. Choose the layer you want instead of guessing which page owns it."
      />

      <section class="customise-model" aria-labelledby="customise-model-title">
        <h2 id="customise-model-title" class="customise-model__title">The three layers</h2>
        <div class="customise-model__grid">
          <article class="customise-model__item">
            <span class="customise-scope customise-scope--site">This device</span>
            <h3>Site theme</h3>
            <p>Changes Banksia for you only. Other visitors keep their own theme.</p>
          </article>
          <article class="customise-model__item">
            <span class="customise-scope customise-scope--profile">Public profile</span>
            <h3>Profile skin</h3>
            <p>Published to your Hive account. Applies to your profile and post pages.</p>
          </article>
          <article class="customise-model__item">
            <span class="customise-scope customise-scope--blog">Public blog</span>
            <h3>Blog look</h3>
            <p>Applies only to your account blog at <code>name.banksia.io</code>.</p>
          </article>
        </div>
      </section>

      <section class="customise-actions" aria-labelledby="customise-actions-title">
        <h2 id="customise-actions-title" class="customise-actions__title">What do you want to change?</h2>
        <div class="customise-grid">
          <router-link class="customise-card" to="/appearance">
            <span class="customise-card__icon"><q-icon name="palette" size="22px" aria-hidden="true" /></span>
            <span class="customise-card__body">
              <span class="customise-scope customise-scope--site">This device</span>
              <h3>My appearance</h3>
              <p>Site theme, follow-system mode, motion, contrast, profile-skin visibility and skin safety.</p>
              <span class="customise-card__action">Open appearance <q-icon name="arrow_forward" size="16px" aria-hidden="true" /></span>
            </span>
          </router-link>

          <router-link class="customise-card" to="/settings/skin">
            <span class="customise-card__icon"><q-icon name="brush" size="22px" aria-hidden="true" /></span>
            <span class="customise-card__body">
              <span class="customise-scope customise-scope--profile">Public profile</span>
              <h3>My profile skin</h3>
              <p>Palette, type, backdrop, avatar frame, profile shelf, badges and post styling.</p>
              <span class="customise-card__action">Open Skin Studio <q-icon name="arrow_forward" size="16px" aria-hidden="true" /></span>
            </span>
          </router-link>

          <router-link class="customise-card" to="/settings/blog#look">
            <span class="customise-card__icon"><q-icon name="web" size="22px" aria-hidden="true" /></span>
            <span class="customise-card__body">
              <span class="customise-scope customise-scope--blog">Public blog</span>
              <h3>My blog look</h3>
              <p>Reading theme, layout, width, typography, hero and the live blog preview.</p>
              <span class="customise-card__action">Open blog look <q-icon name="arrow_forward" size="16px" aria-hidden="true" /></span>
            </span>
          </router-link>

          <router-link class="customise-card" to="/themes">
            <span class="customise-card__icon"><q-icon name="collections" size="22px" aria-hidden="true" /></span>
            <span class="customise-card__body">
              <span class="customise-scope">Explore</span>
              <h3>Design library</h3>
              <p>Browse site themes, profile skins and blog looks, with a preview before applying.</p>
              <span class="customise-card__action">Open the library <q-icon name="arrow_forward" size="16px" aria-hidden="true" /></span>
            </span>
          </router-link>
        </div>
      </section>

      <section class="customise-note" aria-labelledby="customise-note-title">
        <h2 id="customise-note-title">Which one wins?</h2>
        <ul>
          <li><strong>Your site theme</strong> never changes another person’s profile or blog.</li>
          <li><strong>A profile skin</strong> is public and can also seed a blog look.</li>
          <li><strong>A blog look</strong> only applies on the blog subdomain. Custom blog CSS can override the selected blog theme.</li>
          <li><strong>Adopting a palette</strong> from the library is local to this device; it is not a published skin.</li>
        </ul>
      </section>
    </div>
  </q-page>
</template>

<style scoped>
.customise-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.customise-shell {
  width: min(1080px, 100%);
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.customise-model__title,
.customise-actions__title {
  margin: 0 0 0.7rem;
  font-size: var(--fs-base);
  font-weight: 700;
}

.customise-model__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 0.6rem;
}

.customise-model__item {
  padding: 0.8rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.customise-model__item h3 {
  margin: 0.4rem 0 0.2rem;
  font-size: var(--fs-sm);
}

.customise-model__item p {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.customise-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr));
  gap: 0.6rem;
}

.customise-card {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  padding: 0.85rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface);
  color: var(--c-text);
  text-decoration: none;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.customise-card:hover,
.customise-card:focus-visible {
  border-color: var(--c-primary);
  transform: translateY(-1px);
  text-decoration: none;
}

.customise-card__icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 9px;
  background: color-mix(in srgb, var(--c-primary) 14%, transparent);
  color: var(--c-primary-soft);
}

.customise-card__body {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.customise-card__body h3 {
  margin: 0.15rem 0 0;
  font-size: var(--fs-sm);
}

.customise-card__body p {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.customise-card__action {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  margin-top: 0.25rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 650;
}

.customise-scope {
  display: inline-flex;
  width: fit-content;
  padding: 0.05rem 0.4rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.customise-scope--site { border-color: color-mix(in srgb, var(--c-info) 55%, var(--c-border)); }
.customise-scope--profile { border-color: color-mix(in srgb, var(--c-accent) 55%, var(--c-border)); }
.customise-scope--blog { border-color: color-mix(in srgb, var(--c-positive) 55%, var(--c-border)); }

.customise-note {
  padding: 0.9rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.customise-note h2 {
  margin: 0 0 0.4rem;
  font-size: var(--fs-sm);
}

.customise-note ul {
  margin: 0;
  padding-left: 1.1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.6;
}
</style>

<script>
import PageHeader from 'components/ui/PageHeader.vue'
import { setPageMeta } from 'src/utils/pageMeta'

export default {
  name: 'CustomisePage',
  components: { PageHeader },
  mounted () {
    setPageMeta({
      title: 'Customise Banksia — site theme, profile skin and blog look',
      description: 'Choose a site theme for this device, publish a profile skin, or design the look of your name.banksia.io blog.',
      url: '/customise'
    })
  }
}
</script>
