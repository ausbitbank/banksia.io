<template>
  <div v-if="hasContent" class="profile-shelf">
    <status-line v-if="showStatus && status" :status="status" />

    <div v-if="showExtras" class="profile-shelf__modules">
      <nav v-if="links.length" class="skin-links" :aria-label="$t('profileShelf.linksAria')">
        <a v-for="link in links" :key="link.href" :href="link.href" class="skin-links__item" target="_blank" rel="noopener noreferrer">
          <q-icon :name="link.icon" size="14px" aria-hidden="true" />
          <span>{{ link.label }}</span>
        </a>
      </nav>
      <hive-circle v-if="circle.length" :names="circle" :accounts="circleAccounts" />
      <badge-shelf
        v-if="displayBadges.length"
        :badges="displayBadges"
        :refreshing="badgeRefreshing"
        @refresh="refreshBadges"
      />

      <article v-if="post" class="skin-post" aria-labelledby="skin-post-title">
        <h2 id="skin-post-title" class="skin-shelf__label">{{ postMode === 'pinned' ? $t('profileShelf.pinnedPost') : $t('profileShelf.latestPost') }}</h2>
        <router-link :to="post.link" class="skin-post__link" @click="preview && $event.preventDefault()">
          <img v-if="post.cover" :src="post.cover" alt="" class="skin-post__cover" loading="lazy" />
          <span class="skin-post__body">
            <span class="skin-post__title">{{ post.title }}</span>
            <span v-if="post.excerpt" class="skin-post__excerpt">{{ post.excerpt }}</span>
          </span>
        </router-link>
      </article>
      <article v-if="pinnedPost" class="skin-post" aria-labelledby="skin-pinned-post-title">
        <h2 id="skin-pinned-post-title" class="skin-shelf__label">{{ $t('profileShelf.pinnedPost') }}</h2>
        <router-link :to="pinnedPost.link" class="skin-post__link" @click="preview && $event.preventDefault()">
          <img v-if="pinnedPost.cover" :src="pinnedPost.cover" alt="" class="skin-post__cover" loading="lazy" />
          <span class="skin-post__body">
            <span class="skin-post__title">{{ pinnedPost.title }}</span>
            <span v-if="pinnedPost.excerpt" class="skin-post__excerpt">{{ pinnedPost.excerpt }}</span>
          </span>
        </router-link>
      </article>
    </div>
  </div>
</template>

<style scoped>
.profile-shelf {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.65rem 1rem 0.85rem;
  border-bottom: 1px solid color-mix(in srgb, var(--skin-border, var(--c-border)) 45%, transparent);
  background: color-mix(in srgb, var(--skin-surface, var(--c-surface)) 42%, transparent);
}

.profile-shelf__modules {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
}

.skin-shelf__label {
  margin: 0 0 0.3rem;
  color: var(--skin-muted, var(--c-text-muted));
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-align: center;
  text-transform: uppercase;
}

.skin-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem;
}

.skin-links__item {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.18rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--skin-primary, var(--c-primary)) 28%, var(--skin-border, var(--c-border)));
  border-radius: var(--radius-pill, 999px);
  background: color-mix(in srgb, var(--skin-primary, var(--c-primary)) 7%, transparent);
  color: var(--skin-text, var(--c-text));
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.skin-links__item:hover,
.skin-links__item:focus-visible {
  border-color: var(--skin-primary, var(--c-primary));
  color: var(--skin-primary, var(--c-primary));
  text-decoration: none;
}

.skin-post {
  width: min(100%, 520px);
}

.skin-post__link {
  display: flex;
  align-items: stretch;
  gap: 0.6rem;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--skin-border, var(--c-border)) 70%, transparent);
  border-radius: var(--radius-card);
  background: var(--skin-surface, var(--c-surface));
  color: var(--skin-text, var(--c-text));
  text-decoration: none;
}

.skin-post__link:hover,
.skin-post__link:focus-visible {
  border-color: var(--skin-primary, var(--c-primary));
  text-decoration: none;
}

.skin-post__cover {
  flex: 0 0 96px;
  width: 96px;
  object-fit: cover;
}

.skin-post__body {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
  padding: 0.55rem 0.65rem;
}

.skin-post__title {
  font-size: var(--fs-sm);
  font-weight: 650;
  line-height: 1.3;
}

.skin-post__excerpt {
  overflow: hidden;
  color: var(--skin-muted, var(--c-text-muted));
  font-size: var(--fs-2xs);
  line-height: 1.4;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

@media (max-width: 599px) {
  .profile-shelf {
    padding: 0.55rem 0.5rem 0.75rem;
  }

  .skin-post__cover {
    flex-basis: 72px;
    width: 72px;
  }
}
</style>

<script>
import StatusLine from 'components/theme/StatusLine.vue'
import HiveCircle from 'components/theme/HiveCircle.vue'
import BadgeShelf from 'components/theme/BadgeShelf.vue'
import { t } from 'src/i18n'
import { resolveProfileBadges } from 'src/services/badges'
import { fetchAccountPosts, fetchAccounts } from 'src/services/chain/chainData'
import { postDisplayTitle, postMetadata } from 'src/services/post/posts'
import { stripHtml, safeJsonParse } from 'src/utils/safeHtml'
import { isHttpsImageUrl } from 'src/themes/schema'

function pause () {
  if (typeof window === 'undefined') return Promise.resolve()
  return new Promise(resolve => {
    const idle = window.requestIdleCallback || window.requestAnimationFrame || (callback => setTimeout(callback, 0))
    idle(() => resolve(), { timeout: 900 })
  })
}

function firstImage (post) {
  const metadata = postMetadata(post)
  const images = Array.isArray(metadata.image) ? metadata.image : [metadata.image]
  return images.find(image => isHttpsImageUrl(image)) || ''
}

export default {
  name: 'ProfileShelf',
  components: { StatusLine, HiveCircle, BadgeShelf },
  props: {
    theme: { type: Object, default: null },
    account: { type: Object, default: null },
    preview: { type: Boolean, default: false },
    previewBadges: { type: Array, default: () => [] }
  },
  data () {
    return {
      circleAccounts: [],
      badges: [],
      badgeRefreshing: false,
      badgeLoadedAt: 0,
      post: null,
      pinnedPost: null,
      controller: null
    }
  },
  computed: {
    status () {
      return this.theme?.profile?.status || null
    },
    circle () {
      return Array.isArray(this.theme?.profile?.circle) ? this.theme.profile.circle.slice(0, 6) : []
    },
    links () {
      return Array.isArray(this.theme?.profile?.links) ? this.theme.profile.links.slice(0, 5) : []
    },
    postMode () {
      return ['latest', 'pinned', 'both'].includes(this.theme?.profile?.post) ? this.theme.profile.post : 'none'
    },
    showStatus () {
      return this.preview || this.$appearance.showSkinStatus !== false
    },
    showExtras () {
      return this.preview || this.$appearance.showSkinExtras !== false
    },
    displayBadges () {
      return this.preview ? this.previewBadges : this.badges
    },
    hasContent () {
      if (this.showStatus && this.status) return true
      if (!this.showExtras) return false
      return Boolean(this.links.length || this.circle.length || this.displayBadges.length || this.post || this.pinnedPost)
    },
    author () {
      return this.account?.name || ''
    },
    pinnedPermlink () {
      const profile = this.account?.profile && typeof this.account.profile === 'object'
        ? this.account.profile
        : safeJsonParse(this.account?.posting_json_metadata, {}).profile || {}
      return typeof profile.pinned === 'string' ? profile.pinned : ''
    }
  },
  watch: {
    author () {
      this.load()
    },
    circle () {
      this.loadCircle()
    },
    postMode () {
      this.loadPost()
    },
    'theme.profile.badges' () {
      this.loadBadges()
    }
  },
  mounted () {
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility)
    if (this.preview) {
      this.loadPost()
      return
    }
    this.load()
  },
  beforeUnmount () {
    this.controller?.abort()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility)
  },
  methods: {
    async load () {
      await pause()
      if (this.preview || !this.author) return
      this.controller?.abort()
      this.controller = typeof AbortController !== 'undefined' ? new AbortController() : null
      await Promise.allSettled([this.loadCircle(), this.loadPost(), this.loadBadges()])
    },
    async loadBadges (force = false) {
      if (!force) this.badges = []
      if (this.preview || !this.author || !this.theme) return
      const selected = Array.isArray(this.theme.profile?.badges?.selected) ? this.theme.profile.badges.selected : []
      const showLevel = this.theme.profile?.badges?.showLevel !== false
      if (!selected.length && !showLevel) return
      try {
        const badges = await resolveProfileBadges(this.theme, this.author, {
          force,
          signal: this.controller?.signal
        })
        if (!this.controller?.signal.aborted) {
          this.badges = badges
          this.badgeLoadedAt = Date.now()
        }
      } catch {
        if (!force) this.badges = []
      }
    },
    onVisibility () {
      if (typeof document === 'undefined' || document.visibilityState !== 'visible') return
      if (this.preview || !this.author || !this.theme || this.badgeRefreshing) return
      const selected = Array.isArray(this.theme.profile?.badges?.selected) ? this.theme.profile.badges.selected : []
      const showLevel = this.theme.profile?.badges?.showLevel !== false
      if (!selected.length && !showLevel) return
      // Refresh selected PeakD memberships and HiveBuzz counts after a quiet
      // period. Discovery of new badges stays in the Studio's full scan.
      if (!this.badgeLoadedAt || Date.now() - this.badgeLoadedAt > 15 * 60 * 1000) this.refreshBadges()
    },
    async refreshBadges () {
      if (this.preview || !this.author || !this.theme) return
      this.badgeRefreshing = true
      try {
        await this.loadBadges(true)
      } finally {
        this.badgeRefreshing = false
      }
    },
    async loadCircle () {
      if (!this.circle.length) {
        this.circleAccounts = []
        return
      }
      if (this.preview) return
      try {
        const accounts = await fetchAccounts(this.circle)
        if (!this.controller?.signal.aborted) this.circleAccounts = accounts
      } catch {
        this.circleAccounts = []
      }
    },
    cardFor (post) {
      if (!post) return null
      return {
        link: '/@' + post.author + '/' + post.permlink,
        title: postDisplayTitle(post),
        excerpt: stripHtml(post.body).slice(0, 180),
        cover: firstImage(post)
      }
    },
    async loadPost () {
      this.post = null
      this.pinnedPost = null
      if (this.postMode === 'none') return
      if (this.preview) {
        // The Studio shows a stand-in so the post-card controls have an effect
        // without fetching (or navigating to) a real post mid-edit.
        const latest = {
          link: '/@' + (this.author || 'you'),
          title: t('profileShelf.previewLatestTitle'),
          excerpt: t('profileShelf.previewLatestExcerpt'),
          cover: ''
        }
        const pinned = {
          link: '/@' + (this.author || 'you'),
          title: t('profileShelf.previewPinnedTitle'),
          excerpt: t('profileShelf.previewPinnedExcerpt'),
          cover: ''
        }
        if (this.postMode === 'pinned') this.post = pinned
        else if (this.postMode === 'both') {
          this.post = latest
          this.pinnedPost = pinned
        } else this.post = latest
        return
      }
      if (!this.author) return
      try {
        const limit = this.postMode === 'latest' ? 1 : 20
        const posts = await fetchAccountPosts({ account: this.author, sort: 'blog', limit }, {})
        if (this.controller?.signal.aborted) return
        const rows = Array.isArray(posts) ? posts : []
        if (!rows.length) return
        if (this.postMode === 'pinned') {
          const chosen = this.pinnedPermlink
            ? rows.find(row => row?.permlink === this.pinnedPermlink)
            : rows[0]
          this.post = this.cardFor(chosen)
          return
        }
        this.post = this.cardFor(rows[0])
        if (this.postMode === 'both') {
          const pinned = this.pinnedPermlink
            ? rows.find(row => row?.permlink === this.pinnedPermlink)
            : rows[1]
          if (pinned && pinned.permlink !== rows[0]?.permlink) this.pinnedPost = this.cardFor(pinned)
        }
      } catch {
        this.post = null
        this.pinnedPost = null
      }
    }
  }
}
</script>
