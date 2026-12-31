<template>
  <q-page class="browse-page">
    <component :is="skinShell" :account="account" :author="account && account.name" :context="'blog'" :enabled="isAccount">
    <account-header
      v-if="isAccount && account !== undefined"
      :account="account"
    />
    <community-header
      v-else-if="isCommunity"
      :account="account"
      :community-name="communityName"
      :section="section"
    >
      <template #posts>
        <browse-container
          :callMethod="callMethod"
          :sortMethod="section"
          :showAccount="showAccount"
          :showTag="showTag"
          :showToolbar="false"
          moderation-surface="community"
        />
      </template>
    </community-header>

    <div v-if="!isCommunity" class="browse-wrap">
      <header class="browse-head">
        <div class="browse-head__text">
          <h1 v-if="isGlobal" id="browse-page-title" class="browse-head__title">{{ heading }}</h1>
          <h2 v-else id="browse-page-title" class="browse-head__title">{{ heading }}</h2>
          <p class="browse-head__subtitle">{{ subtitle }}</p>
        </div>

        <div v-if="isGlobal && tag" class="browse-head__tag">
          <q-chip dense square class="browse-head__tag-chip" color="primary" icon="tag">#{{ tag }}</q-chip>
          <q-btn flat dense no-caps color="primary" icon="close" label="Clear tag" :to="clearTagLink" />
          <q-btn
            flat
            dense
            no-caps
            :color="tagIgnored ? 'positive' : 'primary'"
            :icon="tagIgnored ? 'visibility' : 'visibility_off'"
            :label="tagIgnored ? 'Unignore tag' : 'Ignore tag'"
            @click="toggleTagFilter"
          />
          <local-follow-button type="tag" :value="tag" compact />
          <q-btn
            flat
            dense
            round
            icon="rss_feed"
            :href="tagFeedUrl()"
            target="_blank"
            rel="noopener"
            :aria-label="'Open RSS feed for #' + tag"
            title="RSS feed"
          />
        </div>
      </header>

      <nav v-if="isGlobal" class="browse-sort-nav" aria-label="Post sort">
        <router-link
          v-for="option in sortOptions"
          :key="option.route"
          :to="sortLink(option)"
          class="browse-sort-link"
          :class="{ 'browse-sort-link--active': option.route === section }"
        >
          <q-icon :name="option.icon" size="16px" aria-hidden="true" />
          {{ option.label }}
        </router-link>
      </nav>

      <h2 v-if="isGlobal" id="browse-feed-heading" class="sr-only">{{ heading }} feed</h2>
      <section class="browse-feed" :aria-labelledby="isGlobal ? 'browse-feed-heading' : 'browse-page-title'">
        <browse-container
          :callMethod="callMethod"
          :sortMethod="section"
          :showAccount="showAccount"
          :showTag="showTag"
          :showToolbar="false"
          :moderation-surface="isCommunity ? 'community' : 'feed'"
        />
      </section>
    </div>
    </component>
  </q-page>
</template>

<style scoped>
.browse-page {
  min-width: 0;
}

.browse-wrap {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.browse-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.browse-head__title {
  margin: 0;
  font-size: clamp(1.35rem, 2.4vw, 1.8rem);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.01em;
}

.browse-head__subtitle {
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.browse-head__tag {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.browse-head__tag-chip {
  color: var(--c-on-primary);
}

.browse-sort-nav {
  display: flex;
  gap: 0.3rem;
  overflow-x: auto;
  padding-bottom: 0.35rem;
  margin-bottom: var(--space-3);
  scrollbar-width: thin;
}

.browse-sort-link {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex: none;
  padding: 0.32rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  text-decoration: none;
  white-space: nowrap;
}

.browse-sort-link:hover {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  color: var(--c-text);
}

.browse-sort-link--active {
  border-color: color-mix(in srgb, var(--c-link) 45%, transparent);
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-link-hover);
}

@media (max-width: 599px) {
  .browse-wrap {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }
}
</style>

<script>
import { defineAsyncComponent, defineComponent, h } from 'vue'
import { QSkeleton } from 'quasar'
import browseContainer from 'components/BrowseContainer.vue'
import accountHeader from 'components/AccountHeader.vue'
import LocalFollowButton from 'components/feed/LocalFollowButton.vue'
import moderation from 'src/mixins/moderation'
import { isTagIgnored } from 'src/services/tagFilters'
import { accountFeedPath, communityFeedPath, tagFeedPath } from 'src/services/feed/feedUrls'
import { setPageMeta } from 'src/utils/pageMeta'

const NoSkin = {
  name: 'NoSkin',
  props: {
    account: { type: Object, default: null },
    author: { type: String, default: '' },
    context: { type: String, default: '' },
    enabled: { type: Boolean, default: false }
  },
  render () {
    return this.$slots.default?.({ theme: null, calm: false, visible: false })
  }
}

const ProfileSkin = defineAsyncComponent({
  loader: () => import('components/theme/ProfileSkin.vue'),
  loadingComponent: NoSkin,
  delay: 0
})

const CommunityHeaderLoading = defineComponent({
  name: 'CommunityHeaderLoading',
  props: {
    account: { type: Object, default: null },
    communityName: { type: String, default: '' },
    section: { type: String, default: 'trending' }
  },
  render () {
    return h('div', { class: 'community-page community-page--loading' }, [
      h('div', { class: 'community-shell' }, [
        h('section', {
          class: 'browse-community-skeleton__hero',
          'aria-busy': 'true',
          'aria-label': 'Loading community'
        }, [
          h('div', { class: 'browse-community-skeleton__hero-inner' }, [
            h(QSkeleton, { class: 'browse-community-skeleton__avatar', type: 'circle', size: '72px' }),
            h('div', { class: 'browse-community-skeleton__hero-body' }, [
              h(QSkeleton, { type: 'text', width: '90px', height: '12px' }),
              h(QSkeleton, { type: 'text', width: '45%', height: '30px' }),
              h(QSkeleton, { type: 'text', width: '55%', height: '14px' }),
              h(QSkeleton, { type: 'text', width: '80%', height: '14px' })
            ])
          ])
        ]),
        h('div', { class: 'browse-community-skeleton__tabs' }, [
          h(QSkeleton, { type: 'button', width: '280px', height: '34px' })
        ]),
        h('div', {
          class: 'browse-community-skeleton__feed',
          role: 'status',
          'aria-label': 'Loading posts'
        }, [1, 2, 3, 4].map(index => h('div', {
          key: index,
          class: 'browse-community-skeleton__card'
        }, [
          h(QSkeleton, { height: '150px', square: true }),
          h(QSkeleton, { type: 'text', width: '45%' }),
          h(QSkeleton, { type: 'text', width: '90%' }),
          h(QSkeleton, { type: 'text', width: '70%' })
        ]))),
        h('div', { class: 'community-posts-standalone' },
          this.$slots.posts ? this.$slots.posts() : null)
      ])
    ])
  }
})

const SORT_LABELS = {
  trending: 'Trending',
  created: 'New',
  hot: 'Hot',
  payout: 'Top payout',
  payout_comments: 'Top payout comments',
  muted: 'Muted',
  posts: 'Posts',
  blog: 'Blog',
  feed: 'Feed',
  replies: 'Replies',
  comments: 'Comments'
}

const PROFILE_SUBTITLES = {
  posts: 'Latest posts from @{account}.',
  blog: 'Latest posts @{account} wrote or reblogged.',
  feed: 'Latest posts from accounts @{account} follows.',
  replies: 'Latest replies to @{account} from others.',
  comments: 'Latest comments @{account} has written.'
}

const STANDARD_SORTS = new Set(['trending', 'created', 'hot', 'muted'])

const SORT_OPTIONS = [
  { route: 'trending', label: 'Trending', icon: 'trending_up' },
  { route: 'created', label: 'New', icon: 'schedule' },
  { route: 'hot', label: 'Hot', icon: 'local_fire_department' },
  { route: 'payout', label: 'Top payout', icon: 'payments' },
  { route: 'payout_comments', label: 'Top comments', icon: 'forum' },
  { route: 'muted', label: 'Muted', icon: 'volume_off' }
]

export default {
  name: 'browsePage',
  mixins: [moderation],
  props: {
    defaultSort: { type: String, default: null }
  },
  components: {
    browseContainer,
    accountHeader,
    LocalFollowButton,
    ProfileSkin,
    NoSkin,
    communityHeader: defineAsyncComponent({
      loader: () => import('components/CommunityHeader.vue'),
      loadingComponent: CommunityHeaderLoading,
      delay: 0
    })
  },
  data () {
    return {
      username: this.$route.params.username || this.$route.params.account,
      sortOptions: SORT_OPTIONS
    }
  },
  computed: {
    globalProps () {
      return this.$hiveStore.globalProps
    },
    account () {
      return this.$hiveStore.accounts[this.username]
    },
    isCommunity () {
      return this.$route.path.startsWith('/c/')
    },
    isAccount () {
      return !this.isCommunity && Boolean(this.$route.params.account)
    },
    isGlobal () {
      return !this.isAccount && !this.isCommunity
    },
    skinShell () {
      return this.isAccount ? 'ProfileSkin' : 'NoSkin'
    },
    accountName () {
      return this.$route.params.account || ''
    },
    communityName () {
      return this.$route.params.username || ''
    },
    communityInfo () {
      return this.isCommunity ? this.$hiveStore.communityInfo[this.communityName] : null
    },
    communityTitle () {
      return (this.communityInfo && this.communityInfo.title) || this.communityName
    },
    section () {
      if (this.isAccount) {
        const name = String(this.$route.name || '')
        return name.startsWith('account-') ? name.slice('account-'.length) : 'posts'
      }
      if (this.isCommunity) return this.$route.params.sortMethod || 'trending'
      return this.$route.params.sortMethod || this.defaultSort || 'created'
    },
    tag () {
      return this.$route.params.tag || ''
    },
    tagIgnored () {
      return isTagIgnored(this.tag, this.moderationIgnoredTags)
    },
    sortLabel () {
      return SORT_LABELS[this.section] || this.section
    },
    heading () {
      if (this.isAccount) return SORT_LABELS[this.section] || 'Posts'
      if (this.isCommunity) return STANDARD_SORTS.has(this.section) ? this.sortLabel + ' posts' : this.sortLabel
      if (this.tag) return this.sortLabel + ' in #' + this.tag
      return STANDARD_SORTS.has(this.section) ? this.sortLabel + ' Hive posts' : this.sortLabel
    },
    subtitle () {
      if (this.isAccount) {
        return (PROFILE_SUBTITLES[this.section] || 'Posts by @{account}.').replace('{account}', this.accountName)
      }
      if (this.isCommunity) return 'Browse ' + this.sortLabel.toLowerCase() + ' posts in ' + this.communityTitle + '.'
      if (this.tag) return 'Posts tagged #' + this.tag + ' across Hive.'
      const subject = STANDARD_SORTS.has(this.section)
        ? this.sortLabel.toLowerCase() + ' posts'
        : this.sortLabel.toLowerCase()
      return 'Discover ' + subject + ' from across the Hive ecosystem.'
    },
    callMethod () {
      return this.isAccount ? 'bridge.get_account_posts' : 'bridge.get_ranked_posts'
    },
    showAccount () {
      return this.isAccount ? this.accountName : undefined
    },
    showTag () {
      if (this.isCommunity) return this.communityName
      if (this.isGlobal && this.tag) return this.tag
      return undefined
    },
    clearTagLink () {
      const path = '/' + (this.section === 'created' ? 'created' : this.section)
      const style = this.$route.query.style
      return style ? { path, query: { style } } : path
    }
  },
  watch: {
    '$route' () {
      this.updatePageMeta()
    },
    communityInfo () {
      this.updatePageMeta()
    }
  },
  methods: {
    toggleTagFilter () {
      if (!this.tag) return
      const ignoring = !this.tagIgnored
      this.moderationToggleIgnoredTag(this.tag)
      this.$q.notify({
        message: ignoring
          ? 'Posts tagged #' + this.tag + ' will be hidden from feeds.'
          : 'Posts tagged #' + this.tag + ' are shown in feeds again.',
        color: 'primary',
        timeout: 2400
      })
    },
    sortLink (option) {
      const path = '/' + option.route + (this.tag ? '/' + this.tag : '')
      const style = this.$route.query.style
      return style ? { path, query: { style } } : path
    },
    tagFeedUrl () {
      return tagFeedPath(this.tag)
    },
    updatePageMeta () {
      const section = this.section
      const label = (SORT_LABELS[section] || 'Posts').toLowerCase()

      let title
      let description
      const tagLabel = this.isGlobal && this.tag ? '#' + this.tag : null

      if (this.isAccount) {
        title = '@' + this.accountName + "'s Hive " + label
        description = 'Browse @' + this.accountName + "'s " + label + ' on the Hive blockchain at banksia.io.'
      } else if (this.isCommunity) {
        title = this.communityTitle + ' — ' + this.sortLabel + ' Hive posts'
        description = 'Browse ' + label + ' posts in the ' + this.communityTitle + ' Hive community at banksia.io.'
      } else {
        title = tagLabel ? this.sortLabel + ' Hive posts in ' + tagLabel : this.sortLabel + ' Hive posts'
        description = tagLabel
          ? 'Browse ' + label + ' Hive posts tagged ' + tagLabel + ' on banksia.io.'
          : 'Browse ' + label + ' posts on the Hive blockchain: trending, new, hot and community content.'
      }

      // Account-scoped activity feeds are thin filtered views of the account
      // page. The nginx metadata location sends noindex for the same URLs;
      // keep client-side navigation in agreement.
      const rss = this.isAccount
        ? accountFeedPath(this.accountName)
        : this.isCommunity
          ? communityFeedPath(this.communityName)
          : tagLabel
            ? tagFeedPath(this.tag)
            : ''
      const jsonFeed = this.isAccount
        ? accountFeedPath(this.accountName, 'json')
        : this.isCommunity
          ? communityFeedPath(this.communityName, 'json')
          : tagLabel
            ? tagFeedPath(this.tag, 'json')
            : ''
      setPageMeta({
        title,
        description,
        url: this.$route.path,
        noindex: this.isAccount,
        rss,
        rssTitle: rss ? title : '',
        jsonFeed,
        jsonFeedTitle: jsonFeed ? title : ''
      })
    }
  },
  mounted () {
    if (this.globalProps && this.globalProps.empty) this.$hiveStore.getGlobalProps()
    if (this.username && this.account === undefined) this.$hiveStore.getAccount(this.username)
    if (this.isCommunity && this.communityName && this.communityInfo === undefined) {
      this.$hiveStore.getCommunityInfo(this.communityName)
    }
    this.updatePageMeta()
  }
}
</script>

<style>
.browse-community-skeleton__hero {
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.browse-community-skeleton__hero-inner {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-4);
}

.browse-community-skeleton__avatar {
  flex: none;
}

.browse-community-skeleton__hero-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.browse-community-skeleton__tabs {
  margin-top: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.browse-community-skeleton__feed {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-4);
}

.browse-community-skeleton__card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  overflow: hidden;
  padding-bottom: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}
</style>
