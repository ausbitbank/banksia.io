<template>
  <q-page class="import-page">
    <div class="import-shell">
      <nav class="import-crumb" :aria-label="$t('import.breadcrumbAria')">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>{{ $t('import.crumb') }}</span>
      </nav>

      <header class="import-head">
        <p class="import-eyebrow">{{ $t('import.eyebrow') }}</p>
        <h1 class="import-title">{{ $t('import.title') }}</h1>
        <p class="import-lede">{{ $t('import.lede') }}</p>
      </header>

      <section class="import-grid" :aria-label="$t('import.stepsAria')">
        <article class="import-card">
          <p class="import-card__step">1</p>
          <h2>{{ $t('import.postsTitle') }}</h2>
          <p>{{ $t('import.postsBody') }}</p>
          <q-file
            v-model="postFiles"
            outlined
            dense
            multiple
            accept=".zip,.html,.htm,.md,.markdown,.txt,.xml,.json,application/zip,text/html,text/markdown,text/plain,application/xml,application/json"
            :label="$t('import.choosePosts')"
            class="import-file import-file--posts"
            @update:model-value="inspectPosts"
          />
          <p v-if="postImporting" class="import-hint" role="status">{{ $t('import.readingFiles') }}</p>
          <div v-if="postResult" class="import-result" role="status">
            <p>
              <strong>{{ $t('import.newDrafts', { count: postResult.added }) }}</strong>
              <template v-if="postResult.updated"> · {{ $t('import.updatedCount', { count: postResult.updated }) }}</template>
              <template v-if="postResult.skipped"> · {{ $t('import.skippedCount', { count: postResult.skipped }) }}</template>
            </p>
            <p v-if="postResult.titles.length" class="import-preview">
              {{ postResult.titles.join(' · ') }}<template v-if="postResult.added > postResult.titles.length"> …</template>
            </p>
            <ul v-if="postResult.errors.length" class="import-errors">
              <li v-for="message in postResult.errors" :key="message">{{ message }}</li>
            </ul>
            <div class="import-actions">
              <q-btn unelevated no-caps color="primary" icon="edit_note" :label="$t('import.openComposer')" to="/compose" />
              <q-btn flat no-caps :label="$t('import.chooseMore')" @click="resetPostFiles" />
            </div>
          </div>
          <p v-if="postError" class="import-error" role="alert">{{ postError }}</p>
          <details class="import-details">
            <summary>{{ $t('import.whereToFind') }}</summary>
            <ul class="import-list">
              <li>{{ $t('import.guideSubstack') }}</li>
              <li>{{ $t('import.guideMedium') }}</li>
              <li>{{ $t('import.guideWordPress') }}</li>
            </ul>
          </details>
        </article>

        <article class="import-card">
          <p class="import-card__step">2</p>
          <h2>{{ $t('import.listTitle') }}</h2>
          <p>{{ $t('import.listBody') }}</p>
          <q-file
            v-model="file"
            outlined
            dense
            accept=".csv,text/csv,text/plain"
            :label="$t('import.chooseCsv')"
            class="import-file"
            @update:model-value="inspectFile"
          />
          <div v-if="result" class="import-result" role="status">
            <p>{{ $t('import.validCount', { count: result.valid.length }) }} · {{ $t('import.duplicatesCount', { count: result.duplicates }) }} · {{ $t('import.skippedCount', { count: result.invalid.length }) }}</p>
            <p v-if="result.valid.length" class="import-preview">
              {{ result.valid.slice(0, 3).join(', ') }}<template v-if="result.valid.length > 3"> …</template>
            </p>
            <div class="import-actions">
              <q-btn unelevated no-caps color="primary" icon="download" :label="$t('import.downloadCsv')" @click="downloadClean" />
              <q-btn flat no-caps icon="content_copy" :label="$t('import.copyEmails')" @click="copyClean" />
            </div>
          </div>
          <p v-if="fileError" class="import-error" role="alert">{{ fileError }}</p>
        </article>

        <article class="import-card">
          <p class="import-card__step">3</p>
          <h2>{{ $t('import.keepFeedTitle') }}</h2>
          <p>{{ $t('import.keepFeedBody') }}</p>
          <form class="import-rss" @submit.prevent="openFeed">
            <q-input
              v-model="rssInput"
              outlined
              dense
              :label="$t('import.oldRss')"
              placeholder="https://example.com/feed.xml"
              class="import-rss__input"
            />
            <q-btn type="submit" unelevated no-caps color="primary" :label="$t('import.openFeed')" />
          </form>
          <p class="import-hint">
            {{ $t('import.feedHint') }} <code>yourname.banksia.io/rss.xml</code>.
          </p>
        </article>
      </section>

      <section class="import-note">
        <h2>{{ $t('import.noteTitle') }}</h2>
        <p>{{ $t('import.noteBody') }}</p>
        <div class="import-actions">
          <q-btn unelevated no-caps color="primary" :label="$t('import.claimBlog')" to="/claim" />
          <a class="import-link" href="https://github.com/ausbitbank/banksia.io/issues/new" target="_blank" rel="noopener noreferrer">{{ $t('import.askHelp') }}</a>
        </div>
      </section>
    </div>
  </q-page>
</template>

<script>
import { useHiveStore } from 'src/stores/hive'
import { mergeImportedDrafts, readDrafts, writeDrafts } from 'src/services/drafts'
import { emailListCsv, parseEmailList } from 'src/services/emailImport'
import { importPostFiles, importPostZip } from 'src/services/post/postImport'
import { BRAND } from 'src/config/brand'
import { setPageMeta } from 'src/utils/pageMeta'
import { t } from 'src/i18n'

export default {
  name: 'ImportBlog',
  data () {
    return {
      postFiles: null,
      postResult: null,
      postError: '',
      postImporting: false,
      file: null,
      fileError: '',
      result: null,
      rssInput: ''
    }
  },
  mounted () {
    if (typeof window === 'undefined') return
    setPageMeta({
      title: t('import.metaTitle'),
      description: t('import.metaDescription'),
      url: '/import',
      baseUrl: BRAND.url
    })
  },
  methods: {
    async inspectPosts (files) {
      this.postError = ''
      this.postResult = null
      const list = Array.isArray(files)
        ? files
        : files && typeof files.length === 'number'
          ? Array.from(files)
          : files
            ? [files]
            : []
      if (!list.length) return
      this.postImporting = true
      try {
        const parsedFiles = []
        for (const file of list) {
          if (!file) continue
          if (/\.zip$/i.test(file.name || '') && typeof file.arrayBuffer === 'function') {
            parsedFiles.push(importPostZip(new Uint8Array(await file.arrayBuffer())))
            continue
          }
          if (typeof file.text !== 'function') continue
          parsedFiles.push(importPostFiles([{ name: file.name || 'imported-post', text: await file.text() }]))
        }
        const parsed = parsedFiles.reduce((merged, item) => ({
          drafts: merged.drafts.concat(item.drafts),
          skipped: merged.skipped + item.skipped,
          errors: merged.errors.concat(item.errors)
        }), { drafts: [], skipped: 0, errors: [] })
        if (!parsed.drafts.length) {
          this.postError = parsed.errors[0] || t('import.noPosts')
          return
        }
        const owner = useHiveStore().user.username || null
        const existing = readDrafts(window.localStorage)
        const merged = mergeImportedDrafts(existing, parsed.drafts, { owner })
        const saved = writeDrafts(window.localStorage, merged.drafts)
        if (!saved) {
          this.postError = t('import.draftsNotSaved')
          return
        }
        this.postResult = {
          added: merged.added,
          updated: merged.updated,
          skipped: merged.skipped + parsed.skipped,
          errors: parsed.errors,
          titles: parsed.drafts.map(draft => draft.title).filter(Boolean).slice(0, 4)
        }
        this.$q.notify({
          message: t('import.importedN', { count: merged.added }),
          color: 'primary',
          icon: 'download_done',
          timeout: 3500
        })
      } catch {
        this.postError = t('import.filesUnreadable')
      } finally {
        this.postImporting = false
      }
    },
    resetPostFiles () {
      this.postFiles = null
      this.postResult = null
      this.postError = ''
    },
    async inspectFile (file) {
      this.fileError = ''
      this.result = null
      if (!file) return
      try {
        const text = await file.text()
        this.result = parseEmailList(text)
        if (!this.result.valid.length) {
          this.fileError = t('import.noEmails')
        }
      } catch {
        this.fileError = t('import.fileUnreadable')
      }
    },
    downloadClean () {
      if (!this.result || !this.result.valid.length) return
      const blob = new Blob([emailListCsv(this.result.valid)], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'banksia-subscribers.csv'
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    },
    async copyClean () {
      if (!this.result || !this.result.valid.length) return
      try {
        await navigator.clipboard.writeText(this.result.valid.join('\n'))
        this.$q.notify({ message: t('import.listCopied'), color: 'primary', icon: 'content_copy', timeout: 2000 })
      } catch {
        this.$q.notify({ message: t('import.copyFailed'), color: 'negative', timeout: 5000 })
      }
    },
    openFeed () {
      const url = String(this.rssInput || '').trim()
      if (!/^https?:\/\//i.test(url)) {
        this.$q.notify({ message: t('import.enterFullUrl'), color: 'negative', timeout: 4000 })
        return
      }
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }
}
</script>

<style scoped>
.import-page {
  background: var(--c-bg);
}

.import-shell {
  width: min(1040px, calc(100% - 2rem));
  margin: 0 auto;
  padding: 1.5rem 0 4rem;
}

.import-crumb {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.import-crumb a {
  color: var(--c-text-muted);
  text-decoration: none;
}

.import-head {
  margin: 2.2rem 0 2rem;
  max-width: 760px;
}

.import-eyebrow {
  margin: 0 0 0.5rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.import-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(2rem, 5vw, 3.2rem);
  line-height: 1.05;
  letter-spacing: -0.02em;
}

.import-lede {
  margin: 1rem 0 0;
  max-width: 62ch;
  color: var(--c-text-subtle);
  font-size: var(--fs-md);
  line-height: 1.6;
}

.import-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 1rem;
}

.import-card {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 1.1rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.import-card__step {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  margin: 0;
  border-radius: 50%;
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-size: 0.72rem;
  font-weight: 700;
}

.import-card h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-lg);
}

.import-card p {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.import-list {
  margin: 0;
  padding-left: 1.1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.6;
}

.import-list strong {
  color: var(--c-text);
}

.import-actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-top: auto;
  padding-top: 0.8rem;
}

.import-link {
  color: var(--c-link);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.import-file {
  margin-top: 0.4rem;
}

.import-result {
  margin-top: 0.6rem;
  padding: 0.7rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.import-result p {
  margin: 0;
}

.import-preview {
  margin-top: 0.3rem !important;
  overflow-wrap: anywhere;
  color: var(--c-text-faint) !important;
  font-size: var(--fs-xs) !important;
}

.import-error {
  margin: 0.4rem 0 0;
  color: var(--c-negative);
  font-size: var(--fs-xs);
}

.import-errors {
  margin: 0.35rem 0 0;
  padding-left: 1.1rem;
  color: var(--c-negative);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.import-details {
  margin-top: 0.2rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.import-details summary {
  cursor: pointer;
  color: var(--c-link);
  font-weight: 600;
}

.import-details .import-list {
  margin-top: 0.45rem;
}

.import-rss {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  margin-top: 0.3rem;
}

.import-rss__input {
  flex: 1;
  min-width: 0;
}

.import-hint {
  color: var(--c-text-faint) !important;
  font-size: var(--fs-2xs) !important;
}

.import-hint code {
  color: var(--c-text-muted);
}

.import-note {
  margin-top: 1.4rem;
  padding: 1.2rem;
  border: 1px solid var(--c-border);
  border-left: 3px solid var(--c-primary);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.import-note h2 {
  margin: 0 0 0.35rem;
  font-family: var(--font-display);
  font-size: var(--fs-lg);
}

.import-note p {
  margin: 0;
  max-width: 68ch;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

@media (max-width: 599px) {
  .import-shell {
    width: min(100% - 1.2rem, 1040px);
    padding-top: 1rem;
  }

  .import-rss {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
