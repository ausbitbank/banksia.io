<template>
  <section class="wrapped-archive" aria-labelledby="wrapped-archive-title">
    <header class="wrapped-archive__head">
      <div>
        <p class="wrapped-archive__eyebrow">Local archive</p>
        <h2 id="wrapped-archive-title" class="wrapped-archive__title">Saved snapshots</h2>
        <p class="wrapped-archive__lead">
          Keep versioned copies of a year on this device so capped chain history can’t change
          the story later. Nothing leaves your browser; snapshots are never signed or published.
        </p>
      </div>
      <div class="wrapped-archive__actions">
        <q-btn
          outline
          no-caps
          color="primary"
          icon="upload_file"
          label="Import JSON"
          @click="chooseImport"
        />
        <input
          ref="importInput"
          class="wrapped-archive__input"
          type="file"
          accept=".json,application/json"
          aria-label="Import Wrapped snapshot JSON"
          @change="onImportFile"
        />
      </div>
    </header>

    <q-banner v-if="warning" class="wrapped-archive__warning" rounded>
      <template #avatar><q-icon name="warning_amber" color="orange" aria-hidden="true" /></template>
      {{ warning }}
    </q-banner>
    <p v-if="importError" class="wrapped-archive__error" role="alert">{{ importError }}</p>
    <p v-if="message" class="wrapped-archive__status" role="status">{{ message }}</p>

    <p v-if="!groups.length" class="wrapped-archive__empty">
      No saved Wrapped snapshots yet. Open any Wrapped page and choose
      <strong>Save snapshot</strong> to keep that year here.
    </p>

    <template v-else>
      <div class="wrapped-archive__groups">
        <section v-for="group in groups" :key="group.account" class="wrapped-archive__group">
          <header class="wrapped-archive__group-head">
            <h3 class="wrapped-archive__account">@{{ group.account }}</h3>
            <q-btn
              v-if="group.snapshots.length > 1"
              flat
              dense
              no-caps
              icon="download"
              label="Export account JSON"
              @click="exportGroup(group)"
            />
          </header>
          <ul class="wrapped-archive__list">
            <li v-for="snapshot in group.snapshots" :key="snapshot.year" class="wrapped-archive__row">
              <div class="wrapped-archive__row-main">
                <strong class="wrapped-archive__year">{{ snapshot.year }}</strong>
                <span class="wrapped-archive__source">{{ sourceLabel(snapshot) }}</span>
                <span class="wrapped-archive__saved">Saved {{ formatDate(snapshot.savedAt) }}</span>
              </div>
              <div class="wrapped-archive__row-actions">
                <q-btn
                  flat
                  dense
                  no-caps
                  icon="open_in_new"
                  label="Open"
                  :to="snapshotLink(snapshot)"
                />
                <q-btn
                  flat
                  dense
                  no-caps
                  icon="download"
                  label="Export"
                  @click="exportSnapshot(snapshot)"
                />
                <q-btn
                  flat
                  dense
                  no-caps
                  icon="delete_outline"
                  label="Remove"
                  color="negative"
                  :aria-label="'Remove saved snapshot for @' + snapshot.author + ' ' + snapshot.year"
                  @click="removeSnapshot(snapshot)"
                />
              </div>
            </li>
          </ul>
        </section>
      </div>

      <template v-if="normalizedAccount">
        <div v-if="yearOptions.length >= 2" class="wrapped-archive__compare">
          <h3 class="wrapped-archive__compare-title">Compare two saved years</h3>
          <div class="wrapped-archive__compare-selects">
            <q-select
              v-model="compareBefore"
              :options="yearOptions"
              outlined
              dense
              emit-value
              map-options
              label="Earlier year"
            />
            <q-select
              v-model="compareAfter"
              :options="yearOptions"
              outlined
              dense
              emit-value
              map-options
              label="Later year"
            />
          </div>
          <p
            v-if="sameYear"
            class="wrapped-archive__error"
            role="alert"
          >
            Choose two different years to compare.
          </p>
          <wrapped-comparison v-else-if="comparison && comparison.ok" :comparison="comparison" />
          <p v-else-if="comparison && !comparison.ok" class="wrapped-archive__error" role="alert">
            {{ comparison.error }}
          </p>
        </div>
        <p v-else class="wrapped-archive__hint">
          Save snapshots for two different years to unlock the year-over-year comparison.
        </p>
      </template>
    </template>
  </section>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import {
  MAX_WRAPPED_IMPORT_CHARS,
  buildWrappedComparison,
  exportWrappedArchive,
  exportWrappedSnapshot,
  importWrappedSnapshots,
  listArchivedWrappedAccounts,
  listSavedWrappedSnapshots,
  readWrappedArchive,
  removeWrappedSnapshot,
  snapshotSourceLabel
} from 'src/services/wrappedArchive'
import WrappedComparison from 'components/wrapped/WrappedComparison.vue'

export default {
  name: 'WrappedArchivePanel',
  components: { WrappedComparison },
  props: {
    account: {
      type: String,
      default: ''
    },
    year: {
      type: [String, Number],
      default: null
    }
  },
  emits: ['change'],
  data () {
    return {
      archive: { version: 1, accounts: {} },
      warning: '',
      message: '',
      importError: '',
      compareBefore: null,
      compareAfter: null
    }
  },
  computed: {
    normalizedAccount () {
      return String(this.account || '').trim().replace(/^@+/, '').toLowerCase()
    },
    groups () {
      if (this.normalizedAccount) {
        const snapshots = listSavedWrappedSnapshots(this.archive, this.normalizedAccount)
        return snapshots.length ? [{ account: this.normalizedAccount, snapshots }] : []
      }
      return listArchivedWrappedAccounts(this.archive)
    },
    yearOptions () {
      if (!this.normalizedAccount) return []
      return listSavedWrappedSnapshots(this.archive, this.normalizedAccount)
        .map(snapshot => ({
          label: snapshot.year + ' · saved ' + this.formatDate(snapshot.savedAt),
          value: snapshot.year
        }))
    },
    sameYear () {
      return this.compareBefore !== null && this.compareAfter !== null &&
        Number(this.compareBefore) === Number(this.compareAfter)
    },
    comparison () {
      if (!this.normalizedAccount || this.compareBefore === null || this.compareAfter === null || this.sameYear) return null
      const snapshots = listSavedWrappedSnapshots(this.archive, this.normalizedAccount)
      const before = snapshots.find(snapshot => snapshot.year === Number(this.compareBefore))
      const after = snapshots.find(snapshot => snapshot.year === Number(this.compareAfter))
      if (!before || !after) return null
      return buildWrappedComparison(before, after)
    }
  },
  watch: {
    account () {
      this.load()
    },
    year () {
      this.syncCompareSelection()
    }
  },
  created () {
    this.load()
  },
  methods: {
    load () {
      const result = readWrappedArchive()
      this.archive = result.archive || { version: 1, accounts: {} }
      this.warning = result.warning || ''
      this.syncCompareSelection()
    },
    syncCompareSelection () {
      const years = this.yearOptions.map(option => option.value)
      if (!years.length) {
        this.compareBefore = null
        this.compareAfter = null
        return
      }
      const beforeValid = years.includes(Number(this.compareBefore))
      const afterValid = years.includes(Number(this.compareAfter))
      if (beforeValid && afterValid && Number(this.compareBefore) !== Number(this.compareAfter)) return
      const sorted = [...years].sort((a, b) => a - b)
      if (sorted.length >= 2) {
        this.compareBefore = sorted[sorted.length - 2]
        this.compareAfter = sorted[sorted.length - 1]
      } else {
        this.compareBefore = sorted[0]
        this.compareAfter = null
      }
    },
    formatDate (value) {
      const parsed = dayjs(value)
      return parsed.isValid() ? parsed.format('MMM D, YYYY') : 'unknown date'
    },
    sourceLabel (snapshot) {
      return snapshotSourceLabel(snapshot)
    },
    snapshotLink (snapshot) {
      return '/@' + snapshot.author + '/wrapped/' + snapshot.year + '?snapshot=1'
    },
    notify (message, color = 'primary') {
      if (this.$q && typeof this.$q.notify === 'function') {
        this.$q.notify({ message, color })
      }
    },
    downloadText (filename, text) {
      if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return
      const blob = new Blob([text], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      anchor.rel = 'noopener'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
    },
    exportSnapshot (snapshot) {
      this.importError = ''
      try {
        const text = exportWrappedSnapshot(snapshot)
        this.downloadText('banksia-wrapped-' + snapshot.author + '-' + snapshot.year + '.json', text)
        this.message = 'Exported @' + snapshot.author + ' ' + snapshot.year + ' as JSON.'
        this.notify(this.message, 'positive')
      } catch (error) {
        this.importError = error?.message || 'Could not export that snapshot.'
      }
    },
    exportGroup (group) {
      this.importError = ''
      try {
        const text = exportWrappedArchive(this.archive, { account: group.account })
        this.downloadText('banksia-wrapped-' + group.account + '-archive.json', text)
        this.message = 'Exported ' + group.snapshots.length + ' saved snapshots for @' + group.account + '.'
        this.notify(this.message, 'positive')
      } catch (error) {
        this.importError = error?.message || 'Could not export those snapshots.'
      }
    },
    chooseImport () {
      const input = this.$refs.importInput
      if (input && typeof input.click === 'function') input.click()
    },
    async onImportFile (event) {
      const input = event?.target
      const file = input?.files?.[0]
      if (!file) return
      this.importError = ''
      this.message = ''
      if (Number(file.size) > MAX_WRAPPED_IMPORT_CHARS) {
        this.importError = 'This Wrapped export is too large to import.'
        if (input) input.value = ''
        return
      }
      try {
        const text = await file.text()
        const result = importWrappedSnapshots(undefined, text)
        if (!result.ok) {
          this.importError = result.error || 'Could not import that Wrapped export.'
          return
        }
        const notes = ['Imported ' + result.imported + ' snapshot' + (result.imported === 1 ? '' : 's') + '.']
        if (result.replaced) notes.push(result.replaced + ' same-year snapshot' + (result.replaced === 1 ? '' : 's') + ' replaced.')
        if (result.skipped) notes.push(result.skipped + ' invalid snapshot' + (result.skipped === 1 ? '' : 's') + ' skipped.')
        this.message = notes.join(' ')
        this.notify(this.message, 'positive')
        this.load()
        this.$emit('change')
      } catch (error) {
        this.importError = error?.message || 'Could not read that file.'
      } finally {
        if (input) input.value = ''
      }
    },
    async removeSnapshot (snapshot) {
      this.importError = ''
      this.message = ''
      const result = removeWrappedSnapshot(undefined, snapshot.author, snapshot.year)
      if (!result.ok) {
        this.importError = result.error || 'Could not remove that snapshot.'
        return
      }
      this.message = 'Removed saved snapshot for @' + snapshot.author + ' ' + snapshot.year + '.'
      this.notify(this.message)
      this.load()
      this.$emit('change')
    }
  }
}
</script>

<style scoped>
.wrapped-archive {
  width: 100%;
  padding: 1.1rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.wrapped-archive__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.8rem;
  margin-bottom: 0.85rem;
}

.wrapped-archive__eyebrow {
  margin: 0;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}

.wrapped-archive__title {
  margin: 0.25rem 0 0.35rem;
  font-size: var(--fs-lg);
}

.wrapped-archive__lead {
  max-width: 65ch;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.wrapped-archive__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.wrapped-archive__input {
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

.wrapped-archive__warning {
  margin-bottom: 0.75rem;
}

.wrapped-archive__error {
  margin: 0.5rem 0;
  color: var(--c-negative);
  font-size: var(--fs-xs);
}

.wrapped-archive__status {
  margin: 0.5rem 0;
  color: var(--c-positive);
  font-size: var(--fs-xs);
}

.wrapped-archive__empty,
.wrapped-archive__hint {
  margin: 0.25rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.wrapped-archive__groups {
  display: grid;
  gap: 0.75rem;
}

.wrapped-archive__group {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.wrapped-archive__group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.45rem 0.65rem;
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}

.wrapped-archive__account {
  margin: 0;
  font-size: var(--fs-sm);
}

.wrapped-archive__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.wrapped-archive__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.6rem 0.65rem;
  border-top: 1px solid var(--border-subtle);
}

.wrapped-archive__row-main {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.35rem 0.7rem;
  min-width: 0;
}

.wrapped-archive__year {
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}

.wrapped-archive__source {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.wrapped-archive__saved {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.wrapped-archive__row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.1rem;
}

.wrapped-archive__compare {
  margin-top: 1rem;
}

.wrapped-archive__compare-title {
  margin: 0 0 0.5rem;
  font-size: var(--fs-sm);
}

.wrapped-archive__compare-selects {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.6rem;
  margin-bottom: 0.75rem;
}

@media (max-width: 599px) {
  .wrapped-archive__compare-selects {
    grid-template-columns: 1fr;
  }
}
</style>
