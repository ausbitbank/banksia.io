<template>
  <article class="sfc home-card" :style="{ '--sfc-accent': accentColor }">
    <header class="sfc-head">
      <router-link :to="{ name: 'account', params: { username: post.author } }" class="sfc-author">
        <q-avatar size="34px" class="sfc-avatar">{{ initial }}</q-avatar>
        <span class="sfc-author__meta">
          <span class="sfc-author__name">@{{ post.author }}</span>
          <span class="sfc-author__sub">
            <span v-if="resolvedFormat" class="sfc-format" :style="{ color: accentColor }">{{ resolvedFormat.label }}</span>
            <span aria-hidden="true">·</span>
            <time :datetime="post.created" :title="fullTime">{{ age }}</time>
            <span v-if="appBadge" class="sfc-app" :title="$t('shortFormCard.postedWith', { app: appBadge })">{{ appBadge }}</span>
            <span v-if="reason" class="sfc-reason">· {{ reason }}</span>
          </span>
        </span>
      </router-link>

      <q-btn flat dense round size="sm" icon="more_horiz" :aria-label="$t('shortFormCard.postActions')">
        <q-menu auto-close>
          <q-list dense class="sfc-menu">
            <q-item tag="a" clickable :href="externalUrl" target="_blank" rel="noopener noreferrer">
              <q-item-section avatar><q-icon name="open_in_new" size="18px" /></q-item-section>
              <q-item-section>{{ $t('shortFormCard.openOn', { app: resolvedFormat ? resolvedFormat.app : $t('shortFormCard.frontEnd') }) }}</q-item-section>
            </q-item>
            <q-item clickable @click="$emit('mute-author', post.author)">
              <q-item-section avatar><q-icon name="person_off" size="18px" /></q-item-section>
              <q-item-section>{{ $t('shortFormCard.muteAuthor', { author: post.author }) }}</q-item-section>
            </q-item>
            <q-item v-if="appId" clickable @click="$emit('mute-app', appId)">
              <q-item-section avatar><q-icon name="apps" size="18px" /></q-item-section>
              <q-item-section>{{ $t('shortFormCard.muteApp', { app: appLabel }) }}</q-item-section>
            </q-item>
            <q-item clickable @click="$emit('hide', post)">
              <q-item-section avatar><q-icon name="visibility_off" size="18px" /></q-item-section>
              <q-item-section>{{ $t('shortFormCard.hidePost') }}</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
      </q-btn>
    </header>

    <moderation-notice
      v-if="moderation.primary && moderation.display !== 'show'"
      :decision="moderation"
      compact
      :show-disclosure="moderationStore && moderationStore.shouldDisclose"
      @dismiss-disclosure="moderationMarkDisclosure"
      @show="moderationShowItem(moderation)"
      @show-author="moderationShowAuthor(moderation)"
      @hide-author="moderationHideAuthor(moderation)"
      @ignore-voter="moderationToggleIgnoredVoter"
    />

    <button v-if="preview && !moderationCollapsed" type="button" class="sfc-body" data-post-nav @click="$emit('open', post)">{{ preview }}</button>

    <short-form-media v-if="!moderationCollapsed" :items="media" :author="post.author" :linked="true" />

    <footer class="sfc-foot">
      <!-- The same control as blog posts: shows totals and your own vote, and
           opens the weight picker instead of voting at full weight directly. -->
      <vote
        class="sfc-vote"
        :votes="post.active_votes"
        :author="post.author"
        :permlink="post.permlink"
        @Voted="weight => $emit('voted', { post, weight })"
      />
      <button
        type="button"
        class="sfc-action"
        :title="repliesTitle"
        :aria-label="$t('shortFormCard.viewThreadAria', { count: replies })"
        @click="$emit('open', post)"
      >
        <q-icon name="mode_comment" size="16px" aria-hidden="true" />
        <span>{{ repliesLabel }}</span>
      </button>
      <reblog
        class="sfc-reblog"
        :author="post.author"
        :permlink="post.permlink"
        :reblogged="alreadyReblogged"
        @queued="$emit('reblog', post)"
      />
      <span v-if="payout" class="sfc-action sfc-action--static" :title="$t('shortFormCard.pendingPayout')">
        <q-icon name="paid" size="15px" aria-hidden="true" />
        <span>{{ payout }}</span>
      </span>
      <span v-if="duplicateLabel" class="sfc-dupe" :title="duplicateTitle">
        <q-icon name="content_copy" size="14px" aria-hidden="true" />
        {{ duplicateLabel }}
      </span>
      <span class="sfc-spacer" />
      <bookmark-button :post="post" />
      <q-btn flat dense no-caps size="sm" icon="open_in_new" :label="$t('shortFormCard.open')" data-post-nav @click="$emit('open', post)" />
    </footer>
  </article>
</template>

<script>
import { t } from 'src/i18n'
import dayjs from 'src/utils/dayjs'
import { postPayoutLabel } from 'src/services/post/posts'
import { getShortFormat, shortFormUrl, shortMedia, shortPreview } from 'src/services/shortForm/shortForm'
import { formatShortReplyCount } from 'src/services/shortForm/shortFormThreads'
import { appInfo } from 'src/services/shortForm/shortFormRank'
import ShortFormMedia from 'components/shortForm/ShortFormMedia.vue'
import Vote from 'components/Vote.vue'
import Reblog from 'components/Reblog.vue'
import BookmarkButton from 'components/BookmarkButton.vue'
import { defineAsyncComponent } from 'vue'
import moderation from 'src/mixins/moderation'

const DEFAULT_ACCENT = 'var(--c-link)'

export default {
  name: 'ShortFormCard',
  mixins: [moderation],
  components: {
    ShortFormMedia,
    Vote,
    Reblog,
    BookmarkButton,
    ModerationNotice: defineAsyncComponent(() => import('components/moderation/ModerationNotice.vue'))
  },
  props: {
    post: { type: Object, required: true },
    format: { type: Object, default: null },
    username: { type: String, default: null },
    reason: { type: String, default: '' }
  },
  emits: ['open', 'voted', 'reblog', 'mute-author', 'mute-app', 'hide'],
  computed: {
    moderation () {
      return this.moderationDecision({
        author: this.post.author,
        post: this.post,
        surface: 'feed',
        itemKey: this.post.author + '/' + this.post.permlink
      })
    },
    moderationCollapsed () {
      return this.moderation.display === 'collapse' || this.moderation.display === 'hide'
    },
    resolvedFormat () {
      return this.format || getShortFormat(this.post && this.post._format)
    },
    accentColor () {
      return (this.resolvedFormat && this.resolvedFormat.color) || DEFAULT_ACCENT
    },
    initial () {
      return String(this.post.author || '?').charAt(0).toUpperCase()
    },
    preview () {
      return shortPreview(this.post.body, 280)
    },
    media () {
      return shortMedia(this.post)
    },
    replies () {
      return Math.max(0, Number(this.post.children) || 0)
    },
    repliesLabel () {
      return formatShortReplyCount(this.replies)
    },
    repliesTitle () {
      return this.replies === 0
        ? t('shortFormCard.noRepliesTitle')
        : t('shortFormCard.viewThreadTitle', { count: this.replies })
    },
    payout () {
      const label = postPayoutLabel(this.post)
      return label === '0 HBD' ? '' : label
    },
    age () {
      return this.post.created ? dayjs.utc(this.post.created).fromNow() : ''
    },
    fullTime () {
      return this.post.created ? dayjs.utc(this.post.created).format('D MMM YYYY, HH:mm') : ''
    },
    app () {
      return appInfo(this.post)
    },
    appId () {
      return this.app.id
    },
    appLabel () {
      return this.app.label || this.app.id
    },
    /** Only foreign apps get a badge; the format's own client is implicit. */
    appBadge () {
      return this.app.id && !this.app.native ? this.app.label : ''
    },
    duplicateLabel () {
      const count = Number(this.post._dupeCount) || 1
      const extra = count - 1
      const formats = (Array.isArray(this.post._dupeFormats) ? this.post._dupeFormats : [])
        .filter(id => id && id !== (this.resolvedFormat && this.resolvedFormat.id))
        .map(id => (getShortFormat(id) || {}).label)
        .filter(Boolean)
      const parts = []
      if (extra > 0) parts.push(t('shortFormCard.duplicateCount', { count: extra }))
      if (formats.length) parts.push(t('shortFormCard.alsoIn', { formats: formats.join(', ') }))
      return parts.join(' · ')
    },
    duplicateTitle () {
      const authors = Array.isArray(this.post._dupeAuthors) ? this.post._dupeAuthors : []
      return authors.length > 1
        ? t('shortFormCard.sameTextAuthors', { authors: authors.join(', @') })
        : t('shortFormCard.repeatedText')
    },
    /** Reflect a reblog already on chain rather than relying on local state. */
    alreadyReblogged () {
      if (!this.username) return false
      const voter = String(this.username).toLowerCase()
      return this.rebloggers.some(name => String(name).toLowerCase() === voter)
    },
    rebloggers () {
      return Array.isArray(this.post.reblogged_by) ? this.post.reblogged_by : []
    },
    externalUrl () {
      return shortFormUrl(this.post, this.resolvedFormat && this.resolvedFormat.id)
    }
  }
}
</script>

<style scoped>
.sfc {
  padding: var(--space-3) var(--space-3) var(--space-2);
  border: 1px solid var(--border-subtle);
  border-left: 3px solid var(--sfc-accent, var(--c-link));
  transition: border-color 0.15s ease;
}

.sfc:hover {
  border-color: color-mix(in srgb, var(--c-text) 16%, transparent);
}

.sfc-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.sfc-author {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  color: var(--c-text);
  text-decoration: none;
}

.sfc-author:hover {
  color: var(--c-link-hover);
  text-decoration: none;
}

.sfc-avatar {
  flex: none;
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  font-weight: 700;
}

.sfc-author__meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.25;
}

.sfc-author__name {
  overflow: hidden;
  font-size: var(--fs-sm);
  font-weight: 700;
  text-overflow: ellipsis;
}

.sfc-author__sub {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.sfc-format {
  font-weight: 700;
}

.sfc-app {
  padding: 0 0.35rem;
  border: 1px solid var(--c-overlay-strong);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: 0.68rem;
  line-height: 1.35;
}

.sfc-reason {
  color: var(--c-info);
}

.sfc-body {
  display: block;
  width: 100%;
  margin: var(--space-2) 0 0;
  padding: 0;
  border: 0;
  background: none;
  color: var(--c-text-soft);
  font: inherit;
  font-size: var(--fs-base);
  line-height: 1.55;
  text-align: left;
  white-space: pre-line;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.sfc-body:focus-visible {
  outline: 2px solid var(--c-primary);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

.sfc-body:hover {
  color: var(--c-text-strong);
}

.sfc-foot {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
  margin-top: var(--space-2);
  padding-top: var(--space-1);
  border-top: 1px solid var(--border-subtle);
}

/* Give the shared vote and reblog controls the same compact rhythm as the
   card's own action buttons. */
.sfc-foot :deep(.vote-control),
.sfc-foot :deep(.reblog-btn) {
  flex: none;
}

.sfc-action {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 32px;
  padding: 0.2rem 0.5rem;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.sfc-action:hover {
  background: color-mix(in srgb, var(--c-link) 10%, transparent);
  color: var(--c-text);
}

.sfc-action--static {
  cursor: default;
}

.sfc-action--static:hover {
  background: transparent;
  color: var(--c-text-subtle);
}

.sfc-dupe {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.15rem 0.45rem;
  border-radius: var(--radius-pill);
  background: var(--c-overlay-weak);
  color: var(--c-text-subtle);
  font-size: 0.72rem;
  cursor: help;
}

.sfc-spacer {
  flex: 1;
}

.sfc-menu {
  min-width: 220px;
}
</style>
