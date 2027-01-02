<template>
  <q-btn
    flat
    dense
    no-caps
    icon="filter_alt"
    :label="$q.screen.gt.xs ? $t('feedFilters.buttonLabel') : ''"
    :aria-label="buttonAriaLabel || $t('feedFilters.ariaLabel')"
    :class="{ 'feed-filter--active': hasActiveFilters }"
  >
    <q-badge v-if="hasActiveFilters" color="primary" floating>{{ activeFilterCount }}</q-badge>
    <q-popup-proxy>
      <q-card class="feed-filter-card">
        <q-card-section>
          <div class="feed-filter-card__head">
            <div>
              <div class="feed-filter-card__title">{{ $t('feedFilters.title') }}</div>
              <div class="feed-filter-card__hint">{{ $t('feedFilters.hint') }}</div>
            </div>
            <q-btn flat dense round icon="close" :aria-label="$t('feedFilters.closeAria')" v-close-popup />
          </div>

          <q-list dense class="feed-filter-list">
            <q-item>
              <q-item-section>
                <q-item-label>{{ $t('feedFilters.hideVoted') }}</q-item-label>
                <q-item-label v-if="!loggedInUser" caption>{{ $t('feedFilters.hideVotedGuest') }}</q-item-label>
              </q-item-section>
              <q-item-section side><q-toggle :model-value="filter.hideVoted" dense color="primary" :aria-label="$t('feedFilters.hideVoted')" :disable="!loggedInUser" @update:model-value="value => setFilter('hideVoted', value)" /></q-item-section>
            </q-item>
            <q-item>
              <q-item-section><q-item-label>{{ $t('feedFilters.hideReblogs') }}</q-item-label></q-item-section>
              <q-item-section side><q-toggle :model-value="filter.hideReblogs" dense color="primary" :aria-label="$t('feedFilters.hideReblogs')" @update:model-value="value => setFilter('hideReblogs', value)" /></q-item-section>
            </q-item>
            <q-item>
              <q-item-section><q-item-label>{{ $t('feedFilters.hidePinned') }}</q-item-label></q-item-section>
              <q-item-section side><q-toggle :model-value="filter.hidePinned" dense color="primary" :aria-label="$t('feedFilters.hidePinned')" @update:model-value="value => setFilter('hidePinned', value)" /></q-item-section>
            </q-item>
            <q-item>
              <q-item-section><q-item-label>{{ $t('feedFilters.hideMuted') }}</q-item-label></q-item-section>
              <q-item-section side><q-toggle :model-value="filter.hideHidden" dense color="primary" :aria-label="$t('feedFilters.hideMuted')" @update:model-value="value => setFilter('hideHidden', value)" /></q-item-section>
            </q-item>
            <q-item>
              <q-item-section><q-item-label>{{ $t('feedFilters.hideModerated') }}</q-item-label></q-item-section>
              <q-item-section side><q-toggle :model-value="filter.hideGray" dense color="primary" :aria-label="$t('feedFilters.hideModerated')" @update:model-value="value => setFilter('hideGray', value)" /></q-item-section>
            </q-item>
            <q-item>
              <q-item-section>
                <q-item-label>{{ $t('feedFilters.hideSeen') }}</q-item-label>
                <q-item-label caption>{{ $t('feedFilters.hideSeenCaption') }}</q-item-label>
              </q-item-section>
              <q-item-section side><q-toggle :model-value="filter.hideSeen" dense color="primary" :aria-label="$t('feedFilters.hideSeen')" @update:model-value="value => setFilter('hideSeen', value)" /></q-item-section>
            </q-item>
            <q-item>
              <q-item-section><q-item-label>{{ $t('feedFilters.hideRewards') }}</q-item-label></q-item-section>
              <q-item-section side><q-toggle :model-value="filter.hideRewardsFilter" dense color="primary" :aria-label="$t('feedFilters.hideRewards')" @update:model-value="value => setFilter('hideRewardsFilter', value)" /></q-item-section>
            </q-item>
          </q-list>

          <div class="feed-filter-card__ai">
            <q-select
              :model-value="filter.aiDisclosure || 'any'"
              :options="aiDisclosureOptions"
              dense
              outlined
              options-dense
              emit-value
              map-options
              :label="$t('feedFilters.aiDisclosure')"
              :aria-label="$t('feedFilters.aiDisclosureAria')"
              @update:model-value="value => setFilter('aiDisclosure', value)"
            />
            <p class="feed-filter-card__hint">{{ $t('feedFilters.aiDisclosureHint') }}</p>
          </div>

          <div class="feed-filter-card__range">
            <q-input
              :model-value="filter.hideRewardsBelow"
              type="number"
              dense
              outlined
              :label="$t('feedFilters.minHbd')"
              :disable="!filter.hideRewardsFilter"
              @update:model-value="value => setRewardBound('hideRewardsBelow', value)"
            />
            <q-input
              :model-value="filter.hideRewardsAbove"
              type="number"
              dense
              outlined
              :label="$t('feedFilters.maxHbd')"
              :disable="!filter.hideRewardsFilter"
              @update:model-value="value => setRewardBound('hideRewardsAbove', value)"
            />
          </div>

          <div class="feed-filter-card__tags">
            <div class="feed-filter-card__tags-head">
              <span>{{ $t('feedFilters.ignoredTags') }}</span>
              <span class="feed-filter-card__hint">{{ $t('feedFilters.ignoredTagsHint') }}</span>
            </div>
            <div class="feed-filter-card__tag-add">
              <q-input
                v-model="newIgnoredTag"
                dense
                outlined
                :label="$t('feedFilters.addTagPlaceholder')"
                :aria-label="$t('feedFilters.addTagPlaceholder')"
                @keyup.enter="addIgnoredTag"
              />
              <q-btn
                unelevated
                no-caps
                color="primary"
                :label="$t('common.add')"
                :disable="!newIgnoredTag.trim()"
                @click="addIgnoredTag"
              />
            </div>
            <div v-if="ignoredTags.length" class="feed-filter-card__tag-list">
              <q-chip
                v-for="tag in ignoredTags"
                :key="tag"
                dense
                removable
                color="grey-9"
                text-color="white"
                @remove="$emit('remove-tag', tag)"
              >
                #{{ tag }}
              </q-chip>
            </div>
            <p v-else class="feed-filter-card__hint">{{ $t('feedFilters.noIgnoredTags') }}</p>
          </div>

          <div class="feed-filter-card__actions">
            <q-btn flat no-caps color="primary" :label="$t('feedFilters.reset')" @click="$emit('reset')" />
            <q-btn unelevated no-caps color="primary" :label="$t('pairing.done')" v-close-popup />
          </div>
        </q-card-section>
      </q-card>
    </q-popup-proxy>
  </q-btn>
</template>

<script>
import { activeFeedFilterCount, defaultFeedFilters } from 'src/services/feed/feedFilters'
import { t } from 'src/i18n'

export default {
  name: 'FeedFilters',
  props: {
    /** Reactive filter state owned by the feed; the dialog edits it in place. */
    filter: { type: Object, default: () => defaultFeedFilters() },
    ignoredTags: { type: Array, default: () => [] },
    loggedInUser: { type: String, default: '' },
    buttonAriaLabel: { type: String, default: '' }
  },
  emits: ['add-tag', 'remove-tag', 'reset', 'update:filter'],
  data () {
    return {
      newIgnoredTag: ''
    }
  },
  computed: {
    aiDisclosureOptions () {
      return [
        { label: t('feedFilters.aiAny'), value: 'any' },
        { label: t('feedFilters.aiHumanOnly'), value: 'human' },
        { label: t('feedFilters.aiAssistedOnly'), value: 'ai' },
        { label: t('feedFilters.aiHideHuman'), value: 'hideHuman' },
        { label: t('feedFilters.aiHideAssisted'), value: 'hideAi' }
      ]
    },
    activeFilterCount () {
      return activeFeedFilterCount(this.filter, this.ignoredTags)
    },
    hasActiveFilters () {
      return this.activeFilterCount > 0
    }
  },
  methods: {
    setFilter (key, value) {
      this.$emit('update:filter', { ...this.filter, [key]: value })
    },
    setRewardBound (key, value) {
      this.setFilter(key, value === '' || value === null ? '' : Number(value))
    },
    addIgnoredTag () {
      const tag = this.newIgnoredTag.trim()
      if (!tag) return
      this.$emit('add-tag', tag)
      this.newIgnoredTag = ''
    }
  }
}
</script>

<style scoped>
.feed-filter--active {
  color: var(--c-link-hover);
}

.feed-filter-card {
  width: min(360px, 92vw);
}

.feed-filter-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: 0.35rem;
}

.feed-filter-card__title {
  font-weight: 600;
}

.feed-filter-card__hint {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.feed-filter-list {
  margin: 0 -0.5rem;
}

.feed-filter-card__ai {
  margin-top: var(--space-2);
}

.feed-filter-card__range {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
  margin-top: 0.5rem;
}

.feed-filter-card__tags {
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
}

.feed-filter-card__tags-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  font-weight: 600;
}

.feed-filter-card__tag-add {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  margin-top: 0.4rem;
}

.feed-filter-card__tag-add .q-field {
  flex: 1;
  min-width: 0;
}

.feed-filter-card__tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  max-height: 8rem;
  margin-top: 0.4rem;
  overflow-y: auto;
}

.feed-filter-card__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: var(--space-3);
}
</style>
