<template>
  <div class="blog-not-found">
    <p class="blog-not-found__code">404</p>
    <h1 class="blog-not-found__title">{{ $t('blogNotFound.title') }}</h1>
    <p class="blog-not-found__text">
      {{ $t('blogNotFound.text', { account: accountName }) }}
    </p>
    <div class="blog-not-found__actions">
      <router-link to="/" class="blog-not-found__link">{{ $t('blogNotFound.backToBlog') }}</router-link>
      <a :href="blog.apexUrl + '/search'" class="blog-not-found__link">{{ $t('blogNotFound.searchBanksia') }}</a>
    </div>
  </div>
</template>

<style scoped>
.blog-not-found {
  max-width: 560px;
  margin: 3rem auto;
  text-align: center;
}

.blog-not-found__code {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--fs-sm);
  letter-spacing: 0.3em;
  color: var(--c-text-faint);
}

.blog-not-found__title {
  margin: 0.5rem 0 0.75rem;
  font-family: var(--font-display);
  font-size: clamp(1.8rem, 4vw, 2.4rem);
}

.blog-not-found__text {
  margin: 0;
  color: var(--c-text-muted);
}

.blog-not-found__actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem 1.25rem;
  flex-wrap: wrap;
  margin-top: 1.5rem;
}

.blog-not-found__link {
  display: inline-block;
  color: var(--c-link);
}
</style>

<script>
import { t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import { useBlogStore } from 'src/stores/blog'

export default {
  name: 'BlogNotFound',
  computed: {
    blog () {
      return useBlogStore()
    },
    accountName () {
      return this.blog.accountName
    }
  },
  mounted () {
    if (typeof window === 'undefined') return
    setPageMeta({
      title: t('blogNotFound.metaTitle', { blog: useBlogStore().title }),
      description: t('blogNotFound.metaDescription'),
      url: window.location.pathname,
      baseUrl: window.location.origin,
      noindex: true
    })
  }
}
</script>
