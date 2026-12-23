<template>
  <q-page class="mv-page">
    <div class="mv-shell">
      <header class="mv-head">
        <div class="mv-head__copy">
          <p class="mv-eyebrow">Studio</p>
          <h1 class="mv-title">Creator media vault</h1>
          <p class="mv-lede">
            Keep original images, audio, video and PDFs on this device with their credit,
            licence and usage history. Files stay in this browser and are never uploaded or
            published automatically.
          </p>
        </div>
        <div class="mv-head__actions">
          <q-btn
            outline
            no-caps
            color="primary"
            icon="download"
            label="JSON manifest"
            :disable="!items.length"
            @click="downloadManifest('json')"
          />
          <q-btn
            outline
            no-caps
            color="primary"
            icon="download"
            label="CSV manifest"
            :disable="!items.length"
            @click="downloadManifest('csv')"
          />
        </div>
      </header>

      <div v-if="loadError" class="mv-banner mv-banner--error" role="alert">
        <div>
          <p class="mv-banner__title">The media vault is unavailable</p>
          <p>{{ loadError }} Originals and rights metadata are not saved.</p>
        </div>
        <q-btn flat no-caps icon="refresh" label="Try again" @click="reload" />
      </div>

      <div class="mv-stack">
        <section class="mv-panel" aria-labelledby="mv-upload-title">
          <div class="mv-section-head">
            <div>
              <h2 id="mv-upload-title">Add originals</h2>
              <p>
                Images, audio, video and PDF originals up to
                {{ formatBytes(limits.maxFileBytes) }} each. Select multiple files to add
                them in one pass.
              </p>
            </div>
          </div>
          <q-file
            v-model="uploadFiles"
            outlined
            dense
            multiple
            clearable
            accept="image/*,audio/*,video/*,application/pdf"
            label="Select media files"
            class="mv-file"
            :disable="uploadBusy || Boolean(loadError)"
            @update:model-value="onFilesPicked"
          />
          <div v-if="uploadBusy || uploadProgress > 0" class="mv-progress">
            <q-linear-progress
              :value="uploadProgress"
              rounded
              size="8px"
              color="primary"
              aria-label="Upload progress"
            />
            <p class="mv-status" role="status">{{ uploadStatus }}</p>
          </div>
          <p v-else-if="uploadStatus" class="mv-status" role="status">{{ uploadStatus }}</p>
          <ul v-if="uploadReports.length" class="mv-report-list" aria-live="polite">
            <li
              v-for="(report, index) in uploadReports"
              :key="report.name + ':' + index"
              class="mv-report"
              :class="'mv-report--' + report.status"
            >
              <strong>{{ report.name }}</strong>
              <span>{{ report.message }}</span>
            </li>
          </ul>
        </section>

        <div class="mv-layout">
          <div class="mv-column">
            <section class="mv-panel" aria-labelledby="mv-library-title">
              <div class="mv-section-head">
                <div>
                  <h2 id="mv-library-title">Vault originals</h2>
                  <p>
                    {{ items.length }} of {{ limits.maxRecords }} items ·
                    {{ formatBytes(totalBytes) }} of {{ formatBytes(limits.maxTotalBytes) }} used.
                  </p>
                </div>
              </div>

              <p v-if="loading" class="mv-status" role="status">Opening the vault…</p>
              <p v-else-if="loadError" class="mv-status">The vault could not be loaded.</p>
              <div v-else-if="!items.length" class="mv-empty">
                <q-icon name="perm_media" size="34px" aria-hidden="true" />
                <p>No originals yet. Add your first file above to start a rights record.</p>
              </div>
              <div v-else class="mv-grid">
                <button
                  v-for="item in items"
                  :key="item.id"
                  type="button"
                  class="mv-card"
                  :class="{
                    'mv-card--active': selectedId === item.id,
                    'mv-card--damaged': item.status === 'broken' || item.status === 'unsupported'
                  }"
                  :aria-pressed="selectedId === item.id"
                  @click="selectMedia(item.id)"
                >
                  <span class="mv-card__top">
                    <span class="mv-card__icon">
                      <q-icon :name="iconForMime(item.mime)" size="20px" aria-hidden="true" />
                    </span>
                    <span class="mv-card__name">{{ item.filename }}</span>
                  </span>
                  <span class="mv-card__meta">
                    {{ formatBytes(item.size) }} · {{ item.license || 'No license' }}
                  </span>
                  <span class="mv-card__hash">
                    <span>SHA-256</span> <code>{{ shortHash(item.sha256) }}</code>
                  </span>
                  <span class="mv-card__footer">
                    <span
                      v-if="item.status === 'unsupported' || item.status === 'broken'"
                      class="mv-pill mv-pill--error"
                    >
                      {{ item.status === 'unsupported' ? 'Unsupported version' : 'Damaged record' }}
                    </span>
                    <span v-else class="mv-pill" :class="{ 'mv-pill--warn': !item.alt || !item.credit || !item.license }">
                      {{ !item.alt ? 'Needs alt text' : (!item.credit || !item.license ? 'Needs rights' : 'Rights complete') }}
                    </span>
                    <span class="mv-card__usages">
                      {{ item.usages.length }} usage{{ item.usages.length === 1 ? '' : 's' }}
                    </span>
                  </span>
                </button>
              </div>
            </section>

            <section class="mv-panel" aria-labelledby="mv-audit-title">
              <div class="mv-section-head">
                <div>
                  <h2 id="mv-audit-title">Rights and health audit</h2>
                  <p>
                    {{ audit.checked }} item{{ audit.checked === 1 ? '' : 's' }} checked ·
                    {{ audit.issues.length }} issue{{ audit.issues.length === 1 ? '' : 's' }}.
                  </p>
                </div>
              </div>
              <div class="mv-filters" role="group" aria-label="Filter audit issues">
                <button
                  v-for="filter in auditFilterOptions"
                  :key="filter.value"
                  type="button"
                  class="mv-filter"
                  :class="{ 'mv-filter--active': auditFilter === filter.value }"
                  :aria-pressed="auditFilter === filter.value"
                  @click="auditFilter = filter.value"
                >
                  {{ filter.label }}
                  <span class="mv-filter__count">{{ filter.count }}</span>
                </button>
              </div>
              <p v-if="!audit.issues.length" class="mv-status">No rights or health issues found.</p>
              <p v-else-if="!filteredIssues.length" class="mv-status">
                No issues match this filter.
              </p>
              <ul v-else class="mv-issue-list">
                <li
                  v-for="(issue, index) in filteredIssues"
                  :key="issue.code + ':' + (issue.mediaId || 'record') + ':' + index"
                >
                  <button
                    v-if="issue.mediaId"
                    type="button"
                    class="mv-issue"
                    @click="selectMedia(issue.mediaId)"
                  >
                    <span class="mv-issue__code">{{ issueLabel(issue.code) }}</span>
                    <span class="mv-issue__name">{{ issue.filename || issue.mediaId }}</span>
                    <span class="mv-issue__message">{{ issue.message }}</span>
                  </button>
                  <div v-else class="mv-issue mv-issue--static">
                    <span class="mv-issue__code">{{ issueLabel(issue.code) }}</span>
                    <span class="mv-issue__name">{{ issue.filename || 'Unknown item' }}</span>
                    <span class="mv-issue__message">{{ issue.message }}</span>
                  </div>
                </li>
              </ul>
            </section>
          </div>

          <aside class="mv-panel mv-detail" aria-labelledby="mv-detail-title">
            <h2 id="mv-detail-title" class="mv-detail__title">Media detail</h2>
            <p v-if="detailLoading" class="mv-status" role="status">Loading the original…</p>
            <p v-else-if="!selected" class="mv-status">
              Select a vault card to review rights, usage and snippets.
            </p>
            <template v-else>
              <div class="mv-detail__head">
                <h3 class="mv-detail__name">{{ selected.filename }}</h3>
                <p class="mv-detail__meta">
                  {{ selected.mime }} · {{ formatBytes(selected.size) }}<template v-if="selected.width && selected.height"> · {{ selected.width }}×{{ selected.height }}</template>
                </p>
                <p class="mv-detail__hash">
                  <span>SHA-256</span>
                  <code>{{ selected.sha256 || 'Missing' }}</code>
                </p>
              </div>

              <p v-if="detailError" class="mv-error" role="alert">{{ detailError }}</p>

              <div v-if="isUnsupportedRecord" class="mv-error mv-detail__status" role="alert">
                <strong>Unsupported media record (version {{ selected.version }}).</strong>
                <p>
                  This record was preserved read-only so no data is lost. This version of the app
                  cannot edit or repair it. Delete it only if you no longer need the original.
                </p>
                <ul v-if="selectedProblems.length" class="mv-problem-list">
                  <li v-for="(problem, index) in selectedProblems" :key="index">{{ problem }}</li>
                </ul>
              </div>

              <div v-else-if="isBrokenRecord" class="mv-warning mv-detail__status" role="alert">
                <strong>Damaged media record.</strong>
                <p>
                  Some stored metadata is incomplete or invalid. The raw record is preserved and
                  nothing was discarded. Repair the rights fields below, or re-import the original
                  file to restore its identity.
                </p>
                <ul v-if="selectedProblems.length" class="mv-problem-list">
                  <li v-for="(problem, index) in selectedProblems" :key="index">{{ problem }}</li>
                </ul>
                <div class="mv-repair">
                  <q-file
                    v-model="reimportFile"
                    dense
                    outlined
                    label="Re-import original file"
                    :disable="repairBusy || saveBusy"
                  />
                  <q-btn
                    unelevated
                    no-caps
                    color="primary"
                    icon="upload"
                    label="Re-import & repair"
                    :loading="repairBusy"
                    :disable="!reimportFile || repairBusy || saveBusy"
                    @click="reimportSelected"
                  />
                </div>
              </div>

              <div v-if="previewUrl" class="mv-preview">
                <img
                  v-if="previewKind === 'image'"
                  :src="previewUrl"
                  :alt="selected.alt || selected.filename"
                  class="mv-preview__media"
                >
                <audio
                  v-else-if="previewKind === 'audio'"
                  :src="previewUrl"
                  controls
                  class="mv-preview__audio"
                ></audio>
                <video
                  v-else-if="previewKind === 'video'"
                  :src="previewUrl"
                  controls
                  class="mv-preview__media"
                ></video>
              </div>

              <div class="mv-detail__row">
                <q-btn
                  flat
                  dense
                  no-caps
                  icon="download"
                  label="Download original"
                  :disable="!detail || !detail.blob"
                  @click="downloadOriginal"
                />
              </div>

              <section v-if="!isUnsupportedRecord" class="mv-subsection" aria-labelledby="mv-meta-title">
                <h3 id="mv-meta-title">Rights metadata</h3>
                <form class="mv-form" @submit.prevent="saveMetadata">
                  <q-input
                    v-model="edit.alt"
                    outlined
                    dense
                    label="Alt text"
                    :error="!edit.alt.trim()"
                    :disable="saveBusy"
                    aria-describedby="mv-alt-warning"
                  />
                  <p
                    v-if="!edit.alt.trim()"
                    id="mv-alt-warning"
                    class="mv-warning"
                    role="status"
                  >
                    Alt text is required for accessibility. This item stays flagged in the
                    health audit until it is added.
                  </p>
                  <q-input
                    v-model="edit.credit"
                    outlined
                    dense
                    label="Credit"
                    placeholder="Creator or source to credit"
                    :disable="saveBusy"
                  />
                  <q-select
                    v-model="licenseChoice"
                    outlined
                    dense
                    emit-value
                    map-options
                    label="License"
                    :options="licenseOptions"
                    :disable="saveBusy"
                    @update:model-value="onLicenseChoice"
                  />
                  <q-input
                    v-if="licenseChoice === '__custom__'"
                    v-model="customLicense"
                    outlined
                    dense
                    label="Custom license"
                    placeholder="Example: CC BY 4.0 with attribution"
                    :disable="saveBusy"
                    @update:model-value="onCustomLicenseInput"
                  />
                  <q-input
                    v-model="edit.licenseUrl"
                    outlined
                    dense
                    label="License URL"
                    placeholder="https://…"
                    :disable="saveBusy"
                  />
                  <q-input
                    v-model="edit.sourceUrl"
                    outlined
                    dense
                    label="Source URL"
                    placeholder="https://…"
                    hint="Optional link to where this original came from."
                    :disable="saveBusy"
                  />
                  <q-input
                    v-model="edit.tags"
                    outlined
                    dense
                    label="Tags"
                    placeholder="cover, behind-the-scenes"
                    hint="Separate tags with commas."
                    :disable="saveBusy"
                  />
                  <q-input
                    v-model="edit.notes"
                    outlined
                    dense
                    autogrow
                    type="textarea"
                    label="Notes"
                    placeholder="Usage limits, attribution wording or other rights notes"
                    :disable="saveBusy"
                  />
                  <div class="mv-form__actions">
                    <q-btn
                      unelevated
                      no-caps
                      color="primary"
                      type="submit"
                      :label="isBrokenRecord ? 'Repair metadata' : 'Save metadata'"
                      :loading="saveBusy"
                      :disable="saveBusy || repairBusy"
                    />
                    <q-btn
                      flat
                      no-caps
                      label="Reset"
                      :disable="saveBusy"
                      @click="resetEdit"
                    />
                  </div>
                  <p v-if="saveError" class="mv-error" role="alert">{{ saveError }}</p>
                  <p v-if="saveNotice" class="mv-success" role="status">{{ saveNotice }}</p>
                </form>
              </section>

              <section v-if="!isReadOnlyRecord" class="mv-subsection" aria-labelledby="mv-usage-title">
                <h3 id="mv-usage-title">Usage</h3>
                <p v-if="!selected.usages.length" class="mv-status">No usage recorded yet.</p>
                <ul v-else class="mv-usage-list">
                  <li
                    v-for="(usage, index) in selected.usages"
                    :key="usage.addedAt + ':' + index"
                    class="mv-usage"
                  >
                    <div class="mv-usage__body">
                      <a
                        v-if="usage.url"
                        :href="usage.url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="mv-usage__url"
                      >{{ usage.url }}</a>
                      <p v-if="usage.note" class="mv-usage__note">{{ usage.note }}</p>
                      <p class="mv-usage__date">{{ formatDate(usage.addedAt) }}</p>
                    </div>
                    <q-btn
                      flat
                      dense
                      round
                      icon="close"
                      :aria-label="'Remove usage ' + (index + 1)"
                      :disable="usageBusy"
                      @click="removeUsageEntry(index)"
                    />
                  </li>
                </ul>
                <form class="mv-form mv-form--compact" @submit.prevent="addUsageEntry">
                  <q-input
                    v-model="usageForm.url"
                    outlined
                    dense
                    label="Usage URL"
                    placeholder="https://…"
                    :disable="usageBusy"
                  />
                  <q-input
                    v-model="usageForm.note"
                    outlined
                    dense
                    label="Usage note"
                    placeholder="Where was this used?"
                    :disable="usageBusy"
                  />
                  <q-btn
                    unelevated
                    no-caps
                    color="primary"
                    type="submit"
                    icon="add"
                    label="Add usage"
                    :loading="usageBusy"
                    :disable="usageBusy"
                  />
                </form>
                <p v-if="usageError" class="mv-error" role="alert">{{ usageError }}</p>
                <p v-if="usageNotice" class="mv-success" role="status">{{ usageNotice }}</p>
              </section>

              <section v-if="!isReadOnlyRecord" class="mv-subsection" aria-labelledby="mv-snippet-title">
                <h3 id="mv-snippet-title">Markdown snippet</h3>
                <pre class="mv-snippet">{{ snippet ? snippet.markdown : '' }}</pre>
                <div class="mv-form__actions">
                  <q-btn
                    unelevated
                    no-caps
                    color="primary"
                    icon="content_copy"
                    label="Copy Markdown"
                    @click="copyMarkdown"
                  />
                </div>
                <p v-if="copyNotice" class="mv-status" role="status">{{ copyNotice }}</p>
              </section>

              <div class="mv-danger">
                <p>Deleting removes the local original and its rights metadata. This cannot be undone.</p>
                <q-btn
                  outline
                  no-caps
                  color="negative"
                  icon="delete_forever"
                  label="Delete original"
                  :loading="deleteBusy"
                  :disable="deleteBusy"
                  @click="confirmDelete"
                />
              </div>
            </template>
          </aside>
        </div>
      </div>
    </div>
  </q-page>
</template>

<script>
import { BRAND } from 'src/config/brand'
import { setPageMeta } from 'src/utils/pageMeta'
import { downloadBlob } from 'src/services/shareCard'
import {
  MEDIA_LICENSE_PRESETS,
  MEDIA_LIMITS,
  MediaVaultError,
  addMedia,
  addUsage,
  copySnippet,
  deleteMedia,
  exportRightsManifest,
  formatMediaBytes,
  getMedia,
  listMedia,
  mediaErrorMessage,
  mediaHealthAudit,
  removeUsage,
  repairStoredMediaMetadata,
  updateMediaMetadata
} from 'src/services/media/mediaVault'

const ISSUE_LABELS = {
  'missing-alt': 'Missing alt',
  'missing-credit': 'Missing credit',
  'missing-license': 'Missing license',
  'duplicate-hash': 'Duplicate hash',
  oversized: 'Oversized',
  'missing-usages': 'No usage',
  'broken-metadata': 'Broken metadata'
}

function emptyEditForm () {
  return {
    alt: '',
    credit: '',
    license: '',
    licenseUrl: '',
    sourceUrl: '',
    tags: '',
    notes: ''
  }
}

export default {
  name: 'MediaVaultPage',
  data () {
    return {
      items: [],
      loading: false,
      loadError: '',
      uploadFiles: null,
      uploadBusy: false,
      uploadProgress: 0,
      uploadStatus: '',
      uploadReports: [],
      selectedId: '',
      detail: null,
      detailLoading: false,
      detailError: '',
      previewUrl: '',
      previewKind: '',
      edit: emptyEditForm(),
      licenseChoice: '',
      customLicense: '',
      saveBusy: false,
      repairBusy: false,
      reimportFile: null,
      saveError: '',
      saveNotice: '',
      usageForm: { url: '', note: '' },
      usageBusy: false,
      usageError: '',
      usageNotice: '',
      deleteBusy: false,
      copyNotice: '',
      auditFilter: 'all',
      limits: MEDIA_LIMITS
    }
  },
  computed: {
    selected () {
      return this.items.find(item => item.id === this.selectedId) || null
    },
    selectedStatus () {
      const detail = this.detail && this.detail.id === this.selectedId ? this.detail : null
      return (detail && detail.status) || (this.selected && this.selected.status) || 'valid'
    },
    selectedProblems () {
      const source = this.detail && this.detail.id === this.selectedId ? this.detail : this.selected
      return source && Array.isArray(source.problems) ? source.problems : []
    },
    isBrokenRecord () {
      return this.selectedStatus === 'broken'
    },
    isUnsupportedRecord () {
      return this.selectedStatus === 'unsupported'
    },
    isReadOnlyRecord () {
      return this.selectedStatus !== 'valid'
    },
    totalBytes () {
      return this.items.reduce((sum, item) => sum + item.size, 0)
    },
    licenseOptions () {
      return [
        ...MEDIA_LICENSE_PRESETS.map(preset => ({ label: preset.label, value: preset.value })),
        { label: 'Custom license…', value: '__custom__' }
      ]
    },
    snippet () {
      return this.selected ? copySnippet(this.selected) : null
    },
    audit () {
      return mediaHealthAudit(this.items, { limits: this.limits })
    },
    auditFilterOptions () {
      const counts = this.audit.counts
      return [
        { value: 'all', label: 'All', count: counts.issues },
        { value: 'missing-alt', label: 'Missing alt', count: counts.missingAlt },
        { value: 'missing-credit', label: 'Missing credit', count: counts.missingCredit },
        { value: 'missing-license', label: 'Missing license', count: counts.missingLicense },
        { value: 'duplicate-hash', label: 'Duplicate hash', count: counts.duplicateHash },
        { value: 'oversized', label: 'Oversized', count: counts.oversized },
        { value: 'missing-usages', label: 'No usage', count: counts.missingUsages },
        { value: 'broken-metadata', label: 'Broken metadata', count: counts.brokenMetadata }
      ]
    },
    filteredIssues () {
      if (this.auditFilter === 'all') return this.audit.issues
      return this.audit.issues.filter(issue => issue.code === this.auditFilter)
    }
  },
  created () {
    setPageMeta({
      title: 'Creator media vault',
      description: 'Keep original media and rights metadata locally, audit attribution and export a metadata-only rights manifest.',
      url: '/studio/media',
      baseUrl: BRAND.url
    })
  },
  mounted () {
    this.loadMedia()
  },
  beforeUnmount () {
    this.releasePreview()
  },
  methods: {
    formatBytes (bytes) {
      return formatMediaBytes(bytes)
    },
    formatDate (value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number <= 0) return ''
      try {
        return new Date(number).toISOString().slice(0, 10)
      } catch {
        return ''
      }
    },
    shortHash (hash) {
      const text = String(hash || '')
      if (!text) return 'No hash'
      return text.slice(0, 12) + (text.length > 12 ? '…' : '')
    },
    issueLabel (code) {
      return ISSUE_LABELS[code] || code
    },
    iconForMime (mime) {
      const type = String(mime || '')
      if (type.startsWith('image/')) return 'image'
      if (type.startsWith('audio/')) return 'audiotrack'
      if (type.startsWith('video/')) return 'video_library'
      if (type === 'application/pdf') return 'picture_as_pdf'
      return 'insert_drive_file'
    },
    async reload () {
      return this.loadMedia()
    },
    async loadMedia (options = {}) {
      const opts = options && typeof options === 'object' ? options : {}
      const wantedId = typeof opts.selectId === 'string' ? opts.selectId : this.selectedId
      this.loading = true
      this.loadError = ''
      try {
        const items = await listMedia()
        this.items = items
        const target = items.find(item => item.id === wantedId) || items[0] || null
        if (!target) {
          this.clearSelection()
          return
        }
        if (this.selectedId === target.id && this.detail && this.detail.id === target.id) {
          this.detail = { ...this.detail, ...target, blob: this.detail.blob }
          this.setEditFromRecord(target)
        } else {
          await this.selectMedia(target.id)
        }
      } catch (error) {
        this.items = []
        this.clearSelection()
        this.loadError = mediaErrorMessage(error)
      } finally {
        this.loading = false
      }
    },
    async selectMedia (id) {
      const mediaId = typeof id === 'string' ? id : ''
      if (!mediaId) return
      this.selectedId = mediaId
      this.detail = null
      this.detailError = ''
      this.reimportFile = null
      this.detailLoading = true
      this.releasePreview()
      this.usageForm = { url: '', note: '' }
      this.usageError = ''
      this.usageNotice = ''
      this.copyNotice = ''
      try {
        const loaded = await getMedia(mediaId)
        if (this.selectedId !== mediaId) return
        if (!loaded) {
          this.detail = null
          this.detailError = 'That media item is no longer in the vault.'
          return
        }
        this.detail = loaded
        this.setEditFromRecord(loaded)
        this.buildPreview(loaded)
      } catch (error) {
        if (this.selectedId === mediaId) {
          this.detail = null
          this.detailError = mediaErrorMessage(error)
        }
      } finally {
        if (this.selectedId === mediaId) this.detailLoading = false
      }
    },
    clearSelection () {
      this.releasePreview()
      this.selectedId = ''
      this.detail = null
      this.detailError = ''
      this.detailLoading = false
      this.setEditFromRecord(null)
      this.licenseChoice = ''
      this.customLicense = ''
      this.usageForm = { url: '', note: '' }
      this.usageError = ''
      this.usageNotice = ''
      this.saveError = ''
      this.saveNotice = ''
      this.copyNotice = ''
      this.reimportFile = null
    },
    releasePreview () {
      if (this.previewUrl) {
        try { URL.revokeObjectURL(this.previewUrl) } catch { /* already revoked */ }
      }
      this.previewUrl = ''
      this.previewKind = ''
    },
    buildPreview (loaded) {
      if (!loaded || !loaded.blob) return
      if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return
      const mime = String(loaded.mime || '')
      if (!/^(?:image|audio|video)\//.test(mime)) return
      try {
        this.previewUrl = URL.createObjectURL(loaded.blob)
        this.previewKind = mime.split('/')[0]
      } catch {
        this.previewUrl = ''
        this.previewKind = ''
      }
    },
    setEditFromRecord (record) {
      const source = record && typeof record === 'object' ? record : {}
      const preset = MEDIA_LICENSE_PRESETS.find(item => item.value === source.license)
      this.licenseChoice = !source.license ? '' : (preset ? preset.value : '__custom__')
      this.customLicense = preset ? '' : (source.license || '')
      this.edit = {
        alt: source.alt || '',
        credit: source.credit || '',
        license: source.license || '',
        licenseUrl: source.licenseUrl || '',
        sourceUrl: source.sourceUrl || '',
        tags: Array.isArray(source.tags) ? source.tags.join(', ') : '',
        notes: source.notes || ''
      }
      this.saveError = ''
      this.saveNotice = ''
    },
    resetEdit () {
      if (!this.selected) return
      this.setEditFromRecord(this.selected)
      this.saveNotice = 'Restored the saved metadata.'
    },
    applyUpdatedRecord (meta) {
      const index = this.items.findIndex(item => item.id === meta.id)
      if (index === -1) this.items.unshift(meta)
      else this.items.splice(index, 1, meta)
      if (this.detail && this.detail.id === meta.id) {
        this.detail = { ...meta, blob: this.detail.blob || null }
      }
    },
    onLicenseChoice (value) {
      const choice = typeof value === 'string' ? value : ''
      this.licenseChoice = choice
      const preset = MEDIA_LICENSE_PRESETS.find(item => item.value === choice)
      if (preset) {
        this.customLicense = ''
        this.edit.license = preset.value
        this.edit.licenseUrl = preset.url
        return
      }
      if (choice === '__custom__') {
        this.customLicense = ''
        this.edit.license = ''
        this.edit.licenseUrl = ''
        return
      }
      this.customLicense = ''
      this.edit.license = ''
      this.edit.licenseUrl = ''
    },
    onCustomLicenseInput (value) {
      this.customLicense = typeof value === 'string' ? value : ''
      this.edit.license = this.customLicense
    },
    editPatch () {
      return {
        alt: this.edit.alt,
        credit: this.edit.credit,
        license: this.licenseChoice === '__custom__'
          ? this.customLicense
          : (this.licenseChoice || ''),
        licenseUrl: this.edit.licenseUrl,
        sourceUrl: this.edit.sourceUrl,
        notes: this.edit.notes,
        tags: String(this.edit.tags || '')
          .split(',')
          .map(tag => tag.trim())
          .filter(Boolean)
      }
    },
    async saveMetadata () {
      if (!this.selected || this.saveBusy || this.repairBusy || this.isUnsupportedRecord) return
      this.saveBusy = true
      this.saveError = ''
      this.saveNotice = ''
      const repairing = this.isBrokenRecord
      try {
        const patch = this.editPatch()
        const updated = repairing
          ? await repairStoredMediaMetadata(this.selected.id, patch)
          : await updateMediaMetadata(this.selected.id, patch)
        this.applyUpdatedRecord(updated)
        this.setEditFromRecord(updated)
        this.saveNotice = repairing ? 'Metadata repaired.' : 'Metadata saved.'
        this.$q.notify({
          message: this.saveNotice,
          color: 'primary',
          icon: repairing ? 'build' : 'save',
          timeout: 1800
        })
      } catch (error) {
        this.saveError = mediaErrorMessage(error)
      } finally {
        this.saveBusy = false
      }
    },
    async reimportSelected () {
      if (!this.selected || !this.reimportFile || this.repairBusy || this.saveBusy) return
      this.repairBusy = true
      this.saveError = ''
      this.saveNotice = ''
      try {
        const file = this.reimportFile
        const updated = await repairStoredMediaMetadata(this.selected.id, this.editPatch(), { file })
        this.applyUpdatedRecord(updated)
        if (this.detail && this.detail.id === updated.id) {
          this.detail = { ...updated, blob: file }
        }
        this.releasePreview()
        this.buildPreview(this.detail)
        this.setEditFromRecord(updated)
        this.reimportFile = null
        this.saveNotice = 'Original re-imported and metadata repaired.'
        this.$q.notify({
          message: this.saveNotice,
          color: 'primary',
          icon: 'upload',
          timeout: 1800
        })
      } catch (error) {
        this.saveError = mediaErrorMessage(error)
      } finally {
        this.repairBusy = false
      }
    },
    async addUsageEntry () {
      if (!this.selected || this.usageBusy) return
      const url = this.usageForm.url.trim()
      const note = this.usageForm.note.trim()
      this.usageError = ''
      this.usageNotice = ''
      if (!url && !note) {
        this.usageError = 'Add a note or URL for where this media is used.'
        return
      }
      this.usageBusy = true
      try {
        const updated = await addUsage(this.selected.id, { url, note })
        this.applyUpdatedRecord(updated)
        this.usageForm = { url: '', note: '' }
        this.usageNotice = 'Usage added.'
      } catch (error) {
        this.usageError = mediaErrorMessage(error)
      } finally {
        this.usageBusy = false
      }
    },
    async removeUsageEntry (index) {
      if (!this.selected || this.usageBusy) return
      this.usageBusy = true
      this.usageError = ''
      this.usageNotice = ''
      try {
        const updated = await removeUsage(this.selected.id, index)
        this.applyUpdatedRecord(updated)
        this.usageNotice = 'Usage removed.'
      } catch (error) {
        this.usageError = mediaErrorMessage(error)
      } finally {
        this.usageBusy = false
      }
    },
    async copyMarkdown () {
      if (!this.snippet) return
      this.copyNotice = ''
      try {
        if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
          throw new Error('clipboard-unavailable')
        }
        await navigator.clipboard.writeText(this.snippet.markdown)
        this.copyNotice = 'Markdown snippet copied.'
        this.$q.notify({
          message: 'Markdown snippet copied.',
          color: 'primary',
          icon: 'content_copy',
          timeout: 1800
        })
      } catch {
        this.copyNotice = 'Copy failed. Select the snippet text and copy it manually.'
        this.$q.notify({
          message: 'Copy failed. Select the snippet text and copy it manually.',
          color: 'negative',
          timeout: 4000
        })
      }
    },
    confirmDelete () {
      if (!this.selected || this.deleteBusy) return
      const id = this.selected.id
      const filename = this.selected.filename
      this.$q.dialog({
        title: 'Delete this original?',
        message: `Delete "${filename}" and its rights metadata from this browser? This cannot be undone.`,
        cancel: true,
        persistent: true,
        ok: {
          label: 'Delete original',
          color: 'negative',
          unelevated: true,
          noCaps: true
        }
      }).onOk(async () => {
        this.deleteBusy = true
        try {
          const deleted = await deleteMedia(id)
          if (!deleted) {
            this.detailError = 'That media item was already removed.'
            await this.loadMedia()
            return
          }
          this.$q.notify({
            message: 'Deleted ' + filename + '.',
            color: 'primary',
            icon: 'delete',
            timeout: 2500
          })
          this.clearSelection()
          await this.loadMedia({ selectId: '' })
        } catch (error) {
          this.detailError = mediaErrorMessage(error)
        } finally {
          this.deleteBusy = false
        }
      })
    },
    decorateManifestError (error) {
      if (error instanceof MediaVaultError) return error.message
      return 'The rights manifest could not be downloaded in this browser.'
    },
    downloadManifest (format) {
      if (!this.items.length) {
        this.$q.notify({
          message: 'Add media before exporting a rights manifest.',
          color: 'warning',
          timeout: 3000
        })
        return
      }
      try {
        const text = exportRightsManifest(this.items, { format })
        const blob = new Blob([text], {
          type: format === 'csv'
            ? 'text/csv;charset=utf-8'
            : 'application/json'
        })
        if (!downloadBlob(blob, 'banksia-media-rights-manifest.' + format)) {
          throw new Error('download-unavailable')
        }
        this.$q.notify({
          message: 'Rights manifest downloaded (' + String(format).toUpperCase() + ').',
          color: 'primary',
          icon: 'download',
          timeout: 2500
        })
      } catch (error) {
        this.$q.notify({
          message: this.decorateManifestError(error),
          color: 'negative',
          timeout: 4000
        })
      }
    },
    downloadOriginal () {
      if (!this.detail || !this.detail.blob) return
      if (!downloadBlob(this.detail.blob, this.detail.filename || 'media')) {
        this.detailError = 'This browser could not start the download.'
        return
      }
      this.detailError = ''
    },
    async onFilesPicked (files) {
      const list = (Array.isArray(files) ? files : (files ? [files] : [])).filter(Boolean)
      this.uploadFiles = null
      if (!list.length || this.uploadBusy || this.loadError) return
      this.uploadBusy = true
      this.uploadProgress = 0
      this.uploadReports = []
      this.uploadStatus = 'Preparing ' + list.length + ' file' + (list.length === 1 ? '' : 's') + '…'
      const reports = []
      const addedIds = []
      let saved = 0
      try {
        for (let index = 0; index < list.length; index++) {
          const file = list[index]
          const name = (file && file.name) || ('File ' + (index + 1))
          this.uploadStatus = 'Saving ' + (index + 1) + ' of ' + list.length + ': ' + name
          try {
            const result = await addMedia(file, { filename: (file && file.name) || name })
            addedIds.push(result.record.id)
            saved += 1
            reports.push({
              name,
              status: result.duplicateOf ? 'duplicate' : 'saved',
              message: result.duplicateOf
                ? (result.warnings[0] || 'This file has the same SHA-256 as an existing original.')
                : 'Added to the vault.'
            })
          } catch (error) {
            reports.push({ name, status: 'error', message: mediaErrorMessage(error) })
          }
          this.uploadProgress = (index + 1) / list.length
          this.uploadReports = [...reports]
        }
        this.uploadStatus = saved
          ? 'Added ' + saved + ' of ' + list.length + ' file' + (list.length === 1 ? '' : 's') + '.'
          : 'No files were added.'
        if (saved) await this.loadMedia({ selectId: addedIds[0] })
      } finally {
        this.uploadFiles = null
        this.uploadBusy = false
      }
    }
  }
}
</script>

<style scoped>
.mv-page {
  background: var(--c-bg);
  color: var(--c-text);
}

.mv-shell {
  width: min(1180px, calc(100% - 2rem));
  margin: 0 auto;
  padding: 1.5rem 0 4rem;
}

.mv-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  margin-bottom: var(--space-5);
}

.mv-head__copy {
  max-width: 720px;
}

.mv-eyebrow {
  margin: 0 0 var(--space-1);
  color: var(--c-primary);
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.mv-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(var(--fs-2xl), 3vw, var(--fs-3xl));
  line-height: 1.1;
  letter-spacing: -0.01em;
}

.mv-lede {
  margin: var(--space-2) 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.mv-head__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.mv-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
  padding: var(--space-4);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.mv-banner--error {
  border-color: color-mix(in srgb, var(--c-negative) 40%, var(--c-border));
  background: color-mix(in srgb, var(--c-negative) 8%, var(--c-surface));
}

.mv-banner__title {
  margin: 0 0 var(--space-1);
  font-weight: 700;
}

.mv-banner p {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.mv-stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.mv-panel {
  min-width: 0;
  padding: var(--space-4);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.mv-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.mv-section-head h2,
.mv-subsection h3 {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-md);
  line-height: 1.25;
}

.mv-section-head p {
  margin: var(--space-1) 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.mv-file {
  width: 100%;
}

.mv-progress {
  margin-top: var(--space-3);
}

.mv-status {
  margin: var(--space-2) 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.mv-report-list,
.mv-issue-list,
.mv-usage-list {
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
}

.mv-report-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.mv-report {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-surface-1);
  font-size: var(--fs-sm);
}

.mv-report strong {
  overflow-wrap: anywhere;
}

.mv-report--saved {
  border-color: color-mix(in srgb, var(--c-positive) 35%, var(--c-border));
}

.mv-report--duplicate {
  border-color: color-mix(in srgb, var(--c-warning) 45%, var(--c-border));
}

.mv-report--error {
  border-color: color-mix(in srgb, var(--c-negative) 40%, var(--c-border));
}

.mv-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(320px, 420px);
  gap: var(--space-4);
  align-items: start;
}

.mv-column {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.mv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-3);
}

.mv-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
  color: var(--c-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, transform 140ms ease;
}

.mv-card:hover {
  border-color: var(--c-primary);
  background: var(--c-surface-2);
}

.mv-card:focus-visible,
.mv-issue:focus-visible,
.mv-filter:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 2px;
}

.mv-card--damaged {
  border-style: dashed;
  border-color: color-mix(in srgb, var(--c-negative) 45%, var(--c-border));
}

.mv-card--active {
  border-color: var(--c-primary);
  background: var(--c-surface-2);
  box-shadow: inset 3px 0 0 var(--c-primary);
}

.mv-card__top {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  min-width: 0;
}

.mv-card__icon {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-surface);
  color: var(--c-primary);
}

.mv-card__name {
  min-width: 0;
  overflow: hidden;
  font-weight: 700;
  font-size: var(--fs-sm);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.mv-card__meta,
.mv-card__hash,
.mv-card__usages {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.mv-card__hash {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
}

.mv-card__hash span {
  color: var(--c-text-muted);
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.mv-card__hash code,
.mv-detail__hash code {
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.mv-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: auto;
  padding-top: var(--space-1);
}

.mv-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px var(--space-2);
  border: 1px solid color-mix(in srgb, var(--c-positive) 35%, var(--c-border));
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-positive) 10%, var(--c-surface));
  color: var(--c-text);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.mv-pill--warn {
  border-color: color-mix(in srgb, var(--c-warning) 45%, var(--c-border));
  background: color-mix(in srgb, var(--c-warning) 12%, var(--c-surface));
}

.mv-pill--error {
  border-color: color-mix(in srgb, var(--c-negative) 45%, var(--c-border));
  background: color-mix(in srgb, var(--c-negative) 12%, var(--c-surface));
}

.mv-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-3);
  border: 1px dashed var(--c-border);
  border-radius: var(--radius-card);
  color: var(--c-text-subtle);
  text-align: center;
}

.mv-empty p {
  margin: 0;
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.mv-filters {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.mv-filter {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-pill);
  background: var(--c-surface-1);
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-xs);
  cursor: pointer;
}

.mv-filter:hover {
  border-color: var(--c-primary);
  color: var(--c-text);
}

.mv-filter--active {
  border-color: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 12%, var(--c-surface));
  color: var(--c-text);
  font-weight: 600;
}

.mv-filter__count {
  min-width: 1.4em;
  padding: 0 0.35em;
  border-radius: var(--radius-pill);
  background: var(--c-surface-3);
  color: var(--c-text);
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  text-align: center;
}

.mv-issue-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.mv-issue {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 2px var(--space-3);
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-surface-1);
  color: var(--c-text);
  font: inherit;
  text-align: left;
}

button.mv-issue {
  cursor: pointer;
}

button.mv-issue:hover {
  border-color: var(--c-primary);
  background: var(--c-surface-2);
}

.mv-issue__code {
  grid-row: span 2;
  align-self: start;
  padding: 2px var(--space-2);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-warning) 14%, var(--c-surface));
  color: var(--c-text);
  font-size: var(--fs-2xs);
  font-weight: 700;
  white-space: nowrap;
}

.mv-issue__name {
  min-width: 0;
  font-size: var(--fs-sm);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.mv-issue__message {
  min-width: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.mv-detail {
  position: sticky;
  top: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.mv-detail__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-md);
}

.mv-detail__head {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.mv-detail__name {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-lg);
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.mv-detail__meta,
.mv-detail__hash {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.mv-detail__hash {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.mv-detail__hash span {
  color: var(--c-text-muted);
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.mv-detail__row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.mv-preview {
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-bg-deep);
}

.mv-preview__media {
  display: block;
  width: 100%;
  max-height: 260px;
  object-fit: contain;
}

.mv-preview__audio {
  display: block;
  width: 100%;
  padding: var(--space-2);
}

.mv-subsection {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--c-border-subtle);
}

.mv-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.mv-form--compact {
  margin-top: var(--space-2);
}

.mv-form__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-1);
}

.mv-warning {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.mv-error {
  margin: 0;
  color: var(--c-negative);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.mv-detail__status {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid currentColor;
  border-radius: var(--radius-md);
  background: var(--c-surface);
}

.mv-detail__status p {
  margin: 0;
}

.mv-problem-list {
  margin: 0;
  padding-left: var(--space-4);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.mv-repair {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.mv-repair .q-field {
  flex: 1 1 220px;
}

.mv-success {
  margin: 0;
  color: var(--c-positive);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.mv-usage-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.mv-usage {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-surface-1);
}

.mv-usage__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.mv-usage__url {
  color: var(--c-link);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.mv-usage__note {
  margin: 0;
  font-size: var(--fs-sm);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.mv-usage__date {
  margin: 0;
  color: var(--c-text-muted);
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
}

.mv-snippet {
  margin: 0;
  padding: var(--space-3);
  overflow-x: auto;
  border: 1px solid var(--c-code-border);
  border-radius: var(--radius-md);
  background: var(--c-code-bg);
  color: var(--c-code-text);
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.mv-danger {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--c-border-subtle);
}

.mv-danger p {
  flex: 1 1 180px;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

@media (max-width: 899px) {
  .mv-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .mv-detail {
    position: static;
  }
}

@media (prefers-reduced-motion: reduce) {
  .mv-card {
    transition: none;
  }
}
</style>
