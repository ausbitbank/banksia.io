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
import { t } from 'src/i18n'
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
      if (this.following) return t('localFollowButton.following')
      return this.isTag ? t('localFollowButton.followTag') : t('localFollowButton.followCommunity')
    },
    ariaLabel () {
      return this.following
        ? t('localFollowButton.unfollowAria', { subject: this.subject })
        : t('localFollowButton.followAria', { subject: this.subject })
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
        message: this.following
          ? t('localFollowButton.followingToast', { subject: this.subject })
          : t('localFollowButton.unfollowedToast', { subject: this.subject }),
        color: this.following ? 'positive' : 'grey-8',
        timeout: 2200
      })
    }
  }
}
</script>
