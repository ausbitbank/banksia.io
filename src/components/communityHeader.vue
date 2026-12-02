<template>
  <span v-if="account !== undefined && communityInfo !== undefined">
    <div class="community-cover col-12 text-center full-width" :style='coverImageStyle'>
      <router-link :to="getAccountLink(account.name)"><q-avatar class="hvr"><q-img :src="communityAvatarSrc" alt="Community avatar" /></q-avatar></router-link>
      <div v-if="communityInfo !== undefined" class="text-h4">{{ communityInfo.title }}</div>
      <div v-else-if="postingJsonMeta && postingJsonMeta.name" class="text-h4" :title="account.name">{{ postingJsonMeta.profile.name }}</div>
      <div v-else class="text-h4">{{ account.name }}</div>
      <div v-if="communityInfo !== undefined" class="community-cover__type">
        <q-badge color="grey-9" text-color="white">{{ typeLabel }}</q-badge>
        <span v-if="!canPostHere && loggedInUser !== ''" class="community-cover__type-note">
          {{ postingRequirement }}
        </span>
      </div>
      <div class="text-subtitle" v-if="account.posting_json_metadata && showProfile">
        <span v-if="postingJsonMeta.profile">
            <div v-if="postingJsonMeta.profile.about">{{ postingJsonMeta.profile.about }}</div>
            <div v-if="postingJsonMeta.profile.location" title="Location"><q-icon name="location_on" /> {{ postingJsonMeta.profile.location }}</div>
            <div v-if="postingJsonMeta.profile.website" title="Website"><a v-if="safeWebsite" :href="safeWebsite"><q-icon name="link" /> {{ postingJsonMeta.profile.website }}</a><span v-else><q-icon name="link" /> {{ postingJsonMeta.profile.website }}</span></div>
            <span v-if="postingJsonMeta.profile.pinned " title="Pinned Post"><router-link v-if="postingJsonMeta.profile.pinned !== 'none'" :to="returnPostLink(account.name, postingJsonMeta.profile.pinned)" :aria-label="'View pinned post by @' + account.name"><q-icon name="push_pin" /></router-link></span>
        </span>
        <span>
          <div v-if="communityInfo.about">{{ communityInfo.about }}</div>
          <q-btn @click="tab = 'subscribers'" flat v-if="communityInfo.subscribers"> <q-icon name="groups" title="Subscribers (authors with pending posts)" /> {{ tidyNumber(communityInfo.subscribers) }} ({{ tidyNumber(communityInfo.num_authors) }})</q-btn>
          <span class="community-cover__stat" title="Posts awaiting payout"><q-icon name="forum" /> {{ tidyNumber(communityInfo.num_pending) }}</span>
          <span class="community-cover__stat" title="Pending payouts"><q-icon name="military_tech" /> {{ tidyNumber(communityInfo.sum_pending) }}</span>
        </span>
      </div>
      <div v-if="loggedInUser !== ''" class="community-cover__actions">
        <q-btn
          v-if="userSubscribed === false"
          color="primary"
          outline
          rounded
          glossy
          class="hvr"
          @click="manageCommunity(account.name, 'subscribe')"
        >
          <q-icon name="person_add" class="q-mr-sm" /> Subscribe to
          <q-avatar size="sm" class="q-ml-sm q-mr-sm"><q-img :src="communityAvatarSrc" alt="Community avatar" /></q-avatar>
          {{ communityInfo.title }}
        </q-btn>
        <q-btn
          v-else-if="userSubscribed === true"
          color="red"
          outline
          rounded
          glossy
          class="hvr"
          @click="manageCommunity(account.name, 'unsubscribe')"
        >
          <q-icon name="person_remove" class="q-mr-sm" /> Unsubscribe from
          <q-avatar size="sm" class="q-ml-sm q-mr-sm"><q-img :src="communityAvatarSrc" alt="Community avatar" /></q-avatar>
          {{ communityInfo.title }}
        </q-btn>
        <q-btn
          v-if="canPostHere"
          color="primary"
          rounded
          glossy
          class="hvr"
          icon="edit_note"
          label="New post"
          :to="{ path: '/compose', query: { community: account.name } }"
        />
        <q-btn
          v-if="canManage"
          outline
          rounded
          glossy
          class="hvr"
          icon="shield"
          label="Manage"
          :to="'/c/' + account.name + '/manage'"
        />
      </div>
      <div class="community-cover__actions">
        <q-btn flat dense no-caps icon="share" label="Share" aria-label="Share this community" @click="shareCommunity" />
      </div>
    </div>
    <q-toolbar class="shadow-2 rounded-borders" style="max-width: 100%; overflow: hidden">
      <q-tabs v-model="tab" animated shrink dense :mobile-arrows="$q.screen.lt.sm" class="text-grey-4" style="margin:auto">
        <q-tab name="posts" label="Posts" />
        <q-tab name="about" label="About" />
        <q-tab name="subscribers" label="Subscribers" />
        <q-tab name="activities" label="Activity" />
      </q-tabs>
    </q-toolbar>
    <q-toolbar class="rounded-borders text-white q-pa-none q-ma-none" style="max-width: 100%; overflow: hidden">
    <q-tab-panels v-model="tab" animated dense class="text-white" style="margin:auto">
      <q-tab-panel name="posts" class="q-pa-none rounded-borders">
        <q-tabs v-model="postTab" dense animated shrink :mobile-arrows="$q.screen.lt.sm" :align="$q.screen.lt.sm ? 'left' : 'center'" no-caps active-color="white" indicator-color="secondary" class="text-grey-4 full-width" aria-label="Community post sort">
          <q-route-tab name="created" label="created" :to="'/c/' + account.name + '/created'"/>
          <q-route-tab name="trending" label="trending" :to="'/c/' + account.name + '/trending'"/>
          <q-route-tab name="hot" label="hot" :to="'/c/' + account.name + '/hot'"/>
          <q-route-tab name="payout" label="payout" :to="'/c/' + account.name + '/payout'"/>
          <q-route-tab name="payout_comments" label="comments" :to="'/c/' + account.name + '/payout_comments'"/>
          <q-space />
        </q-tabs>
      </q-tab-panel>
      <q-tab-panel name="about" style="text-center; margin:auto">
        <div class="text-h6">{{ communityInfo.title }}</div>
        <div>{{ communityInfo.about }}</div>
        <div class="text-subtitle2">{{ typeLabel }} · {{ postingRequirement }}</div>
        <div class="text-h6">Description</div>
        <div v-if="communityInfo.description !== undefined" v-html="communityDescription" />
        <div class="text-h6">Rules</div>
        <div v-if="communityRules" v-html="communityRules" />
        <q-separator />
        <div class="text-h6">Team</div>
        <q-list>
        <q-item v-for="member in communityInfo.team" :key="member.index">
          <q-item-section avatar>
            <router-link :to="getAccountLink(member[0])"><q-avatar><img :src="getHiveAvatarUrl(member[0])" alt="Account avatar" /></q-avatar></router-link>
          </q-item-section>
          <q-item-section>
          <q-item-label>
            {{ member[0] }}
          </q-item-label>
          <q-item-label caption>
            {{ member[2] }}
          </q-item-label>
          <q-item-label>
            <q-badge :color="getRoleColor(member[1])"> {{ member[1] }}</q-badge>
          </q-item-label>
          </q-item-section>
        </q-item>
        </q-list>
      </q-tab-panel>
      <q-tab-panel name="subscribers" v-if="subscribers || loadingSubscribers">
        <div class="text-h6">Subscribers</div>
        <q-spinner-pie color="primary" size="md" v-if="loadingSubscribers" />
        <q-list>
        <q-item v-for="subscriber in subscribers" :key="subscriber[0]">
          <q-item-section avatar>
            <router-link :to="getAccountLink(subscriber[0])"><q-avatar><img :src="getHiveAvatarUrl(subscriber[0])" alt="Account avatar" /></q-avatar></router-link>
          </q-item-section>
          <q-item-section>
          <q-item-label>
            <router-link :to="getAccountLink(subscriber[0])">{{ subscriber[0] }}</router-link>
          </q-item-label>
          <q-item-label caption>
            {{ subscriber[1] }} since {{ timeDelta(subscriber[3]) }}
          </q-item-label>
          </q-item-section>
        </q-item>
        </q-list>
        <q-btn
          v-if="subscribersHasMore"
          class="q-mt-sm"
          outline
          no-caps
          color="primary"
          icon="expand_more"
          label="Load more subscribers"
          :loading="loadingMoreSubscribers"
          @click="getCommunitySubscribers()"
        />
      </q-tab-panel>
      <q-tab-panel name="activities" v-if="activities || loadingActivities">
        <div class="text-h6">Activities</div>
        <div>Latest activities for this community</div>
        <q-card dense flat bordered>
          <q-card-section>
          <q-spinner-pie color="primary" size="md" v-if="loadingActivities" />
          <q-list separator dense v-if="activities !== null" role="group" aria-label="Community activity">
          <q-item v-for="n in activities" :key="n.index" clickable dense @click="openActivity(n)">
            <q-item-section avatar>
              <router-link :to="n.url">
                <q-avatar size="lg">
                  <q-img :src="getHiveAvatarUrl(getUserFromMention(n.msg))" alt="Account avatar" />
                </q-avatar>
              </router-link>
            </q-item-section>
            <q-item-section>
              <q-item-label>
                {{ n.msg.substr(1) }}
              </q-item-label>
              <q-item-label caption>
                {{ timeDelta(n.date) }}
              </q-item-label>
            </q-item-section>
          </q-item>
          </q-list>
          </q-card-section>
        </q-card>
      </q-tab-panel>
    </q-tab-panels>
    </q-toolbar>
  </span>
</template>
<script>
import { copyToClipboard } from 'quasar'
import moment from 'src/utils/time'
import { safeJsonParse, simpleMarkdownToHtml } from 'src/utils/safeHtml'
import { sanitizeRichHtml } from 'src/utils/safeRichHtml'
import { safeExternalUrl } from 'src/utils/safeUrl'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { previewImageUrl } from 'src/utils/postPreview'
import { fetchCommunitySubscribers } from 'src/services/chainData'
import { communityAvatarUrl, communityCoverUrl } from 'src/services/communityAssets'
import { communityTheme, parseCommunitySettings } from 'src/services/communitySettings'
import { communityTypeLabel } from 'src/services/communityIdentity'
import { canModerateCommunity, canPostInCommunity } from 'src/services/communityRoles'
import {
  subscribeCommunityOperation,
  unsubscribeCommunityOperation
} from 'src/services/communityOps'
// import { mapGetters } from 'vuex'
export default {
  name: 'accountHeader',
  data () {
    return {
      // communityInfo: null,
      tab: 'posts',
      postTab: 'created',
      subscribers: null,
      subscribersFor: '',
      subscribersLast: '',
      subscribersHasMore: false,
      activities: null,
      loading: false,
      loadingSubscribers: false,
      loadingMoreSubscribers: false,
      loadingActivities: false
    }
  },
  watch: {
    'account.name': {
      immediate: true,
      handler () {
        this.loadCommunity()
      }
    },
    loggedInUser () {
      this.loadCommunity()
    },
    tab (value) {
      if (value === 'subscribers' && this.subscribersFor !== this.account?.name) this.getCommunitySubscribers({ reset: true })
      if (value === 'activities' && this.activities === null) this.getCommunityActivities()
    },
    '$route.query.tab': {
      immediate: true,
      handler (value) {
        if (['posts', 'about', 'subscribers', 'activities'].includes(String(value || ''))) {
          this.tab = String(value)
        }
      }
    }
  },
  props: {
    account: {
      required: false
    },
    globalProps: {
      type: Object,
      required: true
    },
    showProfile: {
      type: Boolean,
      required: false,
      default: true
    }
  },
  methods: {
    openActivity (item) {
      const url = String(item?.url || '')
      if (url.startsWith('/')) this.$router.push(url).catch(() => {})
    },
    getHiveAvatarUrl (user) { return hiveAvatarUrl(user) },
    getAccountLink (user) { return '/@' + user },
    getWalletLink (user) { return '/@' + user + '/wallet' },
    getUserFromMention (mention) { return mention.split(' ')[0].substr(1) },
    tidyNumber (x) {
      if (x) {
        var parts = x.toString().split('.')
        parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
        return parts.join('.')
      } else {
        return null
      }
    },
    getUrl (permlink) { return '/' + permlink },
    getRoleColor (role) {
      if (role === 'owner') { return 'red' }
      if (role === 'admin') { return 'green' }
      if (role === 'mod') { return 'orange' }
    },
    loadCommunity () {
      const name = this.account?.name
      if (!name) return
      const info = this.communityInfo
      const hasViewerContext = Boolean(
        this.loggedInUser &&
        info?.context &&
        ('role' in info.context || 'subscribed' in info.context)
      )
      // Re-fetch on route/user changes. A cached public record without a viewer
      // context cannot drive the subscribe button or posting permissions.
      if (!info || (this.loggedInUser && !hasViewerContext)) {
        this.$hiveStore.getCommunityInfo(name, { force: Boolean(info) })
      }
      if (this.tab === 'subscribers' && this.subscribersFor !== name) this.getCommunitySubscribers({ reset: true })
      if (this.tab === 'activities' && this.activities === null) this.getCommunityActivities()
    },
    async getCommunitySubscribers ({ reset = false } = {}) {
      const name = this.account?.name
      if (!name || (this.loadingSubscribers || this.loadingMoreSubscribers)) return
      const fresh = reset || this.subscribersFor !== name
      if (fresh) {
        this.subscribers = null
        this.subscribersLast = ''
        this.subscribersHasMore = false
      }
      if (fresh) this.loadingSubscribers = true
      else this.loadingMoreSubscribers = true
      try {
        const rows = await fetchCommunitySubscribers(name, { last: fresh ? '' : this.subscribersLast, limit: 100 })
        if (this.account?.name !== name) return
        const list = Array.isArray(rows) ? rows : []
        const existing = fresh ? [] : (this.subscribers || [])
        const seen = new Set(existing.map(row => row[0]))
        this.subscribers = [...existing, ...list.filter(row => !seen.has(row[0]))]
        this.subscribersFor = name
        this.subscribersLast = list.length ? list[list.length - 1][0] : this.subscribersLast
        this.subscribersHasMore = list.length >= 100
      } catch (error) {
        console.error('Failed to load community subscribers', error)
      } finally {
        if (this.account?.name === name) {
          this.loadingSubscribers = false
          this.loadingMoreSubscribers = false
        }
      }
    },
    timeDelta (timestamp) {
      var now = moment.utc()
      var stamp = moment.utc(timestamp)
      var diff = stamp.diff(now, 'minutes')
      return moment.duration(diff, 'minutes').humanize(true)
    },
    async getCommunityActivities () {
      const name = this.account?.name
      if (!name) return
      this.loadingActivities = true
      this.loading = true
      try {
        const rows = await this.$hive.api.callAsync('bridge.account_notifications', { account: name, limit: 100 })
        if (this.account?.name === name) this.activities = Array.isArray(rows) ? rows : []
      } catch (error) {
        console.error('Failed to load community activities', error)
      } finally {
        if (this.account?.name === name) {
          this.loadingActivities = false
          this.loading = false
        }
      }
    },
    returnPostLink (author, permlink) {
      return '/@' + author + '/' + permlink
    },
    async shareCommunity () {
      const name = this.account?.name
      if (!name) return
      const url = window.location.origin + '/c/' + name
      try {
        if (navigator.share) {
          await navigator.share({ title: this.communityInfo?.title || name, url })
          return
        }
        await copyToClipboard(url)
        this.$q.notify({ message: 'Community link copied.', color: 'primary', position: 'top' })
      } catch (error) {
        if (!/abort/i.test(String(error?.name || error?.message || ''))) {
          this.$q.notify({ message: 'Could not share the community link.', color: 'negative', position: 'top' })
        }
      }
    },
    manageCommunity (communityAccount, action) {
      if (!this.loggedInUser) return
      try {
        const operation = action === 'unsubscribe'
          ? unsubscribeCommunityOperation(this.loggedInUser, communityAccount)
          : subscribeCommunityOperation(this.loggedInUser, communityAccount)
        this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
        this.$q.notify({
          message: action === 'unsubscribe' ? 'Unsubscribe queued.' : 'Subscribe queued.',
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
    }
  },
  computed: {
    loggedInUser: {
      get () { return this.$hiveStore.user.username }
    },
    communityInfo: function () {
      return this.account?.name ? this.$hiveStore.communityInfo[this.account.name] : undefined
    },
    communitySettings: function () {
      return parseCommunitySettings(this.communityInfo?.settings)
    },
    communityAvatarSrc: function () {
      return communityAvatarUrl(this.account?.name, this.communitySettings)
    },
    typeLabel: function () {
      return communityTypeLabel(this.communityInfo?.type_id)
    },
    postingRequirement: function () {
      const type = Number(this.communityInfo?.type_id) || 1
      if (type === 2) return 'Only members can post.'
      if (type === 3) return 'Only members can post and comment.'
      return 'Anyone can post and comment.'
    },
    viewerRole: function () {
      if (this.communityInfo?.context?.role) return this.communityInfo.context.role
      if (this.subscribers) {
        const row = this.subscribers.find(item => item[0] === this.loggedInUser)
        if (row) return row[1] || 'guest'
      }
      return 'guest'
    },
    canPostHere: function () {
      if (!this.loggedInUser || !this.communityInfo) return false
      return canPostInCommunity({
        typeId: this.communityInfo.type_id,
        role: this.viewerRole
      })
    },
    canManage: function () {
      return Boolean(this.loggedInUser) && canModerateCommunity(this.viewerRole)
    },
    communityDescription: function () {
      if (this.communityInfo) {
        if (this.communityInfo.description) {
          return sanitizeRichHtml(simpleMarkdownToHtml(this.communityInfo.description))
        } else {
          return null
        }
      } else {
        return null
      }
    },
    communityRules: function () {
      if (this.communityInfo.flag_text) {
        return sanitizeRichHtml(simpleMarkdownToHtml(this.communityInfo.flag_text))
      } else {
        return null
      }
    },
    safeWebsite: function () {
      if (this.postingJsonMeta && this.postingJsonMeta.profile) {
        return safeExternalUrl(this.postingJsonMeta.profile.website)
      }
      return null
    },
    coverImage: function () {
      const custom = communityCoverUrl(this.communitySettings)
      if (custom) return custom
      if (this.account === undefined) return ''
      if (this.account.posting_json_metadata) {
        const meta = safeJsonParse(this.account.posting_json_metadata)
        if (meta.profile && meta.profile.cover_image) {
          return previewImageUrl(meta.profile.cover_image, 1280)
        }
      }
      return ''
    },
    themeSettings: function () {
      return communityTheme(this.communitySettings)
    },
    coverImageStyle: function () {
      if (!this.coverImage) {
        const start = this.themeSettings.bgColor || 'color-mix(in srgb, var(--c-primary) 22%, var(--c-surface-2))'
        const end = this.themeSettings.bgColor2 || 'var(--c-surface-2)'
        return { background: 'linear-gradient(135deg, ' + start + ', ' + end + ')' }
      }
      const overlay = this.themeSettings.bgColor
        ? this.themeSettings.bgColor
        : 'rgba(0, 0, 0, 0.3)'
      return {
        'background-image': 'linear-gradient(' + overlay + ' 0%, rgba(10, 10, 10, 0.75) 100%), url(' + this.coverImage + ')',
        'background-position': 'center-center',
        'background-repeat': 'no-repeat',
        'background-size': 'cover',
        'background-clip': 'border-box, border-box',
        'background-color': 'rgba(0, 0, 0, 0)',
        'background-attachment': 'scroll, scroll'
      }
    },
    postingJsonMeta: function () {
      if (this.account.posting_json_metadata) {
        return safeJsonParse(this.account.posting_json_metadata)
      } else {
        return null
      }
    },
    userSubscribed: function () {
      if (!this.loggedInUser) return false
      // `get_community` with an observer is the authoritative source. Fall
      // back to the subscriber page only when the node did not return context.
      if (this.communityInfo?.context) return Boolean(this.communityInfo.context.subscribed)
      if (this.subscribers === null) return false
      return this.subscribers.some(row => row[0] === this.loggedInUser)
    }
  },
  mounted () {
    this.loadCommunity()
  }
}
</script>

<style scoped>
.community-cover {
  color: #fff;
  text-shadow: 0 1px 10px color-mix(in srgb, var(--c-shadow) 55%, transparent);
}

.community-cover__type {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  margin-top: 0.25rem;
}

.community-cover__type-note {
  color: color-mix(in srgb, #fff 75%, transparent);
  font-size: var(--fs-2xs);
}

.community-cover__actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.community-cover__stat {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0 0.35rem;
  font-size: var(--fs-sm);
}
</style>
