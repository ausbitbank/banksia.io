<template>
  <q-page class="sfp">
    <div class="sfp-wrap">
      <nav class="sfp-back" :aria-label="$t('shortFormPost.breadcrumbAria')">
        <router-link :to="{ name: 'short-form', params: { formatId } }">
          <q-icon name="arrow_back" size="15px" aria-hidden="true" /> {{ format ? format.label : $t('shortFormPost.shortPosts') }}
        </router-link>
      </nav>

      <h1 class="sr-only">{{ post ? (post.title || $t('shortFormPost.headingOn', { author: post.author, format: format ? format.label : 'Hive' })) : $t('shortFormPost.shortPost') }}</h1>

      <data-notice
        v-if="error"
        variant="error"
        :message="error"
        :action-label="$t('shortFormPost.retry')"
        @action="load()"
      />

      <div v-if="loading && !post" class="sfp-loading" aria-hidden="true">
        <q-skeleton type="rect" height="180px" />
        <q-skeleton type="rect" height="120px" />
      </div>

      <template v-else-if="post">
        <article class="sfp-post home-card" :style="{ '--sfp-accent': format ? format.color : 'var(--c-link)' }">
          <header class="sfp-post__head">
            <router-link :to="{ name: 'account', params: { username: post.author } }" class="sfp-author">
              <q-avatar size="40px" class="sfp-avatar">{{ initial }}</q-avatar>
              <span>
                <span class="sfp-author__name">@{{ post.author }}</span>
                <span class="sfp-author__time">
                  <time :datetime="post.created" :title="fullTime">{{ age }}</time>
                  <span v-if="format" aria-hidden="true"> · </span>
                  <span v-if="format">{{ $t('shortFormPost.formatOn', { format: format.label, app: format.app }) }}</span>
                </span>
              </span>
            </router-link>
            <q-btn flat dense no-caps size="sm" icon="open_in_new" :href="externalUrl" target="_blank" rel="noopener noreferrer" />
          </header>

          <moderation-notice
            v-if="postModeration.primary"
            :decision="postModeration"
            :show-disclosure="moderationStore && moderationStore.shouldDisclose"
            class="sfp-moderation"
            @dismiss-disclosure="moderationMarkDisclosure"
            @show="moderationShowItem(postModeration)"
            @show-author="moderationShowAuthor(postModeration)"
            @hide-author="moderationHideAuthor(postModeration)"
            @ignore-voter="moderationToggleIgnoredVoter"
          />

          <template v-if="!isModerationCollapsed(postModeration)">
            <div class="sfp-post__body">
              <render :input="post.body" />
            </div>

            <short-form-media :items="media" :author="post.author" linked />

            <PollCard v-if="isPoll" :post="post" :metadata="postMetadata" anchor-id="short-form-poll" compact />

            <footer class="sfp-post__foot">
              <vote
                quick-vote
                :votes="post.active_votes"
                :author="post.author"
                :permlink="post.permlink"
                @Voted="weight => onVoted(weight)"
              />
              <reblog :author="post.author" :permlink="post.permlink" :reblogged="alreadyReblogged" />
              <sats-zap-button :account="post.author" :permlink="post.permlink" compact />
              <span class="sfp-action sfp-action--static" :title="$t('shortFormPost.replies', { count: replies.length })">
                <q-icon name="mode_comment" size="16px" aria-hidden="true" /> {{ $t('shortFormPost.replies', { count: replyCountLabel }) }}
              </span>
              <span class="sfp-action sfp-action--static">
                <q-icon name="paid" size="15px" aria-hidden="true" /> {{ payout }}
              </span>
              <span class="sfp-flex" />
              <bookmark-button :post="post" />
              <q-btn flat dense no-caps size="sm" icon="code" :label="$t('shortFormPost.rawPost')" :to="{ name: 'post', params: { author: post.author, permlink: post.permlink } }" />
            </footer>

            <p v-if="container" class="sfp-container-note">
              {{ $t('shortFormPost.partOfContainer') }}
              <router-link :to="{ name: 'post', params: { author: container.author, permlink: container.permlink } }">
                @{{ container.author }}/{{ container.permlink }}
              </router-link>
            </p>
          </template>
        </article>

        <section class="sfp-reply home-card" aria-labelledby="sfp-reply-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">{{ $t('shortFormPost.postingKey') }}</div>
              <h2 id="sfp-reply-title" class="home-panel__title">
                {{ $t('shortFormPost.replyTo', { author: replyParent ? replyParent.author : post.author }) }}
              </h2>
            </div>
            <q-btn v-if="replyParent" flat dense no-caps size="sm" :label="$t('common.cancel')" @click="replyParent = null" />
          </div>
          <div v-if="!loggedInUser" class="sfp-reply__locked">
            <q-icon name="lock" size="16px" aria-hidden="true" />
            {{ $t('shortFormPost.loginToReply') }}
          </div>
          <form v-else class="sfp-reply__form" @submit.prevent="submitReply()">
            <textarea
              ref="reply"
              v-model="replyBody"
              class="sfp-reply__input"
              rows="3"
              maxlength="1000"
              :placeholder="replyParent ? $t('shortFormPost.replyMentionPlaceholder', { author: replyParent.author }) : $t('shortFormPost.replyPlaceholder', { account: loggedInUser })"
              :aria-label="$t('shortFormPost.replyAria')"
              @paste="onImagePaste"
              @dragover.prevent
              @drop="onImageDrop"
            />
            <div class="sfp-reply__foot">
              <span v-if="replyDraftLabel" class="sfp-reply__draft" role="status">{{ replyDraftLabel }}</span>
              <span class="sfp-reply__count">{{ 1000 - replyBody.length }}</span>
              <q-btn
                v-if="showReplyDraftControls"
                flat
                dense
                no-caps
                size="sm"
                icon="delete_outline"
                :label="$t('shortFormPost.discardDraft')"
                :aria-label="$t('shortFormPost.discardDraftAria')"
                @click="discardReplyDraft"
              />
              <image-upload-button ref="imageUpload" @before-pick="captureSelection" @insert="insertUploadedImages" />
              <q-btn unelevated no-caps color="primary" type="submit" icon="send" :label="$t('shortFormPost.queueReply')" :disable="!replyBody.trim() || replyBody.length > 1000" />
            </div>
          </form>
        </section>

        <section class="sfp-replies" aria-labelledby="sfp-replies-title">
          <h2 id="sfp-replies-title" class="sfp-replies__title" :aria-label="$t('shortFormPost.replies', { count: replies.length })">
            {{ $t('shortFormPost.repliesHeading', { count: replyCountLabel }) }}
          </h2>
          <ol v-if="threadNodes.length" class="sfp-replies__list">
            <li v-for="node in threadNodes" :key="node.key" class="sfp-thread-node">
              <short-form-reply
                :node="node"
                @reply="replyTo"
                @voted="onReplyVoted"
              />
            </li>
          </ol>
          <p v-else class="sfp-empty">{{ $t('shortFormPost.noReplies') }}</p>
        </section>
      </template>

      <div v-else-if="!error" class="sfp-empty">
        <q-icon name="search_off" size="26px" aria-hidden="true" />
        <p>{{ $t('shortFormPost.notFound') }}</p>
      </div>
    </div>
  </q-page>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import dayjs from 'src/utils/dayjs'
import { setPageMeta, stripHtml } from 'src/utils/pageMeta'
import { postMetadata, postPayoutLabel } from 'src/services/post/posts'
import { isPollPost } from 'src/services/polls'
import {
  fetchShortFormPost,
  getShortFormat,
  shortFormQueueItem,
  shortFormQueueSummary,
  shortFormUrl,
  shortMedia
} from 'src/services/shortForm/shortForm'
import { loadShortFormPrefs, markSeen, saveShortFormPrefs } from 'src/services/shortForm/shortFormPrefs'
import { buildShortFormThreads, formatShortReplyCount } from 'src/services/shortForm/shortFormThreads'
import { clearQuickDraft, quickDraftScope, readQuickDraft, writeQuickDraft } from 'src/services/quickDrafts'
import DataNotice from 'components/ui/DataNotice.vue'
import ImageUploadButton from 'components/ImageUploadButton.vue'
import ShortFormMedia from 'components/shortForm/ShortFormMedia.vue'
import ShortFormReply from 'components/shortForm/ShortFormReply.vue'
import PollCard from 'components/PollCard.vue'
import { imageFilesFromTransfer, insertImageMarkdown } from 'src/utils/media'
import Vote from 'components/Vote.vue'
import SatsZapButton from 'components/lightning/SatsZapButton.vue'
import Reblog from 'components/Reblog.vue'
import BookmarkButton from 'components/BookmarkButton.vue'
import moderation from 'src/mixins/moderation'
import { t } from 'src/i18n'

const Render = defineAsyncComponent(() => import('components/Render.vue'))

export default {
  name: 'ShortFormPost',
  mixins: [moderation],
  components: {
    DataNotice,
    ImageUploadButton,
    Render,
    ShortFormMedia,
    ShortFormReply,
    Vote,
    Reblog,
    SatsZapButton,
    BookmarkButton,
    PollCard,
    ModerationNotice: defineAsyncComponent(() => import('components/moderation/ModerationNotice.vue'))
  },
  props: {
    formatId: { type: String, required: true },
    author: { type: String, required: true },
    permlink: { type: String, required: true }
  },
  data () {
    return {
      post: null,
      replies: [],
      container: null,
      loading: true,
      error: null,
      replyBody: '',
      replyParent: null,
      savedSelection: null,
      replyDraftSaved: false,
      replyDraftRestored: false,
      replyDraftSavedAt: 0,
      replyDraftTimer: null,
      suppressReplyDraftWatch: false
    }
  },
  computed: {
    format () {
      return getShortFormat(this.formatId)
    },
    postModeration () {
      if (!this.post) return { display: 'show', primary: null, reasons: [], overrides: [] }
      return this.moderationDecision({
        author: this.post.author,
        post: this.post,
        surface: 'post',
        itemKey: this.post.author + '/' + this.post.permlink
      })
    },
    threadNodes () {
      return buildShortFormThreads(this.replies, {
        rootAuthor: this.post && this.post.author,
        rootPermlink: this.post && this.post.permlink
      })
    },
    replyCountLabel () {
      return formatShortReplyCount(this.replies.length)
    },
    replyDraftScope () {
      if (!this.loggedInUser || !this.post) return ''
      const target = this.replyParent || this.post
      return quickDraftScope({
        kind: 'comment',
        account: this.loggedInUser,
        parentAuthor: target.author,
        parentPermlink: target.permlink
      })
    },
    replyDraftLabel () {
      if (!this.replyBody.trim()) return ''
      if (this.replyDraftRestored) return t('shortFormPost.draftRestored')
      if (this.replyDraftSaved) return t('shortFormPost.draftSaved')
      return ''
    },
    showReplyDraftControls () {
      return Boolean(this.replyBody.trim()) && (this.replyDraftSaved || this.replyDraftRestored)
    },
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    initial () {
      return String(this.post && this.post.author || '?').charAt(0).toUpperCase()
    },
    media () {
      return this.post ? shortMedia(this.post) : []
    },
    postMetadata () {
      return postMetadata(this.post)
    },
    isPoll () {
      return isPollPost(this.postMetadata)
    },
    votes () {
      const stats = this.post && this.post.stats
      if (stats && Number.isFinite(Number(stats.total_votes))) return stats.total_votes
      return this.post && Array.isArray(this.post.active_votes) ? this.post.active_votes.length : 0
    },
    payout () {
      return this.post ? postPayoutLabel(this.post) : ''
    },
    age () {
      return this.post && this.post.created ? dayjs.utc(this.post.created).fromNow() : ''
    },
    fullTime () {
      return this.post && this.post.created ? dayjs.utc(this.post.created).format('D MMM YYYY, HH:mm') : ''
    },
    /** Reflect an existing reblog from the chain instead of local state. */
    alreadyReblogged () {
      if (!this.post || !this.loggedInUser) return false
      const list = Array.isArray(this.post.reblogged_by) ? this.post.reblogged_by : []
      const voter = String(this.loggedInUser).toLowerCase()
      return list.some(name => String(name).toLowerCase() === voter)
    },
    externalUrl () {
      return shortFormUrl(this.post, this.formatId)
    }
  },
  watch: {
    permlink: {
      immediate: true,
      handler () {
        this.load()
      }
    },
    replyDraftScope (next, previous) {
      if (previous && this.replyBody.trim()) this.saveReplyDraftFor(previous)
      this.loadReplyDraft()
    },
    replyBody () {
      if (this.suppressReplyDraftWatch) return
      this.replyDraftRestored = false
      this.scheduleReplyDraftSave()
    }
  },
  mounted () {
    this.loadReplyDraft()
  },
  beforeUnmount () {
    this.cancelReplyDraftTimer()
    if (this.replyDraftScope && this.replyBody.trim()) this.saveReplyDraftFor(this.replyDraftScope)
  },
  methods: {
    cancelReplyDraftTimer () {
      if (this.replyDraftTimer) {
        clearTimeout(this.replyDraftTimer)
        this.replyDraftTimer = null
      }
    },
    loadReplyDraft () {
      this.cancelReplyDraftTimer()
      const draft = this.replyDraftScope ? readQuickDraft(this.replyDraftScope) : null
      this.suppressReplyDraftWatch = true
      this.replyBody = draft ? draft.body : ''
      this.replyDraftSaved = Boolean(draft)
      this.replyDraftRestored = Boolean(draft)
      this.replyDraftSavedAt = draft ? draft.updatedAt : 0
      this.$nextTick(() => {
        this.suppressReplyDraftWatch = false
      })
    },
    scheduleReplyDraftSave () {
      if (!this.replyDraftScope) return
      this.cancelReplyDraftTimer()
      this.replyDraftTimer = setTimeout(() => {
        this.replyDraftTimer = null
        this.saveReplyDraft()
      }, 300)
    },
    saveReplyDraftFor (scope) {
      if (!scope) return null
      const draft = writeQuickDraft(scope, this.replyBody)
      if (scope === this.replyDraftScope) {
        this.replyDraftSaved = Boolean(draft)
        this.replyDraftSavedAt = draft ? draft.updatedAt : 0
        if (!draft) this.replyDraftRestored = false
      }
      return draft
    },
    saveReplyDraft () {
      return this.saveReplyDraftFor(this.replyDraftScope)
    },
    discardReplyDraft () {
      this.cancelReplyDraftTimer()
      if (this.replyDraftScope) clearQuickDraft(this.replyDraftScope)
      this.suppressReplyDraftWatch = true
      this.replyBody = ''
      this.replyDraftSaved = false
      this.replyDraftRestored = false
      this.replyDraftSavedAt = 0
      this.$nextTick(() => {
        this.suppressReplyDraftWatch = false
      })
    },
    clearReplyDraftAfterQueue (scope) {
      this.cancelReplyDraftTimer()
      if (scope) clearQuickDraft(scope)
      this.suppressReplyDraftWatch = true
      this.replyBody = ''
      this.replyDraftSaved = false
      this.replyDraftRestored = false
      this.replyDraftSavedAt = 0
      this.$nextTick(() => {
        this.suppressReplyDraftWatch = false
      })
    },
    async load () {
      this.loading = true
      this.error = null
      this.replyParent = null
      try {
        const result = await fetchShortFormPost(this.author, this.permlink, { observer: this.loggedInUser || '' })
        if (!result) {
          this.post = null
          this.replies = []
          return
        }
        this.post = result.root
        this.replies = result.replies
        this.container = result.root.parent_author
          ? { author: result.root.parent_author, permlink: result.root.parent_permlink }
          : null
        this.rememberSeen(result.root)
        this.updateMeta()
      } catch (error) {
        this.error = error?.message || t('shortFormPost.unexpectedError')
      } finally {
        this.loading = false
      }
    },
    updateMeta () {
      if (!this.post) return
      const label = this.format ? this.format.label : t('shortFormPost.shortPost')
      const media = shortMedia(this.post)
      setPageMeta({
        title: t('shortFormPost.metaTitle', { author: this.post.author, format: label }),
        description: stripHtml(this.post.body, 180) || t('shortFormPost.metaDescription', { format: label, author: this.post.author }),
        image: media.length ? media[0].url : undefined,
        url: '/shorts/' + this.formatId + '/@' + this.post.author + '/' + this.post.permlink
      })
    },
    rememberSeen (post) {
      if (!post) return
      const account = this.loggedInUser || ''
      const prefs = loadShortFormPrefs(account)
      saveShortFormPrefs(markSeen(prefs, post), account)
    },
    isModerationCollapsed (decision) {
      return Boolean(decision && (decision.display === 'collapse' || decision.display === 'hide'))
    },
    replyTo (reply) {
      this.replyParent = reply
      this.$nextTick(() => {
        const input = this.$refs.reply
        if (input && input.focus) input.focus()
      })
    },
    /** Display-only sync; the shared vote control owns the queued operation. */
    onVoted (weight) {
      if (!this.post) return
      const value = Number(weight) || 0
      const votes = Array.isArray(this.post.active_votes) ? this.post.active_votes.slice() : []
      const index = votes.findIndex(vote => String(vote && vote.voter || '').toLowerCase() === String(this.loggedInUser).toLowerCase())
      if (value === 0) {
        if (index >= 0) votes.splice(index, 1)
      } else {
        const entry = { voter: this.loggedInUser, weight: Math.round(value * 100), percent: Math.round(value * 100), rshares: Math.round(value * 100) }
        if (index >= 0) votes.splice(index, 1, entry)
        else votes.push(entry)
      }
      this.post.active_votes = votes
    },
    /** Display-only sync for a reply's vote, matching the root post handler. */
    onReplyVoted ({ reply, weight }) {
      if (!reply) return
      const value = Number(weight) || 0
      const votes = Array.isArray(reply.active_votes) ? reply.active_votes.slice() : []
      const index = votes.findIndex(vote => String(vote && vote.voter || '').toLowerCase() === String(this.loggedInUser || '').toLowerCase())
      if (value === 0) {
        if (index >= 0) votes.splice(index, 1)
      } else {
        const entry = { voter: this.loggedInUser, weight: Math.round(value * 100), percent: Math.round(value * 100), rshares: Math.round(value * 100) }
        if (index >= 0) votes.splice(index, 1, entry)
        else votes.push(entry)
      }
      reply.active_votes = votes
    },
    captureSelection () {
      const textarea = this.$refs.reply
      this.savedSelection = textarea
        ? { start: textarea.selectionStart, end: textarea.selectionEnd }
        : { start: this.replyBody.length, end: this.replyBody.length }
    },
    insertUploadedImages (images) {
      const textarea = this.$refs.reply
      const selection = textarea
        ? { start: textarea.selectionStart, end: textarea.selectionEnd }
        : (this.savedSelection || {})
      const result = insertImageMarkdown(this.replyBody, images, selection)
      this.replyBody = result.body
      this.savedSelection = { start: result.cursor, end: result.cursor }
      this.$nextTick(() => {
        const textarea = this.$refs.reply
        if (!textarea) return
        textarea.focus()
        textarea.setSelectionRange(result.cursor, result.cursor)
      })
    },
    onImagePaste (event) {
      const files = imageFilesFromTransfer(event.clipboardData)
      if (!files.length) return
      event.preventDefault()
      this.captureSelection()
      this.$refs.imageUpload?.uploadFiles(files)
    },
    onImageDrop (event) {
      const files = imageFilesFromTransfer(event.dataTransfer)
      if (!files.length) return
      event.preventDefault()
      this.captureSelection()
      this.$refs.imageUpload?.uploadFiles(files)
    },
    submitReply () {
      if (!this.post || !this.replyBody.trim() || this.replyBody.length > 1000) return
      try {
        const target = this.replyParent || this.post
        const draftScope = this.replyDraftScope
        const item = shortFormQueueItem({
          format: this.formatId,
          username: this.loggedInUser,
          body: this.replyBody,
          reply: { author: target.author, permlink: target.permlink }
        })
        this.$hiveStore.addToQueue(item)
        this.$q.notify({
          type: 'positive',
          message: t('shortFormPost.replyQueued', { summary: shortFormQueueSummary(item) }),
          caption: t('shortFormPost.replyQueuedCaption')
        })
        this.clearReplyDraftAfterQueue(draftScope)
        this.replyParent = null
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || t('shortFormPost.queueError') })
      }
    }
  }
}
</script>

<style scoped>
.sfp {
  padding-bottom: var(--space-6);
}

.sfp-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.sfp-back a {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.sfp-post {
  padding: var(--space-4);
  border-left: 3px solid var(--sfp-accent);
}

.sfp-moderation {
  margin: var(--space-2) 0;
}

.sfp-reply-item__moderation {
  margin-top: var(--space-1);
}

.sfp-post__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.sfp-author {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--c-text);
  text-decoration: none;
}

.sfp-author:hover {
  color: var(--c-link-hover);
  text-decoration: none;
}

.sfp-avatar {
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
  color: var(--c-text-soft);
  font-weight: 700;
}

.sfp-author__name {
  display: block;
  font-weight: 700;
}

.sfp-author__time {
  display: block;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.sfp-post__body {
  margin-top: var(--space-3);
  color: var(--c-text);
  font-size: var(--fs-base);
  line-height: var(--line-body);
  overflow-wrap: anywhere;
}

.sfp-post__foot {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-top: var(--space-3);
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-subtle);
}

.sfp-action {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 32px;
  padding: 0.2rem 0.55rem;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-xs);
  cursor: pointer;
}

.sfp-action:hover {
  background: color-mix(in srgb, var(--c-link) 10%, transparent);
  color: var(--c-text);
}

.sfp-action--static {
  cursor: default;
}

.sfp-action--static:hover {
  background: transparent;
  color: var(--c-text-subtle);
}

.sfp-flex {
  flex: 1;
}

.sfp-container-note {
  margin: var(--space-2) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.sfp-reply__form,
.sfp-reply__locked {
  padding: var(--space-3);
}

.sfp-reply__locked {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.sfp-reply__input {
  width: 100%;
  min-height: 72px;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-shadow) 25%, transparent);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-sm);
  resize: vertical;
}

.sfp-reply__input:focus-visible {
  border-color: var(--c-link);
  outline: 2px solid color-mix(in srgb, var(--c-link) 35%, transparent);
}

.sfp-reply__foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.sfp-reply__draft {
  margin-right: auto;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.sfp-reply__count {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.sfp-replies__title {
  margin: var(--space-2) 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.sfp-replies__list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.sfp-reply-item {
  padding: var(--space-2) var(--space-3);
}

.sfp-thread-node {
  min-width: 0;
}

.sfp-reply-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.sfp-reply-author {
  color: var(--c-text);
  font-weight: 700;
  text-decoration: none;
}

.sfp-reply-meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.sfp-reply-item__body {
  margin-top: 0.35rem;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.sfp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-5);
  color: var(--c-text-faint);
  text-align: center;
}

.sfp-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.sfp-loading :deep(.q-skeleton) {
  border-radius: var(--radius-card);
}
</style>
