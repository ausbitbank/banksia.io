<template>
  <q-page class="wire-page">
    <div class="wire-shell">
      <header class="wire-head">
        <p class="wire-kicker">Provenance-linked syndication</p>
        <h1 class="wire-title">Banksia Wire</h1>
        <p class="wire-lede">
          Republish Hive posts with a visible credit banner, license and content
          hash. You review every step; nothing is signed or broadcast from this page.
        </p>
      </header>

      <q-banner v-if="!account" rounded class="wire-banner wire-banner--info">
        <template #avatar><q-icon name="info" /></template>
        Sign in with a Hive account to add a prepared republish to your review
        queue. You can still build, preview and copy metadata locally.
      </q-banner>

      <div class="wire-grid">
        <section class="wire-builder" aria-labelledby="wire-builder-heading">
          <h2 id="wire-builder-heading" class="wire-section-title">Prepare a republish</h2>

          <q-card flat bordered class="wire-card">
            <q-card-section>
              <h3 class="wire-card-title">1. Source post</h3>
              <p class="wire-hint">
                Paste a Hive post URL or <code>@author/permlink</code>. If the
                public read fails, paste the source title and Markdown body below.
              </p>
              <div class="wire-source-row">
                <q-input
                  v-model="sourceInput"
                  outlined
                  dense
                  class="wire-source-input"
                  label="Source URL or @author/permlink"
                  placeholder="https://hive.blog/@author/permlink"
                  hint="hive.blog, peakd.com, ecency.com or a bare @author/permlink"
                  @keyup.enter="loadSource"
                />
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  icon="cloud_download"
                  label="Fetch source"
                  :loading="fetchingSource"
                  :disable="!sourceInput.trim() || fetchingSource"
                  @click="loadSource"
                />
              </div>
              <p v-if="sourceState === 'fetched'" class="wire-ok" role="status">
                Fetched the source from Hive. Review and adjust the fields below.
              </p>
              <q-banner v-if="sourceError" rounded class="wire-banner wire-banner--warning" role="alert">
                <template #avatar><q-icon name="warning" /></template>
                {{ sourceError }}
              </q-banner>
              <q-input
                v-model="sourceTitle"
                outlined
                dense
                class="q-mt-sm"
                label="Original source title"
                maxlength="255"
                :counter="true"
              />
              <q-input
                v-model="sourceBody"
                outlined
                type="textarea"
                autogrow
                input-class="wire-textarea"
                class="q-mt-sm"
                label="Source Markdown body"
                hint="Markdown is preserved verbatim; the renderer handles sanitization."
              />
              <q-input
                v-model="sourcePublishedAt"
                outlined
                dense
                class="q-mt-sm"
                label="Original published date (optional)"
                placeholder="2026-01-01T12:00:00Z"
                hint="Used for the provenance record only when a valid date is supplied."
              />
            </q-card-section>
          </q-card>

          <q-card flat bordered class="wire-card">
            <q-card-section>
              <h3 class="wire-card-title">2. License and republish details</h3>
              <q-select
                v-model="licenseChoice"
                outlined
                dense
                emit-value
                map-options
                label="License"
                :options="licenseOptions"
                option-label="label"
                option-value="value"
              />
              <q-input
                v-if="licenseChoice === 'custom'"
                v-model="customLicense"
                outlined
                dense
                class="q-mt-sm"
                label="Custom license name"
                maxlength="80"
                placeholder="e.g. CC BY-NC 4.0"
              />
              <q-input
                v-model="licenseUrlInput"
                outlined
                dense
                class="q-mt-sm"
                label="License URL (optional)"
                :placeholder="effectiveLicenseUrl || 'https://…'"
                hint="Leave blank to use the standard URL for a known license."
              />
              <q-input
                v-model="note"
                outlined
                type="textarea"
                autogrow
                class="q-mt-sm"
                label="Note to readers (optional)"
                maxlength="1000"
                hint="Shown in the visible provenance banner."
              />
              <q-input
                v-model="title"
                outlined
                dense
                class="q-mt-sm"
                label="Republish title"
                maxlength="255"
                :placeholder="sourceTitle || 'Title for the republished post'"
              />
              <q-input
                v-model="tagsInput"
                outlined
                dense
                class="q-mt-sm"
                label="Tags"
                hint="Comma or space separated. Defaults to banksia-wire."
              />
              <q-input
                v-model="community"
                outlined
                dense
                class="q-mt-sm"
                label="Community tag (optional)"
                placeholder="hive-123456"
                hint="When set, the post is authored into this community."
              />
            </q-card-section>
          </q-card>

          <q-card flat bordered class="wire-card">
            <q-card-section>
              <h3 class="wire-card-title">3. Provenance preview</h3>
              <p v-if="metadataBuild.error" class="wire-error" role="alert">
                {{ metadataBuild.error }}
              </p>
              <template v-if="metadataPreview">
                <div class="wire-provenance-preview">
                  <p class="wire-provenance-preview__lead">
                    <strong>Republished with provenance</strong> — originally by
                    <a :href="metadataPreview.source.url" target="_blank" rel="noopener noreferrer">@{{ metadataPreview.source.author }}</a>
                    on Hive.
                  </p>
                  <p class="wire-provenance-preview__meta">
                    Source:
                    <a :href="metadataPreview.source.url" target="_blank" rel="noopener noreferrer">{{ metadataPreview.original.title }}</a>
                  </p>
                  <p class="wire-provenance-preview__meta">
                    License:
                    <a
                      v-if="metadataPreview.original.licenseUrl"
                      :href="metadataPreview.original.licenseUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                    >{{ metadataPreview.original.license }}</a>
                    <span v-else>{{ metadataPreview.original.license }}</span>
                  </p>
                  <p v-if="metadataPreview.note" class="wire-provenance-preview__meta">
                    Note: {{ metadataPreview.note }}
                  </p>
                  <p class="wire-provenance-preview__meta">
                    Published: {{ formatDate(metadataPreview.republishedAt) }} ·
                    Hash: <code>{{ metadataPreview.contentHash }}</code>
                  </p>
                </div>
                <p class="wire-hint">Generated <code>json_metadata.banksia.syndication</code>:</p>
                <pre class="wire-code" aria-label="Generated syndication metadata">{{ metadataJsonText }}</pre>
              </template>
              <p v-else class="wire-hint">
                Add a valid source URL, source body and license to see the
                provenance banner and metadata.
              </p>

              <div class="wire-actions">
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon="content_copy"
                  label="Copy metadata"
                  :disable="!metadataPreview"
                  @click="copyMetadata"
                />
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon="content_copy"
                  label="Copy Markdown body"
                  :disable="!markdownBodyPreview"
                  @click="copyMarkdown"
                />
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  icon="fact_check"
                  label="Prepare republish"
                  :loading="preparing"
                  :disable="!canPrepare || preparing"
                  @click="prepareRepublish"
                />
              </div>
              <p v-if="actionError" class="wire-error" role="alert">{{ actionError }}</p>
              <p v-if="actionNotice" class="wire-ok" role="status">{{ actionNotice }}</p>
            </q-card-section>
          </q-card>

          <q-card v-if="prepared" flat bordered class="wire-card wire-review-card">
            <q-card-section>
              <div class="wire-review-head">
                <h3 class="wire-card-title">Review before queueing</h3>
                <q-chip dense square color="amber-2" text-color="brown-9">
                  {{ statusLabel(prepared.status) }}
                </q-chip>
              </div>
              <p class="wire-hint">
                Nothing has been queued or broadcast yet. Adding to the queue
                creates a posting-key comment operation that still needs your
                explicit approval in the queue.
              </p>
              <dl class="wire-review-list">
                <dt>Source</dt>
                <dd>
                  <a :href="prepared.source.url" target="_blank" rel="noopener noreferrer">@{{ prepared.source.author }}/{{ prepared.source.permlink }}</a>
                  — {{ prepared.sourceTitle || prepared.metadata.original.title }}
                </dd>
                <dt>Republish title</dt>
                <dd>{{ prepared.title }}</dd>
                <dt>License</dt>
                <dd>{{ prepared.metadata.original.license }}</dd>
                <dt>Tags</dt>
                <dd>{{ prepared.tags.join(', ') || 'banksia-wire' }}</dd>
                <dt v-if="prepared.community">Community</dt>
                <dd v-if="prepared.community">{{ prepared.community }}</dd>
                <dt>Author</dt>
                <dd>{{ account || 'Sign in to choose an account' }}</dd>
                <dt>Permlink</dt>
                <dd><code>{{ prepared.permlink || 'Generated when queued' }}</code></dd>
                <dt>Signing authority</dt>
                <dd>Posting key · comment operation (no broadcast here)</dd>
                <dt>Content hash</dt>
                <dd><code>{{ prepared.metadata.contentHash }}</code></dd>
                <dt v-if="prepared.metadata.note">Note</dt>
                <dd v-if="prepared.metadata.note">{{ prepared.metadata.note }}</dd>
              </dl>
              <details class="wire-details">
                <summary>Generated Markdown body</summary>
                <pre class="wire-code">{{ prepared.body }}</pre>
              </details>
              <div class="wire-actions">
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  icon="playlist_add"
                  label="Add to queue"
                  :loading="addingToQueue"
                  :disable="!account || addingToQueue || prepared.status === WIRE_STATUSES.QUEUED"
                  @click="confirmAddToQueue"
                />
                <q-btn flat no-caps label="Edit" @click="clearPrepared" />
              </div>
              <p v-if="!account" class="wire-hint">
                Sign in to add this reviewed republish to your queue.
              </p>
            </q-card-section>
          </q-card>
        </section>

        <aside class="wire-side">
          <section class="wire-section" aria-labelledby="wire-feed-heading">
            <div class="wire-section-head">
              <div>
                <h2 id="wire-feed-heading" class="wire-section-title">Recent Wire posts</h2>
                <p class="wire-hint">
                  Public posts tagged <code>banksia-wire</code>. Updated badges
                  appear only after a live source check confirms the hash changed.
                </p>
              </div>
              <q-btn flat dense no-caps icon="refresh" label="Refresh" :loading="feedLoading" @click="loadFeed" />
            </div>
            <q-banner v-if="feedError" rounded class="wire-banner wire-banner--warning" role="alert">
              <template #avatar><q-icon name="warning" /></template>
              {{ feedError }}
            </q-banner>
            <div v-if="feedLoading" role="status" aria-busy="true" aria-label="Loading Wire feed">
              <q-card v-for="n in 2" :key="n" flat bordered class="wire-card">
                <q-card-section>
                  <q-skeleton type="rect" height="20px" width="55%" />
                  <q-skeleton type="rect" height="14px" class="q-mt-sm" />
                  <q-skeleton type="rect" height="14px" width="70%" class="q-mt-sm" />
                </q-card-section>
              </q-card>
            </div>
            <p v-else-if="!feedError && !feedSummaries.length" class="wire-empty">
              No public posts with valid Banksia Wire provenance metadata are
              listed under <code>banksia-wire</code> yet.
            </p>
            <q-card
              v-for="item in feedSummaries"
              :key="item.key"
              flat
              bordered
              class="wire-card wire-feed-card"
            >
              <q-card-section>
                <div class="wire-feed-card__head">
                  <router-link :to="'/' + '@' + item.author + '/' + item.permlink" class="wire-feed-card__title">
                    {{ item.title || item.original.title }}
                  </router-link>
                  <span v-if="item.updated === true" class="wire-badge wire-badge--warning">
                    <q-icon name="update" size="14px" /> Source updated
                  </span>
                  <span v-else-if="item.checked && item.updated === false" class="wire-badge wire-badge--ok">
                    <q-icon name="verified" size="14px" /> Source verified
                  </span>
                  <span
                    v-if="sourceCheck(item.source).state === 'error'"
                    class="wire-badge wire-badge--warning"
                    :title="sourceCheck(item.source).errors.join(' ')"
                  >
                    <q-icon name="cloud_off" size="14px" /> Source check failed
                  </span>
                </div>
                <div class="wire-feed-card__chips">
                  <q-chip dense square color="primary" text-color="white" class="wire-chip">
                    Republished from @{{ item.source.author }}
                  </q-chip>
                  <q-chip dense square outline class="wire-chip">
                    {{ item.license }}
                  </q-chip>
                  <q-chip v-if="item.metadata.note" dense square outline class="wire-chip">
                    Note
                  </q-chip>
                </div>
                <p class="wire-feed-card__meta">
                  Original:
                  <a :href="item.source.url" target="_blank" rel="noopener noreferrer">{{ item.original.title }}</a>
                  by <a :href="item.source.url" target="_blank" rel="noopener noreferrer">@{{ item.source.author }}</a>
                  · Republished {{ formatDate(item.republishedAt) }}
                  <template v-if="item.original.licenseUrl">
                    · License:
                    <a :href="item.original.licenseUrl" target="_blank" rel="noopener noreferrer">{{ item.license }}</a>
                  </template>
                </p>
                <p v-if="item.metadata.note" class="wire-feed-card__note">{{ item.metadata.note }}</p>
                <p v-if="sourceCheck(item.source).state === 'error'" class="wire-error" role="status">
                  Could not verify the current source: {{ sourceCheck(item.source).errors.join(' ') }}
                </p>
                <div v-if="item.updated === true" class="wire-diff">
                  <p class="wire-diff__summary">
                    Source content changed since this republish was prepared.
                    <template v-if="item.summary.available">
                      (+{{ item.summary.additions }} / −{{ item.summary.removals }} lines)
                    </template>
                    <template v-else>
                      Line diff is unavailable because the republished body did not preserve the source text.
                    </template>
                  </p>
                  <ul v-if="item.summary.available && item.summary.changes.length" class="wire-diff__list">
                    <li
                      v-for="(change, index) in item.summary.changes.slice(0, 12)"
                      :key="index"
                      class="wire-diff__row"
                      :class="change.type === 'add' ? 'wire-diff__row--add' : 'wire-diff__row--remove'"
                    >
                      <code>{{ change.type === 'add' ? '+' : '−' }} {{ change.text }}</code>
                    </li>
                  </ul>
                  <p v-if="item.summary.truncated" class="wire-hint">
                    Diff row list was capped for a large post.
                  </p>
                </div>
                <div class="wire-actions">
                  <q-btn
                    flat
                    dense
                    no-caps
                    color="primary"
                    icon="sync"
                    label="Check source"
                    :loading="sourceCheck(item.source).state === 'loading'"
                    :disable="sourceCheck(item.source).state === 'loading'"
                    @click="checkSource(item)"
                  />
                  <q-btn
                    flat
                    dense
                    no-caps
                    color="primary"
                    icon="open_in_new"
                    label="Open source"
                    :href="item.source.url"
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                </div>
              </q-card-section>
            </q-card>
          </section>

          <section class="wire-section" aria-labelledby="wire-ledger-heading">
            <div class="wire-section-head">
              <div>
                <h2 id="wire-ledger-heading" class="wire-section-title">Local wire ledger</h2>
                <p class="wire-hint">
                  Saved only on this device. Entries stay in the browser until you
                  remove them; queued posts still wait for review in your queue.
                </p>
              </div>
            </div>
            <q-banner v-if="ledgerError" rounded class="wire-banner wire-banner--warning" role="alert">
              <template #avatar><q-icon name="warning" /></template>
              {{ ledgerError }}
            </q-banner>
            <p v-if="!ledger.length" class="wire-empty">
              No prepared republishes saved locally yet.
            </p>
            <q-card v-for="entry in ledger" :key="entry.id" flat bordered class="wire-card wire-ledger-card">
              <q-card-section>
                <div class="wire-feed-card__head">
                  <span class="wire-ledger-card__title">{{ entry.title }}</span>
                  <q-chip
                    dense
                    square
                    :color="entry.status === WIRE_STATUSES.QUEUED ? 'green-2' : 'amber-2'"
                    :text-color="entry.status === WIRE_STATUSES.QUEUED ? 'green-9' : 'brown-9'"
                  >
                    {{ statusLabel(entry.status) }}
                  </q-chip>
                </div>
                <p class="wire-feed-card__meta">
                  From
                  <a :href="entry.source.url" target="_blank" rel="noopener noreferrer">@{{ entry.source.author }}/{{ entry.source.permlink }}</a>
                  · {{ entry.metadata.original.license }} · {{ formatDate(entry.updatedAt) }}
                </p>
                <p class="wire-feed-card__meta">
                  Hash: <code>{{ entry.metadata.contentHash }}</code>
                </p>
                <div class="wire-actions">
                  <q-btn
                    flat
                    dense
                    no-caps
                    color="negative"
                    icon="delete_outline"
                    label="Remove"
                    @click="removeLedgerEntry(entry)"
                  />
                </div>
              </q-card-section>
            </q-card>
          </section>
        </aside>
      </div>
    </div>
  </q-page>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { formatDate } from 'src/i18n'
import { browserStorage } from 'src/utils/storage'
import { fetchPostContent, fetchRankedPosts } from 'src/services/chain/chainData'
import { createPostPermlink } from 'src/services/publish'
import { normalizeTags } from 'src/services/drafts'
import {
  LICENSE_OPTIONS,
  WIRE_FEED_TAG,
  WIRE_STATUSES,
  WIRE_TAG,
  buildLocalWireEntry,
  buildRepublishQueueAction,
  buildSyndicationBody,
  buildSyndicationMetadata,
  compareSourceRevision,
  defaultLicenseUrl,
  extractSourceFromUrl,
  normalizeSourceTitle,
  normalizeWireAccount,
  readWireLedger,
  removeWireLedgerEntry,
  sourceUrlFor,
  summarizeWirePosts,
  upsertWireLedgerEntry,
  writeWireLedger
} from 'src/services/publishing/wire'

export default {
  name: 'WirePage',
  props: {
    sourceFetcher: {
      type: Function,
      default: null
    },
    feedFetcher: {
      type: Function,
      default: null
    }
  },
  data () {
    return {
      sourceInput: '',
      sourceTitle: '',
      sourceBody: '',
      sourcePublishedAt: '',
      sourceState: '',
      sourceError: '',
      fetchingSource: false,
      licenseChoice: 'All rights reserved',
      customLicense: '',
      licenseUrlInput: '',
      note: '',
      title: '',
      tagsInput: WIRE_TAG,
      community: '',
      previewNow: new Date().toISOString(),
      prepared: null,
      preparing: false,
      addingToQueue: false,
      actionNotice: '',
      actionError: '',
      ledger: [],
      ledgerError: '',
      feedPosts: [],
      feedLoading: false,
      feedError: '',
      sourceChecks: {},
      WIRE_STATUSES
    }
  },
  computed: {
    licenseOptions () {
      return LICENSE_OPTIONS
    },
    account () {
      const store = this.$hiveStore
      return normalizeWireAccount(store && store.user && store.user.username)
    },
    sourceRef () {
      const parsed = extractSourceFromUrl(this.sourceInput)
      if (!parsed) return null
      return {
        author: parsed.author,
        permlink: parsed.permlink,
        url: sourceUrlFor(parsed.author, parsed.permlink)
      }
    },
    selectedLicense () {
      return this.licenseChoice === 'custom' ? this.customLicense.trim() : this.licenseChoice
    },
    effectiveLicenseUrl () {
      return this.licenseUrlInput.trim() || defaultLicenseUrl(this.selectedLicense)
    },
    tagsList () {
      const raw = String(this.tagsInput || '')
        .split(/[,\s]+/)
        .map(tag => tag.trim().replace(/^#/, ''))
        .filter(Boolean)
      const normalized = normalizeTags(raw)
      return normalized.length ? normalized : [WIRE_TAG]
    },
    republishTitle () {
      return this.title.trim() || (this.metadataPreview && this.metadataPreview.original.title) || this.sourceTitle.trim()
    },
    metadataBuild () {
      if (!this.sourceRef || !this.sourceBody.trim()) return { metadata: null, error: '' }
      if (!this.selectedLicense) return { metadata: null, error: 'Choose or enter a license for the republished work.' }
      try {
        const metadata = buildSyndicationMetadata({
          source: this.sourceRef,
          sourceTitle: this.sourceTitle,
          sourceBody: this.sourceBody,
          license: this.selectedLicense,
          licenseUrl: this.licenseUrlInput,
          note: this.note,
          publishedAt: this.sourcePublishedAt,
          now: this.previewNow
        })
        return { metadata, error: '' }
      } catch (error) {
        return { metadata: null, error: error && error.message ? error.message : 'Could not build provenance metadata.' }
      }
    },
    metadataPreview () {
      return this.metadataBuild.metadata
    },
    metadataJsonText () {
      if (!this.metadataPreview) return ''
      return JSON.stringify({
        app: 'banksia.io',
        format: 'markdown',
        tags: this.tagsList,
        banksia: { syndication: this.metadataPreview }
      }, null, 2)
    },
    markdownBodyPreview () {
      if (!this.metadataPreview) return ''
      try {
        return buildSyndicationBody({ metadata: this.metadataPreview, sourceBody: this.sourceBody })
      } catch {
        return ''
      }
    },
    canPrepare () {
      return Boolean(this.metadataPreview && !this.metadataBuild.error)
    },
    draftSignature () {
      return JSON.stringify({
        sourceKey: this.sourceRef ? this.sourceRef.author + '/' + this.sourceRef.permlink : '',
        sourceTitle: this.sourceTitle,
        sourceBody: this.sourceBody,
        sourcePublishedAt: this.sourcePublishedAt,
        license: this.selectedLicense,
        licenseUrl: this.licenseUrlInput,
        note: this.note,
        title: this.title,
        tags: this.tagsInput,
        community: this.community
      })
    },
    successfulSourceChecks () {
      const map = {}
      for (const [key, check] of Object.entries(this.sourceChecks)) {
        if (check && check.state === 'ok' && typeof check.body === 'string') {
          map[key] = { body: check.body, title: check.title || '' }
        }
      }
      return map
    },
    feedSummaries () {
      return summarizeWirePosts(this.feedPosts, { currentSources: this.successfulSourceChecks })
    }
  },
  watch: {
    draftSignature (next) {
      if (this.prepared && this.prepared.signature !== next) {
        this.prepared = null
        this.actionNotice = ''
        this.actionError = ''
      }
    }
  },
  created () {
    this.updateMeta()
    this.ledger = readWireLedger(browserStorage())
    this.loadFeed()
  },
  methods: {
    updateMeta () {
      if (typeof window === 'undefined') return
      setPageMeta({
        title: 'Banksia Wire — Republish with provenance',
        description: 'Republish Hive posts with a visible credit banner, license and verifiable content hash. Review and queue explicitly; nothing broadcasts automatically.',
        url: '/wire',
        baseUrl: window.location.origin
      })
    },
    formatDate (value) {
      if (!value) return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return String(value)
      return formatDate(date, { year: 'numeric', month: 'short', day: 'numeric' })
    },
    statusLabel (status) {
      if (status === WIRE_STATUSES.QUEUED) return 'In review queue'
      if (status === WIRE_STATUSES.PUBLISHED) return 'Published'
      return 'Prepared'
    },
    async loadSource () {
      this.sourceError = ''
      this.sourceState = ''
      const parsed = extractSourceFromUrl(this.sourceInput)
      if (!parsed) {
        this.sourceError = 'Enter a Hive post URL or @author/permlink, or paste the source title and body below.'
        return
      }
      this.fetchingSource = true
      try {
        const fetcher = this.sourceFetcher || fetchPostContent
        const result = await fetcher(parsed.author, parsed.permlink, { force: true })
        const post = result && result.post ? result.post : result
        if (!post || typeof post.body !== 'string' || !post.body.trim()) {
          this.sourceState = 'fetch-empty'
          this.sourceError = 'The public API returned no body for this post. Paste the source title and body below to continue.'
          return
        }
        this.sourceTitle = String(post.title || '').trim() || (parsed.author + '/' + parsed.permlink)
        this.sourceBody = post.body
        this.sourcePublishedAt = post.created || post.created_at || ''
        if (!this.title.trim()) this.title = this.sourceTitle
        this.previewNow = new Date().toISOString()
        this.sourceState = 'fetched'
      } catch (error) {
        this.sourceState = 'fetch-failed'
        this.sourceError = 'Could not fetch the source post (' + (error && error.message ? error.message : 'network error') + '). Paste the source title and body below to continue.'
      } finally {
        this.fetchingSource = false
      }
    },
    async copyText (value, label) {
      this.actionError = ''
      if (!value) return
      try {
        await navigator.clipboard.writeText(value)
        this.actionNotice = label + ' copied.'
      } catch {
        this.actionError = 'Could not copy to the clipboard. Select the text manually.'
      }
    },
    copyMetadata () {
      return this.copyText(this.metadataJsonText, 'Metadata JSON')
    },
    copyMarkdown () {
      return this.copyText(this.markdownBodyPreview, 'Markdown body')
    },
    prepareRepublish () {
      this.actionError = ''
      this.actionNotice = ''
      if (!this.sourceRef) {
        this.actionError = 'Enter a valid source URL or @author/permlink.'
        return
      }
      if (!this.sourceTitle.trim()) {
        this.actionError = 'Enter the original source title.'
        return
      }
      if (!this.sourceBody.trim()) {
        this.actionError = 'Fetch or paste the source Markdown body.'
        return
      }
      this.preparing = true
      try {
        const now = Date.now()
        this.previewNow = new Date(now).toISOString()
        const metadata = buildSyndicationMetadata({
          source: this.sourceRef,
          sourceTitle: this.sourceTitle,
          sourceBody: this.sourceBody,
          license: this.selectedLicense,
          licenseUrl: this.licenseUrlInput,
          note: this.note,
          publishedAt: this.sourcePublishedAt,
          now
        })
        const body = buildSyndicationBody({ metadata, sourceBody: this.sourceBody })
        const republishTitle = normalizeSourceTitle(this.title) || metadata.original.title
        const permlink = createPostPermlink(republishTitle, new Date(now))
        const entry = buildLocalWireEntry({
          account: this.account,
          source: this.sourceRef,
          sourceTitle: this.sourceTitle,
          sourceBody: this.sourceBody,
          metadata,
          title: republishTitle,
          tags: this.tagsList,
          community: this.community,
          body,
          permlink,
          status: WIRE_STATUSES.PREPARED,
          now
        })
        this.prepared = { ...entry, signature: this.draftSignature }
        this.saveLedgerEntry(entry)
        this.actionNotice = 'Prepared for review. Nothing has been queued or published yet.'
      } catch (error) {
        this.prepared = null
        this.actionError = error && error.message ? error.message : 'Could not prepare this republish.'
      } finally {
        this.preparing = false
      }
    },
    clearPrepared () {
      this.prepared = null
      this.actionNotice = ''
      this.actionError = ''
    },
    saveLedgerEntry (entry) {
      const next = upsertWireLedgerEntry(this.ledger, entry)
      this.ledger = next
      const persisted = writeWireLedger(browserStorage(), next, Date.now())
      this.ledgerError = persisted
        ? ''
        : 'Local storage is unavailable; this ledger will not survive a reload.'
    },
    removeLedgerEntry (entry) {
      const next = removeWireLedgerEntry(this.ledger, entry.id)
      this.ledger = next
      if (this.prepared && this.prepared.id === entry.id) this.prepared = null
      const persisted = writeWireLedger(browserStorage(), next, Date.now())
      this.ledgerError = persisted
        ? ''
        : 'Local storage is unavailable; this ledger will not survive a reload.'
    },
    async confirmAddToQueue () {
      if (this.addingToQueue || !this.prepared) return
      if (this.prepared.status === WIRE_STATUSES.QUEUED) return
      const username = this.account
      if (!username) {
        this.actionError = 'Sign in with a Hive account to add this republish to your review queue.'
        return
      }
      this.addingToQueue = true
      this.actionError = ''
      this.actionNotice = ''
      try {
        const queueAction = buildRepublishQueueAction({
          account: username,
          source: this.prepared.source,
          metadata: this.prepared.metadata,
          body: this.prepared.body,
          title: this.prepared.title,
          tags: this.prepared.tags,
          community: this.prepared.community,
          permlink: this.prepared.permlink,
          beneficiaries: []
        })
        await this.$hiveStore.addToQueue(queueAction)
        const now = Date.now()
        const rebuilt = buildLocalWireEntry({
          account: username,
          source: this.prepared.source,
          sourceTitle: this.prepared.sourceTitle,
          sourceBody: this.prepared.sourceBody,
          metadata: this.prepared.metadata,
          title: this.prepared.title,
          tags: this.prepared.tags,
          community: this.prepared.community,
          body: this.prepared.body,
          permlink: this.prepared.permlink,
          status: WIRE_STATUSES.QUEUED,
          now,
          id: this.prepared.id
        })
        const queuedEntry = { ...rebuilt, createdAt: this.prepared.createdAt }
        this.saveLedgerEntry(queuedEntry)
        this.prepared = { ...queuedEntry, signature: this.prepared.signature }
        this.actionNotice = 'Added to your review queue. Open your queue to review and sign; nothing is broadcast automatically.'
      } catch (error) {
        this.actionError = 'Could not add to the queue: ' + (error && error.message ? error.message : 'unknown error')
      } finally {
        this.addingToQueue = false
      }
    },
    async loadFeed () {
      this.feedLoading = true
      this.feedError = ''
      try {
        const fetcher = this.feedFetcher || fetchRankedPosts
        const posts = await fetcher({
          observer: null,
          limit: 20,
          sort: 'created',
          tag: WIRE_FEED_TAG,
          start_author: null,
          start_permlink: null
        })
        if (!Array.isArray(posts)) throw new Error('Unexpected feed response.')
        this.feedPosts = posts
      } catch (error) {
        this.feedError = 'Could not load the public Wire feed (' + (error && error.message ? error.message : 'network error') + '). The local builder still works.'
        this.feedPosts = []
      } finally {
        this.feedLoading = false
      }
    },
    sourceCheck (source) {
      const key = source.author + '/' + source.permlink
      return this.sourceChecks[key] || { state: '', updated: null, errors: [] }
    },
    async checkSource (summary) {
      const key = summary.source.author + '/' + summary.source.permlink
      if (this.sourceCheck(summary.source).state === 'loading') return
      this.sourceChecks = {
        ...this.sourceChecks,
        [key]: { state: 'loading', updated: null, body: null, title: '', errors: [] }
      }
      try {
        const fetcher = this.sourceFetcher || fetchPostContent
        const result = await fetcher(summary.source.author, summary.source.permlink, { force: true })
        const post = result && result.post ? result.post : result
        if (!post || typeof post.body !== 'string' || !post.body.trim()) {
          throw new Error('The public API returned no body for this post.')
        }
        const comparison = compareSourceRevision({
          metadata: summary.metadata,
          currentSourceBody: post.body,
          currentTitle: post.title || summary.original.title,
          previousSourceBody: summary.sourceBody
        })
        if (!comparison.checked) throw new Error(comparison.errors[0] || 'The source could not be verified.')
        this.sourceChecks = {
          ...this.sourceChecks,
          [key]: {
            state: 'ok',
            updated: comparison.updated,
            body: post.body,
            title: post.title || '',
            errors: [],
            checkedAt: new Date().toISOString()
          }
        }
      } catch (error) {
        this.sourceChecks = {
          ...this.sourceChecks,
          [key]: {
            state: 'error',
            updated: null,
            body: null,
            title: '',
            errors: [error && error.message ? error.message : 'Source check failed.'],
            checkedAt: new Date().toISOString()
          }
        }
      }
    }
  }
}
</script>

<style scoped>
.wire-page {
  background: var(--banksia-page-bg, var(--q-background));
  color: var(--banksia-text, inherit);
}

.wire-shell {
  max-width: 1180px;
  margin: 0 auto;
  padding: 24px 18px 56px;
}

.wire-head {
  max-width: 760px;
  margin-bottom: 20px;
}

.wire-kicker {
  margin: 0 0 4px;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--banksia-primary, var(--q-primary));
}

.wire-title {
  margin: 0;
  font-size: clamp(1.7rem, 3vw, 2.2rem);
  line-height: 1.15;
  font-weight: 750;
}

.wire-lede {
  margin: 10px 0 0;
  color: var(--c-text-muted);
  line-height: 1.55;
}

.wire-banner {
  margin-bottom: 16px;
}

.wire-banner--info {
  background: color-mix(in srgb, var(--c-info) 10%, transparent);
  color: inherit;
}

.wire-banner--warning {
  background: color-mix(in srgb, var(--c-warning) 14%, transparent);
  color: inherit;
}

.wire-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 22px;
  align-items: start;
}

.wire-builder,
.wire-side {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.wire-section-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 10px;
}

.wire-section-title {
  margin: 0;
  font-size: 1.15rem;
  line-height: 1.3;
  font-weight: 700;
}

.wire-card {
  border-radius: 12px;
  background: var(--banksia-surface, var(--q-card));
  color: inherit;
}

.wire-card + .wire-card {
  margin-top: 12px;
}

.wire-card-title {
  margin: 0 0 8px;
  font-size: 0.98rem;
  font-weight: 700;
}

.wire-hint {
  margin: 6px 0 10px;
  font-size: 0.84rem;
  line-height: 1.45;
  color: var(--c-text-muted);
}

.wire-ok {
  margin: 8px 0 0;
  font-size: 0.86rem;
  color: var(--c-positive);
}

.wire-error {
  margin: 8px 0 0;
  font-size: 0.86rem;
  color: var(--c-negative);
}

.wire-source-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  flex-wrap: wrap;
}

.wire-source-input {
  flex: 1 1 260px;
}

.wire-textarea {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.84rem;
}

.wire-provenance-preview {
  border-left: 3px solid var(--banksia-primary, var(--q-primary));
  padding: 10px 12px;
  border-radius: 0 8px 8px 0;
  background: color-mix(in srgb, var(--c-primary) 8%, transparent);
}

.wire-provenance-preview p {
  margin: 0 0 5px;
  font-size: 0.86rem;
  line-height: 1.45;
}

.wire-provenance-preview p:last-child {
  margin-bottom: 0;
}

.wire-provenance-preview a {
  color: var(--banksia-primary, var(--q-primary));
  text-decoration: underline;
}

.wire-code {
  margin: 6px 0 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--c-code-bg, var(--c-surface-2));
  font-size: 0.76rem;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 320px;
  overflow: auto;
}

.wire-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.wire-review-head,
.wire-feed-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.wire-review-card {
  border-color: var(--banksia-primary, var(--q-primary));
}

.wire-review-list {
  display: grid;
  grid-template-columns: minmax(90px, 0.35fr) minmax(0, 1fr);
  gap: 6px 12px;
  margin: 10px 0 0;
  font-size: 0.86rem;
  line-height: 1.45;
}

.wire-review-list dt {
  font-weight: 650;
  color: var(--c-text-muted);
}

.wire-review-list dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.wire-details {
  margin-top: 10px;
  font-size: 0.86rem;
}

.wire-details summary {
  cursor: pointer;
  color: var(--banksia-primary, var(--q-primary));
  font-weight: 600;
}

.wire-feed-card__title,
.wire-ledger-card__title {
  font-weight: 700;
  line-height: 1.35;
  color: inherit;
  text-decoration: none;
  overflow-wrap: anywhere;
}

.wire-feed-card__title:hover {
  text-decoration: underline;
}

.wire-feed-card__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 8px 0 4px;
}

.wire-chip {
  max-width: 100%;
}

.wire-feed-card__meta,
.wire-feed-card__note {
  margin: 5px 0 0;
  font-size: 0.83rem;
  line-height: 1.45;
  color: var(--c-text-muted);
}

.wire-feed-card__meta a {
  color: var(--banksia-primary, var(--q-primary));
  text-decoration: underline;
}

.wire-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 0.73rem;
  font-weight: 650;
  white-space: nowrap;
}

.wire-badge--warning {
  background: color-mix(in srgb, var(--c-warning) 18%, transparent);
  color: var(--c-warning);
}

.wire-badge--ok {
  background: color-mix(in srgb, var(--c-positive) 16%, transparent);
  color: var(--c-positive);
}

.wire-diff {
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--c-overlay-weak);
}

.wire-diff__summary {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.45;
}

.wire-diff__list {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.wire-diff__row code {
  display: block;
  padding: 2px 5px;
  border-radius: 4px;
  font-size: 0.75rem;
  line-height: 1.4;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.wire-diff__row--add code {
  background: color-mix(in srgb, var(--c-positive) 14%, transparent);
  color: var(--c-positive);
}

.wire-diff__row--remove code {
  background: color-mix(in srgb, var(--c-negative) 12%, transparent);
  color: var(--c-negative);
}

.wire-empty {
  margin: 0;
  padding: 14px;
  border: 1px dashed var(--c-border-subtle);
  border-radius: 10px;
  font-size: 0.86rem;
  line-height: 1.5;
  color: var(--c-text-muted);
}

@media (max-width: 900px) {
  .wire-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 600px) {
  .wire-shell {
    padding: 16px 12px 40px;
  }

  .wire-review-list {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }

  .wire-review-list dt {
    margin-top: 6px;
  }
}
</style>
