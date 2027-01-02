<template>
  <span class="community-page">
    <div class="community-shell">
      <template v-if="communityInfo">
      <section class="community-hero" :style="coverImageStyle">
        <div class="community-hero__inner">
          <q-avatar class="community-hero__avatar">
            <q-img :src="communityAvatarSrc" alt="Community avatar" />
          </q-avatar>

          <div class="community-hero__body">
            <div class="home-eyebrow">Community</div>
            <h1 class="community-hero__title">{{ communityInfo.title }}</h1>
            <div class="community-hero__meta">
              <span class="community-hero__name">@{{ communityId }}</span>
              <q-badge color="grey-9" text-color="white">{{ typeLabel }}</q-badge>
              <span>{{ memberCountLabel }}</span>
              <q-badge v-if="roleLabel" color="primary" text-color="black">{{ roleLabel }}</q-badge>
            </div>
            <p v-if="communityInfo.about" class="community-hero__about">{{ communityInfo.about }}</p>
            <p v-if="showPostingNote" class="community-hero__note">{{ postingRequirement }}</p>
          </div>

          <div class="community-hero__actions">
            <template v-if="loggedInUser">
              <q-btn
                v-if="userSubscribed === false"
                color="primary"
                rounded
                no-caps
                icon="person_add"
                label="Join community"
                @click="manageCommunity(communityId, 'subscribe')"
              />
              <q-btn
                v-else
                outline
                rounded
                no-caps
                color="white"
                icon="person_remove"
                label="Leave"
                @click="manageCommunity(communityId, 'unsubscribe')"
              />
              <q-btn
                v-if="canPostHere"
                color="primary"
                rounded
                no-caps
                icon="edit_note"
                label="New post"
                :to="{ path: '/compose', query: { community: communityId } }"
              />
              <q-btn
                v-if="canManage"
                outline
                rounded
                no-caps
                color="white"
                icon="shield"
                label="Manage"
                :to="'/c/' + communityId + '/manage'"
              />
            </template>
            <q-btn flat dense round icon="share" aria-label="Share this community" title="Share" @click="shareCommunity" />
          </div>
        </div>
      </section>

      <q-card flat bordered class="community-tabs-card">
        <q-tabs
          v-model="tab"
          dense
          no-caps
          align="left"
          active-color="primary"
          indicator-color="primary"
          class="community-tabs"
        >
          <q-tab name="posts" icon="forum" label="Posts" />
          <q-tab name="about" icon="info" label="About" />
          <q-tab name="subscribers" icon="groups" label="Members" />
          <q-tab name="insights" icon="insights" label="Insights" />
        </q-tabs>
      </q-card>

      <q-tab-panels v-model="tab" animated class="community-panels">
        <q-tab-panel name="posts" class="community-panel">
          <div class="community-posts-head">
            <div>
              <div class="home-eyebrow">Feed</div>
              <h2 class="community-panel__title">Posts</h2>
            </div>
            <div class="community-posts-head__actions">
              <local-follow-button type="community" :value="communityId" compact />
              <q-btn
                flat
                dense
                round
                icon="rss_feed"
                :href="communityFeedUrl()"
                target="_blank"
                rel="noopener"
                :aria-label="'Open RSS feed for ' + communityInfo.title"
                title="RSS feed"
              />
              <nav class="community-sort-nav" aria-label="Community post sort">
                <router-link
                  v-for="option in postSortOptions"
                  :key="option.route"
                  :to="'/c/' + communityId + '/' + option.route"
                  class="community-sort-link"
                  :class="{ 'community-sort-link--active': activeSort === option.route }"
                  :aria-current="activeSort === option.route ? 'page' : undefined"
                >
                  <q-icon :name="option.icon" size="15px" aria-hidden="true" />
                  {{ option.label }}
                </router-link>
              </nav>
            </div>
          </div>
          <slot name="posts" />
        </q-tab-panel>

        <q-tab-panel name="about" class="community-panel">
          <div class="community-about-grid">
            <q-card flat bordered class="community-panel-card community-panel-card--full">
              <q-card-section>
                <div class="home-eyebrow">About</div>
                <h2 class="community-panel__title">{{ communityInfo.title }}</h2>
                <p v-if="communityInfo.about" class="community-panel__copy">{{ communityInfo.about }}</p>
                <div class="community-facts">
                  <div><span>Type</span><strong>{{ typeLabel }}</strong></div>
                  <div><span>Language</span><strong>{{ (communityInfo.lang || 'en').toUpperCase() }}</strong></div>
                  <div><span>Subscribers</span><strong>{{ formatNumber(communityInfo.subscribers) }}</strong></div>
                  <div><span>Created</span><strong>{{ communityInfo.created_at || '—' }}</strong></div>
                </div>
                <p v-if="showPostingNote" class="community-panel__note">{{ postingRequirement }}</p>
              </q-card-section>
            </q-card>

            <q-card v-if="communityDescription" flat bordered class="community-panel-card community-panel-card--wide">
              <q-card-section>
                <div class="home-eyebrow">Description</div>
                <h2 class="community-panel__title">What this community is for</h2>
                <div class="community-rich" dir="auto" v-html="communityDescription" />
              </q-card-section>
            </q-card>

            <q-card v-if="communityRules" flat bordered class="community-panel-card">
              <q-card-section>
                <div class="home-eyebrow">Rules</div>
                <h2 class="community-panel__title">Before you post</h2>
                <div class="community-rich" dir="auto" v-html="communityRules" />
              </q-card-section>
            </q-card>

            <q-card flat bordered class="community-panel-card community-panel-card--full">
              <q-card-section>
                <div class="home-eyebrow">Team</div>
                <h2 class="community-panel__title">Who runs it</h2>
                <p v-if="!team.length" class="community-panel__copy">No team roles are published yet.</p>
                <q-list v-else dense class="community-team">
                  <q-item v-for="member in team" :key="member.account" :to="'/@' + member.account">
                    <q-item-section avatar>
                      <q-avatar size="30px"><q-img :src="getHiveAvatarUrl(member.account)" :alt="'Avatar of @' + member.account" /></q-avatar>
                    </q-item-section>
                    <q-item-section>
                      <q-item-label>@{{ member.account }}</q-item-label>
                      <q-item-label v-if="member.title" caption>{{ member.title }}</q-item-label>
                    </q-item-section>
                    <q-item-section side>
                      <q-badge :color="getRoleColor(member.role)" :text-color="member.role === 'mod' ? 'black' : 'white'">{{ roleLabelFor(member.role) }}</q-badge>
                    </q-item-section>
                  </q-item>
                </q-list>
              </q-card-section>
            </q-card>
          </div>
        </q-tab-panel>

        <q-tab-panel name="subscribers" class="community-panel">
          <q-card flat bordered class="community-panel-card">
            <q-card-section>
              <div class="home-eyebrow">Members</div>
              <h2 class="community-panel__title">Subscribers</h2>
              <p class="community-panel__copy">People who follow this community. Hivemind exposes their role, title and join date.</p>
            </q-card-section>
            <q-card-section>
              <div v-if="loadingSubscribers" class="community-members-state" role="status">
                <q-spinner-dots size="28px" color="primary" />
                <span>Loading members…</span>
              </div>
              <div v-else-if="subscribersError" class="community-members-state community-members-state--error" role="status">
                <q-icon name="cloud_off" size="24px" aria-hidden="true" />
                <span>{{ subscribersError }}</span>
                <q-btn flat dense no-caps color="primary" label="Retry" @click="getCommunitySubscribers({ reset: true })" />
              </div>
              <div v-else-if="!subscribers || !subscribers.length" class="community-members-state">
                <q-icon name="groups" size="24px" aria-hidden="true" />
                <span>No subscribers are published for this community yet.</span>
              </div>
              <q-list v-else separator class="community-members">
                <q-item v-for="subscriber in subscribers" :key="subscriber[0]" :to="'/@' + subscriber[0]">
                  <q-item-section avatar>
                    <q-avatar size="34px"><q-img :src="getHiveAvatarUrl(subscriber[0])" :alt="'Avatar of @' + subscriber[0]" /></q-avatar>
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>@{{ subscriber[0] }}</q-item-label>
                    <q-item-label caption>
                      {{ roleLabelFor(subscriber[1]) }}<template v-if="subscriber[3]"> · joined {{ timeDelta(subscriber[3]) }}</template>
                    </q-item-label>
                  </q-item-section>
                </q-item>
              </q-list>
              <div v-if="subscribersHasMore" class="community-members-more">
                <q-btn outline no-caps color="primary" icon="expand_more" label="Load more members" :loading="loadingMoreSubscribers" @click="getCommunitySubscribers()" />
              </div>
            </q-card-section>
          </q-card>
        </q-tab-panel>

        <q-tab-panel name="insights" class="community-panel">
          <community-insights
            v-if="tab === 'insights'"
            :community-name="communityId"
            :community-info="communityInfo"
          />
        </q-tab-panel>
      </q-tab-panels>
      </template>

      <template v-else>
        <section v-if="communityError" class="community-error-state" role="alert">
          <q-icon name="cloud_off" size="32px" aria-hidden="true" />
          <div class="community-error-state__body">
            <h1 class="community-error-state__title">@{{ communityId }} could not be loaded</h1>
            <p class="community-error-state__text">{{ communityError }}</p>
          </div>
          <q-btn color="primary" rounded no-caps icon="refresh" label="Retry" @click="retryCommunityInfo" />
        </section>
        <template v-else>
          <section class="community-hero community-hero--skeleton" aria-busy="true" aria-label="Loading community">
            <div class="community-hero__inner">
              <q-skeleton class="community-hero__avatar" type="circle" size="72px" />
              <div class="community-hero__body">
                <q-skeleton type="text" width="90px" height="12px" />
                <q-skeleton type="text" width="45%" height="30px" />
                <q-skeleton type="text" width="55%" height="14px" />
                <q-skeleton type="text" width="80%" height="14px" />
              </div>
            </div>
          </section>
          <q-card flat bordered class="community-tabs-card community-tabs-card--skeleton">
            <q-skeleton type="button" width="280px" height="34px" />
          </q-card>
        </template>
        <div class="community-posts-standalone">
          <slot name="posts" />
        </div>
      </template>
    </div>
  </span>
</template>

<script>
import { copyToClipboard } from 'quasar'
import { formatNumber } from 'src/i18n'
import dayjs from 'src/utils/dayjs'
import { safeJsonParse, simpleMarkdownToHtml } from 'src/utils/safeHtml'
import { sanitizeRichHtml } from 'src/utils/safeRichHtml'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { previewImageUrl } from 'src/utils/postPreview'
import { fetchCommunitySubscribers } from 'src/services/chain/chainData'
import { communityAvatarUrl, communityCoverUrl } from 'src/services/community/communityAssets'
import { communityTheme, parseCommunitySettings } from 'src/services/community/communitySettings'
import { communityTypeLabel } from 'src/services/community/communityIdentity'
import { markCommunityVisitedInBrowser } from 'src/services/localVisits'
import {
  canModerateCommunity,
  canPostInCommunity,
  communityRoleLabel
} from 'src/services/community/communityRoles'
import {
  subscribeCommunityOperation,
  unsubscribeCommunityOperation
} from 'src/services/community/communityOps'
import CommunityInsights from 'components/community/CommunityInsights.vue'
import LocalFollowButton from 'components/feed/LocalFollowButton.vue'
import { communityFeedPath } from 'src/services/feed/feedUrls'

const ROLE_COLORS = {
  owner: 'red-9',
  admin: 'green-8',
  mod: 'orange-8',
  member: 'blue-8',
  muted: 'grey-8'
}

const POST_SORTS = [
  { route: 'trending', label: 'Trending', icon: 'trending_up' },
  { route: 'created', label: 'New', icon: 'schedule' },
  { route: 'hot', label: 'Hot', icon: 'local_fire_department' },
  { route: 'payout', label: 'Top payout', icon: 'payments' },
  { route: 'payout_comments', label: 'Top comments', icon: 'forum' }
]

export default {
  name: 'CommunityHeader',
  components: { CommunityInsights, LocalFollowButton },
  props: {
    account: { type: Object, default: null },
    communityName: { type: String, default: '' },
    section: { type: String, default: 'trending' }
  },
  data () {
    return {
      tab: 'posts',
      subscribers: null,
      subscribersFor: '',
      subscribersLast: '',
      subscribersHasMore: false,
      subscribersError: '',
      loadingSubscribers: false,
      loadingMoreSubscribers: false,
      loadingCommunity: false,
      communityError: '',
      communityRequestId: 0
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    communityId () {
      return this.account?.name || this.communityName || ''
    },
    communityInfo () {
      return this.communityId ? this.$hiveStore.communityInfo[this.communityId] : undefined
    },
    communitySettings () {
      return parseCommunitySettings(this.communityInfo?.settings)
    },
    communityAvatarSrc () {
      return communityAvatarUrl(this.communityId, this.communitySettings)
    },
    typeLabel () {
      return communityTypeLabel(this.communityInfo?.type_id)
    },
    postingRequirement () {
      if (String(this.viewerRole || '').toLowerCase() === 'muted') {
        return 'You are muted in this community; new posts will be hidden.'
      }
      const type = Number(this.communityInfo?.type_id) || 1
      if (type === 2) return 'Only members can post; anyone can comment.'
      if (type === 3) return 'Only members can post and comment.'
      return 'Anyone can post and comment unless muted.'
    },
    showPostingNote () {
      return Boolean(this.loggedInUser && !this.canPostHere)
    },
    viewerRole () {
      if (this.communityInfo?.context?.role) return this.communityInfo.context.role
      if (this.subscribers) {
        const row = this.subscribers.find(item => item[0] === this.loggedInUser)
        if (row) return row[1] || 'guest'
      }
      return 'guest'
    },
    roleLabel () {
      if (!this.loggedInUser) return ''
      const role = String(this.viewerRole || '').toLowerCase()
      return role && role !== 'guest' ? communityRoleLabel(role) : ''
    },
    canPostHere () {
      if (!this.loggedInUser || !this.communityInfo) return false
      return canPostInCommunity({
        typeId: this.communityInfo.type_id,
        role: this.viewerRole
      })
    },
    canManage () {
      return Boolean(this.loggedInUser) && canModerateCommunity(this.viewerRole)
    },
    userSubscribed () {
      if (!this.loggedInUser) return false
      if (this.communityInfo?.context) return Boolean(this.communityInfo.context.subscribed)
      if (this.subscribers === null) return false
      return this.subscribers.some(row => row[0] === this.loggedInUser)
    },
    memberCountLabel () {
      const count = Number(this.communityInfo?.subscribers) || 0
      return formatCount(count) + (count === 1 ? ' subscriber' : ' subscribers')
    },
    team () {
      return (Array.isArray(this.communityInfo?.team) ? this.communityInfo.team : [])
        .map(member => ({
          account: Array.isArray(member) ? member[0] : '',
          role: Array.isArray(member) ? member[1] : '',
          title: Array.isArray(member) ? member[2] : ''
        }))
        .filter(member => member.account)
    },
    communityDescription () {
      return this.communityInfo?.description
        ? sanitizeRichHtml(simpleMarkdownToHtml(this.communityInfo.description))
        : ''
    },
    communityRules () {
      return this.communityInfo?.flag_text
        ? sanitizeRichHtml(simpleMarkdownToHtml(this.communityInfo.flag_text))
        : ''
    },
    postingJsonMeta () {
      return this.account?.posting_json_metadata ? safeJsonParse(this.account.posting_json_metadata) : null
    },
    coverImage () {
      const custom = communityCoverUrl(this.communitySettings)
      if (custom) return custom
      if (!this.account?.posting_json_metadata) return ''
      const cover = this.postingJsonMeta?.profile?.cover_image
      return cover ? previewImageUrl(cover, 1280) : ''
    },
    themeSettings () {
      return communityTheme(this.communitySettings)
    },
    coverImageStyle () {
      if (!this.coverImage) {
        const start = this.themeSettings.bgColor || 'color-mix(in srgb, var(--c-primary) 20%, var(--c-surface-2))'
        const end = this.themeSettings.bgColor2 || 'var(--c-surface-2)'
        return { background: 'linear-gradient(135deg, ' + start + ', ' + end + ')' }
      }
      const overlay = this.themeSettings.bgColor || 'rgba(0, 0, 0, 0.35)'
      return {
        'background-image': 'linear-gradient(' + overlay + ' 0%, rgba(10, 10, 10, 0.78) 100%), url(' + this.coverImage + ')',
        'background-position': 'center',
        'background-repeat': 'no-repeat',
        'background-size': 'cover',
        'background-color': 'var(--c-bg-deep)'
      }
    },
    activeSort () {
      return String(this.section || 'trending').toLowerCase()
    },
    postSortOptions () {
      return POST_SORTS
    }
  },
  watch: {
    communityId: {
      immediate: true,
      handler () {
        this.loadCommunity()
      }
    },
    loggedInUser () {
      this.loadCommunity()
    },
    tab (value) {
      this.syncTabQuery(value)
      if (value === 'subscribers' && this.subscribersFor !== this.communityId) {
        this.getCommunitySubscribers({ reset: true })
      }
    },
    '$route.query.tab': {
      immediate: true,
      handler (value) {
        const requested = String(value || '')
        const next = requested === 'activities' ? 'about' : requested
        if (['posts', 'about', 'subscribers', 'insights'].includes(next)) this.tab = next
      }
    }
  },
  methods: {
    formatNumber (value) {
      return formatCount(value)
    },
    roleLabelFor (role) {
      return communityRoleLabel(role) || String(role || '')
    },
    getRoleColor (role) {
      return ROLE_COLORS[String(role || '').toLowerCase()] || 'grey-8'
    },
    getHiveAvatarUrl (user) {
      return hiveAvatarUrl(user)
    },
    timeDelta (timestamp) {
      if (!timestamp) return ''
      return dayjs.utc(timestamp).fromNow()
    },
    retryCommunityInfo () {
      this.loadCommunity({ force: true })
    },
    async loadCommunity ({ force = false } = {}) {
      const name = this.communityId
      if (!name) return
      markCommunityVisitedInBrowser(name)
      const request = ++this.communityRequestId
      const info = this.communityInfo
      const hasViewerContext = Boolean(
        this.loggedInUser &&
        info?.context &&
        ('role' in info.context || 'subscribed' in info.context)
      )
      const shouldFetch = !info || force || (this.loggedInUser && !hasViewerContext)
      if (shouldFetch) {
        this.loadingCommunity = true
        this.communityError = ''
        let result
        try {
          result = await this.$hiveStore.getCommunityInfo(name, { force: Boolean(info) || force })
        } catch (error) {
          console.error('Failed to load community info', error)
        }
        if (request !== this.communityRequestId || this.communityId !== name) return
        this.loadingCommunity = false
        if (!result && !this.communityInfo) {
          this.communityError = 'We could not load this community from the Hive API. Check your connection and try again.'
        }
      } else {
        this.loadingCommunity = false
        this.communityError = ''
      }
      if (this.tab === 'subscribers' && this.subscribersFor !== name) this.getCommunitySubscribers({ reset: true })
    },
    async getCommunitySubscribers ({ reset = false } = {}) {
      const name = this.communityId
      if (!name || this.loadingSubscribers || this.loadingMoreSubscribers) return
      const fresh = reset || this.subscribersFor !== name
      if (fresh) {
        this.subscribers = null
        this.subscribersLast = ''
        this.subscribersHasMore = false
        this.subscribersError = ''
        this.loadingSubscribers = true
      } else {
        this.loadingMoreSubscribers = true
      }
      try {
        const rows = await fetchCommunitySubscribers(name, { last: fresh ? '' : this.subscribersLast, limit: 100 })
        if (this.communityId !== name) return
        const list = Array.isArray(rows) ? rows : []
        const existing = fresh ? [] : (this.subscribers || [])
        const seen = new Set(existing.map(row => row[0]))
        this.subscribers = [...existing, ...list.filter(row => !seen.has(row[0]))]
        this.subscribersFor = name
        this.subscribersLast = list.length ? list[list.length - 1][0] : this.subscribersLast
        this.subscribersHasMore = list.length >= 100
      } catch (error) {
        console.error('Failed to load community subscribers', error)
        if (this.communityId === name) this.subscribersError = 'Could not load members from the Hive API.'
      } finally {
        if (this.communityId === name) {
          this.loadingSubscribers = false
          this.loadingMoreSubscribers = false
        }
      }
    },
    syncTabQuery (value) {
      const query = { ...this.$route.query }
      if (value === 'posts') delete query.tab
      else query.tab = value
      if (String(this.$route.query.tab || '') === String(query.tab || '')) return
      this.$router.replace({ name: this.$route.name, params: this.$route.params, query }).catch(() => {})
    },
    manageCommunity (communityAccount, action) {
      if (!this.loggedInUser) return
      try {
        const operation = action === 'unsubscribe'
          ? unsubscribeCommunityOperation(this.loggedInUser, communityAccount)
          : subscribeCommunityOperation(this.loggedInUser, communityAccount)
        this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
        this.$q.notify({
          message: action === 'unsubscribe' ? 'Leave queued.' : 'Join queued.',
          caption: 'Approve it in your wallet, then the community page will refresh.',
          color: 'primary',
          icon: action === 'unsubscribe' ? 'person_remove' : 'person_add',
          position: 'top',
          timeout: 5000
        })
      } catch (error) {
        this.$q.notify({
          message: error?.message || 'That community action is not valid.',
          color: 'negative',
          icon: 'error',
          position: 'top'
        })
      }
    },
    communityFeedUrl () {
      return communityFeedPath(this.communityId || '')
    },
    async shareCommunity () {
      const name = this.communityId
      if (!name) return
      const url = window.location.origin + '/c/' + name
      try {
        if (navigator.share) {
          await navigator.share({ title: this.communityInfo?.title || name, url })
          return
        }        await copyToClipboard(url)
        this.$q.notify({ message: 'Community link copied.', color: 'primary', position: 'top' })
      } catch (error) {
        if (!/abort/i.test(String(error?.name || error?.message || ''))) {
          this.$q.notify({ message: 'Could not share the community link.', color: 'negative', position: 'top' })
        }
      }
    }
  }
}

function formatCount (value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return '0'
  return formatNumber(number, { maximumFractionDigits: 0 })
}
</script>

<style scoped>
.community-page {
  display: block;
  min-width: 0;
}

.community-hero--skeleton {
  background: var(--c-surface-2);
  color: inherit;
}

.community-hero--skeleton .community-hero__inner {
  background: var(--c-surface-2);
}

.community-tabs-card--skeleton {
  margin-top: var(--space-3);
  padding: var(--space-2) var(--space-3);
}

.community-error-state {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.community-error-state__body {
  flex: 1;
  min-width: 220px;
}

.community-error-state__title {
  margin: 0;
  font-size: var(--fs-lg);
  font-weight: 600;
}

.community-error-state__text {
  margin: 0.35rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.community-posts-standalone {
  margin-top: var(--space-4);
}

.community-shell {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.community-hero {
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-bg-deep);
  color: #fff;
}

.community-hero__inner {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-4);
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--c-shadow) 10%, transparent),
    color-mix(in srgb, var(--c-shadow) 55%, transparent)
  );
}

.community-hero__avatar {
  flex: none;
  width: 72px;
  height: 72px;
  border: 2px solid color-mix(in srgb, var(--c-on-accent) 75%, transparent);
  background: var(--c-bg-deep);
}

.community-hero__body {
  flex: 1;
  min-width: 0;
}

.community-hero__title {
  margin: 0.15rem 0 0.3rem;
  color: #fff;
  font-size: clamp(1.4rem, 2.6vw, 2rem);
  font-weight: 650;
  line-height: 1.15;
  overflow-wrap: anywhere;
}

.community-hero__meta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  color: color-mix(in srgb, var(--c-on-accent) 78%, transparent);
  font-size: var(--fs-xs);
}

.community-hero__name {
  color: color-mix(in srgb, var(--c-on-accent) 90%, transparent);
  font-variant-numeric: tabular-nums;
}

.community-hero__about {
  max-width: 72ch;
  margin: 0.55rem 0 0;
  color: color-mix(in srgb, var(--c-on-accent) 82%, transparent);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.community-hero__note {
  margin: 0.4rem 0 0;
  color: color-mix(in srgb, var(--c-on-accent) 70%, transparent);
  font-size: var(--fs-xs);
}

.community-hero__actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  flex: none;
}

.community-tabs-card,
.community-panel-card {
  min-width: 0;
}

.community-tabs-card {
  margin-top: var(--space-3);
}

.community-tabs {
  border-bottom: 1px solid var(--border-subtle);
}

.community-panels {
  background: transparent;
}

.community-panel {
  padding: var(--space-3) 0 0;
}

.community-posts-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.community-posts-head__actions {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
}

.community-panel__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
}

.community-panel__copy,
.community-panel__note {
  max-width: 70ch;
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.community-panel__note {
  color: var(--c-warning-soft);
}

.community-sort-nav {
  display: flex;
  gap: 0.3rem;
  overflow-x: auto;
  padding-bottom: 0.2rem;
  scrollbar-width: thin;
}

.community-sort-link {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex: none;
  padding: 0.35rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  text-decoration: none;
  white-space: nowrap;
}

.community-sort-link:hover {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  color: var(--c-text);
}

.community-sort-link--active {
  border-color: color-mix(in srgb, var(--c-link) 45%, transparent);
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-link-hover);
}

.community-about-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
  align-items: start;
  gap: var(--space-3);
}

.community-panel-card--wide {
  grid-column: span 2;
}

.community-panel-card--full {
  grid-column: 1 / -1;
}

.community-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 0.5rem;
  margin-top: var(--space-3);
}

.community-facts > div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.community-facts span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.community-facts strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.community-rich {
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.community-rich :deep(img) {
  max-width: 100%;
  height: auto;
}

.community-team,
.community-members {
  margin-top: var(--space-2);
}

.community-members-state {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding: var(--space-4) 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.community-members-state--error {
  color: var(--c-warning-soft);
}

.community-members-more {
  display: flex;
  justify-content: center;
  margin-top: var(--space-3);
}

@media (max-width: 900px) {
  .community-panel-card--wide {
    grid-column: span 1;
  }
}

@media (max-width: 700px) {
  .community-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .community-hero__inner {
    flex-wrap: wrap;
    padding: var(--space-3);
  }

  .community-hero__actions {
    width: 100%;
  }

  .community-posts-head {
    align-items: flex-start;
  }
}
</style>
