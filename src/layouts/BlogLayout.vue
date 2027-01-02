<template>
  <div
    class="blog-shell"
    :class="['blog-shell--' + mode, 'blog-shell--' + blog.width]"
    :style="themeStyle"
    :data-blog-motion="blog.motion"
    :data-blog-page="pageName"
    :data-blog-layout="blog.layout"
  >
    <a class="blog-skip" href="#blog-main">{{ $t('blogLayout.skipToContent') }}</a>

    <div v-if="blog.customStatus === 'degraded'" class="blog-billing-banner" role="status">
      <strong>{{ $t('blogLayout.customDomainOverdue') }}</strong>
      {{ $t('blogLayout.billingBannerBefore') }}
      <a :href="apexUrl + '/domains?account=' + accountName">{{ $t('blogLayout.billingBannerLink') }}</a>
      {{ $t('blogLayout.billingBannerAfter') }}
    </div>

    <header class="blog-header">
      <div class="blog-header__inner">
        <router-link to="/" class="blog-brand" :aria-label="$t('blogLayout.blogHomeAria', { title, account: accountName })">
          <blog-image
            v-if="logo"
            :src="logo"
            alt=""
            class="blog-brand__avatar"
            width="38"
            height="38"
            :resize-width="96"
            loading="eager"
          />
          <span class="blog-brand__text">
            <strong>{{ title }}</strong>
            <small>@{{ accountName }}</small>
          </span>
        </router-link>

        <nav class="blog-nav" :aria-label="$t('blogLayout.navAria')">
          <router-link to="/" class="blog-nav__default" exact-active-class="is-active">{{ $t('blogLayout.navBlog') }}</router-link>
          <router-link to="/about" class="blog-nav__default" active-class="is-active">{{ $t('blogLayout.navAbout') }}</router-link>
          <router-link to="/contact" class="blog-nav__default" active-class="is-active">{{ $t('blogLayout.navContact') }}</router-link>
          <router-link v-if="blog.portfolioEnabled" to="/portfolio" class="blog-nav__default" active-class="is-active">{{ $t('blogLayout.navPortfolio') }}</router-link>
          <router-link v-if="blog.shopEnabled" to="/shop" class="blog-nav__default" active-class="is-active">{{ $t('blogLayout.navShop') }}</router-link>
          <router-link
            v-if="blog.vaultEnabled"
            :to="{ path: '/', hash: '#membership' }"
            class="blog-nav__default blog-nav__membership"
          >
            {{ $t('blogLayout.navMembership') }}
          </router-link>
          <template v-for="link in blog.navLinks" :key="link.href">
            <router-link v-if="!isExternal(link.href)" :to="link.href" class="blog-nav__custom">{{ link.label }}</router-link>
            <a v-else :href="link.href" target="_blank" rel="noopener noreferrer" class="blog-nav__custom">{{ link.label }}</a>
          </template>
          <a :href="rssUrl" type="application/rss+xml" class="blog-nav__default blog-nav__rss">RSS</a>
        </nav>

        <div class="blog-header__actions">
          <label v-if="blog.modeSwitchable" class="blog-mode">
            <span class="blog-mode__label">{{ $t('blogLayout.readingMode') }}</span>
            <select
              class="blog-mode__select"
              :aria-label="$t('blogLayout.readingMode')"
              :value="blog.modePreference"
              @change="blog.setModePreference($event.target.value)"
            >
              <option value="auto">{{ $t('blogLayout.modeAuto') }}</option>
              <option value="light">{{ $t('blogLayout.modeLight') }}</option>
              <option value="dark">{{ $t('blogLayout.modeDark') }}</option>
            </select>
          </label>
          <blog-follow-button v-if="accountName" :account="accountName" />
          <button type="button" class="blog-action blog-action--button" @click="shareBlog">{{ $t('blogLayout.shareBlog') }}</button>
          <a v-if="canEdit" :href="settingsUrl" class="blog-action">{{ $t('nav.settings') }}</a>
          <a :href="apexUrl" class="blog-action blog-action--quiet">Banksia</a>
        </div>
      </div>
    </header>

    <main id="blog-main" data-route-focus class="blog-main" :class="'blog-main--' + blog.width" tabindex="-1">
      <div v-if="blog.error" class="blog-state" role="alert">
        <h1 class="blog-state__title">{{ $t('blogLayout.blogUnavailable') }}</h1>
        <p>{{ blog.error }}</p>
        <a :href="apexUrl" class="blog-state__link">{{ $t('blogLayout.backToBanksia') }}</a>
      </div>

      <div v-else-if="blog.loading && !blog.account" class="blog-state" role="status" aria-busy="true">
        <div class="blog-skeleton blog-skeleton--title"></div>
        <div class="blog-skeleton"></div>
        <div class="blog-skeleton blog-skeleton--short"></div>
      </div>

      <router-view v-else />
    </main>

    <footer class="blog-footer">
      <div class="blog-footer__inner">
        <blog-newsletter v-if="blog.settings && blog.settings.newsletter" :settings="blog.settings.newsletter" />
        <p>
          <template v-if="blog.claimed">
            {{ $t('blogLayout.footerBy') }} <a :href="apexAccountUrl">@{{ accountName }}</a>.
            <a :href="settingsUrl">{{ $t('blogLayout.customiseBlog') }}</a>
          </template>
          <template v-else>
            {{ $t('blogLayout.footerUnclaimed') }} <a :href="apexAccountUrl">@{{ accountName }}</a>.
            <a :href="settingsUrl">{{ canEdit ? $t('blogLayout.claimIt') : $t('blogLayout.isThisYourAccount') }}</a>
          </template>
        </p>
        <p class="blog-footer__powered">
          <a :href="apexUrl">{{ $t('blogLayout.poweredBy') }}</a>
          <span aria-hidden="true"> · </span>
          <a :href="discordUrl" target="_blank" rel="noopener noreferrer">Discord</a>
          <span aria-hidden="true"> · </span>
          {{ $t('blogLayout.blockchainNote') }}
        </p>
      </div>
    </footer>
  </div>
</template>

<style>
/* The SPA body keeps its own background. A blog host owns the whole viewport,
   so paint the document background from the blog's theme to avoid a flash at
   the edges of the shell. */
html[data-blog] body {
  background: var(--wi-body, var(--c-bg));
}
</style>

<style scoped>
.blog-shell {
  min-height: 100vh;
  background: var(--c-bg);
  color: var(--c-text);
  font-family: var(--font-body);
  line-height: 1.6;
}

.blog-billing-banner {
  padding: 0.7rem 1rem;
  background: color-mix(in srgb, var(--c-warning) 12%, transparent);
  color: var(--c-text);
  border-bottom: 1px solid var(--c-warning);
  font-size: 0.92rem;
  text-align: center;
}

.blog-billing-banner a {
  color: var(--c-primary);
  font-weight: 700;
}

.blog-shell--light { color-scheme: light; }
.blog-shell--dark { color-scheme: dark; }
.blog-shell--narrow { --blog-width: 720px; }
.blog-shell--comfortable { --blog-width: 1080px; }
.blog-shell--wide { --blog-width: 1320px; }

.blog-shell[data-blog-motion="reduced"] *,
.blog-shell[data-blog-motion="reduced"] *::before,
.blog-shell[data-blog-motion="reduced"] *::after {
  transition: none !important;
  animation: none !important;
  scroll-behavior: auto !important;
}

.blog-skip {
  position: absolute;
  left: -9999px;
  top: 0;
  z-index: 100;
  padding: 0.6rem 1rem;
  background: var(--c-surface);
  color: var(--c-text);
  border: 1px solid var(--c-border);
  border-radius: 0 0 8px 0;
}

.blog-skip:focus {
  left: 0;
}

.blog-header {
  position: sticky;
  top: 0;
  z-index: 20;
  border-bottom: 1px solid var(--c-border);
  background: color-mix(in srgb, var(--c-bg) 88%, transparent);
  backdrop-filter: blur(10px);
}

.blog-header__inner {
  max-width: var(--blog-width, 1080px);
  margin: 0 auto;
  padding: 0.8rem 1.25rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem;
  flex-wrap: wrap;
}

.blog-brand {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  color: inherit;
  text-decoration: none;
  min-width: 0;
}

.blog-brand__avatar {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
  flex: none;
}

.blog-brand__text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
  min-width: 0;
}

.blog-brand__text strong {
  font-family: var(--font-display);
  font-size: var(--fs-base);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.blog-brand__text small {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.blog-nav {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  flex-wrap: wrap;
}

.blog-nav a,
.blog-action {
  color: var(--c-text-muted);
  text-decoration: none;
  font-size: var(--fs-sm);
  padding: 0.2rem 0;
  border-bottom: 2px solid transparent;
}

.blog-nav a:hover,
.blog-nav a.is-active,
.blog-action:hover {
  color: var(--c-text);
  border-bottom-color: var(--c-primary);
}

.blog-nav .blog-nav__membership {
  color: var(--c-primary);
  font-weight: 600;
}

.blog-header__actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.blog-mode {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.blog-mode__select {
  padding: 0.16rem 0.3rem;
  border: 1px solid var(--c-border);
  border-radius: 6px;
  background: var(--c-surface-2);
  color: var(--c-text);
  font: inherit;
  cursor: pointer;
}

.blog-action--quiet {
  color: var(--c-text-muted);
}

.blog-action--button {
  padding: 0.2rem 0;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  font-family: inherit;
  cursor: pointer;
}

.blog-main {
  max-width: var(--blog-width, 1080px);
  margin: 0 auto;
  padding: 2rem 1.25rem 4rem;
}

.blog-main--narrow { max-width: 720px; }
.blog-main--comfortable { max-width: 1080px; }
.blog-main--wide { max-width: 1320px; }

.blog-state {
  max-width: 640px;
  margin: 3rem auto;
  padding: 1.5rem;
  border: 1px solid var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  background: var(--c-surface);
}

.blog-state__title {
  margin: 0 0 0.5rem;
  font-family: var(--font-display);
  font-size: var(--fs-lg);
}

.blog-state__link {
  color: var(--c-link);
}

.blog-skeleton {
  height: 14px;
  margin: 0.65rem 0;
  border-radius: 6px;
  background: var(--c-surface-2);
  animation: blog-pulse 1.4s ease-in-out infinite;
}

.blog-skeleton--title { height: 30px; width: 62%; }
.blog-skeleton--short { width: 38%; }

@keyframes blog-pulse {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}

.blog-footer {
  border-top: 1px solid var(--c-border);
  margin-top: 2rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.blog-footer__inner {
  max-width: var(--blog-width, 1080px);
  margin: 0 auto;
  padding: 1.5rem 1.25rem;
  display: flex;
  gap: 0.75rem 1.5rem;
  justify-content: space-between;
  flex-wrap: wrap;
}

.blog-footer p {
  margin: 0;
}

.blog-footer a {
  color: var(--c-link);
}

.blog-footer__powered {
  opacity: 0.85;
}

@media (prefers-reduced-motion: reduce) {
  .blog-skeleton { animation: none; }
}

@media (max-width: 640px) {
  .blog-header__inner {
    padding: 0.7rem 0.9rem;
  }

  .blog-brand__text strong {
    max-width: 42vw;
  }

  .blog-nav {
    order: 3;
    width: 100%;
    gap: 0.75rem;
    padding-top: 0.15rem;
    border-top: 1px solid var(--c-border-subtle);
  }

  .blog-main {
    padding: 1.25rem 0.9rem 3rem;
  }
}
</style>

<script>
import { t } from 'src/i18n'
import { useBlogStore } from 'src/stores/blog'
import { BLOG_MAX_CSS_DECODED } from 'src/config/blog'
import { BRAND } from 'src/config/brand'
import { decodeBlogCss, isEncodedBlogCss } from 'src/services/blog/blogCss'
import { sanitizeBlogCss } from 'src/services/blog/blogSettings'
import BlogImage from 'src/components/blog/BlogImage.vue'
import BlogNewsletter from 'src/components/blog/BlogNewsletter.vue'
import BlogFollowButton from 'src/components/blog/BlogFollowButton.vue'

export default {
  name: 'BlogLayout',
  components: { BlogImage, BlogNewsletter, BlogFollowButton },
  data () {
    return {
      customCssEl: null,
      faviconLinks: [],
      cssRequestId: 0,
      discordUrl: BRAND.discordUrl
    }
  },
  computed: {
    blog () {
      return useBlogStore()
    },
    accountName () {
      return this.blog.accountName
    },
    title () {
      return this.blog.title
    },
    avatar () {
      return this.blog.avatar
    },
    logo () {
      return this.blog.logo
    },    rssUrl () {
      return this.blog.rssUrl
    },
    apexUrl () {
      return this.blog.apexUrl
    },
    apexAccountUrl () {
      return this.blog.apexAccountUrl
    },
    settingsUrl () {
      return this.blog.settingsUrl
    },
    canEdit () {
      return this.blog.canEdit
    },
    mode () {
      return this.blog.mode
    },
    pageName () {
      const name = String(this.$route && this.$route.name || '')
      if (name === 'blog-home') return 'home'
      if (name === 'blog-post' || name === 'blog-post-author' || name === 'blog-post-fallback') return 'post'
      if (name === 'blog-about') return 'about'
      if (name === 'blog-contact') return 'contact'
      if (name === 'blog-portfolio') return 'portfolio'
      if (name === 'blog-shop' || name === 'blog-shop-product' || name === 'blog-shop-product-author') return 'shop'
      if (name === 'blog-not-found') return 'not-found'
      return 'page'
    },
    themeStyle () {
      return this.blog.themeStyle
    }
  },
  watch: {
    mode: {
      immediate: true,
      handler (value) {
        if (typeof document === 'undefined') return
        document.documentElement.dataset.blog = 'true'
        document.documentElement.style.setProperty('color-scheme', value === 'light' ? 'light' : 'dark')
      }
    },
    'blog.customCss' (value) {
      this.applyCustomCss(value)
    },
    'blog.favicon' (value) {
      this.applyFavicon(value)
    }
  },
  methods: {
    isExternal (href) {
      return /^https?:\/\//i.test(String(href || ''))
    },
    async shareBlog () {
      const url = this.blog.baseUrl || (typeof window !== 'undefined' ? window.location.origin : '')
      if (!url) return
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: this.title, url })
          return
        } catch (error) {
          if (error && error.name === 'AbortError') return
        }
      }
      try {
        await navigator.clipboard.writeText(url)
        this.$q.notify({ message: t('blogLayout.linkCopied'), color: 'primary', icon: 'link', timeout: 2000 })
      } catch {
        this.$q.notify({ message: t('blogLayout.copyLink', { url }), color: 'primary', icon: 'link', timeout: 8000 })
      }
    },
    applyCustomCss (value) {
      const requestId = ++this.cssRequestId
      const raw = value || ''
      if (!isEncodedBlogCss(raw)) {
        this.writeCustomCss(raw)
        return Promise.resolve()
      }
      return decodeBlogCss(raw)
        .then(decoded => {
          if (requestId === this.cssRequestId) this.writeCustomCss(decoded)
        })
        .catch(() => {
          // A malformed or unsupported compressed stylesheet must not take the
          // page down or leave stale CSS behind.
          if (requestId === this.cssRequestId) this.writeCustomCss('')
        })
    },
    writeCustomCss (value) {
      if (!this.customCssEl) return
      this.customCssEl.textContent = sanitizeBlogCss(value, { max: BLOG_MAX_CSS_DECODED })
    },
    applyFavicon (value) {
      if (typeof document === 'undefined') return
      if (!this.faviconLinks.length) {
        this.faviconLinks = [...document.querySelectorAll('link[rel~="icon"]')]
          .map(el => ({ el, href: el.getAttribute('href') }))
      }
      for (const item of this.faviconLinks) {
        if (value) item.el.setAttribute('href', value)
        else if (item.href) item.el.setAttribute('href', item.href)
      }
    }
  },
  created () {
    if (typeof window !== 'undefined') {
      this.blog.init(window.location.hostname)
    }
  },
  mounted () {
    if (typeof document === 'undefined') return
    this.customCssEl = document.createElement('style')
    this.customCssEl.setAttribute('data-blog-custom-css', '')
    document.head.appendChild(this.customCssEl)
    this.applyCustomCss(this.blog.customCss)
    this.applyFavicon(this.blog.favicon)
  },
  beforeUnmount () {
    if (typeof document === 'undefined') return
    this.cssRequestId += 1
    if (this.customCssEl) {
      this.customCssEl.remove()
      this.customCssEl = null
    }
    for (const item of this.faviconLinks) {
      if (item.href) item.el.setAttribute('href', item.href)
    }
    delete document.documentElement.dataset.blog
    document.documentElement.style.removeProperty('color-scheme')
  }
}
</script>
