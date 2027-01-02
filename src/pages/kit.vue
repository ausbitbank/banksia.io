<template>
  <q-page class="kit-page">
    <div class="kit-shell">
      <header class="kit-head">
        <div class="home-eyebrow">Sync &amp; backup</div>
        <h1 class="kit-title">Banksia Kit</h1>
        <p class="kit-sub">
          Export your local Banksia settings and activity into an encrypted <code>.bkit</code> capsule,
          or import one from another device. Everything is encrypted in this browser with your passphrase.
        </p>
      </header>

      <div class="kit-warning" role="note">
        <q-icon name="lock" size="20px" aria-hidden="true" />
        <div>
          <strong>A kit never contains keys or secrets.</strong>
          It excludes private keys, SmartLock records, passkeys, sessions, auth tokens, Vault reader keys,
          signing queue entries, device pairing secrets and any unknown storage keys. Account private data
          is never collected. Keep your passphrase safe — Banksia cannot recover it.
        </div>
      </div>

      <section class="kit-card home-card" aria-labelledby="kit-categories-title">
        <div class="kit-card__head">
          <div>
            <h2 id="kit-categories-title" class="kit-card__title">What to include</h2>
            <p class="kit-card__sub">
              Only the categories checked below are collected. Counts reflect what is currently stored in this browser.
            </p>
          </div>
          <div class="kit-card__actions">
            <q-btn flat dense no-caps label="Select all" :disable="exportBusy" @click="selectAll" />
            <q-btn flat dense no-caps label="Select none" :disable="exportBusy" @click="selectNone" />
          </div>
        </div>

        <ul class="kit-categories">
          <li v-for="category in categories" :key="category.id" class="kit-category">
            <div class="kit-category__row">
              <q-checkbox
                v-model="selectedCategories"
                :val="category.id"
                :label="category.label"
                :disable="exportBusy"
              />
              <span class="kit-category__count">
                {{ categoryCounts[category.id] || 0 }}
                {{ (categoryCounts[category.id] || 0) === 1 ? 'record' : 'records' }}
              </span>
            </div>
            <p class="kit-category__desc">{{ category.description }}</p>
          </li>
        </ul>
      </section>

      <section class="kit-card home-card" aria-labelledby="kit-export-title">
        <h2 id="kit-export-title" class="kit-card__title">Export encrypted kit</h2>
        <p class="kit-card__sub">
          Choose a passphrase of at least {{ minPassphrase }} characters. The download is a JSON
          <code>.bkit</code> bundle encrypted with PBKDF2-SHA256 and AES-GCM.
        </p>
        <div class="kit-form">
          <q-input
            v-model="exportPassphrase"
            label="Export passphrase"
            type="password"
            autocomplete="new-password"
            :disable="exportBusy"
            :error="Boolean(exportError)"
            :error-message="exportError"
            :hint="'Minimum ' + minPassphrase + ' characters. You will need this exact passphrase to import.'"
            outlined
            dense
          />
          <div class="kit-actions">
            <q-btn
              color="primary"
              no-caps
              icon="lock"
              :label="'Encrypt & download .bkit'"
              :loading="exportBusy"
              :disable="exportBusy || !selectedCategories.length"
              @click="exportKit"
            />
            <span v-if="selectedCategories.length" class="kit-actions__meta">
              {{ selectedCategories.length }} {{ selectedCategories.length === 1 ? 'category' : 'categories' }} selected
            </span>
            <span v-else class="kit-actions__meta kit-actions__meta--warn">Select at least one category to export.</span>
          </div>
        </div>
        <div v-if="exportNotice" class="kit-notice kit-notice--ok" role="status">
          <q-icon name="check_circle" size="18px" aria-hidden="true" />
          <span>{{ exportNotice }}</span>
        </div>
      </section>

      <section class="kit-card home-card" aria-labelledby="kit-import-title">
        <h2 id="kit-import-title" class="kit-card__title">Import a kit</h2>
        <p class="kit-card__sub">
          Pick a <code>.bkit</code> file and enter its passphrase to decrypt it locally. You will review the
          merge preview before anything is written to this browser.
        </p>
        <div class="kit-form">
          <q-file
            v-model="importFile"
            label="Kit file (.bkit)"
            accept=".bkit,application/json"
            outlined
            dense
            :disable="importBusy || applyBusy"
            @update:model-value="onImportFileChange"
          >
            <template #prepend>
              <q-icon name="upload_file" aria-hidden="true" />
            </template>
          </q-file>
          <q-input
            v-model="importPassphrase"
            label="Kit passphrase"
            type="password"
            autocomplete="off"
            outlined
            dense
            :disable="importBusy || applyBusy"
            :error="Boolean(importError)"
            :error-message="importError"
            @keyup.enter="decryptImport"
          />
          <div class="kit-actions">
            <q-btn
              outline
              color="primary"
              no-caps
              icon="lock_open"
              label="Decrypt & preview"
              :loading="importBusy"
              :disable="importBusy || applyBusy || !importFile || !importPassphrase"
              @click="decryptImport"
            />
          </div>
        </div>
        <div v-if="importError" class="kit-notice kit-notice--error" role="alert">
          <q-icon name="error_outline" size="18px" aria-hidden="true" />
          <span>{{ importError }}</span>
        </div>

        <div v-if="preview" class="kit-preview">
          <h3 class="kit-preview__title">Merge preview</h3>
          <p class="kit-preview__sub" role="status">
            Incoming kit exported {{ formatDate(imported.exportedAt) }}.
            Compared with this browser:
            <strong>{{ totals.added }} added</strong>,
            <strong>{{ totals.updated }} updated</strong>,
            <strong>{{ totals.removed }} removed</strong>,
            <strong>{{ totals.conflicts }} {{ totals.conflicts === 1 ? 'conflict' : 'conflicts' }}</strong>.
          </p>

          <div class="kit-table-wrap">
            <table class="kit-table">
              <caption class="kit-sr-only">Per-category merge preview counts</caption>
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col">Added</th>
                  <th scope="col">Updated</th>
                  <th scope="col">Removed</th>
                  <th scope="col">Conflicts</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in summaryRows" :key="row.id">
                  <th scope="row">{{ row.label }}</th>
                  <td>{{ row.added }}</td>
                  <td>{{ row.updated }}</td>
                  <td>{{ row.removed }}</td>
                  <td>{{ row.conflictCount }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-if="conflictDetails.length" class="kit-conflicts">
            <h4 class="kit-conflicts__title">
              {{ conflictDetails.length }} {{ conflictDetails.length === 1 ? 'conflict' : 'conflicts' }} to review
            </h4>
            <p class="kit-conflicts__sub">
              These records changed on both sides with the same timestamp. Your resolution choice below
              applies to every conflict; the conflict records stay listed here for review.
            </p>
            <ul class="kit-conflict-list">
              <li v-for="conflict in conflictDetails" :key="conflict.category + ':' + conflict.id" class="kit-conflict">
                <div class="kit-conflict__head">
                  <span class="kit-conflict__category">{{ categoryLabel(conflict.category) }}</span>
                  <code class="kit-conflict__id">{{ conflict.id }}</code>
                </div>
                <dl class="kit-conflict__sides">
                  <div>
                    <dt>Local</dt>
                    <dd>{{ describeRecord(conflict.local) }}</dd>
                  </div>
                  <div>
                    <dt>Incoming</dt>
                    <dd>{{ describeRecord(conflict.incoming) }}</dd>
                  </div>
                </dl>
              </li>
            </ul>
            <p v-if="preview.conflicts.length > conflictDetails.length" class="kit-conflicts__more">
              Showing the first {{ conflictDetails.length }} of {{ preview.conflicts.length }} conflicts.
            </p>
          </div>
          <p v-else class="kit-conflicts__none">No conflicts — every record has a clear winner.</p>

          <div class="kit-apply">
            <q-select
              v-model="resolution"
              :options="resolutionOptions"
              label="Conflict resolution"
              emit-value
              map-options
              outlined
              dense
              :disable="applyBusy"
              :hint="resolutionHint"
            />
            <div class="kit-apply__mode">
              <span class="kit-apply__label">Apply mode</span>
              <q-option-group
                v-model="applyMode"
                :options="modeOptions"
                inline
                :disable="applyBusy"
              />
              <p class="kit-apply__hint">
                Merge keeps local records the kit does not mention. Replace clears the selected allowlisted
                categories before writing the kit and always asks for confirmation.
              </p>
            </div>
            <div class="kit-actions">
              <q-btn
                color="primary"
                no-caps
                icon="task_alt"
                :label="applyMode === 'replace' ? 'Review replacement…' : 'Apply merge'"
                :loading="applyBusy"
                :disable="applyBusy"
                @click="handleApply"
              />
              <q-btn flat no-caps label="Discard preview" :disable="applyBusy" @click="discardPreview" />
            </div>
          </div>
        </div>

        <div v-if="applyNotice" class="kit-notice kit-notice--ok" role="status">
          <q-icon name="check_circle" size="18px" aria-hidden="true" />
          <span>{{ applyNotice }}</span>
        </div>
        <div v-if="applyError" class="kit-notice kit-notice--error" role="alert">
          <q-icon name="error_outline" size="18px" aria-hidden="true" />
          <span>{{ applyError }}</span>
        </div>
      </section>

      <section class="kit-card home-card" aria-labelledby="kit-notes-title">
        <h2 id="kit-notes-title" class="kit-card__title">How kits stay safe</h2>
        <ul class="kit-notes">
          <li>Kits are created and opened entirely in this browser. No kit or passphrase is uploaded.</li>
          <li>Files are encrypted with PBKDF2-SHA256 key derivation and AES-GCM authenticated encryption.</li>
          <li>Wrong passphrases, tampered files, unknown versions and oversized bundles are refused.</li>
          <li>Secrets are never exported: keys, SmartLock, passkeys, sessions, tokens, Vault reader keys, queue entries and pairing secrets stay on this device.</li>
          <li>Import previews do not change storage. Nothing is written until you choose Apply.</li>
        </ul>
      </section>
    </div>

    <q-dialog v-model="replaceDialogOpen" persistent>
      <q-card class="kit-dialog">
        <q-card-section>
          <div class="kit-dialog__title">Replace local data?</div>
          <p class="kit-dialog__text">
            Replace mode clears the selected allowlisted categories in this browser and writes the
            imported kit instead. This cannot be undone unless you have another kit or backup.
          </p>
          <p class="kit-dialog__text">
            Categories affected:
            <strong>{{ replaceCategoryNames }}</strong>.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" :disable="applyBusy" @click="replaceDialogOpen = false" />
          <q-btn
            color="negative"
            no-caps
            label="Replace local data"
            :loading="applyBusy"
            @click="confirmReplace"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { formatDate } from 'src/i18n'
import { browserStorage } from 'src/utils/storage'
import {
  KIT_CATEGORIES,
  KIT_DEFAULT_APP_VERSION,
  KIT_MIN_PASSPHRASE,
  applyKitPayload,
  collectKitPayload,
  downloadKitBundle,
  kitFilename,
  mergeKits,
  openKit,
  readKitFile,
  sealKit
} from 'src/services/kit/banksiaKit'

const APP_VERSION = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_APP_VERSION) ||
  KIT_DEFAULT_APP_VERSION
const MAX_CONFLICTS_SHOWN = 30

function errorMessage (error) {
  if (error && typeof error.message === 'string' && error.message.trim()) return error.message
  return 'Something went wrong. Please try again.'
}

function clip (value, length = 120) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > length ? text.slice(0, length - 1) + '…' : text
}

export default {
  name: 'BanksiaKitPage',
  data () {
    return {
      categories: KIT_CATEGORIES,
      selectedCategories: KIT_CATEGORIES.map(category => category.id),
      categoryCounts: {},
      exportPassphrase: '',
      exportError: '',
      exportNotice: '',
      exportBusy: false,
      importFile: null,
      importPassphrase: '',
      importError: '',
      importBusy: false,
      imported: null,
      localSnapshot: null,
      resolution: 'local',
      applyMode: 'merge',
      applyBusy: false,
      applyNotice: '',
      applyError: '',
      replaceDialogOpen: false
    }
  },
  computed: {
    minPassphrase () {
      return KIT_MIN_PASSPHRASE
    },
    preview () {
      if (!this.imported || !this.localSnapshot) return null
      try {
        return mergeKits(this.localSnapshot, this.imported, { resolution: this.resolution })
      } catch {
        return null
      }
    },
    summaryRows () {
      const preview = this.preview
      if (!preview) return []
      return KIT_CATEGORIES
        .filter(category => preview.summary[category.id])
        .map(category => ({
          id: category.id,
          label: category.label,
          ...preview.summary[category.id]
        }))
    },
    totals () {
      const totals = { added: 0, updated: 0, removed: 0, conflicts: 0 }
      for (const row of this.summaryRows) {
        totals.added += row.added || 0
        totals.updated += row.updated || 0
        totals.removed += row.removed || 0
        totals.conflicts += row.conflictCount || 0
      }
      return totals
    },
    conflictDetails () {
      if (!this.preview) return []
      return this.preview.conflicts.slice(0, MAX_CONFLICTS_SHOWN)
    },
    resolutionOptions () {
      return [
        { label: 'Keep local (this browser)', value: 'local' },
        { label: 'Use incoming kit', value: 'incoming' },
        { label: 'Keep newer record (ties keep local)', value: 'newer' }
      ]
    },
    resolutionHint () {
      if (this.resolution === 'incoming') return 'Incoming records win every conflict.'
      if (this.resolution === 'newer') return 'Higher updatedAt wins; equal timestamps keep the local record.'
      return 'Local records win every conflict.'
    },
    modeOptions () {
      return [
        { label: 'Merge with local', value: 'merge' },
        { label: 'Replace selected categories', value: 'replace' }
      ]
    },
    replaceCategoryNames () {
      if (!this.imported) return ''
      const names = KIT_CATEGORIES
        .filter(category => Object.prototype.hasOwnProperty.call(this.imported.categories, category.id))
        .map(category => category.label)
      return names.length ? names.join(', ') : 'none'
    }
  },
  watch: {
    resolution () {
      this.applyNotice = ''
      this.applyError = ''
    },
    applyMode () {
      this.applyNotice = ''
      this.applyError = ''
    }
  },
  mounted () {
    setPageMeta({
      title: 'Banksia Kit — encrypted local profile capsule',
      description: 'Export and import an encrypted .bkit capsule of your local Banksia bookmarks, saved searches, drafts and preferences. Keys and secrets are never included.',
      url: '/kit',
      noindex: true
    })
    this.refreshCounts()
  },
  methods: {
    refreshCounts () {
      const storage = browserStorage()
      const payload = collectKitPayload({
        storage,
        categories: KIT_CATEGORIES.map(category => category.id),
        appVersion: APP_VERSION
      })
      this.categoryCounts = payload.counts
    },
    selectAll () {
      this.selectedCategories = KIT_CATEGORIES.map(category => category.id)
    },
    selectNone () {
      this.selectedCategories = []
    },
    categoryLabel (id) {
      return KIT_CATEGORIES.find(category => category.id === id)?.label || id
    },
    formatDate (value) {
      const stamp = Date.parse(value)
      if (!Number.isFinite(stamp)) return String(value || '')
      return formatDate(stamp)
    },
    describeRecord (record) {
      if (!record) return 'No record'
      if (record.deleted === true) return 'Deleted (tombstone)'
      const label = record.title || record.name || record.label || record.community || record.key || record.id
      const detail = record.body ? clip(record.body, 80) : ''
      const stamp = Number(record.updatedAt)
      const when = Number.isFinite(stamp) && stamp > 0 ? formatDate(stamp) : 'unknown time'
      return clip([label, detail, 'updated ' + when].filter(Boolean).join(' · '), 180)
    },
    async exportKit () {
      this.exportError = ''
      this.exportNotice = ''
      if (!this.selectedCategories.length) {
        this.exportError = 'Select at least one category to export.'
        return
      }
      if (this.exportPassphrase.length < KIT_MIN_PASSPHRASE) {
        this.exportError = `Use a passphrase of at least ${KIT_MIN_PASSPHRASE} characters.`
        return
      }
      this.exportBusy = true
      try {
        const payload = collectKitPayload({
          storage: browserStorage(),
          categories: this.selectedCategories,
          appVersion: APP_VERSION
        })
        const bundle = await sealKit({ payload, passphrase: this.exportPassphrase })
        const filename = downloadKitBundle(bundle, { filename: kitFilename(new Date()) })
        this.exportNotice = `Encrypted ${this.selectedCategories.length} ${this.selectedCategories.length === 1 ? 'category' : 'categories'} and downloaded ${filename}.`
        this.exportPassphrase = ''
        this.refreshCounts()
      } catch (error) {
        this.exportError = errorMessage(error)
      } finally {
        this.exportBusy = false
      }
    },
    onImportFileChange () {
      this.imported = null
      this.localSnapshot = null
      this.importError = ''
      this.applyError = ''
      this.applyNotice = ''
      this.replaceDialogOpen = false
    },
    async decryptImport () {
      this.importError = ''
      this.applyError = ''
      this.applyNotice = ''
      if (!this.importFile) {
        this.importError = 'Choose a .bkit file first.'
        return
      }
      if (!this.importPassphrase) {
        this.importError = 'Enter the passphrase for this kit.'
        return
      }
      this.importBusy = true
      try {
        const text = await readKitFile(this.importFile)
        const payload = await openKit({ bundle: text, passphrase: this.importPassphrase })
        this.localSnapshot = collectKitPayload({
          storage: browserStorage(),
          appVersion: APP_VERSION
        })
        this.imported = payload
        this.importPassphrase = ''
        this.resolution = 'local'
        this.applyMode = 'merge'
      } catch (error) {
        this.imported = null
        this.localSnapshot = null
        this.importError = errorMessage(error)
      } finally {
        this.importBusy = false
      }
    },
    discardPreview () {
      this.imported = null
      this.localSnapshot = null
      this.importFile = null
      this.importPassphrase = ''
      this.importError = ''
      this.applyError = ''
      this.applyNotice = ''
    },
    handleApply () {
      if (!this.imported) return
      this.applyError = ''
      this.applyNotice = ''
      if (this.applyMode === 'replace') {
        this.replaceDialogOpen = true
        return
      }
      this.applyNow()
    },
    confirmReplace () {
      this.replaceDialogOpen = false
      this.applyNow()
    },
    async applyNow () {
      if (!this.imported) return
      this.applyBusy = true
      this.applyError = ''
      this.applyNotice = ''
      try {
        const categories = Object.keys(this.imported.categories)
        const result = applyKitPayload({
          payload: this.imported,
          storage: browserStorage(),
          categories,
          mode: this.applyMode,
          resolution: this.resolution
        })
        this.refreshCounts()
        if (result.ok) {
          this.applyNotice = result.mode === 'replace'
            ? `Replaced ${result.categories.length} ${result.categories.length === 1 ? 'category' : 'categories'} in this browser.`
            : `Merged kit into this browser (${result.written.length} storage ${result.written.length === 1 ? 'write' : 'writes'}).`
          this.imported = null
          this.localSnapshot = null
          this.importFile = null
          this.importPassphrase = ''
          this.importError = ''
        } else {
          this.applyError = result.errors[0]?.message || 'Some categories could not be saved to this browser.'
          this.localSnapshot = collectKitPayload({
            storage: browserStorage(),
            appVersion: APP_VERSION
          })
        }
      } catch (error) {
        this.applyError = errorMessage(error)
      } finally {
        this.applyBusy = false
      }
    }
  }
}
</script>

<style scoped>
.kit-page {
  min-width: 0;
}

.kit-shell {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: 880px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.kit-head {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
}

.kit-title {
  margin: 0;
  color: var(--c-text-strong);
  font-size: var(--fs-display);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.015em;
}

.kit-sub {
  max-width: 68ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.kit-sub code,
.kit-card__sub code,
.kit-notes code {
  padding: 0.1em 0.35em;
  border-radius: var(--radius-sm);
  background: var(--c-code-bg);
  color: var(--c-code-text);
  font-size: 0.92em;
}

.kit-warning {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid color-mix(in srgb, var(--c-warning) 38%, transparent);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-warning) 10%, transparent);
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.kit-warning > .q-icon {
  flex: none;
  margin-top: 0.1em;
  color: var(--c-warning);
}

.kit-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-card);
}

.kit-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.kit-card__actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.kit-card__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-weight: 600;
}

.kit-card__sub {
  margin: var(--space-1) 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.kit-categories {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.kit-category {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
}

.kit-category__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.kit-category__count {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.kit-category__desc {
  margin: 0.1rem 0 0 2.4rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.kit-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.kit-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.kit-actions__meta {
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.kit-actions__meta--warn {
  color: var(--c-warning);
}

.kit-notice {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  font-size: var(--fs-sm);
  line-height: 1.45;
}

.kit-notice > .q-icon {
  flex: none;
  margin-top: 0.1em;
}

.kit-notice--ok {
  border-color: color-mix(in srgb, var(--c-positive) 40%, transparent);
  background: color-mix(in srgb, var(--c-positive) 10%, transparent);
  color: var(--c-text-soft);
}

.kit-notice--ok > .q-icon {
  color: var(--c-positive);
}

.kit-notice--error {
  border-color: color-mix(in srgb, var(--c-negative) 45%, transparent);
  background: color-mix(in srgb, var(--c-negative) 10%, transparent);
  color: var(--c-text-soft);
}

.kit-notice--error > .q-icon {
  color: var(--c-negative);
}

.kit-preview {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
}

.kit-preview__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
}

.kit-preview__sub {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.kit-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}

.kit-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}

.kit-table th,
.kit-table td {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
  text-align: left;
}

.kit-table thead th {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.kit-table tbody th {
  color: var(--c-text);
  font-weight: 500;
}

.kit-table tbody tr:last-child th,
.kit-table tbody tr:last-child td {
  border-bottom: 0;
}

.kit-conflicts__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.kit-conflicts__sub,
.kit-conflicts__none,
.kit-conflicts__more {
  margin: var(--space-1) 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.kit-conflicts__none {
  color: var(--c-text-faint);
}

.kit-conflict-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}

.kit-conflict {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
}

.kit-conflict__head {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.kit-conflict__category {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.kit-conflict__id {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.kit-conflict__sides {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
  margin: var(--space-2) 0 0;
}

.kit-conflict__sides dt {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.kit-conflict__sides dd {
  margin: 0.15rem 0 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.kit-apply {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
}

.kit-apply__mode {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.kit-apply__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.kit-apply__hint {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.kit-notes {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0;
  padding-left: 1.2rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.kit-dialog {
  width: min(440px, 92vw);
  border-radius: var(--radius-card);
  background: var(--c-dialog);
  color: var(--c-text);
}

.kit-dialog__title {
  color: var(--c-text-strong);
  font-size: var(--fs-md);
  font-weight: 600;
}

.kit-dialog__text {
  margin: var(--space-2) 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.kit-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 600px) {
  .kit-shell {
    padding: var(--space-3) var(--space-3) var(--space-5);
  }

  .kit-category__desc {
    margin-left: 0;
  }

  .kit-conflict__sides {
    grid-template-columns: 1fr;
  }
}
</style>
