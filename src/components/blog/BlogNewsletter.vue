<template>
  <section v-if="action" class="blog-newsletter" aria-labelledby="blog-newsletter-title">
    <div class="blog-newsletter__copy">
      <h2 id="blog-newsletter-title" class="blog-newsletter__title">{{ settings.heading }}</h2>
      <p v-if="settings.note" class="blog-newsletter__note">{{ settings.note }}</p>
    </div>
    <form
      class="blog-newsletter__form"
      :action="action"
      method="post"
      target="_blank"
      @submit="onSubmit"
    >
      <label class="blog-newsletter__label" for="blog-newsletter-email">{{ $t('blogNewsletter.emailLabel') }}</label>
      <div class="blog-newsletter__row">
        <input
          id="blog-newsletter-email"
          class="blog-newsletter__input"
          type="email"
          name="email"
          autocomplete="email"
          :placeholder="$t('blogNewsletter.emailPlaceholder')"
          required
        />
        <button type="submit" class="blog-newsletter__button">{{ settings.buttonLabel }}</button>
      </div>
      <input v-if="settings.provider === 'buttondown'" type="hidden" name="tag" value="banksia" />
    </form>
  </section>
</template>

<script>
import { newsletterActionUrl } from 'src/services/newsletter'

export default {
  name: 'BlogNewsletter',
  props: {
    settings: { type: Object, default: null }
  },
  computed: {
    action () {
      return newsletterActionUrl(this.settings)
    }
  },
  methods: {
    onSubmit () {
      // The provider's hosted form handles the redirect. This hook exists so a
      // future first-party provider can take over without changing the markup.
    }
  }
}
</script>

<style scoped>
.blog-newsletter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.8rem 1.5rem;
  flex-wrap: wrap;
  margin-top: 1.5rem;
  padding: 1rem 1.1rem;
  border: 1px solid var(--c-border);
  border-radius: calc(var(--skin-radius-card, 12px) + 2px);
  background: var(--c-surface-2);
}

.blog-newsletter__copy {
  flex: 1 1 240px;
  min-width: 0;
}

.blog-newsletter__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-md);
  line-height: 1.25;
}

.blog-newsletter__note {
  margin: 0.2rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.blog-newsletter__form {
  flex: 0 1 360px;
  min-width: 0;
}

.blog-newsletter__label {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.blog-newsletter__row {
  display: flex;
  align-items: stretch;
  gap: 0.4rem;
}

.blog-newsletter__input {
  flex: 1;
  min-width: 0;
  min-height: 40px;
  padding: 0.45rem 0.65rem;
  border: 1px solid var(--c-field-border);
  border-radius: 999px;
  background: var(--c-surface);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-sm);
}

.blog-newsletter__input:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 1px;
}

.blog-newsletter__button {
  min-height: 40px;
  padding: 0.45rem 0.9rem;
  border: 1px solid var(--c-primary);
  border-radius: 999px;
  background: var(--c-primary);
  color: var(--c-on-primary);
  font: inherit;
  font-size: var(--fs-sm);
  font-weight: 600;
  cursor: pointer;
}

.blog-newsletter__button:hover {
  filter: brightness(1.06);
}

@media (max-width: 640px) {
  .blog-newsletter {
    align-items: stretch;
  }

  .blog-newsletter__form {
    flex-basis: 100%;
  }
}
</style>
