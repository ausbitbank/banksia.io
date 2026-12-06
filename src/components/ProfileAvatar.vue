<template>
  <q-img
    v-bind="$attrs"
    :src="src"
    :alt="alt"
    @error="advance"
  />
</template>

<script>
import { accountProfile, avatarCandidates } from 'src/utils/avatar'

export default {
  name: 'profileAvatar',
  inheritAttrs: false,
  props: {
    // Full account record; its posting metadata is parsed when `profile` is not given.
    account: { type: Object, default: null },
    // Already-parsed `posting_json_metadata.profile`.
    profile: { type: Object, default: null },
    username: { type: String, default: '' },
    size: { type: String, default: 'small' },
    alt: { type: String, default: '' }
  },
  data () {
    return {
      stage: 0
    }
  },
  computed: {
    profileData () {
      return this.profile || accountProfile(this.account)
    },
    name () {
      return this.username || (this.account && this.account.name) || ''
    },
    candidates () {
      return avatarCandidates(this.profileData, this.name, this.size)
    },
    src () {
      return this.candidates[Math.min(this.stage, this.candidates.length - 1)]
    }
  },
  watch: {
    name () {
      this.stage = 0
    },
    size () {
      this.stage = 0
    },
    profileData () {
      this.stage = 0
    }
  },
  methods: {
    advance () {
      if (this.stage < this.candidates.length - 1) this.stage += 1
    }
  }
}
</script>
