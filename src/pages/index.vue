<template>
  <q-page class="home-page">
    <div class="home-shell">
      <header class="home-head">
        <div class="home-head__text" :lang="lang">
          <div class="home-head__eyebrow">
            <span class="home-live-dot is-live" aria-hidden="true"></span>
            {{ signedIn ? 'Welcome back, @' + signedInUsername : translate('home.eyebrow') }}
          </div>
          <h1 class="home-head__title">{{ translate('home.title') }}</h1>
          <p class="home-head__tagline">
            {{ translate('home.tagline') }}
          </p>
        </div>

        <nav class="home-links" :lang="lang" aria-label="Quick links">
          <router-link class="home-link" to="/front">
            <q-icon name="dynamic_feed" size="16px" aria-hidden="true" /> {{ translate('home.links.front') }}
          </router-link>
          <router-link class="home-link" to="/created">
            <q-icon name="explore" size="16px" aria-hidden="true" /> {{ translate('home.links.browse') }}
          </router-link>
          <router-link v-if="!signedIn" class="home-link" to="/start">
            <q-icon name="school" size="16px" aria-hidden="true" /> Start here
          </router-link>
          <router-link class="home-link" to="/blogs">
            <q-icon name="rss_feed" size="16px" aria-hidden="true" /> {{ translate('home.links.blogs') }}
          </router-link>
          <router-link class="home-link" to="/shorts">
            <q-icon name="bolt" size="16px" aria-hidden="true" /> {{ translate('home.links.shorts') }}
          </router-link>
          <router-link class="home-link" to="/blocks">
            <q-icon name="view_agenda" size="16px" aria-hidden="true" /> {{ translate('home.links.blocks') }}
          </router-link>
          <router-link class="home-link" to="/witnesses">
            <q-icon name="how_to_vote" size="16px" aria-hidden="true" /> {{ translate('home.links.witnesses') }}
          </router-link>
          <router-link class="home-link" to="/markets">
            <q-icon name="show_chart" size="16px" aria-hidden="true" /> {{ translate('home.links.markets') }}
          </router-link>
          <router-link class="home-link" to="/proposals">
            <q-icon name="account_balance" size="16px" aria-hidden="true" /> {{ translate('home.links.proposals') }}
          </router-link>
          <button
            v-if="!editing"
            type="button"
            class="home-customise"
            @click="startEditing"
          >
            <q-icon name="dashboard_customize" size="16px" aria-hidden="true" />
            {{ translate('home.links.customise') }}
          </button>
        </nav>
      </header>

      <guest-welcome :signed-in="signedIn" :hidden="editing" />
      <wrapped-season-banner v-if="!editing" />

      <dashboard-customise-bar
        v-if="editing"
        :changes="draftSummary"
        :dirty="dirty"
        :add-disabled="available === 0"
        :layout="draft"
        :tiling="draftTiling"
        :layouts="savedLayouts"
        :active-layout-id="draftLayoutId"
        :signed-in="signedIn"
        @save="saveDraft"
        @cancel="cancelEditing"
        @reset="resetToDefault"
        @add="drawerOpen = true"
        @import="importLayout"
        @tiling="setDraftTiling"
        @optimise="optimiseDraft"
        @load-layout="loadNamedLayout"
        @save-layout="saveNamedLayout"
        @rename-layout="renameNamedLayout"
        @delete-layout="deleteNamedLayout"
        @apply-preset="applyPreset"
      />

      <dashboard-setup-prompt
        v-if="setupPromptVisible"
        @apply="useStarterLayout"
        @dismiss="dismissSetupPrompt"
      />

      <q-card v-if="!editing && widgets.length === 0" flat bordered class="q-pa-md" aria-labelledby="home-empty-title">
        <div class="row wrap items-center q-gutter-md">
          <q-icon name="dashboard_customize" size="30px" aria-hidden="true" />
          <div class="col">
            <h2 id="home-empty-title" class="home-panel__title">Your dashboard is empty</h2>
            <p class="text-body2 q-mt-xs q-mb-none">
              Add a widget or start from a ready-made layout. You can drag, resize
              and rename cards once you are editing.
            </p>
          </div>
          <div class="row items-center q-gutter-sm">
            <q-btn no-caps unelevated color="primary" icon="add" label="Add a widget" @click="startEditingAndAdd" />
            <q-btn flat no-caps icon="dashboard" label="Customise" @click="startEditing" />
            <q-btn flat no-caps icon="restart_alt" label="Use the default" @click="restoreDefaultNow" />
          </div>
        </div>
      </q-card>

      <dashboard-grid
        :class="{ 'home-editing': editing }"
        :widgets="gridWidgets"
        :signed-in="signedIn"
        :masonry="gridMasonry"
        :editing="editing"
        :packed="!editing"
        @move-to="onMoveTo"
        @remove="onRemove"
        @width-step="onWidthStep"
        @configure="openConfigure"
      />

      <add-widget-drawer
        v-model="drawerOpen"
        :layout="draft"
        :signed-in="signedIn"
        @add="addWidget"
      />

      <widget-settings-dialog
        v-model="configureOpen"
        :widget="configureWidget"
        @save="applyConfigure"
      />
    </div>
  </q-page>
</template>

<style scoped>
.home-page {
  padding-bottom: var(--space-6);
}

.home-shell {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.home-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.home-head__text {
  min-width: 0;
}

.home-head__eyebrow {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.home-head__title {
  margin: 0.25rem 0 0.3rem;
  font-size: clamp(1.6rem, 3vw, 2.1rem);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.02em;
}

.home-head__tagline {
  max-width: 680px;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.home-links {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem 0.9rem;
  padding-bottom: 0.2rem;
}

.home-link {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  text-decoration: none;
}

.home-link:hover {
  color: var(--c-link-hover);
}

.home-customise {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.22rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-muted);
  font: inherit;
  font-size: var(--fs-xs);
  cursor: pointer;
}

.home-customise:hover,
.home-customise:focus-visible {
  border-color: color-mix(in srgb, var(--c-link) 45%, transparent);
  background: color-mix(in srgb, var(--c-link) 10%, transparent);
  color: var(--c-link-soft);
}

@media (max-width: 599px) {
  .home-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .home-head {
    margin-bottom: var(--space-3);
  }

  .home-head__title {
    font-size: var(--fs-xl);
  }

  .home-links {
    gap: 0.35rem 0.7rem;
  }
}
</style>

<script>
import AddWidgetDrawer from 'components/dashboard/AddWidgetDrawer.vue'
import DashboardCustomiseBar from 'components/dashboard/DashboardCustomiseBar.vue'
import DashboardGrid from 'components/dashboard/DashboardGrid.vue'
import DashboardSetupPrompt from 'components/dashboard/DashboardSetupPrompt.vue'
import WidgetSettingsDialog from 'components/dashboard/WidgetSettingsDialog.vue'
import GuestWelcome from 'components/onboarding/GuestWelcome.vue'
import WrappedSeasonBanner from 'components/wrapped/WrappedSeasonBanner.vue'
import {
  DEFAULT_LAYOUT,
  LOGGED_IN_STARTER_LAYOUT,
  buildLayout,
  moveWidget,
  normaliseLayout,
  isDefaultLayout,
  optimiseLayout,
  removeWidget,
  stepWidgetWidth
} from 'src/services/dashboard/dashboardLayout'
import {
  addWidgetToLayout,
  availableWidgetCount,
  draftChanges,
  draftWidgets,
  isDirtyDraft,
  updateWidgetSettings
} from 'src/services/dashboard/dashboardEditing'
import { setPageMeta, BASE_URL, SITE_NAME } from 'src/utils/pageMeta'
import { localeTag, t } from 'src/i18n'
import { pruneSnapshots } from 'src/services/snapshots'

export default {
  name: 'Home',
  components: { DashboardGrid, DashboardCustomiseBar, AddWidgetDrawer, DashboardSetupPrompt, WidgetSettingsDialog, GuestWelcome, WrappedSeasonBanner },
  data () {
    return {
      // Edit mode works on a copy; Save applies it, Cancel throws it away.
      draft: [],
      // Layout the draft started from, for the change summary.
      draftBase: [],
      // Tiling and named layout are part of the draft too, so Cancel reverts
      // them along with the widgets.
      draftTiling: 'rows',
      draftLayoutId: '',
      drawerOpen: false,
      configureOpen: false,
      configureWidget: null
    }
  },
  computed: {
    lang () {
      return localeTag()
    },
    widgets () {
      return this.$hiveStore.dashboard.widgets
    },
    editing () {
      return this.$hiveStore.dashboard.editing
    },
    tiling () {
      return this.$hiveStore.dashboard.tiling || 'rows'
    },
    savedLayouts () {
      return this.$hiveStore.dashboard.layouts || []
    },
    setupPromptVisible () {
      const dashboard = this.$hiveStore.dashboard
      return Boolean(
        this.signedIn &&
        !this.editing &&
        dashboard.setupPromptVisible &&
        !dashboard.customised
      )
    },
    signedIn () {
      return Boolean(this.$hiveStore.user.username)
    },
    signedInUsername () {
      return this.$hiveStore.user.username || ''
    },
    draftSummary () {
      return {
        ...draftChanges(this.draft, this.draftBase),
        tilingChanged: this.draftTiling !== this.tiling,
        layoutChanged: this.draftLayoutId !== (this.$hiveStore.dashboard.activeLayoutId || '')
      }
    },
    dirty () {
      return isDirtyDraft(this.draft, this.draftBase) ||
        this.draftTiling !== this.tiling ||
        this.draftLayoutId !== (this.$hiveStore.dashboard.activeLayoutId || '')
    },
    gridWidgets () {
      return this.editing ? this.draft : this.widgets
    },
    gridMasonry () {
      return (this.editing ? this.draftTiling : this.tiling) === 'masonry'
    },
    available () {
      const base = this.editing ? this.draft : this.widgets
      return availableWidgetCount(base, { signedIn: this.signedIn })
    }
  },
  watch: {
    '$hiveStore.user.username' () {
      // An identity switch mid-edit must not let Save write one account's draft
      // into the other account's layout.
      if (this.$hiveStore.dashboard.editing || this.draft.length) this.finishEditing()
    }
  },
  mounted () {
    setPageMeta({
      title: 'Banksia — Hive block explorer',
      description: 'Explore the Hive blockchain: live blocks, accounts, posts, witnesses, proposals, HBD, markets and API nodes.',
      url: '/',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: SITE_NAME,
          url: BASE_URL + '/',
          potentialAction: {
            '@type': 'SearchAction',
            target: BASE_URL + '/search?q={search_term_string}',
            'query-input': 'required name=search_term_string'
          }
        },
        {
          '@context': 'https://schema.org',
          '@type': 'Organization',
          name: SITE_NAME,
          url: BASE_URL + '/',
          logo: BASE_URL + '/statics/app-logo-banksia-128x128.png'
        }
      ]
    })
    // Browse feeds save their own first-page snapshots. Prune expired keys on
    // the landing page so repeat visits cannot fill the origin quota.
    const prune = () => pruneSnapshots()
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(prune, { timeout: 4000 })
    }
  },
  methods: {
    translate (key) {
      return t(key)
    },
    startEditing () {
      this.draftBase = draftWidgets(this.widgets)
      this.draft = draftWidgets(this.widgets)
      this.draftTiling = this.tiling
      this.draftLayoutId = this.$hiveStore.dashboard.activeLayoutId || ''
      this.$hiveStore.setDashboardEditing(true)
    },
    setDraftTiling (value) {
      this.draftTiling = value === 'masonry' ? 'masonry' : 'rows'
    },
    saveDraft () {
      const customised = this.draftTiling !== 'masonry' ||
        Boolean(this.draftLayoutId) ||
        !isDefaultLayout(this.draft)
      this.$hiveStore.applyDashboardWidgets(this.draft, {
        customised,
        tiling: this.draftTiling,
        activeLayoutId: this.draftLayoutId
      })
      // A layout that is already named follows edits made in the editor.
      if (this.draftLayoutId) {
        this.$hiveStore.updateDashboardLayout(this.draftLayoutId, {
          widgets: this.draft,
          tiling: this.draftTiling
        })
      }
      this.finishEditing()
    },
    cancelEditing () {
      this.draft = []
      this.draftBase = []
      this.draftTiling = 'rows'
      this.draftLayoutId = ''
      this.$hiveStore.setDashboardEditing(false)
    },
    resetToDefault () {
      this.draft = buildLayout(this.signedIn ? LOGGED_IN_STARTER_LAYOUT : DEFAULT_LAYOUT)
      this.draftTiling = 'masonry'
      this.draftLayoutId = ''
      this.$q.notify({ type: 'info', message: 'Default layout loaded — review it, then press Save' })
    },
    restoreDefaultNow () {
      this.$hiveStore.resetDashboard()
      this.$q.notify({ type: 'positive', message: 'Default layout restored' })
    },
    startEditingAndAdd () {
      this.startEditing()
      this.drawerOpen = true
    },
    useStarterLayout () {
      this.$hiveStore.applyDashboardPreset(LOGGED_IN_STARTER_LAYOUT)
      this.dismissSetupPrompt()
    },
    dismissSetupPrompt () {
      this.$hiveStore.dismissDashboardSetupPrompt(this.$hiveStore.user.username)
    },
    finishEditing () {
      this.draft = []
      this.draftBase = []
      this.draftTiling = 'rows'
      this.draftLayoutId = ''
      this.drawerOpen = false
      this.$hiveStore.setDashboardEditing(false)
    },
    optimiseDraft () {
      this.draft = optimiseLayout(this.draft)
      this.$q.notify({ type: 'positive', message: 'Layout optimized — review it, then press Save' })
    },
    loadNamedLayout (layout) {
      if (!layout) return
      this.draft = draftWidgets(layout.widgets)
      this.draftTiling = layout.tiling || 'rows'
      this.draftLayoutId = layout.id
      this.$q.notify({ type: 'info', message: 'Loaded "' + layout.label + '" — press Save to apply' })
    },
    applyPreset (preset) {
      if (!preset) return
      this.draft = draftWidgets(buildLayout(preset.widgets))
      this.draftTiling = preset.tiling === 'masonry' ? 'masonry' : 'rows'
      this.draftLayoutId = ''
      this.$q.notify({ type: 'info', message: 'Loaded "' + preset.label + '" — press Save to apply' })
    },
    saveNamedLayout ({ label = '', id = '' } = {}) {
      const layoutId = this.$hiveStore.saveDashboardLayout(label, {
        widgets: this.draft,
        tiling: this.draftTiling,
        id
      })
      this.draftLayoutId = layoutId
      this.$q.notify({ type: 'positive', message: 'Saved layout "' + label + '"' })
    },
    renameNamedLayout ({ layout, label } = {}) {
      if (!layout) return
      this.$hiveStore.renameDashboardLayout(layout.id, label)
      this.$q.notify({ type: 'positive', message: 'Renamed layout to "' + label + '"' })
    },
    deleteNamedLayout (layout) {
      if (!layout) return
      this.$hiveStore.deleteDashboardLayout(layout.id)
      if (this.draftLayoutId === layout.id) this.draftLayoutId = ''
      this.$q.notify({ type: 'info', message: 'Deleted layout "' + layout.label + '"' })
    },
    onMoveTo ({ widget, to }) {
      this.draft = moveWidget(this.draft, widget.id, to)
    },
    openConfigure (widget) {
      this.configureWidget = widget
      this.configureOpen = true
    },
    applyConfigure ({ widget, settings }) {
      // The dialog sends the complete sanitised settings (and Reset to
      // defaults sends the registry defaults), so replace rather than keep
      // removed keys such as a cleared coin list or reset compact flag.
      this.draft = updateWidgetSettings(this.draft, widget.id, settings, { replace: true })
    },
    onRemove (widget) {
      this.draft = removeWidget(this.draft, widget.id)
    },
    addWidget (type) {
      this.draft = addWidgetToLayout(this.draft, type)
    },
    importLayout (layout) {
      this.draft = normaliseLayout(layout)
    },
    onWidthStep ({ widget, direction }) {
      this.draft = stepWidgetWidth(this.draft, widget.id, direction)
    }
  }
}
</script>
