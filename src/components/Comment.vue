<template>
  <article
    class="comment"
    :class="{ 'comment--nested': depth > 1, 'comment--root': depth === 1 }"
    :style="{ '--indent': indentLevel }"
  >
    <header class="comment__header">
      <router-link :to="linkAccount(comment.author)" class="comment__avatar" :aria-label="$t('comment.viewProfileAria', { account: comment.author })">
        <q-avatar size="26px">
          <profile-avatar :account="authorAccount" :username="comment.author" :alt="$t('comment.avatarAlt', { account: comment.author })" />
        </q-avatar>
      </router-link>
      <router-link :to="linkAccount(comment.author)" class="comment__author">@{{ comment.author }}</router-link>
      <span class="comment__rep" :title="$t('comment.reputationTitle', { reputation })">{{ reputation }}</span>
      <span class="comment__dot">·</span>
      <router-link
        :to="linkPost(comment.author, comment.permlink)"
        class="comment__time-link"
        :title="$t('comment.viewCreatedTitle', { created: comment.created })"
        :aria-label="$t('comment.viewAria', { account: comment.author })"
      >
        <time class="comment__time" :datetime="comment.created">{{ timeDelta(comment.created) }}</time>
      </router-link>
      <template v-if="isEdited">
        <span class="comment__dot">·</span>
        <router-link
          :to="revisionLink"
          class="comment__edited-link"
          :title="$t('comment.editedTitle', { time: revisionTime })"
          :aria-label="$t('comment.revisionAria', { time: revisionTime })"
        >
          {{ $t('comment.edited') }}
        </router-link>
      </template>
      <span v-if="comment.children" class="comment__reply-count">
        {{ $t('comment.replies', { count: comment.children }) }}
      </span>
      <button
        v-if="comment.children"
        type="button"
        class="comment__collapse"
        :aria-expanded="collapsed ? 'false' : 'true'"
        :aria-label="collapsed ? $t('comment.expandThread') : $t('comment.collapseThread')"
        :title="collapsed ? $t('comment.expandThread') : $t('comment.collapseThread')"
        @click="$emit('toggle-collapse')"
      >
        <q-icon :name="collapsed ? 'expand_more' : 'expand_less'" size="14px" aria-hidden="true" />
      </button>
      <q-badge v-if="comment.stats && comment.stats.hide" color="grey-9" class="comment__flag">{{ $t('comment.flagHidden') }}</q-badge>
      <q-badge v-else-if="comment.stats && comment.stats.gray" color="grey-9" class="comment__flag">{{ $t('comment.flagGray') }}</q-badge>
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

    <button
      v-if="collapsed"
      type="button"
      class="comment__collapsed"
      @click="$emit('toggle-collapse')"
    >
      <q-icon name="expand_more" size="15px" aria-hidden="true" />
      {{ $t('comment.showReplies', { count: hiddenReplies || comment.children }) }}
    </button>

    <render
      v-if="!collapsed && !moderationCollapsed"
      :input="comment.body"
      class="postbody comment__body"
      :lang="contentLanguage || null"
      :dir="contentDirection"
      :links-disabled="moderationQuarantine"
      :hide-media="moderationQuarantine"
    />

    <post-footer v-if="!collapsed && !moderationCollapsed" :post="comment" compact class="comment__footer" @posted="$emit('posted')" />
  </article>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import render from 'components/Render.vue'
import dayjs from 'src/utils/dayjs'
import { formatReputation } from 'src/services/comments'
import { CONTENT_LAYER } from 'src/services/moderation/moderationContent'
import { contentLanguage as resolveContentLanguage, languageDirection } from 'src/utils/contentLanguage'
import moderation from 'src/mixins/moderation'
import ProfileAvatar from 'components/ProfileAvatar.vue'

export default {
  name: 'comment',
  emits: ['posted', 'toggle-collapse'],
  mixins: [moderation],
  components: {
    ProfileAvatar,
    render,
    ModerationNotice: defineAsyncComponent(() => import('components/moderation/ModerationNotice.vue')),
    postFooter: defineAsyncComponent(() => import('components/PostFooter.vue'))
  },
  props: {
    comment: { type: Object, required: true },
    depth: { type: Number, default: 1 },
    forceShow: { type: Boolean, default: false },
    collapsed: { type: Boolean, default: false },
    hiddenReplies: { type: Number, default: 0 }
  },
  computed: {
    authorAccount () {
      return this.$hiveStore?.accounts?.[this.comment.author] || null
    },
    contentLanguage () {
      return resolveContentLanguage(this.comment)
    },
    contentDirection () {
      return this.contentLanguage ? languageDirection(this.contentLanguage) : 'auto'
    },
    moderation () {
      return this.moderationDecision({
        author: this.comment.author,
        post: this.comment,
        surface: 'comment',
        itemKey: this.comment.author + '/' + this.comment.permlink
      })
    },
    forceShowProtected () {
      return (this.moderation.reasons || []).some(reason =>
        reason.layer === CONTENT_LAYER.SAFETY_FLOOR || reason.layer === CONTENT_LAYER.BLOCKED_LINK
      )
    },
    moderationQuarantine () {
      return (this.moderation.reasons || []).some(reason =>
        reason.layer === CONTENT_LAYER.SAFETY_FLOOR
      )
    },
    moderationCollapsed () {
      // "Show hidden or flagged comments" is a convenience filter. It must not
      // bypass the phishing safety floor or a blocked phishing link; those keep
      // their own per-item "Show anyway" action.
      if (this.forceShow && !this.forceShowProtected) return false
      return this.moderation.display === 'collapse' || this.moderation.display === 'hide'
    },
    reputation () {
      return formatReputation(this.comment.author_reputation)
    },
    isEdited () {
      const created = this.comment && this.comment.created
      const updated = this.comment && (this.comment.updated || this.comment.last_update)
      if (!created || !updated) return false
      return Math.abs(dayjs.utc(updated).diff(dayjs.utc(created), 'minutes')) > 1
    },
    revisionLink () {
      return '/@' + this.comment.author + '/' + this.comment.permlink + '/revisions'
    },
    revisionTime () {
      const updated = this.comment && (this.comment.updated || this.comment.last_update)
      return updated ? dayjs.utc(updated).format('D MMM YYYY, HH:mm') + ' UTC' : ''
    },
    indentLevel () {
      return Math.min(Math.max((this.depth || 1) - 1, 0), 4)
    }
  },
  methods: {
    linkAccount (author) { return '/@' + author },
    linkPost (author, permlink) { return '/@' + author + '/' + permlink },
    timeDelta (timestamp) {
      const now = dayjs.utc()
      const stamp = dayjs.utc(timestamp)
      return dayjs.duration(stamp.diff(now, 'minutes'), 'minutes').humanize(true)
    }
  }
}
</script>

<style scoped>
.comment {
  padding: 0.85rem 0;
}

.comment--root + .comment--root {
  border-top: 1px solid var(--border-subtle);
}

.comment--nested {
  margin-left: calc(var(--indent) * 16px);
  padding-left: 12px;
  border-left: 2px solid color-mix(in srgb, var(--c-primary) 28%, transparent);
}

.comment__header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem;
  min-width: 0;
  font-size: var(--fs-xs);
  color: var(--c-text-subtle);
}

.comment__avatar {
  display: inline-flex;
  flex: none;
}

.comment__author {
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--c-text);
}

.comment__rep {
  padding: 0 0.3rem;
  border-radius: 3px;
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.comment__dot {
  color: var(--c-text-faint);
}

.comment__time-link {
  color: inherit;
  text-decoration: none;
}

.comment__time-link:hover .comment__time {
  color: var(--c-text);
  text-decoration: underline;
  text-underline-offset: 0.14em;
}

.comment__edited-link {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.comment__edited-link:hover,
.comment__edited-link:focus-visible {
  color: var(--c-link-hover);
  text-decoration: underline;
  text-underline-offset: 0.14em;
}

.comment__reply-count {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.comment__collapse {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--c-text-faint);
  cursor: pointer;
}

.comment__collapse:hover,
.comment__collapse:focus-visible {
  background: color-mix(in srgb, var(--c-link) 10%, transparent);
  color: var(--c-link-hover);
}

.comment__collapsed {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin: 0.45rem 0 0.2rem 2.15rem;
  padding: 0.25rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  color: var(--c-text-muted);
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
  cursor: pointer;
}

.comment__collapsed:hover,
.comment__collapsed:focus-visible {
  border-color: color-mix(in srgb, var(--c-link) 38%, transparent);
  color: var(--c-link-hover);
}

.comment__flag {
  font-size: var(--fs-2xs);
}

.comment__body {
  margin: 0.4rem 0 0.1rem 2.15rem;
  font-size: var(--fs-base);
  line-height: 1.6;
  color: var(--c-text-soft);
}

.comment__body :deep(p:last-child) {
  margin-bottom: 0;
}

.comment__body :deep(img) {
  margin: 0.7em auto;
}

.comment__footer {
  margin-left: 2.15rem;
}

@media (max-width: 599px) {
  .comment {
    padding: 0.7rem 0;
  }

  .comment--nested {
    margin-left: calc(var(--indent) * 9px);
    padding-left: 8px;
  }

  .comment__body,
  .comment__footer {
    margin-left: 0;
    font-size: var(--fs-sm);
  }

  .comment__collapsed {
    margin-left: 0;
  }
}
</style>
