<template>
  <q-page class="connections-page">
    <account-header
      v-if="username !== undefined && account !== undefined"
      :account="account"
    />

    <div class="connections-shell">
      <header class="connections-head">
        <div class="connections-head__text">
          <div class="home-eyebrow">{{ $t('connections.eyebrow') }}</div>
          <h1 class="page-title">{{ tab === 'followers' ? $t('connections.followers') : $t('connections.following') }}</h1>
          <p class="page-intro">{{ intro }}</p>
        </div>
      </header>

      <q-tabs
        v-model="tab"
        dense
        no-caps
        inline-label
        align="left"
        active-color="white"
        indicator-color="secondary"
        class="connections-tabs"
        :aria-label="$t('connections.listsAria')"
      >
        <q-route-tab :to="linkFollowing" name="following">
          {{ $t('connections.following') }}
          <q-badge v-if="followCount" color="primary" class="connections-tab__count">{{ formattedCount(followCount.following_count) }}</q-badge>
        </q-route-tab>
        <q-route-tab :to="linkFollowers" name="followers">
          {{ $t('connections.followers') }}
          <q-badge v-if="followCount" color="primary" class="connections-tab__count">{{ formattedCount(followCount.follower_count) }}</q-badge>
        </q-route-tab>
      </q-tabs>

      <connections :key="tab + ':' + username" :type="tab" :username="username" />
    </div>
  </q-page>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'

export default {
  name: 'ConnectionsPage',
  components: {
    accountHeader: defineAsyncComponent(() => import('components/AccountHeader.vue')),
    connections: defineAsyncComponent(() => import('components/Connections.vue'))
  },
  data () {
    return {
      username: this.$route.params.username || this.$route.params.account,
      tab: this.$route.path.endsWith('/followers') ? 'followers' : 'following'
    }
  },
  computed: {
    globalProps () {
      return this.$hiveStore.globalProps
    },
    account () {
      return this.$hiveStore.accounts[this.username]
    },
    linkFollowers () { return '/@' + this.username + '/followers' },
    linkFollowing () { return '/@' + this.username + '/following' },
    followCount () { return this.$hiveStore.followCounts[this.username] || null },
    intro () {
      const count = this.tab === 'followers'
        ? this.followCount?.follower_count
        : this.followCount?.following_count
      const followers = this.tab === 'followers'
      if (count === undefined || count === null) {
        return t(followers ? 'connections.introFollowersNoCount' : 'connections.introFollowingNoCount', { account: this.username })
      }
      const key = followers ? 'connections.introFollowers' : 'connections.introFollowing'
      return t(key, { count, formatted: this.formattedCount(count), account: this.username })
    }
  },
  watch: {
    '$route.path' () { this.syncRoute() }
  },
  methods: {
    tidyNumber (x) {
      if (x === null || x === undefined) return null
      const parts = String(x).split('.')
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
      return parts.join('.')
    },
    formattedCount (x) {
      if (x === null || x === undefined) return '…'
      return this.tidyNumber(x) ?? String(x)
    },
    applyPageMeta () {
      const kind = this.tab === 'followers' ? 'followers' : 'following'
      setPageMeta({
        title: t(kind === 'followers' ? 'connections.metaTitleFollowers' : 'connections.metaTitleFollowing', { account: this.username }),
        description: t(kind === 'followers' ? 'connections.metaDescriptionFollowers' : 'connections.metaDescriptionFollowing', { account: this.username }),
        url: '/@' + this.username + '/' + kind,
        noindex: true
      })
    },
    load () {
      if (this.globalProps.empty) this.$hiveStore.getGlobalProps()
      if (this.account === undefined) this.$hiveStore.getAccount(this.username)
      if (this.followCount === null) this.$hiveStore.getFollowCount(this.username)
    },
    syncRoute () {
      this.username = this.$route.params.username || this.$route.params.account
      this.tab = this.$route.path.endsWith('/followers') ? 'followers' : 'following'
      this.applyPageMeta()
      this.load()
    }
  },
  mounted () {
    this.load()
    this.applyPageMeta()
  }
}
</script>

<style scoped>
.connections-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.connections-shell {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.connections-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.connections-head__text {
  min-width: 0;
}

.connections-head__text .page-intro {
  margin-left: 0;
}

.connections-tabs {
  align-self: flex-start;
  min-height: 38px;
  padding: 0.15rem;
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  background: color-mix(in srgb, var(--c-bg-deep) 84%, transparent);
}

.connections-tabs :deep(.q-tab) {
  min-height: 32px;
  padding: 0 0.9rem;
  border-radius: 999px;
  color: var(--c-text-subtle);
}

.connections-tabs :deep(.q-tab--active) {
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
}

.connections-tab__count {
  margin-left: 0.3rem;
  font-size: var(--fs-2xs);
  /* Quasar badges default to white on --q-primary, which fails WCAG AA for the
     blue primary. Use the theme's paired on-primary colour instead, and keep
     the count fully opaque inside an inactive tab. */
  background: var(--c-primary) !important;
  color: var(--c-on-primary) !important;
}

.connections-tabs :deep(.q-tab--inactive) {
  opacity: 1;
}

@media (max-width: 599px) {
  .connections-shell {
    padding: var(--space-3) 0.75rem var(--space-6);
  }
}
</style>
