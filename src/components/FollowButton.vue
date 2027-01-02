<template>
  <q-btn
    v-if="!isSelf"
    class="follow-btn"
    :class="{ 'follow-btn--active': isFollowing }"
    :outline="!isFollowing"
    :color="isFollowing ? undefined : 'primary'"
    :label="isFollowing ? $t('followButton.following') : $t('followButton.follow')"
    :loading="busy"
    :dense="compact"
    :block="block"
    no-caps
    :aria-label="ariaLabel"
    :title="ariaLabel"
    @click.stop.prevent="toggle"
  />
</template>

<script>
import { t } from 'src/i18n'
import { followOperation } from 'src/services/followOps'
import { fetchFollowingNames, rememberFollowing } from 'src/services/chain/chainData'
import { openLogin } from 'src/utils/openLogin'

export default {
  name: 'FollowButton',
  props: {
    username: { type: String, required: true },
    compact: { type: Boolean, default: false },
    block: { type: Boolean, default: false }
  },
  data () {
    return {
      relationship: null,
      followingNames: null,
      busy: false
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore?.user?.username || ''
    },
    isSelf () {
      return Boolean(this.loggedInUser) && this.loggedInUser === this.username
    },
    isFollowing () {
      if (this.relationship) return Boolean(this.relationship.follows)
      if (Array.isArray(this.followingNames)) return this.followingNames.includes(this.username)
      return false
    },
    ariaLabel () {
      if (!this.loggedInUser) return t('followButton.signInToFollow', { username: this.username })
      return this.isFollowing
        ? t('followButton.unfollowAria', { username: this.username })
        : t('followButton.followAria', { username: this.username })
    }
  },
  watch: {
    username () {
      this.relationship = null
      this.followingNames = null
      this.loadFollowingState()
    },
    loggedInUser () {
      this.relationship = null
      this.followingNames = null
      this.loadFollowingState()
    }
  },
  created () {
    this.loadFollowingState()
  },
  methods: {
    async loadFollowingState () {
      if (!this.loggedInUser || this.isSelf) return
      try {
        const names = await fetchFollowingNames(this.loggedInUser)
        if (this.loggedInUser && !this.isSelf) {
          this.followingNames = Array.isArray(names) ? names : []
        }
      } catch {
        this.followingNames = null
      }
    },
    async getRelationship () {
      try {
        const response = await this.$hive.api.callAsync(
          'bridge.get_relationship_between_accounts',
          [this.loggedInUser, this.username]
        )
        this.relationship = response || { follows: false }
      } catch {
        this.relationship = { follows: false }
      }
      return this.relationship
    },
    async toggle () {
      if (!this.loggedInUser) {
        openLogin()
        return
      }
      if (this.busy || this.isSelf) return
      this.busy = true
      try {
        if (!this.relationship) {
          if (Array.isArray(this.followingNames)) {
            this.relationship = { follows: this.followingNames.includes(this.username) }
          } else {
            await this.getRelationship()
          }
        }
        if (this.relationship && this.relationship.follows) this.unfollowUser(this.username)
        else this.followUser(this.username)
      } finally {
        this.busy = false
      }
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
    followUser (who) {
      this.$hiveStore.addToQueue(followOperation(this.loggedInUser, who, this.relationship || {}, { blog: true }))
      this.relationship = { ...(this.relationship || {}), follows: true }
      if (Array.isArray(this.followingNames) && !this.followingNames.includes(who)) this.followingNames.push(who)
      rememberFollowing(this.loggedInUser, who, true)
      this.syncModeration(store => store.noteFollowChange(who, true))
      this.$q.notify({ type: 'positive', message: t('followButton.followQueued', { username: who }), timeout: 2200 })
    },
    unfollowUser (who) {
      this.$hiveStore.addToQueue(followOperation(this.loggedInUser, who, this.relationship || {}, { blog: false }))
      this.relationship = { ...(this.relationship || {}), follows: false }
      if (Array.isArray(this.followingNames)) this.followingNames = this.followingNames.filter(name => name !== who)
      rememberFollowing(this.loggedInUser, who, false)
      this.syncModeration(store => store.noteFollowChange(who, false))
      this.$q.notify({ type: 'info', message: t('followButton.unfollowQueued', { username: who }), timeout: 2200 })
    }
  }
}
</script>

<style scoped>
.follow-btn.q-btn {
  min-height: 30px;
  border-radius: var(--radius-pill);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.follow-btn--active.q-btn {
  border: 1px solid color-mix(in srgb, var(--c-text) 18%, transparent);
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
  color: var(--c-text-soft) !important;
}

.follow-btn--active.q-btn:hover {
  border-color: color-mix(in srgb, var(--c-negative) 45%, transparent);
  background: color-mix(in srgb, var(--c-negative) 12%, transparent);
  color: var(--c-negative) !important;
}
</style>
