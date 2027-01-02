<template>
  <q-page class="margin-notes">
    <div class="mn-shell">
      <header class="mn-header">
        <div class="mn-eyebrow">Anchored discussions</div>
        <h1 class="mn-title">Margin notes</h1>
        <p class="mn-intro">
          Anchor a discussion to an exact passage of a Hive post. Notes stay on this device until you
          choose to queue a reply, and every reply needs your explicit review before it enters the signing queue.
        </p>
      </header>

      <q-card flat bordered class="mn-card">
        <q-card-section>
          <div class="mn-post-form">
            <q-input
              v-model="authorInput"
              outlined
              dense
              label="Post author"
              placeholder="alice"
              @keyup.enter="loadPost"
            />
            <q-input
              v-model="permlinkInput"
              outlined
              dense
              label="Post permlink"
              placeholder="my-post"
              @keyup.enter="loadPost"
            />
            <q-btn
              no-caps
              unelevated
              color="primary"
              icon="article"
              label="Load post"
              :loading="postLoading"
              @click="loadPost"
            />
          </div>

          <p v-if="activePost" class="mn-post-meta">
            Viewing
            <router-link :to="'/@' + activePost.author + '/' + activePost.permlink">
              @{{ activePost.author }}/{{ activePost.permlink }}
            </router-link>
            <span class="mn-dot">·</span>
            {{ $formatNumber(postBody.length) }} characters
          </p>

          <q-banner v-if="postError" class="mn-banner mn-banner--error" rounded>
            <template #avatar>
              <q-icon name="error_outline" color="negative" aria-hidden="true" />
            </template>
            <div class="mn-banner__title">Post could not be loaded</div>
            <div class="mn-banner__copy">{{ postError }}</div>
            <div class="mn-banner__copy">
              You can paste the post body below to keep working offline. Nothing is uploaded or published.
            </div>
          </q-banner>

          <div v-if="postError || showPaste" class="mn-paste">
            <q-input
              v-model="pastedBody"
              type="textarea"
              outlined
              autogrow
              label="Paste the post body"
              placeholder="Paste the text of the post here to anchor notes while offline."
              :input-style="{ minHeight: '110px' }"
            />
            <div class="mn-actions">
              <q-btn
                no-caps
                unelevated
                color="primary"
                icon="content_paste_go"
                label="Use pasted body"
                :disable="!pastedBody.trim()"
                @click="usePastedBody"
              />
              <q-btn
                v-if="activePost"
                flat
                no-caps
                color="primary"
                label="Cancel"
                @click="showPaste = false"
              />
            </div>
          </div>

          <p v-if="!activePost && !postLoading && !postError" class="mn-hint">
            Enter an author and permlink, or open a post's margin-notes link, to begin.
            <q-btn flat dense no-caps color="primary" label="Paste a body instead" @click="showPaste = !showPaste" />
          </p>
        </q-card-section>
      </q-card>

      <template v-if="activePost && postBody">
        <div class="mn-grid">
          <section class="mn-card mn-reading" aria-labelledby="mn-body-heading">
            <div class="mn-section-head">
              <h2 id="mn-body-heading" class="mn-section-title">Post body</h2>
              <span class="mn-hint">Select text, then choose “Add note to selection”.</span>
            </div>
            <div
              ref="bodyText"
              class="mn-body-text"
              tabindex="0"
              @mouseup="captureSelection"
              @keyup="captureSelection"
              @touchend="captureSelection"
            >{{ postBody }}</div>
            <div v-if="selectionDraft" class="mn-selection">
              <div class="mn-selection__quote">
                Selected: <q>{{ selectionDraft.quote }}</q>
              </div>
              <q-btn
                no-caps
                unelevated
                color="primary"
                icon="format_quote"
                label="Add note to selection"
                :loading="creatingAnchor"
                @click="useSelection"
              />
            </div>
          </section>

          <section class="mn-card mn-compose" aria-labelledby="mn-compose-heading">
            <div class="mn-section-head">
              <h2 id="mn-compose-heading" class="mn-section-title">Write a note</h2>
            </div>

            <div v-if="composeAnchor" class="mn-anchor-preview">
              <div class="mn-eyebrow">Anchor</div>
              <blockquote class="mn-quote">{{ composeAnchor.quote }}</blockquote>
              <div v-if="composeAnchor.prefix || composeAnchor.suffix" class="mn-context">
                <span v-if="composeAnchor.prefix">…{{ composeAnchor.prefix }}</span><q>{{ composeAnchor.quote }}</q><span v-if="composeAnchor.suffix">{{ composeAnchor.suffix }}…</span>
              </div>
              <div class="mn-anchor-meta">
                Offset {{ composeAnchor.offset }}
                <span class="mn-dot">·</span>
                {{ composeAnchor.quote.length }} characters
              </div>
              <q-btn flat dense no-caps color="primary" label="Clear anchor" @click="clearAnchor" />
            </div>
            <p v-else class="mn-hint">
              Select a passage in the post body to create an anchor. Notes need a quote so they can be
              found again if the post is edited.
            </p>

            <q-input
              v-model="composeBody"
              type="textarea"
              outlined
              autogrow
              label="Your note"
              placeholder="What do you want to say about this passage?"
              :input-style="{ minHeight: '90px' }"
              maxlength="2000"
              counter
            />

            <div class="mn-actions">
              <q-btn
                no-caps
                unelevated
                color="primary"
                icon="save"
                label="Save local note"
                :disable="!canCompose"
                :loading="savingLocal"
                @click="saveLocalNote"
              />
              <q-btn
                no-caps
                outline
                color="primary"
                icon="rate_review"
                label="Prepare reply"
                :disable="!canCompose"
                @click="prepareReply"
              />
            </div>
            <p class="mn-hint">
              Local notes stay in this browser. Preparing a reply only shows a review; nothing is added
              to the queue until you confirm below.
            </p>

            <q-banner v-if="queueReview" class="mn-banner mn-review" rounded>
              <div class="mn-banner__title">Review before queueing</div>
              <p class="mn-banner__copy">
                This reply will be added to your signing queue for @{{ queueReview.account }}. It will
                not be signed or broadcast until you approve it in your wallet.
              </p>
              <dl class="mn-review__meta">
                <div>
                  <dt>Parent</dt>
                  <dd>@{{ queueReview.parentAuthor }}/{{ queueReview.parentPermlink }}</dd>
                </div>
                <div>
                  <dt>Author</dt>
                  <dd>@{{ queueReview.author }}</dd>
                </div>
                <div>
                  <dt>Permlink</dt>
                  <dd>{{ queueReview.permlink }}</dd>
                </div>
                <div>
                  <dt>Title</dt>
                  <dd>{{ queueReview.title || '(empty reply title)' }}</dd>
                </div>
              </dl>
              <blockquote class="mn-quote">{{ queueReview.quote }}</blockquote>
              <pre class="mn-review__body">{{ queueReview.body }}</pre>
              <q-checkbox
                v-model="queueConfirmed"
                label="I reviewed this reply and want to add it to my signing queue."
              />
              <div class="mn-actions">
                <q-btn
                  no-caps
                  unelevated
                  color="primary"
                  icon="playlist_add"
                  label="Add to queue"
                  :disable="!queueReview || !queueConfirmed"
                  @click="addReplyToQueue"
                />
                <q-btn flat no-caps color="primary" label="Cancel" @click="cancelQueueReview" />
              </div>
            </q-banner>

            <q-banner v-if="!currentUser" class="mn-banner mn-banner--muted" rounded>
              <div class="mn-banner__copy">
                Sign in to prepare a reply. You can still save local notes without an account.
              </div>
              <div class="mn-actions">
                <q-btn no-caps flat color="primary" label="Sign in" @click="openLogin" />
              </div>
            </q-banner>
          </section>
        </div>

        <section class="mn-card mn-notes" aria-labelledby="mn-notes-heading">
          <div class="mn-section-head">
            <h2 id="mn-notes-heading" class="mn-section-title">Notes on this post</h2>
            <div class="mn-notes__tools">
              <span class="mn-hint">{{ allNotes.length }} {{ allNotes.length === 1 ? 'note' : 'notes' }}</span>
              <q-btn
                flat
                dense
                no-caps
                color="primary"
                icon="refresh"
                label="Refresh discussion"
                :loading="notesLoading"
                @click="loadDiscussion"
              />
            </div>
          </div>

          <q-banner v-if="notesError" class="mn-banner mn-banner--error" rounded>
            <template #avatar>
              <q-icon name="error_outline" color="negative" aria-hidden="true" />
            </template>
            <div class="mn-banner__title">Published replies could not be loaded</div>
            <div class="mn-banner__copy">{{ notesError }}</div>
            <div class="mn-banner__copy">
              Local notes are still shown below. You can paste discussion JSON to read published notes.
            </div>
          </q-banner>

          <q-banner v-if="sharedNoteMessage" class="mn-banner mn-banner--error" rounded>
            <template #avatar>
              <q-icon name="info_outline" color="warning" aria-hidden="true" />
            </template>
            <div class="mn-banner__title">Shared note unavailable</div>
            <div class="mn-banner__copy">{{ sharedNoteMessage }}</div>
          </q-banner>

          <details class="mn-discussion-json">
            <summary>Paste discussion JSON (offline fallback)</summary>
            <q-input
              v-model="pastedComments"
              type="textarea"
              outlined
              autogrow
              label="Discussion JSON"
              placeholder="Paste the response from bridge.get_discussion or an array of replies."
              :input-style="{ minHeight: '90px' }"
            />
            <div class="mn-actions">
              <q-btn
                no-caps
                unelevated
                color="primary"
                icon="data_object"
                label="Read comments JSON"
                :disable="!pastedComments.trim()"
                @click="loadPastedComments"
              />
            </div>
          </details>

          <q-banner v-if="!allNotes.length" class="mn-banner mn-banner--muted" rounded>
            <div class="mn-banner__copy">
              No margin notes for this post yet. Select a passage above to start one.
            </div>
          </q-banner>

          <div v-else class="mn-note-list">
            <article
              v-for="note in allNotes"
              :key="note.id"
              class="mn-note"
              :data-note-id="note.id"
              :class="{
                'mn-note--resolved': isResolved(note),
                'mn-note--highlighted': highlightedNoteId === note.id
              }"
            >
              <header class="mn-note__head">
                <div class="mn-note__who">
                  <q-chip dense square outline color="primary" class="mn-chip">
                    {{ noteKindLabel(note) }}
                  </q-chip>
                  <span v-if="note.kind === 'local'" class="mn-hint">Only on this device</span>
                  <span v-else-if="note.kind === 'shared'" class="mn-hint">Opened from a shared link</span>
                  <span v-else-if="note.author" class="mn-note__author">@{{ note.author }}</span>
                </div>
                <q-btn
                  flat
                  dense
                  no-caps
                  :color="isResolved(note) ? 'positive' : 'primary'"
                  :icon="isResolved(note) ? 'check_circle' : 'radio_button_unchecked'"
                  :label="isResolved(note) ? 'Resolved' : 'Mark resolved'"
                  @click="toggleResolved(note)"
                />
              </header>

              <blockquote class="mn-quote">{{ note.anchor.quote }}</blockquote>
              <div v-if="note.anchor.prefix || note.anchor.suffix" class="mn-context">
                <span v-if="note.anchor.prefix">…{{ note.anchor.prefix }}</span><q>{{ note.anchor.quote }}</q><span v-if="note.anchor.suffix">{{ note.anchor.suffix }}…</span>
              </div>

              <p v-if="note.body" class="mn-note__body">{{ note.body }}</p>
              <p v-else class="mn-hint">This shared anchor has no note text.</p>

              <footer class="mn-note__actions">
                <q-btn
                  flat
                  dense
                  no-caps
                  color="primary"
                  icon="link"
                  label="Copy share link"
                  @click="copyShareLink(note)"
                />
                <q-btn
                  v-if="note.kind === 'local'"
                  flat
                  dense
                  no-caps
                  color="negative"
                  icon="delete_outline"
                  label="Delete"
                  @click="deleteLocalNote(note)"
                />
                <span v-if="note.created" class="mn-hint">{{ formatDate(note.created) }}</span>
              </footer>
            </article>
          </div>
          <p class="mn-hint">
            Resolved markers on local notes are stored on this device; published replies are never
            edited or voted on to mark them resolved.
          </p>
        </section>
      </template>
    </div>
  </q-page>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { formatDate, formatNumber } from 'src/i18n'
import { openLogin } from 'src/utils/openLogin'
import { isPlainObject, normalizeAccountName } from 'src/utils/primitives'
import { isValidHiveAccountName } from 'src/services/blog/blogHost'
import { apiGetContent, bridgeRequest } from 'src/services/api'
import { flattenDiscussion } from 'src/services/comments'
import {
  addLocalNote,
  buildMarginReplyOperation,
  createNoteAnchor,
  decodeLocalNoteFragment,
  listLocalNotes,
  markResolved,
  MAX_LOCATE_BODY,
  MAX_QUOTE_LENGTH,
  parseNoteMetadata,
  parseShareNoteUrl,
  removeLocalNote,
  shareNoteUrl
} from 'src/services/publishing/marginNotes'

function cleanPermlink (value) {
  const text = String(value || '').trim().toLowerCase()
  return /^[a-z0-9][a-z0-9._-]{0,255}$/.test(text) ? text : ''
}

export default {
  name: 'MarginNotesPage',
  data () {
    return {
      authorInput: '',
      permlinkInput: '',
      postLoading: false,
      postError: '',
      showPaste: false,
      pastedBody: '',
      activePost: null,
      postBody: '',
      selectionDraft: null,
      creatingAnchor: false,
      composeAnchor: null,
      composeBody: '',
      savingLocal: false,
      localNotes: [],
      publishedNotes: [],
      notesLoading: false,
      notesError: '',
      pastedComments: '',
      sharedNote: null,
      shareNoteRef: null,
      shareNoteRequested: false,
      sharedNoteMessage: '',
      highlightedNoteId: '',
      queueReview: null,
      queueConfirmed: false,
      resolvedOverrides: {},
      postLoadId: 0
    }
  },
  computed: {
    currentUser () {
      return (this.$hiveStore && this.$hiveStore.user && this.$hiveStore.user.username) || ''
    },
    canCompose () {
      return Boolean(this.activePost && this.composeAnchor && this.composeBody.trim())
    },
    allNotes () {
      const notes = []
      const seen = new Set()
      const add = note => {
        if (!note || seen.has(note.id)) return
        seen.add(note.id)
        notes.push(note)
      }
      add(this.sharedNote)
      for (const note of this.localNotes) add(note)
      for (const note of this.publishedNotes) add(note)
      return notes
    }
  },
  watch: {
    '$route.fullPath' () {
      this.initFromRoute()
    }
  },
  mounted () {
    setPageMeta({
      title: 'Margin notes — banksia.io',
      description: 'Anchor local notes and reviewed replies to exact passages in Hive posts, with robust quote fallback after edits.'
    })
    this.initFromRoute()
  },
  methods: {
    normalizeAuthor (value) {
      const clean = normalizeAccountName(value)
      return isValidHiveAccountName(clean) ? clean : ''
    },
    readPostRef () {
      const author = this.normalizeAuthor(this.authorInput)
      const permlink = cleanPermlink(this.permlinkInput)
      if (!author || !permlink) return null
      return { author, permlink }
    },
    parsePostQuery () {
      const query = this.$route && this.$route.query ? this.$route.query.post : ''
      if (typeof query !== 'string') return null
      const trimmed = query.trim().replace(/^@/, '')
      const slash = trimmed.indexOf('/')
      if (slash <= 0) return null
      const author = this.normalizeAuthor(trimmed.slice(0, slash))
      const permlink = cleanPermlink(trimmed.slice(slash + 1))
      if (!author || !permlink) return null
      return { author, permlink }
    },
    initFromRoute () {
      const params = (this.$route && this.$route.params) || {}
      const routeAuthor = this.normalizeAuthor(params.author || '')
      const routePermlink = cleanPermlink(params.permlink || '')
      const queryRef = (!routeAuthor || !routePermlink) ? this.parsePostQuery() : null
      const ref = routeAuthor && routePermlink
        ? { author: routeAuthor, permlink: routePermlink }
        : queryRef
      if (!ref) {
        const hash = this.$route && typeof this.$route.hash === 'string' ? this.$route.hash : ''
        const decoded = hash ? decodeLocalNoteFragment(hash) : null
        const keepSharedAnchor = Boolean(
          decoded &&
          this.activePost &&
          decoded.postAuthor === this.activePost.author &&
          decoded.postPermlink === this.activePost.permlink
        )
        if (keepSharedAnchor) {
          this.shareNoteRef = null
          this.shareNoteRequested = false
          this.sharedNoteMessage = ''
          this.highlightedNoteId = ''
          this.applySharedAnchorFromRoute()
          return
        }
        this.clearActivePost()
        return
      }
      const share = this.readShareRouteInfo(ref)
      const query = (this.$route && this.$route.query) || {}
      const queryNote = typeof query.note === 'string' && query.note.trim()
      const hashNote = Boolean(share && typeof share.hash === 'string' && share.hash.startsWith('n-'))
      this.shareNoteRef = share && share.note ? share.note : null
      this.shareNoteRequested = Boolean(queryNote || hashNote)
      this.authorInput = ref.author
      this.permlinkInput = ref.permlink
      this.loadPost()
    },
    readShareRouteInfo (ref) {
      const route = this.$route || {}
      const fullPath = typeof route.fullPath === 'string' ? route.fullPath : ''
      const parsed = fullPath ? parseShareNoteUrl(fullPath) : null
      if (parsed && parsed.note) return parsed
      const query = route.query || {}
      const queryNote = typeof query.note === 'string' ? query.note.trim() : ''
      if (queryNote && ref) {
        const hash = typeof route.hash === 'string' ? route.hash : ''
        const synthetic = '/@' + ref.author + '/' + ref.permlink + '/notes?note=' +
          encodeURIComponent(queryNote) + hash
        const fallback = parseShareNoteUrl(synthetic)
        if (fallback) return fallback
      }
      return parsed
    },
    clearActivePost () {
      this.postLoadId += 1
      this.postLoading = false
      this.activePost = null
      this.postBody = ''
      this.postError = ''
      this.showPaste = false
      this.pastedBody = ''
      this.authorInput = ''
      this.permlinkInput = ''
      this.localNotes = []
      this.shareNoteRef = null
      this.shareNoteRequested = false
      this.sharedNoteMessage = ''
      this.highlightedNoteId = ''
      this.notesLoading = false
      this.resetPostState()
    },
    resetPostState () {
      this.selectionDraft = null
      this.composeAnchor = null
      this.composeBody = ''
      this.queueReview = null
      this.queueConfirmed = false
      this.notesError = ''
      this.publishedNotes = []
      this.sharedNote = null
      this.sharedNoteMessage = ''
      this.highlightedNoteId = ''
      this.resolvedOverrides = {}
    },
    setActivePost ({ author, permlink, body }) {
      this.activePost = { author, permlink }
      this.postBody = body
      this.resetPostState()
      this.refreshLocalNotes()
      this.applySharedAnchorFromRoute()
    },
    async loadPost () {
      const ref = this.readPostRef()
      if (!ref) {
        this.postError = 'Enter a valid Hive author and permlink (for example alice and my-post).'
        return
      }
      this.authorInput = ref.author
      this.permlinkInput = ref.permlink
      this.postError = ''
      this.postLoading = true
      this.activePost = null
      this.postBody = ''
      this.localNotes = []
      this.resetPostState()
      const loadId = ++this.postLoadId
      try {
        const post = await apiGetContent(ref.author, ref.permlink)
        if (loadId !== this.postLoadId) return
        const body = post && typeof post.body === 'string' ? post.body : ''
        if (!post || !post.author || !body.trim()) {
          throw new Error('The post was not found, or it has no readable text body.')
        }
        if (body.length > MAX_LOCATE_BODY) {
          throw new Error('This post body is too large for margin notes (maximum ' + formatNumber(MAX_LOCATE_BODY) + ' characters).')
        }
        this.showPaste = false
        this.setActivePost({ author: ref.author, permlink: ref.permlink, body })
        this.loadDiscussion()
      } catch (error) {
        if (loadId !== this.postLoadId) return
        this.postError = (error && error.message) || 'The post could not be loaded from the public API.'
      } finally {
        if (loadId === this.postLoadId) this.postLoading = false
      }
    },
    usePastedBody () {
      const ref = this.readPostRef()
      if (!ref) {
        this.postError = 'Enter a valid author and permlink before pasting a post body.'
        return
      }
      const body = this.pastedBody
      if (!body.trim()) {
        this.postError = 'Paste the post body first.'
        return
      }
      if (body.length > MAX_LOCATE_BODY) {
        this.postError = 'This post body is too large for margin notes (maximum ' + formatNumber(MAX_LOCATE_BODY) + ' characters).'
        return
      }
      this.authorInput = ref.author
      this.permlinkInput = ref.permlink
      this.postError = ''
      this.showPaste = false
      this.setActivePost({ author: ref.author, permlink: ref.permlink, body })
      this.loadDiscussion()
    },
    async loadDiscussion () {
      if (!this.activePost) return
      const active = this.activePost
      this.notesLoading = true
      this.notesError = ''
      try {
        const discussion = await bridgeRequest('get_discussion', {
          author: active.author,
          permlink: active.permlink
        })
        if (this.activePost !== active) return
        this.publishedNotes = this.notesFromDiscussion(discussion)
        this.resolveSharedNote()
      } catch (error) {
        if (this.activePost !== active) return
        this.notesError = (error && error.message) || 'The public discussion endpoint did not respond.'
        this.resolveSharedNote('load')
      } finally {
        if (this.activePost === active) this.notesLoading = false
      }
    },
    notesFromDiscussion (discussion) {
      if (!discussion) return []
      if (Array.isArray(discussion)) return this.notesFromComments(discussion)
      if (!isPlainObject(discussion)) return []
      if (Array.isArray(discussion.comments)) return this.notesFromComments(discussion.comments)
      if (discussion.json_metadata !== undefined && (discussion.author || discussion.permlink)) {
        return this.notesFromComments([discussion])
      }
      const rootKey = this.activePost.author + '/' + this.activePost.permlink
      const flat = flattenDiscussion(discussion, rootKey, { sort: 'new' })
      return this.notesFromComments(flat.map(item => item.comment))
    },
    notesFromComments (comments) {
      const active = this.activePost
      if (!active || !Array.isArray(comments)) return []
      const notes = []
      const seen = new Set()
      for (const comment of comments) {
        if (!isPlainObject(comment)) continue
        const rawMetadata = comment.json_metadata !== undefined ? comment.json_metadata : comment.metadata
        const meta = parseNoteMetadata(rawMetadata)
        if (!meta) continue
        if (meta.post.author !== active.author || meta.post.permlink !== active.permlink) continue
        const author = normalizeAccountName(comment.author || '')
        const permlink = cleanPermlink(comment.permlink || '')
        const id = 'published:' + author + '/' + (permlink || (meta.anchor.hash + ':' + meta.anchor.offset))
        if (seen.has(id)) continue
        seen.add(id)
        notes.push({
          id,
          kind: 'published',
          author,
          permlink,
          body: typeof comment.body === 'string' ? comment.body : '',
          anchor: meta.anchor,
          created: typeof comment.created === 'string' ? comment.created : '',
          resolved: false
        })
      }
      notes.sort((a, b) => {
        const left = Date.parse(a.created || '') || 0
        const right = Date.parse(b.created || '') || 0
        return right - left
      })
      return notes
    },
    loadPastedComments () {
      if (!this.activePost) return
      const text = this.pastedComments.trim()
      if (!text) {
        this.notesError = 'Paste discussion JSON first.'
        return
      }
      let parsed
      try {
        parsed = JSON.parse(text)
      } catch {
        this.notesError = 'That discussion JSON could not be parsed.'
        return
      }
      const notes = this.notesFromDiscussion(parsed)
      if (!notes.length) {
        this.publishedNotes = []
        this.notesError = 'No margin notes for this post were found in that JSON. Each reply needs valid banksia_anchor metadata.'
        return
      }
      this.publishedNotes = notes
      this.notesError = ''
      this.pastedComments = ''
      this.resolveSharedNote()
      this.$q.notify({ type: 'info', message: 'Loaded published margin notes from pasted JSON.' })
    },
    refreshLocalNotes () {
      if (!this.activePost) {
        this.localNotes = []
        return
      }
      this.localNotes = listLocalNotes({
        postAuthor: this.activePost.author,
        postPermlink: this.activePost.permlink
      }).map(note => ({
        ...note,
        kind: 'local',
        created: note.createdAt ? new Date(note.createdAt).toISOString() : ''
      }))
    },
    applySharedAnchorFromRoute () {
      const active = this.activePost
      const hash = this.$route && typeof this.$route.hash === 'string' ? this.$route.hash : ''
      if (!active || !hash) {
        this.sharedNote = null
        return
      }
      const decoded = decodeLocalNoteFragment(hash)
      if (!decoded || decoded.postAuthor !== active.author || decoded.postPermlink !== active.permlink) {
        this.sharedNote = null
        return
      }
      this.sharedNote = {
        id: 'shared:' + hash.slice(0, 48),
        kind: 'shared',
        author: '',
        permlink: '',
        anchor: decoded.anchor,
        body: decoded.body || '',
        resolved: false,
        created: ''
      }
    },
    resolveSharedNote (loadError = '') {
      const ref = this.shareNoteRef
      if (!ref) {
        if (this.shareNoteRequested) {
          this.sharedNoteMessage = loadError
            ? 'The shared note could not be loaded because the published discussion did not respond. Try refreshing.'
            : 'This shared note link is invalid or incomplete.'
          this.shareNoteRequested = false
        }
        return
      }
      if (loadError) {
        this.sharedNoteMessage = 'The shared note @' + ref.author + '/' + ref.permlink +
          ' could not be loaded because the published discussion did not respond. Try refreshing.'
        this.highlightedNoteId = ''
        return
      }
      const targetId = 'published:' + ref.author + '/' + ref.permlink
      const matched = this.publishedNotes.some(note => note.id === targetId)
      if (matched) {
        this.highlightedNoteId = targetId
        this.sharedNoteMessage = ''
        this.$nextTick(() => this.scrollToNote(targetId))
      } else {
        this.highlightedNoteId = ''
        this.sharedNoteMessage = 'The shared note @' + ref.author + '/' + ref.permlink +
          ' is not in this post’s published discussion. It may have been deleted, expired, or not yet indexed.'
      }
      this.shareNoteRef = null
      this.shareNoteRequested = false
    },
    scrollToNote (noteId) {
      if (!noteId || typeof document === 'undefined') return
      const root = this.$el && typeof this.$el.querySelectorAll === 'function' ? this.$el : null
      if (!root) return
      const noteKey = String(noteId)
      let target = null
      for (const element of root.querySelectorAll('[data-note-id]')) {
        if (element.getAttribute('data-note-id') === noteKey) {
          target = element
          break
        }
      }
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
    },
    captureSelection () {
      const pane = this.$refs.bodyText
      if (!pane || typeof window === 'undefined' || !window.getSelection) return
      const selection = window.getSelection()
      if (!selection || !selection.rangeCount || selection.isCollapsed) {
        this.selectionDraft = null
        return
      }
      const range = selection.getRangeAt(0)
      if (!pane.contains(range.startContainer) || !pane.contains(range.endContainer)) return
      const prefixRange = document.createRange()
      prefixRange.selectNodeContents(pane)
      prefixRange.setEnd(range.startContainer, range.startOffset)
      const start = prefixRange.toString().length
      const quote = range.toString()
      if (!quote.trim()) {
        this.selectionDraft = null
        return
      }
      const end = start + quote.length
      if (start >= 0 && end <= this.postBody.length && this.postBody.slice(start, end) === quote) {
        this.selectionDraft = { start, end, quote }
        return
      }
      const fallbackStart = this.postBody.indexOf(quote)
      if (fallbackStart === -1) {
        this.selectionDraft = null
        return
      }
      this.selectionDraft = {
        start: fallbackStart,
        end: fallbackStart + quote.length,
        quote
      }
    },
    async useSelection () {
      if (!this.selectionDraft || !this.postBody) return
      if (this.selectionDraft.end - this.selectionDraft.start > MAX_QUOTE_LENGTH) {
        this.$q.notify({ type: 'warning', message: 'Select a passage of 2,000 characters or fewer.' })
        return
      }
      this.creatingAnchor = true
      try {
        const anchor = await createNoteAnchor({
          body: this.postBody,
          start: this.selectionDraft.start,
          end: this.selectionDraft.end
        })
        if (!anchor) throw new Error('That selection could not be anchored.')
        this.composeAnchor = anchor
        this.selectionDraft = null
        this.queueReview = null
        this.queueConfirmed = false
        this.$q.notify({ type: 'info', message: 'Selection anchored. Add your note and choose how to save it.' })
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: (error && error.message) || 'That selection could not be anchored.'
        })
      } finally {
        this.creatingAnchor = false
      }
    },
    clearAnchor () {
      this.composeAnchor = null
      this.selectionDraft = null
      this.queueReview = null
      this.queueConfirmed = false
    },
    saveLocalNote () {
      if (!this.activePost || !this.composeAnchor) return
      const body = this.composeBody.trim()
      if (!body) {
        this.$q.notify({ type: 'warning', message: 'Write a note before saving it.' })
        return
      }
      this.savingLocal = true
      try {
        const record = addLocalNote({
          postAuthor: this.activePost.author,
          postPermlink: this.activePost.permlink,
          anchor: this.composeAnchor,
          body
        })
        if (!record) throw new Error('This note could not be saved locally. Your browser storage may be full or blocked.')
        this.composeBody = ''
        this.refreshLocalNotes()
        this.$q.notify({
          type: 'positive',
          message: 'Saved locally on this device. Nothing was posted or added to the queue.'
        })
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: (error && error.message) || 'This note could not be saved locally.'
        })
      } finally {
        this.savingLocal = false
      }
    },
    prepareReply () {
      if (!this.activePost || !this.composeAnchor) return
      const body = this.composeBody.trim()
      if (!body) {
        this.$q.notify({ type: 'warning', message: 'Write a note before preparing a reply.' })
        return
      }
      if (!this.currentUser) {
        this.$q.notify({ type: 'warning', message: 'Sign in to prepare a reply.' })
        openLogin()
        return
      }
      const operation = buildMarginReplyOperation({
        account: this.currentUser,
        parentAuthor: this.activePost.author,
        parentPermlink: this.activePost.permlink,
        body,
        anchor: this.composeAnchor
      })
      if (!operation) {
        this.$q.notify({ type: 'negative', message: 'This reply could not be prepared. Check the anchor and try again.' })
        return
      }
      const op = operation[2] && operation[2][1] ? operation[2][1] : {}
      this.queueReview = {
        operation,
        account: operation[0],
        parentAuthor: op.parent_author,
        parentPermlink: op.parent_permlink,
        author: op.author,
        permlink: op.permlink,
        title: op.title || '',
        body: op.body,
        quote: this.composeAnchor.quote
      }
      this.queueConfirmed = false
      this.$q.notify({
        type: 'info',
        message: 'Review the prepared reply, then confirm before adding it to your signing queue.'
      })
    },
    addReplyToQueue () {
      if (!this.queueReview || !this.queueConfirmed) return
      if (!this.currentUser || this.currentUser !== this.queueReview.account) {
        this.$q.notify({ type: 'warning', message: 'Sign in with @' + this.queueReview.account + ' to queue this reply.' })
        return
      }
      try {
        this.$hiveStore.addToQueue(this.queueReview.operation)
        this.queueReview = null
        this.queueConfirmed = false
        this.composeBody = ''
        this.$q.notify({
          type: 'info',
          message: 'Reply added to your signing queue. Approve it in your wallet to publish; nothing has been broadcast yet.'
        })
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: (error && error.message) || 'This reply could not be added to the queue.'
        })
      }
    },
    cancelQueueReview () {
      this.queueReview = null
      this.queueConfirmed = false
    },
    isResolved (note) {
      if (!note) return false
      if (note.kind === 'local') return Boolean(note.resolved)
      return Boolean(this.resolvedOverrides[note.id])
    },
    toggleResolved (note) {
      if (!note || !this.activePost) return
      if (note.kind === 'local') {
        const updated = markResolved(note.id, !note.resolved, {
          postAuthor: this.activePost.author,
          postPermlink: this.activePost.permlink
        })
        if (updated) {
          this.refreshLocalNotes()
        } else {
          this.$q.notify({
            type: 'negative',
            message: 'The note could not be updated on this device. Your browser storage may be full or blocked.'
          })
        }
        return
      }
      const next = !this.isResolved(note)
      this.resolvedOverrides = { ...this.resolvedOverrides, [note.id]: next }
    },
    deleteLocalNote (note) {
      if (!note || note.kind !== 'local' || !this.activePost) return
      const removed = removeLocalNote(note.id, {
        postAuthor: this.activePost.author,
        postPermlink: this.activePost.permlink
      })
      if (removed) {
        this.refreshLocalNotes()
        this.$q.notify({ type: 'info', message: 'Local note deleted from this device.' })
      } else {
        this.$q.notify({
          type: 'negative',
          message: 'The note could not be deleted from this device. Your browser storage may be full or blocked.'
        })
      }
    },
    async copyShareLink (note) {
      if (!note || !this.activePost) return
      let relative
      let bodyOmitted = false
      if (note.kind === 'published' && note.author && note.permlink) {
        relative = shareNoteUrl({
          postAuthor: this.activePost.author,
          postPermlink: this.activePost.permlink,
          noteAuthor: note.author,
          notePermlink: note.permlink
        })
      } else {
        const base = {
          postAuthor: this.activePost.author,
          postPermlink: this.activePost.permlink,
          anchor: note.anchor
        }
        relative = shareNoteUrl({ ...base, body: note.body || '' })
        if (!relative && note.body) {
          relative = shareNoteUrl({ ...base, body: '' })
          bodyOmitted = Boolean(relative)
        }
      }
      if (!relative) {
        this.$q.notify({ type: 'negative', message: 'A share link could not be built for this note.' })
        return
      }
      const absolute = typeof window !== 'undefined' && window.location
        ? window.location.origin + relative
        : relative
      try {
        if (typeof navigator === 'undefined' || !navigator.clipboard || !navigator.clipboard.writeText) {
          throw new Error('Clipboard unavailable')
        }
        await navigator.clipboard.writeText(absolute)
        this.$q.notify({
          type: 'positive',
          message: note.kind === 'published'
            ? 'Share link copied.'
            : bodyOmitted
              ? 'Share link copied with the anchor only; the note text was too long for a URL fragment.'
              : 'Share link copied. The note text is inside the URL fragment and is not uploaded.'
        })
      } catch {
        this.$q.notify({
          type: 'warning',
          message: 'Could not copy automatically. Share link: ' + absolute,
          timeout: 8000
        })
      }
    },
    noteKindLabel (note) {
      if (note.kind === 'local') return 'Local'
      if (note.kind === 'shared') return 'Shared link'
      return 'Published reply'
    },
    formatDate (value) {
      try {
        return formatDate(value) || value
      } catch {
        return value
      }
    },
    openLogin () {
      openLogin()
    }
  }
}
</script>

<style scoped>
.margin-notes {
  background: var(--c-bg);
  color: var(--c-text);
}

.mn-shell {
  width: min(1180px, 100%);
  margin: 0 auto;
  padding: var(--space-6, 24px) var(--space-4, 16px) var(--space-8, 48px);
  display: grid;
  gap: var(--space-4, 16px);
}

.mn-header {
  display: grid;
  gap: 6px;
}

.mn-eyebrow {
  font-size: var(--fs-xs, 12px);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--c-text-muted);
}

.mn-title {
  margin: 0;
  font-size: var(--fs-xl, 30px);
  line-height: 1.15;
}

.mn-intro {
  margin: 0;
  max-width: 78ch;
  color: var(--c-text-muted);
  font-size: var(--fs-base, 15px);
  line-height: 1.55;
}

.mn-card {
  padding: var(--space-4, 16px);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg, 14px);
  background: var(--c-surface);
}

.mn-post-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3, 12px);
}

.mn-post-form > .q-input {
  flex: 1 1 190px;
}

.mn-post-meta {
  margin: var(--space-3, 12px) 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm, 13px);
}

.mn-post-meta a {
  color: var(--c-link);
}

.mn-dot {
  margin: 0 4px;
  color: var(--c-text-muted);
}

.mn-banner {
  margin-top: var(--space-3, 12px);
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
}

.mn-banner--error {
  border-color: var(--c-negative);
}

.mn-banner--muted {
  color: var(--c-text-muted);
}

.mn-banner__title {
  font-weight: 700;
}

.mn-banner__copy {
  font-size: var(--fs-sm, 13px);
  line-height: 1.5;
}

.mn-paste {
  margin-top: var(--space-3, 12px);
  display: grid;
  gap: var(--space-2, 8px);
}

.mn-actions {
  margin-top: var(--space-3, 12px);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2, 8px);
}

.mn-hint {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm, 13px);
  line-height: 1.45;
}

.mn-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: var(--space-4, 16px);
  align-items: start;
}

.mn-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2, 8px);
  margin-bottom: var(--space-3, 12px);
}

.mn-section-title {
  margin: 0;
  font-size: var(--fs-lg, 19px);
}

.mn-body-text {
  max-height: 520px;
  overflow: auto;
  padding: var(--space-3, 12px);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md, 10px);
  background: var(--c-surface-2);
  color: var(--c-text);
  font-family: inherit;
  font-size: var(--fs-base, 15px);
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.mn-body-text::selection {
  background: color-mix(in srgb, var(--c-link) 30%, transparent);
}

.mn-selection {
  margin-top: var(--space-3, 12px);
  padding: var(--space-3, 12px);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md, 10px);
  background: var(--c-surface-2);
  display: grid;
  gap: var(--space-2, 8px);
}

.mn-selection__quote {
  font-size: var(--fs-sm, 13px);
  color: var(--c-text-muted);
  overflow-wrap: anywhere;
}

.mn-compose {
  display: grid;
  gap: var(--space-3, 12px);
}

.mn-compose .mn-section-head {
  margin-bottom: 0;
}

.mn-anchor-preview {
  padding: var(--space-3, 12px);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md, 10px);
  background: var(--c-surface-2);
  display: grid;
  gap: var(--space-2, 8px);
}

.mn-anchor-meta {
  color: var(--c-text-muted);
  font-size: var(--fs-xs, 12px);
}

.mn-quote {
  margin: 0;
  padding-left: var(--space-3, 12px);
  border-left: 3px solid var(--c-link);
  color: var(--c-text);
  font-size: var(--fs-sm, 14px);
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.mn-context {
  padding: var(--space-2, 8px);
  border: 1px dashed var(--c-border);
  border-radius: var(--radius-sm, 6px);
  color: var(--c-text-muted);
  font-size: var(--fs-xs, 12px);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.mn-context q {
  color: var(--c-text);
  font-weight: 600;
}

.mn-review {
  display: grid;
  gap: var(--space-2, 8px);
}

.mn-review__meta {
  margin: 0;
  display: grid;
  gap: 4px;
  font-size: var(--fs-sm, 13px);
}

.mn-review__meta > div {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mn-review__meta dt {
  color: var(--c-text-muted);
}

.mn-review__meta dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.mn-review__body {
  margin: 0;
  padding: var(--space-3, 12px);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm, 6px);
  background: var(--c-bg);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-family: inherit;
  font-size: var(--fs-sm, 14px);
}

.mn-notes {
  display: grid;
  gap: var(--space-3, 12px);
}

.mn-notes .mn-section-head {
  margin-bottom: 0;
}

.mn-notes__tools {
  display: flex;
  align-items: center;
  gap: var(--space-2, 8px);
}

.mn-discussion-json {
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md, 10px);
  padding: var(--space-3, 12px);
  background: var(--c-surface-2);
}

.mn-discussion-json summary {
  cursor: pointer;
  font-size: var(--fs-sm, 13px);
  font-weight: 600;
}

.mn-discussion-json .q-input {
  margin-top: var(--space-2, 8px);
}

.mn-note-list {
  display: grid;
  gap: var(--space-3, 12px);
}

.mn-note {
  padding: var(--space-3, 12px);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md, 10px);
  background: var(--c-surface-2);
  display: grid;
  gap: var(--space-2, 8px);
}

 .mn-note--resolved {
  border-color: var(--c-positive);
  opacity: 0.85;
}

.mn-note--highlighted {
  border-color: var(--c-link);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--c-link) 28%, transparent);
}

.mn-note__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2, 8px);
}

.mn-note__who {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2, 8px);
}

.mn-chip {
  font-size: var(--fs-xs, 12px);
}

.mn-note__author {
  color: var(--c-link);
  font-weight: 600;
  font-size: var(--fs-sm, 13px);
}

.mn-note__body {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.55;
}

.mn-note__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2, 8px);
}

@media (max-width: 820px) {
  .mn-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
