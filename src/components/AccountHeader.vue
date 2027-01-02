<template>
  <div
    v-if="account"
    class="col-12 full-width text-center account-header"
    :class="{ 'account-header--has-cover': hasCover }"
    :style="coverImageStyle"
  >
    <div class="account-header__inner">
      <router-link
        class="account-header__avatar"
        :to="accountLink"
        :aria-label="$t('accountHeader.viewProfileAria', { account: account.name })"
      >
        <q-avatar class="hvr">
          <profile-avatar :account="account" :username="account.name" size="medium" :alt="$t('settings.beneficiaries.avatarAlt', { account: account.name })" />
        </q-avatar>
      </router-link>

      <div class="account-header__body">
        <component :is="headingTag" class="account-header__name q-my-none">{{ displayName }}</component>
        <div v-if="hasCustomName" class="account-header__handle">@{{ account.name }}</div>

        <p v-if="about" class="account-header__bio" dir="auto">{{ about }}</p>

        <ul v-if="locationText || safeWebsite || joinedLabel" class="account-header__meta">
          <li v-if="locationText" :title="$t('accountHeader.locationTitle')">
            <q-icon name="place" aria-hidden="true" />
            <span>{{ locationText }}</span>
          </li>
          <li v-if="safeWebsite" :title="$t('accountHeader.websiteTitle')">
            <a :href="safeWebsite" target="_blank" rel="noopener noreferrer">
              <q-icon name="link" aria-hidden="true" />
              <span>{{ websiteLabel }}</span>
            </a>
          </li>
          <li v-if="joinedLabel" :title="$t('accountHeader.joinedTitle')">
            <q-icon name="calendar_month" aria-hidden="true" />
            <span>{{ $t('accountHeader.joinedLabel', { date: joinedLabel }) }}</span>
          </li>
        </ul>

        <div class="account-header__bar">
          <nav v-if="showFollowCount" class="account-header__stats" :aria-label="$t('accountHeader.followCountsAria')">
            <router-link
              :to="linkFollowing"
              class="account-header__stat"
              :class="{ 'account-header__stat--active': onFollowing }"
              :aria-current="onFollowing ? 'page' : undefined"
            >
              <strong>{{ formatFollowCount('following_count') }}</strong>
              <span>{{ $t('accountHeader.following') }}</span>
            </router-link>
            <router-link
              :to="linkFollowers"
              class="account-header__stat"
              :class="{ 'account-header__stat--active': onFollowers }"
              :aria-current="onFollowers ? 'page' : undefined"
            >
              <strong>{{ formatFollowCount('follower_count') }}</strong>
              <span>{{ $t('accountHeader.followers') }}</span>
            </router-link>
          </nav>

          <div v-if="showRelationship && relationship && !isSelf" class="account-header__relationship">
            <q-btn
              v-if="relationship.follows"
              no-caps
              dense
              outline
              color="primary"
              icon="star"
              :label="$t('accountHeader.following')"
              @click="unfollowUser(account.name)"
            />
            <q-btn
              v-else
              no-caps
              dense
              unelevated
              color="primary"
              icon="person_add"
              :label="$t('accountHeader.follow')"
              @click="followUser(account.name)"
            />
            <q-btn
              v-if="relationship.ignores"
              no-caps
              dense
              outline
              color="negative"
              icon="volume_off"
              :label="$t('accountHeader.ignored')"
              @click="unignoreUser(account.name)"
            />
            <q-btn
              v-else
              no-caps
              dense
              outline
              color="grey-4"
              icon="volume_off"
              :label="$t('accountHeader.ignore')"
              @click="ignoreUser(account.name)"
            />
          </div>
        </div>

        <div v-if="showServices" class="account-header__services">
          <user-services :username="account.name" />
        </div>
      </div>
    </div>

    <q-toolbar
      v-if="showNavBar"
      :dense="$q.screen.lt.md"
      class="account-tabs text-center"
      :class="{ 'account-tabs--overflow': tabsOverflow }"
    >
      <q-tabs
        ref="tabs"
        :dense="$q.screen.lt.md"
        :mobile-arrows="$q.screen.lt.sm === false"
        :outside-arrows="$q.screen.lt.sm === false"
        align="center"
        icons
        no-caps
        inline-label
        class="text-soft full-width"
        :aria-label="$t('accountHeader.sectionsAria')"
      >
        <template v-for="(tab, index) in navTabs" :key="tab.name">
          <span
            v-if="tabColumns && index > 0 && index % tabColumns === 0"
            class="account-tabs__break"
            aria-hidden="true"
          />
          <q-route-tab
            :name="tab.name"
            :label="tab.label"
            :icon="tab.icon"
            :exact="tab.exact"
            :to="tab.to"
          />
        </template>
      </q-tabs>
    </q-toolbar>
  </div>
</template>

<style scoped>
.account-header {
  position: relative;
  padding: 1.4rem 1rem 0.9rem;
  border-bottom: 1px solid color-mix(in srgb, var(--c-text) 6%, transparent);
  background-color: var(--c-surface-1);
  background-image:
    radial-gradient(90% 130% at 50% -20%, color-mix(in srgb, var(--c-primary) 16%, transparent), transparent 62%),
    linear-gradient(180deg, color-mix(in srgb, var(--c-bg-deep) 0%, transparent), color-mix(in srgb, var(--c-bg-deep) 55%, transparent));
  background-position: center, center;
  background-repeat: no-repeat;
  background-size: cover, cover;
  color: var(--c-text);
}

.account-header--has-cover {
  background-color: var(--c-bg-deep);
}

.account-header__inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.55rem;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
}

.account-header__avatar {
  display: inline-block;
  border-radius: 50%;
  transition: transform 0.18s ease;
}

.account-header__avatar:hover {
  transform: translateY(-1px);
}

.account-header__avatar :deep(.q-avatar) {
  width: 92px;
  height: 92px;
  border: 2px solid color-mix(in srgb, var(--c-text) 20%, transparent);
  box-shadow:
    0 0 0 5px color-mix(in srgb, var(--c-primary) 16%, transparent),
    0 10px 26px color-mix(in srgb, var(--c-shadow) 45%, transparent);
}

.account-header--has-cover .account-header__avatar :deep(.q-avatar) {
  border-color: color-mix(in srgb, #fff 36%, transparent);
}

.account-header__body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
  width: 100%;
}

.account-header__name {
  color: var(--c-text-strong);
  font-size: clamp(1.55rem, 3.2vw, 2.15rem);
  line-height: 1.15;
  font-weight: 700;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.account-header--has-cover .account-header__name {
  color: #fff;
  text-shadow: 0 1px 12px color-mix(in srgb, var(--c-shadow) 60%, transparent);
}

.account-header__handle {
  margin-top: -0.1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm, 0.875rem);
  font-weight: 500;
  letter-spacing: 0.01em;
}

.account-header--has-cover .account-header__handle {
  color: color-mix(in srgb, #fff 82%, transparent);
  text-shadow: 0 1px 8px color-mix(in srgb, var(--c-shadow) 55%, transparent);
}

.account-header__bio {
  max-width: 640px;
  margin: 0.15rem auto 0;
  padding: 0 0.5rem;
  color: var(--c-text-muted);
  font-size: 0.95rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.account-header--has-cover .account-header__bio {
  color: color-mix(in srgb, #fff 88%, transparent);
  text-shadow: 0 1px 8px color-mix(in srgb, var(--c-shadow) 55%, transparent);
}

.account-header__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.35rem 0.5rem;
  max-width: 680px;
  margin: 0.15rem 0 0;
  padding: 0;
  list-style: none;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs, 0.75rem);
}

.account-header__meta li {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  max-width: 100%;
  padding: 0.2rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-text) 10%, transparent);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-bg-deep) 38%, transparent);
}

.account-header__meta li span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-header__meta a {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  color: var(--c-link);
  text-decoration: none;
}

.account-header__meta a:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.account-header__meta :deep(.q-icon) {
  font-size: 1.05em;
  opacity: 0.85;
}

.account-header--has-cover .account-header__meta {
  color: color-mix(in srgb, #fff 84%, transparent);
}

.account-header--has-cover .account-header__meta li {
  border-color: color-mix(in srgb, #fff 18%, transparent);
  background: color-mix(in srgb, var(--c-bg-deep) 52%, transparent);
  text-shadow: 0 1px 8px color-mix(in srgb, var(--c-shadow) 50%, transparent);
}

.account-header--has-cover .account-header__meta a {
  color: #fff;
}

.account-header__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.5rem 0.75rem;
  margin-top: 0.3rem;
}

.account-header__stats {
  display: inline-flex;
  align-items: stretch;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--c-text) 10%, transparent);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-bg-deep) 46%, transparent);
}

.account-header--has-cover .account-header__stats {
  border-color: color-mix(in srgb, #fff 16%, transparent);
  background: color-mix(in srgb, var(--c-bg-deep) 58%, transparent);
}

.account-header__stat {
  display: inline-flex;
  align-items: baseline;
  gap: 0.32rem;
  padding: 0.34rem 0.78rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs, 0.75rem);
  text-decoration: none;
  transition: background 0.15s ease, color 0.15s ease;
}

.account-header__stat + .account-header__stat {
  border-left: 1px solid color-mix(in srgb, var(--c-text) 10%, transparent);
}

.account-header--has-cover .account-header__stat + .account-header__stat {
  border-left-color: color-mix(in srgb, #fff 14%, transparent);
}

.account-header__stat strong {
  color: var(--c-text);
  font-size: 0.92rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.account-header--has-cover .account-header__stat,
.account-header--has-cover .account-header__stat strong {
  color: #fff;
  text-shadow: 0 1px 8px color-mix(in srgb, var(--c-shadow) 45%, transparent);
}

.account-header__stat:hover,
.account-header__stat--active {
  background: color-mix(in srgb, var(--c-primary) 18%, transparent);
  color: var(--c-text);
}

.account-header__stat:hover strong,
.account-header__stat--active strong {
  color: var(--c-text-strong);
}

.account-header--has-cover .account-header__stat:hover,
.account-header--has-cover .account-header__stat--active {
  background: color-mix(in srgb, #fff 18%, transparent);
}

.account-header__relationship {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
}

.account-header__services {
  display: flex;
  justify-content: center;
  width: 100%;
  margin-top: 0.2rem;
}

.account-tabs {
  width: 100%;
  max-width: 1200px;
  min-height: 0;
  margin: 1.05rem auto 0.1rem;
  padding: 0.3rem;
  border: 1px solid color-mix(in srgb, var(--c-text) 10%, transparent);
  border-radius: var(--radius-pill);
  /* The pill owns the horizontal overflow of its scrollable tab strip, but
     does not clip it: Quasar's outside arrows sit over the rounded corners. */
  overflow: visible;
  background: color-mix(in srgb, var(--c-bg-deep) 68%, transparent) !important;
  backdrop-filter: blur(10px);
  box-shadow: 0 1px 0 color-mix(in srgb, #fff 4%, transparent) inset;
}

.account-tabs :deep(.q-tabs) {
  border-radius: inherit;
}

.account-tabs :deep(.q-tab) {
  min-height: 40px;
  padding: 0 0.85rem;
  border-radius: var(--radius-pill);
  color: var(--c-text-subtle);
  transition: background 0.15s ease, color 0.15s ease;
}

.account-tabs :deep(.q-tab:hover) {
  background: color-mix(in srgb, var(--c-text) 7%, transparent);
  color: var(--c-text);
}

.account-tabs :deep(.q-tab--active) {
  background: color-mix(in srgb, var(--c-primary) 24%, transparent);
  color: var(--c-text-strong);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c-primary) 32%, transparent);
}

/* The active pill is the indicator; Quasar's underline would double it. */
.account-tabs :deep(.q-tab__indicator) {
  display: none;
}

.account-tabs :deep(.q-tab__label) {
  font-weight: 500;
}

/* Quasar's arrow elements stay mounted even when the strip fits. Hide them
   until the measurement says there is real overflow. */
.account-tabs:not(.account-tabs--overflow) :deep(.q-tabs__arrow) {
  display: none !important;
}

.account-tabs :deep(.q-tabs__arrow) {
  top: 0;
  bottom: 0;
  min-width: 32px;
  height: auto;
  align-items: center;
  justify-content: center;
  display: flex;
  color: var(--c-text-soft);
  font-size: 24px;
  text-shadow: none;
  opacity: 0.95;
  transition: opacity 0.2s ease;
}

.account-tabs :deep(.q-tabs__arrow--left) {
  background: linear-gradient(to right, var(--c-bg-deep) 55%, transparent);
}

.account-tabs :deep(.q-tabs__arrow--right) {
  background: linear-gradient(to left, var(--c-bg-deep) 55%, transparent);
}

.account-tabs :deep(.q-tabs__arrow:hover:not(.q-tabs__arrow--faded)) {
  color: var(--c-text-strong);
}

.account-tabs :deep(.q-tabs__arrow--faded) {
  opacity: 0;
}

.account-tabs :deep(.q-tabs__content) {
  scrollbar-width: none;
}

.account-tabs__break {
  display: none;
}

@media (max-width: 1259px) {
  .account-tabs {
    border-radius: var(--radius-card);
  }

  .account-tabs :deep(.q-tabs__content) {
    flex-wrap: wrap;
    justify-content: center !important;
    overflow: visible !important;
    /* Quasar would otherwise scroll the strip to reveal the active tab,
       sliding a row sideways out of the pill. */
    scroll-behavior: auto !important;
    row-gap: 0.15rem;
  }

  .account-tabs :deep(.q-tab) {
    flex: 0 0 auto;
    min-width: 0 !important;
    min-height: 36px;
    padding: 0 0.7rem;
  }

  .account-tabs :deep(.q-tab__content) {
    padding: 0;
  }

  .account-tabs :deep(.q-tab__icon) {
    display: none;
  }

  .account-tabs :deep(.q-tab__label) {
    font-size: 12.5px;
    padding-left: 0;
    white-space: nowrap;
  }

  /* A full-width spacer starts a new, balanced row instead of leaving the
     last tab alone on a mostly empty line. */
  .account-tabs__break {
    display: block;
    flex: 0 0 100%;
    height: 0;
  }

  .account-tabs :deep(.q-tabs__arrow) {
    display: none;
  }
}

@media (max-width: 599px) {
  .account-header {
    padding: 0.95rem 0.6rem 0.7rem;
  }

  .account-header__inner {
    gap: 0.45rem;
  }

  .account-header__avatar :deep(.q-avatar) {
    width: 76px;
    height: 76px;
  }

  .account-header__name {
    font-size: 1.5rem;
  }

  .account-header__bio {
    font-size: 0.9rem;
  }

  .account-header__meta li {
    padding: 0.18rem 0.5rem;
  }

  .account-tabs {
    margin-top: 0.8rem;
    padding: 0.24rem;
  }

  .account-tabs :deep(.q-tab) {
    padding: 0 0.55rem;
  }

  .account-tabs :deep(.q-tab__label) {
    font-size: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .account-header__avatar,
  .account-header__stat,
  .account-tabs :deep(.q-tab) {
    transition: none;
  }
}
</style>

<script>
import { defineAsyncComponent } from 'vue'
import { formatDate, formatNumber } from 'src/i18n'
import { stripHtml, safeJsonParse } from 'src/utils/safeHtml'
import { safeExternalUrl } from 'src/utils/safeUrl'
import { followOperation } from 'src/services/followOps'
import { rememberFollowing } from 'src/services/chain/chainData'
import { previewImageUrl } from 'src/utils/postPreview'
import { hasProfileServices } from 'src/utils/profileServices'
import ProfileAvatar from 'components/ProfileAvatar.vue'

export default {
  name: 'accountHeader',
  data () {
    return {
      relationship: null,
      // Balanced narrow-screen rows: tabs wrap after this many items instead
      // of leaving the final tab stranded on its own line.
      tabColumns: 0,
      // Arrows are only mounted once the strip actually overflows. Quasar's
      // own check can leave a faded arrow visible on a one-pixel rounding
      // difference, which looks like a dead control.
      tabsOverflow: false,
      tabsObserver: null
    }
  },
  props: {
    account: {
      required: false
    },
    headingTag: {
      type: String,
      default: 'div'
    },
    showNavBar: {
      type: Boolean,
      required: false,
      default: true
    },
    showRelationship: {
      type: Boolean,
      required: false,
      default: true
    },
    showFollowCount: {
      type: Boolean,
      required: false,
      default: true
    }
  },
  components: {
    ProfileAvatar,
    userServices: defineAsyncComponent(() => import('components/UserServices.vue'))
  },
  methods: {
    observeTabs () {
      const content = this.$refs.tabs?.$el?.querySelector('.q-tabs__content')
      if (!content) return
      this.measureTabs(content)
      if (typeof ResizeObserver === 'undefined') return
      this.tabsObserver = new ResizeObserver(() => this.measureTabs(content))
      this.tabsObserver.observe(content)
      for (const child of content.children) this.tabsObserver.observe(child)
      // Web fonts can change tab widths after the first measurement.
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        document.fonts.ready.then(() => this.measureTabs(content)).catch(() => {})
      }
    },
    measureTabs (content) {
      const overflow = content.scrollWidth - content.clientWidth > 2
      if (this.tabsOverflow !== overflow) this.tabsOverflow = overflow

      const tabs = Array.from(content.querySelectorAll('.q-tab'))
      if (tabs.length === 0) return
      const available = content.clientWidth
      let fit = 0
      let used = 0
      for (const tab of tabs) {
        used += tab.getBoundingClientRect().width
        if (used > available + 1) break
        fit += 1
      }
      let columns = 0
      if (fit > 0 && fit < tabs.length) {
        const rows = Math.ceil(tabs.length / fit)
        columns = Math.ceil(tabs.length / rows)
      }
      if (this.tabColumns !== columns) this.tabColumns = columns
    },
    formatFollowCount (key) {
      const counts = this.followCount
      if (!counts || counts[key] === undefined || counts[key] === null) return '—'
      return formatNumber(Number(counts[key]))
    },
    getRelationshipBetweenAccounts (account1, account2) {
      var method = 'bridge.get_relationship_between_accounts'
      var params = [account1, account2]
      this.$hive.api.callAsync(method, params)
        .then(response => {
          this.relationship = response
        })
        .catch(() => {
          // A failed relationship read must not remove the follow controls.
          if (!this.relationship) this.relationship = { follows: false, ignores: false }
        })
    },
    loadFollowCount () {
      if (!this.showFollowCount || !this.account) return
      Promise.resolve(this.$hiveStore.getFollowCount(this.account.name)).catch(() => {})
    },
    loadRelationship () {
      if (!this.showRelationship || !this.account) return
      if (!this.loggedInUser || this.loggedInUser === this.account.name) return
      if (this.relationship !== null) return
      this.getRelationshipBetweenAccounts(this.loggedInUser, this.account.name)
    },
    syncModeration (mutator) {
      import('src/stores/moderation')
        .then(({ useModerationStore }) => {
          const store = useModerationStore()
          store.setScope(this.loggedInUser || 'guest')
          mutator(store)
        })
        .catch(() => {})
    },
    queueFollow (who, changes) {
      this.$hiveStore.addToQueue(followOperation(this.loggedInUser, who, this.relationship || {}, changes))
    },
    followUser (who) {
      this.queueFollow(who, { blog: true })
      this.relationship = { ...(this.relationship || {}), follows: true }
      rememberFollowing(this.loggedInUser, who, true)
      this.syncModeration(store => store.noteFollowChange(who, true))
    },
    unfollowUser (who) {
      this.queueFollow(who, { blog: false })
      this.relationship = { ...(this.relationship || {}), follows: false }
      rememberFollowing(this.loggedInUser, who, false)
      this.syncModeration(store => store.noteFollowChange(who, false))
    },
    ignoreUser (who) {
      this.queueFollow(who, { ignore: true })
      this.relationship = { ...(this.relationship || {}), ignores: true }
      this.syncModeration(store => store.noteMuteChange(who, true))
    },
    unignoreUser (who) {
      this.queueFollow(who, { ignore: false })
      this.relationship = { ...(this.relationship || {}), ignores: false }
      this.syncModeration(store => store.noteMuteChange(who, false))
    }
  },
  computed: {
    accountLink () {
      return this.account ? '/@' + this.account.name : '#'
    },
    profile () {
      return this.postingJsonMeta?.profile || null
    },
    displayName () {
      const name = this.profile?.name
      return name ? stripHtml(name) : this.account.name
    },
    hasCustomName () {
      return Boolean(this.profile?.name) && this.displayName !== this.account.name
    },
    about () {
      return this.profile?.about ? stripHtml(this.profile.about) : ''
    },
    locationText () {
      return this.profile?.location ? stripHtml(this.profile.location) : ''
    },
    safeWebsite () {
      return this.profile?.website ? safeExternalUrl(this.profile.website) : null
    },
    websiteLabel () {
      if (!this.profile?.website) return ''
      return stripHtml(this.profile.website)
        .replace(/^https?:\/\//, '')
        .replace(/\/$/, '')
    },
    joinedLabel () {
      const created = this.account?.created
      if (!created) return ''
      const date = new Date(created)
      if (Number.isNaN(date.getTime())) return ''
      return formatDate(date, { month: 'long', year: 'numeric' })
    },
    showServices () {
      return hasProfileServices(this.profile)
    },
    navTabs () {
      const name = this.account.name
      const tabs = [
        { name: 'overview', label: this.$t('accountHeader.tabOverview'), icon: 'space_dashboard', to: '/@' + name, exact: true },
        { name: 'posts', label: this.$t('accountHeader.tabPosts'), icon: 'library_books', to: '/@' + name + '/posts' },
        { name: 'blog', label: this.$t('accountHeader.tabBlog'), icon: 'menu_book', to: '/@' + name + '/blog' },
        { name: 'feed', label: this.$t('accountHeader.tabFeed'), icon: 'rss_feed', to: '/@' + name + '/feed' },
        { name: 'replies', label: this.$t('accountHeader.tabReplies'), icon: 'comment', to: '/@' + name + '/replies' },
        { name: 'comments', label: this.$t('accountHeader.tabComments'), icon: 'message', to: '/@' + name + '/comments' },
        { name: 'communities', label: this.$t('accountHeader.tabCommunities'), icon: 'forum', to: '/@' + name + '/communities' },
        { name: 'wallet', label: this.$t('accountHeader.tabWallet'), icon: 'account_balance', to: '/@' + name + '/wallet' },
        { name: 'upvotes', label: this.$t('accountHeader.tabUpvotes'), icon: 'thumb_up_alt', to: '/@' + name + '/upvotes' },
        { name: 'downvotes', label: this.$t('accountHeader.tabDownvotes'), icon: 'thumb_down_alt', to: '/@' + name + '/downvotes' }
      ]
      return tabs
    },
    coverImage () {
      const defaultCover = ''
      if (!this.account?.posting_json_metadata) return defaultCover
      const meta = safeJsonParse(this.account.posting_json_metadata)
      if (!meta?.profile?.cover_image) return defaultCover
      return previewImageUrl(meta.profile.cover_image, 1280)
    },
    coverImageStyle () {
      if (!this.coverImage) return null
      return {
        'background-image': 'linear-gradient(rgba(6, 10, 14, 0.2) 0%, rgba(6, 10, 14, 0.32) 40%, rgba(8, 12, 16, 0.86) 100%), url(' + this.coverImage + ')',
        'background-position': 'center, center',
        'background-repeat': 'no-repeat',
        'background-size': 'cover, cover',
        'background-clip': 'border-box, border-box',
        'background-color': '#0b1014',
        'background-attachment': 'scroll, scroll'
      }
    },
    hasCover () {
      return Boolean(this.coverImageStyle)
    },
    postingJsonMeta () {
      if (!this.account?.posting_json_metadata) return null
      return safeJsonParse(this.account.posting_json_metadata)
    },
    loggedInUser: {
      get () { return this.$hiveStore.user.username || null }
    },
    isSelf () {
      return Boolean(this.loggedInUser && this.account && this.loggedInUser === this.account.name)
    },
    onFollowing () {
      return this.$route.name === 'following'
    },
    onFollowers () {
      return this.$route.name === 'followers'
    },
    followCount: {
      get () { return this.account ? (this.$hiveStore.followCounts[this.account.name] || null) : null }
    },
    linkFollowers: { get () { return this.account ? '/@' + this.account.name + '/followers' : '#' } },
    linkFollowing: { get () { return this.account ? '/@' + this.account.name + '/following' : '#' } }
  },
  watch: {
    'account.name' () {
      this.relationship = null
      this.loadFollowCount()
      this.loadRelationship()
    },
    loggedInUser () {
      this.relationship = null
      this.loadRelationship()
    }
  },
  mounted () {
    this.$nextTick(this.observeTabs)
    if (!this.account) return
    this.loadFollowCount()
    this.loadRelationship()
  },
  beforeUnmount () {
    if (this.tabsObserver) {
      this.tabsObserver.disconnect()
      this.tabsObserver = null
    }
  }
}
</script>
