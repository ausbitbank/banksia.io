<template>
  <q-page class="search-page">
    <header class="search-head">
      <div class="search-head__text">
        <div class="home-eyebrow">{{ $t('searchPage.eyebrow') }}</div>
        <h1 class="page-title">{{ $t('searchPage.title') }}</h1>
        <p class="page-intro">
          {{ $t('searchPage.intro') }}
        </p>
      </div>
      <div class="search-head__actions">
        <q-btn
          v-if="canSave"
          flat
          no-caps
          :icon="isSaved ? 'bookmark' : 'bookmark_border'"
          :label="isSaved ? $t('searchPage.savedLabel') : $t('searchPage.saveSearch')"
          :aria-pressed="isSaved"
          @click="toggleSavedSearch"
        />
      </div>
    </header>

    <div class="search-bar" role="search">
      <q-input
        ref="qInput"
        v-model="query"
        class="search-bar__input"
        outlined
        dense
        :label="$t('searchPage.inputLabel')"
        :aria-label="$t('searchPage.inputLabel')"
        :placeholder="$t('searchPage.inputPlaceholder')"
        autocomplete="off"
        @keyup.enter="onInputEnter"
        @keydown.down.prevent="onInputArrow(1)"
        @keydown.up.prevent="onInputArrow(-1)"
        @keydown.esc.prevent="onEscape"
      >
        <template #prepend>
          <q-icon name="search" aria-hidden="true" />
        </template>
        <template #append>
          <q-btn v-if="query" flat dense round icon="close" :aria-label="$t('searchPage.clearSearchLabel')" :title="$t('searchPage.clearSearchLabel')" @click="clearSearch" />
          <q-btn flat dense round icon="arrow_forward" :aria-label="$t('searchPage.runSearchLabel')" :title="$t('searchPage.runSearchLabel')" :loading="loading" @click="submit" />
        </template>
      </q-input>
    </div>

    <div
      v-if="operatorChips.length || invalidQueryOperators.length"
      class="search-operators"
      role="group"
      :aria-label="$t('searchPage.operatorsAria')"
    >
      <span class="search-operators__label">{{ $t('searchPage.operatorsLabel') }}</span>
      <button
        v-for="chip in operatorChips"
        :key="chip.id"
        type="button"
        class="search-chip search-chip--active"
        :aria-label="$t('searchPage.removeOperatorAria', { operator: chip.label })"
        @click="removeOperator(chip)"
      >
        {{ chip.label }} <q-icon name="close" size="13px" aria-hidden="true" />
      </button>
      <span v-if="invalidQueryOperators.length" class="search-operators__invalid" role="status">
        {{ $t('searchPage.invalidOperators', { operators: invalidQueryOperators.join(', ') }) }}
      </span>
    </div>

    <nav class="search-tabs" :aria-label="$t('searchPage.resultTypesAria')">
      <button
        v-for="tab in typeTabs"
        :key="tab.value"
        type="button"
        class="search-tab"
        :class="{ 'search-tab--active': filters.type === tab.value }"
        :aria-pressed="filters.type === tab.value"
        @click="setType(tab.value)"
      >
        {{ tab.label }}
        <span v-if="tab.count" class="search-tab__count">{{ tab.count }}</span>
      </button>
    </nav>

    <div class="search-layout">
      <div class="search-main">
        <section v-if="!hasSearchCriteria" class="search-start home-card home-panel" aria-labelledby="search-start-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">{{ $t('searchPage.startHereEyebrow') }}</div>
              <h2 id="search-start-title" class="home-panel__title">{{ $t('searchPage.startHereTitle') }}</h2>
            </div>
          </div>
          <div class="home-panel__body search-start__body">
            <div class="search-chips" role="group" :aria-label="$t('searchPage.examplesAria')">
              <button v-for="example in examples" :key="example.value" type="button" class="search-chip" @click="useExample(example.value)">
                <q-icon :name="example.icon" size="15px" aria-hidden="true" />
                {{ example.label }}
              </button>
            </div>
            <ol class="search-tips">
              <li>{{ $t('searchPage.tipAccount') }}</li>
              <li>{{ $t('searchPage.tipTag', { tag: '#tag', community: 'hive-174578' }) }}</li>
              <li>{{ $t('searchPage.tipPostLink') }}</li>
              <li>{{ $t('searchPage.tipVerify') }}</li>
            </ol>
          </div>
        </section>

        <section class="search-status" aria-live="polite" role="status">
          <template v-if="hasSearchCriteria">
            <template v-if="loading">{{ $t('searchPage.searching') }}</template>
            <div v-else-if="searchError" class="search-status__error" role="alert">
              <q-icon name="cloud_off" size="15px" aria-hidden="true" />
              <span>{{ searchError }}</span>
              <button type="button" class="search-status__retry" @click="submit">{{ $t('common.retry') }}</button>
            </div>
            <template v-else-if="totalCount">
              <template v-if="submittedQuery">{{ $t('searchPage.showingResultsQuery', { count: totalCount, query: submittedQuery }) }}</template>
              <template v-else>{{ $t('searchPage.showingResults', { count: totalCount }) }}</template>
            </template>
            <template v-else-if="hasErrors">{{ $t('searchPage.someErrors') }}</template>
            <template v-else-if="tagSuggestion">
              <template v-if="submittedQuery">{{ $t('searchPage.noResultsTag', { query: submittedQuery, tag: tagSuggestion.tag }) }}</template>
              <template v-else>{{ $t('searchPage.noResultsTagPlain', { tag: tagSuggestion.tag }) }}</template>
            </template>
            <template v-else>
              <template v-if="submittedQuery">{{ $t('searchPage.noResults', { query: submittedQuery }) }}</template>
              <template v-else>{{ $t('searchPage.noResultsPlain') }}</template>
            </template>
          </template>
        </section>

        <div v-if="newSinceCount && !loading" class="search-new" role="status">
          <q-icon name="fiber_new" size="15px" aria-hidden="true" />
          <span>{{ $t('searchPage.newSince', { count: newSinceCount, since: newSinceSince || $t('searchPage.yourSavedSearch') }) }}</span>
          <button type="button" class="search-chip" @click="markNewSinceSeen">{{ $t('searchPage.markAsSeen') }}</button>
        </div>

        <div v-if="hasSearchCriteria && hiddenCount" class="search-hidden-notice" role="status">
          <span>{{ $t('searchPage.hiddenByFilters', { count: hiddenCount }) }}</span>
          <button
            type="button"
            class="search-chip"
            :aria-pressed="showHiddenResults"
            @click="showHiddenResults = !showHiddenResults"
          >
            {{ showHiddenResults ? $t('searchPage.hideFilteredResults') : $t('searchPage.showHidden') }}
          </button>
        </div>

        <section v-if="lightningRoute" class="search-lightning home-card home-panel" aria-labelledby="search-lightning-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">{{ $t('searchPage.lightningEyebrow') }}</div>
              <h2 id="search-lightning-title" class="home-panel__title">{{ lightningRoute.label }}</h2>
            </div>
            <q-badge color="amber-9" text-color="black">v4v.app bridge</q-badge>
          </div>
          <div class="search-lightning__body">
            <div>
              <p>{{ lightningRoute.description }}. {{ $t('searchPage.lightningNote') }}</p>
              <code>{{ lightningValueLabel }}</code>
            </div>
            <q-btn
              unelevated
              no-caps
              color="amber-9"
              text-color="black"
              icon="bolt"
              :label="$t('searchPage.openPayment')"
              :to="lightningRoute.path"
            />
          </div>
        </section>

        <div ref="groupsEl" class="search-groups" @keydown="onGroupsKeydown">
          <section
            v-for="group in visibleGroups"
            :key="group.id"
            class="search-group home-card home-panel"
            :aria-labelledby="'search-group-' + group.id"
          >
            <div class="home-panel__head">
              <div class="search-group__heading">
                <div class="home-eyebrow">{{ group.eyebrow }}</div>
                <h2 :id="'search-group-' + group.id" class="home-panel__title">{{ group.label }}</h2>
              </div>
              <div class="home-panel__actions">
                <span v-if="group.id === 'posts' && result?.semantic?.ok" class="search-semantic-badge">
                  <q-icon name="auto_awesome" size="13px" aria-hidden="true" />
                  {{ $t('searchPage.semanticBadge') }}
                </span>
                <span
                  v-else-if="group.id === 'posts' && result?.semantic?.attempted && !loading"
                  class="search-semantic-note"
                  :title="$t('searchPage.keywordOnlyTitle')"
                >{{ $t('searchPage.keywordOnly') }}</span>
                <button
                  v-if="group.id === 'posts' && group.moreRows"
                  type="button"
                  class="search-more"
                  @click="showMorePosts"
                >{{ group.moreLabel }}</button>
                <button
                  v-else-if="group.id === 'shorts' && !result?.shorts?.done"
                  type="button"
                  class="search-more"
                  :disabled="shortsLoading"
                  @click="loadMoreShorts"
                >{{ shortsLoading ? $t('searchPage.loading') : $t('searchPage.loadMoreShorts') }}</button>
                <router-link v-if="group.more" :to="group.more" class="home-panel__link">{{ $t('searchPage.viewAll') }}</router-link>
              </div>
            </div>
            <div class="home-panel__body">
              <div v-if="group.id === 'shorts'" class="search-shorts__bar">
                <q-select
                  :model-value="shortFormat"
                  :options="shortFormatOptions"
                  emit-value
                  map-options
                  dense
                  outlined
                  :label="$t('searchPage.shortFormatLabel')"
                  :aria-label="$t('searchPage.shortFormatLabel')"
                  @update:model-value="setShortFormat"
                />
              </div>
              <result-list
                :rows="group.rows"
                :active-key="activeKey"
                :empty="group.error || group.empty || $t('searchPage.noGroupMatches')"
                @hover="setActive"
                @open="openRow"
                @show="showResult"
              />
              <p v-if="group.id === 'shorts' && group.warning" class="search-hint" role="status">{{ group.warning }}</p>
              <div v-if="group.error" class="search-group__error" role="status">
                <q-icon name="cloud_off" size="15px" aria-hidden="true" />
                {{ group.error }}
              </div>
            </div>
          </section>
        </div>

        <section v-if="analytics" class="search-analytics home-card home-panel" aria-labelledby="search-analytics-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">{{ $t('searchPage.analyticsEyebrow') }}</div>
              <h2 id="search-analytics-title" class="home-panel__title">{{ analytics.label }}</h2>
            </div>
            <span class="search-analytics__window">{{ $t('searchPage.last14Days') }}</span>
          </div>
          <div class="home-panel__body search-analytics__body">
            <dl class="search-stats">
              <div class="search-stat">
                <dt>{{ $t('searchPage.analyticsPosts') }}</dt>
                <dd>{{ analytics.posts }}</dd>
              </div>
              <div class="search-stat">
                <dt>{{ $t('searchPage.analyticsAuthors') }}</dt>
                <dd>{{ analytics.authors }}</dd>
              </div>
              <div class="search-stat">
                <dt>{{ $t('searchPage.analyticsPostsPerDay') }}</dt>
                <dd>{{ analytics.postsPerDay }}</dd>
              </div>
              <div class="search-stat">
                <dt>{{ $t('searchPage.analyticsMedianPayout') }}</dt>
                <dd>{{ formatHbd(analytics.medianPayout) }}</dd>
              </div>
              <div class="search-stat">
                <dt>{{ $t('searchPage.analyticsTopDecile') }}</dt>
                <dd>{{ analytics.topDecileShare }}%</dd>
              </div>
              <div class="search-stat">
                <dt>{{ $t('searchPage.analyticsComments') }}</dt>
                <dd>{{ analytics.comments }}</dd>
              </div>
            </dl>

            <div class="search-cadence" role="img" :aria-label="$t('searchPage.postingCadenceAria', { summary: cadenceSummary })">
              <span
                v-for="day in analytics.cadence"
                :key="day.key"
                class="search-cadence__bar"
                :style="{ height: cadenceHeight(day.count) + '%' }"
                :title="$t('searchPage.cadenceBarTitle', { day: day.label, count: day.count })"
              />
            </div>

            <div class="search-analytics__columns">
              <div v-if="analytics.topAuthors.length">
                <h3 class="search-subhead">{{ $t('searchPage.topAuthors') }}</h3>
                <ul class="search-author-list">
                  <li v-for="author in analytics.topAuthors" :key="author.author">
                    <button type="button" class="search-author" @click="filterAuthor(author.author)">
                      @{{ author.author }}
                      <span>{{ $t('searchPage.authorPosts', { count: author.posts, payout: formatHbd(author.payout) }) }}</span>
                    </button>
                  </li>
                </ul>
              </div>
              <div v-if="analytics.relatedTags.length">
                <h3 class="search-subhead">{{ $t('searchPage.relatedTags') }}</h3>
                <div class="search-chips">
                  <button
                    v-for="tag in analytics.relatedTags"
                    :key="tag.tag"
                    type="button"
                    class="search-chip"
                    @click="filterTag(tag.tag)"
                  >
                    #{{ tag.tag }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section v-if="recommendedAuthors.length" class="search-authors home-card home-panel" aria-labelledby="search-authors-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">{{ $t('searchPage.authorsEyebrow') }}</div>
              <h2 id="search-authors-title" class="home-panel__title">{{ $t('searchPage.authorsTitle') }}</h2>
            </div>
          </div>
          <div class="home-panel__body search-authors__body">
            <p class="search-authors__hint">{{ $t('searchPage.authorsHint') }}</p>
            <div class="search-chips">
              <button
                v-for="account in recommendedAuthors"
                :key="account"
                type="button"
                class="search-chip"
                @click="filterAuthor(account)"
              >
                @{{ account }}
              </button>
            </div>
          </div>
        </section>

        <section v-if="savedSearches.length" class="search-saved home-card home-panel" aria-labelledby="search-saved-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">{{ $t('searchPage.onDeviceEyebrow') }}</div>
              <h2 id="search-saved-title" class="home-panel__title">{{ $t('searchPage.savedSearchesTitle') }}</h2>
            </div>
          </div>
          <div class="home-panel__body search-saved__body">
            <ul class="search-saved__list">
              <li
                v-for="saved in savedSearches"
                :key="saved.url"
                class="search-saved__item"
                :class="{ 'search-saved__item--current': saved.url === currentUrl }"
              >
                <router-link :to="saved.url" class="search-saved__link">
                  <q-icon name="bookmark" size="15px" aria-hidden="true" />
                  <span class="search-saved__label">{{ saved.label }}</span>
                  <span class="search-saved__meta">{{ saved.description }}</span>
                </router-link>
                <span v-if="newSinceCount && saved.url === newSinceUrl" class="search-saved__new">{{ $t('searchPage.newCount', { count: newSinceCount }) }}</span>
                <q-btn
                  flat
                  dense
                  round
                  size="sm"
                  icon="delete_outline"
                  color="red-4"
                  :aria-label="$t('searchPage.removeSavedSearchAria', { label: saved.label })"
                  :title="$t('searchPage.removeSavedSearchTitle')"
                  @click="removeSavedSearch(saved.url)"
                />
              </li>
            </ul>
            <div class="search-saved__actions">
              <q-btn flat dense no-caps icon="archive" :label="$t('searchPage.exportSavedSearches')" @click="exportSavedSearches" />
              <q-btn flat dense no-caps icon="upload_file" :label="$t('searchPage.importButton')" @click="triggerSavedImport" />
              <input ref="savedImport" type="file" accept="application/json,.json" class="search-file-input" :aria-label="$t('searchPage.importFileAria')" @change="onSavedImport" />
            </div>
          </div>
        </section>
      </div>

      <aside class="search-side" :aria-label="$t('searchPage.filtersAria')">
        <section class="home-card home-panel" aria-labelledby="search-sort-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">{{ $t('searchPage.orderEyebrow') }}</div>
              <h2 id="search-sort-title" class="home-panel__title">{{ $t('searchPage.sortWindowTitle') }}</h2>
            </div>
          </div>
          <div class="home-panel__body search-fields">
            <fieldset class="search-fieldset">
              <legend class="search-legend">{{ $t('searchPage.sortPosts') }}</legend>
              <div class="search-options" role="group" :aria-label="$t('searchPage.sortPosts')">
                <button
                  v-for="option in sortOptions"
                  :key="option.value"
                  type="button"
                  class="search-option"
                  :class="{ 'search-option--active': filters.sort === option.value }"
                  :aria-pressed="filters.sort === option.value"
                  @click="setSort(option.value)"
                >
                  <span class="search-option__label">{{ option.label }}</span>
                  <span class="search-option__hint">{{ option.description }}</span>
                </button>
              </div>
            </fieldset>
            <q-select
              :model-value="filters.period"
              :options="periodOptions"
              emit-value
              map-options
              dense
              outlined
              :label="$t('searchPage.postingWindow')"
              :aria-label="$t('searchPage.postingWindow')"
              @update:model-value="setPeriod"
            />
            <div class="search-smart">
              <q-toggle
                :model-value="filters.smart"
                :label="$t('searchPage.smartSearch')"
                color="primary"
                :aria-label="$t('searchPage.smartSearchAria')"
                @update:model-value="setSmart"
              />
              <p class="search-smart__hint">
                {{ $t('searchPage.smartHint') }}
              </p>
            </div>
          </div>
        </section>

        <section v-if="facets || hasFilters" class="home-card home-panel" aria-labelledby="search-facet-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">{{ $t('searchPage.narrowDownEyebrow') }}</div>
              <h2 id="search-facet-title" class="home-panel__title">{{ facetTitle }}</h2>
            </div>
            <div v-if="hasFilters" class="home-panel__actions">
              <q-btn flat dense no-caps :label="$t('searchPage.clearButton')" @click="clearAllFilters" />
            </div>
          </div>
          <div class="home-panel__body search-fields">
            <div v-if="facets?.tags?.length">
              <h3 class="search-subhead">{{ $t('searchPage.tags') }}</h3>
              <div class="search-chips">
                <button
                  v-for="tag in facets.tags"
                  :key="tag.value"
                  type="button"
                  class="search-chip"
                  :class="{ 'search-chip--active': filters.tags.includes(tag.value) }"
                  :aria-pressed="filters.tags.includes(tag.value)"
                  @click="filterTag(tag.value, { toggle: true })"
                >
                  #{{ tag.value }}
                </button>
              </div>
            </div>
            <div v-if="facets?.communities?.length">
              <h3 class="search-subhead">{{ $t('searchPage.communities') }}</h3>
              <div class="search-chips">
                <button
                  v-for="community in facets.communities"
                  :key="community.value"
                  type="button"
                  class="search-chip"
                  :class="{ 'search-chip--active': filters.communities.includes(community.value) }"
                  :aria-pressed="filters.communities.includes(community.value)"
                  @click="filterCommunity(community.value)"
                >
                  {{ communityLabel(community.value) }}
                </button>
              </div>
            </div>
            <div v-if="hasFilters" class="search-active-filters">
              <h3 class="search-subhead">{{ $t('searchPage.activeFilters') }}</h3>
              <div class="search-chips">
                <button
                  v-for="tag in filters.tags"
                  :key="'active-tag-' + tag"
                  type="button"
                  class="search-chip search-chip--active"
                  :aria-label="$t('searchPage.removeTagFilterAria', { tag })"
                  @click="filterTag(tag, { toggle: true })"
                >
                  #{{ tag }} <q-icon name="close" size="13px" aria-hidden="true" />
                </button>
                <button
                  v-for="community in filters.communities"
                  :key="'active-community-' + community"
                  type="button"
                  class="search-chip search-chip--active"
                  :aria-label="$t('searchPage.removeCommunityFilterAria', { community })"
                  @click="filterCommunity(community)"
                >
                  {{ community }} <q-icon name="close" size="13px" aria-hidden="true" />
                </button>
                <button
                  v-for="author in filters.authors"
                  :key="'active-author-' + author"
                  type="button"
                  class="search-chip search-chip--active"
                  :aria-label="$t('searchPage.removeAuthorFilterAria', { author })"
                  @click="clearAuthor(author)"
                >
                  @{{ author }} <q-icon name="close" size="13px" aria-hidden="true" />
                </button>
              </div>
            </div>
            <p v-if="!(facets?.tags?.length) && !(facets?.communities?.length) && !hasFilters" class="search-hint">
              {{ $t('searchPage.facetsHint') }}
            </p>
          </div>
        </section>

        <section class="home-card home-panel" aria-labelledby="search-help-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">{{ $t('searchPage.keyboardEyebrow') }}</div>
              <h2 id="search-help-title" class="home-panel__title">{{ $t('searchPage.shortcutsTitle') }}</h2>
            </div>
          </div>
          <div class="home-panel__body">
            <dl class="search-keys">
              <div><dt><kbd>/</kbd> or <kbd>Ctrl K</kbd></dt><dd>{{ $t('searchPage.shortcutOpen') }}</dd></div>
              <div><dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>{{ $t('searchPage.shortcutMove') }}</dd></div>
              <div><dt><kbd>↵</kbd></dt><dd>{{ $t('searchPage.shortcutOpenActive') }}</dd></div>
              <div><dt><kbd>Esc</kbd></dt><dd>{{ $t('searchPage.shortcutClear') }}</dd></div>
            </dl>
          </div>
        </section>
      </aside>
    </div>
  </q-page>
</template>

<style scoped>
.search-page {
  width: min(1240px, 100%);
  margin: 0 auto;
  padding: var(--space-4) var(--space-3) var(--space-6);
}

.search-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.search-head__text .page-intro {
  margin: var(--space-2) 0 0;
}

.search-head__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.search-bar {
  margin: var(--space-4) 0 var(--space-3);
}

.search-bar__input :deep(.q-field__control) {
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.search-tabs {
  display: flex;
  gap: 0.25rem;
  overflow-x: auto;
  padding-bottom: 0.25rem;
}

.search-tab {
  flex: none;
  padding: 0.35rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-muted);
  cursor: pointer;
  font: inherit;
  font-size: var(--fs-xs);
  white-space: nowrap;
}

.search-tab:hover {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  color: var(--c-text);
}

.search-tab:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 2px;
}

.search-tab--active {
  border-color: var(--c-link);
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-text);
}

.search-tab__count {
  margin-left: 0.3rem;
  color: var(--c-link-hover);
  font-variant-numeric: tabular-nums;
}

.search-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 330px;
  gap: var(--space-4);
  align-items: start;
  margin-top: var(--space-4);
}

.search-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.search-side {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.search-status {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.search-status__error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  color: var(--c-warning);
}

.search-status__retry {
  padding: 0.1rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 45%, transparent);
  border-radius: var(--radius-pill);
  background: none;
  color: var(--c-warning-soft);
  cursor: pointer;
  font: inherit;
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.search-status__retry:hover {
  background: color-mix(in srgb, var(--c-warning) 12%, transparent);
}

.search-status__retry:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 2px;
}

.search-lightning {
  border-color: color-mix(in srgb, var(--c-warning) 30%, transparent);
  background: color-mix(in srgb, var(--c-warning) 4%, transparent);
}

.search-lightning__body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: 0.2rem 1rem 0.9rem;
}

.search-lightning__body p {
  margin: 0 0 0.25rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.search-lightning__body code {
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.search-groups {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.search-group__heading {
  min-width: 0;
}

.search-group__error {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-top: 0.35rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.search-start__body,
.search-analytics__body,
.search-saved__body,
.search-fields {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.8rem 0.9rem 0.9rem;
}

.search-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.search-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-muted);
  cursor: pointer;
  font: inherit;
  font-size: var(--fs-2xs);
}

.search-chip:hover {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  color: var(--c-text);
}

.search-chip:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 2px;
}

.search-chip--active {
  border-color: var(--c-link);
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-text);
}

.search-tips {
  margin: 0;
  padding-left: 1.1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.6;
}

.search-tips code {
  color: var(--c-link-hover);
}

.search-analytics__window {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.search-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 0.5rem;
  margin: 0;
}

.search-stat {
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.search-stat dt {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.search-stat dd {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.search-cadence {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 56px;
  padding: 0.25rem 0;
  border-bottom: 1px solid var(--border-subtle);
}

.search-cadence__bar {
  flex: 1;
  min-height: 2px;
  border-radius: 2px 2px 0 0;
  background: linear-gradient(180deg, color-mix(in srgb, var(--c-link) 85%, transparent), color-mix(in srgb, var(--c-link) 35%, transparent));
}

.search-analytics__columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.8rem;
}

.search-subhead {
  margin: 0 0 0.35rem;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
  letter-spacing: 0.03em;
}

.search-author-list {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.search-author {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  padding: 0.25rem 0.35rem;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--c-link-hover);
  cursor: pointer;
  font: inherit;
  font-size: var(--fs-xs);
  text-align: left;
}

.search-author span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.search-author:hover {
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.search-author:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 1px;
}

.search-fieldset {
  margin: 0;
  padding: 0;
  border: 0;
}

.search-legend {
  margin-bottom: 0.35rem;
  padding: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.search-options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.35rem;
}

.search-option {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
  color: var(--c-text-muted);
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.search-option--active {
  border-color: var(--c-link);
  background: color-mix(in srgb, var(--c-link) 12%, transparent);
  color: var(--c-text);
}

.search-option:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 2px;
}

.search-option__label {
  font-size: var(--fs-xs);
  font-weight: 600;
}

.search-option__hint {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.search-smart {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding-top: 0.35rem;
  border-top: 1px solid var(--border-subtle);
}

.search-smart__hint {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.search-semantic-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.1rem 0.45rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 35%, transparent);
  border-radius: var(--radius-pill);
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.search-semantic-note {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.search-operators,
.search-hidden-notice,
.search-new {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  margin: 0 0 0.6rem;
  padding: 0.45rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.search-operators__label {
  color: var(--c-text-muted);
  font-weight: 600;
}

.search-operators__invalid {
  color: var(--c-warning);
}

.search-new {
  color: var(--c-text);
}

.search-new .search-chip,
.search-hidden-notice .search-chip {
  margin-left: auto;
}

.search-shorts__bar {
  margin-bottom: 0.5rem;
  max-width: 16rem;
}

.search-saved__item--current {
  border-color: color-mix(in srgb, var(--c-link) 35%, transparent);
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
}

.search-saved__new {
  flex: none;
  padding: 0.05rem 0.4rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 12%, transparent);
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
  white-space: nowrap;
}

.search-more {
  padding: 0.1rem 0.5rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 35%, transparent);
  border-radius: var(--radius-pill);
  background: none;
  color: var(--c-link-hover);
  cursor: pointer;
  font: inherit;
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.search-more:hover {
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.search-more:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 1px;
}

.search-authors__body {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.search-authors__hint {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.search-keys {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin: 0;
}

.search-keys div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}

.search-keys dt {
  color: var(--c-text);
  font-size: var(--fs-2xs);
}

.search-keys dd {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  text-align: right;
}

.search-keys kbd {
  padding: 0.05rem 0.3rem;
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
  font-family: monospace;
  font-size: var(--fs-2xs);
}

.search-hint {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.search-active-filters {
  padding-top: 0.5rem;
  border-top: 1px solid var(--border-subtle);
}

.search-saved__list {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.search-saved__item {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.25rem 0.2rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.search-saved__link {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
  color: var(--c-text) !important;
  font-size: var(--fs-xs);
  font-weight: 500;
  text-decoration: none;
}

.search-saved__link:hover {
  color: var(--c-link-hover) !important;
  text-decoration: none;
}

.search-saved__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.search-saved__meta {
  margin-left: auto;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.search-saved__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.2rem;
  padding-top: 0.45rem;
  border-top: 1px solid var(--border-subtle);
}

.search-file-input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

@media (max-width: 1023px) {
  .search-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  /* Results load after the filters aside is already in the document. On a
     single column that growth pushes the aside down through the viewport.
     Reserving the first screen keeps that move below the fold. */
  .search-main {
    min-height: 100dvh;
  }
}

@media (max-width: 599px) {
  .search-page {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .search-options {
    grid-template-columns: 1fr;
  }

  .search-saved__meta {
    display: none;
  }
}
</style>

<script>
import { exportFile } from 'quasar'
import { formatNumber, t } from 'src/i18n'
import dayjs from 'src/utils/dayjs'
import ResultList from 'src/components/search/ResultList.vue'
import { formatHbd } from 'src/services/proposals'
import { defaultFeedFilters } from 'src/services/feed/feedFilters'
import { runUnifiedSearch } from 'src/services/search/searchReads'
import { searchFilterOptions, selectSearchPosts, splitSearchPosts } from 'src/services/search/resultFilters'
import {
  applySearchOperators,
  formatSearchOperator,
  parseSearchOperators,
  removeSearchOperator,
  searchOperatorEntries
} from 'src/services/search/searchOperators'
import {
  SHORT_FORM_SEARCH_FORMATS,
  normalizeShortFormat,
  searchShortFormPosts
} from 'src/services/search/shortFormSearch'
import { SHORT_FORMATS } from 'src/services/shortForm/shortForm'
import {
  PERIOD_OPTIONS,
  POSTS_PAGE_SIZE,
  SEARCH_TYPE_LABELS,
  SEARCH_TYPES,
  SORT_OPTIONS,
  hasActiveFilters,
  normalizeSearchState,
  parseSearchState,
  searchToQuery,
  toggleFacet
} from 'src/services/unifiedSearch'
import {
  SAVED_SEARCH_LIMIT,
  SAVED_SEARCH_STORAGE_KEY,
  addSavedSearch,
  countNewSince,
  defaultSavedSearches,
  importSavedSearches,
  markSavedSearchSeen,
  readSavedSearches,
  removeSavedSearch,
  savedSearchRecord,
  savedSearchSeenAt,
  serializeSavedSearches,
  writeSavedSearches
} from 'src/services/savedSearches'
import { parseSearchRoute, searchJumpTarget } from 'src/services/search/search'
import { setPageMeta } from 'src/utils/pageMeta'
import moderation from 'src/mixins/moderation'

function hasSearchConstraints (state) {
  return Boolean(
    state &&
    ((state.authors && state.authors.length) ||
      (state.tags && state.tags.length) ||
      (state.communities && state.communities.length) ||
      state.after ||
      state.before)
  )
}

function rowKey (group, item, index) {
  return group + '-' + (item.id || item.value || item.author || item.name || item.txId || item.blockNum || index)
}

export default {
  name: 'SearchPage',
  mixins: [moderation],
  components: { ResultList },
  data () {
    return {
      query: '',
      submittedQuery: '',
      filters: normalizeSearchState({}),
      result: null,
      loading: false,
      searchError: '',
      activeKey: '',
      typeCounts: {},
      sortOptions: SORT_OPTIONS,
      periodOptions: PERIOD_OPTIONS,
      savedSearches: [],
      searchToken: 0,
      postsVisible: POSTS_PAGE_SIZE,
      shortFormat: 'all',
      shortsLoading: false,
      showHiddenResults: false,
      newSinceCount: 0,
      newSinceUrl: '',
      newSinceSince: ''
    }
  },
  computed: {
    typeTabs () {
      return SEARCH_TYPES.map(type => ({
        value: type,
        label: SEARCH_TYPE_LABELS[type],
        count: this.typeCounts[type] || 0
      }))
    },
    examples () {
      return [
        { label: t('searchPage.examplePopularTags'), value: '#photography', icon: 'tag' },
        { label: t('searchPage.exampleCommunity'), value: 'hive-174578', icon: 'groups' },
        { label: t('searchPage.exampleAccount'), value: '@ausbitbank', icon: 'person' },
        { label: t('searchPage.exampleTrendingPosts'), value: 'hive', icon: 'article' },
        { label: t('searchPage.exampleBlock'), value: 'block 100000000', icon: 'view_agenda' }
      ]
    },
    shortFormatOptions () {
      return SHORT_FORM_SEARCH_FORMATS.map(id => ({
        value: id,
        label: id === 'all' ? t('searchPage.allShortForms') : (SHORT_FORMATS[id]?.label || id)
      }))
    },
    loggedInUser () {
      return this.$hiveStore.user.username || null
    },
    feedFilterOptions () {
      return searchFilterOptions({
        filter: defaultFeedFilters(),
        viewer: this.loggedInUser || '',
        ignoredTags: this.moderationIgnoredTags || []
      })
    },
    searchHasConstraints () {
      return hasSearchConstraints(this.filters)
    },
    hasSearchCriteria () {
      return Boolean(String(this.submittedQuery || '').trim() || this.searchHasConstraints || this.filters.type === 'shorts')
    },
    queryOperatorInfo () {
      return parseSearchOperators(this.query || '')
    },
    operatorChips () {
      const entries = searchOperatorEntries(this.filters)
      const seen = new Set(entries.map(entry => entry.key + ':' + entry.value))
      const chips = entries.map(entry => ({
        id: 'state-' + entry.key + '-' + entry.value,
        key: entry.key,
        value: entry.value,
        source: 'state',
        label: formatSearchOperator(entry.key, entry.value)
      }))
      for (const operator of this.queryOperatorInfo.operators) {
        const key = operator.key + ':' + operator.value
        if (seen.has(key)) continue
        seen.add(key)
        chips.push({
          id: 'query-' + key,
          key: operator.key,
          value: operator.value,
          source: 'query',
          label: formatSearchOperator(operator.key, operator.value)
        })
      }
      return chips
    },
    invalidQueryOperators () {
      return this.queryOperatorInfo.invalid || []
    },
    lightningRoute () {
      const route = parseSearchRoute(this.submittedQuery)
      return route?.kind === 'lightning' ? route : null
    },
    lightningValueLabel () {
      const value = String(this.lightningRoute?.value || '')
      return value.length > 78 ? value.slice(0, 54) + '…' + value.slice(-18) : value
    },
    canSave () {
      return this.hasSearchCriteria
    },
    isSaved () {
      const url = this.currentUrl
      return this.savedSearches.some(item => item.url === url)
    },
    currentUrl () {
      return this.buildUrl(this.submittedQuery, this.filters)
    },
    hasFilters () {
      return hasActiveFilters(this.filters)
    },
    groups () {
      const result = this.result
      if (!result) return []
      const groups = []

      groups.push({
        id: 'accounts',
        type: 'accounts',
        label: t('searchPage.accounts'),
        eyebrow: t('searchPage.accountEyebrow'),
        rows: (result.accounts.items || []).map((account, index) => {
          const profile = account.posting_json_metadata || account.json_metadata || {}
          const about = typeof profile === 'object' ? profile.profile?.about : ''
          return {
            key: rowKey('account', { id: account.name }, index),
            title: '@' + account.name,
            description: about || t('searchPage.hiveAccount'),
            badge: this.reputation(account.reputation),
            icon: 'person',
            path: '/@' + account.name
          }
        }),
        error: result.accounts.error
      })

      const postSplit = splitSearchPosts(result.posts.items || [], this.feedFilterOptions)
      const postPool = selectSearchPosts(postSplit, this.showHiddenResults)
      groups.push({
        id: 'posts',
        type: 'posts',
        label: t('searchPage.posts'),
        eyebrow: t('searchPage.postEyebrow'),
        rows: postPool.slice(0, this.postsVisible).map(post => ({
          // Posts share an author, so the permlink must be part of the key; the
          // generic rowKey fallback would give every post by one author the
          // same key.
          key: 'post-' + post.author + '-' + post.permlink,
          kind: 'post',
          post,
          title: post.title || t('searchPage.untitledPost'),
          description: '@' + post.author + ' · ' + dayjs.utc(post.created).fromNow() + ' · ' + (post.community_title || post.category || 'Hive'),
          badge: post.pending_payout_value || null,
          icon: post.semantic ? 'auto_awesome' : 'article',
          path: '/@' + post.author + '/' + post.permlink,
          shareUrl: '/@' + post.author + '/' + post.permlink,
          moderation: this.moderationDecision({
            author: post.author,
            post,
            surface: 'search',
            itemKey: post.author + '/' + post.permlink
          })
        })),
        moreRows: Math.max(0, postPool.length - this.postsVisible),
        moreLabel: t('searchPage.showMore', { count: Math.min(POSTS_PAGE_SIZE, Math.max(0, postPool.length - this.postsVisible)) }),
        hiddenCount: postSplit.hidden.length,
        error: result.posts.error,
        empty: !postPool.length && postSplit.hidden.length
          ? t('searchPage.allHidden')
          : ''
      })

      const shortItems = result.shorts?.items || []
      const shortSplit = splitSearchPosts(shortItems, this.feedFilterOptions)
      const shortPool = selectSearchPosts(shortSplit, this.showHiddenResults)
      groups.push({
        id: 'shorts',
        type: 'shorts',
        label: t('searchPage.shortPosts'),
        eyebrow: t('searchPage.shortPostEyebrow'),
        rows: shortPool.map(post => ({
          key: 'short-' + (post.shortFormat || 'all') + '-' + post.author + '-' + post.permlink,
          kind: 'post',
          post,
          title: post.title || (post.body ? String(post.body).slice(0, 80) : t('searchPage.shortPost')),
          description: '@' + post.author + ' · ' + (post.shortFormatLabel || t('searchPage.shortLabel')) + ' · ' + dayjs.utc(post.created).fromNow(),
          icon: SHORT_FORMATS[post.shortFormat]?.icon || 'bolt',
          path: '/@' + post.author + '/' + post.permlink,
          shareUrl: post.shortUrl || '',
          moderation: this.moderationDecision({
            author: post.author,
            post,
            surface: 'search',
            itemKey: post.author + '/' + post.permlink
          })
        })),
        hiddenCount: shortSplit.hidden.length,
        warning: result.shorts?.warning || '',
        error: result.shorts?.error || '',
        empty: !shortPool.length && shortSplit.hidden.length
          ? t('searchPage.allShortsHidden')
          : t('searchPage.noShortPosts')
      })

      groups.push({
        id: 'tags',
        type: 'tags',
        label: t('searchPage.tags'),
        eyebrow: t('searchPage.tagEyebrow'),
        rows: (result.tags.items || []).map((tag, index) => ({
          key: rowKey('tag', { value: tag.tag }, index),
          kind: 'tag',
          title: '#' + tag.tag,
          description: tag.synthetic
            ? t('searchPage.tagExploreFeed', { tag: tag.tag })
            : t('searchPage.tagTrending', { tag: tag.tag }),
          badge: tag.count ? t('searchPage.tagRecentCount', { count: tag.count }) : '',
          icon: 'tag',
          path: '/trending/' + tag.tag,
          shareUrl: '/trending/' + tag.tag
        })),
        error: result.tags.error
      })

      groups.push({
        id: 'communities',
        type: 'communities',
        label: t('searchPage.communities'),
        eyebrow: t('searchPage.communityEyebrow'),
        rows: (result.communities.items || []).map((community, index) => ({
          key: rowKey('community', { id: community.name }, index),
          kind: 'community',
          title: community.title || community.name,
          description: community.name + (community.about ? ' · ' + community.about : ''),
          badge: community.subscribers ? t('searchPage.membersCount', { count: formatNumber(Number(community.subscribers)) }) : '',
          icon: 'groups',
          path: '/c/' + community.name,
          shareUrl: '/c/' + community.name
        })),
        error: result.communities.error
      })

      groups.push({
        id: 'blocks',
        type: 'blocks',
        label: t('searchPage.blocks'),
        eyebrow: t('searchPage.blockEyebrow'),
        rows: (result.blocks.items || []).map((block, index) => ({
          key: rowKey('block', block, index),
          title: t('searchPage.blockTitle', { number: formatNumber(Number(block.blockNum)) }),
          description: t('searchPage.blockDescription', { witness: block.witness, time: dayjs.utc(block.timestamp).fromNow(), count: block.txCount }),
          icon: 'view_agenda',
          path: '/b/' + block.blockNum
        })),
        error: result.blocks.error
      })

      groups.push({
        id: 'transactions',
        type: 'transactions',
        label: t('searchPage.transactions'),
        eyebrow: t('searchPage.transactionEyebrow'),
        rows: (result.transactions.items || []).map((tx, index) => ({
          key: rowKey('tx', tx, index),
          title: tx.txId.slice(0, 16) + '…',
          description: t('searchPage.txDescription'),
          icon: 'receipt_long',
          path: '/tx/' + tx.txId
        })),
        error: result.transactions.error
      })

      groups.push({
        id: 'proposals',
        type: 'proposals',
        label: t('searchPage.proposals'),
        eyebrow: t('searchPage.proposalEyebrow'),
        rows: (result.proposals.items || []).map((proposal, index) => ({
          key: rowKey('proposal', { id: proposal.proposal_id ?? proposal.id }, index),
          title: proposal.subject || t('searchPage.proposalNumber', { id: proposal.proposal_id }),
          description: t('searchPage.proposalDescription', { creator: proposal.creator || t('searchPage.unknownAuthor'), id: proposal.proposal_id ?? proposal.id }),
          icon: 'account_balance',
          path: '/proposals/' + (proposal.proposal_id ?? proposal.id)
        })),
        error: result.proposals.error
      })

      groups.push({
        id: 'witnesses',
        type: 'witnesses',
        label: t('searchPage.witnesses'),
        eyebrow: t('searchPage.witnessEyebrow'),
        rows: (result.witnesses.items || []).map((witness, index) => ({
          key: rowKey('witness', { id: witness.owner }, index),
          title: '@' + witness.owner,
          description: witness.url || t('searchPage.hiveWitness'),
          badge: witness.votes ? t('searchPage.witnessVotes', { count: formatNumber(Number(witness.votes)) }) : '',
          icon: 'how_to_vote',
          path: '/witnesses?search=' + encodeURIComponent(witness.owner)
        })),
        error: result.witnesses.error
      })

      return groups
        .filter(group => {
          if (this.filters.type !== 'all') return this.filters.type === group.type
          // Without an explicit type, quick-jump groups stay visible only when
          // they have rows; otherwise the page fills with empty panels.
          return group.rows.length > 0 || Boolean(group.error) || Boolean(group.hiddenCount)
        })
        .map(group => ({
          ...group,
          more: group.type === 'tags' && this.submittedQuery && result.plan.kind === 'tag'
            ? '/trending/' + result.plan.tags
            : ''
        }))
        .filter(group => group.rows.length || group.error || this.result)
    },
    visibleGroups () {
      if (!this.hasSearchCriteria) return []
      return this.groups.filter(group =>
        group.rows.length > 0 ||
        Boolean(group.error) ||
        Boolean(group.hiddenCount) ||
        (group.type === 'shorts' && Boolean(group.empty))
      )
    },
    hiddenCount () {
      return this.groups.reduce((total, group) => total + (Number(group.hiddenCount) || 0), 0)
    },
    currentSavedSearch () {
      return this.savedSearches.find(item => item.url === this.currentUrl) || null
    },
    totalCount () {
      const result = this.result
      if (!result) return 0
      const count = key => key === 'tags'
        ? (result.tags?.items || []).filter(row => !row.synthetic).length
        : (result[key]?.items?.length || 0)
      if (this.filters.type !== 'all') return count(this.filters.type)
      return ['accounts', 'posts', 'shorts', 'tags', 'communities', 'blocks', 'transactions', 'proposals', 'witnesses']
        .reduce((total, key) => total + count(key), 0)
    },
    tagSuggestion () {
      // Synthetic facets are zero-count "explore this tag" hints. They stay out
      // of the result total but the empty state can still point at the feed.
      return (this.result?.tags?.items || []).find(row => row.synthetic) || null
    },
    hasErrors () {
      return this.groups.some(group => Boolean(group.error))
    },
    facets () {
      const context = this.result
      if (!context) return null
      return context.facets || null
    },
    facetTitle () {
      if (this.result?.authorContext) return t('searchPage.facetAuthor', { account: this.result.authorContext.author })
      const label = this.result?.plan?.tags || this.result?.plan?.communities
      return label ? t('searchPage.facetTag', { tag: label }) : t('searchPage.refineResults')
    },
    analytics () {
      return this.result?.analytics || null
    },
    recommendedAuthors () {
      return this.result?.recommendedAuthors || []
    },
    cadenceSummary () {
      if (!this.analytics) return ''
      return this.analytics.cadence.map(day => day.label + ' ' + day.count).join(', ')
    }
  },
  watch: {
    '$route.query': {
      deep: true,
      handler () {
        this.hydrateFromRoute()
      }
    }
  },
  created () {
    this.savedSearches = readSavedSearches(window.localStorage)
    this.hydrateFromRoute()
  },  mounted () {
    this.setMeta()
    window.addEventListener('hive:open-search', this.focusSearch)
    window.addEventListener('storage', this.onStorage)
    if (!this.query.trim() && !this.$route.query.q) {
      this.$nextTick(() => this.$refs.qInput?.focus())
    }
  },
  beforeUnmount () {
    window.removeEventListener('hive:open-search', this.focusSearch)
    window.removeEventListener('storage', this.onStorage)
  },
  methods: {
    formatHbd,
    onStorage (event) {
      if (!event || event.key === null || event.key === SAVED_SEARCH_STORAGE_KEY) {
        this.savedSearches = readSavedSearches(window.localStorage)
      }
    },
    setMeta () {
      const text = this.submittedQuery
      setPageMeta({
        title: text ? t('searchPage.metaTitleQuery', { query: text }) : t('searchPage.metaTitle'),
        description: text
          ? t('searchPage.metaDescriptionQuery', { query: text })
          : t('searchPage.metaDescription'),
        url: '/search',
        noindex: true
      })
    },
    hydrateFromRoute () {
      const routeQuery = this.$route.query
      let params = new URLSearchParams()
      for (const [key, value] of Object.entries(routeQuery)) {
        for (const entry of Array.isArray(value) ? value : [value]) {
          if (entry !== undefined && entry !== null) params.append(key, String(entry))
        }
      }
      // Pretty URLs (`/search/posts/photography`) win over omitted query keys.
      const pathType = this.$route.params && this.$route.params.type
      const pathTerm = this.$route.params && this.$route.params.term
      this.query = params.get('q') || (pathTerm ? String(pathTerm) : '')
      this.shortFormat = normalizeShortFormat(params.get('shortFormat'))
      if (pathType && !params.get('type')) params.set('type', pathType)
      this.filters = parseSearchState(params.toString())
      const routeOperators = parseSearchOperators(this.query)
      if (routeOperators.operators.length) {
        this.query = routeOperators.text
        this.filters = normalizeSearchState(applySearchOperators(this.filters, routeOperators))
      }
      this.updateTypeCounts()
      if (String(this.query || '').trim() || hasSearchConstraints(this.filters) || this.filters.type === 'shorts') {
        this.submit({ fromRoute: true })
      } else {
        // Clearing the box or navigating back to /search must also invalidate
        // an in-flight read; otherwise its result repopulates the start page.
        this.searchToken += 1
        this.loading = false
        this.result = null
        this.searchError = ''
        this.submittedQuery = ''
        this.activeKey = ''
        this.clearNewSince()
        this.updateTypeCounts()
        this.setMeta()
      }
    },
    async submit ({ fromRoute = false, force = false } = {}) {
      let text = this.query.trim()
      let state = this.filters
      const parsed = parseSearchOperators(text)
      if (parsed.operators.length) {
        text = parsed.text
        state = normalizeSearchState(applySearchOperators(state, parsed))
        this.filters = state
        this.query = text
      }
      const jump = searchJumpTarget(text)
      if (jump) {
        this.searchToken += 1
        this.$router.push(jump).catch(() => {})
        return
      }
      const expected = this.buildUrl(text, state)
      // Compare resolved locations, not raw strings: URLSearchParams form-encodes
      // commas, apostrophes and slashes differently from vue-router.
      const target = this.$router.resolve(expected)
      if (!fromRoute && target.fullPath !== this.$route.fullPath) {
        this.searchToken += 1
        this.$router.push(target.fullPath).catch(() => {})
        return
      }
      const token = ++this.searchToken
      this.submittedQuery = text
      this.searchError = ''
      this.shortsLoading = false
      this.postsVisible = Math.max(1, Number(this.filters.page) || 1) * POSTS_PAGE_SIZE
      if (!text && !hasSearchConstraints(state) && state.type !== 'shorts') {
        this.result = null
        this.loading = false
        this.clearNewSince()
        this.setMeta()
        return
      }
      this.clearNewSince()
      this.loading = true
      this.setMeta()
      try {
        const result = await runUnifiedSearch(text, this.filters, { force, shortFormat: this.shortFormat })
        if (token !== this.searchToken) return
        this.result = result
        this.activeKey = ''
        this.updateTypeCounts()
        this.trackNewSince()
      } catch (error) {
        console.error('Search failed', error)
        if (token === this.searchToken) {
          this.result = null
          this.searchError = t('searchPage.searchError')
        }
      } finally {
        if (token === this.searchToken) this.loading = false
      }
    },
    buildUrl (text, state) {
      const params = new URLSearchParams()
      const query = String(text || '').trim()
      if (query) params.set('q', query)
      const extra = searchToQuery(state)
      if (normalizeSearchState(state).type === 'shorts' && this.shortFormat && this.shortFormat !== 'all') {
        params.set('shortFormat', this.shortFormat)
      }
      const search = [params.toString(), extra].filter(Boolean).join('&')
      return '/search' + (search ? '?' + search : '')
    },
    updateTypeCounts () {
      if (!this.result) {
        this.typeCounts = {}
        return
      }
      const counts = {
        accounts: this.result.accounts.items.length,
        posts: this.result.posts.items.length,
        shorts: this.result.shorts?.items?.length || 0,
        tags: this.result.tags.items.filter(row => !row.synthetic).length,
        communities: this.result.communities.items.length,
        blocks: this.result.blocks.items.length,
        transactions: this.result.transactions.items.length,
        proposals: this.result.proposals.items.length,
        witnesses: this.result.witnesses.items.length
      }
      const total = Object.values(counts).reduce((sum, value) => sum + value, 0)
      this.typeCounts = { ...counts, all: total }
    },
    pushState (state) {
      this.filters = normalizeSearchState({ ...state, page: 1 })
      this.$router.push(this.buildUrl(this.query, this.filters)).catch(() => {})
    },
    setType (type) {
      this.pushState({ ...this.filters, type })
    },
    setSort (sort) {
      this.pushState({ ...this.filters, sort })
    },
    setPeriod (period) {
      this.pushState({ ...this.filters, period })
    },
    setSmart (smart) {
      this.pushState({ ...this.filters, smart: Boolean(smart) })
    },
    showMorePosts () {
      const postItems = this.result?.posts?.items || []
      const pool = selectSearchPosts(splitSearchPosts(postItems, this.feedFilterOptions), this.showHiddenResults)
      const next = Math.min(pool.length, this.postsVisible + POSTS_PAGE_SIZE)
      if (next === this.postsVisible) return
      this.postsVisible = next
      this.activeKey = ''
      this.filters = normalizeSearchState({ ...this.filters, page: Math.ceil(next / POSTS_PAGE_SIZE) })
      this.$router.push(this.buildUrl(this.query, this.filters)).catch(() => {})
      this.updateTypeCounts()
    },
    resultTimestampItems () {
      const result = this.result
      if (!result) return []
      return [
        ...(result.posts?.items || []),
        ...(result.shorts?.items || []),
        ...(result.accounts?.items || []),
        ...(result.tags?.items || []),
        ...(result.communities?.items || []),
        ...(result.blocks?.items || []),
        ...(result.transactions?.items || [])
      ]
    },
    clearNewSince () {
      this.newSinceCount = 0
      this.newSinceUrl = ''
      this.newSinceSince = ''
    },
    trackNewSince () {
      const saved = this.currentSavedSearch
      if (!saved || !this.result) {
        this.clearNewSince()
        return
      }
      const items = this.resultTimestampItems()
      const baseline = savedSearchSeenAt(saved)
      const count = countNewSince(saved, items)
      this.newSinceCount = count
      this.newSinceUrl = saved.url
      this.newSinceSince = baseline ? dayjs.utc(baseline).fromNow() : ''
      const now = Date.now()
      const updated = markSavedSearchSeen(this.savedSearches, saved.url, now)
      if (updated !== this.savedSearches) this.setSavedSearches(updated)
    },
    markNewSinceSeen () {
      if (!this.newSinceUrl) return
      const updated = markSavedSearchSeen(this.savedSearches, this.newSinceUrl, Date.now())
      if (updated !== this.savedSearches) this.setSavedSearches(updated)
      this.clearNewSince()
    },
    removeOperator (chip) {
      if (!chip) return
      if (chip.source === 'query') {
        this.query = removeSearchOperator(this.query, chip.key, chip.value)
        return
      }
      const state = { ...this.filters }
      if (chip.key === 'author') state.authors = state.authors.filter(value => value !== chip.value)
      if (chip.key === 'tag') state.tags = state.tags.filter(value => value !== chip.value)
      if (chip.key === 'community') state.communities = state.communities.filter(value => value !== chip.value)
      if (chip.key === 'after') state.after = ''
      if (chip.key === 'before') state.before = ''
      this.query = removeSearchOperator(this.query, chip.key, chip.value)
      this.pushState(state)
    },
    setShortFormat (value) {
      const format = normalizeShortFormat(value)
      if (format === this.shortFormat && this.filters.type === 'shorts') return
      this.shortFormat = format
      this.showHiddenResults = false
      this.pushState({ ...this.filters, type: 'shorts' })
    },
    async loadMoreShorts () {
      const result = this.result
      if (!result?.shorts || this.shortsLoading || result.shorts.done) return
      const token = this.searchToken
      this.shortsLoading = true
      try {
        const page = await searchShortFormPosts(this.submittedQuery, {
          format: this.shortFormat,
          sort: this.filters.sort === 'trending' || this.filters.sort === 'hot' ? 'top' : 'new',
          limit: POSTS_PAGE_SIZE,
          observer: this.loggedInUser || '',
          cursors: result.shorts.cursors || {},
          filters: this.filters
        })
        if (token !== this.searchToken || this.result !== result) return
        const seen = new Set(result.shorts.items.map(post => post.author + '/' + post.permlink))
        const merged = [...result.shorts.items]
        for (const post of page.items) {
          const key = post.author + '/' + post.permlink
          if (seen.has(key)) continue
          seen.add(key)
          merged.push(post)
        }
        result.shorts.items = merged
        result.shorts.cursors = page.cursors
        result.shorts.done = page.done
        result.shorts.format = page.format
        result.shorts.warning = page.errors.length && page.errors.length < page.formats.length
          ? t('searchPage.shortsPartialError')
          : ''
        if (page.errors.length >= page.formats.length && !merged.length) {
          result.shorts.error = t('searchPage.shortsLoadError')
          result.shorts.done = true
        } else {
          result.shorts.error = ''
        }
        this.updateTypeCounts()
      } catch (error) {
        if (token === this.searchToken && this.result === result) {
          result.shorts.error = error?.message || t('searchPage.shortsLoadError')
        }
      } finally {
        if (token === this.searchToken) this.shortsLoading = false
      }
    },
    filterTag (tag, { toggle = false } = {}) {
      const tags = toggle ? toggleFacet(this.filters.tags, tag) : [String(tag).replace(/^#/, '').toLowerCase()]
      this.pushState({ ...this.filters, tags, type: 'posts' })
    },
    filterCommunity (community) {
      const list = this.filters.communities.includes(community)
        ? this.filters.communities.filter(item => item !== community)
        : [...this.filters.communities, community]
      this.pushState({ ...this.filters, communities: list, type: 'posts' })
    },
    filterAuthor (author) {
      this.pushState({ ...this.filters, authors: [author], type: 'posts' })
    },
    clearAuthor (author) {
      this.pushState({ ...this.filters, authors: this.filters.authors.filter(item => item !== author) })
    },
    clearAllFilters () {
      const state = normalizeSearchState({ type: this.filters.type })
      const target = this.buildUrl(this.query, state)
      this.filters = state
      if (target !== this.$route.fullPath) this.$router.push(target).catch(() => {})
    },
    communityLabel (name) {
      const match = (this.result?.communities.items || []).find(item => item.name === name)
      return match?.title || name
    },
    useExample (value) {
      this.query = value
      const target = this.buildUrl(value, { ...this.filters, type: 'all', page: 1 })
      if (target !== this.$route.fullPath) {
        this.filters = normalizeSearchState({ ...this.filters, type: 'all' })
        this.$router.push(target).catch(() => {})
      }
    },
    focusSearch () {
      this.$refs.qInput?.focus()
    },
    clearSearch () {
      this.query = ''
      // Reset now rather than waiting for the route watcher: an in-flight read
      // must not repaint the cleared page, and the empty route may equal the
      // current one (so no watcher would fire).
      this.searchToken += 1
      this.loading = false
      this.result = null
      this.searchError = ''
      this.submittedQuery = ''
      this.activeKey = ''
      this.updateTypeCounts()
      const target = this.buildUrl('', this.filters)
      if (target !== this.$route.fullPath) this.$router.push(target).catch(() => {})
    },
    onEscape () {
      if (this.activeKey) {
        this.activeKey = ''
        return
      }
      if (String(this.query || '').trim()) {
        this.clearSearch()
        return
      }
      this.$refs.qInput?.blur()
    },
    onInputEnter () {
      if (this.activeKey) {
        const row = this.flatRows.find(item => item.key === this.activeKey)
        if (row) {
          this.openRow(row)
          return
        }
      }
      this.submit()
    },
    onInputArrow (step) {
      const rows = this.flatRows
      if (!rows.length) return
      const index = rows.findIndex(row => row.key === this.activeKey)
      this.setActive(rows[(index + step + rows.length) % rows.length])
      this.$nextTick(() => this.focusActive())
    },
    onGroupsKeydown (event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        this.activeKey = ''
        this.$refs.qInput?.blur()
        return
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      const rows = this.flatRows
      if (!rows.length) return
      event.preventDefault()
      const index = rows.findIndex(row => row.key === this.activeKey)
      let next = index
      if (event.key === 'ArrowDown') next = (index + 1) % rows.length
      if (event.key === 'ArrowUp') next = (index - 1 + rows.length) % rows.length
      if (event.key === 'Home') next = 0
      if (event.key === 'End') next = rows.length - 1
      this.setActive(rows[next])
      this.$nextTick(() => this.focusActive())
    },
    flatRows () {
      return this.visibleGroups.flatMap(group => group.rows)
    },
    setActive (row) {
      if (!row) return
      this.activeKey = row.key
    },
    focusActive () {
      const element = this.$el?.querySelector('.result-row--active .result-row__open')
      if (element) element.focus()
    },
    showResult (row) {
      if (!row?.moderation) return
      this.moderationShowItem(row.moderation)
    },
    openRow (row) {
      if (this.newSinceUrl) this.markNewSinceSeen()
      if (row.path) this.$router.push(row.path).catch(() => {})
    },
    reputation (value) {
      const score = Number(value)
      if (!Number.isFinite(score) || score === 0) return ''
      if (score > 1e9) return String(Math.round(Math.log10(Math.abs(score) / 1e9) * 9 + 25))
      return String(Math.round(score))
    },
    cadenceHeight (count) {
      const max = Math.max(1, ...(this.analytics?.cadence || []).map(day => day.count))
      return Math.max(3, Math.round((Number(count) || 0) / max * 100))
    },
    toggleSavedSearch () {
      const url = this.currentUrl
      if (this.isSaved) {
        this.removeSavedSearch(url)
        return
      }
      const queryLabel = this.submittedQuery.trim() ? '“' + this.submittedQuery.trim() + '”' : t('searchPage.filteredSearch')
      const label = (this.filters.type !== 'all' ? SEARCH_TYPE_LABELS[this.filters.type] + ': ' : '') + queryLabel
      const description = [
        this.filters.tags.length ? this.filters.tags.map(tag => '#' + tag).join(' ') : '',
        this.filters.communities.join(', '),
        this.filters.authors.map(author => '@' + author).join(', '),
        this.filters.after ? t('searchPage.savedAfter', { date: this.filters.after.slice(0, 10) }) : '',
        this.filters.before ? t('searchPage.savedBefore', { date: this.filters.before.slice(0, 10) }) : '',
        this.filters.sort !== 'relevance' ? this.filters.sort : ''
      ].filter(Boolean).join(' · ') || t('searchPage.searchOnDevice')
      this.setSavedSearches(addSavedSearch(readSavedSearches(window.localStorage), savedSearchRecord({ label, url, description })))
      this.$q.notify({ type: 'positive', message: t('searchPage.savedToast'), caption: t('searchPage.savedToastCaption') })
    },
    removeSavedSearch (url) {
      this.setSavedSearches(removeSavedSearch(readSavedSearches(window.localStorage), url))
      this.$q.notify({ message: t('searchPage.removedToast') })
    },
    setSavedSearches (list) {
      this.savedSearches = list
      writeSavedSearches(window.localStorage, list)
    },
    exportSavedSearches () {
      if (!this.savedSearches.length) return
      const status = exportFile(
        'hive-saved-searches-' + dayjs().format('YYYY-MM-DD') + '.json',
        serializeSavedSearches(this.savedSearches),
        'application/json'
      )
      if (status === true) this.$q.notify({ type: 'positive', message: t('searchPage.exportedToast') })
      else this.$q.notify({ type: 'negative', message: t('searchPage.exportFailedToast'), caption: String(status) })
    },
    triggerSavedImport () {
      this.$refs.savedImport?.click()
    },
    async onSavedImport (event) {
      const input = event.target
      const file = input.files && input.files[0]
      input.value = ''
      if (!file) return
      try {
        const text = await file.text()
        const parsed = importSavedSearches(text)
        if (parsed.error) {
          this.$q.notify({ type: 'negative', message: t('searchPage.importFailed'), caption: parsed.error })
          return
        }
        const merged = defaultSavedSearches([...readSavedSearches(window.localStorage), ...parsed.searches])
        this.setSavedSearches(merged)
        this.$q.notify({
          type: 'positive',
          message: t('searchPage.importedToast'),
          caption: t('searchPage.importedCaption', { count: parsed.searches.length, limit: SAVED_SEARCH_LIMIT })
        })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: t('searchPage.readFileFailed'), caption: error.message })
      }
    }
  }
}
</script>
