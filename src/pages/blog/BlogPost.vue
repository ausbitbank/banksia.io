<template>
  <article v-if="post" class="blog-post" :class="'blog-post--' + blog.width">
    <div class="blog-progress" aria-hidden="true">
      <span :style="{ width: progress + '%' }"></span>
    </div>

    <header class="blog-post__head">
      <p class="blog-post__kicker">
        <router-link to="/">← {{ blogTitle }}</router-link>
      </p>

      <h1 class="blog-post__title" :lang="contentLanguage || null" dir="auto">{{ title }}</h1>

      <div class="blog-post__byline">
        <img :src="authorAvatar" alt="" class="blog-post__avatar" width="40" height="40" />
        <div class="blog-post__byline-text">
          <a :href="apexAuthorUrl" class="blog-post__author">@{{ post.author }}</a>
          <span class="blog-post__meta">
            <time :datetime="post.created">{{ dateLabel }}</time>
            <template v-if="showReadingTime">
              <span aria-hidden="true"> · </span>
              {{ $t('blogPost.minRead', { count: readingMinutes }) }}
            </template>
          </span>
        </div>
      </div>

      <blog-image
        v-if="showCover"
        :src="cover"
        alt=""
        class="blog-post__cover"
        :resize-width="1200"
        :resize-widths="[480, 800, 1200, 1600]"
        sizes="(max-width: 720px) 100vw, 720px"
        priority
      />
    </header>

    <div class="postbody blog-post__body" :style="readerBodyStyle" :lang="contentLanguage || null" :dir="contentDirection">
      <render :input="displayBody" prioritize resize-direct-images />
      <VaultTieredSections
        v-if="vaultMetadata && Array.isArray(vaultMetadata.sections)"
        :metadata="vaultMetadata"
        :sections="vaultSections"
        :state="vaultState"
        :plan="vaultPlan"
        :plans="vaultPlans"
        :blog="blogAccountName"
        :reader-account="readerAccount"
        :apex-url="vaultApexUrl"
        :owner="isPostOwner"
        :permlink="post ? post.permlink : ''"
        @subscribe="onVaultSubscribe"
        @use-device="onVaultUseDevice"
        @restore="onVaultRestore"
        @retry="onVaultRetry"
        @unlock-reader="onVaultUnlockReader"
      />
      <VaultLockedSection
        v-else-if="vaultMetadata"
        :metadata="vaultMetadata"
        :plaintext="vaultPlaintext"
        :state="vaultState"
        :plan="vaultPlan"
        :plans="vaultPlans"
        :blog="blogAccountName"
        :reader-account="readerAccount"
        :apex-url="vaultApexUrl"
        :owner="isPostOwner"
        :permlink="post ? post.permlink : ''"
        @subscribe="onVaultSubscribe"
        @use-device="onVaultUseDevice"
        @restore="onVaultRestore"
        @retry="onVaultRetry"
        @unlock-reader="onVaultUnlockReader"
      />
    </div>

    <!-- The poll closes the article: readers finish the post, then vote. -->
    <PollCard v-if="isPoll" :post="post" :metadata="postMeta" anchor-id="post-poll" />

    <footer class="blog-post__foot">
      <nav v-if="neighbors.previous || neighbors.next" class="blog-post__neighbors" :aria-label="$t('blogPost.postNavAria')">
        <router-link
          v-if="neighbors.previous"
          :to="postPathFor(neighbors.previous)"
          class="blog-post__neighbor"
        >
          <span class="blog-post__neighbor-label">{{ $t('blogPost.newerPost') }}</span>
          <span class="blog-post__neighbor-title">{{ postTitleOf(neighbors.previous) }}</span>
        </router-link>
        <router-link
          v-if="neighbors.next"
          :to="postPathFor(neighbors.next)"
          class="blog-post__neighbor blog-post__neighbor--next"
        >
          <span class="blog-post__neighbor-label">{{ $t('blogPost.olderPost') }}</span>
          <span class="blog-post__neighbor-title">{{ postTitleOf(neighbors.next) }}</span>
        </router-link>
      </nav>

      <ul v-if="showTags && tags.length" class="blog-post__tags" :aria-label="$t('blogPost.tagsAria')">
        <li v-for="tag in tags" :key="tag">#{{ tag }}</li>
      </ul>

      <div class="blog-post__actions">
        <a :href="apexPostUrl" class="blog-post__action blog-post__action--primary">{{ $t('blogPost.readOnBanksia') }}</a>
        <a :href="apexTipUrl" class="blog-post__action">{{ $t('blogPost.tipWithLightning') }}</a>
        <a :href="apexPostUrl + '#comments'" class="blog-post__action">{{ $t('blogPost.commentOnHive') }}</a>
        <button type="button" class="blog-post__action blog-post__action--button" @click="sharePost">
          {{ $t('blogPost.share') }}
        </button>
        <reader-tools
          class="blog-post__action blog-post__action--button"
          :post-key="postKey"
          :text="speechText"
          :language="contentLanguage"
        />
      </div>
      <p v-if="shareMessage" class="blog-post__share-status" role="status">{{ shareMessage }}</p>

      <p v-if="showPayout && payout" class="blog-post__payout">{{ $t('blogPost.payoutLabel', { payout }) }}</p>

      <section v-if="relatedPosts.length" class="blog-post__related" aria-labelledby="blog-post-related-title">
        <h2 id="blog-post-related-title" class="blog-post__related-title">{{ $t('blogPost.relatedPosts') }}</h2>
        <ul class="blog-post__related-list">
          <li v-for="item in relatedPosts" :key="postKeyFor(item)" class="blog-post__related-item">
            <router-link :to="postPathFor(item)" class="blog-post__related-link">
              {{ postTitleOf(item) }}
            </router-link>
            <p v-if="postExcerptOf(item)" class="blog-post__related-excerpt">{{ postExcerptOf(item) }}</p>
          </li>
        </ul>
      </section>
    </footer>
  </article>

  <div v-else-if="loading" class="blog-post-state" role="status" aria-busy="true">
    <div class="blog-post-state__line blog-post-state__line--title"></div>
    <div class="blog-post-state__line"></div>
    <div class="blog-post-state__line blog-post-state__line--short"></div>
  </div>

  <div v-else class="blog-post-state" role="alert">
    <h1 class="blog-post-state__title">{{ $t('blogPost.postNotFound') }}</h1>
    <p>{{ $t('blogPost.notFoundBody', { account: accountName }) }}</p>
    <div class="blog-post-state__actions">
      <router-link to="/" class="blog-post-state__link">{{ $t('blogPost.backToBlog') }}</router-link>
      <a :href="blog.apexUrl + '/search'" class="blog-post-state__link">{{ $t('blogPost.searchBanksia') }}</a>
    </div>
  </div>
</template>

<style scoped>
.blog-post {
  max-width: 780px;
  margin: 0 auto;
}

.blog-post--narrow { max-width: 680px; }
.blog-post--comfortable { max-width: 780px; }
.blog-post--wide { max-width: 920px; }

.blog-progress {
  position: fixed;
  inset: 0 0 auto;
  z-index: 1000;
  height: 3px;
  background: transparent;
  pointer-events: none;
}

.blog-progress span {
  display: block;
  height: 100%;
  background: var(--c-primary);
  transition: width 80ms linear;
}

@media (prefers-reduced-motion: reduce) {
  .blog-progress span { transition: none; }
}

.blog-post__head {
  margin-bottom: 1.75rem;
}

.blog-post__kicker {
  margin: 0 0 0.9rem;
  font-size: var(--fs-xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.blog-post__kicker a {
  color: var(--c-text-muted);
  text-decoration: none;
}

.blog-post__kicker a:hover {
  color: var(--c-link);
}

.blog-post__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.75rem, 4.4vw, 2.7rem);
  line-height: 1.12;
  letter-spacing: -0.01em;
}

.blog-post__byline {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  margin-top: 1.1rem;
}

.blog-post__avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
}

.blog-post__byline-text {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}

.blog-post__author {
  color: var(--c-text);
  text-decoration: none;
  font-weight: 600;
  font-size: var(--fs-sm);
}

.blog-post__meta {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.blog-post__cover {
  display: block;
  width: 100%;
  max-height: 460px;
  object-fit: cover;
  margin-top: 1.5rem;
  border-radius: var(--skin-radius-card, 12px);
  border: 1px solid var(--c-border);
}

.blog-post__body {
  max-width: var(--reader-measure, 100%);
  margin-right: auto;
  margin-left: auto;
  font-size: var(--reader-font-size, var(--fs-base));
  line-height: var(--reader-line-height, 1.78);
  color: var(--c-text);
}

.blog-post__body :deep(p) {
  margin: 0 0 1.2em;
}

.blog-post__body :deep(h2),
.blog-post__body :deep(h3),
.blog-post__body :deep(h4) {
  font-family: var(--font-display);
  line-height: 1.25;
  margin: 1.8em 0 0.6em;
}

.blog-post__body :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: calc(var(--skin-radius-card, 12px) - 2px);
}

.blog-post__body :deep(a:not(.banksia-locked__button)) {
  color: var(--c-link);
}

.blog-post__body :deep(blockquote) {
  margin: 1.4em 0;
  padding: 0.2em 0 0.2em 1.1em;
  border-left: 3px solid var(--c-border-strong);
  color: var(--c-text-soft);
}

.blog-post__body :deep(pre) {
  overflow-x: auto;
  padding: 1rem;
  border: 1px solid var(--c-code-border);
  border-radius: 10px;
  background: var(--c-code-bg);
  color: var(--c-code-text);
  font-family: var(--font-mono);
  font-size: var(--fs-sm);
}

.blog-post__body :deep(code) {
  font-family: var(--font-mono);
}

.blog-post__body :deep(table) {
  display: block;
  max-width: 100%;
  overflow-x: auto;
  border-collapse: collapse;
  margin: 1.2em 0;
}

.blog-post__body :deep(th),
.blog-post__body :deep(td) {
  border: 1px solid var(--c-border);
  padding: 0.45rem 0.6rem;
}

.blog-post__body :deep(iframe) {
  max-width: 100%;
  border: 0;
  border-radius: 10px;
}

.blog-post__body :deep(sup) {
  font-size: 0.72em;
  line-height: 0;
}

.blog-post__body :deep(.footnotes) {
  margin-top: 2.2rem;
  padding-top: 1rem;
  border-top: 1px solid var(--c-border);
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.blog-post__body :deep(.footnotes ol) {
  padding-left: 1.2rem;
}

.blog-post__body :deep(mark) {
  padding: 0 0.15em;
  border-radius: 3px;
  background: color-mix(in srgb, var(--c-warning) 28%, transparent);
  color: inherit;
}

.blog-post__foot {
  margin-top: 2.5rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--c-border);
}

.blog-post__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.blog-post__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.blog-post__action {
  display: inline-flex;
  align-items: center;
  padding: 0.45rem 0.85rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  color: var(--c-text);
  text-decoration: none;
  font-size: var(--fs-sm);
}

.blog-post__action:hover {
  border-color: var(--c-primary);
  color: var(--c-link);
}

.blog-post__action--button {
  background: transparent;
  font-family: inherit;
  cursor: pointer;
}

.blog-post__action--primary {
  background: var(--c-primary);
  border-color: var(--c-primary);
  color: var(--c-on-primary);
}

.blog-post__action--primary:hover {
  color: var(--c-on-primary);
  filter: brightness(1.06);
}

.blog-post__payout,
.blog-post__share-status {
  margin: 1rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.blog-post__neighbors {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin-bottom: 1.5rem;
}

.blog-post__neighbor {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--c-border);
  border-radius: calc(var(--skin-radius-card, 12px) - 2px);
  background: var(--c-surface);
  color: var(--c-text);
  text-decoration: none;
}

.blog-post__neighbor:hover {
  border-color: var(--c-primary);
  color: var(--c-link);
}

.blog-post__neighbor--next {
  text-align: right;
}

.blog-post__neighbor-label {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.blog-post__neighbor-title {
  font-size: var(--fs-sm);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.blog-post__related {
  margin-top: 2rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--c-border);
}

.blog-post__related-title {
  margin: 0 0 0.75rem;
  font-family: var(--font-display);
  font-size: var(--fs-base);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--c-text-muted);
}

.blog-post__related-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.blog-post__related-item {
  padding: 0.75rem 0.85rem;
  border: 1px solid var(--c-border);
  border-radius: calc(var(--skin-radius-card, 12px) - 2px);
  background: var(--c-surface);
}

.blog-post__related-link {
  color: var(--c-text);
  font-weight: 600;
  font-size: var(--fs-sm);
  text-decoration: none;
  overflow-wrap: anywhere;
}

.blog-post__related-link:hover {
  color: var(--c-link);
}

.blog-post__related-excerpt {
  margin: 0.35rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.blog-post__actions :deep(.reader-tools__trigger) {
  min-height: 0;
  padding: 0.45rem 0.85rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.blog-post-state {
  max-width: 640px;
  margin: 2rem auto;
  padding: 1.5rem;
  border: 1px solid var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  background: var(--c-surface);
}

.blog-post-state__title {
  margin: 0 0 0.5rem;
  font-family: var(--font-display);
}

.blog-post-state__line {
  height: 14px;
  margin: 0.7rem 0;
  border-radius: 6px;
  background: var(--c-surface-2);
  animation: blog-pulse 1.4s ease-in-out infinite;
}

.blog-post-state__line--title {
  height: 30px;
  width: 66%;
}

.blog-post-state__line--short {
  width: 42%;
}

.blog-post-state__actions {
  display: flex;
  align-items: center;
  gap: 0.75rem 1.25rem;
  flex-wrap: wrap;
  margin-top: 1.5rem;
}

.blog-post-state__link {
  color: var(--c-link);
}

@keyframes blog-pulse {
  0%, 100% { opacity: 0.5; }
  50% { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .blog-post-state__line { animation: none; }
}

@media (max-width: 640px) {
  .blog-post__body {
    font-size: var(--fs-base);
  }
}

@media print {
  .blog-progress,
  .blog-post__actions,
  .blog-post__foot,
  .blog-post__cover {
    display: none !important;
  }

  .blog-post {
    max-width: none;
    margin: 0;
  }

  .blog-post__body {
    font-size: 11pt;
    line-height: 1.6;
  }

  .blog-post__body :deep(a) {
    color: inherit;
    text-decoration: underline;
  }

  .blog-post__body :deep(pre) {
    white-space: pre-wrap;
  }
}
</style>

<script>
import { defineAsyncComponent } from 'vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { t } from 'src/i18n'
import { openLogin } from 'src/utils/openLogin'
import { useBlogStore } from 'src/stores/blog'
import { useHiveStore } from 'src/stores/hive'
import {
  blogPostExcerpt,
  blogPostHasBodyImage,
  blogPostImage,
  blogPostPayout,
  blogPostPathFor,
  blogPostReadingMinutes,
  blogPostTags,
  blogPostTitle,
  formatBlogDate,
  vaultSummary
} from 'src/services/blog/blogPosts'
import { blogPostMetadata } from 'src/services/blog/blogPostPolicy'
import { blogPostNeighbors, relatedBlogPosts } from 'src/services/blog/blogDiscovery'
import { readerPrefs, readerStyle as buildReaderStyle } from 'src/services/readerPrefs'
import { isPollPost } from 'src/services/polls'
import { markdownToText } from 'src/utils/media'
import Render from 'components/Render.vue'
import ReaderTools from 'components/ReaderTools.vue'
import BlogImage from 'components/blog/BlogImage.vue'
import PollCard from 'components/PollCard.vue'
import { contentLanguage as resolveContentLanguage, languageDirection } from 'src/utils/contentLanguage'

export default {
  name: 'BlogPost',
  components: {
    Render,
    ReaderTools,
    BlogImage,
    PollCard,
    VaultLockedSection: defineAsyncComponent(() => import('components/blog/VaultLockedSection.vue')),
    VaultTieredSections: defineAsyncComponent(() => import('components/blog/VaultTieredSections.vue'))
  },
  data () {
    return {
      post: null,
      loading: true,
      notFound: false,
      requestId: 0,
      vaultMetadata: null,
      vaultPlan: null,
      vaultPlans: [],
      vaultPlanError: '',
      vaultSettings: null,
      publicBody: '',
      vaultStateData: { status: 'locked', message: '' },
      vaultStoreRef: null,
      vaultApexRequired: false,
      shareMessage: '',
      shareTimer: null,
      progress: 0,
      progressHandler: null
    }
  },
  computed: {
    blog () {
      return useBlogStore()
    },
    blogTitle () {
      return this.blog.title
    },
    accountName () {
      return this.blog.accountName
    },
    title () {
      return this.post ? blogPostTitle(this.post) : ''
    },
    postMeta () {
      return blogPostMetadata(this.post)
    },
    isPoll () {
      return isPollPost(this.postMeta)
    },
    cover () {
      return this.post ? blogPostImage(this.post) : ''
    },
    showCover () {
      return Boolean(this.cover && !blogPostHasBodyImage(this.post))
    },
    tags () {
      return this.post ? blogPostTags(this.post, 5) : []
    },
    dateLabel () {
      return this.post ? formatBlogDate(this.post.created) : ''
    },
    readingMinutes () {
      return this.post ? blogPostReadingMinutes(this.post) : 0
    },
    payout () {
      return this.post ? blogPostPayout(this.post) : ''
    },
    showPayout () {
      return Boolean(this.blog.settings && this.blog.settings.showPayout)
    },
    showTags () {
      return this.blog.showTags
    },
    showReadingTime () {
      return this.blog.showReadingTime
    },
    authorAvatar () {
      return this.post ? 'https://images.hive.blog/u/' + this.post.author + '/avatar' : ''
    },
    apexAuthorUrl () {
      return this.post ? 'https://banksia.io/@' + this.post.author : 'https://banksia.io'
    },
    apexPostUrl () {
      return this.post ? 'https://banksia.io/@' + this.post.author + '/' + this.post.permlink : 'https://banksia.io'
    },
    apexTipUrl () {
      return this.post ? 'https://banksia.io/@' + this.post.author + '/tip' : 'https://banksia.io'
    },
    blogAccountName () {
      return this.blog.accountName
    },
    readerAccount () {
      return useHiveStore().user.username || ''
    },
    isPostOwner () {
      const reader = String(this.readerAccount || '').trim().toLowerCase()
      const blog = String(this.blogAccountName || '').trim().toLowerCase()
      return Boolean(reader && blog && reader === blog)
    },
    displayBody () {
      if (this.vaultMetadata) return this.publicBody
      return this.post ? this.post.body : ''
    },
    postKey () {
      if (!this.post) return ''
      return String(this.post.author || '') + '/' + String(this.post.permlink || '')
    },
    speechText () {
      return markdownToText(this.displayBody || '')
    },
    readerBodyStyle () {
      try {
        return buildReaderStyle(readerPrefs || {})
      } catch {
        return {}
      }
    },
    relatedPosts () {
      if (!this.post) return []
      return relatedBlogPosts(this.blog.posts || [], this.post, {
        limit: 3,
        settings: this.blog.settings || {},
        owner: this.blog.accountName || ''
      })
    },
    neighbors () {
      if (!this.post) return { previous: null, next: null, known: false }
      return blogPostNeighbors(this.blog.posts || [], this.post, {
        settings: this.blog.settings || {},
        owner: this.blog.accountName || ''
      })
    },
    contentLanguage () {
      return resolveContentLanguage(this.post)
    },
    contentDirection () {
      return this.contentLanguage ? languageDirection(this.contentLanguage) : 'auto'
    },
    vaultState () {
      if (!this.vaultMetadata || !this.post) return { status: 'locked', message: '' }
      const state = this.vaultStoreRef
        ? this.vaultStoreRef.postState(this.blogAccountName, this.post.permlink)
        : this.vaultStateData
      // A member can still read when the product post is temporarily
      // unavailable; only the subscribe action needs the plan.
      if (state && state.status === 'unlocked' &&
        (state.plaintext || (Array.isArray(state.sections) && state.sections.length))) return state
      if (this.vaultPlanError) {
        return { status: 'error', code: 'no-plan', message: this.vaultPlanError }
      }
      return state || { status: 'locked', message: '' }
    },
    vaultSections () {
      return Array.isArray(this.vaultState.sections) ? this.vaultState.sections : []
    },
    vaultPlaintext () {
      return this.vaultState.plaintext || ''
    },
    vaultApexUrl () {
      if (!this.vaultMetadata || !this.post) return ''
      return this.vaultApexRequired ? this.apexPostUrl : ''
    }
  },
  watch: {
    '$route.params.permlink': 'load',
    '$route.params.author': 'load',
    readerAccount (value, previous) {
      if (value === previous) return
      if (this.vaultStoreRef) {
        this.vaultStoreRef.lockAll()
        this.vaultStateData = { status: 'locked', message: '' }
      }
      // Signing in or switching accounts should reconsider that account's own
      // reader key and grant instead of keeping the previous account's state.
      if (value && this.post && this.vaultMetadata) this.prepareVault(this.post)
    }
  },
  created () {
    this.load()
  },
  mounted () {
    if (typeof window === 'undefined') return
    this.progressHandler = () => this.updateProgress()
    window.addEventListener('scroll', this.progressHandler, { passive: true })
    window.addEventListener('resize', this.progressHandler, { passive: true })
    this.updateProgress()
  },
  beforeUnmount () {
    this.clearShareMessage()
    if (this.progressHandler && typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.progressHandler)
      window.removeEventListener('resize', this.progressHandler)
      this.progressHandler = null
    }
    if (this.post && this.vaultStoreRef) {
      this.vaultStoreRef.lockPost(this.blogAccountName, this.post.permlink)
    }
  },
  methods: {
    updateProgress () {
      if (typeof window === 'undefined' || typeof document === 'undefined') return
      const root = document.documentElement
      const max = root.scrollHeight - window.innerHeight
      this.progress = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0
    },
    clearShareMessage () {
      if (this.shareTimer) {
        clearTimeout(this.shareTimer)
        this.shareTimer = null
      }
    },
    setShareMessage (message) {
      this.clearShareMessage()
      this.shareMessage = message
      this.shareTimer = setTimeout(() => {
        this.shareTimer = null
        this.shareMessage = ''
      }, 4000)
    },
    postKeyFor (item) {
      if (!item) return ''
      return String(item.author || '').toLowerCase() + '/' + String(item.permlink || '').toLowerCase()
    },
    postPathFor (item) {
      return blogPostPathFor(item, this.blog.accountName)
    },
    postTitleOf (item) {
      return blogPostTitle(item)
    },
    postExcerptOf (item) {
      return blogPostExcerpt(item, 130)
    },
    async sharePost () {
      const url = typeof window !== 'undefined' ? window.location.href : ''
      if (!url) return
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: this.title, url })
          this.setShareMessage(t('blogPost.shared'))
          return
        } catch (error) {
          if (error && error.name === 'AbortError') return
        }
      }
      try {
        await navigator.clipboard.writeText(url)
        this.setShareMessage(t('blogPost.linkCopied'))
      } catch {
        this.setShareMessage(url)
      }
    },
    async load () {
      this.clearShareMessage()
      this.shareMessage = ''
      const permlink = String(this.$route.params.permlink || '').trim()
      const author = String(this.$route.params.author || this.blog.accountName || '').trim().toLowerCase()
      const requestId = ++this.requestId
      if (this.post && this.vaultStoreRef) {
        this.vaultStoreRef.lockPost(this.blogAccountName, this.post.permlink)
      }
      this.resetVault()
      this.loading = true
      this.notFound = false
      this.post = null
      if (!permlink) {
        this.loading = false
        this.notFound = true
        this.updateNotFoundMeta()
        return
      }
      const post = await this.blog.loadPost(permlink, { author })
      if (requestId !== this.requestId) return
      this.post = post
      this.notFound = !post
      if (post) {
        await this.prepareVault(post, requestId)
        if (requestId !== this.requestId) return
      }
      this.loading = false
      if (post) this.updateMeta()
      else this.updateNotFoundMeta()
    },
    resetVault () {
      this.vaultMetadata = null
      this.vaultPlan = null
      this.vaultPlans = []
      this.vaultPlanError = ''
      this.vaultSettings = null
      this.publicBody = ''
      this.vaultStateData = { status: 'locked', message: '' }
      this.vaultApexRequired = false
    },
    async prepareVault (post, requestId = this.requestId) {
      const summary = vaultSummary(post && post.json_metadata)
      if (!summary) return

      // The crypto, settings and store modules are a lazy chunk: an ordinary
      // post must not pay for Vault.
      const [
        { parseVaultMetadata, splitVaultBody },
        { fetchPostContent },
        { readVaultSettings, vaultPlanList },
        { deriveVaultPlan },
        { requiresApex, mayAutoUnlock },
        { useVaultStore }
      ] = await Promise.all([
        import('src/services/vault/vaultPayload'),
        import('src/services/chain/chainData'),
        import('src/services/vault/vaultSettings'),
        import('src/services/vault/vaultProduct'),
        import('src/services/vault/vaultUnlock'),
        import('src/stores/vault')
      ])
      if (requestId !== this.requestId) return
      const metadata = parseVaultMetadata(post && post.json_metadata)
      if (!metadata) return

      this.vaultMetadata = metadata
      this.vaultPlanError = ''
      this.publicBody = splitVaultBody(post.body, metadata.mode).publicBody
      this.vaultApexRequired = requiresApex()
      // Show a neutral checking state instead of the join offer while the
      // reader key and grant are resolved. A paying member should never see
      // another "Join for …" button before their own access is checked.
      if (this.readerAccount && !this.isPostOwner && !this.vaultApexRequired) {
        this.vaultStateData = { status: 'checking', message: '' }
      }

      const settings = readVaultSettings(this.blog.account).settings
      this.vaultSettings = settings
      this.vaultPlans = vaultPlanList(settings)
      const ref = metadata.product || settings.product
      if (!ref || typeof ref !== 'string' || !ref.includes('/')) {
        this.vaultPlanError = t('blogPost.planLoadError')
      } else {
        const [productAuthor, productPermlink] = ref.split('/')
        try {
          const productPost = await fetchPostContent(productAuthor, productPermlink)
          if (requestId !== this.requestId) return
          const plan = deriveVaultPlan(productPost, {
            fallback: { executions: settings.executions }
          })
          if (!plan) throw new Error('The membership product is not available.')
          this.vaultPlan = plan
        } catch {
          if (requestId === this.requestId) {
            this.vaultPlanError = t('blogPost.planLoadError')
          }
        }
      }

      // Custom domains are read-only: never hold or use a reader key there.
      if (this.vaultApexRequired) return

      const store = useVaultStore()
      this.vaultStoreRef = store

      // The blog owner holds the content key in their creator vault. Show an
      // owner preview instead of asking them to subscribe to themselves.
      if (this.isPostOwner) {
        const { getCreatorVault } = await import('src/services/vault/vaultSession')
        const vault = getCreatorVault(this.readerAccount)
        if (!vault) {
          this.vaultStateData = {
            status: 'owner-locked',
            message: t('blogPost.ownerLockedMessage')
          }
          return
        }
        await store.unlockAsOwner({
          blog: this.blogAccountName,
          permlink: post.permlink,
          metadata,
          vault
        }).catch(() => {})
        if (requestId !== this.requestId) return
        this.vaultStateData = store.postState(this.blogAccountName, post.permlink)
        return
      }

      let existing
      try {
        existing = await store.readerKey(this.blogAccountName, this.readerAccount)
      } catch {
        existing = null
      }
      if (!existing) {
        this.vaultStateData = { status: 'locked', message: '' }
        return
      }
      if (!mayAutoUnlock({ readerAccount: this.readerAccount, keyAccount: existing.account })) {
        this.vaultStateData = { status: 'locked', message: '' }
        return
      }
      if (requestId !== this.requestId) return

      this.vaultStateData = store.postState(this.blogAccountName, post.permlink)
      await store.unlockPost({
        blog: this.blogAccountName,
        author: post.author,
        permlink: post.permlink,
        metadata,
        settings,
        readerAccount: this.readerAccount
      }).catch(() => {})
      this.vaultStateData = store.postState(this.blogAccountName, post.permlink)
    },
    vaultUnlockArguments () {
      if (!this.post || !this.vaultMetadata) return null
      return {
        blog: this.blogAccountName,
        author: this.post.author,
        permlink: this.post.permlink,
        metadata: this.vaultMetadata,
        settings: this.vaultSettings || {},
        readerAccount: this.readerAccount
      }
    },
    onVaultSubscribe (selectedPlan) {
      const plan = selectedPlan && typeof selectedPlan === 'object' ? selectedPlan : this.vaultPlan
      if (!plan) return
      const product = plan.product ||
        (plan.author && plan.permlink
          ? plan.author + '/' + plan.permlink
          : '')
      if (!product) return
      this.$router.push({
        path: '/subscribe',
        query: { blog: this.blogAccountName, product, redirect: this.$route.fullPath }
      })
    },
    async onVaultUseDevice () {
      if (!this.vaultPlan || !this.readerAccount || this.vaultApexRequired) return
      const args = this.vaultUnlockArguments()
      if (!args) return
      try {
        const [{ useVaultStore }, { requestReaderDevice }, { fetchAccount }] = await Promise.all([
          import('src/stores/vault'),
          import('src/services/vault/vaultDevices'),
          import('src/services/chain/chainData')
        ])
        const store = useVaultStore()
        this.vaultStoreRef = store
        const reader = await store.ensureReaderKey(this.blogAccountName, { account: this.readerAccount })
        if (!reader || !reader.publicKeyB64) throw new Error(t('blogPost.readerKeyError'))
        const result = await requestReaderDevice({
          account: this.readerAccount,
          blog: this.blogAccountName,
          readerKey: reader.publicKeyB64,
          fetchAccount
        })
        if (!result.ok) throw new Error(result.error)
        if (result.changed && result.operation) {
          this.$hiveStore.addToQueue([this.readerAccount, 'posting', result.operation])
          this.$q.notify({
            type: 'info',
            message: t('blogPost.deviceQueued', { blog: this.blogAccountName })
          })
        } else {
          this.$q.notify({ type: 'info', message: t('blogPost.deviceRegistered') })
        }
        await store.unlockPost({ ...args, force: true, poll: true, device: true })
        this.vaultStateData = store.postState(this.blogAccountName, this.post.permlink)
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: error && error.message ? error.message : t('blogPost.deviceAddFailed')
        })
      }
    },
    async onVaultRestore () {
      if (!this.readerAccount) {
        this.$q.notify({ type: 'info', message: t('blogPost.signInToRestore') })
        openLogin()
        return
      }
      const args = this.vaultUnlockArguments()
      if (!args) return
      const { useVaultStore } = await import('src/stores/vault')
      const store = useVaultStore()
      this.vaultStoreRef = store
      await store.restoreAccess(args).catch(() => {})
      this.vaultStateData = store.postState(this.blogAccountName, this.post.permlink)
    },
    async onVaultRetry () {
      const args = this.vaultUnlockArguments()
      if (!args) return
      const { useVaultStore } = await import('src/stores/vault')
      const store = useVaultStore()
      this.vaultStoreRef = store
      await store.unlockPost({ ...args, force: true }).catch(() => {})
      this.vaultStateData = store.postState(this.blogAccountName, this.post.permlink)
    },
    async onVaultUnlockReader () {
      if (!this.readerAccount) {
        this.$q.notify({ type: 'info', message: t('blogPost.signInToUnlock') })
        openLogin()
        return
      }
      if (this.vaultApexRequired) return
      const args = this.vaultUnlockArguments()
      if (!args) return
      const previous = this.vaultStateData
      this.vaultStateData = { ...(previous || {}), status: 'reader-unlocking', message: t('blogPost.waitingPasskey') }
      let store
      try {
        const module = await import('src/stores/vault')
        store = module.useVaultStore()
        this.vaultStoreRef = store
        await store.unlockReaderKeyPasskey(this.blogAccountName, { account: this.readerAccount })
        await store.unlockPost({ ...args, force: true }).catch(() => {})
        this.vaultStateData = store.postState(this.blogAccountName, this.post.permlink)
      } catch (error) {
        const message = error && error.message ? error.message : t('blogPost.unlockFailed')
        this.vaultStateData = { ...(previous || {}), status: 'reader-locked', message }
        this.$q.notify({ type: 'negative', message })
        if (store) this.vaultStoreRef = store
      }
    },
    updateNotFoundMeta () {
      if (typeof window === 'undefined') return
      const site = this.blogTitle || (this.accountName ? '@' + this.accountName : t('blogPost.blogFallback'))
      const blogName = this.accountName ? t('blogPost.blogName', { account: this.accountName }) : t('blogPost.thisBlog')
      setPageMeta({
        title: t('blogPost.notFoundMetaTitle', { site }),
        description: t('blogPost.notFoundMetaDescription', { blog: blogName }),
        url: this.$route.path,
        type: 'website',
        baseUrl: window.location.origin,
        siteName: site,
        // A missing or disallowed post must not leave the previous post's
        // canonical, social card or JSON-LD discoverable.
        noindex: true
      })
    },
    updateMeta () {
      if (!this.post || typeof window === 'undefined') return
      const origin = window.location.origin
      const excerptPost = this.vaultMetadata
        ? { ...this.post, body: this.publicBody }
        : this.post
      const description = blogPostExcerpt(excerptPost, 200)
      const path = blogPostPathFor(this.post, this.blog.accountName)
      const paywallMarkup = this.vaultMetadata
        ? {
            isAccessibleForFree: false,
            hasPart: {
              '@type': 'WebPageElement',
              isAccessibleForFree: false,
              cssSelector: '.banksia-locked'
            }
          }
        : {}
      const language = resolveContentLanguage(this.post)
      setPageMeta({
        title: this.title + ' — ' + this.blogTitle,
        description,
        image: this.cover || this.blog.ogImage || this.authorAvatar,
        url: path,
        type: 'article',
        language: language || null,
        baseUrl: origin,
        siteName: this.blogTitle,
        noindex: !this.blog.claimed,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: this.title,
          description,
          inLanguage: language || undefined,
          ...paywallMarkup,
          image: [this.cover || this.blog.ogImage || this.authorAvatar],
          datePublished: this.post.created || undefined,
          dateModified: this.post.last_update || this.post.created || undefined,
          author: {
            '@type': 'Person',
            name: '@' + this.post.author,
            url: 'https://banksia.io/@' + this.post.author
          },
          publisher: {
            '@type': 'Organization',
            name: 'Banksia',
            url: 'https://banksia.io'
          },
          mainEntityOfPage: { '@type': 'WebPage', '@id': origin + path }
        }
      })
    }
  }
}
</script>
