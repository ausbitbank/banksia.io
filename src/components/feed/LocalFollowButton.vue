<template>
  <q-btn
    class="local-follow"
    :flat="compact"
    :round="compact"
    :dense="compact"
    :outline="!compact && !following"
    :unelevated="!compact && following"
    no-caps
    :color="buttonColor"
    :icon="icon"
    :label="compact ? '' : label"
    :aria-label="ariaLabel"
    :title="ariaLabel"
    @click.stop.prevent="toggle"
  />
</template>

<script>
import { useLocalSubscriptionsStore } from 'src/stores/localSubscriptions'

export default {
  name: 'LocalFollowButton',
  props: {
    type: { type: String, required: true, validator: value => ['tag', 'community'].includes(value) },
    value: { type: String, required: true },
    compact: { type: Boolean, default: false }
  },
  computed: {
    store () {
      return useLocalSubscriptionsStore()
    },
    isTag () {
      return this.type === 'tag'
    },
    following () {
      return this.isTag ? this.store.hasTag(this.value) : this.store.hasCommunity(this.value)
    },
    subject () {
      return this.isTag ? '#' + String(this.value || '').replace(/^#+/, '') : String(this.value || '')
    },
    label () {
      if (this.following) return 'Following'
      return this.isTag ? 'Follow tag' : 'Follow community'
    },
    ariaLabel () {
      const action = this.following ? 'Unfollow ' : 'Follow '
      return action + this.subject + ' in this browser'
    },
    icon () {
      return this.following ? 'check' : 'add'
    },
    buttonColor () {
      if (this.following) return 'positive'
      return 'primary'
    }
  },
  created () {
    this.store.load()
  },
  methods: {
    toggle () {
      this.store.load()
      if (this.isTag) this.store.toggleTag(this.value)
      else this.store.toggleCommunity(this.value)
      this.$q.notify({
        message: (this.following ? 'Following ' : 'Unfollowed ') + this.subject +
          (this.following ? ' in this browser' : ''),
        color: this.following ? 'positive' : 'grey-8',
        timeout: 2200
      })
    }
  }
}
</script>
