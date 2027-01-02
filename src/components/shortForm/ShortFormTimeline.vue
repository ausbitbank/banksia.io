<template>
  <section class="sf" :aria-label="$t('shortFormTimeline.timelineAria', { format: format.label })">
    <header class="sf-head">
      <div class="sf-head__text">
        <div class="home-eyebrow">
          <q-icon :name="format.icon" size="14px" aria-hidden="true" />
          {{ format.app }} · {{ format.mode === 'container' ? $t('shortFormTimeline.containerComments') : $t('shortFormTimeline.topLevelPosts') }}
        </div>
        <h1 class="page-title">{{ format.label }}</h1>
        <p class="sf-head__subtitle">{{ format.description }}</p>
      </div>
      <div class="sf-head__actions">
        <q-btn-toggle
          v-model="sort"
          no-caps
          unelevated
          dense
          toggle-color="primary"
          :options="sortOptions"
          :aria-label="$t('shortFormTimeline.sortAria')"
          @update:model-value="reload()"
        />
        <feed-filters
          :filter="filter"
          :ignored-tags="moderationIgnoredTags"
          :logged-in-user="loggedInUser || ''"
          @update:filter="filter = $event"
          @add-tag="addIgnoredTag"
          @remove-tag="removeIgnoredTag"
          @reset="resetFilters"
        />
        <q-btn flat dense no-caps icon="refresh" :label="$t('moderationPage.refresh')" :loading="loading" @click="reload()" />
      </div>
    </header>

    <nav class="sf-tabs" :aria-label="$t('shortForm.formatsAria')">
      <router-link
        v-for="profile in formats"
        :key="profile.id"
        :to="{ name: 'short-form', params: { formatId: profile.id } }"
        class="sf-tab"
        :class="{ 'sf-tab--active': profile.id === format.id }"
        :style="profile.id === format.id ? { '--tab-color': profile.color } : null"
      >
        <q-icon :name="profile.icon" size="16px" aria-hidden="true" />
        {{ profile.label }}
      </router-link>
    </nav>

    <div class="sf-grid">
      <div class="sf-main">
        <div class="sf-toolbar">
          <span v-if="loading && !items.length">{{ $t('shortFormTimeline.loadingPosts') }}</span>
          <span v-else>
            {{ $t('shortFormTimeline.showing', { count: filteredItems.length }) }}
          </span>
          <span v-if="filteredItems.length !== items.length" class="sf-toolbar__filtered">
            · {{ $t('shortFormTimeline.hiddenByFilters', { count: items.length - filteredItems.length }) }}
          </span>
        </div>

        <data-notice
          v-if="error"
          variant="error"
          :message="$t('shortFormTimeline.loadError', { format: format.label, error })"
          :action-label="$t('healthPage.retry')"
          @action="reload()"
        />

        <template v-if="!loggedInUser">
          <div class="sf-composer sf-composer--locked">
            <q-icon name="lock" size="18px" aria-hidden="true" />
            <span>{{ $t('shortFormTimeline.loginToPost', { format: format.label }) }}</span>
          </div>
        </template>
        <template v-else>
          <form v-if="format.mode === 'feed' || container" class="sf-composer" @submit.prevent="submit()">
            <div class="sf-composer__head">
              <span class="sf-composer__label">
                <q-icon :name="format.icon" size="15px" aria-hidden="true" />
                {{ $t('shortFormTimeline.newPostAs', { format: format.label, user: loggedInUser }) }}
              </span>
              <span v-if="draftLabel" class="sf-composer__draft" role="status">{{ draftLabel }}</span>
              <span class="sf-composer__count" :class="{ 'sf-composer__count--over': remaining < 0 }">{{ remaining }}</span>
            </div>
            <textarea
              ref="body"
              v-model="body"
              class="sf-composer__input"
              rows="3"
              maxlength="1000"
              :placeholder="placeholder"
              :aria-label="$t('shortFormTimeline.writeAria', { format: format.label })"
              @paste="onImagePaste"
              @dragover.prevent
              @drop="onImageDrop"
            />
            <div class="sf-composer__foot">
              <span class="sf-composer__hint">
                <template v-if="format.mode === 'container'">
                  {{ $t('shortFormTimeline.containerHint', { author: format.containerAuthor }) }}
                </template>
                <template v-else>
                  {{ $t('shortFormTimeline.feedHint', { tag: format.tag }) }}
                </template>
              </span>
              <span class="sf-composer__actions">
                <q-btn
                  v-if="showDraftControls"
                  flat
                  dense
                  no-caps
                  size="sm"
                  icon="delete_outline"
                  :label="$t('shortFormPost.discardDraft')"
                  :aria-label="$t('shortFormTimeline.discardDraftAria')"
                  @click="discardQuickDraft"
                />
                <image-upload-button ref="imageUpload" @before-pick="captureSelection" @insert="insertUploadedImages" />
                <q-btn unelevated no-caps color="primary" type="submit" :disable="!canPost" :loading="posting" :label="$t('shortFormTimeline.queuePost')" icon="send" />
              </span>
            </div>
          </form>
          <div v-else class="sf-composer sf-composer--notice">
            <q-icon name="cloud_queue" size="18px" aria-hidden="true" />
            <span>{{ $t('shortFormTimeline.noContainer', { format: format.label }) }}</span>
          </div>
        </template>

        <div v-if="loading && !items.length" class="sf-loading" aria-hidden="true">
          <q-skeleton v-for="n in 4" :key="n" type="rect" height="150px" class="sf-loading__row" />
        </div>

        <template v-else>
          <infinite-scroll
            v-if="filteredItems.length"
            :can-load="!done"
            :loading="loadingMore"
            :disabled="loading"
            @load="loadMore()"
          >
            <ol class="sf-list">
              <li v-for="item in filteredItems" :key="item.author + '/' + item.permlink" class="sf-list__item">
                <short-form-card
                  :post="item"
                  :format="format"
                  :username="loggedInUser"
                  @open="openPost(item)"
                  @voted="onVoted"
                  @reblog="onReblogged"
                  @mute-author="onMuteAuthor"
                  @mute-app="onMuteApp"
                  @hide="onHide"
                />
              </li>
            </ol>
            <template #done>
              <p class="sf-end">{{ $t('shortFormTimeline.caughtUp') }}</p>
            </template>
          </infinite-scroll>
          <div v-else-if="!error" class="sf-empty">
            <q-icon :name="hasActiveFilters ? 'filter_alt_off' : 'forum'" size="28px" aria-hidden="true" />
            <p>
              {{ items.length && hasActiveFilters
                ? $t('shortFormTimeline.noMatches', { format: format.label })
                : $t('shortFormTimeline.noneFound', { format: format.label }) }}
            </p>
            <div v-if="hasActiveFilters" class="sf-empty__actions">
              <q-btn v-if="!done" outline no-caps color="primary" icon="expand_more" :label="$t('shortFormTimeline.loadMore')" :loading="loadingMore" @click="loadMore()" />
              <q-btn flat no-caps color="primary" icon="filter_alt_off" :label="$t('shortFormTimeline.resetFilters')" @click="resetFilters" />
            </div>
          </div>
        </template>
      </div>

      <aside class="sf-side">
        <section class="home-card sf-about">
          <div class="home-panel__head sf-about__head">
            <div>
              <div class="home-eyebrow">{{ $t('subscribePage.howItWorks') }}</div>
              <h2 class="home-panel__title">{{ $t('shortFormTimeline.formatOnHive', { format: format.label }) }}</h2>
            </div>
          </div>
          <dl class="sf-about__list">
            <dt>{{ $t('shortFormTimeline.frontEnd') }}</dt>
            <dd>{{ format.app }}</dd>
            <dt>{{ $t('shortFormTimeline.storage') }}</dt>
            <dd>
              {{ format.mode === 'container'
                ? $t('shortFormTimeline.storageContainer', { author: format.containerAuthor })
                : $t('shortFormTimeline.storageFeed', { community: format.community }) }}
            </dd>
            <dt>{{ $t('moderationPage.surface.community') }}</dt>
            <dd>
              <router-link :to="{ name: 'community', params: { username: format.community } }">#{{ format.community }}</router-link>
            </dd>
            <dt>{{ $t('queue.postingKey') }}</dt>
            <dd>{{ $t('shortFormTimeline.postingKeyNote') }}</dd>
          </dl>
        </section>
      </aside>
    </div>
  </section>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { setPageMeta } from 'src/utils/pageMeta'
import {
  fetchShortFormPage,
  getShortFormat,
  shortFormQueueItem,
  shortFormQueueSummary,
  shortFormatList
} from 'src/services/shortForm/shortForm'
import { activeFeedFilterCount, applyFeedFilters, defaultFeedFilters } from 'src/services/feed/feedFilters'
import { normalizeIgnoredTag } from 'src/services/tagFilters'
import { appInfo, hideReason, shortFormPostKey } from 'src/services/shortForm/shortFormRank'
import {
  hidePost,
  loadShortFormPrefs,
  markSeen,
  muteApp,
  muteAuthor,
  saveShortFormPrefs,
  unhidePost,
  unmuteApp,
  unmuteAuthor
} from 'src/services/shortForm/shortFormPrefs'
import DataNotice from 'components/ui/DataNotice.vue'
import FeedFilters from 'components/feed/FeedFilters.vue'
import InfiniteScroll from 'components/ui/InfiniteScroll.vue'
import ImageUploadButton from 'components/ImageUploadButton.vue'
import { imageFilesFromTransfer, insertImageMarkdown } from 'src/utils/media'
import { clearQuickDraft, quickDraftScope, readQuickDraft, writeQuickDraft } from 'src/services/quickDrafts'
import moderation from 'src/mixins/moderation'
import { t } from 'src/i18n'

const ShortFormCard = defineAsyncComponent(() => import('components/shortForm/ShortFormCard.vue'))
const MAX_CHARS = 1000
const PAGE_SIZE = 20

export default {
  name: 'ShortFormTimeline',
  mixins: [moderation],
  components: { DataNotice, FeedFilters, InfiniteScroll, ShortFormCard, ImageUploadButton },
  props: {
    formatId: { type: String, required: true }
  },
  data () {
    return {
      formats: shortFormatList(),
      sort: 'new',
      items: [],
      container: null,
      cursor: null,
      done: false,
      loading: true,
      loadingMore: false,
      posting: false,
      error: null,
      body: '',
      savedSelection: null,
      draftSaved: false,
      draftRestored: false,
      draftSavedAt: 0,
      draftTimer: null,
      suppressDraftWatch: false,
      filter: defaultFeedFilters(),
      prefs: null
    }
  },
  computed: {
    format () {
      return getShortFormat(this.formatId)
    },
    filteredItems () {
      return applyFeedFilters(this.items, {
        filter: this.filter,
        viewer: this.loggedInUser || '',
        ignoredTags: this.moderationIgnoredTags
      })
    },
    activeFilterCount () {
      return activeFeedFilterCount(this.filter, this.moderationIgnoredTags)
    },
    hasActiveFilters () {
      return this.activeFilterCount > 0
    },
    sortOptions () {
      return [
        { label: t('shortFormTimeline.newest'), value: 'new' },
        { label: t('frontPage.top'), value: 'top' }
      ]
    },
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    remaining () {
      return MAX_CHARS - this.body.length
    },
    canPost () {
      return Boolean(this.loggedInUser) && this.body.trim().length > 0 && this.remaining >= 0 && !this.posting
    },
    placeholder () {
      if (!this.format) return t('shortFormTimeline.placeholderDefault')
      return t('shortFormTimeline.placeholder', { format: this.format.label.replace(/s$/, '') })
    },
    draftScope () {
      return this.loggedInUser
        ? quickDraftScope({ kind: 'short', account: this.loggedInUser, format: this.formatId })
        : ''
    },
    draftLabel () {
      if (!this.body.trim()) return ''
      if (this.draftRestored) return t('shortFormPost.draftRestored')
      if (this.draftSaved) return t('shortFormPost.draftSaved')
      return ''
    },
    showDraftControls () {
      return Boolean(this.body.trim()) && (this.draftSaved || this.draftRestored)
    }
  },
  watch: {
    formatId: {
      immediate: true,
      handler () {
        this.reload()
      }
    },
    loggedInUser () {
      this.loadPrefs()
      this.reload()
    },
    draftScope (next, previous) {
      if (previous && this.body.trim()) this.saveQuickDraftFor(previous)
      this.loadQuickDraft()
    },
    body () {
      if (this.suppressDraftWatch) return
      this.draftRestored = false
      this.scheduleQuickDraftSave()
    }
  },
  created () {
    this.loadPrefs()
  },
  mounted () {
    this.updateMeta()
    this.loadQuickDraft()
  },
  beforeUnmount () {
    this.cancelQuickDraftTimer()
    if (this.draftScope && this.body.trim()) this.saveQuickDraftFor(this.draftScope)
  },
  methods: {
    cancelQuickDraftTimer () {
      if (this.draftTimer) {
        clearTimeout(this.draftTimer)
        this.draftTimer = null
      }
    },
    loadQuickDraft () {
      this.cancelQuickDraftTimer()
      const draft = this.draftScope ? readQuickDraft(this.draftScope) : null
      this.suppressDraftWatch = true
      this.body = draft ? draft.body : ''
      this.draftSaved = Boolean(draft)
      this.draftRestored = Boolean(draft)
      this.draftSavedAt = draft ? draft.updatedAt : 0
      this.$nextTick(() => {
        this.suppressDraftWatch = false
      })
    },
    scheduleQuickDraftSave () {
      if (!this.draftScope) return
      this.cancelQuickDraftTimer()
      this.draftTimer = setTimeout(() => {
        this.draftTimer = null
        this.saveQuickDraft()
      }, 300)
    },
    saveQuickDraftFor (scope) {
      if (!scope) return null
      const draft = writeQuickDraft(scope, this.body)
      if (scope === this.draftScope) {
        this.draftSaved = Boolean(draft)
        this.draftSavedAt = draft ? draft.updatedAt : 0
        if (!draft) this.draftRestored = false
      }
      return draft
    },
    saveQuickDraft () {
      return this.saveQuickDraftFor(this.draftScope)
    },
    discardQuickDraft () {
      this.cancelQuickDraftTimer()
      if (this.draftScope) clearQuickDraft(this.draftScope)
      this.suppressDraftWatch = true
      this.body = ''
      this.draftSaved = false
      this.draftRestored = false
      this.draftSavedAt = 0
      this.$nextTick(() => {
        this.suppressDraftWatch = false
      })
    },
    clearDraftAfterQueue () {
      this.cancelQuickDraftTimer()
      if (this.draftScope) clearQuickDraft(this.draftScope)
      this.suppressDraftWatch = true
      this.body = ''
      this.draftSaved = false
      this.draftRestored = false
      this.draftSavedAt = 0
      this.$nextTick(() => {
        this.suppressDraftWatch = false
      })
    },
    updateMeta () {
      const format = this.format
      if (!format) return
      setPageMeta({
        title: t('shortFormTimeline.metaTitle', { format: format.label }),
        description: t('shortFormTimeline.metaDescription', {
          description: format.description,
          format: format.label,
          app: format.app
        }),
        url: '/shorts/' + format.id
      })
    },
    /** Start again from the first page (format or sort change, refresh). */
    async reload () {
      if (!this.format) return
      this.loading = true
      this.loadingMore = false
      this.error = null
      this.cursor = null
      this.done = false
      this.items = []
      try {
        const page = await this.fetchPage(null)
        this.items = this.filterItems(page.items)
        this.cursor = page.cursor
        this.done = page.done
        this.container = page.items.find(item => item._container)?._container || null
      } catch (error) {
        this.error = error?.message || t('shortFormPost.unexpectedError')
      } finally {
        this.loading = false
      }
    },
    async loadMore () {
      if (this.loadingMore || this.done) return
      this.loadingMore = true
      try {
        const page = await this.fetchPage(this.cursor)
        const seen = new Set(this.items.map(item => item.author + '/' + item.permlink))
        const fresh = this.filterItems(page.items).filter(item => !seen.has(item.author + '/' + item.permlink))
        this.items = this.items.concat(fresh)
        this.cursor = page.cursor
        this.done = page.done || fresh.length === 0
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || t('shortFormTimeline.loadMoreError') })
      } finally {
        this.loadingMore = false
      }
    },
    fetchPage (cursor) {
      return fetchShortFormPage(this.formatId, {
        sort: this.sort,
        limit: PAGE_SIZE,
        observer: this.loggedInUser || '',
        cursor
      })
    },
    loadPrefs () {
      this.prefs = loadShortFormPrefs(this.loggedInUser || '')
    },
    savePrefs () {
      this.prefs = saveShortFormPrefs(this.prefs, this.loggedInUser || '')
    },
    /** Explicit mutes, hidden posts and hide-seen apply to format pages too. */
    filterItems (items) {
      const prefs = this.prefs || loadShortFormPrefs(this.loggedInUser || '')
      return items.filter(item => !hideReason(item, { mode: 'format', prefs }))
    },
    notifyUndo (message, undo) {
      this.$q.notify({
        type: 'positive',
        message,
        actions: [{ label: t('shortFormTimeline.undo'), color: 'white', handler: undo }]
      })
    },
    onMuteAuthor (author) {
      this.prefs = muteAuthor(this.prefs, author)
      this.savePrefs()
      this.items = this.items.filter(item => String(item.author).toLowerCase() !== String(author).toLowerCase())
      this.notifyUndo(t('shortFormTimeline.mutedAuthor', { author }), () => {
        this.prefs = unmuteAuthor(this.prefs, author)
        this.savePrefs()
        this.reload()
      })
    },
    onMuteApp (appId) {
      this.prefs = muteApp(this.prefs, appId)
      this.savePrefs()
      this.items = this.items.filter(item => appInfo(item).id !== appId)
      this.notifyUndo(t('shortFormTimeline.mutedApp', { app: appId }), () => {
        this.prefs = unmuteApp(this.prefs, appId)
        this.savePrefs()
        this.reload()
      })
    },
    onHide (post) {
      const key = shortFormPostKey(post)
      this.prefs = hidePost(this.prefs, post)
      this.savePrefs()
      this.items = this.items.filter(item => shortFormPostKey(item) !== key)
      this.notifyUndo(t('shortFormTimeline.postHidden'), () => {
        this.prefs = unhidePost(this.prefs, post)
        this.savePrefs()
        this.reload()
      })
    },
    openPost (item) {
      this.prefs = markSeen(this.prefs, item)
      this.savePrefs()
      this.$router.push({ name: 'short-form-post', params: { formatId: this.formatId, author: item.author, permlink: item.permlink } })
    },
    /**
     * Mirror a queued vote into the card's vote list so the weight picker,
     * counts and "you voted" state update straight away. The next feed load
     * replaces this with chain data.
     */
    onVoted ({ post, weight }) {
      const value = Number(weight) || 0
      const stats = post.stats || (post.stats = {})
      const votes = Array.isArray(post.active_votes) ? post.active_votes.slice() : []
      const index = votes.findIndex(vote => String(vote && vote.voter || '').toLowerCase() === String(this.loggedInUser).toLowerCase())
      const hadVote = index >= 0 || Boolean(post._voted)
      if (value === 0) {
        if (index >= 0) votes.splice(index, 1)
        if (Number.isFinite(Number(stats.total_votes)) && hadVote) {
          stats.total_votes = Math.max(0, Number(stats.total_votes) - 1)
        }
        post._voted = false
      } else {
        if (Number.isFinite(Number(stats.total_votes)) && !hadVote) {
          stats.total_votes = Number(stats.total_votes) + 1
        }
        post._voted = true
        const entry = {
          voter: this.loggedInUser,
          weight: Math.round(value * 100),
          percent: Math.round(value * 100),
          rshares: Math.round(value * 100)
        }
        if (index >= 0) votes.splice(index, 1, entry)
        else votes.push(entry)
      }
      post.active_votes = votes
    },
    onReblogged ({ author, permlink }) {
      const post = this.items.find(item => item.author === author && item.permlink === permlink)
      if (!post) return
      const list = Array.isArray(post.reblogged_by) ? post.reblogged_by.slice() : []
      if (!list.some(name => String(name).toLowerCase() === String(this.loggedInUser).toLowerCase())) list.push(this.loggedInUser)
      post.reblogged_by = list
    },
    addIgnoredTag (value) {
      const tag = normalizeIgnoredTag(value)
      if (!tag) return
      this.moderationIgnoreTag(tag)
    },
    removeIgnoredTag (tag) {
      this.moderationUnignoreTag(tag)
    },
    resetFilters () {
      this.filter = defaultFeedFilters()
      this.moderationClearIgnoredTags()
    },
    captureSelection () {
      const textarea = this.$refs.body
      this.savedSelection = textarea
        ? { start: textarea.selectionStart, end: textarea.selectionEnd }
        : { start: this.body.length, end: this.body.length }
    },
    insertUploadedImages (images) {
      const textarea = this.$refs.body
      const selection = textarea
        ? { start: textarea.selectionStart, end: textarea.selectionEnd }
        : (this.savedSelection || {})
      const result = insertImageMarkdown(this.body, images, selection)
      this.body = result.body
      this.savedSelection = { start: result.cursor, end: result.cursor }
      this.$nextTick(() => {
        const textarea = this.$refs.body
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
    submit () {
      if (!this.canPost) return
      this.posting = true
      try {
        const item = shortFormQueueItem({
          format: this.formatId,
          username: this.loggedInUser,
          body: this.body,
          parent: this.container
        })
        this.$hiveStore.addToQueue(item)
        this.$q.notify({
          type: 'positive',
          message: t('shortFormPost.replyQueued', { summary: shortFormQueueSummary(item) }),
          caption: t('shortFormPost.replyQueuedCaption')
        })
        this.clearDraftAfterQueue()
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || t('shortFormTimeline.queueError') })
      } finally {
        this.posting = false
      }
    }
  }
}
</script>

<style scoped>
.sf {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.sf-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.sf-head__subtitle {
  max-width: 70ch;
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.sf-head__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.sf-tabs {
  display: flex;
  gap: 0.3rem;
  overflow-x: auto;
  margin: var(--space-3) 0;
  padding-bottom: 0.35rem;
  scrollbar-width: thin;
}

.sf-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex: none;
  padding: 0.34rem 0.75rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.sf-tab:hover {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  color: var(--c-text-strong);
  text-decoration: none;
}

.sf-tab--active {
  border-color: var(--tab-color, var(--c-link));
  background: color-mix(in srgb, var(--c-link) 10%, transparent);
  color: var(--c-text-strong);
}

.sf-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
}

@media (min-width: 1024px) {
  .sf-grid {
    grid-template-columns: minmax(0, 660px) 280px;
  }
}

.sf-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.sf-toolbar {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.sf-toolbar strong {
  color: var(--c-text);
}

.sf-toolbar__filtered {
  color: var(--c-link-hover);
}

.sf-composer {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.sf-composer--locked,
.sf-composer--notice {
  flex-direction: row;
  align-items: center;
  gap: var(--space-2);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.sf-composer__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.sf-composer__label {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.sf-composer__draft {
  margin-right: auto;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.sf-composer__count {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.sf-composer__count--over {
  color: var(--c-negative);
}

.sf-composer__input {
  width: 100%;
  min-height: 78px;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-shadow) 25%, transparent);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-sm);
  line-height: 1.5;
  resize: vertical;
}

.sf-composer__input:focus-visible {
  border-color: var(--c-link);
  outline: 2px solid color-mix(in srgb, var(--c-link) 35%, transparent);
  outline-offset: 1px;
}

.sf-composer__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.sf-composer__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.sf-composer__actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  margin-left: auto;
}

.sf-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.sf-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.sf-loading__row {
  border-radius: var(--radius-card);
}

.sf-end {
  margin: var(--space-3) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
  text-align: center;
}

.sf-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-4);
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-card);
  color: var(--c-text-faint);
  text-align: center;
}

.sf-empty p {
  margin: 0;
}

.sf-empty__actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
  justify-content: center;
}

/* The shared panel header expects an inner padding wrapper (q-card-section in
   the dashboard cards). With a plain div it had none, so the eyebrow and title
   sat flush against the card edge. */
.sf-about__head {
  padding: 0.85rem 1rem 0.7rem;
}

.sf-about__list {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.4rem var(--space-3);
  margin: 0;
  padding: 0 1rem var(--space-4);
  font-size: var(--fs-xs);
}

.sf-about__list dt {
  color: var(--c-text-faint);
}

.sf-about__list dd {
  margin: 0;
  color: var(--c-text-soft);
  overflow-wrap: anywhere;
}
</style>
