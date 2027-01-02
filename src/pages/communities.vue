<template>
  <q-page class="communities-page">
    <profile-skin :account="account" :author="username" context="profile">
    <account-header v-if="account" :account="account" />
    <section v-else class="communities-account-skeleton" role="status" aria-label="Loading account header">
      <div class="communities-account-skeleton__inner">
        <q-skeleton type="circle" size="92px" />
        <div class="communities-account-skeleton__body">
          <q-skeleton type="text" width="220px" height="28px" />
          <q-skeleton type="text" width="130px" />
          <q-skeleton type="text" width="60%" />
        </div>
      </div>
      <div class="communities-account-skeleton__tabs">
        <q-skeleton v-for="i in 5" :key="i" type="rect" width="72px" height="28px" />
      </div>
    </section>

    <div v-if="error && !loading" class="communities-shell">
      <q-card flat bordered class="communities-state">
        <q-icon name="error_outline" size="2.2em" color="orange" aria-hidden="true" />
        <h1 class="communities-state__title">Communities unavailable</h1>
        <p>{{ error }}</p>
        <q-btn outline no-caps color="primary" icon="refresh" label="Try again" @click="load({ force: true })" />
      </q-card>
    </div>

    <div v-else class="communities-shell">
      <header class="communities-head">
        <div class="communities-head__text">
          <div class="home-eyebrow">Communities</div>
          <h1 class="page-title">
            <template v-if="isSelf">Communities you belong to</template>
            <template v-else>Communities @{{ username }} belongs to</template>
          </h1>
          <p class="page-intro">
            <template v-if="isSelf">Every community this account owns, moderates or follows, with a feed drawn from all of them.</template>
            <template v-else>The communities this account owns, moderates or follows, straight from the Hive blockchain.</template>
          </p>
        </div>
        <div class="communities-head__actions">
          <q-btn flat dense no-caps icon="refresh" label="Refresh" :loading="loading" @click="load({ force: true })" />
          <q-btn v-if="isSelf" outline no-caps color="primary" icon="rss_feed" label="My full feed" :to="'/@' + username + '/feed'" />
          <q-btn v-if="isSelf" unelevated no-caps color="primary" icon="add" label="Create community" to="/communities/create" />
          <q-btn outline no-caps color="primary" icon="travel_explore" label="Discover communities" to="/communities" />
        </div>
      </header>

      <section v-if="(loading && !cards.length) || (cards.length && statsLoading)" class="communities-stats" aria-label="Loading community summary">
        <q-card v-for="i in 4" :key="i" flat bordered class="communities-stat">
          <q-skeleton type="text" width="45%" />
          <q-skeleton type="text" width="70%" />
        </q-card>
      </section>

      <section v-else-if="cards.length" class="communities-stats" aria-label="Community summary">
        <div class="communities-stat">
          <span class="communities-stat__label">Communities</span>
          <strong class="communities-stat__value">{{ formatNumber(cards.length) }}</strong>
          <small class="communities-stat__hint">{{ roleSummary }}</small>
        </div>
        <div class="communities-stat">
          <span class="communities-stat__label">Subscribers</span>
          <strong class="communities-stat__value">{{ formatNumber(totals.subscribers) }}</strong>
          <small class="communities-stat__hint">combined across all communities</small>
        </div>
        <div class="communities-stat">
          <span class="communities-stat__label">Active authors</span>
          <strong class="communities-stat__value">{{ formatNumber(totals.authors) }}</strong>
          <small class="communities-stat__hint">with recent posts in these communities</small>
        </div>
        <div class="communities-stat">
          <span class="communities-stat__label">Pending payouts</span>
          <strong class="communities-stat__value">{{ formatHbd(totals.pendingRewards) }}</strong>
          <small class="communities-stat__hint">awaiting the next payout window</small>
        </div>
      </section>

      <template v-if="loading && !cards.length">
        <div class="communities-layout" role="status" aria-label="Loading communities">
          <aside class="communities-sidebar" aria-hidden="true">
            <section v-for="i in 3" :key="i" class="communities-filter">
              <q-skeleton type="text" width="35%" />
              <q-skeleton type="text" width="100%" height="32px" />
            </section>
          </aside>

          <div class="communities-main">
            <section aria-hidden="true">
              <div class="communities-section__head">
                <div>
                  <div class="home-eyebrow">Directory</div>
                  <q-skeleton type="text" width="140px" height="22px" class="q-mt-xs" />
                </div>
              </div>
              <div class="communities-grid">
                <q-card v-for="i in 4" :key="i" flat bordered class="communities-card-skeleton">
                  <q-skeleton type="rect" width="52px" height="52px" />
                  <div class="communities-card-skeleton__body">
                    <q-skeleton type="text" width="55%" />
                    <q-skeleton type="text" width="35%" />
                    <q-skeleton type="text" width="92%" />
                    <q-skeleton type="text" width="68%" />
                  </div>
                </q-card>
              </div>
            </section>

            <section class="communities-feed-skeleton" aria-hidden="true">
              <div class="communities-section__head">
                <div>
                  <div class="home-eyebrow">{{ isSelf ? 'Your community feed' : 'Community feed' }}</div>
                  <q-skeleton type="text" width="200px" height="22px" class="q-mt-xs" />
                  <q-skeleton type="text" width="280px" />
                </div>
              </div>
              <div class="communities-feed-skeleton__grid">
                <q-card v-for="i in 6" :key="i" flat bordered class="communities-feed-skeleton__card">
                  <q-skeleton height="150px" square />
                  <q-card-section>
                    <q-skeleton type="text" width="40%" />
                    <q-skeleton type="text" width="92%" />
                    <q-skeleton type="text" width="70%" />
                  </q-card-section>
                </q-card>
              </div>
            </section>
          </div>
        </div>
      </template>

      <div v-else-if="!loading && !cards.length" class="communities-empty">
        <q-card flat bordered class="communities-state">
          <q-icon name="forum" size="2.2em" aria-hidden="true" />
          <h2 class="communities-state__title">No community subscriptions</h2>
          <p>
            <template v-if="isSelf">Join a community from its page and it will show up here with its own card and feed.</template>
            <template v-else>@{{ username }} has not joined any Hive communities yet.</template>
          </p>
          <div class="communities-state__actions">
            <q-btn outline no-caps color="primary" icon="travel_explore" label="Discover communities" to="/communities" />
            <q-btn v-if="isSelf" outline no-caps color="primary" icon="add" label="Create a community" to="/communities/create" />
            <q-btn flat no-caps color="primary" icon="explore" label="Browse Hive posts" to="/created" />
          </div>
        </q-card>
      </div>

      <template v-else-if="cards.length">
        <div class="communities-layout">
          <aside class="communities-sidebar" aria-label="Community filters">
            <section class="communities-filter">
              <div class="home-eyebrow">Filter</div>
              <div class="communities-filter__chips" role="group" aria-label="Filter communities by role">
                <button
                  v-for="option in roleOptions"
                  :key="option.value"
                  type="button"
                  class="communities-chip"
                  :class="{ 'communities-chip--active': role === option.value }"
                  :aria-pressed="role === option.value"
                  :disabled="option.count === 0"
                  @click="role = option.value"
                >
                  {{ option.label }}
                  <span class="communities-chip__count">{{ option.count }}</span>
                </button>
              </div>
            </section>

            <section v-if="cards.length" class="communities-filter">
              <div class="home-eyebrow">Search</div>
              <q-input
                v-model="query"
                dense
                outlined
                clearable
                label="Filter joined communities"
                hint="Search only covers communities this account already belongs to"
                aria-label="Filter joined communities"
                autocomplete="off"
                @clear="query = ''"
              >
                <template #prepend>
                  <q-icon name="search" size="18px" aria-hidden="true" />
                </template>
              </q-input>
            </section>

            <section class="communities-filter">
              <div class="home-eyebrow">Sort</div>
              <div class="communities-filter__list" role="group" aria-label="Sort communities">
                <button
                  v-for="option in sortOptions"
                  :key="option.value"
                  type="button"
                  class="communities-sort"
                  :class="{ 'communities-sort--active': sort === option.value }"
                  :aria-pressed="sort === option.value"
                  @click="sort = option.value"
                >
                  <q-icon :name="option.icon" size="15px" aria-hidden="true" />
                  {{ option.label }}
                </button>
              </div>
            </section>
          </aside>

          <div class="communities-main">
            <section aria-labelledby="communities-cards-title">
              <div class="communities-section__head">
                <div>
                  <div class="home-eyebrow">Directory</div>
                  <h2 id="communities-cards-title" class="communities-section__title">
                    {{ visibleCards.length }} {{ visibleCards.length === 1 ? 'community' : 'communities' }}
                  </h2>
                </div>
                <span v-if="filtersActive" class="communities-section__hint">
                  <q-btn flat dense no-caps icon="filter_alt_off" label="Clear filter" @click="clearFilters" />
                </span>
              </div>

              <div v-if="visibleCards.length" class="communities-grid">
                <visited-community-card
                  v-for="card in visibleCards"
                  :key="card.name"
                  :card="card"
                  :badge="cardBadges[card.name]"
                />
              </div>
              <q-card v-else flat bordered class="communities-state">
                <q-icon name="search_off" size="1.8em" aria-hidden="true" />
                <p>No community matches this filter.</p>
                <q-btn flat no-caps color="primary" label="Clear filter" @click="clearFilters" />
              </q-card>
            </section>

            <home-recent-posts v-if="isSelf" :account="username" />

            <community-feed
              :tag="feedTag"
              :observer="isSelf ? null : username"
              :directory="feedDirectory"
              :heading="feedHeading"
              :empty-message="feedEmptyMessage"
              class="communities-feed"
            />
          </div>
        </div>
      </template>
    </div>
    </profile-skin>
  </q-page>
</template>

<script>
import accountHeader from 'components/AccountHeader.vue'
import ProfileSkin from 'components/theme/ProfileSkin.vue'
import CommunityFeed from 'components/community/CommunityFeed.vue'
import HomeRecentPosts from 'components/HomeRecentPosts.vue'
import VisitedCommunityCard from 'components/feed/VisitedCommunityCard.vue'
import { buildCommunityCards } from 'src/services/community/community'
import { fetchAccountSubscriptions, fetchCommunityInfoBatch } from 'src/services/chain/chainData'
import {
  emptyLocalVisits,
  postsSinceVisit,
  readBrowserVisits,
  subscribeLocalVisits
} from 'src/services/localVisits'
import { fetchCommunityRecentPosts } from 'src/services/feed/communityVisits'
import { useLocalSubscriptionsStore } from 'src/stores/localSubscriptions'
import { setPageMeta } from 'src/utils/pageMeta'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { formatNumber } from 'src/i18n'

const ROLE_ORDER = ['owner', 'admin', 'mod', 'member', 'guest']

const ROLE_LABELS = {
  owner: 'Owns',
  admin: 'Admins',
  mod: 'Moderates',
  member: 'Member of',
  guest: 'Guest of'
}

const SORT_OPTIONS = [
  { value: 'role', label: 'My role', icon: 'workspace_premium' },
  { value: 'subscribers', label: 'Subscribers', icon: 'groups' },
  { value: 'authors', label: 'Active authors', icon: 'edit_note' },
  { value: 'rewards', label: 'Pending rewards', icon: 'payments' },
  { value: 'name', label: 'Name', icon: 'sort_by_alpha' }
]

export default {
  name: 'AccountCommunitiesPage',
  components: {
    accountHeader,
    ProfileSkin,
    VisitedCommunityCard,
    CommunityFeed,
    HomeRecentPosts
  },
  data () {
    return {
      username: this.$route.params.account || this.$route.params.username,
      loading: true,
      statsLoading: false,
      loadToken: 0,
      error: '',
      cards: [],
      role: 'all',
      query: '',
      sort: 'role',
      sortOptions: SORT_OPTIONS,
      visits: emptyLocalVisits(),
      communityPosts: {},
      visitLoadSeq: 0,
      visitsUnsubscribe: null
    }
  },
  computed: {
    globalProps () {
      return this.$hiveStore.globalProps
    },
    localStore () {
      return useLocalSubscriptionsStore()
    },
    badgeNames () {
      const followed = new Set(this.localStore.communities)
      const seen = new Set()
      const names = []
      for (const card of this.cards) {
        if (!card?.name || seen.has(card.name) || !followed.has(card.name)) continue
        seen.add(card.name)
        names.push(card.name)
        if (names.length >= 12) break
      }
      return names
    },
    badgeKey () {
      return this.badgeNames.join('|')
    },
    cardBadges () {
      const followed = new Set(this.localStore.communities)
      const badges = {}
      for (const card of this.cards) {
        if (!card?.name || badges[card.name] || !followed.has(card.name)) continue
        badges[card.name] = postsSinceVisit(this.visits, card.name, this.communityPosts[card.name] || [])
      }
      return badges
    },
    account () {
      return this.$hiveStore.accounts[this.username]
    },
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    isSelf () {
      return Boolean(this.loggedInUser) && this.loggedInUser === this.username
    },
    feedTag () {
      return 'my'
    },
    feedDirectory () {
      return this.cards.map(card => [card.name, card.title, card.role, ''])
    },
    feedHeading () {
      return this.isSelf ? 'Your community feed' : 'Community feed'
    },
    feedEmptyMessage () {
      return this.isSelf
        ? 'No posts from your communities yet — join one and it will appear here.'
        : 'No community posts found right now.'
    },
    roleOptions () {
      const counts = {}
      for (const card of this.cards) {
        counts[card.role] = (counts[card.role] || 0) + 1
      }
      return [
        { value: 'all', label: 'All', count: this.cards.length },
        ...ROLE_ORDER
          .filter(role => counts[role])
          .map(role => ({ value: role, label: ROLE_LABELS[role], count: counts[role] }))
      ]
    },
    roleSummary () {
      const parts = []
      for (const role of ROLE_ORDER) {
        const count = this.roleOptions.find(option => option.value === role)?.count || 0
        if (count) parts.push(ROLE_LABELS[role].toLowerCase() + ' ' + count)
      }
      return parts.length ? parts.join(' · ') : 'no subscriptions yet'
    },
    totals () {
      return this.cards.reduce((acc, card) => ({
        subscribers: acc.subscribers + card.subscribers,
        authors: acc.authors + card.authors,
        pendingRewards: acc.pendingRewards + card.pendingRewards
      }), { subscribers: 0, authors: 0, pendingRewards: 0 })
    },
    filtersActive () {
      return this.role !== 'all' || Boolean(String(this.query || '').trim())
    },
    visibleCards () {
      const needle = String(this.query || '').trim().toLowerCase()
      const filtered = this.cards.filter(card => {
        if (this.role !== 'all' && card.role !== this.role) return false
        if (!needle) return true
        return card.title.toLowerCase().includes(needle) ||
          card.name.toLowerCase().includes(needle) ||
          card.about.toLowerCase().includes(needle)
      })
      const sorted = [...filtered]
      switch (this.sort) {
        case 'subscribers':
          sorted.sort((a, b) => b.subscribers - a.subscribers || a.title.localeCompare(b.title))
          break
        case 'authors':
          sorted.sort((a, b) => b.authors - a.authors || a.title.localeCompare(b.title))
          break
        case 'rewards':
          sorted.sort((a, b) => b.pendingRewards - a.pendingRewards || a.title.localeCompare(b.title))
          break
        case 'name':
          sorted.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }))
          break
        default:
          break
      }
      return sorted
    }
  },
  watch: {
    '$route.params.account' () {
      this.syncUsername()
    },
    '$route.params.username' () {
      this.syncUsername()
    },
    badgeKey () {
      this.refreshCommunityActivity()
    }
  },
  created () {
    this.localStore.load()
    this.refreshVisits()
    this.visitsUnsubscribe = subscribeLocalVisits(() => this.refreshVisits())
  },
  beforeUnmount () {
    if (this.visitsUnsubscribe) this.visitsUnsubscribe()
  },
  methods: {
    refreshVisits () {
      this.visits = readBrowserVisits()
    },
    async refreshCommunityActivity () {
      const names = this.badgeNames.slice()
      const seq = ++this.visitLoadSeq
      if (!names.length) {
        this.communityPosts = {}
        return
      }
      const posts = await fetchCommunityRecentPosts(names)
      if (seq !== this.visitLoadSeq) return
      this.communityPosts = posts
    },
    syncUsername () {
      const next = this.$route.params.account || this.$route.params.username
      if (!next || next === this.username) return
      this.username = next
      this.cards = []
      this.role = 'all'
      this.query = ''
      this.load()
    },
    formatNumber (value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number <= 0) return '0'
      return formatNumber(number, { maximumFractionDigits: 0 })
    },
    formatHbd (value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number <= 0) return '0 HBD'
      return formatNumber(number, { maximumFractionDigits: 1 }) + ' HBD'
    },
    clearFilters () {
      this.role = 'all'
      this.query = ''
    },
    async load ({ force = false } = {}) {
      const token = ++this.loadToken
      this.loading = true
      this.statsLoading = false
      this.error = ''
      try {
        // One bridge read is enough to render the cards and start the merged
        // feed. Statistics arrive afterwards so a slow long-tail lookup cannot
        // block the whole page.
        const subscriptions = await fetchAccountSubscriptions(this.username, { force })
        if (token !== this.loadToken || !this.isCurrentAccount()) return
        this.cards = buildCommunityCards(subscriptions, {})
        this.loading = false
        if (this.isSelf) {
          this.$hiveStore.user.communities = subscriptions.map(row => [row.name, row.title, row.role, row.guestTitle])
        }
        this.updatePageMeta()
        if (!subscriptions.length) return

        this.statsLoading = true
        const stats = await this.loadStats(subscriptions, force)
        if (token !== this.loadToken || !this.isCurrentAccount()) return
        this.cards = buildCommunityCards(subscriptions, stats)
        this.updatePageMeta()
      } catch (error) {
        console.error('Failed to load community subscriptions', error)
        if (token !== this.loadToken || !this.isCurrentAccount()) return
        this.error = 'Could not load the communities for @' + this.username + '.'
      } finally {
        if (token === this.loadToken && this.isCurrentAccount()) {
          this.loading = false
          this.statsLoading = false
        }
      }
    },
    isCurrentAccount () {
      return this.username === (this.$route.params.account || this.$route.params.username)
    },
    async loadStats (subscriptions, force) {
      if (!subscriptions.length) return {}
      const titles = new Map(subscriptions.map(row => [row.name, row.title]))
      try {
        return await fetchCommunityInfoBatch(subscriptions.map(row => row.name), {
          force,
          titleFor: name => titles.get(name) || name
        })
      } catch {
        // Cards still render from subscription rows without live stats.
        return {}
      }
    },
    updatePageMeta () {
      const name = this.username
      const cards = this.cards
      const count = cards.length
      const title = '@' + name + ' communities — Hive community directory'
      const description = count
        ? '@' + name + ' belongs to ' + count + ' Hive ' + (count === 1 ? 'community' : 'communities') +
          ', including ' + cards.slice(0, 3).map(card => card.title).join(', ') + ' — with a merged community feed.'
        : '@' + name + ' community subscriptions and community posts on the Hive blockchain.'
      setPageMeta({
        title,
        description,
        url: '/@' + name + '/communities',
        image: hiveAvatarUrl(name, 'medium'),
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: title,
          description,
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: count,
            itemListElement: cards.slice(0, 10).map((card, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              name: card.title,
              url: 'https://banksia.io/c/' + card.name
            }))
          }
        }
      })
    }
  },
  mounted () {
    if (this.globalProps && this.globalProps.empty) this.$hiveStore.getGlobalProps()
    if (this.account === undefined) this.$hiveStore.getAccount(this.username)
    this.load()
  }
}
</script>

<style scoped>
.communities-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.communities-account-skeleton {
  padding: 1.4rem 1rem 0.9rem;
  border-bottom: 1px solid color-mix(in srgb, var(--c-text) 6%, transparent);
  background-color: var(--c-surface-1);
  background-image:
    radial-gradient(90% 130% at 50% -20%, color-mix(in srgb, var(--c-primary) 16%, transparent), transparent 62%),
    linear-gradient(180deg, color-mix(in srgb, var(--c-bg-deep) 0%, transparent), color-mix(in srgb, var(--c-bg-deep) 55%, transparent));
  background-position: center, center;
  background-repeat: no-repeat;
  background-size: cover, cover;
}

.communities-account-skeleton__inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.55rem;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
}

.communities-account-skeleton__body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  width: 100%;
}

.communities-account-skeleton__tabs {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  width: 100%;
  max-width: 1200px;
  margin: 1.05rem auto 0.1rem;
  padding: 0.3rem;
  border: 1px solid color-mix(in srgb, var(--c-text) 10%, transparent);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-bg-deep) 68%, transparent);
}

.communities-shell {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.communities-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.communities-head__text {
  min-width: 0;
}

.communities-head__text .page-intro {
  margin-left: 0;
}

.communities-head__actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.communities-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  gap: var(--space-3);
}

.communities-stat {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.communities-stat__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.communities-stat__value {
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-weight: 600;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.communities-stat__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.communities-layout {
  display: grid;
  grid-template-columns: 232px minmax(0, 1fr);
  align-items: start;
  gap: var(--space-4);
}

.communities-sidebar {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  position: sticky;
  top: calc(var(--space-4) + 12px);
}

.communities-filter {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0.75rem 0.8rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.communities-filter__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.communities-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.2rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-muted);
  font: inherit;
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.communities-chip:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  color: var(--c-text);
}

.communities-chip--active {
  border-color: color-mix(in srgb, var(--c-link) 45%, transparent);
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-link-hover);
}

.communities-chip:disabled {
  opacity: 0.35;
  cursor: default;
}

.communities-chip__count {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.communities-filter__list {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.communities-sort {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.4rem;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--c-text-muted);
  font: inherit;
  font-size: var(--fs-xs);
  text-align: left;
  cursor: pointer;
}

.communities-sort:hover {
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  color: var(--c-text);
}

.communities-sort--active {
  border-color: color-mix(in srgb, var(--c-link) 35%, transparent);
  background: color-mix(in srgb, var(--c-link) 10%, transparent);
  color: var(--c-link-hover);
}

.communities-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  min-width: 0;
}

.communities-section__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.communities-section__title {
  margin: 0.15rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.25;
}

.communities-section__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.communities-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 390px), 1fr));
  align-items: stretch;
  gap: var(--space-3);
}

.communities-card-skeleton {
  display: flex;
  gap: 0.85rem;
  min-width: 0;
  padding: 0.9rem;
}

.communities-card-skeleton__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}

.communities-feed-skeleton {
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-subtle);
}

.communities-feed-skeleton__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr));
  align-items: stretch;
  gap: var(--space-3);
  margin-top: var(--space-3);
}

.communities-feed-skeleton__card {
  overflow: hidden;
}

.communities-feed {
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-subtle);
}

.communities-empty,
.communities-state {
  min-width: 0;
}

.communities-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-4);
  text-align: center;
  color: var(--c-text-muted);
}

.communities-state p {
  margin: 0;
  max-width: 52ch;
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.communities-state__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.communities-state__actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  justify-content: center;
}

@media (max-width: 1023px) {
  .communities-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .communities-sidebar {
    position: static;
    flex-direction: row;
    flex-wrap: wrap;
  }

  .communities-filter {
    flex: 1 1 220px;
  }
}

@media (max-width: 599px) {
  .communities-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .communities-sidebar {
    flex-direction: column;
  }

  .communities-filter {
    flex-basis: auto;
  }

  .communities-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
