<template>
  <q-page class="rooms-page">
    <div class="rooms-shell">
      <header class="rooms-header">
        <div class="kicker">Publishing</div>
        <h1>Draft rooms</h1>
        <p class="lede">
          A local-first editorial workspace for one draft: saved revisions, anchored comments,
          approvals, line-by-line three-way merge, and passphrase-encrypted handoff files.
          Nothing leaves this device unless you export it.
        </p>
      </header>

      <section class="card start-card">
        <div class="card-head">
          <h2>Start a room</h2>
          <span class="hint">Rooms stay in this browser's local storage.</span>
        </div>
        <div class="start-grid">
          <div class="start-panel">
            <div class="mini-label">Your display name</div>
            <q-input
              v-model="authorName"
              dense
              outlined
              maxlength="80"
              label="Author name"
              placeholder="local"
            />
            <q-btn
              unelevated
              color="primary"
              label="New blank room"
              :loading="busy"
              @click="createBlankRoom"
            />
          </div>
          <div class="start-panel">
            <div class="mini-label">From a local draft (read-only copy)</div>
            <q-select
              v-model="selectedDraftId"
              :options="localDraftOptions"
              emit-value
              map-options
              dense
              outlined
              label="Local draft"
              :disable="!localDraftOptions.length"
              no-data-text="No local drafts found"
            />
            <div class="button-row">
              <q-btn
                unelevated
                color="primary"
                label="Create room from draft"
                :loading="busy"
                :disable="!selectedDraftId"
                @click="createRoomFromDraft"
              />
              <q-btn flat label="Refresh drafts" @click="refreshLocalDrafts" />
            </div>
          </div>
        </div>
      </section>

      <section v-if="rooms.length" class="card room-bar">
        <div class="room-bar-row">
          <q-select
            :model-value="activeRoomId"
            :options="roomOptions"
            emit-value
            map-options
            dense
            outlined
            label="Open room"
            class="room-select"
            @update:model-value="selectRoom"
          />
          <div class="room-count">{{ rooms.length }} / {{ maxRooms }} rooms</div>
        </div>
      </section>

      <section v-if="!activeRoom" class="card empty-card">
        <p>No room open yet. Create a blank room, start one from a local draft, or import an encrypted room below.</p>
      </section>

      <template v-else>
        <section class="card">
          <div class="card-head">
            <div>
              <h2>{{ activeRoom.title || 'Untitled room' }}</h2>
              <span class="hint">
                Latest revision: #{{ activeRoom.revisions.length }} · {{ latestRevision ? shortHash(latestRevision.contentHash) : '—' }}
                · updated {{ formatDate(activeRoom.updatedAt) }}
              </span>
            </div>
            <q-btn flat color="negative" label="Remove room" @click="removeActiveRoom" />
          </div>

          <div class="meta-row">
            <q-input
              v-model="metaTitle"
              dense
              outlined
              label="Room title"
              maxlength="255"
              class="meta-input"
            />
            <q-btn flat label="Update room title" :disable="!metaTitle.trim() || metaTitle.trim() === activeRoom.title" @click="saveRoomTitle" />
          </div>

          <div class="form-grid">
            <q-input
              v-model="draft.title"
              dense
              outlined
              label="Draft title"
              maxlength="255"
              class="span-2"
            />
            <q-input
              v-model="draft.body"
              ref="bodyField"
              type="textarea"
              outlined
              label="Draft body"
              input-class="body-field"
              input-style="min-height: 260px; font-family: var(--font-mono); font-size: var(--fs-sm);"
              class="span-2"
              @focus="noteBodyHint"
            />
            <q-input
              v-model="draft.tagsText"
              dense
              outlined
              label="Tags"
              hint="Separate with spaces or commas (up to 10)"
            />
            <q-input
              v-model="draft.beneficiariesText"
              dense
              outlined
              label="Beneficiaries"
              hint="account:weight, comma separated (for example alice:500)"
            />
          </div>

          <div class="button-row wrap">
            <q-btn
              unelevated
              color="primary"
              label="Save revision"
              :loading="busy"
              :disable="!isDirty || busy"
              @click="saveRevision"
            />
            <q-btn flat label="Discard edits" :disable="!isDirty || busy" @click="syncDraftFromRoom" />
            <span v-if="isDirty" class="hint warn">Unsaved edits — save a revision to anchor comments, merge, or seal.</span>
            <span v-else class="hint">Saved base is in sync with the latest revision.</span>
          </div>
        </section>

        <div class="rooms-grid">
          <section class="card">
            <div class="card-head">
              <h2>Revisions &amp; approvals</h2>
              <span class="hint">Latest first</span>
            </div>
            <ol class="revision-list">
              <li v-for="revision in revisionsNewestFirst" :key="revision.id" class="revision-row">
                <div class="revision-main">
                  <div class="revision-title">
                    <span class="rev-number">#{{ revisionNumber(revision.id) }}</span>
                    {{ revision.title || 'Untitled draft' }}
                  </div>
                  <div class="hint">
                    {{ revision.author }} · {{ formatDate(revision.createdAt) }} · {{ shortHash(revision.contentHash) }}
                  </div>
                  <div class="approval-line">
                    <span v-if="approvalsFor(revision.id).length" class="approval-pill">
                      {{ approvalsFor(revision.id).length }} approval{{ approvalsFor(revision.id).length === 1 ? '' : 's' }}:
                      {{ approvalsFor(revision.id).map(approval => approval.author).join(', ') }}
                    </span>
                    <span v-else class="hint">No approvals yet</span>
                  </div>
                </div>
                <q-btn
                  size="sm"
                  flat
                  color="positive"
                  label="Approve"
                  @click="approve(revision.id)"
                />
              </li>
            </ol>
          </section>

          <section class="card">
            <div class="card-head">
              <h2>Anchored comments</h2>
              <span class="hint">{{ activeRoom.comments.length }} comment{{ activeRoom.comments.length === 1 ? '' : 's' }}</span>
            </div>

            <div class="comment-form">
              <div class="quote-row">
                <q-input
                  v-model="newComment.quote"
                  dense
                  outlined
                  label="Quote from the saved draft"
                  maxlength="1000"
                  class="quote-input"
                  @update:model-value="selectedStart = null"
                />
                <q-btn flat size="sm" label="Use selection" @click="captureSelection" />
              </div>
              <q-input
                v-model="newComment.body"
                type="textarea"
                outlined
                autogrow
                label="Comment"
                maxlength="4000"
              />
              <div class="button-row">
                <q-btn
                  unelevated
                  color="primary"
                  label="Add comment"
                  :disable="!newComment.quote.trim() || !newComment.body.trim()"
                  @click="addComment"
                />
                <span v-if="selectedStart !== null" class="hint">Anchored at character {{ selectedStart }} from your selection.</span>
              </div>
            </div>

            <p v-if="!activeRoom.comments.length" class="hint">No comments yet. Select text in the saved draft body and choose Use selection.</p>
            <ul v-else class="comment-list">
              <li
                v-for="comment in activeRoom.comments"
                :key="comment.id"
                class="comment-item"
                :class="{ resolved: comment.resolved }"
              >
                <blockquote class="comment-quote">
                  <span class="anchor-context">{{ comment.anchor.prefix }}</span><mark>{{ comment.anchor.quote }}</mark><span class="anchor-context">{{ comment.anchor.suffix }}</span>
                </blockquote>
                <p class="comment-body">{{ comment.body }}</p>
                <div class="comment-meta">
                  <span class="hint">{{ comment.author }} · {{ formatDate(comment.createdAt) }} · at {{ comment.anchor.start }}</span>
                  <q-btn
                    flat
                    size="sm"
                    :label="comment.resolved ? 'Reopen' : 'Resolve'"
                    :color="comment.resolved ? 'grey-7' : 'positive'"
                    @click="toggleCommentResolved(comment)"
                  />
                </div>
              </li>
            </ul>
          </section>
        </div>

        <section class="card">
          <div class="card-head">
            <h2>Three-way merge</h2>
            <span class="hint">Line based · deterministic conflicts</span>
          </div>

          <div class="merge-pickers">
            <q-select
              v-model="mergeForm.oursId"
              :options="revisionOptions"
              emit-value
              map-options
              dense
              outlined
              label="Ours (revision)"
            />
            <q-select
              v-model="mergeForm.theirsId"
              :options="revisionOptions"
              emit-value
              map-options
              dense
              outlined
              label="Theirs (revision)"
            />
            <q-select
              v-model="mergeForm.baseId"
              :options="mergeBaseOptions"
              emit-value
              map-options
              dense
              outlined
              label="Common base"
            />
            <q-btn unelevated color="primary" label="Run merge" @click="runMerge" />
          </div>

          <div v-if="mergeResult" class="merge-result">
            <div class="merge-status" :class="mergeRemainingConflicts ? 'conflicted' : 'clean'">
              {{ mergeStatusText }}
            </div>

            <div class="merge-columns">
              <div class="merge-pane">
                <div class="mini-label">Ours</div>
                <pre class="merge-text">{{ revisionBody(mergeForm.oursId) }}</pre>
              </div>
              <div class="merge-pane">
                <div class="mini-label">Theirs</div>
                <pre class="merge-text">{{ revisionBody(mergeForm.theirsId) }}</pre>
              </div>
              <div class="merge-pane">
                <div class="mini-label">Merged result</div>
                <q-input
                  v-model="mergeResolvedText"
                  type="textarea"
                  outlined
                  input-style="min-height: 180px; font-family: var(--font-mono); font-size: var(--fs-sm);"
                  label="Merged text (edit to resolve conflicts)"
                />
              </div>
            </div>

            <div v-if="mergeResult.conflicts.length" class="conflict-list">
              <div v-for="(conflict, index) in mergeResult.conflicts" :key="index" class="conflict-card">
                <div class="conflict-head">
                  <span class="conflict-label">Conflict {{ index + 1 }} · base line {{ conflict.start + 1 }}</span>
                  <div class="conflict-actions">
                    <q-btn size="sm" flat label="Use ours" @click="useConflictSide(index, 'ours')" />
                    <q-btn size="sm" flat label="Use theirs" @click="useConflictSide(index, 'theirs')" />
                  </div>
                </div>
                <div class="conflict-columns">
                  <div>
                    <div class="mini-label">Ours</div>
                    <pre class="merge-text">{{ conflict.ours || '(removed)' }}</pre>
                  </div>
                  <div>
                    <div class="mini-label">Theirs</div>
                    <pre class="merge-text">{{ conflict.theirs || '(removed)' }}</pre>
                  </div>
                </div>
              </div>
            </div>

            <div v-if="mergeResult.fieldConflicts.length" class="conflict-list">
              <div
                v-for="conflict in mergeResult.fieldConflicts"
                :key="conflict.field"
                class="conflict-card"
              >
                <div class="conflict-head">
                  <span class="conflict-label">
                    {{ fieldConflictLabel(conflict.field) }} conflict
                    <template v-if="mergeFieldChoices[conflict.field]">
                      · chose {{ mergeFieldChoices[conflict.field] }}
                    </template>
                  </span>
                  <div class="conflict-actions">
                    <q-btn
                      size="sm"
                      flat
                      :outline="mergeFieldChoices[conflict.field] === 'ours'"
                      label="Use ours"
                      @click="useFieldConflictSide(conflict.field, 'ours')"
                    />
                    <q-btn
                      size="sm"
                      flat
                      :outline="mergeFieldChoices[conflict.field] === 'theirs'"
                      label="Use theirs"
                      @click="useFieldConflictSide(conflict.field, 'theirs')"
                    />
                  </div>
                </div>
                <div class="conflict-columns conflict-columns--fields">
                  <div>
                    <div class="mini-label">Base</div>
                    <pre class="merge-text">{{ formatFieldValue(conflict.field, conflict.base) }}</pre>
                  </div>
                  <div>
                    <div class="mini-label">Ours</div>
                    <pre class="merge-text">{{ formatFieldValue(conflict.field, conflict.ours) }}</pre>
                  </div>
                  <div>
                    <div class="mini-label">Theirs</div>
                    <pre class="merge-text">{{ formatFieldValue(conflict.field, conflict.theirs) }}</pre>
                  </div>
                </div>
              </div>
            </div>

            <div class="button-row">
              <q-btn
                unelevated
                color="primary"
                label="Save merged as new revision"
                :loading="busy"
                :disable="!canSaveMerge || busy"
                @click="saveMergedRevision"
              />
              <span class="hint">Merged title: {{ mergeResult.draft.title || 'Untitled draft' }}</span>
            </div>
          </div>
        </section>

        <div class="rooms-grid">
          <section class="card">
            <div class="card-head">
              <h2>Seal &amp; export</h2>
              <span class="hint">.banksia-room</span>
            </div>
            <p class="hint">
              PBKDF2-SHA-256 (210,000 iterations) + AES-256-GCM. The bundle binds the format,
              version and room id as authenticated data. There is no passphrase recovery.
            </p>
            <div class="button-row wrap">
              <q-input
                v-model="passphrase"
                type="password"
                dense
                outlined
                label="Bundle passphrase"
                autocomplete="new-password"
                class="passphrase-input"
                :error="passphrase.length > 0 && !canSeal"
                :hint="'Use at least ' + minPassphraseLength + ' characters.'"
              />
              <q-btn
                unelevated
                color="primary"
                label="Seal & download"
                icon="lock"
                :loading="sealing"
                :disable="sealing || !canSeal"
                @click="sealAndDownload"
              />
            </div>
            <p v-if="isDirty" class="hint warn">Save your edits as a revision before sealing so they are included.</p>
          </section>

          <section class="card">
            <div class="card-head">
              <h2>Import encrypted room</h2>
              <span class="hint">Decrypts locally</span>
            </div>
            <q-file
              v-model="importFile"
              dense
              outlined
              accept=".banksia-room,application/json"
              label="Room file"
              class="file-input"
            >
              <template #append>
                <q-icon name="attach_file" />
              </template>
            </q-file>
            <div class="button-row wrap">
              <q-input
                v-model="importPassphrase"
                type="password"
                dense
                outlined
                label="File passphrase"
                autocomplete="off"
                class="passphrase-input"
              />
              <q-btn
                unelevated
                color="primary"
                label="Import & decrypt"
                icon="lock_open"
                :loading="importing"
                :disable="importing || !importFile || !importPassphrase"
                @click="importEncryptedRoom"
              />
            </div>
            <p class="hint">Importing a room with the same id replaces the local copy after decryption succeeds.</p>
          </section>
        </div>
      </template>
    </div>
  </q-page>
</template>

<script>
import {
  MAX_ROOMS,
  ROOM_MIN_PASSPHRASE,
  addAnchoredComment,
  addRevision,
  approveRevision,
  createRoom,
  downloadRoomBundle,
  mergeRoomRevisions,
  openRoom,
  readRoomBundleFile,
  readRooms,
  removeRoomById,
  roomBundleFileName,
  sealRoom,
  setCommentResolved,
  updateRoomMeta,
  upsertRoom,
  writeRooms
} from '../services/publishing/draftRooms'
import { formatDate } from 'src/i18n'
import { draftDisplayTitle, normalizeBeneficiaries, readDrafts } from '../services/drafts'
import { browserStorage } from '../utils/storage'
import { setPageMeta } from '../utils/pageMeta'

function emptyDraft () {
  return { title: '', body: '', tagsText: '', beneficiariesText: '' }
}

function emptyComment () {
  return { quote: '', body: '' }
}

export default {
  name: 'DraftRoomsPage',

  data () {
    return {
      storage: null,
      rooms: [],
      activeRoomId: '',
      authorName: 'local',
      localDrafts: [],
      selectedDraftId: '',
      draft: emptyDraft(),
      metaTitle: '',
      busy: false,
      newComment: emptyComment(),
      selectedStart: null,
      mergeForm: { oursId: '', theirsId: '', baseId: '' },
      mergeResult: null,
      mergeResolvedText: '',
      mergeFieldChoices: {},
      passphrase: '',
      importPassphrase: '',
      importFile: null,
      sealing: false,
      importing: false,
      maxRooms: MAX_ROOMS
    }
  },

  computed: {
    activeRoom () {
      return this.rooms.find(room => room.id === this.activeRoomId) || null
    },
    latestRevision () {
      const revisions = this.activeRoom ? this.activeRoom.revisions : []
      return revisions[revisions.length - 1] || null
    },
    revisionsNewestFirst () {
      return this.activeRoom ? this.activeRoom.revisions.slice().reverse() : []
    },
    currentAuthor () {
      return String(this.authorName || '').trim() || 'local'
    },
    roomOptions () {
      return this.rooms.map(room => ({
        label: `${room.title || 'Untitled room'} · ${room.revisions.length} rev`,
        value: room.id
      }))
    },
    localDraftOptions () {
      return this.localDrafts.map(draft => ({
        label: `${draftDisplayTitle(draft)} · ${draft.body.length} chars`,
        value: draft.id
      }))
    },
    revisionOptions () {
      const revisions = this.activeRoom ? this.activeRoom.revisions : []
      return revisions
        .map((revision, index) => ({
          label: `Revision ${index + 1} · ${revision.title || 'Untitled draft'} · ${revision.author}`,
          value: revision.id
        }))
        .reverse()
    },
    mergeBaseOptions () {
      return [
        { label: 'Empty draft (no ancestor)', value: '' },
        ...this.revisionOptions
      ]
    },
    isDirty () {
      const room = this.activeRoom
      if (!room) return false
      const tagsText = room.base.tags.join(', ')
      const beneficiariesText = room.base.beneficiaries
        .map(item => `${item.account}:${item.weight}`)
        .join(', ')
      return (
        String(this.draft.title || '').trim() !== room.base.title ||
        this.draft.body !== room.base.body ||
        String(this.draft.tagsText || '').trim() !== tagsText ||
        String(this.draft.beneficiariesText || '').trim() !== beneficiariesText
      )
    },
    unresolvedFieldConflicts () {
      if (!this.mergeResult || !Array.isArray(this.mergeResult.fieldConflicts)) return []
      return this.mergeResult.fieldConflicts.filter(conflict => !this.mergeFieldChoices[conflict.field])
    },
    mergeRemainingBodyConflicts () {
      const matches = this.mergeResolvedText.match(/(^|\n)<<<<<<< ours(?=\n|$)/g)
      return matches ? matches.length : 0
    },
    mergeRemainingConflicts () {
      return this.mergeRemainingBodyConflicts + this.unresolvedFieldConflicts.length
    },
    canSaveMerge () {
      return Boolean(this.mergeResult) && !this.mergeRemainingConflicts
    },
    mergeStatusText () {
      if (!this.mergeResult) return ''
      if (this.mergeResult.clean) return 'Clean merge — non-overlapping edits applied. Ready to save as a new revision.'
      const parts = []
      if (this.mergeRemainingBodyConflicts) {
        parts.push(`${this.mergeRemainingBodyConflicts} body conflict block${this.mergeRemainingBodyConflicts === 1 ? '' : 's'}`)
      }
      if (this.unresolvedFieldConflicts.length) {
        parts.push(`${this.unresolvedFieldConflicts.length} conflicting field${this.unresolvedFieldConflicts.length === 1 ? '' : 's'}`)
      }
      if (parts.length) {
        return `${parts.join(' and ')} remaining — resolve each conflict before saving.`
      }
      return 'Conflicts resolved — ready to save as a new revision.'
    },
    minPassphraseLength () {
      return ROOM_MIN_PASSPHRASE
    },
    canSeal () {
      return typeof this.passphrase === 'string' && this.passphrase.length >= ROOM_MIN_PASSPHRASE
    }
  },

  created () {
    this.storage = browserStorage()
    this.rooms = readRooms(this.storage)
    if (this.rooms.length) this.selectRoom(this.rooms[0].id)
    this.refreshLocalDrafts()
  },

  mounted () {
    if (typeof window !== 'undefined') {
      setPageMeta({
        title: 'Draft rooms',
        description: 'Local-first encrypted draft rooms for editorial revisions, anchored comments, approvals and three-way merge.'
      })
    }
  },

  methods: {
    notify (message, color = 'primary', icon = 'info') {
      if (this.$q && typeof this.$q.notify === 'function') {
        this.$q.notify({ message, color, icon, timeout: 2600 })
      }
    },
    notifyError (error) {
      const message = error && error.message ? error.message : 'Something went wrong.'
      this.notify(message, 'negative', 'error')
    },
    persistRooms () {
      const ok = writeRooms(this.storage, this.rooms)
      if (!ok) this.notify('Could not save rooms in local storage.', 'warning', 'warning')
      return ok
    },
    refreshLocalDrafts () {
      this.localDrafts = readDrafts(this.storage)
      if (this.selectedDraftId && !this.localDrafts.some(draft => draft.id === this.selectedDraftId)) {
        this.selectedDraftId = ''
      }
    },
    selectRoom (id) {
      this.activeRoomId = id || ''
      this.loadActiveRoom()
    },
    loadActiveRoom () {
      const room = this.activeRoom
      this.newComment = emptyComment()
      this.selectedStart = null
      this.passphrase = ''
      if (!room) {
        this.draft = emptyDraft()
        this.metaTitle = ''
        this.mergeForm = { oursId: '', theirsId: '', baseId: '' }
        this.mergeResult = null
        this.mergeResolvedText = ''
        return
      }
      this.metaTitle = room.title
      this.syncDraftFromRoom()
      this.resetMergeForm(room)
    },
    syncDraftFromRoom () {
      const room = this.activeRoom
      if (!room) {
        this.draft = emptyDraft()
        return
      }
      this.draft = {
        title: room.base.title,
        body: room.base.body,
        tagsText: room.base.tags.join(', '),
        beneficiariesText: room.base.beneficiaries
          .map(item => `${item.account}:${item.weight}`)
          .join(', ')
      }
    },
    resetMergeForm (room = this.activeRoom) {
      this.mergeResult = null
      this.mergeResolvedText = ''
      this.mergeFieldChoices = {}
      if (!room || !room.revisions.length) {
        this.mergeForm = { oursId: '', theirsId: '', baseId: '' }
        return
      }
      const revisions = room.revisions
      const ours = revisions[revisions.length - 1]
      const theirs = revisions[revisions.length - 2] || ours
      const earlierIndex = Math.min(revisions.indexOf(ours), revisions.indexOf(theirs))
      const baseIndex = Math.max(0, earlierIndex - 1)
      const base = revisions[baseIndex] || theirs
      this.mergeForm = {
        oursId: ours.id,
        theirsId: theirs.id,
        baseId: base.id
      }
    },
    noteBodyHint () {
      if (this.isDirty) {
        this.notify('Save a revision before using your selection as a comment anchor.', 'info', 'info')
      }
    },
    parseBeneficiaries (text) {
      const tokens = String(text || '')
        .split(/[\n,;]+/)
        .map(token => token.trim())
        .filter(Boolean)
      if (!tokens.length) return []
      const candidates = tokens.map(token => {
        const match = token.match(/^([^:=]+)[:=]\s*(\d+(?:\.\d+)?)$/)
        if (!match) return { account: '', weight: 0 }
        return { account: match[1].trim(), weight: Number(match[2]) }
      })
      const normalized = normalizeBeneficiaries(candidates)
      if (normalized.length !== candidates.length) {
        throw new Error('Beneficiaries must use account:weight (for example alice:500), one per entry, up to 8 unique accounts.')
      }
      return normalized
    },
    async createBlankRoom () {
      if (this.busy) return
      if (this.rooms.length >= MAX_ROOMS) {
        this.notify('Room limit reached. Remove an old room before creating another.', 'warning', 'warning')
        return
      }
      this.busy = true
      try {
        const room = await createRoom({
          title: 'Untitled draft',
          body: '',
          roomTitle: 'Untitled room',
          author: this.currentAuthor
        })
        this.rooms = upsertRoom(this.rooms, room)
        this.persistRooms()
        this.selectRoom(room.id)
        this.notify('Draft room created locally.', 'positive', 'add')
      } catch (error) {
        this.notifyError(error)
      } finally {
        this.busy = false
      }
    },
    async createRoomFromDraft () {
      if (this.busy) return
      if (!this.selectedDraftId) {
        this.notify('Choose a local draft first.', 'warning', 'info')
        return
      }
      if (this.rooms.length >= MAX_ROOMS) {
        this.notify('Room limit reached. Remove an old room before creating another.', 'warning', 'warning')
        return
      }
      const source = this.localDrafts.find(draft => draft.id === this.selectedDraftId)
      if (!source) {
        this.refreshLocalDrafts()
        this.notify('That local draft is no longer available.', 'warning', 'info')
        return
      }
      this.busy = true
      try {
        const room = await createRoom({
          title: source.title,
          body: source.body,
          tags: source.tags,
          beneficiaries: source.beneficiaries,
          roomTitle: draftDisplayTitle(source),
          author: String(this.authorName || '').trim() || source.owner || 'local'
        })
        this.rooms = upsertRoom(this.rooms, room)
        this.persistRooms()
        this.selectRoom(room.id)
        this.notify('Draft room created from local draft.', 'positive', 'add')
      } catch (error) {
        this.notifyError(error)
      } finally {
        this.busy = false
      }
    },
    saveRoomTitle () {
      if (!this.activeRoom) return
      const next = updateRoomMeta(this.activeRoom, { title: this.metaTitle })
      if (next.title === this.activeRoom.title) {
        this.metaTitle = next.title
        return
      }
      this.rooms = upsertRoom(this.rooms, next)
      this.persistRooms()
      this.metaTitle = next.title
      this.notify('Room title updated.', 'positive', 'check')
    },
    async saveRevision () {
      if (!this.activeRoom || !this.isDirty || this.busy) return
      let beneficiaries
      try {
        beneficiaries = this.parseBeneficiaries(this.draft.beneficiariesText)
      } catch (error) {
        this.notifyError(error)
        return
      }
      this.busy = true
      try {
        const next = await addRevision(this.activeRoom, {
          title: this.draft.title,
          body: this.draft.body,
          tags: this.draft.tagsText,
          beneficiaries,
          author: this.currentAuthor
        })
        this.rooms = upsertRoom(this.rooms, next)
        this.persistRooms()
        this.syncDraftFromRoom()
        this.resetMergeForm(next)
        this.notify('Revision saved locally.', 'positive', 'check_circle')
      } catch (error) {
        this.notifyError(error)
      } finally {
        this.busy = false
      }
    },
    removeActiveRoom () {
      const room = this.activeRoom
      if (!room) return
      if (
        typeof window !== 'undefined' &&
        typeof window.confirm === 'function' &&
        !window.confirm(`Remove "${room.title || 'Untitled room'}" from this device? This cannot be undone.`)
      ) {
        return
      }
      this.rooms = removeRoomById(this.rooms, room.id)
      this.persistRooms()
      const nextId = this.rooms.length ? this.rooms[0].id : ''
      this.selectRoom(nextId)
      this.notify('Room removed from this device.', 'primary', 'delete')
    },
    revisionNumber (revisionId) {
      const room = this.activeRoom
      if (!room) return 0
      return room.revisions.findIndex(revision => revision.id === revisionId) + 1
    },
    revisionById (revisionId) {
      const room = this.activeRoom
      if (!room) return null
      return room.revisions.find(revision => revision.id === revisionId) || null
    },
    revisionBody (revisionId) {
      const revision = this.revisionById(revisionId)
      return revision ? revision.body : ''
    },
    approvalsFor (revisionId) {
      const room = this.activeRoom
      if (!room) return []
      return room.approvals.filter(approval => approval.revisionId === revisionId)
    },
    approve (revisionId) {
      if (!this.activeRoom) return
      try {
        const next = approveRevision(this.activeRoom, {
          revisionId,
          author: this.currentAuthor
        })
        if (next.approvals.length === this.activeRoom.approvals.length) {
          this.notify('You already approved that revision.', 'info', 'info')
          return
        }
        this.rooms = upsertRoom(this.rooms, next)
        this.persistRooms()
        this.notify('Revision approved locally.', 'positive', 'thumb_up')
      } catch (error) {
        this.notifyError(error)
      }
    },
    captureSelection () {
      if (!this.activeRoom) return
      if (this.isDirty) {
        this.notify('Save your edits as a revision before using a selection as an anchor.', 'warning', 'info')
        return
      }
      const field = this.$refs.bodyField
      const root = field && (typeof field.getNativeElement === 'function' ? field.getNativeElement() : field.$el)
      const textarea = root && typeof root.querySelector === 'function' ? root.querySelector('textarea') : null
      if (!textarea) {
        this.notify('Could not read the draft body selection.', 'warning', 'info')
        return
      }
      const start = textarea.selectionStart
      const end = textarea.selectionEnd
      if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) {
        this.notify('Select text in the draft body first.', 'info', 'info')
        return
      }
      const quote = textarea.value.slice(start, end)
      if (!quote.trim()) {
        this.notify('Select a non-empty passage to anchor the comment.', 'info', 'info')
        return
      }
      this.newComment.quote = quote
      this.selectedStart = start
      this.notify('Selection captured — add your comment.', 'primary', 'format_quote')
    },
    addComment () {
      if (!this.activeRoom) return
      if (this.isDirty) {
        this.notify('Save your edits as a revision before anchoring a comment.', 'warning', 'info')
        return
      }
      if (!this.newComment.quote.trim() || !this.newComment.body.trim()) {
        this.notify('Add a quote and a comment first.', 'warning', 'info')
        return
      }
      try {
        const next = addAnchoredComment(this.activeRoom, {
          quote: this.newComment.quote,
          body: this.newComment.body,
          author: this.currentAuthor,
          start: this.selectedStart === null ? undefined : this.selectedStart
        })
        this.rooms = upsertRoom(this.rooms, next)
        this.persistRooms()
        this.newComment = emptyComment()
        this.selectedStart = null
        this.notify('Anchored comment added.', 'positive', 'comment')
      } catch (error) {
        this.notifyError(error)
      }
    },
    toggleCommentResolved (comment) {
      if (!this.activeRoom) return
      try {
        const next = setCommentResolved(this.activeRoom, comment.id, !comment.resolved)
        if (next === this.activeRoom) return
        this.rooms = upsertRoom(this.rooms, next)
        this.persistRooms()
        this.notify(comment.resolved ? 'Comment reopened.' : 'Comment resolved.', 'positive', 'check')
      } catch (error) {
        this.notifyError(error)
      }
    },
    runMerge () {
      if (!this.activeRoom) return
      const { oursId, theirsId, baseId } = this.mergeForm
      if (!oursId || !theirsId) {
        this.notify('Choose both an ours revision and a theirs revision.', 'warning', 'info')
        return
      }
      try {
        const base = baseId
          ? baseId
          : { title: '', body: '', tags: [], beneficiaries: [] }
        const result = mergeRoomRevisions({
          room: this.activeRoom,
          oursRevision: oursId,
          theirsRevision: theirsId,
          base
        })
        this.mergeResult = result
        this.mergeResolvedText = result.text
        this.mergeFieldChoices = {}
      } catch (error) {
        this.mergeResult = null
        this.mergeResolvedText = ''
        this.notifyError(error)
      }
    },
    fieldConflictLabel (field) {
      if (field === 'title') return 'Title'
      if (field === 'tags') return 'Tags'
      if (field === 'beneficiaries') return 'Beneficiaries'
      return field
    },
    formatFieldValue (field, value) {
      if (field === 'beneficiaries') {
        if (!Array.isArray(value) || !value.length) return '(none)'
        return value.map(item => `${item.account}: ${item.weight}`).join('\n')
      }
      if (field === 'tags') {
        if (!Array.isArray(value) || !value.length) return '(none)'
        return value.join(', ')
      }
      const text = value === null || value === undefined ? '' : String(value)
      return text || '(empty)'
    },
    useFieldConflictSide (field, side) {
      if (!this.mergeResult || !Array.isArray(this.mergeResult.fieldConflicts)) return
      const conflict = this.mergeResult.fieldConflicts.find(item => item.field === field)
      if (!conflict) return
      this.mergeFieldChoices = { ...this.mergeFieldChoices, [field]: side }
      this.mergeResult.draft[field] = side === 'theirs' ? conflict.theirs : conflict.ours
    },
    useConflictSide (index, side) {
      if (!this.mergeResult || !this.mergeResult.conflicts[index]) return
      const chosen = side === 'theirs'
        ? this.mergeResult.conflicts[index].theirs
        : this.mergeResult.conflicts[index].ours
      const replacement = chosen === '' ? [] : chosen.split('\n')
      const lines = this.mergeResolvedText.split('\n')
      let block = -1
      let opened = -1
      let middle = -1
      for (let line = 0; line < lines.length; line += 1) {
        if (lines[line] === '<<<<<<< ours') {
          opened = line
          middle = -1
        } else if (opened !== -1 && lines[line] === '=======') {
          middle = line
        } else if (opened !== -1 && middle !== -1 && lines[line] === '>>>>>>> theirs') {
          block += 1
          if (block === index) {
            lines.splice(opened, line - opened + 1, ...replacement)
            this.mergeResolvedText = lines.join('\n')
            return
          }
          opened = -1
          middle = -1
        }
      }
      this.notify('That conflict block is no longer in the merged text.', 'warning', 'info')
    },
    async saveMergedRevision () {
      if (!this.activeRoom || !this.mergeResult || !this.canSaveMerge || this.busy) return
      this.busy = true
      try {
        const next = await addRevision(this.activeRoom, {
          title: this.mergeResult.draft.title,
          body: this.mergeResolvedText,
          tags: this.mergeResult.draft.tags,
          beneficiaries: this.mergeResult.draft.beneficiaries,
          author: this.currentAuthor
        })
        this.rooms = upsertRoom(this.rooms, next)
        this.persistRooms()
        this.syncDraftFromRoom()
        this.resetMergeForm(next)
        this.notify('Merged result saved as a new revision.', 'positive', 'merge')
      } catch (error) {
        this.notifyError(error)
      } finally {
        this.busy = false
      }
    },
    async sealAndDownload () {
      if (!this.activeRoom || this.sealing) return
      if (this.isDirty) {
        this.notify('Save your edits as a revision before sealing this room.', 'warning', 'info')
        return
      }
      if (!this.passphrase) {
        this.notify('Enter a passphrase to seal this room.', 'warning', 'info')
        return
      }
      if (this.passphrase.length < ROOM_MIN_PASSPHRASE) {
        this.notify(`Use a passphrase of at least ${ROOM_MIN_PASSPHRASE} characters.`, 'warning', 'info')
        return
      }
      this.sealing = true
      try {
        const bundle = await sealRoom({
          room: this.activeRoom,
          passphrase: this.passphrase
        })
        downloadRoomBundle(bundle, roomBundleFileName(this.activeRoom))
        this.passphrase = ''
        this.notify('Room sealed and downloaded. Keep the passphrase safe — it cannot be recovered.', 'positive', 'lock')
      } catch (error) {
        this.notifyError(error)
      } finally {
        this.sealing = false
      }
    },
    async importEncryptedRoom () {
      if (this.importing) return
      if (!this.importFile) {
        this.notify('Choose a .banksia-room file to import.', 'warning', 'info')
        return
      }
      if (!this.importPassphrase) {
        this.notify('Enter the passphrase for this room file.', 'warning', 'info')
        return
      }
      this.importing = true
      try {
        const bundle = await readRoomBundleFile(this.importFile)
        const room = await openRoom({
          bundle,
          passphrase: this.importPassphrase
        })
        const exists = this.rooms.some(item => item.id === room.id)
        if (!exists && this.rooms.length >= MAX_ROOMS) {
          this.notify('Room limit reached. Remove an old room before importing another.', 'warning', 'warning')
          return
        }
        this.rooms = upsertRoom(this.rooms, room)
        this.persistRooms()
        this.selectRoom(room.id)
        this.importFile = null
        this.importPassphrase = ''
        this.notify(
          exists ? 'Encrypted room imported and replaced the local copy.' : 'Encrypted room imported.',
          'positive',
          'lock_open'
        )
      } catch (error) {
        this.notifyError(error)
      } finally {
        this.importing = false
      }
    },
    formatDate (value) {
      const time = Number(value)
      if (!Number.isFinite(time) || time <= 0) return '—'
      try {
        return formatDate(time)
      } catch {
        return '—'
      }
    },
    shortHash (hash) {
      if (typeof hash !== 'string' || !hash) return '—'
      return hash.length > 12 ? `${hash.slice(0, 12)}…` : hash
    }
  }
}
</script>

<style scoped>
.rooms-page {
  background: var(--c-bg);
  color: var(--c-text);
}

.rooms-shell {
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-6) var(--space-4) var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.rooms-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.kicker {
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--c-text-faint);
}

.rooms-header h1 {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-lg);
  line-height: 1.15;
  color: var(--c-text);
}

.lede {
  margin: 0;
  max-width: 72ch;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.card {
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.card h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-md);
  color: var(--c-text);
}

.hint {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.hint.warn {
  color: var(--c-warning);
}

.mini-label {
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--c-text-faint);
  margin-bottom: var(--space-1);
}

.button-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.button-row.wrap {
  flex-wrap: wrap;
}

.start-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: var(--space-4);
}

.start-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  background: var(--c-surface-2);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
}

.room-bar-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.room-select {
  flex: 1 1 320px;
  max-width: 520px;
}

.room-count {
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  color: var(--c-text-faint);
}

.empty-card p {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.meta-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.meta-input {
  flex: 1 1 280px;
  max-width: 460px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.form-grid .span-2 {
  grid-column: 1 / -1;
}

.rooms-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: var(--space-4);
  align-items: start;
}

.revision-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-height: 460px;
  overflow: auto;
}

.revision-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
}

.revision-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.revision-title {
  font-size: var(--fs-sm);
  color: var(--c-text);
  overflow-wrap: anywhere;
}

.rev-number {
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  color: var(--c-primary);
  margin-right: var(--space-1);
}

.approval-line {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.approval-pill {
  font-size: var(--fs-2xs);
  color: var(--c-positive);
  background: color-mix(in srgb, var(--c-positive) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--c-positive) 35%, var(--c-border));
  border-radius: 999px;
  padding: 2px 8px;
}

.comment-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
}

.quote-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.quote-input {
  flex: 1 1 auto;
  min-width: 0;
}

.comment-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-height: 460px;
  overflow: auto;
}

.comment-item {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.comment-item.resolved {
  opacity: 0.66;
}

.comment-quote {
  margin: 0;
  padding: var(--space-1) var(--space-2);
  border-left: 3px solid var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 7%, transparent);
  font-size: var(--fs-xs);
  color: var(--c-text-muted);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.comment-quote mark {
  background: color-mix(in srgb, var(--c-warning) 28%, transparent);
  color: var(--c-text);
  border-radius: 2px;
  padding: 0 2px;
}

.anchor-context {
  font-family: var(--font-mono);
  color: var(--c-text-faint);
}

.comment-body {
  margin: 0;
  font-size: var(--fs-sm);
  color: var(--c-text);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.comment-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.merge-pickers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: var(--space-3);
  align-items: center;
}

.merge-result {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.merge-status {
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  font-size: var(--fs-xs);
  border: 1px solid var(--c-border);
}

.merge-status.clean {
  color: var(--c-positive);
  background: color-mix(in srgb, var(--c-positive) 10%, transparent);
  border-color: color-mix(in srgb, var(--c-positive) 35%, var(--c-border));
}

.merge-status.conflicted {
  color: var(--c-warning);
  background: color-mix(in srgb, var(--c-warning) 10%, transparent);
  border-color: color-mix(in srgb, var(--c-warning) 35%, var(--c-border));
}

.merge-columns {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
  align-items: start;
}

.merge-pane {
  min-width: 0;
}

.merge-text {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  background: var(--c-surface-2);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  line-height: 1.5;
  color: var(--c-text);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 240px;
  overflow: auto;
}

.conflict-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.conflict-card {
  border: 1px solid color-mix(in srgb, var(--c-warning) 40%, var(--c-border));
  border-radius: var(--radius-sm);
  padding: var(--space-2) var(--space-3);
  background: color-mix(in srgb, var(--c-warning) 5%, var(--c-surface-2));
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.conflict-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.conflict-label {
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  color: var(--c-warning);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.conflict-actions {
  display: flex;
  gap: var(--space-1);
}

.conflict-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.passphrase-input {
  flex: 1 1 240px;
  max-width: 380px;
}

.file-input {
  max-width: 520px;
}

.rooms-shell :deep(.body-field) {
  resize: vertical;
}

@media (max-width: 820px) {
  .form-grid,
  .merge-columns,
  .conflict-columns {
    grid-template-columns: 1fr;
  }
}
</style>
