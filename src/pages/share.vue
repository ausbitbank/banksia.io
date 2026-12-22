<template>
  <q-page class="share-page">
    <div class="share-shell">
      <header class="share-head">
        <div class="share-head__eyebrow">
          <q-icon name="inbox" size="16px" aria-hidden="true" />
          Shared with Banksia
        </div>
        <h1 class="share-head__title">Review what was shared.</h1>
        <p class="share-head__intro">
          Shared text, links and supported files land here first. Nothing is published or signed —
          review the safe preview, save it as a local draft, then open the composer when you are ready.
        </p>
      </header>

      <q-banner v-if="errorMessages.length" class="share-banner share-banner--error" rounded role="alert">
        <template #avatar><q-icon name="warning_amber" color="orange" aria-hidden="true" /></template>
        <div>
          <strong class="share-banner__title">Some of that share could not be used</strong>
          <ul class="share-banner__list">
            <li v-for="message in errorMessages" :key="message">{{ message }}</li>
          </ul>
        </div>
      </q-banner>

      <section class="share-card" aria-labelledby="share-files-title">
        <div class="share-card__head">
          <div>
            <div class="share-eyebrow">Attachments</div>
            <h2 id="share-files-title" class="share-card__title">Add text files</h2>
          </div>
          <span class="share-card__hint">Text, Markdown, HTML or JSON · up to 512 KB each</span>
        </div>
        <div
          class="share-drop"
          :class="{ 'is-dragging': dragging }"
          @dragenter.prevent="dragging = true"
          @dragover.prevent="dragging = true"
          @dragleave.prevent="dragging = false"
          @drop.prevent="onDrop"
        >
          <q-icon name="upload_file" size="28px" aria-hidden="true" />
          <div class="share-drop__copy">
            <strong>Drop files here or choose them from your device</strong>
            <span>HTML is converted to readable text and scripts are removed before preview.</span>
          </div>
          <q-btn
            outline
            no-caps
            color="primary"
            icon="folder_open"
            label="Choose files"
            :loading="reading"
            @click="pickFiles"
          />
          <input
            ref="fileInput"
            type="file"
            multiple
            class="share-file-input"
            :accept="accept"
            tabindex="-1"
            aria-hidden="true"
            @change="onFileInput"
          />
        </div>

        <p v-if="reading" class="share-reading" role="status">
          <q-spinner size="16px" aria-hidden="true" />
          Reading shared files…
        </p>

        <ul v-if="files.length" class="share-files" aria-label="Files in this review">
          <li v-for="file in files" :key="file.id" class="share-file">
            <q-icon name="description" size="18px" aria-hidden="true" />
            <div class="share-file__copy">
              <strong>{{ file.name }}</strong>
              <span>{{ formatFileMeta(file) }}</span>
            </div>
            <q-btn flat dense round icon="close" :aria-label="'Remove ' + file.name" title="Remove file" @click="removeFile(file.id)" />
          </li>
        </ul>
      </section>

      <section v-if="review && review.ok" class="share-card" aria-labelledby="share-review-title">
        <div class="share-card__head">
          <div>
            <div class="share-eyebrow">Safe review</div>
            <h2 id="share-review-title" class="share-card__title">What will become the draft</h2>
          </div>
          <span class="share-card__hint">{{ formatLabel }}</span>
        </div>

        <q-banner v-if="review.warnings.length" class="share-banner share-banner--warning" rounded role="status">
          <template #avatar><q-icon name="info" color="amber" aria-hidden="true" /></template>
          <ul class="share-banner__list">
            <li v-for="warning in review.warnings" :key="warning">{{ warning }}</li>
          </ul>
        </q-banner>

        <dl class="share-review">
          <div class="share-review__row">
            <dt>Title</dt>
            <dd><strong>{{ review.title || 'Untitled draft' }}</strong></dd>
          </div>
          <div class="share-review__row">
            <dt>Format</dt>
            <dd>{{ formatLabel }}</dd>
          </div>
          <div v-if="review.sourceUrl" class="share-review__row">
            <dt>Source link</dt>
            <dd>
              <a class="share-source" :href="review.sourceUrl" target="_blank" rel="noopener noreferrer">
                {{ review.sourceUrl }}
              </a>
            </dd>
          </div>
          <div v-if="review.tags.length" class="share-review__row">
            <dt>Tags</dt>
            <dd>{{ review.tags.map(tag => '#' + tag).join(' ') }}</dd>
          </div>
        </dl>

        <div class="share-preview">
          <div class="share-preview__label">Body preview</div>
          <pre v-if="review.body" class="share-preview__body">{{ review.body }}</pre>
          <p v-else class="share-preview__empty">No body text — only the title will be saved.</p>
        </div>

        <p class="share-safety">
          Only plain text is shown here. HTML markup and scripts are stripped, never executed.
          Saving creates a local draft on this device; it does not publish, sign or broadcast anything.
        </p>

        <q-banner v-if="saveError" class="share-banner share-banner--error" rounded role="alert">
          <template #avatar><q-icon name="error" color="negative" aria-hidden="true" /></template>
          {{ saveError }}
        </q-banner>

        <div v-if="savedDraft" class="share-saved" role="status">
          <q-icon name="check_circle" color="positive" size="20px" aria-hidden="true" />
          <div>
            <strong>Saved “{{ savedDraft.title || 'Untitled draft' }}” as a local draft.</strong>
            <span>It is not published. Open it in the composer to review and sign later.</span>
          </div>
        </div>

        <div class="share-actions">
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="save"
            :label="savedDraft ? 'Saved as draft' : 'Save as local draft'"
            :disable="Boolean(savedDraft) || !review.hasContent"
            @click="saveDraft"
          />
          <q-btn
            v-if="savedDraft"
            flat
            no-caps
            color="primary"
            icon="edit_note"
            label="Open saved draft in composer"
            :to="'/compose/' + savedDraft.id"
          />
          <q-btn flat no-caps icon="edit_note" label="Open composer" to="/compose" />
          <q-btn flat no-caps icon="article" label="Open drafts" to="/drafts" />
        </div>
      </section>

      <section v-else-if="!hasInput && !errorMessages.length" class="share-empty">
        <q-icon name="share" size="28px" aria-hidden="true" />
        <h2>Nothing shared yet</h2>
        <p>
          Use your device’s share sheet to send text, links or a text file to Banksia, or drop a
          supported file above. You can also open the composer and its local drafts directly.
        </p>
        <div class="share-actions">
          <q-btn unelevated no-caps color="primary" icon="edit_note" label="Open composer" to="/compose" />
          <q-btn flat no-caps icon="article" label="Open drafts" to="/drafts" />
        </div>
      </section>
    </div>
  </q-page>
</template>

<script>
import { useHiveStore } from 'src/stores/hive'
import {
  mergeImportedDrafts,
  readDrafts,
  writeDrafts
} from 'src/services/drafts'
import {
  SHARE_FILE_ACCEPT,
  buildShareReview,
  draftFromShareReview,
  parseShareQuery,
  readSharedFile,
  shareFormatLabel
} from 'src/services/shareTarget'
import {
  installShareLaunchConsumer,
  onShareLaunchFiles,
  takePendingShareFiles
} from 'src/services/shareLaunch'
import { BRAND } from 'src/config/brand'
import { setPageMeta } from 'src/utils/pageMeta'

export default {
  name: 'ShareReviewPage',
  data () {
    return {
      accept: SHARE_FILE_ACCEPT,
      queryTitle: '',
      queryText: '',
      queryUrl: '',
      queryWarnings: [],
      files: [],
      fileErrors: [],
      readCount: 0,
      fileSeq: 0,
      dragging: false,
      savedDraft: null,
      saveError: '',
      launchUnsubscribe: null
    }
  },
  computed: {
    reading () {
      return this.readCount > 0
    },
    hasInput () {
      return Boolean(this.queryTitle || this.queryText || this.queryUrl || this.files.length || this.reading)
    },
    review () {
      if (!this.hasInput) return null
      return buildShareReview({
        title: this.queryTitle,
        text: this.queryText,
        url: this.queryUrl,
        files: this.files.map(file => file.item),
        warnings: this.queryWarnings
      })
    },
    formatLabel () {
      return this.review && this.review.ok ? shareFormatLabel(this.review.format) : ''
    },
    errorMessages () {
      const messages = [...this.fileErrors]
      if (this.review && !this.review.ok && this.review.error) messages.push(this.review.error)
      return [...new Set(messages.filter(Boolean))]
    }
  },
  watch: {
    '$route.query': {
      handler () {
        this.syncQuery()
      },
      deep: true
    }
  },
  mounted () {
    this.syncQuery()
    setPageMeta({
      title: 'Shared with Banksia — review a draft',
      description: 'Review text, links or files shared to Banksia and save them as a local draft. Nothing is published or signed automatically.',
      url: '/share',
      baseUrl: BRAND.url
    })
    if (typeof window === 'undefined') return
    installShareLaunchConsumer()
    this.launchUnsubscribe = onShareLaunchFiles(files => {
      this.addFiles(files)
    })
    const pending = takePendingShareFiles()
    if (pending.length) this.addFiles(pending)
  },
  beforeUnmount () {
    if (typeof this.launchUnsubscribe === 'function') this.launchUnsubscribe()
    this.launchUnsubscribe = null
  },
  methods: {
    syncQuery () {
      const parsed = parseShareQuery(this.$route && this.$route.query)
      this.queryTitle = parsed.title
      this.queryText = parsed.text
      this.queryUrl = parsed.url
      this.queryWarnings = parsed.warnings
      this.savedDraft = null
      this.saveError = ''
    },
    pickFiles () {
      const input = this.$refs.fileInput
      if (input && typeof input.click === 'function') input.click()
    },
    onFileInput (event) {
      const input = event.target
      const files = Array.from(input && input.files ? input.files : [])
      if (input) input.value = ''
      this.addFiles(files)
    },
    onDrop (event) {
      this.dragging = false
      const files = Array.from(event?.dataTransfer?.files || [])
      if (!files.length) {
        this.fileErrors = ['Drop a .txt, .md, .markdown, .html, .htm or .json file.']
        return
      }
      this.addFiles(files)
    },
    async addFiles (list) {
      const input = Array.from(list || []).filter(Boolean)
      if (!input.length) return
      this.readCount += 1
      this.fileErrors = []
      this.savedDraft = null
      this.saveError = ''
      try {
        for (const file of input) {
          const result = await readSharedFile(file)
          if (!result.ok) {
            const label = file && file.name ? file.name + ': ' : ''
            this.fileErrors.push(label + (result.error || 'That file could not be read.'))
            continue
          }
          const item = result.item
          const duplicate = this.files.some(existing => (
            existing.item.fileName === item.fileName && existing.item.body === item.body
          ))
          if (duplicate) continue
          this.fileSeq += 1
          this.files.push({
            id: 'share-file-' + this.fileSeq,
            name: item.fileName,
            size: Number(file && file.size) || 0,
            item
          })
        }
      } finally {
        this.readCount = Math.max(0, this.readCount - 1)
      }
    },
    removeFile (id) {
      this.files = this.files.filter(file => file.id !== id)
      this.savedDraft = null
      this.saveError = ''
    },
    formatFileMeta (file) {
      const item = file.item || {}
      const label = shareFormatLabel(item.originalFormat || item.format)
      const size = Number(file.size)
      if (!Number.isFinite(size) || size <= 0) return label
      if (size < 1024) return label + ' · ' + size + ' B'
      return label + ' · ' + Math.max(1, Math.round(size / 1024)) + ' KB'
    },
    saveDraft () {
      this.saveError = ''
      const review = this.review
      if (!review || !review.ok) {
        this.saveError = (review && review.error) || 'There is nothing to save yet.'
        return
      }
      if (typeof window === 'undefined' || !window.localStorage) {
        this.saveError = 'Local draft storage is unavailable in this browser.'
        return
      }
      let owner
      try {
        owner = useHiveStore().user.username || null
      } catch {
        owner = null
      }
      const result = draftFromShareReview(review, { owner })
      if (result.error || !result.draft) {
        this.saveError = result.error || 'The shared content could not be saved as a draft.'
        return
      }
      const existing = readDrafts(window.localStorage)
      const merged = mergeImportedDrafts(existing, [result.draft], { owner })
      const saved = writeDrafts(window.localStorage, merged.drafts)
      if (!saved) {
        this.saveError = 'The draft could not be saved. Your browser storage may be full.'
        return
      }
      this.savedDraft = result.draft
      if (this.$q && typeof this.$q.notify === 'function') {
        this.$q.notify({
          message: 'Saved as a local draft. Nothing was published.',
          color: 'primary',
          icon: 'save',
          timeout: 2500
        })
      }
    }
  }
}
</script>

<style scoped>
.share-page {
  background:
    radial-gradient(80% 60% at 15% 0%, color-mix(in srgb, var(--c-primary) 10%, transparent), transparent 65%),
    var(--c-bg, var(--c-surface));
}

.share-shell {
  max-width: 900px;
  margin: 0 auto;
  padding: clamp(1rem, 3vw, 2rem) clamp(1rem, 3vw, 2.5rem) 3rem;
  display: flex;
  flex-direction: column;
  gap: var(--space-5, 1.25rem);
}

.share-head__eyebrow,
.share-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.share-head__title {
  margin: 0.35rem 0 0.5rem;
  color: var(--c-text);
  font-size: clamp(1.7rem, 3vw, 2.3rem);
  line-height: 1.15;
}

.share-head__intro {
  margin: 0;
  max-width: 62ch;
  color: var(--c-text-subtle);
  line-height: 1.55;
}

.share-card {
  padding: clamp(1rem, 2.4vw, 1.5rem);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md, 16px);
  background: color-mix(in srgb, var(--c-surface) 92%, transparent);
  box-shadow: 0 18px 42px color-mix(in srgb, var(--c-scrim) 40%, transparent);
}

.share-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3, 1rem);
  margin-bottom: var(--space-3, 1rem);
}

.share-card__title {
  margin: 0.2rem 0 0;
  color: var(--c-text);
  font-size: 1.15rem;
}

.share-card__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-align: right;
}

.share-drop {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-3, 1rem);
  padding: 1rem;
  border: 1px dashed color-mix(in srgb, var(--c-primary) 40%, var(--c-border-subtle));
  border-radius: var(--radius-md, 14px);
  background: color-mix(in srgb, var(--c-surface-2) 65%, transparent);
  transition: border-color 140ms ease, background 140ms ease;
}

.share-drop.is-dragging {
  border-color: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 10%, transparent);
}

.share-drop__copy {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  flex: 1;
  min-width: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm, 0.9rem);
}

.share-drop__copy strong {
  color: var(--c-text);
}

.share-drop__copy span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.share-file-input {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
}

.share-reading {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0.8rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.share-files {
  list-style: none;
  margin: 0.9rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.share-file {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.4rem 0.55rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm, 8px);
  background: color-mix(in srgb, var(--c-surface-2) 55%, transparent);
}

.share-file__copy {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  color: var(--c-text);
  font-size: var(--fs-xs, 0.8rem);
}

.share-file__copy strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.share-file__copy span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.share-banner {
  font-size: var(--fs-sm, 0.9rem);
}

.share-banner--warning {
  margin-bottom: var(--space-3, 1rem);
}

.share-banner__title {
  display: block;
  margin-bottom: 0.25rem;
}

.share-banner__list {
  margin: 0;
  padding-left: 1.1rem;
}

.share-review {
  display: grid;
  gap: 0.55rem;
  margin: 0 0 var(--space-3, 1rem);
}

.share-review__row {
  display: grid;
  grid-template-columns: minmax(6.5rem, 0.22fr) 1fr;
  gap: 0.75rem;
  align-items: baseline;
}

.share-review__row dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.share-review__row dd {
  margin: 0;
  min-width: 0;
  color: var(--c-text);
  overflow-wrap: anywhere;
}

.share-source {
  color: var(--c-link);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.share-preview {
  margin-top: var(--space-3, 1rem);
}

.share-preview__label {
  margin-bottom: 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.share-preview__body {
  margin: 0;
  max-height: 340px;
  overflow: auto;
  padding: 0.85rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm, 10px);
  background: color-mix(in srgb, var(--c-surface-2) 70%, transparent);
  color: var(--c-text);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: var(--fs-xs, 0.8rem);
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.share-preview__empty {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.share-safety {
  margin: var(--space-3, 1rem) 0;
  padding: 0.6rem 0.75rem;
  border-left: 3px solid var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 7%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.share-saved {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  margin: var(--space-3, 1rem) 0 0;
  padding: 0.7rem 0.8rem;
  border: 1px solid color-mix(in srgb, var(--c-positive) 40%, var(--c-border-subtle));
  border-radius: var(--radius-sm, 10px);
  background: color-mix(in srgb, var(--c-positive) 10%, transparent);
  color: var(--c-text);
  font-size: var(--fs-sm, 0.9rem);
}

.share-saved div {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.share-saved span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.share-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: var(--space-4, 1.25rem);
}

.share-empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.4rem;
  padding: clamp(1rem, 2.4vw, 1.5rem);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md, 16px);
  background: color-mix(in srgb, var(--c-surface) 70%, transparent);
  color: var(--c-text-subtle);
}

.share-empty h2 {
  margin: 0.2rem 0 0;
  color: var(--c-text);
  font-size: 1.1rem;
}

.share-empty p {
  margin: 0;
  max-width: 60ch;
  line-height: 1.55;
  font-size: var(--fs-sm, 0.9rem);
}

@media (max-width: 640px) {
  .share-card__head,
  .share-drop {
    align-items: flex-start;
    flex-direction: column;
  }

  .share-card__hint {
    text-align: left;
  }

  .share-review__row {
    grid-template-columns: 1fr;
    gap: 0.15rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .share-drop {
    transition: none;
  }
}
</style>
