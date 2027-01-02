<template>
  <button
    v-if="accountName"
    type="button"
    class="blog-follow"
    :class="{ 'is-following': following }"
    :aria-pressed="following ? 'true' : 'false'"
    :aria-label="ariaLabel"
    :title="ariaLabel"
    @click="toggle"
  >
    <span aria-hidden="true">{{ following ? '✓' : '+' }}</span>
    <span>{{ following ? $t('blogFollowButton.following') : $t('blogFollowButton.follow') }}</span>
  </button>
</template>

<script>
import { useLocalSubscriptionsStore } from 'src/stores/localSubscriptions'
import { normalizeLocalBlog } from 'src/services/localSubscriptions'
import { t } from 'src/i18n'

export default {
  name: 'BlogFollowButton',
  props: {
    account: { type: String, default: '' }
  },
  computed: {
    store () {
      return useLocalSubscriptionsStore()
    },
    accountName () {
      return normalizeLocalBlog(this.account)
    },
    following () {
      return Boolean(this.accountName && this.store.hasBlog(this.accountName))
    },
    ariaLabel () {
      return this.following
        ? t('blogFollowButton.unfollowAria', { account: this.accountName })
        : t('blogFollowButton.followAria', { account: this.accountName })
    }
  },
  watch: {
    accountName () {
      this.store.load()
    }
  },
  created () {
    this.store.load()
  },
  methods: {
    toggle () {
      if (!this.accountName) return
      this.store.load()
      this.store.toggleBlog(this.accountName)
      this.$q.notify({
        message: this.following
          ? t('blogFollowButton.followedToast', { account: this.accountName })
          : t('blogFollowButton.unfollowedToast', { account: this.accountName }),
        color: this.following ? 'positive' : 'grey-8',
        timeout: 2200
      })
    }
  }
}
</script>

<style scoped>
.blog-follow {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.2rem 0;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--c-text-muted);
  font-family: inherit;
  font-size: var(--fs-sm);
  cursor: pointer;
}

.blog-follow:hover,
.blog-follow.is-following {
  color: var(--c-text);
  border-bottom-color: var(--c-primary);
}
</style>
