<template>
  <div class="dw-bar" role="region" :aria-label="$t('dashboardCustomiseBar.regionAria')">
    <div class="dw-bar__main">
      <q-icon name="dashboard_customize" size="18px" aria-hidden="true" />
      <div class="dw-bar__text">
        <strong>{{ $t('dashboardCustomiseBar.editingTitle') }}</strong>
        <span class="dw-bar__summary">{{ summary }}</span>
      </div>
      <div class="dw-bar__tiling" role="group" :aria-label="$t('dashboardCustomiseBar.tilingAria')">
        <button
          type="button"
          class="dw-bar__tiling-btn"
          :class="{ 'is-active': tiling !== 'masonry' }"
          :aria-pressed="tiling !== 'masonry'"
          @click="$emit('tiling', 'rows')"
        >
          <q-icon name="view_stream" size="15px" aria-hidden="true" /> {{ $t('dashboardCustomiseBar.rows') }}
        </button>
        <button
          type="button"
          class="dw-bar__tiling-btn"
          :class="{ 'is-active': tiling === 'masonry' }"
          :aria-pressed="tiling === 'masonry'"
          @click="$emit('tiling', 'masonry')"
        >
          <q-icon name="view_quilt" size="15px" aria-hidden="true" /> {{ $t('dashboardCustomiseBar.masonry') }}
        </button>
      </div>
    </div>

    <div class="dw-bar__actions">
      <q-btn-dropdown ref="layoutsMenu" no-caps flat dense icon="dashboard" :label="$t('dashboardCustomiseBar.layouts')" class="dw-bar__layouts">
        <q-list style="min-width: 300px" role="group" :aria-label="$t('dashboardCustomiseBar.layoutsAria')">
          <q-item-label header>{{ $t('dashboardCustomiseBar.templates') }}</q-item-label>
          <q-item
            v-for="preset in presets"
            :key="preset.id"
            clickable
            @click="loadPreset(preset)"
          >
            <q-item-section avatar>
              <q-icon :name="preset.icon" />
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ preset.label }}</q-item-label>
              <q-item-label caption>{{ preset.description }}</q-item-label>
              <q-item-label caption>
                {{ preset.widgetSummary }}<span v-if="!signedIn && preset.needsAccount" class="text-warning text-weight-medium"> · {{ $t('dashboardCustomiseBar.signInForPersonal') }}</span>
              </q-item-label>
            </q-item-section>
          </q-item>
          <q-separator />
          <q-item-label header>{{ $t('dashboardCustomiseBar.savedLayouts') }}</q-item-label>
          <q-item v-if="!layouts.length">
            <q-item-section class="dw-bar__empty">{{ $t('dashboardCustomiseBar.noSavedLayouts') }}</q-item-section>
          </q-item>
          <q-item
            v-for="entry in layouts"
            :key="entry.id"
            :active="entry.id === activeLayoutId"
          >
            <q-item-section avatar>
              <q-icon :name="entry.tiling === 'masonry' ? 'view_quilt' : 'view_stream'" />
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ entry.label }}</q-item-label>
              <q-item-label caption>{{ $t('dashboardCustomiseBar.widgetCount', { count: entry.widgets.length }) }} · {{ $t(entry.tiling === 'masonry' ? 'dashboardCustomiseBar.masonry' : 'dashboardCustomiseBar.rows') }}</q-item-label>
            </q-item-section>
            <q-item-section side>
              <div class="dw-bar__layout-actions">
                <q-btn flat dense round icon="play_arrow" size="sm" :aria-label="$t('dashboardCustomiseBar.loadLayoutAria', { label: entry.label })" @click="loadLayout(entry)" />
                <q-btn flat dense round icon="edit" size="sm" :aria-label="$t('dashboardCustomiseBar.renameLayoutAria', { label: entry.label })" @click="openRenameDialog(entry)" />
                <q-btn flat dense round icon="delete" size="sm" :aria-label="$t('dashboardCustomiseBar.deleteLayoutAria', { label: entry.label })" @click="confirmDelete(entry)" />
              </div>
            </q-item-section>
          </q-item>
          <q-separator />
          <q-item clickable @click="openSaveDialog">
            <q-item-section avatar><q-icon name="bookmark_add" /></q-item-section>
            <q-item-section>{{ $t('dashboardCustomiseBar.saveCurrentAs') }}</q-item-section>
          </q-item>
          <q-item v-if="activeEntry" clickable @click="updateActiveLayout(activeEntry)">
            <q-item-section avatar><q-icon name="sync" /></q-item-section>
            <q-item-section>{{ $t('dashboardCustomiseBar.updateLayout', { label: activeEntry.label }) }}</q-item-section>
          </q-item>
        </q-list>
      </q-btn-dropdown>
      <q-btn
        no-caps
        flat
        dense
        icon="auto_fix_high"
        :label="$t('dashboardCustomiseBar.autoOptimise')"
        :title="$t('dashboardCustomiseBar.autoOptimiseTitle')"
        @click="$emit('optimise')"
      />
      <q-btn
        no-caps
        flat
        dense
        icon="ios_share"
        :label="$t('dashboardCustomiseBar.share')"
        :title="$t('dashboardCustomiseBar.shareTitle')"
        @click="openExport"
      />
      <q-btn
        no-caps
        flat
        dense
        icon="download"
        :label="$t('dashboardCustomiseBar.import')"
        :title="$t('dashboardCustomiseBar.importTitle')"
        @click="openImport"
      />
      <q-btn
        no-caps
        flat
        dense
        icon="restart_alt"
        :label="$t('dashboardCustomiseBar.resetDefault')"
        class="dw-bar__reset"
        :title="$t('dashboardCustomiseBar.resetDefaultTitle')"
        @click="$emit('reset')"
      />
      <q-btn no-caps flat dense :label="$t('common.cancel')" @click="$emit('cancel')" />
      <q-btn
        no-caps
        unelevated
        color="primary"
        icon="add"
        :label="$t('dashboardCustomiseBar.addWidget')"
        :disable="addDisabled"
        @click="$emit('add')"
      />
      <q-btn
        no-caps
        unelevated
        color="primary"
        icon="check"
        :label="$t('common.save')"
        :disable="!dirty"
        @click="$emit('save')"
      />
    </div>

    <q-dialog v-model="exportOpen">
      <q-card class="dw-share">
        <q-card-section class="dw-share__head">
          <div>
            <div class="home-eyebrow">{{ $t('dashboardCustomiseBar.shareEyebrow') }}</div>
            <h2 class="dw-share__title">{{ $t('dashboardCustomiseBar.shareHeading') }}</h2>
          </div>
          <q-btn flat dense round icon="close" :aria-label="$t('common.close')" v-close-popup />
        </q-card-section>
        <q-card-section class="dw-share__body">
          <p class="dw-share__hint">{{ $t('dashboardCustomiseBar.shareHint') }}</p>
          <q-input
            :model-value="exportText"
            readonly
            outlined
            autogrow
            type="textarea"
            :aria-label="$t('dashboardCustomiseBar.layoutStringAria')"
            class="dw-share__text"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn no-caps color="primary" icon="content_copy" :label="$t('dashboardCustomiseBar.copy')" @click="copyExport" />
          <q-btn no-caps flat :label="$t('pairing.done')" v-close-popup />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="importOpen">
      <q-card class="dw-share">
        <q-card-section class="dw-share__head">
          <div>
            <div class="home-eyebrow">{{ $t('dashboardCustomiseBar.importEyebrow') }}</div>
            <h2 class="dw-share__title">{{ $t('dashboardCustomiseBar.importHeading') }}</h2>
          </div>
          <q-btn flat dense round icon="close" :aria-label="$t('common.close')" v-close-popup />
        </q-card-section>
        <q-card-section class="dw-share__body">
          <p class="dw-share__hint">{{ $t('dashboardCustomiseBar.importHint') }}</p>
          <q-input
            v-model="importText"
            outlined
            autogrow
            type="textarea"
            :label="$t('dashboardCustomiseBar.layoutStringOrJson')"
            :aria-label="$t('dashboardCustomiseBar.layoutStringOrJson')"
            :error="Boolean(importError)"
            :error-message="importError"
            class="dw-share__text"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn no-caps flat :label="$t('common.cancel')" v-close-popup />
          <q-btn no-caps color="primary" icon="download" :label="$t('dashboardCustomiseBar.import')" @click="applyImport" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="saveOpen">
      <q-card class="dw-share">
        <q-card-section class="dw-share__head">
          <div>
            <div class="home-eyebrow">{{ $t('dashboardCustomiseBar.savedLayouts') }}</div>
            <h2 class="dw-share__title">{{ $t('dashboardCustomiseBar.saveHeading') }}</h2>
          </div>
          <q-btn flat dense round icon="close" :aria-label="$t('common.close')" v-close-popup />
        </q-card-section>
        <q-card-section class="dw-share__body">
          <p class="dw-share__hint">{{ $t('dashboardCustomiseBar.saveHint') }}</p>
          <q-input
            v-model="saveLabel"
            outlined
            dense
            :label="$t('dashboardCustomiseBar.layoutName')"
            maxlength="40"
            :aria-label="$t('dashboardCustomiseBar.layoutName')"
            @keyup.enter="confirmSave"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn no-caps flat :label="$t('common.cancel')" v-close-popup />
          <q-btn no-caps color="primary" icon="bookmark_add" :label="$t('common.save')" :disable="!saveLabel.trim()" @click="confirmSave" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="deleteOpen">
      <q-card class="dw-share">
        <q-card-section class="dw-share__head">
          <div>
            <div class="home-eyebrow">{{ $t('dashboardCustomiseBar.savedLayouts') }}</div>
            <h2 class="dw-share__title">{{ $t('dashboardCustomiseBar.deleteHeading') }}</h2>
          </div>
          <q-btn flat dense round icon="close" :aria-label="$t('common.close')" v-close-popup />
        </q-card-section>
        <q-card-section class="dw-share__body">
          <p class="dw-share__hint">
            {{ $t('dashboardCustomiseBar.deleteConfirm', { label: deleteTarget?.label }) }}
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn no-caps flat :label="$t('common.cancel')" v-close-popup />
          <q-btn no-caps color="negative" icon="delete" :label="$t('dashboardCustomiseBar.delete')" @click="confirmDeleteLayout" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="renameOpen">
      <q-card class="dw-share">
        <q-card-section class="dw-share__head">
          <div>
            <div class="home-eyebrow">{{ $t('dashboardCustomiseBar.savedLayouts') }}</div>
            <h2 class="dw-share__title">{{ $t('dashboardCustomiseBar.renameHeading') }}</h2>
          </div>
          <q-btn flat dense round icon="close" :aria-label="$t('common.close')" v-close-popup />
        </q-card-section>
        <q-card-section class="dw-share__body">
          <q-input
            v-model="renameLabel"
            outlined
            dense
            :label="$t('dashboardCustomiseBar.layoutName')"
            maxlength="40"
            :aria-label="$t('dashboardCustomiseBar.newLayoutNameAria')"
            @keyup.enter="confirmRename"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn no-caps flat :label="$t('common.cancel')" v-close-popup />
          <q-btn no-caps color="primary" icon="edit" :label="$t('dashboardCustomiseBar.rename')" :disable="!renameLabel.trim()" @click="confirmRename" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<style scoped>
.dw-bar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
  padding: 0.55rem 0.75rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 35%, transparent);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-bg-deep) 92%, transparent);
  box-shadow: var(--shadow-card);
  color: var(--c-text-soft);
  backdrop-filter: blur(6px);
}

.dw-bar__main {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.dw-bar__main .q-icon {
  color: var(--c-link);
}

.dw-bar__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-size: var(--fs-xs);
  line-height: 1.3;
}

.dw-bar__text strong {
  color: var(--c-text);
  font-weight: 600;
}

.dw-bar__summary {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.dw-bar__tiling {
  display: inline-flex;
  flex: none;
  gap: 0.15rem;
  margin-left: 0.5rem;
  padding: 0.12rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.dw-bar__tiling-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.2rem 0.55rem;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.dw-bar__tiling-btn:hover,
.dw-bar__tiling-btn:focus-visible {
  color: var(--c-link-soft);
}

.dw-bar__tiling-btn.is-active {
  background: color-mix(in srgb, var(--c-link) 18%, transparent);
  color: var(--c-link-soft);
}

.dw-bar__empty {
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.dw-bar__layout-actions {
  display: flex;
  gap: 0.1rem;
}

.dw-bar__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.dw-share {
  width: min(520px, 94vw);
  border-radius: var(--radius-card);
}

.dw-share__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.dw-share__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.dw-share__body {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.dw-share__hint {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.dw-share__text {
  font-family: monospace;
  font-size: var(--fs-2xs);
}

@media (max-width: 599px) {
  .dw-bar {
    align-items: stretch;
  }

  .dw-bar__actions {
    justify-content: flex-end;
  }

  /* Reset and Cancel are secondary; keep the primary pair on one row. */
  .dw-bar__reset {
    margin-right: auto;
  }
}
</style>

<script>
import { DASHBOARD_PRESETS, serialiseLayout, parseLayoutText, widgetMeta } from 'src/services/dashboard/dashboardLayout'
import { t } from 'src/i18n'

export default {
  name: 'DashboardCustomiseBar',
  props: {
    // Widget counts for the summary: one per change type.
    changes: { type: Object, default: () => ({ total: 0 }) },
    dirty: { type: Boolean, default: false },
    // False when every widget is already on the dashboard or it is full.
    addDisabled: { type: Boolean, default: false },
    // The draft layout, so Share can include unsaved changes.
    layout: { type: Array, default: () => [] },
    // Draft tiling mode: rows or masonry.
    tiling: { type: String, default: 'rows' },
    // Named snapshots stored beside the dashboard.
    layouts: { type: Array, default: () => [] },
    activeLayoutId: { type: String, default: '' },
    // Guests see a note when a template includes account-only cards.
    signedIn: { type: Boolean, default: true }
  },
  emits: ['save', 'cancel', 'reset', 'add', 'import', 'tiling', 'optimise', 'load-layout', 'save-layout', 'rename-layout', 'delete-layout', 'apply-preset'],
  data () {
    return {
      exportOpen: false,
      importOpen: false,
      importText: '',
      importError: '',
      saveOpen: false,
      saveLabel: '',
      renameOpen: false,
      renameTarget: null,
      renameLabel: '',
      deleteOpen: false,
      deleteTarget: null
    }
  },
  computed: {
    presets () {
      return DASHBOARD_PRESETS.map(preset => {
        const labels = preset.widgets.map(entry => widgetMeta(entry.type)?.label || entry.type)
        return {
          ...preset,
          needsAccount: preset.widgets.some(entry => widgetMeta(entry.type)?.requiresAccount),
          widgetSummary: labels.slice(0, 3).join(' · ') +
            (labels.length > 3 ? ' ' + t('dashboardCustomiseBar.moreWidgets', { count: labels.length - 3 }) : '')
        }
      })
    },
    activeEntry () {
      return this.layouts.find(entry => entry.id === this.activeLayoutId) || null
    },
    summary () {
      const changes = this.changes || {}
      const parts = []
      if (changes.added) parts.push(t('dashboardCustomiseBar.widgetsAdded', { count: changes.added }))
      if (changes.removed) parts.push(t('dashboardCustomiseBar.widgetsRemoved', { count: changes.removed }))
      if (changes.moved) parts.push(t('dashboardCustomiseBar.orderChanged'))
      if (changes.resized) parts.push(t('dashboardCustomiseBar.widgetsResized', { count: changes.resized }))
      if (changes.configured) parts.push(t('dashboardCustomiseBar.widgetsReconfigured', { count: changes.configured }))
      if (changes.tilingChanged) parts.push(t('dashboardCustomiseBar.tilingChanged'))
      if (changes.layoutChanged) parts.push(t('dashboardCustomiseBar.layoutChanged'))
      return parts.length ? parts.join(' · ') : t('dashboardCustomiseBar.summaryHint')
    },
    exportText () {
      return serialiseLayout(this.layout)
    }
  },
  methods: {
    openExport () {
      this.exportOpen = true
    },
    openImport () {
      this.importText = ''
      this.importError = ''
      this.importOpen = true
    },
    closeLayoutsMenu () {
      if (this.$refs.layoutsMenu?.hide) this.$refs.layoutsMenu.hide()
    },
    loadLayout (entry) {
      this.closeLayoutsMenu()
      this.$emit('load-layout', entry)
    },
    updateActiveLayout (entry) {
      if (!entry) return
      this.closeLayoutsMenu()
      this.$emit('save-layout', { id: entry.id, label: entry.label })
    },
    loadPreset (preset) {
      this.closeLayoutsMenu()
      this.$emit('apply-preset', preset)
    },
    openSaveDialog () {
      this.closeLayoutsMenu()
      this.saveLabel = t('dashboardCustomiseBar.defaultLayoutName', { number: this.layouts.length + 1 })
      this.saveOpen = true
    },
    confirmSave () {
      const label = this.saveLabel.trim()
      if (!label) return
      this.$emit('save-layout', { label })
      this.saveOpen = false
    },
    openRenameDialog (entry) {
      this.closeLayoutsMenu()
      this.renameTarget = entry
      this.renameLabel = entry.label
      this.renameOpen = true
    },
    confirmRename () {
      const label = this.renameLabel.trim()
      if (!label || !this.renameTarget) return
      this.$emit('rename-layout', { layout: this.renameTarget, label })
      this.renameOpen = false
      this.renameTarget = null
    },
    confirmDelete (entry) {
      this.closeLayoutsMenu()
      this.deleteTarget = entry
      this.deleteOpen = true
    },
    confirmDeleteLayout () {
      if (!this.deleteTarget) return
      this.$emit('delete-layout', this.deleteTarget)
      this.deleteOpen = false
      this.deleteTarget = null
    },
    async copyExport () {
      try {
        await navigator.clipboard.writeText(this.exportText)
        this.$q.notify({ type: 'positive', message: t('dashboardCustomiseBar.layoutCopied') })
      } catch {
        this.$q.notify({ type: 'negative', message: t('dashboardCustomiseBar.copyFailed') })
      }
    },
    applyImport () {
      const result = parseLayoutText(this.importText)
      if (result.error) {
        this.importError = result.error
        return
      }
      this.$emit('import', result.layout)
      this.importOpen = false
      this.$q.notify({ type: 'positive', message: t('dashboardCustomiseBar.layoutImported') })
    }
  }
}
</script>
