<template>
  <q-dialog
    :model-value="peek.open"
    :maximized="isMobile"
    :position="isMobile ? 'standard' : 'right'"
    :seamless="!isMobile"
    :full-height="!isMobile"
    :allow-focus-outside="!isMobile"
    no-route-dismiss
    transition-show="slide-left"
    transition-hide="slide-right"
    aria-labelledby="post-peek-title"
    @update:model-value="onDialogModel"
  >
    <q-card class="post-peek" :class="{ 'post-peek--sheet': !isMobile }" flat>
      <header class="post-peek__head">
        <div class="post-peek__heading">
          <div class="post-peek__eyebrow">{{ $t('postPeek.eyebrow') }}</div>
          <h2 id="post-peek-title" class="post-peek__title">{{ displayTitle }}</h2>
          <div class="post-peek__meta">
            <router-link v-if="author" :to="'/@' + author" class="post-peek__author">@{{ author }}</router-link>
            <template v-if="communityTitle">
              <span class="post-peek__dot" aria-hidden="true">·</span>
              <span class="post-peek__community">{{ communityTitle }}</span>
            </template>
            <template v-if="createdLabel">
              <span class="post-peek__dot" aria-hidden="true">·</span>
              <time :datetime="post.created">{{ createdLabel }}</time>
            </template>
            <template v-if="membersOnly">
              <span class="post-peek__dot" aria-hidden="true">·</span>
              <span class="post-peek__members">
                <q-icon name="lock" size="12px" aria-hidden="true" />{{ $t('postPeek.members') }}
              </span>
            </template>
          </div>
        </div>
        <q-btn
          class="post-peek__close"
          flat
          dense
          round
          icon="close"
          :aria-label="$t('postPeek.closeQuickLook')"
          :title="$t('common.close')"
          @click="requestClose"
        />
      </header>

      <div class="post-peek__body" role="article" tabindex="0" :aria-label="$t('postPeek.contentAria')">
        <moderation-notice
          v-if="moderation.primary"
          :decision="moderation"
          :show-disclosure="moderationStore && moderationStore.shouldDisclose"
          class="post-peek__moderation"
          @dismiss-disclosure="moderationMarkDisclosure"
          @show="moderationShowItem(moderation)"
          @show-author="moderationShowAuthor(moderation)"
          @hide-author="moderationHideAuthor(moderation)"
          @ignore-voter="moderationToggleIgnoredVoter"
        />

        <div v-if="vaultLoading" role="status" class="post-peek__state" :aria-label="$t('postPeek.preparingAria')">
          <q-skeleton type="text" />
          <q-skeleton type="text" width="88%" />
          <q-skeleton type="rect" height="180px" class="q-mt-md" />
        </div>

        <div v-else-if="error && !body && !vaultLocked" class="post-peek__state post-peek__state--error" role="alert">
          <q-icon name="error_outline" size="28px" aria-hidden="true" />
          <p>{{ error }}</p>
          <div class="post-peek__state-actions">
            <q-btn outline no-caps color="primary" icon="refresh" :label="$t('common.retry')" @click="loadPost" />
            <q-btn flat no-caps color="primary" icon="open_in_new" :label="$t('postPeek.openFull')" :to="postLink" />
          </div>
        </div>

        <div role="status" v-else-if="loading && !body && !vaultLocked" class="post-peek__state" :aria-label="$t('postPeek.loadingAria')">
          <q-skeleton type="rect" height="28px" width="64%" />
          <q-skeleton type="text" />
          <q-skeleton type="text" width="88%" />
          <q-skeleton type="rect" height="240px" class="q-mt-md" />
        </div>

        <div v-else-if="body || vaultLocked || isPoll" class="post-peek__content">
          <render
            v-if="body && moderation.display !== 'collapse' && moderation.display !== 'hide'"
            :input="body"
            class="postbody"
            :links-disabled="moderationQuarantine"
            :hide-media="moderationQuarantine"
          />
          <PollCard v-if="isPoll" :post="post" :metadata="postMetadata" anchor-id="peek-poll" compact />
          <div v-if="vaultLocked" class="post-peek__vault">
            <q-icon name="lock" size="18px" aria-hidden="true" />
            <div class="post-peek__vault-copy">
              <strong>{{ $t('postPeek.membersTitle') }}</strong>
              <p>{{ $t('postPeek.membersBody') }}</p>
            </div>
            <q-btn outline no-caps color="primary" icon="open_in_new" :label="$t('postPeek.openFull')" :to="postLink" />
          </div>
          <div v-if="loading" class="post-peek__refreshing" role="status">
            <q-spinner-dots size="16px" aria-hidden="true" /> {{ $t('postPeek.refreshing') }}
          </div>
          <div v-else-if="error" class="post-peek__inline-error" role="status">
            <q-icon name="warning" size="15px" aria-hidden="true" />
            <span>{{ $t('postPeek.previewWithError', { error }) }}</span>
            <q-btn flat dense no-caps color="primary" :label="$t('common.retry')" @click="loadPost" />
          </div>
        </div>

        <div v-else class="post-peek__state">
          <q-icon name="article" size="28px" aria-hidden="true" />
          <p>{{ $t('postPeek.noBody') }}</p>
          <q-btn outline no-caps color="primary" icon="open_in_new" :label="$t('postPeek.openFull')" :to="postLink" />
        </div>
      </div>

      <footer class="post-peek__foot">
        <vote
          v-if="loggedInUser"
          quick-vote
          :votes="activeVotes"
          :author="author"
          :permlink="permlink"
          @Voted="onVoted"
        />
        <q-btn
          class="post-peek__stat"
          flat
          dense
          no-caps
          icon="format_list_bulleted"
          :label="$t('postPeek.votes', { count: voteCount })"
          :aria-label="$t('postPeek.viewVotes', { count: voteCount })"
        >
          <q-popup-proxy anchor="top right" self="bottom right" :offset="[0, 8]">
            <votes-dialog :votes="activeVotes" :author="author" :permlink="permlink" :post="post" />
          </q-popup-proxy>
        </q-btn>
        <span v-if="!loggedInUser" class="post-peek__hint" :title="$t('postPeek.loginToVote')">
          <q-icon name="thumb_up_off_alt" size="16px" aria-hidden="true" /> {{ $t('postPeek.loginToVote') }}
        </span>
        <router-link :to="commentsLink" class="post-peek__stat post-peek__stat--link">
          <q-icon name="comment" size="16px" aria-hidden="true" />{{ commentCount }}
        </router-link>
        <span class="post-peek__stat post-peek__payout">
          <q-icon name="monetization_on" size="16px" aria-hidden="true" />{{ payoutLabel }}
        </span>
        <bookmark-button :post="post" />
        <follow-button :username="author" compact />
        <router-link :to="postLink" class="post-peek__open">
          {{ $t('postPeek.openFull') }} <q-icon name="arrow_forward" size="16px" aria-hidden="true" />
        </router-link>
      </footer>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.post-peek {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  max-height: 100%;
  overflow: hidden;
  background: var(--c-bg-deep);
  color: var(--c-text);
}

.post-peek--sheet {
  width: min(680px, 92vw);
  border-left: 1px solid var(--border-subtle);
  border-radius: 0;
  box-shadow: var(--shadow-pop);
}

/* Quasar caps minimized dialogs at 560px; the reading sheet needs the room. */
.q-dialog__inner--minimized > .post-peek--sheet {
  width: min(680px, 92vw);
  max-width: min(680px, 92vw);
}

.post-peek__head {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  flex: none;
  padding: var(--space-4) var(--space-4) var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
  background: var(--c-surface-1);
}

.post-peek__heading {
  flex: 1;
  min-width: 0;
}

.post-peek__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.post-peek__title {
  margin: 0.15rem 0 0.35rem;
  font-size: clamp(1.1rem, 2.4vw, 1.4rem);
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.post-peek__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.post-peek__author {
  color: var(--c-text-soft);
  font-weight: 600;
  text-decoration: none;
}

.post-peek__author:hover {
  color: var(--c-link-hover);
}

.post-peek__community {
  max-width: 18rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.post-peek__members {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: var(--c-primary);
  font-weight: 700;
}

.post-peek__dot {
  color: var(--c-text-faint);
}

.post-peek__close {
  flex: none;
  color: var(--c-text-subtle);
}

.post-peek__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--space-4);
}

.post-peek__body:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: -2px;
}

.post-peek__moderation {
  margin-bottom: var(--space-3);
}

.post-peek__content {
  min-width: 0;
}

.post-peek__vault {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-top: var(--space-4);
  padding: var(--space-3);
  border: 1px solid color-mix(in srgb, var(--c-primary) 34%, var(--c-border));
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-primary) 8%, transparent);
  color: var(--c-text-muted);
}

.post-peek__vault > .q-icon {
  flex: none;
  margin-top: 1px;
  color: var(--c-primary);
}

.post-peek__vault-copy {
  flex: 1;
  min-width: 180px;
}

.post-peek__vault-copy strong {
  display: block;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.post-peek__vault-copy p {
  margin: 0.2rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.post-peek__vault .q-btn {
  flex: none;
}

.post-peek__refreshing,
.post-peek__inline-error {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.post-peek__inline-error {
  color: var(--c-warning);
}

.post-peek__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-6) var(--space-4);
  color: var(--c-text-muted);
  text-align: center;
}

.post-peek__state p {
  margin: 0;
  overflow-wrap: anywhere;
}

.post-peek__state--error {
  color: var(--c-warning);
}

.post-peek__state-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.post-peek__foot {
  display: flex;
  align-items: center;
  gap: 0.45rem 0.65rem;
  flex: none;
  flex-wrap: wrap;
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--border-subtle);
  background: var(--c-surface-1);
}

.post-peek__stat.q-btn,
.post-peek__stat--link {
  min-height: 30px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.post-peek__stat.q-btn .q-icon,
.post-peek__stat--link .q-icon {
  margin-right: 0.2rem;
  font-size: 16px;
  color: var(--c-text-faint);
}

.post-peek__stat.q-btn:hover,
.post-peek__stat--link:hover {
  border-color: var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 6%, transparent);
  color: var(--c-text-strong);
}

.post-peek__payout,
.post-peek__hint {
  display: inline-flex;
  align-items: center;
  min-height: 30px;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.post-peek__hint .q-icon {
  margin-right: 0.2rem;
  color: var(--c-text-faint);
}

.post-peek__payout .q-icon {
  margin-right: 0.2rem;
  font-size: 16px;
  color: var(--c-secondary);
}

.post-peek__open {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  margin-left: auto;
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.post-peek__open:hover {
  color: var(--c-link-hover);
}

@media (max-width: 599px) {
  .post-peek__head,
  .post-peek__body,
  .post-peek__foot {
    padding-left: var(--space-3);
    padding-right: var(--space-3);
  }

  .post-peek__open {
    width: 100%;
    justify-content: flex-end;
    margin-left: 0;
  }
}
</style>

<script>
import { VAULT_MARKER } from 'src/utils/vaultMarker'
import { t } from 'src/i18n'
import { vaultSummary } from 'src/utils/vaultSummary'
import { defineAsyncComponent } from 'vue'
import dayjs from 'src/utils/dayjs'
import moderation from 'src/mixins/moderation'
import {
  applyLocalPeekVote,
  closePostPeek,
  localVoteFor,
  noteLocalPeekVote,
  openPostPeekFromRoute,
  parsePeekKey,
  peekKey,
  postPeek
} from 'src/services/post/postPeek'
import { fetchPostContent } from 'src/services/chain/chainData'
import { markPostSeenInBrowser } from 'src/services/localSeen'
import BookmarkButton from 'components/BookmarkButton.vue'
import FollowButton from 'components/FollowButton.vue'
import {
  postCommunityTitle,
  postDisplayTitle,
  postMetadata,
  postPayoutLabel,
  postUserVoteDirection,
  postVotes
} from 'src/services/post/posts'
import { isPollPost } from 'src/services/polls'
import { CONTENT_LAYER } from 'src/services/moderation/moderationContent'

export default {
  name: 'PostPeek',
  mixins: [moderation],
  components: {
    render: defineAsyncComponent(() => import('components/Render.vue')),
    PollCard: defineAsyncComponent(() => import('components/PollCard.vue')),
    vote: defineAsyncComponent(() => import('components/Vote.vue')),
    votesDialog: defineAsyncComponent(() => import('components/VotesDialog.vue')),
    ModerationNotice: defineAsyncComponent(() => import('components/moderation/ModerationNotice.vue')),
    BookmarkButton,
    FollowButton
  },
  data () {
    return {
      fullPost: null,
      loading: false,
      error: '',
      requestId: 0,
      openedByPush: false,
      navigatingAway: false,
      ready: false,
      // Whether the last press started on the peek's own surface.
      pressOnPeek: false,
      vaultPreview: null,
      vaultLoading: false,
      publicBody: ''
    }
  },
  computed: {
    membersOnly () {
      return Boolean(this.vaultPreview || vaultSummary(this.post && this.post.json_metadata))
    },
    peek () {
      return postPeek
    },
    isMobile () {
      return this.$q.screen.lt.sm
    },
    post () {
      return this.fullPost || this.peek.seed || {}
    },
    author () {
      return this.post.author || this.peek.author
    },
    permlink () {
      return this.post.permlink || this.peek.permlink
    },
    displayTitle () {
      return postDisplayTitle(this.post)
    },
    communityTitle () {
      return postCommunityTitle(this.post)
    },
    body () {
      // A section-mode Vault body keeps its encrypted premium text after the
      // marker. Never render the raw seed body before the split is resolved.
      if (this.vaultPreview) return this.publicBody
      const raw = this.post.body || ''
      if (raw.includes(VAULT_MARKER)) return ''
      return raw
    },
    postMetadata () {
      return postMetadata(this.post)
    },
    isPoll () {
      return isPollPost(this.postMetadata)
    },
    vaultLocked () {
      return Boolean(this.vaultPreview)
    },
    createdLabel () {
      return this.post.created ? dayjs.utc(this.post.created).fromNow() : ''
    },
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    activeVotes () {
      const votes = Array.isArray(this.post.active_votes) ? [...this.post.active_votes] : []
      const local = localVoteFor(this.post, this.loggedInUser)
      if (!local) return votes
      const index = votes.findIndex(vote => vote && vote.voter === this.loggedInUser)
      if (local.direction === 0) {
        if (index !== -1) votes.splice(index, 1)
        return votes
      }
      const row = {
        voter: this.loggedInUser,
        percent: local.weight * 100,
        rshares: local.weight,
        weight: local.weight,
        time: new Date().toISOString()
      }
      if (index === -1) votes.push(row)
      else votes[index] = { ...votes[index], ...row }
      return votes
    },
    voteCount () {
      const base = postVotes(this.post)
      const local = localVoteFor(this.post, this.loggedInUser)
      if (!local) return base
      const chainDirection = postUserVoteDirection(this.post, this.loggedInUser)
      if (!chainDirection && local.direction) return base + 1
      if (chainDirection && local.direction === 0) return Math.max(0, base - 1)
      return base
    },
    commentCount () {
      return Number(this.post.children) || 0
    },
    payoutLabel () {
      return postPayoutLabel(this.post)
    },
    postLink () {
      return '/@' + this.author + '/' + this.permlink
    },
    commentsLink () {
      return this.postLink + '#comments'
    },
    moderation () {
      return this.moderationDecision({
        author: this.author,
        post: this.post,
        surface: 'post',
        itemKey: this.author + '/' + this.permlink
      })
    },
    moderationQuarantine () {
      return (this.moderation.reasons || []).some(reason =>
        reason.layer === CONTENT_LAYER.SAFETY_FLOOR
      )
    }
  },
  mounted () {
    // A ?peek= deep link opens the store from the immediate route watcher
    // before the nonce watcher exists, so start that first read here.
    this.ready = true
    document.addEventListener('pointerdown', this.onPressStart, true)
    document.addEventListener('click', this.onOutsideClick)
    if (this.peek.open && !this.fullPost && !this.loading) this.loadPost()
  },
  beforeUnmount () {
    document.removeEventListener('pointerdown', this.onPressStart, true)
    document.removeEventListener('click', this.onOutsideClick)
  },
  watch: {
    'peek.open': {
      immediate: true,
      handler (open) {
        if (!open) {
          this.reset()
          // The immediate run happens before a deep link has been parsed; do
          // not strip ?peek= before the route watcher has had a chance to open.
          if (this.ready) this.removeRoutePeek()
        }
      }
    },
    'peek.nonce' () {
      // Opening from a card or a deep link increments the nonce once, so the
      // load runs here instead of twice from both open and nonce watchers.
      if (!this.peek.open) return
      // Another card may have replaced the seed while the peek is open; show
      // that card immediately instead of the previous post until the read lands.
      this.fullPost = null
      this.error = ''
      this.loadPost()
      this.ensureRoutePeek()
    },
    '$route.query.peek': {
      immediate: true,
      handler (value) {
        this.handleRoutePeek(value)
      }
    },
    '$route.path' (to, from) {
      if (to === from) return
      this.navigatingAway = true
      this.openedByPush = false
      if (this.peek.open) closePostPeek()
      this.$nextTick(() => { this.navigatingAway = false })
    }
  },
  methods: {
    async loadPost () {
      const author = this.peek.author
      const permlink = this.peek.permlink
      if (!author || !permlink) return
      markPostSeenInBrowser(author, permlink)
      const requestId = ++this.requestId
      this.loading = true
      this.error = ''
      this.vaultPreview = null
      this.vaultLoading = false
      this.publicBody = ''
      try {
        const fresh = await fetchPostContent(author, permlink, { force: true })
        if (requestId !== this.requestId) return
        if (!fresh || !fresh.author) throw new Error(t('postPeek.notFound'))
        const target = this.peek.seed || fresh
        Object.assign(target, fresh)
        applyLocalPeekVote(target, this.loggedInUser)
        this.fullPost = target
        await this.prepareVaultPreview(target, requestId)
      } catch (error) {
        if (requestId !== this.requestId) return
        this.error = error?.message || t('postPeek.loadFailed')
      } finally {
        if (requestId === this.requestId) this.loading = false
      }
    },
    /**
     * Show only the public teaser for a Vault post in quick look. The full
     * unlock flow lives on the post page; duplicating it here would mean a
     * second entitlement state machine, so the quick look deliberately hands
     * premium readers to the full surface.
     */
    async prepareVaultPreview (post, requestId = this.requestId) {
      const summary = vaultSummary(post && post.json_metadata)
      if (!summary) return
      this.vaultPreview = summary
      this.publicBody = ''
      this.vaultLoading = true
      try {
        const { parseVaultMetadata, splitVaultBody } = await import('src/services/vault/vaultPayload')
        if (requestId !== this.requestId) return
        const metadata = parseVaultMetadata(post && post.json_metadata)
        const split = splitVaultBody(post && post.body, metadata ? metadata.mode : summary.mode)
        this.publicBody = split.publicBody
      } catch {
        if (requestId === this.requestId) this.publicBody = ''
      } finally {
        if (requestId === this.requestId) this.vaultLoading = false
      }
    },
    reset () {
      this.requestId += 1
      this.fullPost = null
      this.error = ''
      this.loading = false
      this.vaultPreview = null
      this.vaultLoading = false
      this.publicBody = ''
    },
    onVoted (weight) {
      noteLocalPeekVote(this.author, this.permlink, this.loggedInUser, weight)
    },
    requestClose () {
      closePostPeek()
    },
    onDialogModel (open) {
      if (!open) this.requestClose()
    },
    // The sheet is non-modal (seamless), so there is no Quasar backdrop to
    // catch an outside click. Dismiss it from anywhere else on the page while
    // leaving menus, other dialogs and the vote popup alone.
    isPeekSurface (target) {
      return target instanceof Element &&
        Boolean(target.closest('.post-peek, .q-menu, .q-tooltip, .q-dialog'))
    },
    onPressStart (event) {
      this.pressOnPeek = this.isPeekSurface(event.target)
    },
    onOutsideClick (event) {
      const startedOnPeek = this.pressOnPeek
      this.pressOnPeek = false
      if (!this.peek.open || this.isMobile) return
      const target = event.target
      if (!(target instanceof Element)) return
      // A press on the sheet can release after its control replaced itself
      // (the vote control swaps the buttons for the weight composer), leaving
      // the click on the page. Keep that press with the sheet. Keyboard
      // activation has no press detail and is judged by its target alone.
      if (startedOnPeek && event.detail !== 0) return
      if (this.isPeekSurface(target)) return
      // Links close the peek through the route watchers; calling back() here
      // would race the navigation the link is already starting.
      if (target.closest('a[href]')) return
      this.requestClose()
    },
    ensureRoutePeek () {
      if (!this.peek.open) return
      const key = peekKey(this.peek.author, this.peek.permlink)
      if (!key || this.$route.query.peek === key) return
      const alreadyOpen = Boolean(this.$route.query.peek)
      const query = { ...this.$route.query, peek: key }
      const navigation = { path: this.$route.path, query }
      if (alreadyOpen) {
        this.$router.replace(navigation).catch(() => {})
        return
      }
      this.openedByPush = this.peek.openedFromCard
      this.$router.push(navigation).catch(() => { this.openedByPush = false })
    },
    removeRoutePeek () {
      if (this.navigatingAway) return
      if (!this.$route.query.peek) {
        this.openedByPush = false
        return
      }
      if (this.openedByPush) {
        this.openedByPush = false
        this.$router.back()
        return
      }
      const query = { ...this.$route.query }
      delete query.peek
      this.$router.replace({ path: this.$route.path, query }).catch(() => {})
    },
    handleRoutePeek (value) {
      const parsed = parsePeekKey(value)
      if (!parsed) {
        if (this.peek.open) {
          this.openedByPush = false
          closePostPeek()
        }
        return
      }
      if (this.peek.open && this.peek.key === parsed.key) return
      openPostPeekFromRoute(parsed.author, parsed.permlink)
    }
  }
}
</script>
