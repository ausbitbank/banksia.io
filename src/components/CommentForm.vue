<template>
  <form class="comment-form" @submit.prevent="submit">
    <header class="comment-form__header">
      <q-avatar v-if="loggedInUser" size="34px">
        <q-img :src="avatarUrl(loggedInUser)" :alt="$t('commentForm.avatarAlt', { user: loggedInUser })" />
      </q-avatar>
      <div class="comment-form__ident">
        <div class="comment-form__title">{{ isEdit ? $t('commentForm.editTitle') : heading }}</div>
        <div v-if="isEdit" class="comment-form__context">
          {{ editContext }}
        </div>
        <div v-else-if="context" class="comment-form__context">{{ context }}</div>
      </div>
      <q-btn
        flat
        dense
        no-caps
        class="comment-form__preview-toggle"
        :icon="preview ? 'edit' : 'visibility'"
        :label="$q.screen.gt.xs ? (preview ? $t('commentForm.write') : $t('commentForm.preview')) : ''"
        :aria-label="preview ? $t('commentForm.writeComment') : $t('commentForm.previewComment')"
        :title="preview ? $t('commentForm.writeComment') : $t('commentForm.previewComment')"
        :disable="!preview && !body.trim()"
        @click="preview = !preview"
      />
    </header>

    <div v-if="!preview" class="comment-form__editor-wrap">
      <div class="comment-form__toolbar" role="toolbar" :aria-label="$t('commentForm.formattingAria')">
        <q-btn flat dense round size="sm" icon="format_bold" :aria-label="$t('commentForm.bold')" :title="$t('commentForm.bold')" @click="wrapSelection('**', '**', $t('commentForm.placeholderBold'))" />
        <q-btn flat dense round size="sm" icon="format_italic" :aria-label="$t('commentForm.italic')" :title="$t('commentForm.italic')" @click="wrapSelection('*', '*', $t('commentForm.placeholderItalic'))" />
        <q-btn flat dense round size="sm" icon="title" :aria-label="$t('commentForm.heading')" :title="$t('commentForm.heading')" @click="prefixLines('## ')" />
        <q-btn flat dense round size="sm" icon="format_quote" :aria-label="$t('commentForm.quote')" :title="$t('commentForm.quote')" @click="prefixLines('> ')" />
        <q-btn flat dense round size="sm" icon="format_list_bulleted" :aria-label="$t('commentForm.bulletList')" :title="$t('commentForm.bulletList')" @click="prefixLines('- ')" />
        <q-btn flat dense round size="sm" icon="format_list_numbered" :aria-label="$t('commentForm.numberedList')" :title="$t('commentForm.numberedList')" @click="prefixLines('1. ')" />
        <q-separator vertical class="q-mx-xs" />
        <q-btn flat dense round size="sm" icon="link" :aria-label="$t('commentForm.insertLink')" :title="$t('commentForm.insertLink')" @click="wrapSelection('[', '](https://)', $t('commentForm.placeholderLink'))" />
        <q-btn flat dense round size="sm" icon="image" :aria-label="$t('commentForm.insertImageUrl')" :title="$t('commentForm.insertImageUrl')" @click="wrapSelection('![', '](https://)', $t('commentForm.placeholderImage'))" />
        <q-btn
          v-if="gifEnabled"
          flat
          dense
          round
          size="sm"
          type="button"
          icon="gif_box"
          :aria-label="$t('commentForm.insertGif')"
          :title="$t('commentForm.insertGif')"
          @click="openGifPicker"
        />
        <image-upload-button ref="imageUpload" @before-pick="captureSelection" @insert="insertUploadedImages" />
        <q-btn flat dense round size="sm" icon="code" :aria-label="$t('commentForm.inlineCode')" :title="$t('commentForm.inlineCode')" @click="wrapSelection('`', '`', $t('commentForm.placeholderCode'))" />
        <span class="comment-form__count" :title="$t('commentForm.characters', { count: body.length })">{{ body.length }}</span>
      </div>

      <textarea
        ref="textarea"
        v-model="body"
        class="comment-form__textarea"
        :placeholder="placeholder"
        :aria-label="placeholder"
        rows="8"
        @keydown.ctrl.enter.prevent="submit"
        @keydown.meta.enter.prevent="submit"
        @paste="onImagePaste"
        @dragover.prevent
        @drop="onImageDrop"
      />

      <div class="comment-form__hint">
        <span>{{ $t('commentForm.markdownHint') }}</span>
        <span v-if="draftLabel" class="comment-form__draft" role="status">{{ draftLabel }}</span>
        <span>{{ ctrlEnterHint }}</span>
      </div>
    </div>

    <div v-else class="comment-form__preview">
      <render v-if="body.trim()" :input="body" class="postbody" />
      <div v-else class="comment-form__empty">{{ $t('commentForm.nothingToPreview') }}</div>
    </div>

    <footer class="comment-form__actions">
      <span class="comment-form__auth">
        <template v-if="loggedInUser">{{ $t('commentForm.postingAs', { user: loggedInUser }) }}</template>
        <template v-else>{{ $t('commentForm.loginToJoin') }}</template>
      </span>
      <q-space />
      <q-btn
        v-if="showDraftControls"
        flat
        dense
        no-caps
        icon="delete_outline"
        :label="$t('commentForm.discardDraft')"
        :aria-label="$t('commentForm.discardDraftAria')"
        @click="discardQuickDraft"
      />
      <q-btn flat no-caps :label="$t('common.cancel')" @click="$emit('cancel')" />
      <q-btn
        unelevated
        no-caps
        color="primary"
        :disable="!canSubmit"
        :loading="submitting"
        :icon="isEdit ? 'save' : 'send'"
        :label="submitText"
        @click="submit"
      />
    </footer>

    <gif-picker v-if="gifEnabled" v-model="gifOpen" @select="insertGif" />
  </form>
</template>

<style scoped>
.comment-form {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  text-align: left;
}

.comment-form__header {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
  padding: 0.95rem 1rem 0.75rem;
}

.comment-form__ident {
  flex: 1;
  min-width: 0;
}

.comment-form__preview-toggle {
  flex: none;
  margin-left: auto;
}

.comment-form__title {
  font-size: var(--fs-base);
  font-weight: 600;
}

.comment-form__context {
  margin-top: 0.1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.comment-form__editor-wrap {
  padding: 0 1rem;
}

.comment-form__toolbar {
  display: flex;
  align-items: center;
  gap: 0.05rem;
  overflow-x: auto;
  padding: 0.25rem 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.comment-form__toolbar .q-btn {
  flex: none;
}

.comment-form__count {
  flex: none;
  margin-left: auto;
  padding: 0 0.3rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.comment-form__textarea {
  display: block;
  width: 100%;
  min-height: 180px;
  max-height: 50vh;
  resize: vertical;
  padding: 0.75rem 0.85rem;
  border: 1px solid var(--border-subtle);
  border-top: 0;
  border-radius: 0 0 var(--radius-sm) var(--radius-sm);
  background: var(--c-drawer);
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-base);
  line-height: 1.65;
}

.comment-form__textarea:focus {
  outline: 2px solid color-mix(in srgb, var(--c-link) 60%, transparent);
  outline-offset: -1px;
}

.comment-form__hint {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding: 0.35rem 0.15rem 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.comment-form__draft {
  color: var(--c-text-subtle);
}

.comment-form__preview {
  min-height: 180px;
  margin: 0 1rem;
  padding: 0.8rem 0.9rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.comment-form__empty {
  color: var(--c-text-faint);
}

.comment-form__actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  padding: 0.9rem 1rem 1rem;
}

.comment-form__auth {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

@media (max-width: 599px) {
  .comment-form__header {
    padding: 0.8rem 0.8rem 0.6rem;
  }

  .comment-form__editor-wrap {
    padding: 0 0.8rem;
  }

  .comment-form__preview {
    margin: 0 0.8rem;
  }

  .comment-form__actions {
    justify-content: flex-end;
    padding: 0.8rem;
  }

  .comment-form__auth {
    flex-basis: 100%;
  }

  .comment-form__textarea {
    min-height: 160px;
  }
}
</style>

<script>
import { LocalStorage } from 'quasar'
import { defineAsyncComponent } from 'vue'
import render from 'components/Render.vue'
import ImageUploadButton from 'components/ImageUploadButton.vue'
import { commentPermlink, commentQueueItem } from 'src/services/comments'
import { gifSearchEnabled } from 'src/services/gifSearch'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { imageFilesFromTransfer, insertImageMarkdown } from 'src/utils/media'
import { convertHiveLinksInText, hiveRelativePath, markdownLinkDestinationRange } from 'src/utils/hiveLinks'
import { clearQuickDraft, quickDraftScope, readQuickDraft, writeQuickDraft } from 'src/services/quickDrafts'
import { t } from 'src/i18n'

const GifPicker = defineAsyncComponent(() => import('components/GifPicker.vue'))

export default {
  name: 'commentForm',
  components: { render, ImageUploadButton, GifPicker },
  props: {
    parentAuthor: { type: String, required: true },
    parentPermlink: { type: String, required: true },
    heading: { type: String, default: () => t('commentForm.heading') },
    context: { type: String, default: '' },
    submitLabel: { type: String, default: () => t('commentForm.submitLabel') },
    placeholder: { type: String, default: () => t('commentForm.placeholder') },
    autofocus: { type: Boolean, default: true },
    /**
     * Edit mode: existing comment text to load. The permlink and parent fields
     * must describe the comment being edited, not the reply target.
     */
    mode: { type: String, default: 'create' },
    initialBody: { type: String, default: '' },
    permlink: { type: String, default: '' },
    jsonMetadata: { type: [String, Object], default: null }
  },
  emits: ['posted', 'cancel'],
  data () {
    return {
      body: this.mode === 'edit' ? String(this.initialBody || '') : '',
      preview: false,
      submitting: false,
      savedSelection: null,
      gifOpen: false,
      gifEnabled: gifSearchEnabled(),
      draftSaved: false,
      draftRestored: false,
      draftSavedAt: 0,
      draftTimer: null,
      suppressDraftWatch: false
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || null
    },
    isEdit () {
      return this.mode === 'edit'
    },
    canSubmit () {
      if (!this.loggedInUser || this.submitting) return false
      if (!this.body.trim().length) return false
      if (!this.isEdit) return true
      // An edit must actually change something.
      return this.body.trim() !== String(this.initialBody || '').trim()
    },
    submitText () {
      return this.isEdit ? t('commentForm.saveEdit') : this.submitLabel
    },
    editContext () {
      return this.parentAuthor
        ? t('commentForm.editContextTo', { account: this.parentAuthor })
        : t('commentForm.editContext')
    },
    ctrlEnterHint () {
      return t('commentForm.ctrlEnter', { action: this.submitText.toLowerCase() })
    },
    draftScope () {
      if (this.isEdit || !this.loggedInUser) return ''
      return quickDraftScope({
        kind: 'comment',
        account: this.loggedInUser,
        parentAuthor: this.parentAuthor,
        parentPermlink: this.parentPermlink
      })
    },
    draftLabel () {
      if (this.isEdit || !this.body.trim()) return ''
      if (this.draftRestored) return t('commentForm.draftRestored')
      if (this.draftSaved) return t('commentForm.draftSavedLocally')
      return ''
    },
    showDraftControls () {
      return !this.isEdit && Boolean(this.body.trim()) && (this.draftSaved || this.draftRestored)
    }
  },
  watch: {
    draftScope (next, previous) {
      if (previous && this.body.trim()) this.saveQuickDraftFor(previous)
      this.loadQuickDraft()
    },
    body () {
      if (this.suppressDraftWatch || this.isEdit) return
      this.draftRestored = false
      this.scheduleQuickDraftSave()
    }
  },
  mounted () {
    this.loadQuickDraft()
    if (this.autofocus) {
      this.$nextTick(() => this.$refs.textarea?.focus())
    }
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
      if (this.isEdit) return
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
      this.preview = false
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
      this.preview = false
      this.draftSaved = false
      this.draftRestored = false
      this.draftSavedAt = 0
      this.$nextTick(() => {
        this.suppressDraftWatch = false
      })
    },
    avatarUrl (user) {
      return hiveAvatarUrl(user)
    },
    wrapSelection (before, after, placeholder) {
      const textarea = this.$refs.textarea
      if (!textarea) return
      const start = textarea.selectionStart
      const end = textarea.selectionEnd
      const selected = this.body.slice(start, end) || placeholder
      this.body = this.body.slice(0, start) + before + selected + after + this.body.slice(end)
      this.$nextTick(() => {
        textarea.focus()
        textarea.setSelectionRange(start + before.length, start + before.length + selected.length)
      })
    },
    prefixLines (prefix) {
      const textarea = this.$refs.textarea
      if (!textarea) return
      const start = textarea.selectionStart
      const end = textarea.selectionEnd
      const lineStart = this.body.lastIndexOf('\n', Math.max(0, start - 1)) + 1
      let blockEnd = end > start ? end : this.body.indexOf('\n', start)
      if (blockEnd === -1) blockEnd = this.body.length
      const segment = this.body.slice(lineStart, blockEnd)
      const replacement = segment.split('\n').map(line => prefix + line).join('\n')
      this.body = this.body.slice(0, lineStart) + replacement + this.body.slice(blockEnd)
      this.$nextTick(() => {
        textarea.focus()
        const position = lineStart + replacement.length
        textarea.setSelectionRange(position, position)
      })
    },
    captureSelection () {
      const textarea = this.$refs.textarea
      this.savedSelection = textarea
        ? { start: textarea.selectionStart, end: textarea.selectionEnd }
        : { start: this.body.length, end: this.body.length }
    },
    insertUploadedImages (images) {
      const textarea = this.$refs.textarea
      const selection = textarea
        ? { start: textarea.selectionStart, end: textarea.selectionEnd }
        : (this.savedSelection || {})
      const result = insertImageMarkdown(this.body, images, selection)
      this.body = result.body
      this.savedSelection = { start: result.cursor, end: result.cursor }
      this.$nextTick(() => {
        const textarea = this.$refs.textarea
        if (!textarea) return
        textarea.focus()
        textarea.setSelectionRange(result.cursor, result.cursor)
      })
    },
    openGifPicker () {
      this.captureSelection()
      this.gifOpen = true
    },
    insertGif (gif) {
      if (!gif?.url) return
      const selection = this.savedSelection || { start: this.body.length, end: this.body.length }
      const result = insertImageMarkdown(this.body, [{ url: gif.url, alt: gif.alt || 'GIF' }], selection)
      this.body = result.body
      this.savedSelection = { start: result.cursor, end: result.cursor }
      this.$nextTick(() => {
        const textarea = this.$refs.textarea
        if (!textarea) return
        textarea.focus()
        textarea.setSelectionRange(result.cursor, result.cursor)
      })
      this.gifOpen = false
    },
    onImagePaste (event) {
      const files = imageFilesFromTransfer(event.clipboardData)
      if (files.length) {
        event.preventDefault()
        this.captureSelection()
        this.$refs.imageUpload?.uploadFiles(files)
        return
      }
      if (LocalStorage.getItem('composeConvertHiveLinks') === false) return
      const text = String(event.clipboardData?.getData('text/plain') || '')
      if (!text) return
      const element = this.$refs.textarea
      const start = element ? element.selectionStart : this.body.length
      const end = element ? element.selectionEnd : start
      const destination = markdownLinkDestinationRange(this.body, start)
      let converted
      let replaceStart = start
      let replaceEnd = end
      if (destination) {
        const relative = hiveRelativePath(text.trim())
        if (!relative) return
        converted = relative
        replaceStart = destination.start
        replaceEnd = destination.end
      } else {
        converted = convertHiveLinksInText(text)
        if (converted === text) return
      }
      event.preventDefault()
      this.body = this.body.slice(0, replaceStart) + converted + this.body.slice(replaceEnd)
      const cursor = replaceStart + converted.length
      this.savedSelection = { start: cursor, end: cursor }
      this.$nextTick(() => {
        const textarea = this.$refs.textarea
        if (!textarea) return
        textarea.focus()
        textarea.setSelectionRange(cursor, cursor)
      })
    },
    onImageDrop (event) {
      const files = imageFilesFromTransfer(event.dataTransfer)
      if (!files.length) return
      event.preventDefault()
      this.captureSelection()
      this.$refs.imageUpload?.uploadFiles(files)
    },
    parseMetadata () {
      const value = this.jsonMetadata
      if (!value) return null
      if (typeof value === 'object') return value
      try {
        const parsed = JSON.parse(value)
        return parsed && typeof parsed === 'object' ? parsed : null
      } catch {
        return null
      }
    },
    submit () {
      if (!this.canSubmit) return

      const username = this.loggedInUser
      const body = this.body.trim()
      if (!body) return

      this.submitting = true
      try {
        const permlink = this.isEdit
          ? this.permlink
          : commentPermlink(this.parentAuthor, this.parentPermlink)

        this.$hiveStore.addToQueue(commentQueueItem({
          username,
          // An edit must keep the original parent author. `parentAuthor` is the
          // parent of the comment being edited (the container author for Snap,
          // Wave and Moment comments), not the comment's own author.
          parentAuthor: this.parentAuthor,
          parentPermlink: this.parentPermlink,
          body,
          permlink,
          mode: this.isEdit ? 'edit' : 'create',
          previousMetadata: this.parseMetadata(),
          beneficiaries: this.$hiveStore.user.settings.beneficiary || []
        }))

        this.$q.notify({
          type: 'positive',
          message: this.isEdit
            ? t('commentForm.editQueued')
            : t('commentForm.queuedForBroadcast', { action: this.submitText }),
          caption: t('commentForm.willAppearAfter')
        })
        if (!this.isEdit) this.clearDraftAfterQueue()
        this.preview = false
        this.$emit('posted', { permlink, body, mode: this.mode })
      } catch (error) {
        console.error('Failed to queue comment', error)
        this.$q.notify({ type: 'negative', message: t('commentForm.queueFailed') })
      } finally {
        this.submitting = false
      }
    }
  }
}
</script>
