<template>
  <div class="blog-home">
    <section v-if="!blog.claimed" class="blog-claim" aria-label="Claim this blog">
      <div>
        <h2 class="blog-claim__title">This blog is a preview</h2>
        <p class="blog-claim__text">
          @{{ accountName }} has not claimed this address yet. The posts are public Hive content.
          <template v-if="canEdit">Claiming is free and lets you choose a theme, title and pinned posts.</template>
          <template v-else>If this is your account, you can claim the address for free.</template>
        </p>
      </div>
      <a class="blog-claim__button" :href="claimUrl">
        {{ canEdit ? 'Claim this blog' : 'Is this your account?' }}
      </a>
    </section>

    <blog-membership-callout
      v-if="showMembership && !hasHeroBlock"
      :settings="blog.vault"
      :blog="accountName"
      :subscribe-url="subscribeUrl"
      :product-path="membershipProductPath"
    />

    <template v-for="(block, index) in visibleBlocks" :key="blockKey(block, index)">
      <section
        v-if="block.type === 'hero'"
        class="blog-hero"
        :class="{ 'blog-hero--cover': Boolean(cover) && showHero, 'blog-hero--minimal': !showHero }"
      >
        <blog-image
          v-if="showHero && cover"
          :src="cover"
          alt=""
          class="blog-hero__cover"
          aria-hidden="true"
          :style="{ objectPosition: blog.heroFocus }"
          :resize-width="1280"
          :resize-widths="[640, 960, 1280]"
          sizes="100vw"
          priority
        />
        <div class="blog-hero__inner">
          <blog-image
            :src="avatar"
            alt=""
            class="blog-hero__avatar"
            width="88"
            height="88"
            :resize-width="192"
            loading="eager"
          />
          <div class="blog-hero__copy">
            <h1 class="blog-hero__title">{{ title }}</h1>
            <p class="blog-hero__handle">
              <a :href="apexAccountUrl">@{{ accountName }}</a>
              <span aria-hidden="true"> · </span>
              Hive blog
            </p>
            <p v-if="description" class="blog-hero__description">{{ description }}</p>
            <div class="blog-hero__links">
              <router-link to="/about">About</router-link>
              <router-link to="/contact">Contact</router-link>
              <a :href="rssUrl">RSS</a>
              <a v-if="website" :href="website" target="_blank" rel="noopener noreferrer">Website</a>
            </div>
          </div>
        </div>
      </section>

      <section v-else-if="block.type === 'pinned' && pinnedPosts.length" class="blog-section">
        <div class="blog-section__head">
          <h2>{{ block.title || 'Start here' }}</h2>
        </div>
        <div class="blog-grid" :class="{ 'blog-grid--list': block.layout === 'list' }">
          <blog-post-card
            v-for="post in pinnedPosts"
            :key="'pin-' + post.permlink"
            :post="post"
            pinned
            :feature="block.layout !== 'list'"
            :list="block.layout === 'list'"
            :show-tags="blog.showTags"
            :show-reading-time="blog.showReadingTime"
          />
        </div>
      </section>

      <section v-else-if="block.type === 'archive'" class="blog-section">
        <div class="blog-section__head">
          <h2>{{ block.title || (hasPinnedBlock ? 'Archive' : 'Latest posts') }}</h2>
          <div class="blog-section__actions">
            <q-toggle
              v-if="hasMemberPosts"
              v-model="membersOnly"
              dense
              color="primary"
              label="Members only"
            />
            <span v-if="blog.postCount" class="blog-section__count">{{ blog.postCount }} loaded</span>
          </div>
        </div>

        <div v-if="archivePosts.length || hasFilters" class="blog-discovery" role="search" aria-label="Search and filter posts">
          <div class="blog-discovery__controls">
            <label class="blog-discovery__field" for="blog-search">
              <span>Search posts</span>
              <input
                id="blog-search"
                v-model="search"
                class="blog-discovery__input"
                type="search"
                autocomplete="off"
                placeholder="Title, text, tag or author"
              />
            </label>
            <label class="blog-discovery__field" for="blog-tag">
              <span>Tag</span>
              <select id="blog-tag" v-model="activeTag" class="blog-discovery__input">
                <option value="">All tags</option>
                <option v-for="option in tagChoices" :key="option.tag" :value="option.tag">
                  #{{ option.tag }} ({{ option.count }})
                </option>
              </select>
            </label>
            <label class="blog-discovery__field" for="blog-author">
              <span>Contributor</span>
              <select id="blog-author" v-model="activeAuthor" class="blog-discovery__input">
                <option value="">All contributors</option>
                <option v-for="option in authorChoices" :key="option.author" :value="option.author">
                  @{{ option.author }} ({{ option.count }})
                </option>
              </select>
            </label>
            <button
              type="button"
              class="blog-discovery__clear"
              :disabled="!hasFilters"
              @click="clearFilters"
            >
              Clear filters
            </button>
          </div>
          <p class="blog-discovery__summary" role="status">{{ resultsLabel }}</p>
        </div>

        <div role="status" v-if="blog.postsLoading && !blog.posts.length" class="blog-grid" aria-busy="true" aria-label="Loading posts">
          <div v-for="n in 4" :key="n" class="blog-card-skeleton">
            <div class="blog-card-skeleton__media"></div>
            <div class="blog-card-skeleton__line"></div>
            <div class="blog-card-skeleton__line blog-card-skeleton__line--short"></div>
          </div>
        </div>

        <p v-else-if="!visibleArchivePosts.length" class="blog-empty">
          <template v-if="hasFilters">
            No posts match these filters in the loaded archive.
            <template v-if="blog.hasMore"> Older posts are not loaded yet — load more below.</template>
            <button type="button" class="blog-empty__clear" @click="clearFilters">Clear filters</button>
          </template>
          <template v-else>
            No posts yet. When @{{ accountName }} publishes on Hive, it will appear here.
          </template>
        </p>

        <template v-else>
          <div v-if="blockFeaturePost(block)" class="blog-grid">
            <blog-post-card
              :post="blockFeaturePost(block)"
              feature
              :show-tags="blog.showTags"
              :show-reading-time="blog.showReadingTime"
            />
          </div>
          <div class="blog-grid" :class="{ 'blog-grid--list': blockIsList(block) }">
            <blog-post-card
              v-for="post in blockRestPosts(block)"
              :key="post.permlink"
              :post="post"
              :list="blockIsList(block)"
              :show-tags="blog.showTags"
              :show-reading-time="blog.showReadingTime"
            />
          </div>
        </template>

        <div v-if="blog.hasMore" class="blog-more">
          <p class="blog-more__gap">
            Archive paging: {{ archivePosts.length }} posts loaded so far. Search, tag, contributor and related-post matching only cover loaded posts.
          </p>
          <button type="button" class="blog-more__button" :disabled="blog.postsLoading" @click="loadMore">
            {{ blog.postsLoading ? 'Loading…' : 'Load more posts' }}
          </button>
        </div>
        <p v-if="blog.postsError" class="blog-error" role="alert">{{ blog.postsError }}</p>
      </section>

      <section v-else-if="block.type === 'about'" class="blog-section blog-custom-section">
        <div class="blog-section__head">
          <h2>{{ block.title || 'About' }}</h2>
        </div>
        <p class="blog-custom-section__text">
          {{ about || ('@' + accountName + ' has not written a profile description yet.') }}
        </p>
        <router-link to="/about" class="blog-custom-section__link">Read the full about page</router-link>
      </section>

      <section v-else-if="block.type === 'contact'" class="blog-section blog-custom-section">
        <div class="blog-section__head">
          <h2>{{ block.title || 'Contact' }}</h2>
        </div>
        <p class="blog-custom-section__text">
          Find @{{ accountName }} on Hive, or open the contact page for profile and tipping links.
        </p>
        <router-link to="/contact" class="blog-custom-section__link">Open contact</router-link>
      </section>

      <section v-else-if="block.type === 'text'" class="blog-section blog-custom-section">
        <div v-if="block.title" class="blog-section__head">
          <h2>{{ block.title }}</h2>
        </div>
        <div class="blog-custom-section__text" v-html="renderTextBlock(block.body)"></div>
      </section>

      <blog-membership-callout
        v-if="block.type === 'hero' && showMembership"
        :settings="blog.vault"
        :blog="accountName"
        :subscribe-url="subscribeUrl"
        :product-path="membershipProductPath"
      />
    </template>
  </div>
</template>

<style scoped>
.blog-home {
  display: flex;
  flex-direction: column;
  gap: 2.5rem;
}

.blog-hero {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: calc(var(--skin-radius-card, 12px) + 4px);
  background: var(--c-surface);
}

.blog-hero__cover {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.28;
  filter: saturate(0.9);
}

.blog-hero--cover::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, color-mix(in srgb, var(--c-bg) 20%, transparent), var(--c-surface) 92%);
}

.blog-hero--minimal {
  background: var(--c-surface);
}

.blog-grid--list {
  grid-template-columns: minmax(0, 1fr);
}

.blog-hero__inner {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-start;
  gap: 1.25rem;
  padding: 2rem;
}

.blog-hero__avatar {
  width: 88px;
  height: 88px;
  border-radius: 50%;
  object-fit: cover;
  border: 2px solid var(--c-surface);
  box-shadow: var(--c-shadow-card);
  background: var(--c-surface-2);
  flex: none;
}

.blog-hero__copy {
  min-width: 0;
}

.blog-hero__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.7rem, 4vw, 2.6rem);
  line-height: 1.1;
  letter-spacing: -0.01em;
}

.blog-hero__handle {
  margin: 0.4rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.blog-hero__handle a {
  color: var(--c-link);
  text-decoration: none;
}

.blog-hero__description {
  margin: 0.75rem 0 0;
  max-width: 62ch;
  color: var(--c-text-soft);
  font-size: var(--fs-base);
  white-space: pre-line;
}

.blog-hero__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  margin-top: 0.9rem;
  font-size: var(--fs-sm);
}

.blog-hero__links a {
  color: var(--c-link);
  text-decoration: none;
  border-bottom: 1px solid transparent;
}

.blog-hero__links a:hover {
  border-bottom-color: currentColor;
}

.blog-claim {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem 1.5rem;
  flex-wrap: wrap;
  padding: 1rem 1.25rem;
  border: 1px solid var(--c-border);
  border-left: 3px solid var(--c-primary);
  border-radius: var(--skin-radius-card, 12px);
  background: var(--c-surface-2);
}

.blog-claim__title {
  margin: 0 0 0.25rem;
  font-family: var(--font-display);
  font-size: var(--fs-base);
}

.blog-claim__text {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  max-width: 70ch;
}

.blog-claim__button,
.blog-more__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.5rem 0.95rem;
  border-radius: 999px;
  border: 1px solid var(--c-primary);
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-size: var(--fs-sm);
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.blog-claim__button:hover,
.blog-more__button:hover {
  filter: brightness(1.06);
}

.blog-section {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.blog-section__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
  border-bottom: 1px solid var(--c-border);
  padding-bottom: 0.5rem;
}

.blog-section__head h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-md);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--c-text-muted);
}

.blog-section__actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.blog-custom-section__text {
  margin: 0;
  color: var(--c-text-soft);
  line-height: 1.7;
  white-space: pre-line;
}

.blog-custom-section__link {
  color: var(--c-link);
  font-size: var(--fs-sm);
}

.blog-section__count {
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.blog-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 1.25rem;
}

.blog-card-skeleton {
  border: 1px solid var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  overflow: hidden;
  background: var(--c-surface);
  padding-bottom: 1rem;
}

.blog-card-skeleton__media {
  aspect-ratio: 16 / 9;
  background: var(--c-surface-2);
  animation: blog-pulse 1.4s ease-in-out infinite;
}

.blog-card-skeleton__line {
  height: 12px;
  margin: 0.8rem 1rem 0;
  border-radius: 6px;
  background: var(--c-surface-2);
  animation: blog-pulse 1.4s ease-in-out infinite;
}

.blog-card-skeleton__line--short {
  width: 55%;
}

@keyframes blog-pulse {
  0%, 100% { opacity: 0.5; }
  50% { opacity: 1; }
}

.blog-empty,
.blog-error {
  margin: 0;
  padding: 1.25rem;
  border: 1px dashed var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.blog-error {
  border-style: solid;
  border-color: var(--c-negative);
  color: var(--c-negative);
}

.blog-discovery {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.85rem 0.95rem;
  border: 1px solid var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  background: var(--c-surface-2);
}

.blog-discovery__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.65rem 0.8rem;
}

.blog-discovery__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 9rem;
  flex: 1 1 10rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.blog-discovery__input {
  width: 100%;
  padding: 0.4rem 0.55rem;
  border: 1px solid var(--c-border);
  border-radius: 8px;
  background: var(--c-surface);
  color: var(--c-text);
  font: inherit;
}

.blog-discovery__clear,
.blog-empty__clear {
  padding: 0.4rem 0.75rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  background: transparent;
  color: var(--c-link);
  font-family: inherit;
  font-size: var(--fs-sm);
  cursor: pointer;
}

.blog-discovery__clear:disabled {
  opacity: 0.5;
  cursor: default;
}

.blog-discovery__summary {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.blog-empty__clear {
  margin-left: 0.4rem;
}

.blog-more {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
  padding-top: 0.5rem;
}

.blog-more__gap {
  margin: 0;
  max-width: 62ch;
  text-align: center;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.blog-more__button:disabled {
  opacity: 0.6;
  cursor: progress;
}

@media (prefers-reduced-motion: reduce) {
  .blog-card-skeleton__media,
  .blog-card-skeleton__line {
    animation: none;
  }
}

@media (max-width: 640px) {
  .blog-home {
    gap: 1.75rem;
  }

  .blog-hero__inner {
    flex-direction: column;
    padding: 1.25rem;
  }

  .blog-hero__avatar {
    width: 64px;
    height: 64px;
  }

  .blog-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { simpleMarkdownToHtml } from 'src/utils/safeHtml'
import { trustedHtml } from 'src/utils/trustedHtml'
import { useBlogStore } from 'src/stores/blog'
import BlogPostCard from 'src/components/blog/BlogPostCard.vue'
import BlogMembershipCallout from 'src/components/blog/BlogMembershipCallout.vue'
import BlogImage from 'src/components/blog/BlogImage.vue'
import { vaultSummary } from 'src/services/blog/blogPosts'
import {
  discoveryAuthorOptions,
  discoveryTagOptions,
  filterBlogPosts
} from 'src/services/blog/blogDiscovery'

function routeQueryString (value) {
  const item = Array.isArray(value) ? value[0] : value
  return typeof item === 'string' ? item : ''
}

function queriesEqual (left, right) {
  const a = left || {}
  const b = right || {}
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const key of keys) {
    if (routeQueryString(a[key]) !== routeQueryString(b[key])) return false
  }
  return true
}

export default {
  name: 'BlogHome',
  components: { BlogPostCard, BlogMembershipCallout, BlogImage },
  data () {
    return {
      membersOnly: false,
      search: '',
      activeTag: '',
      activeAuthor: '',
      applyingRoute: false,
      writingQuery: false
    }
  },
  computed: {
    blog () {
      return useBlogStore()
    },
    title () {
      return this.blog.title
    },
    accountName () {
      return this.blog.accountName
    },
    avatar () {
      return this.blog.logo
    },
    cover () {
      return this.blog.heroImage
    },
    description () {
      return this.blog.description
    },
    website () {
      return this.blog.website
    },
    rssUrl () {
      return this.blog.rssUrl
    },
    apexAccountUrl () {
      return this.blog.apexAccountUrl
    },
    settingsUrl () {
      return this.blog.settingsUrl
    },
    claimUrl () {
      const base = this.blog.apexUrl + '/claim'
      return this.accountName ? base + '?account=' + this.accountName : base
    },
    canEdit () {
      return this.blog.canEdit
    },
    pinnedPosts () {
      return this.blog.pinnedPosts
    },
    archivePosts () {
      return this.blog.archivePosts
    },
    filterScope () {
      return {
        settings: this.blog.settings || {},
        owner: this.blog.accountName || ''
      }
    },
    tagOptions () {
      return discoveryTagOptions(this.archivePosts, this.filterScope)
    },
    authorOptions () {
      return discoveryAuthorOptions(this.archivePosts, this.filterScope)
    },
    tagChoices () {
      const options = this.tagOptions
      if (!this.activeTag || options.some(option => option.tag === this.activeTag)) return options
      return [...options, { tag: this.activeTag, count: 0 }]
    },
    authorChoices () {
      const options = this.authorOptions
      if (!this.activeAuthor || options.some(option => option.author === this.activeAuthor)) return options
      return [...options, { author: this.activeAuthor, count: 0 }]
    },
    hasFilters () {
      return Boolean(
        String(this.search || '').trim() ||
        this.activeTag ||
        this.activeAuthor ||
        this.membersOnly
      )
    },
    visibleArchivePosts () {
      return filterBlogPosts(this.archivePosts, {
        query: this.search,
        tag: this.activeTag,
        author: this.activeAuthor,
        membersOnly: this.membersOnly,
        settings: this.blog.settings || {},
        owner: this.blog.accountName || ''
      })
    },
    resultsLabel () {
      const total = this.archivePosts.length
      const shown = this.visibleArchivePosts.length
      if (!total) return ''
      let label = shown === total
        ? total + ' loaded ' + (total === 1 ? 'post' : 'posts')
        : 'Showing ' + shown + ' of ' + total + ' loaded posts'
      if (this.blog.hasMore) {
        label += ' · Older posts are not loaded yet; load more to include them.'
      }
      return label
    },
    hasMemberPosts () {
      return this.archivePosts.some(post => Boolean(vaultSummary(post && post.json_metadata)))
    },
    showHero () {
      return this.blog.hero !== 'minimal'
    },
    visibleBlocks () {
      return this.blog.blocks.filter(block => block.visible !== false)
    },
    hasPinnedBlock () {
      return this.visibleBlocks.some(block => block.type === 'pinned') && this.pinnedPosts.length > 0
    },
    hasHeroBlock () {
      return this.visibleBlocks.some(block => block.type === 'hero')
    },
    showMembership () {
      return this.blog.vaultEnabled && Boolean(this.blog.vault && this.blog.vault.price)
    },
    subscribeUrl () {
      return this.blog.vaultSubscribeUrl
    },
    membershipProductPath () {
      return this.blog.vaultShopPath
    }
  },
  watch: {
    'blog.title': 'updateMeta',
    'blog.description': 'updateMeta',
    'blog.claimed': 'updateMeta',
    '$route.query' () {
      this.applyRoute()
    },
    search () {
      if (!this.applyingRoute) this.syncQuery()
    },
    activeTag () {
      if (!this.applyingRoute) this.syncQuery()
    },
    activeAuthor () {
      if (!this.applyingRoute) this.syncQuery()
    }
  },
  created () {
    this.applyRoute()
  },
  mounted () {
    this.updateMeta()
  },
  methods: {
    updateMeta () {
      if (typeof window === 'undefined') return
      const origin = window.location.origin
      const description = this.description || ('Posts by @' + this.accountName + ' on Hive.')
      setPageMeta({
        title: this.title,
        description,
        image: this.blog.ogImage || this.cover || this.avatar,
        url: '/',
        type: 'website',
        baseUrl: origin,
        siteName: this.title,
        noindex: !this.blog.claimed,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'Blog',
          name: this.title,
          description,
          url: origin + '/',
          author: {
            '@type': 'Person',
            name: '@' + this.accountName,
            url: 'https://banksia.io/@' + this.accountName
          }
        }
      })
    },
    loadMore () {
      this.blog.loadMore()
    },
    applyRoute () {
      if (this.writingQuery) return
      const query = this.$route.query || {}
      const search = routeQueryString(query.q)
      const tag = routeQueryString(query.tag).trim().replace(/^#+/, '').toLowerCase()
      const author = routeQueryString(query.author).trim().replace(/^@+/, '').toLowerCase()
      this.applyingRoute = true
      this.search = search
      this.activeTag = tag
      this.activeAuthor = author
      this.applyingRoute = false
    },
    syncQuery () {
      if (!this.$router || this.applyingRoute || this.writingQuery) return
      const query = { ...this.$route.query }
      const set = (key, value) => {
        const clean = String(value || '').trim()
        if (!clean) delete query[key]
        else query[key] = clean
      }
      set('q', this.search)
      set('tag', this.activeTag)
      set('author', this.activeAuthor)
      if (queriesEqual(this.$route.query, query)) return
      this.writingQuery = true
      const done = () => { this.writingQuery = false }
      try {
        const result = this.$router.replace({
          path: this.$route.path,
          query,
          hash: this.$route.hash
        })
        if (result && typeof result.then === 'function') result.then(done, done)
        else done()
      } catch {
        done()
      }
    },
    clearFilters () {
      this.applyingRoute = true
      this.search = ''
      this.activeTag = ''
      this.activeAuthor = ''
      this.membersOnly = false
      this.applyingRoute = false
      this.syncQuery()
    },
    blockKey (block, index) {
      return block.type === 'text' ? 'text-' + index : block.type
    },
    blockLayout (block) {
      return block.layout || this.blog.layout
    },
    blockIsList (block) {
      return this.blockLayout(block) === 'list'
    },
    blockFeaturePost (block) {
      return this.blockLayout(block) === 'magazine' ? (this.visibleArchivePosts[0] || null) : null
    },
    blockRestPosts (block) {
      return this.blockLayout(block) === 'magazine' ? this.visibleArchivePosts.slice(1) : this.visibleArchivePosts
    },
    renderTextBlock (value) {
      return trustedHtml(simpleMarkdownToHtml(value))
    }
  }
}
</script>
