<template>
  <q-page class="import-page">
    <div class="import-shell">
      <nav class="import-crumb" aria-label="Breadcrumb">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>Import</span>
      </nav>

      <header class="import-head">
        <p class="import-eyebrow">Bring your archive</p>
        <h1 class="import-title">Move in without starting over.</h1>
        <p class="import-lede">
          Your Hive posts are already here. This page handles the two things the
          chain cannot recreate: your email list and your best old posts.
        </p>
      </header>

      <section class="import-grid" aria-label="Import steps">
        <article class="import-card">
          <p class="import-card__step">1</p>
          <h2>Bring your posts</h2>
          <p>
            Select exported HTML, Markdown, a WordPress XML file, or a Banksia
            draft JSON. They become local drafts you can review, edit and publish
            when you are ready. Nothing is uploaded.
          </p>
          <q-file
            v-model="postFiles"
            outlined
            dense
            multiple
            accept=".zip,.html,.htm,.md,.markdown,.txt,.xml,.json,application/zip,text/html,text/markdown,text/plain,application/xml,application/json"
            label="Choose exported posts"
            class="import-file import-file--posts"
            @update:model-value="inspectPosts"
          />
          <p v-if="postImporting" class="import-hint" role="status">Reading files…</p>
          <div v-if="postResult" class="import-result" role="status">
            <p>
              <strong>{{ postResult.added }}</strong> new drafts
              <template v-if="postResult.updated"> · {{ postResult.updated }} updated</template>
              <template v-if="postResult.skipped"> · {{ postResult.skipped }} skipped</template>
            </p>
            <p v-if="postResult.titles.length" class="import-preview">
              {{ postResult.titles.join(' · ') }}<template v-if="postResult.added > postResult.titles.length"> …</template>
            </p>
            <ul v-if="postResult.errors.length" class="import-errors">
              <li v-for="message in postResult.errors" :key="message">{{ message }}</li>
            </ul>
            <div class="import-actions">
              <q-btn unelevated no-caps color="primary" icon="edit_note" label="Open composer" to="/compose" />
              <q-btn flat no-caps label="Choose more" @click="resetPostFiles" />
            </div>
          </div>
          <p v-if="postError" class="import-error" role="alert">{{ postError }}</p>
          <details class="import-details">
            <summary>Where to find the export</summary>
            <ul class="import-list">
              <li><strong>Substack:</strong> Settings → Exports → select the ZIP directly, or unzip and select the HTML posts.</li>
              <li><strong>Medium:</strong> Settings → Download your information → select the ZIP directly, or unzip and select the HTML posts.</li>
              <li><strong>WordPress:</strong> Tools → Export → select the XML file.</li>
            </ul>
          </details>
        </article>

        <article class="import-card">
          <p class="import-card__step">2</p>
          <h2>Bring your email list</h2>
          <p>
            Pick the subscriber CSV from your export. Banksia reads it in this
            browser, cleans duplicates, and gives you a file to import into
            Buttondown, Mailchimp or whatever you use next. Nothing is uploaded.
          </p>
          <q-file
            v-model="file"
            outlined
            dense
            accept=".csv,text/csv,text/plain"
            label="Choose a subscriber CSV"
            class="import-file"
            @update:model-value="inspectFile"
          />
          <div v-if="result" class="import-result" role="status">
            <p><strong>{{ result.valid.length }}</strong> valid · {{ result.duplicates }} duplicates · {{ result.invalid.length }} skipped</p>
            <p v-if="result.valid.length" class="import-preview">
              {{ result.valid.slice(0, 3).join(', ') }}<template v-if="result.valid.length > 3"> …</template>
            </p>
            <div class="import-actions">
              <q-btn unelevated no-caps color="primary" icon="download" label="Download cleaned CSV" @click="downloadClean" />
              <q-btn flat no-caps icon="content_copy" label="Copy emails" @click="copyClean" />
            </div>
          </div>
          <p v-if="fileError" class="import-error" role="alert">{{ fileError }}</p>
        </article>

        <article class="import-card">
          <p class="import-card__step">3</p>
          <h2>Keep your feed</h2>
          <p>
            If your old site already has an RSS feed, keep it as the canonical
            source while you move. Paste it here to check it opens, then use the
            same feed with an RSS-to-email service.
          </p>
          <form class="import-rss" @submit.prevent="openFeed">
            <q-input
              v-model="rssInput"
              outlined
              dense
              label="Old RSS feed"
              placeholder="https://example.com/feed.xml"
              class="import-rss__input"
            />
            <q-btn type="submit" unelevated no-caps color="primary" label="Open feed" />
          </form>
          <p class="import-hint">
            On Banksia, every blog has its own feed at
            <code>yourname.banksia.io/rss.xml</code>.
          </p>
        </article>
      </section>

      <section class="import-note">
        <h2>No one-click migrator yet.</h2>
        <p>
          This is the honest version: export, clean, cross-post, claim. It takes
          about fifteen minutes and you keep every original. If you want a
          hands-on migration, open an issue and I will help.
        </p>
        <div class="import-actions">
          <q-btn unelevated no-caps color="primary" label="Claim your blog" to="/claim" />
          <a class="import-link" href="https://github.com/ausbitbank/banksia.io/issues/new" target="_blank" rel="noopener noreferrer">Ask for help</a>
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
      title: 'Import your blog — Banksia',
      description: 'Bring your posts and email list to a Banksia blog: export, clean the subscriber CSV and claim your Hive address.',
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
          this.postError = parsed.errors[0] || 'No posts with content were found in those files.'
          return
        }
        const owner = useHiveStore().user.username || null
        const existing = readDrafts(window.localStorage)
        const merged = mergeImportedDrafts(existing, parsed.drafts, { owner })
        const saved = writeDrafts(window.localStorage, merged.drafts)
        if (!saved) {
          this.postError = 'The drafts could not be saved. Your browser storage may be full.'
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
          message: 'Imported ' + merged.added + ' draft' + (merged.added === 1 ? '' : 's') + '.',
          color: 'primary',
          icon: 'download_done',
          timeout: 3500
        })
      } catch {
        this.postError = 'Those files could not be read in this browser.'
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
          this.fileError = 'No email addresses were found in that file. Check that it is a CSV export, not a ZIP.'
        }
      } catch {
        this.fileError = 'That file could not be read in this browser.'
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
        this.$q.notify({ message: 'Email list copied.', color: 'primary', icon: 'content_copy', timeout: 2000 })
      } catch {
        this.$q.notify({ message: 'Copy failed. Use Download cleaned CSV instead.', color: 'negative', timeout: 5000 })
      }
    },
    openFeed () {
      const url = String(this.rssInput || '').trim()
      if (!/^https?:\/\//i.test(url)) {
        this.$q.notify({ message: 'Enter a full https:// feed URL.', color: 'negative', timeout: 4000 })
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
