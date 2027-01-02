<template>
  <q-page class="blogs-page">
    <div class="blogs-shell">
      <section class="blogs-hero">
        <p class="blogs-eyebrow">{{ $t('blogsPage.eyebrow') }}</p>
        <h1 class="blogs-title">{{ $t('blogsPage.title') }}</h1>
        <p class="blogs-lede">
          {{ $t('blogsPage.lede', { host: 'username.banksia.io' }) }}
        </p>

        <div class="blogs-preview">
          <q-input
            v-model="usernameInput"
            outlined
            dense
            :label="$t('blogsPage.usernameLabel')"
            :placeholder="$t('blogsPage.usernamePlaceholder')"
            prefix="@"
            maxlength="16"
            autocapitalize="none"
            autocorrect="off"
            spellcheck="false"
            class="blogs-preview__input"
            :error="Boolean(error)"
            :error-message="error"
            @keyup.enter="preview"
          />
          <q-btn unelevated no-caps color="primary" :label="$t('blogsPage.previewBlog')" @click="preview" />
          <q-btn outline no-caps color="primary" :label="$t('blogsPage.claimThisBlog')" @click="claim" />
        </div>

        <p
          class="blogs-preview__hint"
          :class="'blogs-preview__hint--' + usernameState.tone"
          role="status"
          aria-live="polite"
        >
          {{ usernameState.text }}
        </p>

        <p class="blogs-example">
          {{ $t('blogsPage.exampleNotSure') }}
          <a href="https://banksia-demo.banksia.io" target="_blank" rel="noopener noreferrer">{{ $t('blogsPage.exampleLiveBlog') }}</a>,
          <router-link to="/showcase">{{ $t('blogsPage.exampleBrowseShowcase') }}</router-link>
          {{ $t('blogsPage.or') }}
          <router-link to="/claim">{{ $t('blogsPage.exampleOpenClaim') }}</router-link>.
          {{ $t('blogsPage.exampleNewToHive') }} <router-link to="/join">{{ $t('blogsPage.exampleCreateAccount') }}</router-link>.
        </p>
        <p class="blogs-example blogs-example--read">
          {{ $t('blogsPage.readPrompt') }}
          <router-link to="/created">{{ $t('blogsPage.browseNewPosts') }}</router-link>
          {{ $t('blogsPage.or') }}
          <router-link to="/communities">{{ $t('blogsPage.findCommunity') }}</router-link>.
        </p>
      </section>

      <section class="blogs-section blogs-followed" aria-labelledby="blogs-followed-title">
        <div class="blogs-section__head">
          <h2 id="blogs-followed-title">{{ $t('blogsPage.followedTitle') }}</h2>
          <p>{{ $t('blogsPage.followedIntro') }}</p>
        </div>
        <template v-if="followedBlogs.length">
          <label class="blogs-followed__filter" for="blogs-followed-filter">
            <span>{{ $t('blogsPage.filterFollowed') }}</span>
            <input
              id="blogs-followed-filter"
              v-model="followedFilter"
              class="blogs-followed__input"
              type="search"
              autocomplete="off"
              :placeholder="$t('blogsPage.filterPlaceholder')"
            />
          </label>
          <ul v-if="filteredFollowedBlogs.length" class="blogs-followed__list">
            <li v-for="account in filteredFollowedBlogs" :key="account" class="blogs-followed__item">
              <span class="blogs-followed__account">
                <a :href="blogUrl(account)">@{{ account }}</a>
                <small>{{ blogHost(account) }}</small>
              </span>
              <button
                type="button"
                class="blogs-followed__unfollow"
                :aria-label="$t('blogsPage.unfollowAria', { account })"
                @click="unfollowBlog(account)"
              >
                {{ $t('blogsPage.unfollow') }}
              </button>
            </li>
          </ul>
          <p v-else class="blogs-note">{{ $t('blogsPage.noMatch', { query: followedFilter }) }}</p>
        </template>
        <p v-else class="blogs-note">
          {{ $t('blogsPage.noFollowed') }}
        </p>
      </section>

      <section class="blogs-section">
        <div class="blogs-section__head">
          <h2>{{ $t('blogsPage.themesTitle', { count: themes.length }) }}</h2>
          <p>{{ $t('blogsPage.themesIntro') }}</p>
        </div>
        <div class="blogs-themes">
          <article
            v-for="theme in themes"
            :key="theme.id"
            class="blogs-theme"
            :style="themeStyle(theme)"
          >
            <div class="blogs-theme__chrome" aria-hidden="true">
              <span></span><span></span><span></span>
            </div>
            <h3>{{ theme.name }}</h3>
            <p>{{ theme.mood }}</p>
            <div class="blogs-theme__lines" aria-hidden="true">
              <span></span><span></span><span></span>
            </div>
            <span class="blogs-theme__accent" aria-hidden="true"></span>
          </article>
        </div>
        <p class="blogs-note">{{ $t('blogsPage.themesNote') }}</p>
      </section>

      <section class="blogs-section">
        <div class="blogs-section__head">
          <h2>{{ $t('blogsPage.insideTitle') }}</h2>
          <p>{{ $t('blogsPage.insideIntro') }}</p>
        </div>
        <ul class="blogs-features">
          <li>
            <strong>{{ $t('blogsPage.featurePostsTitle') }}</strong>
            {{ $t('blogsPage.featurePostsBody') }}
          </li>
          <li>
            <strong>{{ $t('blogsPage.featurePinnedTitle') }}</strong>
            {{ $t('blogsPage.featurePinnedBody') }}
          </li>
          <li>
            <strong>{{ $t('blogsPage.featureTeamTitle') }}</strong>
            {{ $t('blogsPage.featureTeamBody') }}
          </li>
          <li>
            <strong>{{ $t('blogsPage.featureRssTitle') }}</strong>
            {{ $t('blogsPage.featureRssBody') }}
          </li>
          <li>
            <strong>{{ $t('blogsPage.featureDomainTitle') }}</strong>
            {{ $t('blogsPage.featureDomainBody') }}
          </li>
          <li>
            <strong>{{ $t('blogsPage.featureHiveTitle') }}</strong>
            {{ $t('blogsPage.featureHiveBody') }}
          </li>
          <li>
            <strong>{{ $t('blogsPage.featurePaidTitle') }}</strong>
            {{ $t('blogsPage.featurePaidBody') }}
          </li>
          <li>
            <strong>{{ $t('blogsPage.featureNoAccountTitle') }}</strong>
            {{ $t('blogsPage.featureNoAccountBody') }}
          </li>
        </ul>
      </section>

      <section class="blogs-section">
        <div class="blogs-section__head">
          <h2>{{ $t('blogsPage.stepsTitle') }}</h2>
          <p>{{ $t('blogsPage.stepsIntro') }}</p>
        </div>
        <ol class="blogs-steps">
          <li>
            <span class="blogs-steps__number">1</span>
            <div>
              <strong>{{ $t('blogsPage.step1Title') }}</strong>
              <p>{{ $t('blogsPage.step1Body') }}</p>
            </div>
          </li>
          <li>
            <span class="blogs-steps__number">2</span>
            <div>
              <strong>{{ $t('blogsPage.step2Title') }}</strong>
              <p>{{ $t('blogsPage.step2Body') }}</p>
            </div>
          </li>
          <li>
            <span class="blogs-steps__number">3</span>
            <div>
              <strong>{{ $t('blogsPage.step3Title', { host: 'username.banksia.io' }) }}</strong>
              <p>{{ $t('blogsPage.step3Body') }}</p>
            </div>
          </li>
        </ol>
      </section>

      <section class="blogs-free">
        <div>
          <h2>{{ $t('blogsPage.freeTitle') }}</h2>
          <p>
            {{ $t('blogsPage.freeBody') }}
            <router-link to="/domains">{{ $t('blogsPage.connectDomain') }}</router-link>.
          </p>
        </div>
        <q-btn unelevated no-caps color="primary" :label="$t('blogsPage.claimBlog')" to="/claim" />
      </section>

      <section class="blogs-section">
        <div class="blogs-section__head">
          <h2>{{ $t('blogsPage.faqTitle') }}</h2>
        </div>
        <dl class="blogs-faq">
          <dt>{{ $t('blogsPage.faqMoveQ') }}</dt>
          <dd>{{ $t('blogsPage.faqMoveA') }}</dd>
          <dt>{{ $t('blogsPage.faqKeysQ') }}</dt>
          <dd>{{ $t('blogsPage.faqKeysA') }}</dd>
          <dt>{{ $t('blogsPage.faqPaidQ') }}</dt>
          <dd>{{ $t('blogsPage.faqPaidA') }}</dd>
          <dt>{{ $t('blogsPage.faqFreeQ') }}</dt>
          <dd>{{ $t('blogsPage.faqFreeA') }}</dd>
          <dt>{{ $t('blogsPage.faqDomainQ') }}</dt>
          <dd>
            {{ $t('blogsPage.faqDomainA', { host: 'username.banksia.io' }) }}
            <router-link to="/domains">{{ $t('blogsPage.faqSetUpDomain') }}</router-link>.
          </dd>
          <dt>{{ $t('blogsPage.faqStopQ') }}</dt>
          <dd>{{ $t('blogsPage.faqStopA') }}</dd>
        </dl>
      </section>
    </div>
  </q-page>
</template>

<style scoped>
.blogs-page {
  background: var(--c-bg);
}

.blogs-shell {
  max-width: 1000px;
  margin: 0 auto;
  padding: 1.5rem 1.1rem 4rem;
  display: flex;
  flex-direction: column;
  gap: 3rem;
}

.blogs-hero {
  padding: 2.5rem 2rem;
  border: 1px solid var(--c-border);
  border-radius: 18px;
  background:
    radial-gradient(120% 140% at 100% 0%, color-mix(in srgb, var(--c-primary) 20%, transparent), transparent 55%),
    var(--c-surface);
}

.blogs-eyebrow {
  margin: 0 0 0.6rem;
  color: var(--c-primary);
  font-size: var(--fs-xs);
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.blogs-title {
  margin: 0;
  max-width: 18ch;
  font-size: clamp(2rem, 5vw, 3.4rem);
  line-height: 1.04;
  letter-spacing: -0.02em;
}

.blogs-lede {
  margin: 0.9rem 0 0;
  max-width: 62ch;
  color: var(--c-text-soft);
  font-size: var(--fs-base);
  line-height: 1.65;
}

.blogs-lede code,
.blogs-steps code,
.blogs-faq code {
  padding: 0.05rem 0.3rem;
  border-radius: 4px;
  background: var(--c-surface-2);
  color: var(--c-text);
  font-size: 0.9em;
}

.blogs-preview {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-top: 1.5rem;
}

.blogs-preview__input {
  flex: 1;
  min-width: 14rem;
}

.blogs-preview__hint {
  margin: 0.55rem 0 0;
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.blogs-preview__hint--muted {
  color: var(--c-text-muted);
}

.blogs-preview__hint--ok {
  color: var(--c-positive);
}

.blogs-preview__hint--error {
  color: var(--c-warning);
}

.blogs-example {
  margin: 0.8rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.blogs-example--read {
  margin-top: 0.35rem;
}

.blogs-example a {
  color: var(--c-link);
}

.blogs-section {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.blogs-section__head h2 {
  margin: 0;
  font-size: clamp(1.35rem, 2.6vw, 1.8rem);
  letter-spacing: -0.01em;
}

.blogs-section__head p {
  margin: 0.35rem 0 0;
  color: var(--c-text-muted);
}

.blogs-themes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}

.blogs-theme {
  position: relative;
  padding: 1.1rem;
  border: 1px solid;
  border-radius: var(--radius-lg);
  overflow: hidden;
  min-height: 13rem;
  display: flex;
  flex-direction: column;
}

.blogs-theme__chrome {
  display: flex;
  gap: 0.3rem;
  margin-bottom: 1.2rem;
  opacity: 0.6;
}

.blogs-theme__chrome span {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: currentColor;
}

.blogs-theme h3 {
  margin: 0;
  font-size: var(--fs-lg);
}

.blogs-theme p {
  margin: 0.3rem 0 1rem;
  font-size: var(--fs-sm);
  opacity: 0.75;
}

.blogs-theme__lines {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-top: auto;
  opacity: 0.45;
}

.blogs-theme__lines span {
  height: 0.4rem;
  border-radius: 999px;
  background: currentColor;
}

.blogs-theme__lines span:nth-child(2) { width: 78%; }
.blogs-theme__lines span:nth-child(3) { width: 52%; }

.blogs-theme__accent {
  position: absolute;
  right: -1.5rem;
  bottom: -1.5rem;
  width: 5rem;
  height: 5rem;
  border-radius: 50%;
  background: var(--theme-accent);
  opacity: 0.35;
}

.blogs-note {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.blogs-followed__filter {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  max-width: 22rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.blogs-followed__input {
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--c-border);
  border-radius: 8px;
  background: var(--c-surface);
  color: var(--c-text);
  font: inherit;
}

.blogs-followed__list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.blogs-followed__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.65rem 0.8rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: var(--c-surface);
}

.blogs-followed__account {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.blogs-followed__account a {
  color: var(--c-link);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.blogs-followed__account small {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.blogs-followed__unfollow {
  padding: 0.25rem 0.55rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  background: transparent;
  color: var(--c-text-muted);
  font-family: inherit;
  font-size: var(--fs-xs);
  cursor: pointer;
}

.blogs-followed__unfollow:hover {
  border-color: var(--c-primary);
  color: var(--c-link);
}

.blogs-features {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.9rem 1.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.blogs-features li {
  position: relative;
  padding-left: 1.5rem;
  color: var(--c-text-muted);
  line-height: 1.6;
  font-size: var(--fs-base);
}

.blogs-features li::before {
  content: '✓';
  position: absolute;
  left: 0;
  top: 0;
  color: var(--c-positive);
  font-weight: 700;
}

.blogs-features strong {
  display: block;
  color: var(--c-text);
}

.blogs-steps {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.blogs-steps li {
  display: flex;
  gap: 0.9rem;
  align-items: flex-start;
  padding: 1rem 1.1rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: var(--c-surface);
}

.blogs-steps__number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  flex: none;
  border-radius: 50%;
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-weight: 700;
}

.blogs-steps strong {
  display: block;
}

.blogs-steps p {
  margin: 0.2rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.blogs-free {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.25rem 2rem;
  flex-wrap: wrap;
  padding: 1.6rem 1.8rem;
  border: 1px solid var(--c-border);
  border-left: 3px solid var(--c-primary);
  border-radius: var(--radius-lg);
  background: var(--c-surface-2);
}

.blogs-free h2 {
  margin: 0;
  font-size: var(--fs-lg);
}

.blogs-free p {
  margin: 0.45rem 0 0;
  max-width: 66ch;
  color: var(--c-text-muted);
  line-height: 1.6;
}

.blogs-faq {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  gap: 0.75rem 1.5rem;
  margin: 0;
}

.blogs-faq dt {
  font-weight: 600;
  padding-top: 0.55rem;
}

.blogs-faq dd {
  margin: 0;
  padding: 0.55rem 0;
  border-top: 1px solid var(--c-border-subtle);
  color: var(--c-text-muted);
  line-height: 1.6;
}

@media (max-width: 820px) {
  .blogs-themes {
    grid-template-columns: minmax(0, 1fr);
  }

  .blogs-features {
    grid-template-columns: minmax(0, 1fr);
  }

  .blogs-faq {
    grid-template-columns: minmax(0, 1fr);
  }

  .blogs-faq dd {
    border-top: 0;
    padding-top: 0;
  }
}

@media (max-width: 599px) {
  .blogs-hero {
    padding: 1.5rem 1.1rem;
  }

  .blogs-shell {
    padding: 1rem 0.75rem 3rem;
    gap: 2.25rem;
  }

  .blogs-preview {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>

<script>
import { t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import { useLocalSubscriptionsStore } from 'src/stores/localSubscriptions'
import { blogBaseUrl, encodeBlogLabel, isReservedBlogLabel, isValidHiveAccountName } from 'src/services/blog/blogHost'
import { BLOG_THEMES } from 'src/themes/blogThemes'

export default {
  name: 'BlogsPage',
  data () {
    return {
      usernameInput: '',
      error: '',
      themes: BLOG_THEMES,
      followedFilter: ''
    }
  },
  computed: {
    localSubscriptions () {
      return useLocalSubscriptionsStore()
    },
    followedBlogs () {
      return this.localSubscriptions.blogs
    },
    filteredFollowedBlogs () {
      const needle = String(this.followedFilter || '').trim().replace(/^@+/, '').toLowerCase()
      if (!needle) return this.followedBlogs
      return this.followedBlogs.filter(account => account.includes(needle))
    },
    username () {
      return String(this.usernameInput || '')
        .trim()
        .toLowerCase()
        .replace(/^@+/, '')
    },
    usernameState () {
      if (!this.username) {
        return { tone: 'muted', text: t('blogsPage.usernameHint') }
      }
      if (!isValidHiveAccountName(this.username)) {
        return {
          tone: 'error',
          text: t('blogsPage.usernameInvalid')
        }
      }
      if (isReservedBlogLabel(encodeBlogLabel(this.username))) {
        return {
          tone: 'error',
          text: t('blogsPage.usernameReserved')
        }
      }
      const host = blogBaseUrl(this.username).replace(/^https?:\/\//, '')
      return { tone: 'ok', text: t('blogsPage.usernameOk', { host }) }
    }
  },
  created () {
    this.localSubscriptions.load()
  },
  mounted () {
    setPageMeta({
      title: t('blogsPage.metaTitle'),
      description: t('blogsPage.metaDescription'),
      url: '/blogs',
      type: 'website',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: t('blogsPage.metaName'),
        description: t('blogsPage.metaJsonLdDescription'),
        url: 'https://banksia.io/blogs'
      }
    })
  },
  methods: {
    themeStyle (theme) {
      return {
        background: theme.tokens.bg,
        color: theme.tokens.text,
        borderColor: theme.tokens.border,
        '--theme-accent': theme.tokens.primary
      }
    },
    blogUrl (account) {
      return blogBaseUrl(account)
    },
    blogHost (account) {
      return blogBaseUrl(account).replace(/^https?:\/\//, '')
    },
    unfollowBlog (account) {
      this.localSubscriptions.removeBlog(account)
      this.$q.notify({
        message: t('blogsPage.unfollowedToast', { account }),
        color: 'grey-8',
        timeout: 2200
      })
    },
    validate () {
      this.error = ''
      if (!this.username) {
        this.error = t('blogsPage.errorEnterUsername')
        return false
      }
      if (!isValidHiveAccountName(this.username)) {
        this.error = t('blogsPage.errorInvalidUsername')
        return false
      }
      if (isReservedBlogLabel(encodeBlogLabel(this.username))) {
        this.error = t('blogsPage.errorReservedUsername')
        return false
      }
      return true
    },
    preview () {
      if (!this.validate()) return
      const url = blogBaseUrl(this.username)
      if (url) window.open(url, '_blank', 'noopener,noreferrer')
    },
    claim () {
      if (!this.validate()) return
      this.$router.push({ path: '/claim', query: { account: this.username } })
    }
  }
}
</script>
