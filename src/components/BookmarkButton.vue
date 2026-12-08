<template>
  <q-btn
    class="bookmark-btn"
    :class="{ 'bookmark-btn--active': saved }"
    :flat="!label"
    :outline="label"
    :dense="!label"
    :round="!label"
    no-caps
    :icon="saved ? 'bookmark' : 'bookmark_border'"
    :label="label ? (saved ? 'Saved' : 'Save') : undefined"
    :aria-label="ariaLabel"
    :title="ariaLabel"
    :aria-pressed="saved ? 'true' : 'false'"
    @click.stop.prevent="toggle"
  />
</template>

<script>
import {
  bookmarkKey,
  bookmarkState,
  bookmarkScope,
  setBookmarkScope,
  toggleBookmark
} from 'src/services/bookmarks'

export default {
  name: 'BookmarkButton',
  props: {
    post: { type: Object, required: true },
    label: { type: Boolean, default: false }
  },
  computed: {
    viewer () {
      return this.$hiveStore?.user?.username || ''
    },
    key () {
      return bookmarkKey(this.post)
    },
    saved () {
      if (!this.key || bookmarkState.scope !== bookmarkScope(this.viewer)) return false
      return bookmarkState.items.some(item => item.key === this.key)
    },
    ariaLabel () {
      const title = String(this.post?.title || this.post?.permlink || 'this post').slice(0, 90)
      return (this.saved ? 'Remove from saved: ' : 'Save for later: ') + title
    }
  },
  watch: {
    viewer () {
      setBookmarkScope(this.viewer)
    }
  },
  created () {
    setBookmarkScope(this.viewer)
  },
  methods: {
    toggle () {
      if (!this.key) return
      const saved = toggleBookmark(this.viewer, this.post)
      this.$q.notify({
        type: 'positive',
        message: saved ? 'Saved to your reading list' : 'Removed from saved',
        actions: saved
          ? [{ label: 'View list', color: 'white', handler: () => this.$router.push('/saved') }]
          : undefined,
        timeout: saved ? 4000 : 1800
      })
    }
  }
}
</script>

<style scoped>
.bookmark-btn.q-btn {
  min-height: 30px;
  color: var(--c-text-muted);
}

.bookmark-btn.q-btn:hover {
  color: var(--c-link-hover);
}

.bookmark-btn--active.q-btn {
  color: var(--c-link-hover);
}

.bookmark-btn--active.q-btn .q-icon {
  color: var(--c-link);
}
</style>
