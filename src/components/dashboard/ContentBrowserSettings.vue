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
      :label="$t('contentBrowserSettings.postsSource')"
      :aria-label="$t('contentBrowserSettings.postsSource')"
      @update:model-value="setMode"
    />
    <p class="cb-settings__hint">
      {{ $t('contentBrowserSettings.sourceHint') }}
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
        :label="$t('contentBrowserSettings.networkFeed')"
        :aria-label="$t('contentBrowserSettings.networkFeed')"
        @update:model-value="value => update({ source: value })"
      />
      <p class="cb-settings__hint">{{ $t('contentBrowserSettings.networkFeedHint') }}</p>
    </template>

    <template v-else-if="mode === 'myCommunities'">
      <p class="cb-settings__hint">
        {{ $t('contentBrowserSettings.myCommunitiesHint') }}
      </p>
    </template>

    <template v-else-if="mode === 'account'">
      <q-input
        :model-value="settings.account"
        dense
        outlined
        :label="$t('contentBrowserSettings.accountFeed')"
        :aria-label="$t('contentBrowserSettings.accountFeed')"
        placeholder="ausbitbank"
        :hint="$t('contentBrowserSettings.accountFeedHint')"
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
        :label="$t('contentBrowserSettings.accountFeedType')"
        :aria-label="$t('contentBrowserSettings.accountFeedType')"
        @update:model-value="value => update({ feedSort: value })"
      />
      <p class="cb-settings__hint">{{ accountSortHint }}</p>
    </template>

    <template v-else-if="mode === 'tag'">
      <q-input
        :model-value="settings.tag"
        dense
        outlined
        :label="$t('contentBrowserSettings.communityOrTag')"
        :aria-label="$t('contentBrowserSettings.communityOrTag')"
        placeholder="hive-dev"
        :hint="$t('contentBrowserSettings.communityOrTagHint')"
        @update:model-value="value => update({ tag: value })"
      />
    </template>

    <template v-else>
      <q-input
        :model-value="settings.reference"
        dense
        outlined
        :label="$t('contentBrowserSettings.feedReference')"
        :aria-label="$t('contentBrowserSettings.feedReference')"
        :placeholder="referencePlaceholder"
        :hint="$t('contentBrowserSettings.feedReferenceHint')"
        @update:model-value="value => update({ reference: value })"
      />
      <p class="cb-settings__hint">
        {{ $t('contentBrowserSettings.referenceExamples') }}
      </p>
    </template>

    <div class="cb-settings__summary" aria-live="polite">
      <q-icon name="visibility" size="15px" aria-hidden="true" />
      <span>{{ currentSummary }}</span>
    </div>

    <div class="cb-settings__section">
      <div class="cb-settings__section-title">{{ $t('contentBrowserSettings.display') }}</div>
      <q-input
        :model-value="settings.limit"
        type="number"
        dense
        outlined
        :min="1"
        :max="20"
        :label="$t('contentBrowserSettings.postsToShow')"
        :aria-label="$t('contentBrowserSettings.postsToShow')"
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
        :label="$t('contentBrowserSettings.viewStyle')"
        :aria-label="$t('contentBrowserSettings.viewStyle')"
        @update:model-value="value => update({ view: value })"
      />
      <q-toggle
        :model-value="Boolean(settings.showBody)"
        :label="$t('contentBrowserSettings.showPostText')"
        color="primary"
        dense
        @update:model-value="value => update({ showBody: value })"
      />
      <p class="cb-settings__hint">{{ $t('contentBrowserSettings.showPostTextHint') }}</p>
      <q-toggle
        :model-value="Boolean(settings.showSortToggle)"
        :label="$t('contentBrowserSettings.showSortToggle')"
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
        :label="$t('contentBrowserSettings.autoRefresh')"
        :aria-label="$t('contentBrowserSettings.autoRefresh')"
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
      return [
        { value: 'list', label: this.$t('contentBrowserSettings.viewListRanked') },
        { value: 'compact', label: this.$t('contentBrowserSettings.viewCompact') },
        { value: 'cards', label: this.$t('contentBrowserSettings.viewCards') }
      ]
    },
    refreshOptions () {
      return [
        { value: 0, label: this.$t('contentBrowserSettings.refreshOff') },
        { value: 30, label: this.$t('contentBrowserSettings.refresh30s') },
        { value: 60, label: this.$t('contentBrowserSettings.refresh1m') },
        { value: 300, label: this.$t('contentBrowserSettings.refresh5m') }
      ]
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
      return entry?.hint || this.$t('contentBrowserSettings.accountSortFallback')
    },
    currentSummary () {
      switch (this.mode) {
        case 'account': {
          const account = String(this.settings.account || '').trim()
          const sort = ACCOUNT_FEED_SORTS.find(option => option.value === this.settings.feedSort)
          return this.$t('contentBrowserSettings.summaryAccount', {
            account: account ? '@' + account.replace(/^@/, '') : this.$t('contentBrowserSettings.signedInAccount'),
            sort: sort?.label || this.$t('contentBrowserSettings.defaultSort')
          })
        }
        case 'tag': {
          const tag = String(this.settings.tag || '').replace(/^#/, '').trim()
          return this.$t('contentBrowserSettings.summaryTag', {
            tag: tag ? '#' + tag : this.$t('contentBrowserSettings.chooseTagOrCommunity'),
            source: NETWORK_FEEDS.find(option => option.value === this.settings.source)?.label || this.$t('contentBrowserSettings.trending')
          })
        }
        case 'reference':
          return String(this.settings.reference || '').trim() || this.$t('contentBrowserSettings.pasteHivePath')
        case 'myCommunities':
          return this.$t('contentBrowserSettings.myCommunities')
        default:
          return this.$t('contentBrowserSettings.summaryNetwork', {
            source: NETWORK_FEEDS.find(option => option.value === this.settings.source)?.label || this.$t('contentBrowserSettings.trending')
          })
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
