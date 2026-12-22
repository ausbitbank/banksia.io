<template>
  <div class="cb-settings">
    <q-select
      :model-value="mode"
      :options="modeOptions"
      emit-value
      map-options
      dense
      outlined
      options-dense
      label="Posts source"
      aria-label="Posts source"
      @update:model-value="setMode"
    />
    <p class="cb-settings__hint">
      Choose one source. The widget only uses the fields for that source.
    </p>

    <template v-if="mode === 'network'">
      <q-select
        :model-value="settings.source"
        :options="networkFeedOptions"
        emit-value
        map-options
        dense
        outlined
        options-dense
        label="Network feed"
        aria-label="Network feed"
        @update:model-value="value => update({ source: value })"
      />
      <p class="cb-settings__hint">Trending, newest or hot posts across Hive.</p>
    </template>

    <template v-else-if="mode === 'myCommunities'">
      <p class="cb-settings__hint">
        Merges the communities you subscribe to. Sign in to see your own list.
      </p>
    </template>

    <template v-else-if="mode === 'account'">
      <q-input
        :model-value="settings.account"
        dense
        outlined
        label="Account feed"
        aria-label="Account feed"
        placeholder="ausbitbank"
        hint="Leave blank to use the signed-in account."
        @update:model-value="value => update({ account: value })"
      />
      <q-select
        :model-value="settings.feedSort"
        :options="accountFeedOptions"
        emit-value
        map-options
        dense
        outlined
        options-dense
        label="Account feed type"
        aria-label="Account feed type"
        @update:model-value="value => update({ feedSort: value })"
      />
      <p class="cb-settings__hint">{{ accountSortHint }}</p>
    </template>

    <template v-else-if="mode === 'tag'">
      <q-input
        :model-value="settings.tag"
        dense
        outlined
        label="Community or tag"
        aria-label="Community or tag"
        placeholder="hive-dev"
        hint="A tag such as hive-dev, or a community such as hive-139531. # is optional."
        @update:model-value="value => update({ tag: value })"
      />
    </template>

    <template v-else>
      <q-input
        :model-value="settings.reference"
        dense
        outlined
        label="Feed reference"
        aria-label="Feed reference"
        :placeholder="referencePlaceholder"
        hint="A Hive path. This overrides the other source fields."
        @update:model-value="value => update({ reference: value })"
      />
      <p class="cb-settings__hint">
        Examples: /@ausbitbank/feed, /c/hive-dev, /shorts/threads, /trending.
      </p>
    </template>

    <div class="cb-settings__summary" aria-live="polite">
      <q-icon name="visibility" size="15px" aria-hidden="true" />
      <span>{{ currentSummary }}</span>
    </div>

    <div class="cb-settings__section">
      <div class="cb-settings__section-title">Display</div>
      <q-input
        :model-value="settings.limit"
        type="number"
        dense
        outlined
        :min="1"
        :max="20"
        label="Posts to show"
        aria-label="Posts to show"
        @update:model-value="value => update({ limit: value })"
      />
      <q-select
        :model-value="settings.view"
        :options="viewOptions"
        emit-value
        map-options
        dense
        outlined
        options-dense
        label="View style"
        aria-label="View style"
        @update:model-value="value => update({ view: value })"
      />
      <q-toggle
        :model-value="Boolean(settings.showBody)"
        label="Show post and comment text"
        color="primary"
        dense
        @update:model-value="value => update({ showBody: value })"
      />
      <p class="cb-settings__hint">Read short posts and replies without opening them.</p>
      <q-toggle
        :model-value="Boolean(settings.showSortToggle)"
        label="Show the Trending/New/Hot switcher"
        color="primary"
        dense
        @update:model-value="value => update({ showSortToggle: value })"
      />
      <q-select
        :model-value="settings.pollSeconds"
        :options="refreshOptions"
        emit-value
        map-options
        dense
        outlined
        options-dense
        label="Auto refresh"
        aria-label="Auto refresh"
        @update:model-value="value => update({ pollSeconds: value })"
      />
    </div>
  </div>
</template>

<style scoped>
.cb-settings {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.cb-settings__hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.cb-settings__summary {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.6rem;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 7%, transparent);
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.cb-settings__section {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding-top: 0.55rem;
  border-top: 1px solid var(--border-subtle);
}

.cb-settings__section-title {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
</style>

<script>
import { ACCOUNT_FEED_SORTS, FEED_REFERENCE_PLACEHOLDER } from 'src/services/feed/feedReference'
import { POST_SOURCE_MODE_OPTIONS, POST_SOURCE_OPTIONS } from 'src/services/dashboard/dashboardEditing'

const MODE_VALUES = new Set(POST_SOURCE_MODE_OPTIONS.map(option => option.value))
const NETWORK_FEEDS = POST_SOURCE_OPTIONS.filter(option => option.value !== 'myCommunities')

const VIEW_OPTIONS = [
  { value: 'list', label: 'List with rank and stats' },
  { value: 'compact', label: 'Compact list' },
  { value: 'cards', label: 'Cards' }
]

const REFRESH_OPTIONS = [
  { value: 0, label: 'Off' },
  { value: 30, label: 'Every 30 seconds' },
  { value: 60, label: 'Every minute' },
  { value: 300, label: 'Every 5 minutes' }
]

function rankedSource (source) {
  const value = String(source || '')
  return NETWORK_FEEDS.some(option => option.value === value) ? value : 'trending'
}

export default {
  name: 'ContentBrowserSettings',
  props: {
    modelValue: { type: Object, default: () => ({}) }
  },
  emits: ['update:modelValue'],
  computed: {
    settings () {
      return this.modelValue || {}
    },
    modeOptions () {
      return POST_SOURCE_MODE_OPTIONS
    },
    accountFeedOptions () {
      return ACCOUNT_FEED_SORTS
    },
    networkFeedOptions () {
      return NETWORK_FEEDS
    },
    viewOptions () {
      return VIEW_OPTIONS
    },
    refreshOptions () {
      return REFRESH_OPTIONS
    },
    referencePlaceholder () {
      return FEED_REFERENCE_PLACEHOLDER
    },
    mode () {
      // An explicit mode lets an empty "One account" or "Paste a path" panel
      // stay open while the user fills it in.
      if (MODE_VALUES.has(this.settings.sourceMode)) return this.settings.sourceMode
      if (String(this.settings.reference || '').trim()) return 'reference'
      if (String(this.settings.account || '').trim()) return 'account'
      if (this.settings.source === 'myCommunities') return 'myCommunities'
      if (String(this.settings.tag || '').trim()) return 'tag'
      return 'network'
    },
    accountSortHint () {
      const entry = ACCOUNT_FEED_SORTS.find(option => option.value === this.settings.feedSort)
      return entry?.hint || 'Choose which part of the account to show.'
    },
    currentSummary () {
      switch (this.mode) {
        case 'account': {
          const account = String(this.settings.account || '').trim()
          const sort = ACCOUNT_FEED_SORTS.find(option => option.value === this.settings.feedSort)
          return (account ? '@' + account.replace(/^@/, '') : 'Signed-in account') +
            ' · ' + (sort?.label || 'Blog')
        }
        case 'tag': {
          const tag = String(this.settings.tag || '').replace(/^#/, '').trim()
          return (tag ? '#' + tag : 'Choose a tag or community') + ' · ' +
            (NETWORK_FEEDS.find(option => option.value === this.settings.source)?.label || 'Trending')
        }
        case 'reference':
          return String(this.settings.reference || '').trim() || 'Paste a Hive path'
        case 'myCommunities':
          return 'My communities'
        default:
          return 'Network · ' +
            (NETWORK_FEEDS.find(option => option.value === this.settings.source)?.label || 'Trending')
      }
    }
  },
  methods: {
    update (patch) {
      const next = { ...this.settings, ...patch }
      if ('account' in patch) next.sourceMode = 'account'
      else if ('tag' in patch) next.sourceMode = 'tag'
      else if ('reference' in patch) next.sourceMode = 'reference'
      else if ('source' in patch) next.sourceMode = patch.source === 'myCommunities' ? 'myCommunities' : 'network'
      this.$emit('update:modelValue', next)
    },
    setMode (mode) {
      const current = this.settings
      const next = { ...current, sourceMode: mode }
      if (mode !== 'account') next.account = ''
      if (mode !== 'tag') next.tag = ''
      if (mode !== 'reference') next.reference = ''
      if (mode === 'myCommunities') {
        next.source = 'myCommunities'
      } else if (mode === 'network') {
        next.source = rankedSource(current.source)
      } else if (current.source === 'myCommunities') {
        next.source = 'trending'
      }
      this.$emit('update:modelValue', next)
    }
  }
}
</script>
