<template>
  <q-page class="studio-page">
    <div class="studio-shell">
      <customise-panel-header
        icon="brush"
        :eyebrow="$t('skinStudio.eyebrow')"
        :scope="$t('skinStudio.scope')"
        :title="$t('skinStudio.title')"
        :lede="$t('skinStudio.lede')"
      >
        <template #actions>
          <q-btn outline no-caps icon="input" :label="$t('skinStudio.importCode')" @click="openImport" />
          <q-btn v-if="username" outline no-caps icon="visibility" :label="$t('skinStudio.viewMyProfile')" :to="'/@' + username" />
        </template>
      </customise-panel-header>

      <q-card v-if="!username" flat bordered class="studio-empty">
        <q-icon name="login" size="2rem" color="primary" aria-hidden="true" />
        <h2>{{ $t('skinStudio.signInHeading') }}</h2>
        <p>{{ $t('skinStudio.signInBody') }}</p>
        <div class="studio-empty__actions">
          <q-btn unelevated no-caps color="primary" icon="login" :label="$t('userLogin.signIn')" @click="signIn" />
        </div>
      </q-card>

      <div v-else-if="!account" class="studio-loading">
        <q-skeleton type="rect" height="120px" />
        <q-skeleton type="rect" height="420px" class="q-mt-md" />
      </div>

      <div v-else class="studio-grid">
        <div class="studio-controls">
          <section class="studio-section">
            <div class="studio-section__head">
              <h2 class="studio-section__title">{{ $t('skinStudio.startFrom') }}</h2>
              <span class="studio-section__hint">{{ $t('skinStudio.presetHint') }}</span>
            </div>
            <div class="studio-row">
              <q-select
                v-model="presetId"
                :options="presetOptions"
                dense
                outlined
                emit-value
                map-options
                :label="$t('skinStudio.preset')"
                class="studio-grow"
                @update:model-value="applyPreset"
              />
              <q-btn outline no-caps icon="auto_awesome" :label="$t('skinStudio.paletteFromAvatar')" :loading="busy" @click="paletteFromAvatar" />
            </div>
          </section>

          <section class="studio-section">
            <h2 class="studio-section__title">{{ $t('skinStudio.identity') }}</h2>
            <div class="studio-row">
              <q-input v-model="draft.name" dense outlined :label="$t('skinStudio.skinName')" maxlength="40" class="studio-grow" />
              <q-btn-toggle
                v-model="modePlan"
                :options="[{ label: $t('skinStudio.optDark'), value: 'dark' }, { label: $t('skinStudio.optLight'), value: 'light' }, { label: $t('skinStudio.optBoth'), value: 'both' }]"
                dense
                no-caps
                toggle-color="primary"
                color="grey-9"
                text-color="grey-3"
                :aria-label="$t('skinStudio.modeAria')"
              />
            </div>
            <q-input v-model="draft.mood" dense outlined :label="$t('skinStudio.mood')" maxlength="80" class="q-mt-sm" />
            <div class="studio-row q-mt-sm">
              <q-input v-model="draft.designer" dense outlined :label="$t('skinStudio.designer')" maxlength="32" class="studio-grow" />
              <q-input v-model="draft.version" dense outlined :label="$t('skinStudio.version')" maxlength="20" class="studio-grow" />
              <q-input v-model="draft.license" dense outlined :label="$t('skinStudio.license')" maxlength="40" class="studio-grow" />
            </div>
            <p class="studio-section__hint q-mt-xs">{{ $t('skinStudio.designerHint') }}</p>
            <p v-if="isBoth" class="studio-section__hint q-mt-xs">
              {{ $t('skinStudio.bothHint') }}
            </p>
            <div v-if="legacyNote" class="studio-legacy" role="note">{{ legacyNote }}</div>
            <div v-if="remixNote" class="studio-remix" role="note">
              {{ remixNote }}
              <q-btn v-if="remixOriginal" flat dense no-caps icon="undo" :label="$t('skinStudio.resetToOriginal')" @click="resetRemix" />
            </div>
            <div class="studio-row q-mt-sm">
              <q-input v-model="draft.profile.status.text" dense outlined :label="$t('skinStudio.statusLine')" maxlength="80" class="studio-grow" />
              <q-select
                v-model="draft.profile.status.icon"
                :options="statusIconOptions"
                :disable="!statusText"
                dense
                outlined
                emit-value
                map-options
                :label="$t('skinStudio.statusIcon')"
                class="studio-grow"
              />
            </div>
            <p class="studio-section__hint q-mt-xs">
              {{ $t('skinStudio.statusHint') }}
            </p>
            <p v-if="!statusText && draft.profile.status.icon !== 'none'" class="studio-warning-note" role="note">
              {{ $t('skinStudio.statusIconWarning') }}
            </p>
          </section>

          <section class="studio-section">
            <div class="studio-section__head">
              <h2 class="studio-section__title">{{ $t('skinStudio.palette') }}</h2>
              <span class="studio-section__hint">{{ $t('skinStudio.paletteHint') }}</span>
            </div>
            <div v-if="isBoth" class="studio-row q-mb-sm">
              <q-select
                v-model="variantTarget"
                :options="variantTargetOptions"
                dense
                outlined
                emit-value
                map-options
                :label="$t('skinStudio.editingPalette')"
                class="studio-grow"
              />
              <span class="studio-section__hint">{{ $t('skinStudio.editingPaletteHint') }}</span>
            </div>
            <p v-else class="studio-section__hint q-mb-sm">
              {{ $t('skinStudio.onePaletteBefore') }} <strong>{{ $t('skinStudio.optBoth') }}</strong> {{ $t('skinStudio.onePaletteAfter') }}
            </p>
            <div class="studio-palette">
              <label v-for="field in colorFields" :key="field.key" class="studio-color">
                <span class="studio-color__label">{{ field.label }}</span>
                <span class="studio-color__controls">
                  <input
                    type="color"
                    class="studio-color__input"
                    :value="activeTokens[field.key]"
                    :aria-label="$t('skinStudio.colorAria', { label: field.label })"
                    @input="setColor(field.key, $event.target.value)"
                  />
                  <input
                    type="text"
                    class="studio-color__hex"
                    :value="activeTokens[field.key]"
                    maxlength="7"
                    spellcheck="false"
                    :aria-label="$t('skinStudio.hexAria', { label: field.label })"
                    @input="setColor(field.key, $event.target.value)"
                    @change="commitColor(field.key, $event)"
                  />
                </span>
              </label>
            </div>
            <p class="studio-section__hint q-mt-sm">{{ $t('skinStudio.palettePickHint') }}</p>
            <div class="studio-meter">
              <span class="studio-meter__item" :class="contrastClass(contrastText)">
                {{ $t('skinStudio.contrastText', { ratio: contrastText.toFixed(2) }) }}
              </span>
              <span class="studio-meter__item" :class="contrastClass(contrastMuted)">
                {{ $t('skinStudio.contrastMuted', { ratio: contrastMuted.toFixed(2) }) }}
              </span>
              <span class="studio-meter__item" :class="contrastClass(contrastPrimary)">
                {{ $t('skinStudio.contrastPrimary', { ratio: contrastPrimary.toFixed(2) }) }}
              </span>
            </div>
            <div role="group" v-if="isBoth" class="studio-meter" :aria-label="$t('skinStudio.variantContrastAria')">
              <span v-for="variant in variantMeters" :key="variant.mode" class="studio-meter__item" :class="contrastClass(variant.ratio)">
                {{ variant.label }} {{ variant.ratio.toFixed(2) }}:1
              </span>
            </div>
          </section>

          <section class="studio-section">
            <div class="studio-section__head">
              <h2 class="studio-section__title">{{ $t('skinStudio.typeAndShape') }}</h2>
              <span class="studio-section__hint">{{ $t('skinStudio.typeAndShapeHint') }}</span>
            </div>
            <div class="studio-row">
              <q-select v-model="draft.type.body" :options="typeBodyOptions" dense outlined emit-value map-options :label="$t('skinStudio.bodyType')" class="studio-grow" />
              <q-select v-model="draft.type.display" :options="typeDisplayOptions" dense outlined emit-value map-options :label="$t('skinStudio.displayType')" class="studio-grow" />
            </div>
            <div class="studio-row q-mt-sm">
              <q-select v-model="draft.shape.radius" :options="radiusOptions" dense outlined emit-value map-options :label="$t('skinStudio.corners')" class="studio-grow" />
              <q-select v-model="draft.shape.border" :options="borderOptions" dense outlined emit-value map-options :label="$t('skinStudio.borders')" class="studio-grow" />
              <q-select v-model="draft.shape.shadow" :options="shadowOptions" dense outlined emit-value map-options :label="$t('skinStudio.depth')" class="studio-grow" />
            </div>
          </section>

          <section class="studio-section">
            <div class="studio-section__head">
              <h2 class="studio-section__title">{{ $t('skinStudio.backdropAndPersonality') }}</h2>
              <span class="studio-section__hint">{{ $t('skinStudio.backdropHint') }}</span>
            </div>
            <div class="studio-row">
              <q-select v-model="draft.profile.background" :options="backgroundOptions" dense outlined emit-value map-options :label="$t('skinStudio.backdrop')" class="studio-grow" />
              <q-select v-model="draft.effects.texture" :options="textureOptions" dense outlined emit-value map-options :label="$t('skinStudio.textureOverlay')" class="studio-grow" />
              <q-select v-model="draft.effects.ambient" :options="ambientOptions" dense outlined emit-value map-options :label="$t('skinStudio.ambientMotion')" class="studio-grow" />
            </div>
            <div class="studio-row q-mt-sm">
              <q-select v-model="draft.profile.avatarFrame" :options="avatarOptions" dense outlined emit-value map-options :label="$t('skinStudio.avatarFrame')" class="studio-grow" />
              <q-select v-model="draft.profile.nameplate" :options="nameplateOptions" dense outlined emit-value map-options :label="$t('skinStudio.nameplate')" class="studio-grow" />
              <q-select v-model="draft.profile.card" :options="cardOptions" dense outlined emit-value map-options :label="$t('skinStudio.cards')" class="studio-grow" />
            </div>
            <p class="studio-section__hint q-mt-xs">
              {{ $t('skinStudio.appearanceHint') }}
            </p>
          </section>

          <section class="studio-section">
            <div class="studio-section__head">
              <h2 class="studio-section__title">{{ $t('skinStudio.atmosphere') }}</h2>
              <span class="studio-section__hint">{{ $t('skinStudio.atmosphereHint') }}</span>
            </div>
            <div class="studio-row">
              <q-select v-model="draft.profile.atmosphere.source" :options="atmosphereSourceOptions" dense outlined emit-value map-options :label="$t('skinStudio.source')" class="studio-grow" />
              <q-select v-model="draft.profile.atmosphere.treatment" :options="atmosphereTreatmentOptions" dense outlined emit-value map-options :label="$t('skinStudio.treatment')" class="studio-grow" />
              <q-select v-model="draft.profile.atmosphere.intensity" :options="atmosphereIntensityOptions" dense outlined emit-value map-options :label="$t('skinStudio.intensity')" class="studio-grow" />
              <q-select v-model="draft.profile.atmosphere.focus" :options="focusOptions" dense outlined emit-value map-options :label="$t('skinStudio.focalPoint')" class="studio-grow" />
            </div>
            <p v-if="draft.profile.atmosphere.source === 'cover' && coverWarning" class="studio-warning-note" role="note">{{ coverWarning }}</p>
            <div v-if="draft.profile.atmosphere.source === 'collage'" class="studio-atmosphere">
              <div class="studio-atmosphere__head">
                <span>{{ $t('skinStudio.chooseImages') }}</span>
                <span>{{ selectedCollage.length }} / 3</span>
              </div>
              <div v-if="atmosphereImages.length" class="studio-atmosphere__grid">
                <button
                  v-for="image in atmosphereImages"
                  :key="image.url"
                  type="button"
                  class="studio-atmosphere__item"
                  :class="{ 'is-selected': selectedCollage.includes(image.url) }"
                  :aria-pressed="selectedCollage.includes(image.url)"
                  :aria-label="image.label"
                  @click="toggleCollageImage(image.url)"
                >
                  <img :src="image.url" alt="" loading="lazy" />
                  <span>{{ image.label }}</span>
                </button>
              </div>
              <p v-else class="studio-section__hint">{{ $t('skinStudio.noAtmosphereImages') }}</p>
            </div>
            <div v-if="draft.profile.atmosphere.source !== 'none'" class="studio-atmosphere-preview">
              <div class="studio-atmosphere-preview__head">
                <span>{{ $t('skinStudio.atmospherePreview') }}</span>
                <span>{{ atmospherePreviewLabel }}</span>
              </div>
              <div class="studio-atmosphere-preview__frame" :style="atmospherePreviewStyle">
                <atmosphere :theme="previewTheme" :account="account" />
              </div>
              <p class="studio-section__hint q-mt-xs">
                {{ $t('skinStudio.atmospherePreviewHint') }}
              </p>
            </div>
          </section>

          <section class="studio-section">
            <div class="studio-section__head">
              <h2 class="studio-section__title">{{ $t('skinStudio.visualLanguage') }}</h2>
              <span class="studio-section__hint">{{ $t('skinStudio.visualLanguageHint') }}</span>
            </div>
            <div class="studio-row">
              <q-select v-model="draft.profile.visual.link" :options="linkOptions" dense outlined emit-value map-options :label="$t('skinStudio.links')" class="studio-grow" />
              <q-select v-model="draft.profile.visual.button" :options="buttonOptions" dense outlined emit-value map-options :label="$t('skinStudio.buttons')" class="studio-grow" />
              <q-select v-model="draft.profile.visual.chip" :options="chipOptions" dense outlined emit-value map-options :label="$t('skinStudio.chips')" class="studio-grow" />
            </div>
            <div class="studio-row q-mt-sm">
              <q-select v-model="draft.profile.visual.divider" :options="dividerOptions" dense outlined emit-value map-options :label="$t('skinStudio.dividers')" class="studio-grow" />
              <q-select v-model="draft.profile.visual.image" :options="imageOptions" dense outlined emit-value map-options :label="$t('skinStudio.postImages')" class="studio-grow" />
              <q-select v-model="draft.profile.visual.gradient" :options="gradientOptions" dense outlined emit-value map-options :label="$t('skinStudio.gradient')" class="studio-grow" />
            </div>
            <p class="studio-section__hint q-mt-xs">
              {{ $t('skinStudio.visualLanguagePreviewHint') }}
            </p>
          </section>

          <section class="studio-section">
            <div class="studio-section__head">
              <h2 class="studio-section__title">{{ $t('skinStudio.blogSite') }}</h2>
              <span class="studio-section__hint">{{ $t('skinStudio.blogSiteHint') }}</span>
            </div>
            <div class="studio-row">
              <q-select v-model="blogWidth" :options="blogWidthOptions" dense outlined emit-value map-options :label="$t('skinStudio.blogWidth')" class="studio-grow" />
              <q-select v-model="blogHero" :options="blogHeroOptions" dense outlined emit-value map-options :label="$t('skinStudio.blogHero')" class="studio-grow" />
              <q-select v-if="blogHero === 'cover'" v-model="blogFocus" :options="focusOptions" dense outlined emit-value map-options :label="$t('skinStudio.heroFocalPoint')" class="studio-grow" />
            </div>
            <p class="studio-section__hint q-mt-xs">
              {{ $t('skinStudio.generatedCss', { size: Math.round(generatedBlogBytes / 1024) }) }}
            </p>
            <div class="studio-row q-mt-sm">
              <q-btn flat no-caps icon="visibility" :label="$t('skinStudio.previewBlog')" @click="previewTarget = 'blog'" />
              <q-btn outline no-caps icon="collections" :label="$t('skinStudio.applyGeneratedBlogSkin')" :loading="blogBusy" :disable="!validation.ok || !username" @click="applyGeneratedBlog" />
              <q-btn v-if="importPack?.blog" unelevated no-caps color="primary" icon="inventory_2" :label="$t('skinStudio.applyPackToBlog')" :loading="blogBusy" @click="applyPackBlog" />
              <q-btn v-if="importPack?.blog && importPack?.theme" unelevated no-caps color="primary" icon="publish" :label="$t('skinStudio.publishSkinAndBlog')" :loading="blogBusy" :disable="!validation.ok" @click="publishPack" />
            </div>
            <p v-if="importPack?.blog" class="studio-section__hint q-mt-xs">
              {{ $t('skinStudio.importPackHint', { summary: importPackSummary }) }}
            </p>
          </section>

          <section class="studio-section">
            <div class="studio-section__head">
              <h2 class="studio-section__title">{{ $t('skinStudio.profileShelf') }}</h2>
              <span class="studio-section__hint">{{ $t('skinStudio.profileShelfHint') }}</span>
            </div>
            <div class="studio-row">
              <q-select
                v-model="draft.profile.circle"
                :options="circleOptions"
                :disable="!followingNames.length"
                multiple
                use-input
                use-chips
                dense
                outlined
                :label="$t('skinStudio.hiveCircle')"
                class="studio-grow"
                @filter="filterCircle"
              />
            </div>
            <div v-for="(link, index) in draft.profile.links || []" :key="'link-' + index" class="studio-row q-mt-sm">
              <q-input v-model="link.label" dense outlined :label="$t('skinStudio.linkLabel')" maxlength="24" class="studio-grow" />
              <q-input v-model="link.href" dense outlined label="https://…" maxlength="300" class="studio-grow" />
              <q-select v-model="link.icon" :options="linkIconOptions" dense outlined emit-value map-options :label="$t('skinStudio.icon')" class="studio-link-icon" />
              <q-btn flat dense no-caps icon="delete_outline" :aria-label="$t('skinStudio.removeLink')" @click="removeLink(index)" />
            </div>
            <q-btn v-if="(draft.profile.links || []).length < 5" flat dense no-caps icon="add_link" :label="$t('skinStudio.addProfileLink')" class="q-mt-sm" @click="addLink" />
            <div class="studio-row q-mt-sm">
              <q-select v-model="draft.profile.post" :options="postOptions" dense outlined emit-value map-options :label="$t('skinStudio.profileShelfPosts')" class="studio-grow" />
            </div>
            <p class="studio-section__hint q-mt-xs">
              {{ $t('skinStudio.profileShelfLinksHint') }}
            </p>
          </section>

          <section class="studio-section">
            <div class="studio-section__head">
              <h2 class="studio-section__title">{{ $t('skinStudio.badges') }}</h2>
              <span class="studio-section__hint">{{ $t('skinStudio.badgesHint') }}</span>
            </div>
            <badge-picker
              :badges="earnedBadges"
              :selected="selectedBadgeKeys"
              :level-badge="badgeSuggestions.level"
              :show-level="draft.profile.badges.showLevel"
              :limit="6"
              :loading="badgeLoading"
              :status="badgeSourceStatus"
              :updated-at="badgeUpdatedAt"
              @update:selected="selectedBadgeKeys = $event"
              @update:show-level="draft.profile.badges.showLevel = $event"
              @refresh="loadBadges(true)"
            />
          </section>

          <section class="studio-section studio-publish">
            <div class="studio-section__head">
              <h2 class="studio-section__title">{{ $t('skinStudio.publish') }}</h2>
              <span class="studio-section__hint">{{ $t('skinStudio.publishSize', { size }) }}</span>
            </div>
            <div class="studio-publish__state" role="status">
              <span v-if="isDirty" class="studio-publish__dirty">
                <q-icon name="edit_note" size="15px" aria-hidden="true" />
                {{ $t('skinStudio.unpublishedChanges') }}
              </span>
              <span v-else-if="publishedFingerprint" class="studio-publish__saved">
                <q-icon name="check_circle" size="15px" aria-hidden="true" />
                {{ $t('skinStudio.matchesPublished') }}
              </span>
              <span v-else class="studio-publish__saved">
                <q-icon name="cloud_off" size="15px" aria-hidden="true" />
                {{ $t('skinStudio.notPublishedYetLong') }}
              </span>
              <q-btn
                v-if="isDirty"
                flat
                dense
                no-caps
                icon="undo"
                :label="$t('skinStudio.discardChanges')"
                @click="resetDraft"
              />
            </div>
            <div v-if="validation.errors.length" class="studio-errors" role="alert">
              <div v-for="error in validation.errors" :key="error">{{ error }}</div>
            </div>
            <div v-else-if="validation.warnings.length" class="studio-warnings">
              <div v-for="warning in validation.warnings" :key="warning">{{ warning }}</div>
            </div>
            <div class="studio-publish__actions">
              <q-btn outline no-caps icon="content_copy" :label="$t('skinStudio.copyThemeCode')" @click="copyThemeCode" />
              <q-btn outline no-caps icon="code" :label="$t('skinStudio.copyJson')" @click="copyJson" />
              <q-btn outline no-caps icon="download" :label="$t('skinStudio.download')" @click="downloadJson" />
              <q-btn outline no-caps icon="inventory_2" :label="$t('skinStudio.downloadPack')" @click="downloadPack" />
              <q-btn outline no-caps color="negative" icon="delete_outline" :label="$t('skinStudio.unpublish')" @click="openUnpublish" />
              <q-btn unelevated no-caps color="primary" icon="publish" :label="$t('skinStudio.publishToHive')" :disable="!canPublish" @click="openPublish" />
            </div>
            <p class="studio-publish__note">
              {{ $t('skinStudio.publishNoteBefore') }} <code>account_update2</code>
              {{ $t('skinStudio.publishNoteAfter') }}
            </p>
          </section>
        </div>

        <div v-if="previewExpanded" class="studio-preview__backdrop" aria-hidden="true" @click="previewExpanded = false"></div>
        <aside class="studio-preview" :class="{ 'is-expanded': previewExpanded, 'is-collapsed': previewCollapsed }" :aria-label="$t('skinStudio.previewAria')">
          <div class="studio-preview__head">
            <div class="studio-preview__title">
              <span>{{ $t('skinStudio.livePreview') }}</span>
              <span class="studio-preview__hint">{{ $t('skinStudio.updatesAsYouEdit') }}</span>
            </div>
            <div class="studio-preview__controls">
              <q-btn
                class="studio-preview__collapse"
                flat
                dense
                round
                :icon="previewCollapsed ? 'expand_more' : 'expand_less'"
                :aria-label="previewCollapsed ? $t('skinStudio.expandPreview') : $t('skinStudio.collapsePreview')"
                @click="previewCollapsed = !previewCollapsed"
              />
              <q-btn-toggle
                v-model="previewTarget"
                :options="[{ label: $t('skinStudio.optProfile'), value: 'profile' }, { label: $t('skinStudio.optBlog'), value: 'blog' }]"
                dense
                no-caps
                toggle-color="primary"
                color="transparent"
                text-color="grey-6"
                :aria-label="$t('skinStudio.previewTargetAria')"
              />
              <q-btn-toggle
                v-if="isBoth"
                v-model="previewMode"
                :options="[{ label: $t('skinStudio.optDark'), value: 'dark' }, { label: $t('skinStudio.optLight'), value: 'light' }]"
                dense
                no-caps
                toggle-color="primary"
                color="transparent"
                text-color="grey-6"
                :aria-label="$t('skinStudio.previewModeAria')"
              />
              <q-btn
                flat
                dense
                round
                :icon="previewExpanded ? 'fullscreen_exit' : 'fullscreen'"
                :aria-label="previewExpanded ? $t('skinStudio.closeFullPreview') : $t('skinStudio.openFullPreview')"
                @click="previewExpanded = !previewExpanded"
              />
            </div>
          </div>
          <div class="studio-preview__meta">
            <span class="studio-preview__pill">{{ previewTarget === 'blog' ? $t('skinStudio.blogPreview') : $t('skinStudio.profilePreview') }}</span>
            <span class="studio-preview__pill">{{ previewModeLabel }}</span>
            <span v-if="isBoth" class="studio-preview__editing">{{ $t('skinStudio.editingThe', { variant: variantTargetLabel }) }}</span>
            <span v-if="isDirty" class="studio-preview__dirty">
              <q-icon name="edit_note" size="13px" aria-hidden="true" />
              {{ $t('skinStudio.unpublished') }}
            </span>
            <span v-else-if="publishedFingerprint" class="studio-preview__saved">
              <q-icon name="check_circle" size="13px" aria-hidden="true" />
              {{ $t('skinStudio.published') }}
            </span>
            <span v-else class="studio-preview__saved">
              <q-icon name="cloud_off" size="13px" aria-hidden="true" />
              {{ $t('skinStudio.notPublishedYet') }}
            </span>
          </div>
          <div class="studio-preview__body">
            <blog-design-preview
              v-if="previewTarget === 'blog'"
              :theme="previewTheme"
              :mode="previewMode"
              :width="blogWidth"
              :layout="'grid'"
              :typography="'theme'"
              :hero="blogHero"
              :hero-focus="blogFocus"
              :title="previewBlogTitle"
              :account="username"
              :avatar="avatar"
              :css="generatedBlogCss"
              height="100%"
              class="studio-preview__blog"
            />
            <profile-skin
              v-else
              :preview-theme="previewTheme"
              :preview-mode="previewMode"
              :account="account"
              :author="username"
              :reputation="account && account.reputation"
              context="profile"
            >
              <template #default="{ theme }">
              <div class="studio-mock">
                <div class="studio-mock__cover"></div>
                <div class="studio-mock__hero">
                  <div class="account-header__avatar studio-mock__avatar-wrap">
                    <q-avatar size="76px" class="studio-mock__avatar">
                      <q-img :src="avatar" :alt="$t('skinStudio.avatarAlt', { account: username })" />
                    </q-avatar>
                  </div>
                  <h2 class="account-header__name studio-mock__name">@{{ username }}</h2>
                  <p class="studio-mock__bio">{{ $t('skinStudio.mockBio') }}</p>
                  <div class="studio-mock__tabs">
                    <span class="is-active">{{ $t('skinStudio.optBlog') }}</span><span>{{ $t('skinStudio.mockTabPosts') }}</span><span>{{ $t('skinStudio.mockTabWallet') }}</span>
                  </div>
                </div>
                <profile-shelf v-if="theme" :theme="theme" :account="account" :preview-badges="previewBadges" preview />
                <div class="studio-mock__grid">
                  <article class="studio-mock__card account-card">
                    <div class="studio-mock__eyebrow">{{ $t('skinStudio.mockFromBlog') }}</div>
                    <h3>{{ $t('skinStudio.mockPostTitle') }}</h3>
                    <p>{{ $t('skinStudio.mockPostBody') }}</p>
                    <div class="studio-mock__image postbody">
                      <img :src="previewImage" alt="" />
                    </div>
                    <span class="studio-mock__caption">{{ $t('skinStudio.mockImageCaption', { image: imageLabel }) }}</span>
                    <span class="studio-mock__link studio-mock__link--static">{{ $t('skinStudio.mockReadPost') }}</span>
                  </article>
                  <article class="studio-mock__card account-card">
                    <div class="studio-mock__eyebrow">{{ $t('skinStudio.mockAbout') }}</div>
                    <p>{{ $t('skinStudio.mockAboutBody') }}</p>
                    <div class="studio-mock__actions">
                      <span class="studio-mock__button studio-mock__button--static">{{ $t('skinStudio.mockFollow') }}</span>
                      <span class="skin-badge-chip studio-mock__chip">Hive</span>
                    </div>
                    <hr class="studio-mock__divider" />
                    <span class="studio-mock__gradient" aria-hidden="true"></span>
                  </article>
                </div>
              </div>
              </template>
            </profile-skin>
          </div>
        </aside>
      </div>
    </div>

    <q-dialog v-model="publishOpen" persistent>
      <q-card class="studio-dialog">
        <q-card-section>
          <div class="studio-eyebrow">{{ $t('skinStudio.confirm') }}</div>
          <h2 class="studio-dialog__title">{{ $t('skinStudio.publishDialogTitle') }}</h2>
          <p class="studio-dialog__text">
            {{ $t('skinStudio.publishDialogBefore') }} <code>account_update2</code> {{ $t('skinStudio.publishDialogMiddle') }}
            <code>banksia.io</code> {{ $t('skinStudio.publishDialogAfter') }}
          </p>
          <pre class="studio-diff">{{ publishDiff }}</pre>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps :label="$t('common.cancel')" v-close-popup />
          <q-btn unelevated no-caps color="primary" icon="publish" :label="$t('skinStudio.queuePublish')" @click="confirmPublish" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="unpublishOpen" persistent>
      <q-card class="studio-dialog">
        <q-card-section>
          <div class="studio-eyebrow">{{ $t('skinStudio.confirm') }}</div>
          <h2 class="studio-dialog__title">{{ $t('skinStudio.unpublishDialogTitle') }}</h2>
          <p class="studio-dialog__text">
            {{ $t('skinStudio.unpublishDialogBefore') }} <code>account_update2</code> {{ $t('skinStudio.unpublishDialogMiddle') }}
            <code>banksia.io</code> {{ $t('skinStudio.unpublishDialogAfter') }}
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps :label="$t('common.cancel')" v-close-popup />
          <q-btn unelevated no-caps color="negative" icon="delete_outline" :label="$t('skinStudio.queueUnpublish')" @click="confirmUnpublish" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="importOpen">
      <q-card class="studio-dialog studio-import">
        <q-card-section>
          <div class="studio-eyebrow">{{ $t('skinStudio.importEyebrow') }}</div>
          <h2 class="studio-dialog__title">{{ $t('skinStudio.importDialogTitle') }}</h2>
          <p class="studio-dialog__text">{{ $t('skinStudio.importDialogBody') }}</p>
          <q-input v-model="importUrl" dense outlined label="https://…/theme-pack.json" class="q-mt-sm" spellcheck="false" />
          <q-input
            v-model="importCode"
            type="textarea"
            autogrow
            outlined
            :label="$t('skinStudio.importCodePlaceholder')"
            class="q-mt-sm"
            spellcheck="false"
          />
          <div v-if="importError" class="studio-errors" role="alert">{{ importError }}</div>
          <div v-else-if="importWarnings.length" class="studio-warnings">
            <div v-for="warning in importWarnings" :key="warning">{{ warning }}</div>
          </div>
          <div v-if="importPreview" class="studio-import__preview">
            <profile-skin :preview-theme="importPreview" :preview-mode="importPreview.mode" :account="account" :author="importPreview.author || username" context="profile">
              <div class="studio-import__mock">
                <span class="studio-import__name">{{ importPreview.name }}</span>
                <span class="studio-import__mode">{{ importPreview.mode === 'light' ? $t('skinStudio.optLight') : $t('skinStudio.optDark') }} · {{ importPreview.mood }}</span>
                <span v-if="importPackSummary" class="studio-import__mode">{{ $t('skinStudio.importPackLine', { summary: importPackSummary, size: Math.round(importPackBytes / 1024) }) }}</span>
                <span class="studio-import__swatches">
                  <span v-for="swatch in importSwatches" :key="swatch" :style="{ background: swatch }"></span>
                </span>
              </div>
            </profile-skin>
          </div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps :label="$t('common.cancel')" v-close-popup />
          <q-btn outline no-caps icon="translate" :label="$t('skinStudio.checkCode')" :loading="importBusy" @click="decodeImport" />
          <q-btn unelevated no-caps color="primary" icon="check" :label="$t('skinStudio.useThisTheme')" :disable="!importPreview" @click="applyImport" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<style scoped>
.studio-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.studio-shell {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.studio-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.studio-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.studio-title {
  margin: 0.3rem 0;
  font-size: clamp(1.7rem, 3.2vw, 2.2rem);
  font-weight: 650;
  letter-spacing: -0.025em;
}

.studio-intro {
  max-width: 72ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.studio-head__actions {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.studio-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(340px, 0.72fr);
  gap: var(--space-4);
  align-items: start;
}

.studio-controls {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.studio-section {
  padding: 0.9rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.studio-section__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: 0.6rem;
}

.studio-section__title {
  margin: 0 0 0.5rem;
  font-size: var(--fs-base);
  font-weight: 600;
}

.studio-section__hint {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.studio-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.studio-grow {
  flex: 1 1 170px;
  min-width: 140px;
}

.studio-link-icon {
  flex: 0 0 132px;
}

.studio-palette {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
  gap: 0.4rem;
}

.studio-color {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
}

.studio-color__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  text-transform: capitalize;
}

.studio-color__controls {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.studio-color__input {
  width: 28px;
  height: 24px;
  padding: 0;
  border: 1px solid var(--c-border-subtle);
  border-radius: 4px;
  background: transparent;
  cursor: pointer;
}

.studio-color__hex {
  width: 64px;
  padding: 0.12rem 0.25rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: 4px;
  background: var(--c-bg);
  color: var(--c-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
}

.studio-meter {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: 0.5rem;
}

.studio-meter__item {
  padding: 0.15rem 0.45rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.studio-meter__item.is-good { color: var(--c-positive); border-color: color-mix(in srgb, var(--c-positive) 45%, transparent); }
.studio-meter__item.is-warn { color: var(--c-warning); border-color: color-mix(in srgb, var(--c-warning) 45%, transparent); }
.studio-meter__item.is-bad { color: var(--c-negative); border-color: color-mix(in srgb, var(--c-negative) 45%, transparent); }

.studio-remix {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.55rem;
  padding: 0.45rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-primary) 8%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.studio-import {
  width: min(720px, 96vw);
}

.studio-import__preview {
  margin-top: 0.7rem;
  overflow: hidden;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
}

.studio-import__mock {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 1.2rem;
}

.studio-import__name {
  font-size: var(--fs-base);
  font-weight: 650;
}

.studio-import__mode {
  color: var(--skin-muted, var(--c-text-muted));
  font-size: var(--fs-2xs);
}

.studio-import__swatches {
  display: flex;
  gap: 4px;
  margin-top: 0.35rem;
}

.studio-import__swatches span {
  width: 20px;
  height: 20px;
  border: 1px solid var(--c-border-subtle);
  border-radius: 50%;
}

.studio-legacy {
  margin-top: 0.55rem;
  padding: 0.45rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.studio-warning-note {
  margin: 0.5rem 0 0;
  padding: 0.4rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.studio-atmosphere {
  margin-top: 0.65rem;
}

.studio-atmosphere__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.studio-atmosphere__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
  gap: 0.35rem;
}

.studio-atmosphere__item {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.2rem;
  border: 2px solid transparent;
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-2xs);
  text-align: left;
  cursor: pointer;
}

.studio-atmosphere__item img {
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: 3px;
  object-fit: cover;
}

.studio-atmosphere__item.is-selected {
  border-color: var(--c-primary);
  color: var(--c-text);
}

.studio-atmosphere-preview {
  margin-top: 0.7rem;
}

.studio-atmosphere-preview__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 0.3rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.studio-atmosphere-preview__frame {
  position: relative;
  isolation: isolate;
  height: 150px;
  overflow: hidden;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-bg);
}

.studio-inline-action {
  margin-left: 0.25rem;
  padding: 0 0.2rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
}

.studio-publish__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.6rem;
}

.studio-publish__note {
  margin: 0.55rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.studio-errors,
.studio-warnings {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin-top: 0.4rem;
  padding: 0.5rem 0.6rem;
  border-radius: var(--radius-sm);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.studio-errors {
  border: 1px solid color-mix(in srgb, var(--c-negative) 40%, transparent);
  background: color-mix(in srgb, var(--c-negative) 8%, transparent);
  color: var(--c-negative);
}

.studio-warnings {
  border: 1px solid color-mix(in srgb, var(--c-warning) 40%, transparent);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-warning);
}

.studio-publish__state {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  flex-wrap: wrap;
  min-height: 26px;
  margin-top: 0.55rem;
  font-size: var(--fs-2xs);
}

.studio-publish__dirty,
.studio-preview__dirty {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-warning);
}

.studio-publish__saved,
.studio-preview__saved {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-text-faint);
}

.studio-preview {
  position: sticky;
  top: 82px;
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-height: calc(100vh - 98px);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  overflow: hidden;
}

.studio-preview__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding: 0.6rem 0.8rem;
  border-bottom: 1px solid var(--c-border-subtle);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.studio-preview__title {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
}

.studio-preview__controls {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.studio-preview__collapse {
  display: none;
}

.studio-preview.is-collapsed {
  max-height: none;
}

.studio-preview.is-collapsed .studio-preview__meta,
.studio-preview.is-collapsed .studio-preview__body {
  display: none;
}

.studio-preview__backdrop {
  position: fixed;
  inset: 0;
  z-index: 1999;
  background: color-mix(in srgb, var(--c-bg-deep) 72%, transparent);
}

.studio-preview.is-expanded {
  position: fixed;
  inset: 2vh 2vw;
  z-index: 2000;
  max-height: none;
  box-shadow: var(--c-shadow-pop);
}

.studio-preview.is-expanded .studio-mock {
  max-width: 1180px;
  margin: 0 auto;
}

.studio-preview__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 400;
}

.studio-preview__meta {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  padding: 0.35rem 0.8rem;
  border-bottom: 1px solid var(--c-border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.studio-preview__pill {
  padding: 0.1rem 0.4rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-subtle);
  font-weight: 600;
}

.studio-preview__editing {
  color: var(--c-text-faint);
}

.studio-preview__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  background: var(--c-bg);
}

.studio-preview__blog {
  min-height: 520px;
  height: 100%;
  border: 0;
  border-radius: 0;
}

/* The Studio already labels the preview; the authored-page chrome is noise here. */
.studio-preview__body :deep(.skin-badge) {
  display: none;
}

.studio-mock {
  min-height: 100%;
  color: var(--skin-text, var(--c-text));
}

.studio-mock__cover {
  height: 118px;
  background:
    linear-gradient(120deg, color-mix(in srgb, var(--skin-primary, var(--c-primary)) 35%, transparent), transparent 60%),
    linear-gradient(300deg, color-mix(in srgb, var(--skin-accent, var(--c-accent)) 28%, transparent), transparent 55%);
}

.studio-mock__hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  margin-top: -32px;
  padding: 0 1rem 0.7rem;
  text-align: center;
}

.studio-mock__avatar-wrap {
  display: inline-flex;
}

.studio-mock__name {
  margin: 0.2rem 0 0;
  font-size: var(--fs-lg);
}

.studio-mock__bio {
  margin: 0;
  color: var(--skin-muted, var(--c-text-muted));
  font-size: var(--fs-xs);
}

.studio-mock__tabs {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.45rem;
  padding: 0.3rem 0.5rem;
  border: 1px solid var(--skin-border, var(--c-border));
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
}

.studio-mock__tabs .is-active {
  color: var(--skin-primary, var(--c-primary));
  font-weight: 700;
}

.studio-mock__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr));
  gap: 0.6rem;
  padding: 0.7rem;
}

.studio-mock__card {
  padding: 0.7rem;
  background: var(--skin-surface, var(--c-surface));
}

.studio-mock__eyebrow {
  color: var(--skin-muted, var(--c-text-muted));
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.studio-mock__card h3 {
  margin: 0.2rem 0 0.3rem;
  font-size: var(--fs-base);
}

.studio-mock__card p {
  margin: 0;
  color: var(--skin-muted, var(--c-text-muted));
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.studio-mock__link {
  display: inline-block;
  margin-top: 0.4rem;
  color: var(--skin-primary, var(--c-primary));
  font-size: var(--fs-2xs);
  font-weight: 700;
  text-decoration: none;
}

.studio-mock__link--static {
  cursor: default;
}

.studio-mock__button--static {
  display: inline-flex;
  align-items: center;
  padding: 0.3rem 0.7rem;
  border-radius: var(--radius-pill);
  background: var(--skin-primary, var(--c-primary));
  color: var(--skin-on-primary, var(--c-on-primary));
  font-size: var(--fs-2xs);
  font-weight: 700;
}

.studio-mock__image {
  display: flex;
  justify-content: center;
  margin-top: 0.55rem;
}

.studio-mock__image img {
  display: block;
  width: 176px;
  max-width: 100%;
  height: 132px;
  object-fit: cover;
}

.studio-mock__caption {
  display: block;
  margin-top: 0.3rem;
  color: var(--skin-muted, var(--c-text-muted));
  font-size: var(--fs-2xs);
  text-align: center;
}

.studio-mock__actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  margin-top: 0.5rem;
}

.studio-mock__chip {
  display: inline-block;
  padding: 0.14rem 0.45rem;
  border: 1px solid color-mix(in srgb, var(--skin-border, var(--c-border)) 70%, transparent);
  background: color-mix(in srgb, var(--skin-primary, var(--c-primary)) 18%, transparent);
  color: var(--skin-primary, var(--c-primary));
  font-size: var(--fs-2xs);
  font-weight: 700;
}

.studio-mock__divider {
  width: 100%;
  height: 1px;
  margin: 0.6rem 0 0;
  border: 0;
  background: var(--skin-border, var(--c-border));
}

.studio-mock__gradient {
  display: block;
  height: 6px;
  margin-top: 0.55rem;
  border-radius: var(--skin-radius-pill, var(--radius-pill));
  background: var(--skin-gradient, var(--skin-primary, var(--c-primary)));
}

.studio-empty,
.studio-loading {
  padding: 2rem;
  text-align: center;
}

.studio-empty h2 {
  margin: 0.6rem 0 0.3rem;
}

.studio-empty p {
  max-width: 52ch;
  margin: 0 auto 1rem;
  color: var(--c-text-muted);
}

.studio-empty__actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.studio-dialog {
  width: min(620px, 94vw);
  background: var(--c-surface);
}

.studio-dialog__title {
  margin: 0.2rem 0 0.4rem;
  font-size: var(--fs-md);
}

.studio-dialog__text {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.studio-diff {
  max-height: 260px;
  margin: 0.7rem 0 0;
  padding: 0.6rem;
  overflow: auto;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-code-bg);
  color: var(--c-code-text);
  font-size: var(--fs-2xs);
  line-height: 1.4;
  white-space: pre-wrap;
  word-break: break-all;
}

@media (max-width: 1023px) {
  .studio-grid {
    grid-template-columns: 1fr;
  }

  .studio-preview {
    top: 62px;
    order: -1;
    max-height: 46vh;
    z-index: 2;
  }

  .studio-preview__collapse {
    display: inline-flex;
  }
}

@media (max-width: 599px) {
  .studio-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .studio-preview {
    top: 56px;
    max-height: 42vh;
  }
}
</style>

<script>
import ProfileSkin from 'components/theme/ProfileSkin.vue'
import ProfileShelf from 'components/theme/ProfileShelf.vue'
import BadgePicker from 'components/theme/BadgePicker.vue'
import BlogDesignPreview from 'components/theme/BlogDesignPreview.vue'
import CustomisePanelHeader from 'components/customise/CustomisePanelHeader.vue'
import Atmosphere from 'components/theme/Atmosphere.vue'
import { fetchAccount, fetchAccountPosts, fetchFollowingNames } from 'src/services/chain/chainData'
import { openLogin } from 'src/utils/openLogin'
import { fetchBadgeSuggestions } from 'src/services/badges'
import { readUploadHistory } from 'src/services/imageHost'
import { postMetadata } from 'src/services/post/posts'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { buildThemeOperation, mergeThemeMetadata, readAccountTheme, removeThemeMetadata, THEME_NAMESPACE } from 'src/themes/account'
import { getTheme, THEMES } from 'src/themes/registry'
import { isHttpsImageUrl, parseTheme, validateTheme, THEME_SCHEMA } from 'src/themes/schema'
import { buildThemePack, parseThemePack } from 'src/themes/pack'
import { BRAND } from 'src/config/brand'
import { decodeThemeCode, encodeThemeCode } from 'src/themes/shareCode'
import { generateBlogSkinCss } from 'src/themes/blogSkin'
import { buildBlogSkinOperation, buildThemePackOperation, fetchThemePack } from 'src/services/themePack'
import { setPageMeta } from 'src/utils/pageMeta'
import { safeJsonParse } from 'src/utils/safeHtml'
import { contrast, ensureContrast, hslToHex, hueFor, isHexColor, mix, rgbToHsl } from 'src/themes/color'
import { tokensFor } from 'src/themes/tokens'
import { t } from 'src/i18n'

function clone (value) {
  return JSON.parse(JSON.stringify(value))
}

// A local stand-in image so the image treatments (rounded, polaroid, stamp,
// duotone) are visible in the Studio without touching the network.
const PREVIEW_IMAGE = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">' +
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
  '<stop offset="0" stop-color="#2b3a67"/><stop offset="1" stop-color="#8a5a44"/>' +
  '</linearGradient></defs><rect width="640" height="360" fill="url(#g)"/>' +
  '<circle cx="500" cy="88" r="52" fill="#f3d9a4" opacity="0.85"/>' +
  '<path d="M0 300 L180 190 L320 265 L470 160 L640 280 V360 H0Z" fill="#141a2e" opacity="0.9"/>' +
  '</svg>'
)

function baseDraft (username) {
  const base = getTheme('neon-tide')
  return {
    schema: THEME_SCHEMA,
    scope: 'profile',
    id: String(username || 'my').toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 40),
    name: t('skinStudio.defaultName'),
    mood: t('skinStudio.defaultMood'),
    description: '',
    author: username,
    designer: '',
    version: '',
    license: '',
    remixedFrom: null,
    tags: ['dark', 'custom'],
    mode: 'dark',
    tokens: clone(base.tokens),
    type: clone(base.type),
    shape: clone(base.shape),
    effects: clone(base.effects),
    profile: {
      background: 'mesh',
      avatarFrame: 'ring',
      nameplate: 'gradient',
      card: 'glass',
      status: { text: '', icon: 'none' },
      circle: [],
      badges: { selected: [], showLevel: true },
      post: 'none',
      atmosphere: { source: 'none', treatment: 'duotone', intensity: 'medium', focus: 'center' },
      visual: { link: 'underline', button: 'solid', chip: 'pill', divider: 'hairline', image: 'none', gradient: 'none' },
      links: [],
      banner: null
    }
  }
}

function paletteFor (average, username, mode) {
  const hsl = average ? rgbToHsl(average) : { h: hueFor(username), s: 58, l: 50 }
  const hue = hsl.s < 12 ? hueFor(username) : hsl.h
  const sat = Math.max(38, Math.min(78, hsl.s || 58))
  const dark = mode === 'dark'
  const primary = hslToHex(hue, sat, dark ? 64 : 38)
  const secondary = hslToHex((hue + 48) % 360, sat, dark ? 62 : 36)
  const accent = hslToHex((hue + 300) % 360, sat, dark ? 70 : 42)
  return {
    bg: dark ? hslToHex(hue, 34, 6) : hslToHex(hue, 36, 95),
    surface: dark ? hslToHex(hue, 30, 11) : hslToHex(hue, 40, 98),
    surfaceAlt: dark ? hslToHex(hue, 28, 15) : hslToHex(hue, 34, 92),
    text: dark ? hslToHex(hue, 22, 92) : hslToHex(hue, 30, 12),
    muted: dark ? hslToHex(hue, 18, 66) : hslToHex(hue, 16, 38),
    border: dark ? hslToHex(hue, 24, 26) : hslToHex(hue, 20, 76),
    primary,
    secondary,
    accent,
    positive: dark ? '#81c784' : '#19753a',
    negative: dark ? '#e57373' : '#b42318',
    warning: dark ? '#ffb74d' : '#9a5b00',
    info: dark ? '#81d4fa' : '#0b6f8a'
  }
}

function variantFor (tokens, mode) {
  const dark = mode === 'dark'
  const surface = dark ? mix(tokens.primary, '#000000', 0.84) : '#ffffff'
  const bg = dark ? mix(tokens.primary, '#000000', 0.9) : mix(tokens.primary, '#ffffff', 0.94)
  const text = dark ? mix(tokens.primary, '#ffffff', 0.9) : mix(tokens.primary, '#000000', 0.86)
  return {
    bg,
    surface,
    surfaceAlt: dark ? mix(tokens.primary, '#000000', 0.78) : mix(tokens.primary, '#ffffff', 0.88),
    text: ensureContrast(text, surface, 4.5),
    muted: ensureContrast(dark ? mix(tokens.primary, '#ffffff', 0.6) : mix(tokens.primary, '#000000', 0.55), surface, 4.5),
    border: dark ? mix(tokens.primary, '#000000', 0.62) : mix(tokens.primary, '#ffffff', 0.62),
    primary: ensureContrast(tokens.primary, surface, 3),
    secondary: ensureContrast(tokens.secondary, surface, 3),
    accent: ensureContrast(tokens.accent, surface, 3),
    positive: ensureContrast(tokens.positive, surface, 4.5),
    negative: ensureContrast(tokens.negative, surface, 4.5),
    warning: ensureContrast(tokens.warning, surface, 4.5),
    info: ensureContrast(tokens.info, surface, 4.5)
  }
}

async function averageImageColor (url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      try {
        const size = 32
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const context = canvas.getContext('2d', { willReadFrequently: true })
        context.drawImage(image, 0, 0, size, size)
        const data = context.getImageData(0, 0, size, size).data
        let r = 0
        let g = 0
        let b = 0
        let count = 0
        for (let index = 0; index < data.length; index += 4) {
          const alpha = data[index + 3]
          if (alpha < 128) continue
          const red = data[index]
          const green = data[index + 1]
          const blue = data[index + 2]
          const max = Math.max(red, green, blue)
          const min = Math.min(red, green, blue)
          if (max < 24 || min > 238 || max - min < 8) continue
          r += red
          g += green
          b += blue
          count += 1
        }
        if (!count) return resolve(null)
        const rgb = { r: Math.round(r / count), g: Math.round(g / count), b: Math.round(b / count) }
        resolve('#' + [rgb.r, rgb.g, rgb.b].map(value => value.toString(16).padStart(2, '0')).join(''))
      } catch (error) {
        reject(error)
      }
    }
    image.onerror = () => reject(new Error('Could not read the avatar'))
    image.src = url
  })
}

export default {
  name: 'SkinStudio',
  components: { ProfileSkin, ProfileShelf, BadgePicker, BlogDesignPreview, CustomisePanelHeader, Atmosphere },
  data () {
    return {
      username: this.$hiveStore.user.username || '',
      account: null,
      draft: baseDraft(this.$hiveStore.user.username || ''),
      presetId: 'neon-tide',
      loadedRaw: '',
      busy: false,
      publishOpen: false,
      unpublishOpen: false,
      pendingOperation: null,
      pendingMerged: '',
      pendingUnpublish: null,
      legacyNote: '',
      remixOriginal: null,
      importOpen: false,
      importCode: '',
      importUrl: '',
      importPreview: null,
      importPack: null,
      importPackBytes: 0,
      importError: '',
      importWarnings: [],
      importBusy: false,
      blogBusy: false,
      blogWidth: 'comfortable',
      blogHero: 'cover',
      blogFocus: 'center',
      followingNames: [],
      circleFilter: '',
      circleLoading: false,
      badgeLoading: false,
      badgeSuggestions: { peakd: [], hivebuzz: [], level: null },
      badgeSourceStatus: { peakd: 'idle', hivebuzz: 'idle' },
      badgeUpdatedAt: 0,
      variantTarget: 'base',
      previewTarget: 'profile',
      previewMode: 'dark',
      previewExpanded: false,
      previewCollapsed: false,
      publishedDraft: null,
      publishedFingerprint: '',
      previewImage: PREVIEW_IMAGE,
      atmosphereImages: [],
      coverUrl: '',
      coverMeta: { width: 0, height: 0 },
      atmosphereSourceOptions: [
        { label: t('skinStudio.optNone'), value: 'none' },
        { label: t('skinStudio.optProfileCover'), value: 'cover' },
        { label: t('skinStudio.optImageCollage'), value: 'collage' }
      ],
      atmosphereTreatmentOptions: [
        { label: t('skinStudio.optNone'), value: 'none' },
        { label: t('skinStudio.optDuotone'), value: 'duotone' },
        { label: t('skinStudio.optGradient'), value: 'gradient' },
        { label: t('skinStudio.optGrain'), value: 'grain' },
        { label: t('skinStudio.optHalftone'), value: 'halftone' }
      ],
      atmosphereIntensityOptions: [
        { label: t('skinStudio.optSubtle'), value: 'subtle' },
        { label: t('skinStudio.optMedium'), value: 'medium' },
        { label: t('skinStudio.optStrong'), value: 'strong' }
      ],
      linkOptions: [
        { label: t('skinStudio.optUnderline'), value: 'underline' },
        { label: t('skinStudio.optGlow'), value: 'glow' },
        { label: t('skinStudio.optHighlighter'), value: 'highlighter' },
        { label: t('skinStudio.optBrackets'), value: 'bracket' }
      ],
      buttonOptions: [
        { label: t('skinStudio.optSolid'), value: 'solid' },
        { label: t('skinStudio.optOutline'), value: 'outline' },
        { label: t('skinStudio.optPill'), value: 'pill' },
        { label: t('skinStudio.optSquare'), value: 'square' },
        { label: t('skinStudio.optTicket'), value: 'ticket' }
      ],
      chipOptions: [
        { label: t('skinStudio.optPill'), value: 'pill' },
        { label: t('skinStudio.optSquare'), value: 'square' },
        { label: t('skinStudio.optStamp'), value: 'stamp' },
        { label: t('skinStudio.optTicket'), value: 'ticket' }
      ],
      dividerOptions: [
        { label: t('skinStudio.optHairline'), value: 'hairline' },
        { label: t('skinStudio.optDots'), value: 'dots' },
        { label: t('skinStudio.optWave'), value: 'wave' },
        { label: t('skinStudio.optHex'), value: 'hex' }
      ],
      imageOptions: [
        { label: t('skinStudio.optNone'), value: 'none' },
        { label: t('skinStudio.optRounded'), value: 'rounded' },
        { label: t('skinStudio.optPolaroid'), value: 'polaroid' },
        { label: t('skinStudio.optStamp'), value: 'stamp' },
        { label: t('skinStudio.optDuotone'), value: 'duotone' }
      ],
      gradientOptions: [
        { label: t('skinStudio.optNone'), value: 'none' },
        { label: t('skinStudio.optLeftToRight'), value: 'to-right' },
        { label: t('skinStudio.optTopToBottom'), value: 'to-bottom' },
        { label: t('skinStudio.optDiagonal'), value: 'diagonal' },
        { label: t('skinStudio.optRadial'), value: 'radial' }
      ],
      statusIconOptions: [
        { label: t('skinStudio.optNoIcon'), value: 'none' },
        { label: t('skinStudio.optSpark'), value: 'spark' },
        { label: t('skinStudio.optHammer'), value: 'hammer' },
        { label: t('skinStudio.optCoffee'), value: 'coffee' },
        { label: t('skinStudio.optMoon'), value: 'moon' },
        { label: t('skinStudio.optLeaf'), value: 'leaf' },
        { label: t('skinStudio.optAntenna'), value: 'antenna' },
        { label: t('skinStudio.optHeart'), value: 'heart' }
      ],
      postOptions: [
        { label: t('skinStudio.optNoPostCard'), value: 'none' },
        { label: t('skinStudio.optLatestPost'), value: 'latest' },
        { label: t('skinStudio.optPinnedPost'), value: 'pinned' },
        { label: t('skinStudio.optLatestPlusPinned'), value: 'both' }
      ],
      textureOptions: [
        { label: t('skinStudio.optNone'), value: 'none' },
        { label: t('skinStudio.optHexagons'), value: 'hex' },
        { label: t('skinStudio.optLineGrid'), value: 'grid' },
        { label: t('skinStudio.optScanlines'), value: 'scanlines' },
        { label: t('skinStudio.optGrain'), value: 'grain' },
        { label: t('skinStudio.optPaper'), value: 'paper' },
        { label: t('skinStudio.optLeaves'), value: 'leaves' },
        { label: t('skinStudio.optAurora'), value: 'aurora' },
        { label: t('skinStudio.optStars'), value: 'stars' },
        { label: t('skinStudio.optDamask'), value: 'damask' },
        { label: t('skinStudio.optTopography'), value: 'topography' },
        { label: t('skinStudio.optCircuit'), value: 'circuit' }
      ],
      focusOptions: [
        { label: t('skinStudio.optCenter'), value: 'center' },
        { label: t('skinStudio.optTop'), value: 'top' },
        { label: t('skinStudio.optBottom'), value: 'bottom' },
        { label: t('skinStudio.optLeft'), value: 'left' },
        { label: t('skinStudio.optRight'), value: 'right' },
        { label: t('skinStudio.optTopLeft'), value: 'top left' },
        { label: t('skinStudio.optTopRight'), value: 'top right' },
        { label: t('skinStudio.optBottomLeft'), value: 'bottom left' },
        { label: t('skinStudio.optBottomRight'), value: 'bottom right' }
      ],
      linkIconOptions: [
        { label: t('skinStudio.optLink'), value: 'link' },
        { label: t('skinStudio.optWebsite'), value: 'public' },
        { label: t('skinStudio.optChat'), value: 'chat' },
        { label: t('skinStudio.optPhotos'), value: 'photo_camera' },
        { label: t('skinStudio.optCode'), value: 'code' },
        { label: t('skinStudio.optShop'), value: 'shopping_bag' },
        { label: t('skinStudio.optDocument'), value: 'description' },
        { label: t('skinStudio.optEmail'), value: 'email' },
        { label: t('skinStudio.optRss'), value: 'rss_feed' },
        { label: t('skinStudio.optLanguage'), value: 'language' }
      ],
      blogWidthOptions: [
        { label: t('skinStudio.optNarrow'), value: 'narrow' },
        { label: t('skinStudio.optComfortable'), value: 'comfortable' },
        { label: t('skinStudio.optWide'), value: 'wide' }
      ],
      blogHeroOptions: [
        { label: t('skinStudio.optCoverImage'), value: 'cover' },
        { label: t('skinStudio.optMinimal'), value: 'minimal' }
      ],
      colorFields: [
        { key: 'bg', label: t('skinStudio.optBackground') },
        { key: 'surface', label: t('skinStudio.optSurface') },
        { key: 'surfaceAlt', label: t('skinStudio.optSurfaceAlt') },
        { key: 'text', label: t('skinStudio.optText') },
        { key: 'muted', label: t('skinStudio.optMuted') },
        { key: 'border', label: t('skinStudio.optBorder') },
        { key: 'primary', label: t('skinStudio.optPrimary') },
        { key: 'secondary', label: t('skinStudio.optSecondary') },
        { key: 'accent', label: t('skinStudio.optAccent') },
        { key: 'positive', label: t('skinStudio.optPositive') },
        { key: 'negative', label: t('skinStudio.optNegative') },
        { key: 'warning', label: t('skinStudio.optWarning') },
        { key: 'info', label: t('skinStudio.optInfo') }
      ],
      typeBodyOptions: [
        { label: t('skinStudio.optSans'), value: 'sans' },
        { label: t('skinStudio.optSerif'), value: 'serif' },
        { label: t('skinStudio.optMono'), value: 'mono' },
        { label: t('skinStudio.optRounded'), value: 'rounded' },
        { label: t('skinStudio.optEditorial'), value: 'editorial' },
        { label: t('skinStudio.optClean'), value: 'clean' }
      ],
      typeDisplayOptions: [
        { label: t('skinStudio.optSans'), value: 'sans' },
        { label: t('skinStudio.optSerif'), value: 'serif' },
        { label: t('skinStudio.optCondensed'), value: 'grotesk' },
        { label: t('skinStudio.optMono'), value: 'mono' },
        { label: t('skinStudio.optEditorial'), value: 'editorial' },
        { label: t('skinStudio.optClean'), value: 'clean' }
      ],
      radiusOptions: [
        { label: t('skinStudio.optSharpCorners'), value: 'sharp' },
        { label: t('skinStudio.optSoft'), value: 'soft' },
        { label: t('skinStudio.optRound'), value: 'round' },
        { label: t('skinStudio.optPill'), value: 'pill' }
      ],
      borderOptions: [
        { label: t('skinStudio.optNone'), value: 'none' },
        { label: t('skinStudio.optHairline'), value: 'hairline' },
        { label: t('skinStudio.opt2px'), value: '2px' },
        { label: t('skinStudio.optDouble'), value: 'double' }
      ],
      shadowOptions: [
        { label: t('skinStudio.optNone'), value: 'none' },
        { label: t('skinStudio.optSoft'), value: 'soft' },
        { label: t('skinStudio.optCrisp'), value: 'crisp' },
        { label: t('skinStudio.optGlow'), value: 'glow' }
      ],
      backgroundOptions: [
        { label: t('skinStudio.optSolid'), value: 'solid' },
        { label: t('skinStudio.optMeshGlow'), value: 'mesh' },
        { label: t('skinStudio.optAurora'), value: 'aurora' },
        { label: t('skinStudio.optHorizonLines'), value: 'horizon' },
        { label: t('skinStudio.optStarfield'), value: 'starfield' },
        { label: t('skinStudio.optHexagons'), value: 'hex' },
        { label: t('skinStudio.optLineGrid'), value: 'grid' },
        { label: t('skinStudio.optScanlines'), value: 'scanlines' },
        { label: t('skinStudio.optGrain'), value: 'grain' },
        { label: t('skinStudio.optPaper'), value: 'paper' },
        { label: t('skinStudio.optLeaves'), value: 'leaves' },
        { label: t('skinStudio.optDamask'), value: 'damask' },
        { label: t('skinStudio.optTopography'), value: 'topography' },
        { label: t('skinStudio.optCircuit'), value: 'circuit' }
      ],
      avatarOptions: [
        { label: t('skinStudio.optNone'), value: 'none' },
        { label: t('skinStudio.optRing'), value: 'ring' },
        { label: t('skinStudio.optHexagon'), value: 'hex' },
        { label: t('skinStudio.optHalo'), value: 'halo' },
        { label: t('skinStudio.optOrbit'), value: 'orbit' },
        { label: t('skinStudio.optPixel'), value: 'pixel' },
        { label: t('skinStudio.optTicket'), value: 'ticket' }
      ],
      nameplateOptions: [
        { label: t('skinStudio.optPlain'), value: 'plain' },
        { label: t('skinStudio.optGradient'), value: 'gradient' },
        { label: t('skinStudio.optNeon'), value: 'neon' },
        { label: t('skinStudio.optEmbossed'), value: 'emboss' },
        { label: t('skinStudio.optStamp'), value: 'stamp' }
      ],
      cardOptions: [
        { label: t('skinStudio.optFlat'), value: 'flat' },
        { label: t('skinStudio.optGlass'), value: 'glass' },
        { label: t('skinStudio.optPaper'), value: 'paper' },
        { label: t('skinStudio.optTerminal'), value: 'terminal' },
        { label: t('skinStudio.optTicket'), value: 'ticket' }
      ],
      ambientOptions: [
        { label: t('skinStudio.optNone'), value: 'none' },
        { label: t('skinStudio.optDrift'), value: 'drift' },
        { label: t('skinStudio.optShimmer'), value: 'shimmer' },
        { label: t('skinStudio.optPulse'), value: 'pulse' }
      ]
    }
  },
  computed: {
    circleOptions () {
      const selected = Array.isArray(this.draft.profile.circle) ? this.draft.profile.circle : []
      const query = this.circleFilter.trim().toLowerCase()
      return [...new Set([...selected, ...this.followingNames])]
        .filter(name => !query || name.includes(query))
        .sort((a, b) => a.localeCompare(b))
        .slice(0, 60)
    },
    earnedBadges () {
      return [
        ...this.badgeSuggestions.peakd,
        ...this.badgeSuggestions.hivebuzz.filter(badge => badge.earned)
      ]
    },
    selectedBadgeKeys: {
      get () {
        return (this.draft.profile.badges?.selected || []).map(item => item.source + ':' + item.id)
      },
      set (keys) {
        const selected = []
        for (const key of Array.isArray(keys) ? keys.slice(0, 6) : []) {
          const index = String(key).indexOf(':')
          if (index < 1) continue
          const source = key.slice(0, index)
          const id = key.slice(index + 1)
          if (!['peakd', 'hivebuzz'].includes(source) || !id) continue
          selected.push({ source, id })
        }
        this.draft.profile.badges.selected = selected
      }
    },
    remixNote () {
      if (!this.draft.remixedFrom) return ''
      return t('skinStudio.remixNote', { account: this.draft.remixedFrom })
    },
    statusText () {
      return String(this.draft.profile?.status?.text || '').trim()
    },
    imageLabel () {
      return this.imageOptions.find(option => option.value === this.draft.profile.visual.image)?.label || t('skinStudio.optNone')
    },
    atmospherePreviewLabel () {
      const source = this.atmosphereSourceOptions.find(option => option.value === this.draft.profile.atmosphere.source)?.label || t('skinStudio.optNone')
      const treatment = this.atmosphereTreatmentOptions.find(option => option.value === this.draft.profile.atmosphere.treatment)?.label || t('skinStudio.optNone')
      const intensity = this.atmosphereIntensityOptions.find(option => option.value === this.draft.profile.atmosphere.intensity)?.label || t('skinStudio.optMedium')
      return `${source} · ${treatment} · ${intensity}`
    },
    atmospherePreviewStyle () {
      const theme = this.previewTheme
      if (!theme) return {}
      const tokens = tokensFor(theme, { mode: this.previewMode })
      return {
        ...tokens,
        '--skin-bg': tokens['--c-bg'],
        '--skin-surface': tokens['--c-surface'],
        '--skin-text': tokens['--c-text'],
        '--skin-muted': tokens['--c-text-muted'],
        '--skin-primary': tokens['--c-primary'],
        '--skin-secondary': tokens['--c-secondary'],
        '--skin-accent': tokens['--c-accent'],
        '--skin-border': tokens['--c-border']
      }
    },
    importSwatches () {
      if (!this.importPreview) return []
      const tokens = this.importPreview.tokens
      return [tokens.bg, tokens.surface, tokens.primary, tokens.secondary, tokens.accent, tokens.text]
    },
    previewBadges () {
      const byKey = new Map(this.earnedBadges.map(badge => [badge.source + ':' + badge.id, badge]))
      const badges = []
      if (this.draft.profile.badges?.showLevel && this.badgeSuggestions.level?.value) {
        badges.push(this.badgeSuggestions.level)
      }
      for (const item of this.draft.profile.badges?.selected || []) {
        const badge = byKey.get(item.source + ':' + item.id)
        if (badge) badges.push(badge)
      }
      return badges.slice(0, 7)
    },
    modePlan: {
      get () {
        return this.draft.variants && (this.draft.variants.dark || this.draft.variants.light)
          ? 'both'
          : (this.draft.mode === 'light' ? 'light' : 'dark')
      },
      set (value) {
        if (value === 'both') this.enableBothVariants()
        else {
          this.draft.mode = value === 'light' ? 'light' : 'dark'
          delete this.draft.variants
          this.variantTarget = 'base'
          this.previewMode = this.draft.mode
        }
      }
    },
    isBoth () {
      return Boolean(this.draft.variants && (this.draft.variants.dark || this.draft.variants.light))
    },
    variantTargetOptions () {
      return [
        { label: t('skinStudio.optDarkPalette'), value: 'dark' },
        { label: t('skinStudio.optLightPalette'), value: 'light' }
      ].filter(option => Boolean(this.draft.variants?.[option.value]))
    },
    variantTargetLabel () {
      if (this.variantTarget === 'light') return t('skinStudio.variantLightPalette')
      if (this.variantTarget === 'dark') return t('skinStudio.variantDarkPalette')
      return t('skinStudio.variantPalette')
    },
    previewModeLabel () {
      if (this.isBoth) return this.previewMode === 'light' ? t('skinStudio.lightVariant') : t('skinStudio.darkVariant')
      return this.draft.mode === 'light' ? t('skinStudio.lightSkin') : t('skinStudio.darkSkin')
    },
    isDirty () {
      if (!this.publishedFingerprint) return false
      const draft = this.validation.theme || this.draft
      try {
        return JSON.stringify(draft) !== this.publishedFingerprint
      } catch {
        return true
      }
    },
    activeTokens () {
      if (this.isBoth && this.variantTarget !== 'base') {
        return this.draft.variants[this.variantTarget]?.tokens || this.draft.tokens
      }
      return this.draft.tokens
    },
    variantMeters () {
      if (!this.isBoth) return []
      const rows = []
      for (const mode of ['dark', 'light']) {
        const tokens = this.draft.variants?.[mode]?.tokens
        if (tokens) rows.push({ mode, label: mode === 'dark' ? t('skinStudio.optDark') : t('skinStudio.optLight'), ratio: contrast(tokens.text, tokens.surface) })
      }
      return rows
    },
    selectedCollage () {
      return Array.isArray(this.draft.profile.banner?.images) ? this.draft.profile.banner.images : []
    },
    coverWarning () {
      if (!this.coverUrl) return t('skinStudio.noCoverWarning')
      const { width, height } = this.coverMeta
      if (width && width < 1200) return t('skinStudio.coverSmallWarning', { width })
      if (width && height && height > width) return t('skinStudio.coverPortraitWarning')
      return ''
    },
    presetOptions () {
      return THEMES.map(theme => ({ label: theme.name, value: theme.id, caption: theme.mood }))
    },
    avatar () {
      return hiveAvatarUrl(this.username, 'large')
    },
    validation () {
      return validateTheme(this.draft, { requireProfile: true })
    },
    previewTheme () {
      return this.validation.theme || this.draft
    },
    previewBlogTitle () {
      return String(this.draft.name || this.username || t('skinStudio.defaultBlogTitle'))
    },
    size () {
      try {
        return JSON.stringify(this.validation.theme || this.draft).length
      } catch {
        return 0
      }
    },
    generatedBlogCss () {
      return this.validation.theme ? generateBlogSkinCss(this.validation.theme) : ''
    },
    generatedBlogBytes () {
      return this.generatedBlogCss.length
    },
    importPackSummary () {
      if (!this.importPack) return ''
      const blogCss = this.importPack.blog?.css || ''
      return [
        this.importPack.blog ? t('skinStudio.packBlogSettings') : '',
        blogCss ? t('skinStudio.packBlogCss', { size: Math.round(blogCss.length / 1024) }) : '',
        this.importPack.assets?.length ? t('skinStudio.packAssets', { count: this.importPack.assets.length }) : ''
      ].filter(Boolean).join(' · ')
    },
    canPublish () {
      return Boolean(this.username && this.validation.ok && !this.busy)
    },
    contrastText () {
      return contrast(this.activeTokens.text, this.activeTokens.surface)
    },
    contrastMuted () {
      return contrast(this.activeTokens.muted, this.activeTokens.surface)
    },
    contrastPrimary () {
      return contrast(this.activeTokens.primary, this.activeTokens.bg)
    },
    publishDiff () {
      if (!this.pendingMerged) return ''
      try {
        const parsed = JSON.parse(this.pendingMerged)
        return JSON.stringify({ [THEME_NAMESPACE]: parsed[THEME_NAMESPACE] }, null, 2)
      } catch {
        return ''
      }
    }
  },
  watch: {
    '$route.query' (query) {
      // The Customise shell keeps this page alive across tabs. Re-read remix
      // and pack links when the query changes after the first mount.
      if (query?.remix) this.consumeRemix()
      if (query?.pack || query?.theme || query?.import) this.consumeImportLink()
    },
    previewExpanded (value) {
      if (value) this.previewCollapsed = false
      this.toggleBodyScroll(value)
    },
    variantTarget (value) {
      if (value === 'dark' || value === 'light') this.previewMode = value
    },
    'draft.profile.circle' (value) {
      if (Array.isArray(value) && value.length > 6) {
        this.draft.profile.circle = value.slice(0, 6)
        this.$q.notify({ message: t('skinStudio.circleLimit'), color: 'primary', timeout: 2200 })
      }
    },
    'draft.profile.atmosphere.source' (value) {
      if (value === 'collage' && !this.draft.profile.banner) {
        this.draft.profile.banner = { layout: 'mosaic', images: [] }
      }
    },
    'draft.profile.badges.selected' (value) {
      if (Array.isArray(value) && value.length > 6) {
        this.draft.profile.badges.selected = value.slice(0, 6)
        this.$q.notify({ message: t('skinStudio.badgeLimit'), color: 'primary', timeout: 2200 })
      }
    },
    '$hiveStore.user.username' (value) {
      this.username = value || ''
      this.followingNames = []
      this.badgeSuggestions = { peakd: [], hivebuzz: [], level: null }
      this.badgeSourceStatus = { peakd: 'idle', hivebuzz: 'idle' }
      this.badgeUpdatedAt = 0
      this.loadAccount()
    }
  },
  mounted () {
    setPageMeta({
      title: t('skinStudio.pageTitle'),
      description: t('skinStudio.pageDescription'),
      url: '/customise/profile'
    })
    this.loadAccount()
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onStudioVisibility)
  },
  beforeUnmount () {
    this.toggleBodyScroll(false)
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onStudioVisibility)
  },
  methods: {
    signIn () {
      openLogin()
    },
    toggleBodyScroll (locked) {
      if (typeof document === 'undefined') return
      document.body.style.overflow = locked ? 'hidden' : ''
    },
    async loadAccount () {
      if (!this.username) return
      this.busy = true
      try {
        let account = this.$hiveStore.accounts[this.username]
        if (!account) {
          account = await fetchAccount(this.username, { force: false })
          if (account) this.$hiveStore.updateAccountData(account)
        }
        this.account = account || null
        if (!account) return
        this.loadedRaw = account.posting_json_metadata || ''
        const stored = readAccountTheme(account)
        const existing = stored.theme
        if (existing) {
          this.draft = clone(existing)
          this.draft.author = this.username
          this.draft.scope = 'profile'
          this.ensureDraftShape()
          this.legacyNote = stored.legacy?.stickers
            ? t('skinStudio.legacyStickersNote')
            : ''
        } else {
          this.draft = baseDraft(this.username)
          this.legacyNote = ''
        }
        this.setPublished(this.draft)
        this.consumeRemix()
        this.consumeImportLink()
        this.syncVariantTarget()
        this.loadFollowing()
        this.loadBadges()
        this.loadAtmosphereImages()
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || t('skinStudio.loadAccountError') })
      } finally {
        this.busy = false
      }
    },
    consumeRemix () {
      if (typeof sessionStorage === 'undefined') return
      let payload
      try {
        payload = JSON.parse(sessionStorage.getItem('ausbit:theme:remix') || 'null')
      } catch {
        payload = null
      }
      sessionStorage.removeItem('ausbit:theme:remix')
      if (!payload?.theme) return
      const result = validateTheme(payload.theme, { requireProfile: true })
      if (!result.ok) return
      this.draft = clone(result.theme)
      this.draft.author = this.username
      this.draft.scope = 'profile'
      if (payload.author && payload.author !== this.username) this.draft.remixedFrom = payload.author
      this.ensureDraftShape()
      this.remixOriginal = clone(this.draft)
      this.legacyNote = ''
    },
    resetRemix () {
      if (!this.remixOriginal) return
      this.draft = clone(this.remixOriginal)
      this.ensureDraftShape()
      this.syncVariantTarget()
    },
    async consumeImportLink () {
      const query = this.$route && this.$route.query ? this.$route.query : {}
      const url = query.pack || query.theme || query.import || ''
      if (!url) return
      const result = await fetchThemePack(String(url))
      if (!result.ok) {
        this.$q.notify({
          type: 'negative',
          message: result.error || t('skinStudio.loadPackLinkError')
        })
        return
      }
      this.importPack = result.pack
      this.importPackBytes = JSON.stringify(result.pack).length
      const theme = result.pack?.theme
      if (theme) {
        this.draft = clone(theme)
        this.draft.author = this.username
        this.draft.scope = 'profile'
        this.ensureDraftShape()
        this.remixOriginal = clone(this.draft)
        this.syncVariantTarget()
        this.$q.notify({
          message: t('skinStudio.packLoadedToast'),
          color: 'primary',
          timeout: 3600
        })
        return
      }
      if (result.pack?.blog) {
        this.$q.notify({
          message: t('skinStudio.packBlogOnlyToast'),
          color: 'primary',
          timeout: 4200
        })
        return
      }
      this.importPack = null
      this.importPackBytes = 0
      this.$q.notify({ type: 'negative', message: t('skinStudio.packEmptyToast') })
    },
    addLink () {
      if (!Array.isArray(this.draft.profile.links)) this.draft.profile.links = []
      if (this.draft.profile.links.length >= 5) return
      this.draft.profile.links.push({ label: '', href: '', icon: 'link' })
    },
    removeLink (index) {
      if (!Array.isArray(this.draft.profile.links)) return
      this.draft.profile.links.splice(index, 1)
    },
    async applyPackBlog () {
      if (!this.importPack?.blog || !this.username) return
      this.blogBusy = true
      try {
        const fresh = await this.freshAccount()
        if (!fresh) return
        const result = await buildBlogSkinOperation(fresh, {
          settings: this.importPack.blog.settings || {},
          css: this.importPack.blog.css || ''
        })
        if (!result.ok || !result.operation) {
          this.$q.notify({ type: 'negative', message: result.error || t('skinStudio.prepareBlogPackError') })
          return
        }
        this.$hiveStore.addToQueue([this.username, 'posting', result.operation])
        this.$q.notify({
          type: 'positive',
          message: t('skinStudio.blogPackQueued'),
          caption: t('skinStudio.blogPackQueuedCaption')
        })
      } finally {
        this.blogBusy = false
      }
    },
    async publishPack () {
      if (!this.username || !this.validation.ok || !this.importPack?.blog) return
      this.blogBusy = true
      try {
        const fresh = await this.freshAccount()
        if (!fresh) return
        const pack = buildThemePack({
          theme: this.validation.theme,
          blog: this.importPack.blog,
          name: this.validation.theme.name,
          description: this.validation.theme.description,
          author: this.validation.theme.author,
          designer: this.validation.theme.designer,
          version: this.validation.theme.version,
          license: this.validation.theme.license
        })
        if (!pack.ok) {
          this.$q.notify({ type: 'negative', message: pack.errors[0] || t('skinStudio.buildPackError') })
          return
        }
        const result = await buildThemePackOperation(fresh, pack.pack)
        if (!result.ok || !result.operation) {
          this.$q.notify({ type: 'negative', message: result.error || t('skinStudio.preparePackError') })
          return
        }
        this.$hiveStore.addToQueue([this.username, 'posting', result.operation])
        this.$q.notify({
          type: 'positive',
          message: t('skinStudio.packQueued'),
          caption: t('skinStudio.packQueuedCaption', { size: result.size })
        })
      } finally {
        this.blogBusy = false
      }
    },
    async applyGeneratedBlog () {
      if (!this.username || !this.validation.ok) return
      this.blogBusy = true
      try {
        const fresh = await this.freshAccount()
        if (!fresh) return
        const result = await buildBlogSkinOperation(fresh, {
          settings: {
            theme: 'auto',
            mode: this.draft.mode === 'light' ? 'light' : 'dark',
            width: this.blogWidth,
            hero: this.blogHero,
            heroFocus: this.blogFocus
          },
          css: this.generatedBlogCss
        })
        if (!result.ok || !result.operation) {
          this.$q.notify({ type: 'negative', message: result.error || t('skinStudio.prepareBlogSkinError') })
          return
        }
        this.$hiveStore.addToQueue([this.username, 'posting', result.operation])
        this.$q.notify({
          type: 'positive',
          message: t('skinStudio.blogSkinQueued'),
          caption: t('skinStudio.blogSkinQueuedCaption')
        })
      } finally {
        this.blogBusy = false
      }
    },
    openImport () {
      this.importOpen = true
      this.importCode = ''
      this.importUrl = ''
      this.importPreview = null
      this.importPack = null
      this.importPackBytes = 0
      this.importError = ''
      this.importWarnings = []
    },
    async decodeImport () {
      this.importBusy = true
      this.importPreview = null
      this.importPack = null
      this.importPackBytes = 0
      this.importError = ''
      this.importWarnings = []
      try {
        const value = String(this.importCode || '').trim()
        if (!value && !this.importUrl.trim()) {
          this.importError = t('skinStudio.importEmptyError')
          return
        }
        let result
        if (this.importUrl.trim()) {
          result = await fetchThemePack(this.importUrl.trim())
          if (!result.ok) {
            this.importError = result.error || t('skinStudio.loadPackUrlError')
            return
          }
          this.importPack = result.pack
        } else if (/^https:\/\//i.test(value)) {
          result = await fetchThemePack(value)
          if (!result.ok) {
            this.importError = result.error || t('skinStudio.loadPackUrlError')
            return
          }
          this.importPack = result.pack
        } else if (value.startsWith('{')) {
          let parsed = null
          try { parsed = JSON.parse(value) } catch { parsed = null }
          if (parsed && parsed.schema === 'banksia.io/theme-pack@1') {
            result = parseThemePack(value)
            if (!result.ok) {
              this.importError = result.errors.join(' ')
              return
            }
            this.importPack = result.pack
          } else {
            result = parseTheme(value, { requireProfile: true })
            if (!result.ok) {
              this.importError = result.errors.join(' ')
              return
            }
          }
        } else {
          result = await decodeThemeCode(value)
          if (!result.ok) {
            this.importError = result.errors.join(' ')
            return
          }
        }
        const theme = result.theme || result.pack?.theme || null
        if (!theme) {
          this.importError = t('skinStudio.packNoThemeError')
          return
        }
        this.importPreview = theme
        this.importPack = result.pack || this.importPack
        this.importPackBytes = this.importPack ? JSON.stringify(this.importPack).length : 0
        this.importWarnings = result.warnings || []
      } catch (error) {
        this.importError = error?.message || t('skinStudio.readThemeError')
      } finally {
        this.importBusy = false
      }
    },
    applyImport () {
      if (!this.importPreview) return
      const sourceAuthor = this.importPreview.author
      this.draft = clone(this.importPreview)
      this.draft.author = this.username
      this.draft.scope = 'profile'
      if (sourceAuthor && sourceAuthor !== this.username) this.draft.remixedFrom = sourceAuthor
      this.ensureDraftShape()
      this.remixOriginal = clone(this.draft)
      this.importOpen = false
      this.syncVariantTarget()
      this.$q.notify({
        message: this.importPack?.blog
          ? t('skinStudio.themeImportedWithBlog')
          : t('skinStudio.themeImported'),
        color: 'primary',
        timeout: 4200
      })
    },
    async copyThemeCode () {
      if (!this.validation.theme) return
      try {
        const code = await encodeThemeCode(this.validation.theme)
        await navigator.clipboard.writeText(code)
        this.$q.notify({ message: t('skinStudio.themeCodeCopied'), color: 'primary', timeout: 1800 })
      } catch {
        this.$q.notify({ type: 'negative', message: t('skinStudio.themeCodeError') })
      }
    },
    ensureDraftShape () {
      const profile = this.draft.profile || (this.draft.profile = {})
      if (!profile.status || typeof profile.status !== 'object') profile.status = { text: '', icon: 'none' }
      if (typeof profile.status.text !== 'string') profile.status.text = ''
      if (!Array.isArray(profile.circle)) profile.circle = []
      if (!profile.badges || typeof profile.badges !== 'object') profile.badges = { selected: [], showLevel: true }
      if (!Array.isArray(profile.badges.selected)) profile.badges.selected = []
      if (typeof profile.badges.showLevel !== 'boolean') profile.badges.showLevel = true
      if (!['latest', 'pinned', 'none'].includes(profile.post)) profile.post = 'none'
      if (!profile.atmosphere || typeof profile.atmosphere !== 'object') {
        profile.atmosphere = { source: 'none', treatment: 'duotone', intensity: 'medium', focus: 'center' }
      }
      if (!profile.atmosphere.focus) profile.atmosphere.focus = 'center'
      if (!profile.visual || typeof profile.visual !== 'object') {
        profile.visual = { link: 'underline', button: 'solid', chip: 'pill', divider: 'hairline', image: 'none', gradient: 'none' }
      }
      if (!Array.isArray(profile.links)) profile.links = []
    },
    async loadFollowing () {
      if (!this.username || this.followingNames.length) return
      this.circleLoading = true
      try {
        this.followingNames = await fetchFollowingNames(this.username)
      } catch {
        this.followingNames = []
      } finally {
        this.circleLoading = false
      }
    },
    filterCircle (value, update) {
      this.circleFilter = value || ''
      update()
    },
    onStudioVisibility () {
      if (typeof document === 'undefined' || document.visibilityState !== 'visible') return
      if (!this.username || this.badgeLoading) return
      // A new PeakD badge can be awarded while the Studio stays open. Re-scan
      // when the tab returns after a quiet period, but never on every focus.
      if (!this.badgeUpdatedAt || Date.now() - this.badgeUpdatedAt > 15 * 60 * 1000) this.loadBadges(true)
    },
    async loadBadges (force = false) {
      if (!this.username) return
      const name = this.username
      this.badgeLoading = true
      this.badgeSourceStatus = { peakd: 'loading', hivebuzz: 'loading' }
      try {
        this.badgeSuggestions = await fetchBadgeSuggestions(name, {
          force,
          onUpdate: patch => {
            if (this.username !== name) return
            this.badgeSuggestions = { ...this.badgeSuggestions, ...patch }
            if (patch.peakd) this.badgeSourceStatus = { ...this.badgeSourceStatus, peakd: 'ready' }
            if (patch.hivebuzz) this.badgeSourceStatus = { ...this.badgeSourceStatus, hivebuzz: 'ready' }
          }
        })
        if (this.username === name) {
          this.badgeSourceStatus = { peakd: 'ready', hivebuzz: 'ready' }
          this.badgeUpdatedAt = Date.now()
        }
      } catch {
        if (this.username !== name) return
        this.badgeSourceStatus = { peakd: 'error', hivebuzz: 'error' }
        if (!this.badgeSuggestions.peakd.length && !this.badgeSuggestions.hivebuzz.length) {
          this.badgeSuggestions = { peakd: [], hivebuzz: [], level: null }
        }
      } finally {
        if (this.username === name) this.badgeLoading = false
      }
    },
    async loadAtmosphereImages () {
      const rows = new Map()
      const profile = this.account?.profile && typeof this.account.profile === 'object'
        ? this.account.profile
        : safeJsonParse(this.account?.posting_json_metadata, {}).profile || {}
      this.coverUrl = isHttpsImageUrl(profile.cover_image) ? profile.cover_image : ''
      if (this.coverUrl) {
        rows.set(this.coverUrl, t('skinStudio.atmosphereLabelProfileCover'))
        const image = new Image()
        image.onload = () => { this.coverMeta = { width: image.naturalWidth, height: image.naturalHeight } }
        image.src = this.coverUrl
      } else {
        this.coverMeta = { width: 0, height: 0 }
      }
      try {
        const uploads = readUploadHistory(typeof localStorage !== 'undefined' ? localStorage : null, this.username)
        for (const entry of uploads) {
          if (isHttpsImageUrl(entry.url) && !rows.has(entry.url)) rows.set(entry.url, t('skinStudio.atmosphereLabelRecentUpload'))
        }
      } catch {
        // Upload history is optional.
      }
      try {
        const posts = await fetchAccountPosts({ account: this.username, sort: 'blog', limit: 12 }, {})
        for (const post of Array.isArray(posts) ? posts : []) {
          const metadata = postMetadata(post)
          const images = Array.isArray(metadata.image) ? metadata.image : [metadata.image]
          for (const url of images) {
            if (isHttpsImageUrl(url) && !rows.has(url)) rows.set(url, t('skinStudio.atmosphereLabelRecentPost'))
          }
        }
      } catch {
        // Recent posts are optional.
      }
      this.atmosphereImages = [...rows.entries()].slice(0, 30).map(([url, label]) => ({ url, label }))
    },
    toggleCollageImage (url) {
      const current = this.selectedCollage
      let next
      if (current.includes(url)) next = current.filter(item => item !== url)
      else if (current.length < 3) next = [...current, url]
      else {
        this.$q.notify({ message: t('skinStudio.collageLimit'), color: 'primary', timeout: 2200 })
        return
      }
      this.draft.profile.banner = { layout: 'mosaic', images: next }
    },
    applyPreset (id) {
      const preset = getTheme(id)
      if (!preset) return
      this.draft.tokens = clone(preset.tokens)
      this.draft.type = clone(preset.type)
      this.draft.shape = clone(preset.shape)
      this.draft.effects = clone(preset.effects)
      this.draft.mode = preset.mode
      delete this.draft.variants
      this.variantTarget = 'base'
      this.previewMode = preset.mode === 'light' ? 'light' : 'dark'
      this.draft.tags = [...new Set([preset.mode, 'custom', ...preset.tags])].slice(0, 8)
      this.draft.remixedFrom = preset.author && preset.author !== BRAND.appId ? preset.author : null
      this.draft.profile.background = preset.effects.texture === 'none' ? 'mesh' : preset.effects.texture
    },
    async paletteFromAvatar () {
      if (!this.username) return
      this.busy = true
      try {
        let average = null
        try {
          average = await averageImageColor(this.avatar)
        } catch {
          average = null
        }
        const mode = this.isBoth && this.variantTarget === 'light'
          ? 'light'
          : (this.isBoth && this.variantTarget === 'dark' ? 'dark' : this.draft.mode)
        this.applyPalette(paletteFor(average, this.username, mode))
        this.$q.notify({
          message: average ? t('skinStudio.paletteFromAvatarToast') : t('skinStudio.paletteFromNameToast'),
          color: 'primary',
          timeout: 2200
        })
      } finally {
        this.busy = false
      }
    },
    setColor (key, value) {
      const raw = String(value || '').trim().toLowerCase()
      const next = raw.startsWith('#') ? raw : '#' + raw
      // Update while typing as soon as the value is a complete hex colour.
      // A half-typed value leaves the last good colour in place.
      if (isHexColor(next)) this.activeTokens[key] = next
    },
    commitColor (key, event) {
      this.setColor(key, event.target.value)
      // Show the canonical value again when the typed text was incomplete.
      event.target.value = this.activeTokens[key] || ''
    },
    setPublished (theme) {
      this.publishedDraft = theme ? clone(theme) : null
      if (!theme) {
        this.publishedFingerprint = ''
        return
      }
      const result = validateTheme(theme, { requireProfile: true })
      this.publishedFingerprint = result.ok ? JSON.stringify(result.theme) : ''
    },
    syncVariantTarget () {
      if (!this.isBoth) {
        this.variantTarget = 'base'
        this.previewMode = this.draft.mode === 'light' ? 'light' : 'dark'
        return
      }
      const modes = ['dark', 'light'].filter(mode => Boolean(this.draft.variants?.[mode]))
      const preferred = modes.includes(this.draft.mode) ? this.draft.mode : modes[0]
      this.variantTarget = preferred || 'base'
      this.previewMode = preferred || (this.draft.mode === 'light' ? 'light' : 'dark')
    },
    resetDraft () {
      if (!this.publishedDraft) return
      this.draft = clone(this.publishedDraft)
      this.ensureDraftShape()
      this.remixOriginal = null
      this.legacyNote = ''
      this.syncVariantTarget()
      this.$q.notify({ message: t('skinStudio.changesDiscarded'), color: 'primary', timeout: 2400 })
    },
    applyPalette (tokens) {
      if (this.isBoth && this.variantTarget !== 'base') {
        this.draft.variants[this.variantTarget].tokens = tokens
      } else {
        this.draft.tokens = tokens
      }
    },
    enableBothVariants () {
      const base = clone(this.draft.tokens)
      if (this.draft.mode === 'light') {
        this.draft.variants = {
          light: { tokens: base },
          dark: { tokens: variantFor(base, 'dark') }
        }
        this.variantTarget = 'dark'
      } else {
        this.draft.variants = {
          dark: { tokens: base },
          light: { tokens: variantFor(base, 'light') }
        }
        this.variantTarget = 'light'
      }
      this.previewMode = this.variantTarget
    },
    contrastClass (value) {
      if (value >= 4.5) return 'is-good'
      if (value >= 3) return 'is-warn'
      return 'is-bad'
    },
    async freshAccount () {
      this.busy = true
      try {
        const fresh = await fetchAccount(this.username, { force: true })
        if (fresh) this.$hiveStore.updateAccountData(fresh)
        return fresh
      } finally {
        this.busy = false
      }
    },
    async openPublish () {
      if (!this.canPublish) return
      const fresh = await this.freshAccount()
      if (!fresh) {
        this.$q.notify({ type: 'negative', message: t('skinStudio.refreshAccountError') })
        return
      }
      if ((fresh.posting_json_metadata || '') !== this.loadedRaw) {
        this.$q.notify({
          type: 'warning',
          message: t('skinStudio.metadataChangedWarning'),
          timeout: 6000
        })
        return
      }
      const merged = mergeThemeMetadata(fresh.posting_json_metadata, this.validation.theme)
      if (!merged.ok) {
        this.$q.notify({ type: 'negative', message: merged.error || t('skinStudio.mergeThemeError') })
        return
      }
      this.pendingOperation = buildThemeOperation(fresh, merged.text)
      this.pendingMerged = merged.text
      this.publishOpen = true
    },
    confirmPublish () {
      if (!this.pendingOperation) return
      this.$hiveStore.addToQueue([this.username, 'posting', this.pendingOperation])
      this.publishOpen = false
      // Treat the queued document as the expected base. A second publish
      // before the broadcast confirms will then stop with the on-chain
      // conflict message instead of queueing a duplicate update.
      this.loadedRaw = this.pendingMerged
      this.setPublished(this.validation.theme)
      this.$q.notify({
        type: 'positive',
        message: t('skinStudio.skinQueued'),
        caption: t('skinStudio.skinQueuedCaption')
      })
      this.pendingOperation = null
      this.pendingMerged = ''
    },
    async openUnpublish () {
      const fresh = await this.freshAccount()
      if (!fresh) return
      const removed = removeThemeMetadata(fresh.posting_json_metadata)
      if (!removed.ok) {
        this.$q.notify({ type: 'negative', message: removed.error || t('skinStudio.readMetadataError') })
        return
      }
      this.pendingUnpublish = buildThemeOperation(fresh, removed.text)
      this.unpublishOpen = true
    },
    confirmUnpublish () {
      if (!this.pendingUnpublish) return
      this.$hiveStore.addToQueue([this.username, 'posting', this.pendingUnpublish])
      this.unpublishOpen = false
      this.loadedRaw = this.pendingUnpublish[1].posting_json_metadata
      this.setPublished(null)
      this.$q.notify({
        type: 'positive',
        message: t('skinStudio.unpublishQueued'),
        caption: t('skinStudio.unpublishQueuedCaption')
      })
      this.pendingUnpublish = null
    },
    async copyJson () {
      if (!this.validation.theme) return
      try {
        await navigator.clipboard.writeText(JSON.stringify(this.validation.theme, null, 2))
        this.$q.notify({ message: t('skinStudio.themeJsonCopied'), color: 'primary', timeout: 1800 })
      } catch {
        this.$q.notify({ type: 'negative', message: t('skinStudio.copyClipboardError') })
      }
    },
    downloadJson () {
      if (!this.validation.theme) return
      const blob = new Blob([JSON.stringify(this.validation.theme, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = (this.validation.theme.id || 'hive-skin') + '.json'
      anchor.click()
      URL.revokeObjectURL(url)
    },
    downloadPack () {
      if (!this.validation.theme) return
      const pack = buildThemePack({
        theme: this.validation.theme,
        blog: {
          settings: {
            theme: 'auto',
            mode: this.draft.mode === 'light' ? 'light' : 'dark',
            width: this.blogWidth,
            hero: this.blogHero,
            heroFocus: this.blogFocus
          },
          css: this.generatedBlogCss
        },
        name: this.validation.theme.name,
        description: this.validation.theme.description,
        author: this.validation.theme.author,
        designer: this.validation.theme.designer,
        version: this.validation.theme.version,
        license: this.validation.theme.license
      })
      if (!pack.ok) {
        this.$q.notify({ type: 'negative', message: pack.errors[0] || t('skinStudio.buildThemePackError') })
        return
      }
      const blob = new Blob([JSON.stringify(pack.pack, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = (this.validation.theme.id || 'hive-skin') + '-pack.json'
      anchor.click()
      URL.revokeObjectURL(url)
    }
  }
}
</script>
