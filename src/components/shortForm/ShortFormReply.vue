<template>
  <article class="sfr home-card" :class="{ 'sfr--nested': node.depth > 0 }" :data-depth="node.depth">
    <header class="sfr-head">
      <div class="sfr-head__ident">
        <router-link :to="{ name: 'account', params: { username: reply.author } }" class="sfr-author">
          @{{ reply.author }}
        </router-link>
        <time class="sfr-time" :datetime="reply.created" :title="fullTime">{{ age }}</time>
      </div>
      <div class="sfr-actions">
        <q-btn
          v-if="hasChildren"
          flat
          dense
          no-caps
          size="sm"
          :icon="collapsed ? 'expand_more' : 'expand_less'"
          :label="collapsed ? hiddenLabel : $t('shortFormReply.hideReplies')"
          :aria-expanded="!collapsed"
          :aria-label="$t(collapsed ? 'shortFormReply.showRepliesAria' : 'shortFormReply.hideRepliesAria', { count: descendantCount })"
          @click="collapsed = !collapsed"
        />
        <q-btn
          flat
          dense
          no-caps
          size="sm"
          icon="reply"
          :label="$t('shortFormReply.reply')"
          :aria-label="$t('shortFormReply.replyToAria', { author: reply.author })"
          @click="$emit('reply', reply)"
        />
        <q-btn
          flat
          dense
          no-caps
          size="sm"
          icon="open_in_new"
          :label="$t('shortFormReply.view')"
          :aria-label="$t('shortFormReply.viewReplyAria', { author: reply.author })"
          :to="{ name: 'post', params: { author: reply.author, permlink: reply.permlink } }"
        />
      </div>
    </header>

    <moderation-notice
      v-if="moderation.primary"
      :decision="moderation"
      compact
      :show-disclosure="moderationStore && moderationStore.shouldDisclose"
      class="sfr-moderation"
      @dismiss-disclosure="moderationMarkDisclosure"
      @show="moderationShowItem(moderation)"
      @show-author="moderationShowAuthor(moderation)"
      @hide-author="moderationHideAuthor(moderation)"
      @ignore-voter="moderationToggleIgnoredVoter"
    />

    <template v-if="!moderationCollapsed">
      <div class="sfr-body">
        <render :input="reply.body" />
      </div>
      <short-form-media :items="media" :author="reply.author" />

      <footer class="sfr-foot">
        <vote
          class="sfr-vote"
          :votes="reply.active_votes"
          :author="reply.author"
          :permlink="reply.permlink"
          @Voted="weight => $emit('voted', { reply, weight })"
        />
        <span v-if="hasChildren" class="sfr-count" :title="$t('shortFormReply.threadRepliesTitle', { count: descendantCount })">
          <q-icon name="mode_comment" size="14px" aria-hidden="true" />
          {{ countLabel }}
        </span>
      </footer>
    </template>

    <ol v-if="!collapsed && !moderationCollapsed && hasChildren" class="sfr-children">
      <li v-for="child in node.children" :key="child.key" class="sfr-children__item">
        <short-form-reply
          :node="child"
          @reply="$emit('reply', $event)"
          @voted="$emit('voted', $event)"
        />
      </li>
    </ol>
  </article>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { t } from 'src/i18n'
import dayjs from 'src/utils/dayjs'
import { shortMedia } from 'src/services/shortForm/shortForm'
import { countThreadReplies, formatShortReplyCount } from 'src/services/shortForm/shortFormThreads'
import ShortFormMedia from 'components/shortForm/ShortFormMedia.vue'
import Vote from 'components/Vote.vue'
import moderation from 'src/mixins/moderation'

const Render = defineAsyncComponent(() => import('components/Render.vue'))

export default {
  name: 'ShortFormReply',
  mixins: [moderation],
  components: {
    Render,
    ShortFormMedia,
    Vote,
    ModerationNotice: defineAsyncComponent(() => import('components/moderation/ModerationNotice.vue'))
  },
  props: {
    node: { type: Object, required: true }
  },
  emits: ['reply', 'voted'],
  data () {
    return {
      collapsed: false
    }
  },
  computed: {
    reply () {
      return this.node.reply
    },
    moderation () {
      return this.moderationDecision({
        author: this.reply.author,
        post: this.reply,
        surface: 'comment',
        itemKey: this.reply.author + '/' + this.reply.permlink
      })
    },
    moderationCollapsed () {
      return this.moderation.display === 'collapse' || this.moderation.display === 'hide'
    },
    media () {
      return shortMedia(this.reply, { limit: 2 })
    },
    hasChildren () {
      return Array.isArray(this.node.children) && this.node.children.length > 0
    },
    descendantCount () {
      return countThreadReplies(this.node)
    },
    countLabel () {
      return formatShortReplyCount(this.descendantCount)
    },
    hiddenLabel () {
      return this.descendantCount === 1
        ? t('shortFormReply.replyCountOne', { countLabel: this.countLabel })
        : t('shortFormReply.replyCountMany', { countLabel: this.countLabel })
    },
    age () {
      return this.reply.created ? dayjs.utc(this.reply.created).fromNow() : ''
    },
    fullTime () {
      return this.reply.created ? dayjs.utc(this.reply.created).format('D MMM YYYY, HH:mm') : ''
    }
  }
}
</script>

<style scoped>
.sfr {
  padding: var(--space-2) var(--space-3);
  border-left: 3px solid color-mix(in srgb, var(--c-link) 45%, transparent);
}

.sfr--nested {
  border-left-color: color-mix(in srgb, var(--c-text) 14%, transparent);
}

.sfr-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.sfr-head__ident {
  display: inline-flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
  flex-wrap: wrap;
}

.sfr-author {
  color: var(--c-text);
  font-weight: 700;
  text-decoration: none;
  overflow-wrap: anywhere;
}

.sfr-author:hover {
  color: var(--c-link-hover);
  text-decoration: none;
}

.sfr-time {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.sfr-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.1rem;
  flex-wrap: wrap;
}

.sfr-actions :deep(.q-btn) {
  font-size: var(--fs-2xs);
}

.sfr-moderation {
  margin-top: var(--space-1);
}

.sfr-body {
  margin-top: 0.35rem;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.sfr-foot {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-top: var(--space-1);
}

.sfr-vote {
  flex: none;
}

.sfr-count {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.sfr-children {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: var(--space-2) 0 0;
  padding: 0 0 0 0.7rem;
  border-left: 2px solid var(--border-subtle);
  list-style: none;
}

.sfr-children__item {
  min-width: 0;
}

@media (max-width: 599px) {
  .sfr {
    padding: var(--space-2);
  }

  .sfr-children {
    padding-left: 0.45rem;
    margin-left: 0;
  }
}
</style>
