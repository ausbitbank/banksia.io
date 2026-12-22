<template>
  <q-card flat bordered class="gov-journal">
    <q-card-section class="gov-journal__body">
      <div class="gov-journal__head">
        <div>
          <div class="gov-journal__eyebrow">Local journal</div>
          <h2 class="gov-journal__title">Governance journal</h2>
          <p class="gov-journal__intro">
            Keep an opt-in private log of queued witness votes, proposal votes, proxy changes and
            renewals for @{{ username || 'this account' }}. Entries stay in this browser's local storage;
            keys are never stored.
          </p>
        </div>
        <q-toggle
          v-if="username"
          :model-value="enabled"
          color="primary"
          :label="enabled ? 'Journal on' : 'Journal off'"
          aria-label="Enable local governance journal for this account"
          @update:model-value="toggleEnabled"
        />
      </div>

      <div v-if="!username" class="gov-journal__empty">
        Log in via the account menu to keep a local governance journal.
      </div>

      <template v-else>
        <div class="gov-journal__toolbar">
          <q-btn flat dense no-caps color="primary" icon="download" label="Export JSON" :disable="!entries.length" @click="downloadJson" />
          <q-btn flat dense no-caps color="primary" icon="table_view" label="Export CSV" :disable="!entries.length" @click="downloadCsv" />
          <q-btn
            v-if="!confirmClear"
            flat
            dense
            no-caps
            color="red"
            icon="delete_outline"
            label="Clear journal"
            :disable="!entries.length"
            @click="confirmClear = true"
          />
          <template v-else>
            <span class="gov-journal__confirm">Clear all {{ entries.length }} local entries?</span>
            <q-btn unelevated dense no-caps color="red" label="Confirm clear" @click="clearAll" />
            <q-btn flat dense no-caps label="Cancel" @click="confirmClear = false" />
          </template>
        </div>

        <div class="gov-journal__import">
          <q-file
            v-model="importFile"
            outlined
            dense
            accept=".json,application/json"
            label="Import journal JSON"
            class="gov-journal__file"
          />
          <q-btn
            outline
            dense
            no-caps
            color="primary"
            icon="upload"
            label="Import"
            :loading="importing"
            :disable="!importFile"
            @click="importJournal"
          />
        </div>
        <div v-if="importError" class="gov-journal__message is-error" role="alert">{{ importError }}</div>
        <div v-if="importMessage" class="gov-journal__message" role="status">{{ importMessage }}</div>

        <p v-if="!entries.length" class="gov-journal__empty">
          {{ enabled ? 'No governance actions have been logged yet. Queue a vote, proxy change or renewal to record it here.' : 'Turn the journal on to start recording queued governance actions locally.' }}
        </p>
        <ul v-else class="gov-journal__list" aria-label="Local governance journal entries">
          <li v-for="entry in entries" :key="entry.id" class="gov-journal__entry">
            <div class="gov-journal__entry-head">
              <span class="gov-journal__type" :class="'is-' + entry.type">{{ typeLabel(entry.type) }}</span>
              <span class="gov-journal__time">{{ formatTime(entry.timestamp) }}</span>
              <q-badge :color="entry.status === 'queued' ? 'orange' : 'blue-grey-9'" :text-color="entry.status === 'queued' ? 'black' : 'white'">
                {{ statusLabel(entry.status) }}
              </q-badge>
              <q-btn flat round dense size="sm" icon="delete_outline" :aria-label="'Remove journal entry from ' + formatTime(entry.timestamp)" @click="removeEntry(entry)" />
            </div>
            <p class="gov-journal__summary">{{ entry.summary || 'Governance action' }}</p>
            <div class="gov-journal__note">
              <q-input
                :model-value="noteValue(entry)"
                outlined
                dense
                type="textarea"
                autogrow
                maxlength="600"
                :label="'Private note for this entry'"
                :aria-label="'Private note for ' + typeLabel(entry.type) + ' on ' + formatTime(entry.timestamp)"
                @update:model-value="setNoteDraft(entry.id, $event)"
              />
              <div class="gov-journal__note-actions">
                <q-btn flat dense no-caps color="primary" label="Save note" @click="saveNote(entry)" />
                <q-btn v-if="entry.note" flat dense no-caps color="grey" label="Remove note" @click="removeNote(entry)" />
              </div>
            </div>
          </li>
        </ul>
      </template>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.gov-journal {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.gov-journal__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0.9rem 1rem;
}

.gov-journal__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.gov-journal__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.gov-journal__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-weight: 600;
}

.gov-journal__intro,
.gov-journal__empty {
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.gov-journal__toolbar {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.gov-journal__confirm {
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
}

.gov-journal__import {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.gov-journal__file {
  flex: 1 1 240px;
  min-width: 0;
}

.gov-journal__message {
  color: var(--c-positive);
  font-size: var(--fs-2xs);
}

.gov-journal__message.is-error {
  color: var(--c-warning-soft);
}

.gov-journal__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.gov-journal__entry {
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.gov-journal__entry-head {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.gov-journal__type {
  padding: 0.05rem 0.4rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
}

.gov-journal__time {
  flex: 1;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.gov-journal__summary {
  margin: 0.35rem 0 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.gov-journal__note {
  margin-top: 0.4rem;
}

.gov-journal__note-actions {
  display: flex;
  gap: 0.25rem;
  margin-top: 0.2rem;
}
</style>

<script>
import {
  addJournalNote,
  clearJournal,
  exportJournalCsv,
  exportJournalJson,
  importJournalJson,
  isJournalEnabled,
  loadJournal,
  removeJournalEntry,
  removeJournalNote,
  setJournalEnabled
} from 'src/services/governance/governanceJournal'
import { formatDate } from 'src/i18n'

const TYPE_LABELS = {
  'witness-vote': 'Witness vote',
  'proposal-vote': 'Proposal vote',
  'proxy-change': 'Proxy change',
  renewal: 'Renewal'
}

function downloadText (filename, text, mime) {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') return false
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 0)
  return true
}

export default {
  name: 'GovernanceJournal',
  props: {
    account: { type: [Object, String], default: '' }
  },
  data () {
    return {
      enabled: false,
      entries: [],
      noteDrafts: {},
      importFile: null,
      importing: false,
      importError: '',
      importMessage: '',
      confirmClear: false
    }
  },
  computed: {
    username () {
      const fromProp = typeof this.account === 'string' ? this.account : this.account?.name
      const name = String(fromProp || this.$hiveStore.user.username || '').trim().replace(/^@/, '').toLowerCase()
      return name
    }
  },
  watch: {
    username () {
      this.resetMessages()
      this.refresh()
    }
  },
  mounted () {
    this.refresh()
  },
  methods: {
    resetMessages () {
      this.importError = ''
      this.importMessage = ''
      this.importFile = null
      this.confirmClear = false
      this.noteDrafts = {}
    },
    refresh () {
      if (!this.username) {
        this.enabled = false
        this.entries = []
        return
      }
      this.enabled = isJournalEnabled(this.username)
      this.entries = loadJournal(this.username)
      const drafts = {}
      for (const entry of this.entries) {
        drafts[entry.id] = this.noteDrafts[entry.id] !== undefined ? this.noteDrafts[entry.id] : entry.note
      }
      this.noteDrafts = drafts
    },
    toggleEnabled (value) {
      if (!this.username) return
      setJournalEnabled(this.username, value)
      this.refresh()
      this.$q.notify({
        type: value ? 'positive' : 'info',
        message: value
          ? 'Local governance journal enabled for @' + this.username + '.'
          : 'Local governance journal paused. Existing entries stay until cleared.'
      })
    },
    typeLabel (type) {
      return TYPE_LABELS[type] || 'Action'
    },
    statusLabel (status) {
      if (status === 'confirmed') return 'confirmed'
      if (status === 'noted') return 'noted'
      return 'queued'
    },
    formatTime (timestamp) {
      const date = new Date(Number(timestamp))
      if (!Number.isFinite(date.valueOf())) return '—'
      return formatDate(date.toISOString(), { dateStyle: 'medium' }) + ' · ' + date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    },
    noteValue (entry) {
      if (this.noteDrafts[entry.id] !== undefined) return this.noteDrafts[entry.id]
      return entry.note
    },
    setNoteDraft (id, value) {
      this.noteDrafts = { ...this.noteDrafts, [id]: value }
    },
    saveNote (entry) {
      const updated = addJournalNote(this.username, entry.id, this.noteValue(entry))
      if (!updated) {
        this.$q.notify({ type: 'negative', message: 'The note could not be saved.' })
        return
      }
      this.setNoteDraft(entry.id, updated.note)
      this.refresh()
      this.$q.notify({ type: 'positive', message: 'Private note saved locally.' })
    },
    removeNote (entry) {
      const updated = removeJournalNote(this.username, entry.id)
      if (updated) this.setNoteDraft(entry.id, '')
      this.refresh()
      this.$q.notify({ type: 'info', message: 'Private note removed.' })
    },
    removeEntry (entry) {
      if (!removeJournalEntry(this.username, entry.id)) return
      delete this.noteDrafts[entry.id]
      this.refresh()
    },
    clearAll () {
      clearJournal(this.username)
      this.confirmClear = false
      this.noteDrafts = {}
      this.importMessage = ''
      this.importError = ''
      this.refresh()
      this.$q.notify({ type: 'info', message: 'Local governance journal cleared.' })
    },
    downloadJson () {
      if (!this.username) return
      const text = exportJournalJson(this.username)
      if (!downloadText('banksia-governance-journal-' + this.username + '.json', text, 'application/json')) {
        this.$q.notify({ type: 'warning', message: 'File downloads are unavailable in this environment.' })
        return
      }
      this.$q.notify({ type: 'positive', message: 'Journal JSON downloaded.' })
    },
    downloadCsv () {
      if (!this.username) return
      const text = exportJournalCsv(this.username)
      if (!downloadText('banksia-governance-journal-' + this.username + '.csv', text, 'text/csv;charset=utf-8')) {
        this.$q.notify({ type: 'warning', message: 'File downloads are unavailable in this environment.' })
        return
      }
      this.$q.notify({ type: 'positive', message: 'Journal CSV downloaded.' })
    },
    async importJournal () {
      if (!this.username || !this.importFile) return
      this.importing = true
      this.importError = ''
      this.importMessage = ''
      try {
        const payload = typeof this.importFile.text === 'function'
          ? await this.importFile.text()
          : this.importFile
        const result = importJournalJson(this.username, payload)
        if (!result.ok) {
          this.importError = result.error || 'The journal could not be imported.'
          return
        }
        this.importFile = null
        this.noteDrafts = {}
        this.refresh()
        this.importMessage = result.imported
          ? 'Imported ' + result.imported + ' entr' + (result.imported === 1 ? 'y' : 'ies') + (result.skipped ? '; skipped ' + result.skipped + '.' : '.')
          : 'No new entries were found in that file' + (result.skipped ? ' (' + result.skipped + ' skipped).' : '.')
      } catch {
        this.importError = 'The selected file could not be read.'
      } finally {
        this.importing = false
      }
    }
  }
}
</script>
