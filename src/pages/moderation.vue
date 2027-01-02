<template>
  <q-page class="mod-page">
    <div class="mod-shell">
      <header class="mod-head">
        <div class="mod-eyebrow">
          <q-icon name="shield" size="16px" aria-hidden="true" />
          {{ $t('moderationPage.eyebrow') }}
        </div>
        <h1 class="mod-title">{{ $t('moderationPage.title') }}</h1>
        <p class="mod-intro">
          {{ $t('moderationPage.intro') }}
        </p>
      </header>

      <section class="mod-section" aria-labelledby="mod-preset-title">
        <div class="mod-section__head">
          <div>
            <h2 id="mod-preset-title" class="mod-section__title">{{ $t('moderationPage.presetTitle') }}</h2>
            <p class="mod-section__hint">{{ $t('moderationPage.presetHint') }}</p>
          </div>
        </div>
        <div class="mod-presets">
          <button
            v-for="preset in presetOptions"
            :key="preset.value"
            type="button"
            class="mod-preset"
            :class="{ 'is-active': moderation.contentPreset === preset.value }"
            :aria-pressed="moderation.contentPreset === preset.value"
            @click="selectPreset(preset.value)"
          >
            <strong>{{ $t(preset.labelKey) }}</strong>
            <span>{{ $t(preset.detailKey) }}</span>
          </button>
        </div>
      </section>

      <section class="mod-section" aria-labelledby="mod-floor-title">
        <div class="mod-section__head">
          <div>
            <h2 id="mod-floor-title" class="mod-section__title">{{ $t('moderationPage.safetyFloorTitle') }}</h2>
            <p class="mod-section__hint">
              {{ $t('moderationPage.safetyFloorHint') }}
            </p>
          </div>
          <q-toggle
            :model-value="moderation.safetyFloorEnabled"
            color="primary"
            :label="$t('moderationPage.enabled')"
            dense
            :aria-label="$t('moderationPage.safetyFloorToggleAria')"
            @update:model-value="moderation.setSafetyFloorEnabled($event)"
          />
        </div>
        <div v-for="source in safetyFloorSourceRows" :key="source.id" class="mod-option">
          <div>
            <div class="mod-option__label">
              {{ $t('moderationPage.sourcePrefix') }} <router-link :to="source.url">@{{ source.owner }}</router-link>
              — {{ source.title }}
            </div>
            <div class="mod-option__hint">
              {{ source.caution }} {{ $t('moderationPage.sourceCaution') }}
            </div>
          </div>
          <div class="mod-option__control">
            <q-toggle
              v-if="source.id === 'hiveio-blacklist'"
              :model-value="moderation.defaultBlacklistEnabled"
              color="primary"
              :label="$t('moderationPage.includeLabel')"
              dense
              :aria-label="$t('moderationPage.includeBlacklistAria')"
              @update:model-value="moderation.setDefaultBlacklistEnabled($event)"
            />
            <span class="mod-section__hint" role="status">{{ safetyFloorSourceStatus(source) }}</span>
          </div>
        </div>
        <div class="mod-option">
          <div>
            <div class="mod-option__label">{{ $t('moderationPage.blockedLinksTitle') }}</div>
            <div class="mod-option__hint">
              {{ $t('moderationPage.blockedLinksHintDomains', { caution: blockedLinkSource.caution }) }}
              <strong>{{ blockedLinkDomains.join(', ') }}</strong>.
              {{ $t('moderationPage.blockedLinksHintUrls') }}
              <strong>{{ blockedLinkUrls.join(', ') }}</strong>.
              {{ $t('moderationPage.blockedLinksHintDefanged') }}
            </div>
          </div>
        </div>
        <p v-if="safetyFloorNote" class="mod-section__hint" role="status">{{ safetyFloorNote }}</p>
      </section>


      <section class="mod-section" aria-labelledby="mod-tags-title">
        <div class="mod-section__head">
          <div>
            <h2 id="mod-tags-title" class="mod-section__title">{{ $t('moderationPage.ignoredTagsTitle') }}</h2>
            <p class="mod-section__hint">
              {{ $t('moderationPage.ignoredTagsHint') }}
            </p>
          </div>
          <span class="mod-section__hint" role="status">
            {{ $t('moderationPage.ignoredTagCount', { count: moderation.ignoredTags.length }) }}
          </span>
        </div>
        <div class="mod-tag-row">
          <q-input
            v-model="newIgnoredTag"
            dense
            outlined
            :label="$t('moderationPage.tagToIgnore')"
            :aria-label="$t('moderationPage.tagToIgnore')"
            @keyup.enter="addIgnoredTag"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="add"
            :label="$t('moderationPage.ignoreTag')"
            :disable="!newIgnoredTag.trim()"
            @click="addIgnoredTag"
          />
          <q-btn
            v-if="moderation.ignoredTags.length"
            flat
            dense
            no-caps
            color="primary"
            icon="filter_alt_off"
            :label="$t('moderationPage.clearAll')"
            @click="clearIgnoredTags"
          />
        </div>
        <div v-if="moderation.ignoredTags.length" class="mod-tag-list">
          <q-chip
            v-for="tag in moderation.ignoredTags"
            :key="tag"
            dense
            removable
            color="grey-9"
            text-color="white"
            @remove="removeIgnoredTag(tag)"
          >
            #{{ tag }}
          </q-chip>
        </div>
        <p v-else class="mod-empty">{{ $t('moderationPage.noIgnoredTags') }}</p>
      </section>

      <section class="mod-section" aria-labelledby="mod-matrix-title">
        <div class="mod-section__head">
          <div>
            <h2 id="mod-matrix-title" class="mod-section__title">{{ $t('moderationPage.matrixTitle') }}</h2>
            <p class="mod-section__hint">
              {{ $t('moderationPage.matrixHint') }}
            </p>
          </div>
          <q-btn
            v-if="moderation.contentPreset !== 'custom'"
            outline
            no-caps
            color="primary"
            icon="tune"
            :label="$t('moderationPage.switchToCustom')"
            @click="selectPreset('custom')"
          />
        </div>

        <div class="mod-table-wrap" tabindex="0" role="region" :aria-label="$t('moderationPage.matrixTableAria')">
          <table class="mod-table">
            <caption class="sr-only">{{ $t('moderationPage.matrixCaption') }}</caption>
            <thead>
              <tr>
                <th scope="col">{{ $t('moderationPage.signalColumn') }}</th>
                <th v-for="surface in customSurfaces" :key="surface" scope="col">{{ surfaceLabel(surface) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="signal in contentSignals" :key="signal">
                <th scope="row">{{ signalLabel(signal) }}</th>
                <td v-for="surface in customSurfaces" :key="surface">
                  <q-select
                    :model-value="ruleFor(surface, signal)"
                    :options="displayOptions"
                    dense
                    borderless
                    emit-value
                    map-options
                    :disable="moderation.contentPreset !== 'custom'"
                    :aria-label="$t('moderationPage.ruleAria', { signal: signalLabel(signal), surface: surfaceLabel(surface) })"
                    @update:model-value="setRule(surface, signal, $event)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="mod-section" aria-labelledby="mod-lists-title">
        <div class="mod-section__head">
          <div>
            <h2 id="mod-lists-title" class="mod-section__title">{{ $t('moderationPage.listsTitle') }}</h2>
            <p class="mod-section__hint">{{ $t('moderationPage.listsHint') }}</p>
          </div>
          <q-btn flat dense no-caps icon="refresh" :label="$t('moderationPage.refresh')" :loading="refreshing" @click="refreshLists" />
        </div>

        <div class="mod-list-grid">
          <div class="mod-list-card">
            <span class="mod-list-card__label">{{ $t('moderationPage.directMutes') }}</span>
            <strong>{{ moderation.context.muted.length }}</strong>
            <span>{{ $t('moderationPage.directMutesHint') }}</span>
          </div>
          <div class="mod-list-card">
            <span class="mod-list-card__label">{{ $t('moderationPage.yourBlacklist') }}</span>
            <strong>{{ moderation.context.blacklisted.length }}</strong>
            <span>{{ $t('moderationPage.yourBlacklistHint') }}</span>
          </div>
          <div class="mod-list-card">
            <span class="mod-list-card__label">{{ $t('moderationPage.followedMuteLists') }}</span>
            <strong>{{ moderation.context.followedMuteOwners.length }}</strong>
            <span>{{ $t('moderationPage.followedMuteListsHint') }}</span>
          </div>
          <div class="mod-list-card">
            <span class="mod-list-card__label">{{ $t('moderationPage.followedBlacklistLists') }}</span>
            <strong>{{ moderation.context.followedBlacklistOwners.length }}</strong>
            <span>{{ $t('moderationPage.followedBlacklistListsHint') }}</span>
          </div>
          <div class="mod-list-card">
            <span class="mod-list-card__label">{{ $t('moderationPage.safetyFloorCardLabel') }}</span>
            <strong>{{ safetyFloorNamesCount }}</strong>
            <span>{{ $t('moderationPage.safetyFloorCardHint') }}</span>
          </div>
        </div>

        <div v-if="followedLists.length" class="mod-list-owner">
          <h3 class="mod-subtitle">{{ $t('moderationPage.subscribedListsTitle') }}</h3>
          <ul class="mod-list">
            <li v-for="list in followedLists" :key="list.type + ':' + list.owner">
              <router-link :to="'/@' + list.owner">@{{ list.owner }}</router-link>
              <q-badge color="blue-grey-9">{{ list.type }}</q-badge>
              <span v-if="list.description">{{ list.description }}</span>
              <span v-if="list.truncated" class="mod-list__count">
                {{ $t('moderationPage.namesIndexed', { indexed: $formatNumber(list.truncated.indexed), total: $formatNumber(list.truncated.total) }) }}
              </span>
              <span v-else-if="list.members !== null" class="mod-list__count">{{ $t('moderationPage.memberCount', { count: list.members }) }}</span>
              <button type="button" class="mod-link" @click="subscribeList(list.owner, list.type, false)">{{ $t('moderationPage.unsubscribe') }}</button>
            </li>
          </ul>
        </div>

        <div v-if="truncatedLists.length" class="mod-list-owner">
          <h3 class="mod-subtitle">{{ $t('moderationPage.partialIndexTitle') }}</h3>
          <p class="mod-section__hint">
            {{ $t('moderationPage.partialIndexHint') }}
          </p>
          <ul class="mod-list">
            <li v-for="entry in truncatedLists" :key="'truncated-' + entry.type + ':' + entry.owner">
              <router-link :to="'/@' + entry.owner">@{{ entry.owner }}</router-link>
              <q-badge color="orange-9" text-color="black">{{ entry.type }}</q-badge>
              <span class="mod-list__count">
                {{ $t('moderationPage.namesIndexed', { indexed: $formatNumber(entry.indexed), total: $formatNumber(entry.total) }) }}
              </span>
            </li>
          </ul>
        </div>

        <div class="mod-subscribe">
          <h3 class="mod-subtitle">{{ $t('moderationPage.subscribeTitle') }}</h3>
          <p class="mod-section__hint">
            {{ $t('moderationPage.subscribeHint') }}
          </p>
          <div class="mod-subscribe__row">
            <q-input v-model="newListOwner" dense outlined :label="$t('moderationPage.listOwnerLabel')" :aria-label="$t('moderationPage.listOwnerLabel')" />
            <q-select v-model="newListType" :options="listTypeOptions" dense outlined emit-value map-options :label="$t('moderationPage.listTypeLabel')" :aria-label="$t('moderationPage.listTypeLabel')" />
            <q-btn unelevated no-caps color="primary" icon="add" :label="$t('moderationPage.subscribe')" :disable="!newListOwner.trim()" @click="subscribeList(newListOwner, newListType, true)" />
          </div>
          <p v-if="!$hiveStore.user.username" class="mod-section__hint">{{ $t('moderationPage.signInToSubscribe') }}</p>
        </div>

        <div class="mod-discovery">
          <div class="mod-section__head">
            <div>
              <h3 class="mod-subtitle">{{ $t('moderationPage.discoverTitle') }}</h3>
              <p class="mod-section__hint">
                {{ $t('moderationPage.discoverHint') }}
              </p>
            </div>
            <q-btn flat dense no-caps icon="refresh" :label="$t('moderationPage.refreshCounts')" :loading="discoveryLoading" @click="loadDiscoveryCounts" />
          </div>

          <div v-for="group in discoveryGroups" :key="'discover-' + group.key" class="mod-discovery__group">
            <h4 class="mod-discovery__group-title">{{ group.label }}</h4>
            <div class="mod-discovery__grid">
              <article v-for="item in group.items" :key="item.id" class="mod-discovery__card">
                <div class="mod-discovery__head">
                  <div>
                    <div class="mod-discovery__title">{{ item.title }}</div>
                    <router-link :to="'/@' + item.owner" class="mod-discovery__owner">@{{ item.owner }}</router-link>
                  </div>
                  <div class="mod-discovery__badges">
                    <q-badge color="blue-grey-9">{{ item.type }}</q-badge>
                    <q-badge :color="item.status === 'legacy' ? 'grey-8' : item.status === 'large' ? 'orange-9' : 'green-9'" :text-color="item.status === 'large' ? 'black' : undefined">{{ item.statusLabel }}</q-badge>
                  </div>
                </div>
                <p class="mod-discovery__text">{{ item.description }}</p>
                <p class="mod-discovery__count">
                  {{ $t('moderationPage.namesCount', { count: $formatNumber(item.count) }) }}
                  <span v-if="!item.live">{{ $t('moderationPage.approxAsOf', { date: item.asOf }) }}</span>
                  <span v-else>{{ $t('moderationPage.live') }}</span>
                </p>
                <p class="mod-discovery__caution">{{ item.caution }}</p>
                <div class="mod-discovery__actions">
                  <q-btn v-if="item.supported !== false && !item.subscribed" flat dense no-caps color="primary" icon="add" :label="$t('moderationPage.subscribe')" @click="subscribeList(item.owner, item.type, true)" />
                  <span v-else-if="item.supported === false" class="mod-discovery__unsupported">{{ $t('moderationPage.notSupported') }}</span>
                  <span v-else class="mod-discovery__subscribed">{{ $t('moderationPage.subscribed') }}</span>
                  <router-link :to="'/@' + item.owner" class="mod-link">{{ $t('moderationPage.ownerProfile') }}</router-link>
                </div>
                <p v-if="item.unsupportedReason" class="mod-discovery__unsupported-reason">{{ item.unsupportedReason }}</p>
              </article>
            </div>
          </div>
        </div>

        <div v-if="suggestedLists.length" class="mod-list-owner">
          <h3 class="mod-subtitle">{{ $t('moderationPage.suggestedListsTitle') }}</h3>
          <ul class="mod-list">
            <li v-for="list in suggestedLists" :key="'suggested-' + list.type + ':' + list.owner">
              <router-link :to="'/@' + list.owner">@{{ list.owner }}</router-link>
              <q-badge color="blue-grey-9">{{ list.type }}</q-badge>
              <button type="button" class="mod-link" @click="subscribeList(list.owner, list.type, true)">{{ $t('moderationPage.subscribe') }}</button>
            </li>
          </ul>
        </div>

        <div class="mod-option">
          <div>
            <div class="mod-option__label">{{ $t('moderationPage.overrideFollowsLabel') }}</div>
            <div class="mod-option__hint">{{ $t('moderationPage.overrideFollowsHint') }}</div>
          </div>
          <q-toggle
            :model-value="moderation.listsOverrideFollows"
            color="primary"
            :aria-label="$t('moderationPage.overrideFollowsLabel')"
            @update:model-value="moderation.setListsOverrideFollows($event)"
          />
        </div>

        <p v-if="contextNote" class="mod-section__hint" role="status">{{ contextNote }}</p>
      </section>

      <section class="mod-section" aria-labelledby="mod-overrides-title">
        <div class="mod-section__head">
          <div>
            <h2 id="mod-overrides-title" class="mod-section__title">{{ $t('moderationPage.overridesTitle') }}</h2>
            <p class="mod-section__hint">{{ $t('moderationPage.overridesHint') }}</p>
          </div>
          <q-btn v-if="hasOverrides" flat dense no-caps color="primary" icon="restart_alt" :label="$t('moderationPage.clearAll')" @click="clearOverrides" />
        </div>

        <div v-if="!hasOverrides" class="mod-empty">{{ $t('moderationPage.noOverrides') }}</div>
        <div v-else class="mod-overrides">
          <div v-if="moderation.skinShowAuthors.length" class="mod-override-group">
            <h3 class="mod-subtitle">{{ $t('moderationPage.alwaysShow') }}</h3>
            <ul class="mod-list">
              <li v-for="author in moderation.skinShowAuthors" :key="'show-' + author">
                <router-link :to="'/@' + author">@{{ author }}</router-link>
                <button type="button" class="mod-link" @click="moderation.clearSkinOverride(author)">{{ $t('common.remove') }}</button>
              </li>
            </ul>
          </div>
          <div v-if="moderation.skinHideAuthors.length" class="mod-override-group">
            <h3 class="mod-subtitle">{{ $t('moderationPage.alwaysHide') }}</h3>
            <ul class="mod-list">
              <li v-for="author in moderation.skinHideAuthors" :key="'hide-' + author">
                <router-link :to="'/@' + author">@{{ author }}</router-link>
                <button type="button" class="mod-link" @click="moderation.clearSkinOverride(author)">{{ $t('common.remove') }}</button>
              </li>
            </ul>
          </div>
          <div v-if="moderation.showItems.length" class="mod-override-group">
            <h3 class="mod-subtitle">{{ $t('moderationPage.shownItems') }}</h3>
            <ul class="mod-list">
              <li v-for="item in moderation.showItems" :key="'item-' + item">
                <span>{{ item }}</span>
                <button type="button" class="mod-link" @click="moderation.clearItemOverride(item)">{{ $t('common.remove') }}</button>
              </li>
            </ul>
          </div>
          <div v-if="moderation.hideItems.length" class="mod-override-group">
            <h3 class="mod-subtitle">{{ $t('moderationPage.hiddenItems') }}</h3>
            <ul class="mod-list">
              <li v-for="item in moderation.hideItems" :key="'hidden-' + item">
                <span>{{ item }}</span>
                <button type="button" class="mod-link" @click="moderation.clearItemOverride(item)">{{ $t('common.remove') }}</button>
              </li>
            </ul>
          </div>
          <div v-if="moderation.ignoredVoters.length" class="mod-override-group">
            <h3 class="mod-subtitle">{{ $t('moderationPage.ignoredVoters') }}</h3>
            <ul class="mod-list">
              <li v-for="voter in moderation.ignoredVoters" :key="'voter-' + voter">
                <router-link :to="'/@' + voter">@{{ voter }}</router-link>
                <button type="button" class="mod-link" @click="moderation.unignoreVoter(voter)">{{ $t('common.remove') }}</button>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section class="mod-section" aria-labelledby="mod-skins-title">
        <div class="mod-section__head">
          <div>
            <h2 id="mod-skins-title" class="mod-section__title">{{ $t('moderationPage.skinsTitle') }}</h2>
            <p class="mod-section__hint">{{ $t('moderationPage.skinsHint') }}</p>
          </div>
          <q-btn outline no-caps color="primary" icon="palette" :label="$t('moderationPage.skinSafety')" to="/appearance#skin-safety" />
        </div>
        <p class="mod-section__hint">
          {{ $t('moderationPage.skinsNote') }}
        </p>
      </section>

      <section class="mod-section" aria-labelledby="mod-export-title">
        <div class="mod-section__head">
          <div>
            <h2 id="mod-export-title" class="mod-section__title">{{ $t('moderationPage.exportTitle') }}</h2>
            <p class="mod-section__hint">{{ $t('moderationPage.exportHint') }}</p>
          </div>
        </div>
        <div class="mod-export-actions">
          <q-btn unelevated no-caps color="primary" icon="download" :label="$t('moderationPage.downloadPolicy')" @click="downloadPolicy" />
          <q-btn outline no-caps color="primary" icon="content_copy" :label="$t('moderationPage.copyJson')" @click="copyPolicy" />
          <q-btn outline no-caps color="primary" icon="upload" :label="$t('moderationPage.importFile')" @click="$refs.fileInput.click()" />
          <input ref="fileInput" type="file" accept="application/json,.json" class="mod-file" @change="readFile" />
        </div>
        <q-input
          v-model="importText"
          type="textarea"
          outlined
          autogrow
          :label="$t('moderationPage.pastePolicyLabel')"
          class="mod-import"
        />
        <q-btn unelevated no-caps color="primary" :label="$t('moderationPage.applyPastedPolicy')" :disable="!importText.trim()" @click="applyImport" />
      </section>

      <section class="mod-section mod-section--danger" aria-labelledby="mod-reset-title">
        <div class="mod-section__head">
          <div>
            <h2 id="mod-reset-title" class="mod-section__title">{{ $t('moderationPage.resetTitle') }}</h2>
            <p class="mod-section__hint">{{ $t('moderationPage.resetHint') }}</p>
          </div>
        </div>
        <div class="mod-export-actions">
          <q-btn outline no-caps color="primary" icon="help_outline" :label="$t('moderationPage.showBalancedExplanation')" @click="resetDisclosure" />
          <q-btn outline no-caps color="negative" icon="restart_alt" :label="$t('moderationPage.resetPolicy')" @click="resetPolicy" />
        </div>
      </section>
    </div>
  </q-page>
</template>

<style scoped>
.mod-page {
  min-width: 0;
}

.mod-shell {
  width: 100%;
  max-width: 1080px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.mod-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.mod-title {
  margin: 0.25rem 0 0.4rem;
  font-size: clamp(1.6rem, 3vw, 2.1rem);
  line-height: 1.15;
}

.mod-intro {
  max-width: 780px;
  margin: 0;
  color: var(--c-text-muted);
  line-height: 1.6;
}

.mod-section {
  margin-top: var(--space-5);
  padding: var(--space-4);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.mod-section__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.mod-section__title {
  margin: 0;
  font-size: var(--fs-base);
}

.mod-section__hint {
  margin: 0.25rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.mod-presets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.mod-preset {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.7rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface);
  color: var(--c-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.mod-preset span {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.mod-preset.is-active {
  border-color: var(--c-primary);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--c-primary) 18%, transparent);
}

.mod-table-wrap {
  margin-top: var(--space-3);
  overflow-x: auto;
}

.mod-table {
  width: 100%;
  border-collapse: collapse;
  min-width: 620px;
}

.mod-table th,
.mod-table td {
  padding: 0.3rem 0.4rem;
  border-bottom: 1px solid var(--c-border);
  text-align: left;
  font-size: var(--fs-xs);
  vertical-align: middle;
}

.mod-table thead th {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.mod-table tbody th {
  font-weight: 600;
}

.mod-list-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.mod-list-card {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.6rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.mod-list-card strong {
  color: var(--c-text);
  font-size: var(--fs-md);
}

.mod-list-card__label {
  color: var(--c-text);
  font-weight: 600;
  font-size: var(--fs-xs);
}

.mod-list-owner {
  margin-top: var(--space-3);
}

.mod-discovery {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--c-border);
}

.mod-discovery__group {
  margin-top: var(--space-3);
}

.mod-discovery__group-title {
  margin: 0 0 var(--space-2);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.mod-discovery__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: var(--space-2);
}

.mod-discovery__card {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.mod-discovery__head {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  align-items: flex-start;
}

.mod-discovery__title {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 700;
}

.mod-discovery__owner {
  color: var(--c-link);
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.mod-discovery__badges {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  align-items: flex-end;
}

.mod-discovery__text,
.mod-discovery__count,
.mod-discovery__caution {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.mod-discovery__count {
  color: var(--c-text);
  font-weight: 600;
}

.mod-discovery__caution {
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.mod-discovery__actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin-top: auto;
  padding-top: 0.3rem;
}

.mod-discovery__subscribed {
  color: var(--c-positive);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.mod-discovery__unsupported {
  color: var(--c-warning);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.mod-discovery__unsupported-reason {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.mod-subscribe {
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--c-border);
}

.mod-subscribe__row {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
  align-items: center;
  margin-top: var(--space-2);
}

.mod-subscribe__row .q-field {
  min-width: 190px;
}

.mod-list__count {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.mod-tag-row {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-top: var(--space-3);
}

.mod-tag-row .q-field {
  flex: 1;
  min-width: 200px;
}

.mod-tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  max-height: 10rem;
  margin-top: var(--space-2);
  overflow-y: auto;
}

.mod-subtitle {
  margin: 0 0 0.35rem;
  font-size: var(--fs-xs);
}

.mod-list {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--fs-xs);
}

.mod-list li {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.mod-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--c-border);
}

.mod-option__label {
  font-size: var(--fs-sm);
  font-weight: 600;
}

.mod-option__hint {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.mod-link {
  border: 0;
  background: none;
  color: var(--c-link);
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
}

.mod-empty {
  margin-top: var(--space-3);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.mod-overrides {
  display: grid;
  gap: var(--space-3);
  margin-top: var(--space-3);
}

.mod-export-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.mod-file {
  display: none;
}

.mod-import {
  margin-top: var(--space-3);
}

.mod-section--danger {
  border-color: color-mix(in srgb, var(--c-negative) 30%, var(--c-border));
}
</style>

<script>
import { formatNumber, t } from 'src/i18n'
import { CONTENT_CUSTOM_SURFACES, CONTENT_DISPLAY, CONTENT_SIGNALS } from 'src/services/moderation/moderationContent'
import { BLOCKED_LINK_DOMAINS, BLOCKED_LINK_SOURCE, BLOCKED_LINK_URLS } from 'src/services/blockedLinks'
import { exportFile } from 'quasar'
import { setPageMeta } from 'src/utils/pageMeta'
import { useModerationStore } from 'src/stores/moderation'
import {
  buildListSubscription,
  isSubscribed,
  isValidListOwner,
  listMemberCount
} from 'src/services/followLists'
import { DISCOVERY_GROUP_LABELS, DISCOVERY_LISTS } from 'src/services/moderation/moderationLists'
import { fetchModerationListEntries } from 'src/services/moderation/moderationData'
import { normalizeIgnoredTag } from 'src/services/tagFilters'
import {
  SAFETY_FLOOR_SOURCES,
  ensureSafetyFloor,
  safetyFloorState
} from 'src/services/safetyFloor'

const PRESETS = [
  { value: 'open', labelKey: 'moderationPage.presets.open.label', detailKey: 'moderationPage.presets.open.detail' },
  { value: 'balanced', labelKey: 'moderationPage.presets.balanced.label', detailKey: 'moderationPage.presets.balanced.detail' },
  { value: 'strict', labelKey: 'moderationPage.presets.strict.label', detailKey: 'moderationPage.presets.strict.detail' },
  { value: 'follow-only', labelKey: 'moderationPage.presets.followOnly.label', detailKey: 'moderationPage.presets.followOnly.detail' },
  { value: 'custom', labelKey: 'moderationPage.presets.custom.label', detailKey: 'moderationPage.presets.custom.detail' }
]

const SIGNAL_LABEL_KEYS = {
  safetyFloor: 'moderationPage.signal.safetyFloor',
  mute: 'moderationPage.signal.mute',
  listMute: 'moderationPage.signal.listMute',
  blacklist: 'moderationPage.signal.blacklist',
  community: 'moderationPage.signal.community',
  reputation: 'moderationPage.signal.reputation',
  downvotes: 'moderationPage.signal.downvotes',
  nsfw: 'moderationPage.signal.nsfw',
  followOnly: 'moderationPage.signal.followOnly'
}

const SURFACE_LABEL_KEYS = {
  feed: 'moderationPage.surface.feed',
  comment: 'moderationPage.surface.comment',
  community: 'moderationPage.surface.community',
  search: 'moderationPage.surface.search'
}

export default {
  name: 'ModerationPage',
  data () {
    return {
      presetOptions: PRESETS,
      contentSignals: CONTENT_SIGNALS,
      customSurfaces: CONTENT_CUSTOM_SURFACES,
      importText: '',
      refreshing: false,
      newIgnoredTag: '',
      newListOwner: '',
      newListType: 'mute',
      discoveryCounts: {},
      discoveryLoading: false
    }
  },
  computed: {
    displayOptions () {
      return CONTENT_DISPLAY.map(value => ({ label: t('moderationPage.display.' + value), value }))
    },
    listTypeOptions () {
      return [
        { label: t('moderationPage.listType.mute'), value: 'mute' },
        { label: t('moderationPage.listType.blacklist'), value: 'blacklist' }
      ]
    },
    moderation () {
      return useModerationStore()
    },
    followedLists () {
      const rows = []
      for (const owner of this.moderation.context.followedMuteOwners || []) {
        rows.push({
          type: 'mute',
          owner: owner.name,
          description: owner.description,
          members: listMemberCount(owner.name, 'mute', this.moderation.context),
          truncated: this.truncatedList(owner.name, 'mute')
        })
      }
      for (const owner of this.moderation.context.followedBlacklistOwners || []) {
        rows.push({
          type: 'blacklist',
          owner: owner.name,
          description: owner.description,
          members: listMemberCount(owner.name, 'blacklist', this.moderation.context),
          truncated: this.truncatedList(owner.name, 'blacklist')
        })
      }
      return rows
    },
    truncatedLists () {
      return Array.isArray(this.moderation.context.listTruncated)
        ? this.moderation.context.listTruncated
        : []
    },
    safetyFloorNamesCount () {
      return safetyFloorState.names.length
    },
    safetyFloorSourceRows () {
      if (Array.isArray(safetyFloorState.sources) && safetyFloorState.sources.length) {
        return safetyFloorState.sources
      }
      return SAFETY_FLOOR_SOURCES.map(source => ({
        ...source,
        status: source.seed.length ? 'seed' : 'idle',
        names: source.seed,
        total: source.seed.length,
        truncated: false,
        error: '',
        loadedAt: 0
      }))
    },
    blockedLinkSource () {
      return BLOCKED_LINK_SOURCE
    },
    blockedLinkDomains () {
      return BLOCKED_LINK_DOMAINS
    },
    blockedLinkUrls () {
      return BLOCKED_LINK_URLS
    },
    safetyFloorNote () {
      if (!this.moderation.safetyFloorEnabled) {
        return t('moderationPage.safetyFloorNoteOff')
      }
      if (safetyFloorState.error) {
        return t('moderationPage.safetyFloorNoteError')
      }
      return ''
    },
    discoveryGroups () {
      const context = this.moderation.context
      const groups = []
      for (const [key, label] of Object.entries(DISCOVERY_GROUP_LABELS)) {
        const items = DISCOVERY_LISTS
          .filter(item => item.group === key)
          .map(item => ({
            ...item,
            count: this.discoveryCounts[item.id] ?? item.knownCount,
            live: Object.prototype.hasOwnProperty.call(this.discoveryCounts, item.id),
            subscribed: isSubscribed(item.owner, item.type, context)
          }))
        if (items.length) groups.push({ key, label, items })
      }
      return groups
    },
    suggestedLists () {
      const context = this.moderation.context
      const refs = this.moderation.policy.lists || {}
      const rows = []
      for (const owner of refs.muteOwners || []) {
        if (!isSubscribed(owner, 'mute', context)) rows.push({ owner, type: 'mute' })
      }
      for (const owner of refs.blacklistOwners || []) {
        if (!isSubscribed(owner, 'blacklist', context)) rows.push({ owner, type: 'blacklist' })
      }
      return rows
    },
    hasOverrides () {
      const overrides = this.moderation.policy.overrides || {}
      return ['showAuthors', 'hideAuthors', 'showItems', 'hideItems', 'ignoredVoters']
        .some(key => Array.isArray(overrides[key]) && overrides[key].length > 0)
    },
    contextNote () {
      if (!this.$hiveStore.user.username) return t('moderationPage.contextSignIn')
      const status = this.moderation.context.status
      if (status === 'loading' || status === 'idle') return t('moderationPage.contextLoading')
      if (status === 'error') return t('moderationPage.contextError')
      const errors = Number(this.moderation.context.listErrors) || 0
      const truncated = this.truncatedLists.length
      const parts = []
      if (errors) parts.push(t('moderationPage.contextListErrors', { count: errors }))
      if (truncated) parts.push(t('moderationPage.contextTruncated', { count: truncated }))
      return parts.join(' ')
    }
  },
  mounted () {
    setPageMeta({
      title: t('moderationPage.metaTitle'),
      description: t('moderationPage.metaDescription'),
      url: '/settings/moderation'
    })
    this.sync()
    this.loadDiscoveryCounts()
    ensureSafetyFloor()
  },
  watch: {
    '$hiveStore.user.username' () {
      this.sync()
    }
  },
  methods: {
    sync () {
      this.moderation.setScope(this.$hiveStore.user.username || 'guest')
      this.moderation.ensureContext()
    },
    safetyFloorSourceStatus (source) {
      if (source.status === 'ready') {
        if (source.error) return t('moderationPage.statusRefreshFailed')
        if (source.truncated) {
          return t('moderationPage.statusPartialIndex', {
            names: formatNumber(source.names.length),
            total: formatNumber(source.total)
          })
        }
        return t('moderationPage.statusNamesChecked', { names: formatNumber(source.names.length) })
      }
      if (source.status === 'seed') {
        return t('moderationPage.statusBundledSnapshot', { names: formatNumber(source.names.length) })
      }
      if (source.status === 'error') return t('moderationPage.statusError')
      return t('moderationPage.statusChecking')
    },
    async loadDiscoveryCounts () {
      if (this.discoveryLoading) return
      this.discoveryLoading = true
      try {
        const targets = DISCOVERY_LISTS.filter(item => item.fetchCount)
        const results = await Promise.allSettled(targets.map(async item => {
          const entries = await fetchModerationListEntries(
            item.owner,
            item.type === 'mute' ? 'muted' : 'blacklisted'
          )
          return [item.id, entries.length]
        }))
        const next = { ...this.discoveryCounts }
        for (const result of results) {
          if (result.status === 'fulfilled') next[result.value[0]] = result.value[1]
        }
        this.discoveryCounts = next
      } finally {
        this.discoveryLoading = false
      }
    },
    refreshLists () {
      this.refreshing = true
      this.moderation.refreshContext().finally(() => { this.refreshing = false })
    },
    selectPreset (preset) {
      this.moderation.setPreset(preset)
    },
    addIgnoredTag () {
      const tag = normalizeIgnoredTag(this.newIgnoredTag)
      if (!tag) return
      this.moderation.ignoreTag(tag)
      this.newIgnoredTag = ''
    },
    removeIgnoredTag (tag) {
      this.moderation.unignoreTag(tag)
    },
    clearIgnoredTags () {
      this.moderation.clearIgnoredTags()
    },
    subscribeList (owner, type, subscribe) {
      const username = this.$hiveStore.user.username
      if (!username) {
        this.$q.notify({ type: 'negative', message: t('moderationPage.notifySignIn') })
        return
      }
      const name = String(owner || '').trim()
      if (!isValidListOwner(name)) {
        this.$q.notify({ type: 'negative', message: t('moderationPage.notifyValidAccount') })
        return
      }
      const known = DISCOVERY_LISTS.find(item => item.owner === name && item.type === type)
      if (known && known.supported === false) {
        this.$q.notify({
          type: 'negative',
          message: t('moderationPage.notifyListTooLarge'),
          caption: known.unsupportedReason,
          timeout: 5000
        })
        return
      }
      if (subscribe && isSubscribed(name, type, this.moderation.context)) {
        this.$q.notify({ message: t('moderationPage.notifyAlreadyFollowing'), color: 'primary', timeout: 1800 })
        return
      }
      const op = buildListSubscription(username, name, type, {
        subscribe,
        context: this.moderation.context
      })
      if (!op) {
        this.$q.notify({ type: 'negative', message: t('moderationPage.notifyCannotBuild') })
        return
      }
      this.$hiveStore.addToQueue(op)
      this.moderation.noteListSubscription(name, type, subscribe)
      this.newListOwner = ''
      this.$q.notify({
        message: t(subscribe ? 'moderationPage.subscriptionQueued' : 'moderationPage.unsubscribeQueued'),
        caption: t('moderationPage.queuedCaption'),
        color: 'primary',
        timeout: 3200
      })
    },
    truncatedList (owner, type) {
      const name = String(owner || '').toLowerCase()
      const wanted = type === 'mute' ? 'muted' : 'blacklisted'
      return this.truncatedLists.find(item => item.owner === name && item.type === wanted) || null
    },
    ruleFor (surface, signal) {
      return this.moderation.contentCustom?.[surface]?.[signal] || 'collapse'
    },
    setRule (surface, signal, value) {
      this.moderation.setCustomRule(surface, signal, value)
    },
    signalLabel (signal) {
      return SIGNAL_LABEL_KEYS[signal] ? t(SIGNAL_LABEL_KEYS[signal]) : signal
    },
    surfaceLabel (surface) {
      return SURFACE_LABEL_KEYS[surface] ? t(SURFACE_LABEL_KEYS[surface]) : surface
    },
    clearOverrides () {
      this.$q.dialog({
        title: t('moderationPage.clearOverridesTitle'),
        message: t('moderationPage.clearOverridesMessage'),
        cancel: { label: t('common.cancel'), flat: true },
        ok: t('moderationPage.clearOverridesAction')
      }).onOk(() => this.moderation.resetOverrides())
    },
    resetDisclosure () {
      this.moderation.resetDisclosure()
      this.$q.notify({ message: t('moderationPage.balancedExplanationAgain'), color: 'primary', timeout: 2200 })
    },
    resetPolicy () {
      this.$q.dialog({
        title: t('moderationPage.resetPolicyTitle'),
        message: t('moderationPage.resetPolicyMessage'),
        cancel: { label: t('common.cancel'), flat: true },
        ok: t('moderationPage.resetPolicy')
      }).onOk(() => {
        this.moderation.resetPolicy()
        this.$q.notify({ message: t('moderationPage.resetPolicyDone'), color: 'primary', timeout: 2200 })
      })
    },
    downloadPolicy () {
      const text = this.moderation.exportPolicyText()
      const ok = exportFile('hive-moderation-policy.json', text, 'application/json')
      if (ok !== true) this.$q.notify({ type: 'negative', message: t('moderationPage.downloadFailed') })
    },
    async copyPolicy () {
      const text = this.moderation.exportPolicyText()
      try {
        await navigator.clipboard.writeText(text)
        this.$q.notify({ message: t('moderationPage.policyCopied'), color: 'primary', timeout: 1800 })
      } catch {
        this.importText = text
        this.$q.notify({ message: t('moderationPage.clipboardUnavailable'), color: 'orange', timeout: 2600 })
      }
    },
    async readFile (event) {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return
      this.importText = await file.text()
      this.$q.notify({ message: t('moderationPage.fileLoaded'), color: 'primary', timeout: 2200 })
    },
    applyImport () {
      this.$q.dialog({
        title: t('moderationPage.applyPolicyTitle'),
        message: t('moderationPage.applyPolicyMessage'),
        cancel: { label: t('common.cancel'), flat: true },
        ok: t('moderationPage.applyPolicyAction')
      }).onOk(() => {
        const result = this.moderation.importPolicyText(this.importText)
        if (result.error) {
          this.$q.notify({ type: 'negative', message: result.error })
          return
        }
        this.importText = ''
        this.$q.notify({ message: t('moderationPage.policyImported'), color: 'primary', timeout: 2200 })
      })
    }
  }
}
</script>
