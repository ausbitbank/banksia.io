<template>
  <q-page class="blog-settings">
    <div class="blog-settings__shell">
      <customise-panel-header
        icon="web"
        :eyebrow="$t('blogSettings.eyebrow')"
        :scope="$t('blogSettings.scope')"
        :title="$t('blogSettings.title')"
      >
        {{ $t('blogSettings.introLead') }} <code>{{ hostLabel || 'yourname.banksia.io' }}</code>.
        {{ $t('blogSettings.introRest') }}
        <template #actions>
          <q-btn
            v-if="account"
            outline
            no-caps
            color="primary"
            icon="open_in_new"
            :label="$t('blogSettings.openBlog')"
            :href="publicUrl"
            target="_blank"
            rel="noopener noreferrer"
          />
        </template>
      </customise-panel-header>

      <q-card v-if="!accountName" flat bordered class="blog-settings__card">
        <q-card-section>
          <h2 class="blog-settings__section-title">{{ $t('blogSettings.openBlogTitle') }}</h2>
          <p class="blog-settings__hint">
            {{ $t('blogSettings.openBlogHint') }}
            <router-link to="/join">{{ $t('blogSettings.createAccount') }}</router-link>.
          </p>
          <div class="blog-settings__row">
            <q-input
              v-model="lookup"
              outlined
              dense
              :label="$t('blogSettings.hiveAccount')"
              placeholder="alice"
              maxlength="17"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              @keyup.enter="openAccount"
            />
            <q-btn unelevated no-caps color="primary" :label="$t('blogSettings.open')" @click="openAccount" />
          </div>
        </q-card-section>
      </q-card>

      <template v-else>
        <div class="blog-settings__layout">
          <nav
            v-if="account && !loading && !error"
            class="blog-settings__section-nav"
            :aria-label="$t('blogSettings.sectionsAria')"
          >
            <a v-for="section in sectionNav" :key="section.id" :href="'#' + section.id">{{ section.label }}</a>
          </nav>
          <div class="blog-settings__content">
        <q-card v-if="loading" flat bordered class="blog-settings__card">
          <q-card-section>
            <q-skeleton type="rect" height="22px" width="40%" />
            <q-skeleton type="rect" height="14px" class="q-mt-md" />
            <q-skeleton type="rect" height="14px" width="70%" class="q-mt-sm" />
          </q-card-section>
        </q-card>

        <q-card v-else-if="error" flat bordered class="blog-settings__card">
          <q-card-section>
            <h2 class="blog-settings__section-title">{{ $t('blogSettings.unavailableTitle') }}</h2>
            <p class="blog-settings__hint">{{ error }}</p>
            <q-btn outline no-caps color="primary" :label="$t('blogSettings.tryAnotherAccount')" @click="accountName = ''" />
          </q-card-section>
        </q-card>

        <template v-else-if="account">
          <q-card flat bordered class="blog-settings__card blog-settings__status">
            <q-card-section class="blog-settings__status-inner">
              <img :src="avatar" alt="" class="blog-settings__avatar" width="56" height="56" />
              <div class="blog-settings__status-copy">
                <h2 class="blog-settings__section-title">
                  @{{ account.name }}
                  <span class="blog-settings__badge" :class="{ 'blog-settings__badge--live': claimed }">
                    {{ claimed ? $t('blogSettings.claimed') : $t('blogSettings.preview') }}
                  </span>
                </h2>
                <p class="blog-settings__hint">
                  <a :href="publicUrl" target="_blank" rel="noopener noreferrer">{{ hostLabel }}</a>
                  <template v-if="!claimed && !reservedLabel"> · {{ $t('blogSettings.previewVisibility') }}</template>
                </p>
              </div>
            </q-card-section>
          </q-card>


          <q-banner v-if="reservedLabel" rounded class="blog-settings__banner blog-settings__banner--error">
            <template #avatar><q-icon name="warning" /></template>
            {{ $t('blogSettings.reservedLead') }}
            <code>{{ accountName }}.banksia.io</code> {{ $t('blogSettings.reservedTail') }}
            <strong>banksia.io/@{{ accountName }}</strong> {{ $t('blogSettings.reservedEnd') }}
          </q-banner>

          <q-banner v-if="!canEdit" rounded class="blog-settings__banner">
            <template #avatar><q-icon name="lock" /></template>
            <div class="blog-settings__banner-body">
              <span>
                {{ $t('blogSettings.signInToClaimLead') }} <strong>@{{ account.name }}</strong>
                {{ $t('blogSettings.signInToClaimTail') }}
              </span>
              <q-btn
                unelevated
                no-caps
                color="primary"
                :label="$t('userLogin.signIn')"
                icon="login"
                @click="signIn"
              />
            </div>
          </q-banner>

          <q-banner v-if="queued" rounded class="blog-settings__banner blog-settings__banner--ok">
            <template #avatar><q-icon name="check_circle" /></template>
            <div class="blog-settings__banner-body">
              <span>
                {{ queuedMessage }} {{ $t('blogSettings.queuedApproveTail') }}
                <button type="button" class="blog-settings__link-button" @click="reload">{{ $t('blogSettings.reloadFromChain') }}</button>.
              </span>
              <q-btn
                outline
                no-caps
                color="primary"
                :label="$t('blogSettings.reviewInQueue')"
                icon="schedule"
                @click="reviewQueue"
              />
            </div>
          </q-banner>

          <q-banner v-if="errors.length" rounded class="blog-settings__banner blog-settings__banner--error">
            <template #avatar><q-icon name="error_outline" /></template>
            <ul class="blog-settings__errors">
              <li v-for="message in errors" :key="message">{{ message }}</li>
            </ul>
          </q-banner>

          <q-card v-if="!claimed" flat bordered class="blog-settings__card blog-settings__start">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.setupTitle') }}</h2>
              <ol class="blog-settings__start-list">
                <li>
                  <strong>{{ $t('blogSettings.setupLookTitle') }}</strong>
                  {{ $t('blogSettings.setupLookBody') }}
                  <a href="#look" class="blog-settings__start-link">{{ $t('blogSettings.setupLookLink') }}</a>
                </li>
                <li>
                  <strong>{{ $t('blogSettings.setupPinnedTitle') }}</strong>
                  {{ $t('blogSettings.setupPinnedBody') }}
                  <a href="#content" class="blog-settings__start-link">{{ $t('blogSettings.setupPinnedLink') }}</a>
                </li>
                <li>
                  <strong>{{ $t('blogSettings.setupMembershipsTitle') }}</strong>
                  {{ $t('blogSettings.setupMembershipsBody') }}
                  <a href="#membership" class="blog-settings__start-link">{{ $t('blogSettings.setupMembershipsLink') }}</a>
                </li>
              </ol>
              <p class="blog-settings__hint">
                <template v-if="canEdit">
                  {{ $t('blogSettings.setupCanEditLead') }} <strong>{{ $t('blogSettings.claimThisBlog') }}</strong> {{ $t('blogSettings.setupCanEditTail') }}
                </template>
                <template v-else-if="reservedLabel">
                  {{ $t('blogSettings.setupReserved') }}
                </template>
                <template v-else>
                  {{ $t('blogSettings.signInToSaveLead') }} <strong>@{{ accountName }}</strong> {{ $t('blogSettings.signInToSaveTail') }}
                </template>
              </p>
            </q-card-section>
          </q-card>

          <q-card id="identity" flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.identity') }}</h2>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.title"
                  outlined
                  dense
                  :label="$t('blogSettings.blogTitle')"
                  maxlength="80"
                  counter
                  :disable="!canEdit"
                  :hint="$t('blogSettings.blogTitleHint')"
                />
              </div>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.description"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  :label="$t('blogSettings.description')"
                  maxlength="240"
                  counter
                  :disable="!canEdit"
                  :hint="$t('blogSettings.descriptionHint')"
                />
              </div>
            </q-card-section>
          </q-card>

          <q-card id="look" flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.sectionLook') }}</h2>
              <p class="blog-settings__hint">
                {{ $t('blogSettings.lookHint') }}
              </p>
              <div class="blog-settings__field">
                <p class="blog-settings__label">{{ $t('blogSettings.theme') }}</p>
                <div class="blog-settings__themes" role="radiogroup" :aria-label="$t('blogSettings.blogThemeAria')">
                  <label
                    v-for="theme in themeChoices"
                    :key="theme.value"
                    class="blog-settings__theme"
                    :class="{ 'blog-settings__theme--active': form.theme === theme.value }"
                    :style="theme.style"
                  >
                    <input
                      v-model="form.theme"
                      type="radio"
                      name="blog-theme"
                      :value="theme.value"
                      :disabled="!canEdit"
                    />
                    <span class="blog-settings__theme-swatches" aria-hidden="true">
                      <span
                        v-for="(color, index) in theme.swatches"
                        :key="index"
                        :style="{ background: color }"
                      ></span>
                    </span>
                    <strong>{{ theme.label }}</strong>
                    <span class="blog-settings__theme-mood">{{ theme.caption }}</span>
                  </label>
                </div>
              </div>
              <div class="blog-settings__field">
                <q-select
                  v-model="form.mode"
                  :options="modeOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  :label="$t('blogSettings.defaultReadingMode')"
                  :disable="!canEdit"
                  :hint="$t('blogSettings.defaultReadingModeHint')"
                />
              </div>
              <div class="blog-settings__field blog-settings__accent">
                <label class="blog-settings__label" for="blog-accent">{{ $t('blogSettings.accent') }}</label>
                <input
                  id="blog-accent"
                  type="color"
                  class="blog-settings__color"
                  :value="form.accent || '#8a3b12'"
                  :disabled="!canEdit"
                  @input="form.accent = $event.target.value"
                />
                <q-input
                  v-model="form.accent"
                  outlined
                  dense
                  :label="$t('blogSettings.accentPlaceholder')"
                  :disable="!canEdit"
                  class="blog-settings__accent-input"
                />
                <q-btn v-if="form.accent" flat dense no-caps :label="$t('blogSettings.clear')" @click="form.accent = ''" />
              </div>
              <div class="blog-settings__look-preview">
                <div class="blog-settings__look-preview-head">
                  <div>
                    <h3 class="blog-settings__label">{{ $t('blogSettings.preview') }}</h3>
                    <p class="blog-settings__hint">{{ blogLook.detail }}</p>
                  </div>
                  <q-btn
                    v-if="form.css"
                    flat
                    dense
                    no-caps
                    icon="backspace"
                    :label="$t('blogSettings.clearCustomCss')"
                    @click="confirmClearCustomCss"
                  />
                </div>
                <q-banner v-if="blogLook.warning" rounded class="blog-settings__look-warning">
                  <template #avatar><q-icon name="warning_amber" aria-hidden="true" /></template>
                  {{ blogLook.warning }}
                </q-banner>
                <blog-design-preview
                  :theme="previewBlogTheme"
                  :mode="previewBlogMode"
                  :width="form.width"
                  :layout="form.layout"
                  :typography="form.typography"
                  :hero="form.hero"
                  :hero-focus="form.heroFocus"
                  :title="previewBlogTitle"
                  :account="accountName"
                  :avatar="avatar"
                  :css="form.css"
                  height="440px"
                />
              </div>
            </q-card-section>
          </q-card>

          <q-card id="branding" flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.sectionBranding') }}</h2>
              <p class="blog-settings__hint">
                {{ $t('blogSettings.brandingHint') }}
              </p>
              <div class="blog-settings__field">
                <q-input v-model="form.logo" outlined dense :label="$t('blogSettings.logoUrl')" :disable="!canEdit">
                  <template #append>
                    <image-upload-button
                      :username="accountName"
                      :max-files="1"
                      :aria-label="$t('blogSettings.uploadLogo')"
                      :title="$t('blogSettings.uploadLogo')"
                      :success-caption="$t('blogSettings.uploadLogoCaption')"
                      :disabled="!canEdit"
                      @insert="onBrandingUploaded('logo', $event)"
                    />
                  </template>
                </q-input>
              </div>
              <div class="blog-settings__field">
                <q-input v-model="form.heroImage" outlined dense :label="$t('blogSettings.heroImageUrl')" :disable="!canEdit">
                  <template #append>
                    <image-upload-button
                      :username="accountName"
                      :max-files="1"
                      :aria-label="$t('blogSettings.uploadHero')"
                      :title="$t('blogSettings.uploadHero')"
                      :success-caption="$t('blogSettings.uploadHeroCaption')"
                      :disabled="!canEdit"
                      @insert="onBrandingUploaded('heroImage', $event)"
                    />
                  </template>
                </q-input>
              </div>
              <div class="blog-settings__field">
                <q-input v-model="form.favicon" outlined dense :label="$t('blogSettings.faviconUrl')" :disable="!canEdit">
                  <template #append>
                    <image-upload-button
                      :username="accountName"
                      :max-files="1"
                      :aria-label="$t('blogSettings.uploadFavicon')"
                      :title="$t('blogSettings.uploadFavicon')"
                      :success-caption="$t('blogSettings.uploadFaviconCaption')"
                      :disabled="!canEdit"
                      @insert="onBrandingUploaded('favicon', $event)"
                    />
                  </template>
                </q-input>
              </div>
              <div v-if="form.logo || form.heroImage" class="blog-settings__brand-preview">
                <img v-if="form.logo" :src="form.logo" :alt="$t('blogSettings.logoPreview')" class="blog-settings__logo-preview" />
                <img v-if="form.heroImage" :src="form.heroImage" :alt="$t('blogSettings.heroPreview')" class="blog-settings__hero-preview" />
              </div>
            </q-card-section>
          </q-card>

          <q-card id="layout" flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.sectionLayout') }}</h2>
              <div class="blog-settings__field">
                <q-select
                  v-model="form.layout"
                  :options="layoutOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  :label="$t('blogSettings.archiveLayout')"
                  :disable="!canEdit"
                />
              </div>
              <div class="blog-settings__field">
                <q-select
                  v-model="form.width"
                  :options="widthOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  :label="$t('blogSettings.pageWidth')"
                  :disable="!canEdit"
                />
              </div>
              <div class="blog-settings__field">
                <q-select
                  v-model="form.typography"
                  :options="typographyOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  :label="$t('blogSettings.typography')"
                  :disable="!canEdit"
                />
              </div>
              <div class="blog-settings__field">
                <q-select
                  v-model="form.hero"
                  :options="heroOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  :label="$t('blogSettings.hero')"
                  :disable="!canEdit"
                />
              </div>
              <div v-if="form.hero === 'cover'" class="blog-settings__field">
                <q-select
                  v-model="form.heroFocus"
                  :options="heroFocusOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  :label="$t('blogSettings.heroFocus')"
                  :hint="$t('blogSettings.heroFocusHint')"
                  :disable="!canEdit"
                />
              </div>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.navText"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  :label="$t('blogSettings.navLinks')"
                  :disable="!canEdit"
                  :hint="$t('blogSettings.navLinksHint')"
                />
              </div>
              <div class="blog-settings__toggles">
                <q-toggle v-model="form.showTags" :label="$t('blogSettings.showTags')" :disable="!canEdit" />
                <q-toggle v-model="form.showReadingTime" :label="$t('blogSettings.showReadingTime')" :disable="!canEdit" />
              </div>
            </q-card-section>
          </q-card>

          <q-card id="sections" flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.pageSections') }}</h2>
              <p class="blog-settings__hint">
                {{ $t('blogSettings.pageSectionsHint') }}
              </p>
              <div v-for="(block, index) in form.blocks" :key="index" class="blog-settings__block">
                <div class="blog-settings__block-head">
                  <strong>{{ blockLabel(block.type) }}</strong>
                  <div class="blog-settings__block-actions">
                    <q-btn
                      flat dense round icon="arrow_upward"
                      :aria-label="$t('blogSettings.moveBlockUp', { block: blockLabel(block.type) })"
                      :disable="!canEdit || index === 0"
                      @click="moveBlock(index, -1)"
                    />
                    <q-btn
                      flat dense round icon="arrow_downward"
                      :aria-label="$t('blogSettings.moveBlockDown', { block: blockLabel(block.type) })"
                      :disable="!canEdit || index === form.blocks.length - 1"
                      @click="moveBlock(index, 1)"
                    />
                    <q-toggle
                      :model-value="block.visible !== false"
                      :aria-label="$t('blogSettings.showBlock', { block: blockLabel(block.type) })"
                      :disable="!canEdit"
                      @update:model-value="block.visible = $event"
                    />
                    <q-btn
                      v-if="block.type === 'text'"
                      flat dense round icon="delete"
                      :aria-label="$t('blogSettings.removeBlock', { block: blockLabel(block.type) })"
                      :disable="!canEdit"
                      @click="removeBlock(index)"
                    />
                  </div>
                </div>
                <q-input
                  v-if="['text', 'about', 'contact'].includes(block.type)"
                  v-model="block.title"
                  outlined
                  dense
                  :label="$t('blogSettings.sectionTitle')"
                  :disable="!canEdit"
                  class="blog-settings__block-field"
                />
                <q-input
                  v-if="block.type === 'text'"
                  v-model="block.body"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  maxlength="1200"
                  counter
                  :label="$t('blogSettings.textMarkdown')"
                  :disable="!canEdit"
                  class="blog-settings__block-field"
                />
                <q-select
                  v-if="['archive', 'pinned'].includes(block.type)"
                  v-model="block.layout"
                  :options="blockLayoutOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  :label="$t('blogSettings.blockLayoutLabel')"
                  :disable="!canEdit"
                  class="blog-settings__block-field"
                />
              </div>
              <div class="blog-settings__block-actions q-mt-sm">
                <q-btn
                  outline
                  no-caps
                  :label="$t('blogSettings.addTextSection')"
                  :disable="!canEdit || form.blocks.length >= 10"
                  @click="addTextBlock"
                />
                <q-btn flat no-caps :label="$t('blogSettings.resetSections')" :disable="!canEdit" @click="resetBlocks" />
              </div>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.visibility') }}</h2>
              <p class="blog-settings__hint">
                {{ $t('blogSettings.visibilityHint') }}
              </p>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.hiddenPostsText"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  maxlength="6000"
                  counter
                  :label="$t('blogSettings.hidePosts')"
                  :disable="!canEdit"
                  :hint="$t('blogSettings.hidePostsHint')"
                />
              </div>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.hiddenTagsText"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  maxlength="600"
                  counter
                  :label="$t('blogSettings.hideTags')"
                  :disable="!canEdit"
                  :hint="$t('blogSettings.hideTagsHint')"
                />
              </div>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="blog-settings__card">
            <q-card-section>
              <div class="blog-settings__section-head">
                <h2 class="blog-settings__section-title">{{ $t('blogSettings.customCss') }}</h2>
                <q-btn
                  v-if="form.css"
                  flat
                  dense
                  no-caps
                  icon="backspace"
                  :label="$t('blogSettings.clearCustomCss')"
                  @click="confirmClearCustomCss"
                />
              </div>
              <q-banner rounded class="blog-settings__banner">
                <template #avatar><q-icon name="code" /></template>
                {{ $t('blogSettings.cssBanner') }}
              </q-banner>
              <q-banner v-if="blogLook.warning" rounded class="blog-settings__look-warning">
                <template #avatar><q-icon name="warning_amber" aria-hidden="true" /></template>
                {{ blogLook.warning }}
              </q-banner>
              <q-input
                v-model="form.css"
                outlined
                dense
                type="textarea"
                autogrow
                :maxlength="cssLimit"
                counter
                :label="$t('blogSettings.customCss')"
                :disable="!canEdit"
                class="blog-settings__css"
              />
              <q-banner
                v-if="cssAccessibilityWarnings.length"
                rounded
                class="blog-settings__banner blog-settings__banner--warn"
                role="status"
              >
                <template #avatar><q-icon name="warning" /></template>
                <div class="blog-settings__contrast">
                  <p class="blog-settings__contrast-title">{{ $t('blogSettings.accessibilityChecks') }}</p>
                  <ul class="blog-settings__contrast-list">
                    <li v-for="warning in cssAccessibilityWarnings.slice(0, 5)" :key="warning.selector + warning.reason">
                      <code>{{ warning.selector }}</code>: {{ warning.reason }}
                    </li>
                  </ul>
                </div>
              </q-banner>
              <q-banner
                v-if="cssContrastIssues.length || cssUnresolvedCount"
                rounded
                class="blog-settings__banner blog-settings__banner--warn"
                role="status"
              >
                <template #avatar><q-icon name="warning" /></template>
                <div class="blog-settings__contrast">
                  <p class="blog-settings__contrast-title">{{ cssContrastTitle }}</p>
                  <ul v-if="cssContrastIssues.length" class="blog-settings__contrast-list">
                    <li
                      v-for="warning in cssContrastIssues.slice(0, 3)"
                      :key="warning.selector + warning.foreground + warning.background"
                    >
                      <code>{{ warning.selector }}</code>:
                      {{ warning.foreground }} on {{ warning.background }}
                      ({{ warning.ratio }}:1)
                    </li>
                  </ul>
                  <p v-if="cssUnresolvedCount" class="blog-settings__contrast-note">
                    {{ $t('blogSettings.cssUnresolvedPairs', { count: cssUnresolvedCount }) }}
                  </p>
                  <p v-else class="blog-settings__contrast-note">
                    {{ $t('blogSettings.cssWarningNote') }}
                  </p>
                </div>
              </q-banner>
              <p class="blog-settings__hint">
                {{ $t('blogSettings.cssHintLead', { limit: $formatNumber(cssLimit) }) }}
                <code>.blog-shell</code> {{ $t('blogSettings.cssHintHooks') }}
                <code>.blog-nav__custom</code>,
                <code>.blog-nav__default</code>, <code>data-blog-page</code> {{ $t('blogSettings.and') }}
                <code>data-blog-layout</code>. {{ $t('blogSettings.cssHintFonts') }}
                <code>/statics/fonts/</code>.
              </p>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.portfolio') }}</h2>
              <q-toggle
                v-model="form.portfolioEnabled"
                :label="$t('blogSettings.enablePortfolio')"
                :disable="!canEdit"
              />
              <div class="blog-settings__field">
                <q-input v-model="form.portfolioTitle" outlined dense :label="$t('blogSettings.portfolioTitle')" :disable="!canEdit" />
              </div>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.portfolioDescription"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  :label="$t('blogSettings.portfolioDescription')"
                  :disable="!canEdit"
                />
              </div>
              <div class="blog-settings__field">
                <q-select
                  v-model="form.portfolioLayout"
                  :options="portfolioLayoutOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  :label="$t('blogSettings.galleryLayout')"
                  :disable="!canEdit"
                />
              </div>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.portfolioItemsText"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  :label="$t('blogSettings.portfolioLinks')"
                  :hint="$t('blogSettings.portfolioLinksHint')"
                  :disable="!canEdit"
                />
              </div>
            </q-card-section>
          </q-card>

          <q-card id="shop" flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.shop') }}</h2>
              <q-toggle v-model="form.shopEnabled" :label="$t('blogSettings.enableShop')" :disable="!canEdit" />
              <div class="blog-settings__field">
                <q-input v-model="form.shopTitle" outlined dense :label="$t('blogSettings.shopTitle')" :disable="!canEdit" />
              </div>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.shopDescription"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  :label="$t('blogSettings.shopDescription')"
                  :disable="!canEdit"
                />
              </div>
              <div class="blog-settings__field">
                <q-select
                  v-model="form.shopSource"
                  :options="shopSourceOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  :label="$t('blogSettings.productSource')"
                  :disable="!canEdit"
                  :hint="$t('blogSettings.productSourceHint')"
                />
              </div>
              <div v-if="form.shopSource === 'tag'" class="blog-settings__field">
                <q-input
                  v-model="form.shopTagsText"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  :label="$t('blogSettings.hiveTags')"
                  :placeholder="$t('blogSettings.shopTagsPlaceholder')"
                  :disable="!canEdit"
                  :hint="$t('blogSettings.shopTagsHint')"
                />
              </div>
              <p v-else-if="form.shopSource === 'authors'" class="blog-settings__hint">
                {{ $t('blogSettings.shopAuthorsHintLead') }}
                <a href="#content">{{ $t('blogSettings.sectionContent') }}</a>.
              </p>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.shopFeaturedText"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  :label="$t('blogSettings.featuredProducts')"
                  :disable="!canEdit"
                  :hint="$t('blogSettings.featuredProductsHint')"
                />
              </div>
              <div class="blog-settings__field">
                <q-select
                  v-model="form.shopLayout"
                  :options="shopLayoutOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  :label="$t('blogSettings.shopLayout')"
                  :disable="!canEdit"
                />
              </div>
              <div class="blog-settings__field">
                <q-select
                  v-model="form.shopSort"
                  :options="shopSortOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  :label="$t('blogSettings.defaultSort')"
                  :disable="!canEdit"
                />
              </div>
              <div class="blog-settings__toggles">
                <q-toggle v-model="form.shopShowSoldOut" :label="$t('blogSettings.showSoldOut')" :disable="!canEdit" />
              </div>
              <p class="blog-settings__hint">
                {{ $t('blogSettings.shopComposeLead') }} <router-link to="/compose">{{ $t('blogSettings.shopComposeLink') }}</router-link>.
                {{ $t('blogSettings.shopComposeAfter') }}
                <code>content_type: "product"</code>, <code>currency: "HIVE:HBD"</code>
                {{ $t('blogSettings.or') }} <code>"HIVE:HIVE"</code>, <code>price</code> {{ $t('blogSettings.and') }} <code>status</code>.
                {{ $t('blogSettings.shopComposeFooter') }}
              </p>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.socialCard') }}</h2>
              <p class="blog-settings__hint">
                {{ $t('blogSettings.socialCardHint') }}
              </p>
              <img :src="ogPreview" :alt="$t('blogSettings.socialCardPreview')" class="blog-settings__og" />
              <div class="blog-settings__og-actions">
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  :label="$t('blogSettings.generateSocialCard')"
                  :loading="ogGenerating"
                  :disable="!canEdit || ogGenerating"
                  @click="generateOgImage"
                />
                <image-upload-button
                  ref="ogUpload"
                  :username="accountName"
                  :max-files="1"
                  :label="$t('blogSettings.uploadCustom')"
                  :success-message="$t('blogSettings.socialCardUploaded')"
                  :success-caption="$t('blogSettings.saveToPublish')"
                  :disabled="!canEdit"
                  @insert="onOgUploaded"
                />
                <q-btn
                  v-if="form.ogImage"
                  flat
                  no-caps
                  :label="$t('blogSettings.useThemeFallback')"
                  @click="form.ogImage = ''"
                />
              </div>
              <p v-if="ogMessage" class="blog-settings__hint q-mt-sm">{{ ogMessage }}</p>
            </q-card-section>
          </q-card>

          <q-card id="content" flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.sectionContent') }}</h2>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.pinnedText"
                  outlined
                  dense
                  :label="$t('blogSettings.pinnedLinks')"
                  :disable="!canEdit"
                  :hint="$t('blogSettings.pinnedLinksHint')"
                />
              </div>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.authorsText"
                  outlined
                  dense
                  :label="$t('blogSettings.contributors')"
                  :disable="!canEdit"
                  :hint="$t('blogSettings.contributorsHint')"
                />
              </div>
              <div class="blog-settings__field">
                <q-input
                  v-model="form.community"
                  outlined
                  dense
                  :label="$t('blogSettings.communityFeed')"
                  placeholder="hive-123456"
                  :disable="!canEdit"
                  :hint="$t('blogSettings.communityFeedHint')"
                />
              </div>
              <div class="blog-settings__toggles">
                <q-toggle v-model="form.showComments" :label="$t('blogSettings.showComments')" :disable="!canEdit" />
                <q-toggle v-model="form.showPayout" :label="$t('blogSettings.showPayout')" :disable="!canEdit" />
              </div>
            </q-card-section>
          </q-card>

          <q-card id="address" flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.sectionAddress') }}</h2>
              <div class="blog-settings__field">
                <q-input :model-value="publicUrl" outlined dense readonly :label="$t('blogSettings.freeAddress')" />
              </div>
              <div class="blog-settings__field">
                <q-input
                  :model-value="form.customDomain"
                  outlined
                  dense
                  readonly
                  :label="$t('blogSettings.customDomain')"
                  :hint="$t('blogSettings.customDomainHint')"
                />
                <q-btn
                  flat
                  no-caps
                  color="primary"
                  icon="language"
                  :label="$t('blogSettings.manageCustomDomain')"
                  :to="'/domains?account=' + accountName"
                />
              </div>
            </q-card-section>
          </q-card>

          <q-card id="newsletter" flat bordered class="blog-settings__card">
            <q-card-section>
              <h2 class="blog-settings__section-title">{{ $t('blogSettings.newsletter') }}</h2>
              <p class="blog-settings__hint">
                {{ $t('blogSettings.newsletterHint') }}
              </p>
              <div class="blog-settings__toggles">
                <q-toggle v-model="form.newsletter.enabled" :label="$t('blogSettings.showNewsletter')" :disable="!canEdit" />
              </div>
              <div v-if="form.newsletter.enabled" class="blog-settings__grid">
                <q-select
                  v-model="form.newsletter.provider"
                  outlined
                  dense
                  :label="$t('blogSettings.provider')"
                  :options="newsletterProviders"
                  emit-value
                  map-options
                  :disable="!canEdit"
                />
                <q-input
                  v-if="form.newsletter.provider === 'buttondown'"
                  v-model="form.newsletter.username"
                  outlined
                  dense
                  :label="$t('blogSettings.buttondownUsername')"
                  :hint="$t('blogSettings.buttondownUsernameHint')"
                  :disable="!canEdit"
                />
                <q-input
                  v-else
                  v-model="form.newsletter.actionUrl"
                  outlined
                  dense
                  :label="$t('blogSettings.formActionUrl')"
                  :hint="$t('blogSettings.formActionHint')"
                  :disable="!canEdit"
                />
                <q-input
                  v-model="form.newsletter.heading"
                  outlined
                  dense
                  :label="$t('blogSettings.heading')"
                  maxlength="80"
                  :disable="!canEdit"
                />
                <q-input
                  v-model="form.newsletter.note"
                  outlined
                  dense
                  :label="$t('blogSettings.smallNote')"
                  maxlength="160"
                  :disable="!canEdit"
                />
                <q-input
                  v-model="form.newsletter.buttonLabel"
                  outlined
                  dense
                  :label="$t('blogSettings.buttonLabel')"
                  maxlength="24"
                  :disable="!canEdit"
                />
              </div>
              <div class="blog-settings__field">
                <q-input
                  :model-value="rssUrl"
                  outlined
                  dense
                  readonly
                  :label="$t('blogSettings.rssFeed')"
                />
              </div>
              <div class="blog-settings__row">
                <q-btn flat no-caps color="primary" icon="content_copy" :label="$t('blogSettings.copyFeed')" @click="copyRssUrl" />
                <q-btn flat no-caps color="primary" icon="open_in_new" :label="$t('blogSettings.previewFeed')" :href="rssUrl" target="_blank" rel="noopener noreferrer" />
              </div>
            </q-card-section>
          </q-card>

          <q-card flat bordered id="tools" class="blog-settings__card">
            <q-card-section>
              <div class="blog-settings__section-head">
                <div>
                  <h2 class="blog-settings__section-title">{{ $t('blogSettings.blogTools') }}</h2>
                  <p class="blog-settings__hint">{{ $t('blogSettings.toolsHint') }}</p>
                </div>
              </div>
              <div class="blog-settings__studio-grid">
                <router-link class="blog-settings__studio-card" :to="'/settings/blog/vault?account=' + accountName">
                  <q-icon name="group" size="22px" aria-hidden="true" />
                  <strong>{{ $t('blogSettings.memberships') }}</strong>
                  <span>{{ $t('blogSettings.membershipsHint') }}</span>
                  <em class="blog-settings__studio-status">
                    {{ form.vault.enabled ? form.vault.price + ' ' + vaultCadence : $t('blogSettings.notEnabled') }}
                  </em>
                </router-link>
                <router-link class="blog-settings__studio-card" :to="'/analytics?account=' + accountName">
                  <q-icon name="insights" size="22px" aria-hidden="true" />
                  <strong>{{ $t('blogSettings.analytics') }}</strong>
                  <span>{{ $t('blogSettings.analyticsHint') }}</span>
                </router-link>
                <router-link class="blog-settings__studio-card" :to="'/domains?account=' + accountName">
                  <q-icon name="language" size="22px" aria-hidden="true" />
                  <strong>{{ $t('blogSettings.customDomain') }}</strong>
                  <span>{{ $t('blogSettings.customDomainCardHint') }}</span>
                  <em class="blog-settings__studio-status">{{ form.customDomain || $t('blogSettings.notSet') }}</em>
                </router-link>
                <a class="blog-settings__studio-card" href="#newsletter">
                  <q-icon name="mail" size="22px" aria-hidden="true" />
                  <strong>{{ $t('blogSettings.newsletter') }}</strong>
                  <span>{{ $t('blogSettings.newsletterCardHint') }}</span>
                  <em class="blog-settings__studio-status">{{ form.newsletter.enabled ? $t('blogSettings.on') : $t('blogSettings.off') }}</em>
                </a>
                <router-link class="blog-settings__studio-card" to="/import">
                  <q-icon name="upload" size="22px" aria-hidden="true" />
                  <strong>{{ $t('blogSettings.import') }}</strong>
                  <span>{{ $t('blogSettings.importHint') }}</span>
                </router-link>
                <router-link class="blog-settings__studio-card" to="/showcase">
                  <q-icon name="auto_awesome" size="22px" aria-hidden="true" />
                  <strong>{{ $t('blogSettings.showcase') }}</strong>
                  <span>{{ $t('blogSettings.showcaseHint') }}</span>
                </router-link>
              </div>
            </q-card-section>
          </q-card>

          <vault-settings
            v-if="account"
            id="membership"
            v-model="form.vault"
            :account="account"
            :can-edit="canEdit"
            @save="submit"
            @queue="queueVaultOperation"
          />

          <div class="blog-settings__actions">
            <q-btn
              flat
              no-caps
              :label="$t('blogSettings.reloadFromChain')"
              :disable="saving"
              @click="reload"
            />
            <span class="blog-settings__size">{{ $t('blogSettings.metadataSize', { used: metadataBytes, max: maxBlogBytes }) }}</span>
          </div>

          <p class="blog-settings__footnote">
            {{ $t('blogSettings.footnote') }}
          </p>
        </template>
          </div>
        </div>

        <div
          v-if="account"
          class="blog-settings__savebar"
          :class="{ 'blog-settings__savebar--error': overBudget }"
          role="region"
          :aria-label="$t('blogSettings.actionsAria')"
        >
          <div class="blog-settings__savebar-inner">
            <p class="blog-settings__savebar-copy" aria-live="polite">
              <strong v-if="overBudget">{{ $t('blogSettings.tooMuchData') }}</strong>
              <strong v-else-if="dirty">{{ $t('blogSettings.unsavedChanges') }}</strong>
              <strong v-else-if="queued">{{ $t('blogSettings.waitingApproval') }}</strong>
              <strong v-else>{{ canEdit ? (claimed ? $t('blogSettings.savedOnSave') : $t('blogSettings.nothingPublishedUntilClaim')) : $t('blogSettings.signInToMakeChanges') }}</strong>
              <span v-if="canEdit" :class="{ 'blog-settings__savebar-size--over': overBudget }">
                {{ $t('blogSettings.metadataSizeShort', { used: metadataBytes, max: maxBlogBytes }) }}
              </span>
            </p>
            <div class="blog-settings__savebar-actions">
              <q-btn
                flat
                dense
                round
                icon="link"
                :aria-label="$t('blogSettings.copyBlogLink')"
                :title="$t('blogSettings.copyBlogLink')"
                @click="copyPublicUrl"
              />
              <q-btn
                flat
                dense
                round
                icon="open_in_new"
                :aria-label="$t('blogSettings.viewBlog')"
                :title="$t('blogSettings.viewBlog')"
                :href="publicUrl"
                target="_blank"
                rel="noopener noreferrer"
              />
              <q-btn
                v-if="canEdit"
                unelevated
                no-caps
                color="primary"
                :label="queued && !dirty ? $t('blogSettings.waitingApprovalLabel') : (claimed ? $t('blogSettings.saveChanges') : $t('blogSettings.claimThisBlog'))"
                :loading="saving"
                :disable="saving || overBudget || (queued && !dirty)"
                @click="submit"
              />
              <q-btn
                v-else
                unelevated
                no-caps
                color="primary"
                icon="login"
                :label="$t('blogSettings.signInToEdit')"
                @click="signIn"
              />
            </div>
          </div>
        </div>
      </template>
    </div>
  </q-page>
</template>

<style scoped>
.blog-settings {
  background: var(--c-bg);
}

.blog-settings__shell {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) 6rem;
}

.blog-settings__layout {
  display: grid;
  grid-template-columns: 180px minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.blog-settings__section-nav {
  position: sticky;
  top: 72px;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.35rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.blog-settings__section-nav a {
  padding: 0.4rem 0.55rem;
  border-radius: var(--radius-sm);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.blog-settings__section-nav a:hover,
.blog-settings__section-nav a:focus-visible {
  background: var(--c-surface-2);
  color: var(--c-text);
  text-decoration: none;
}

.blog-settings__content {
  min-width: 0;
}

@media (max-width: 900px) {
  .blog-settings__layout {
    grid-template-columns: 1fr;
  }

  .blog-settings__section-nav {
    position: static;
    flex-direction: row;
    overflow-x: auto;
    overscroll-behavior-inline: contain;
  }

  .blog-settings__section-nav a {
    white-space: nowrap;
  }
}

.blog-settings__crumb {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  margin-bottom: 1rem;
}

.blog-settings__crumb a {
  color: var(--c-link);
  text-decoration: none;
}

.blog-settings__head {
  margin-bottom: 1.25rem;
}

.blog-settings__title {
  margin: 0 0 0.4rem;
  font-size: clamp(1.6rem, 3.4vw, 2.2rem);
}

.blog-settings__lede {
  margin: 0;
  max-width: 70ch;
  color: var(--c-text-muted);
  line-height: 1.65;
}

.blog-settings__lede code {
  color: var(--c-text);
  background: var(--c-surface-2);
  padding: 0.05rem 0.3rem;
  border-radius: 4px;
}

.blog-settings__card {
  margin-bottom: 0.8rem;
  background: var(--c-surface);
  border-color: var(--c-border-subtle);
}

.blog-settings__card[id],
.blog-settings__shell :deep(#membership) {
  scroll-margin-top: 84px;
}

.blog-settings__section-title {
  margin: 0 0 0.65rem;
  font-size: var(--fs-base);
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.blog-settings__hint {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.blog-settings__hint a {
  color: var(--c-link);
}

.blog-settings__jump {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem 0.45rem;
  margin: 0.45rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.blog-settings__jump a {
  color: var(--c-link);
  text-decoration: none;
}

.blog-settings__jump a:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.blog-settings__row {
  display: flex;
  gap: 0.6rem;
  align-items: flex-start;
}

.blog-settings__row > :first-child {
  flex: 1;
}

.blog-settings__status-inner {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  flex-wrap: wrap;
}

.blog-settings__status-copy {
  flex: 1;
  min-width: 12rem;
}

.blog-settings__section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.blog-settings__studio-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0.65rem;
  margin-top: 0.9rem;
}

.blog-settings__studio-card {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding: 0.8rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  color: var(--c-text);
  text-decoration: none;
}

.blog-settings__studio-card:hover,
.blog-settings__studio-card:focus-visible {
  border-color: var(--c-primary);
}

.blog-settings__studio-card .q-icon {
  color: var(--c-primary);
}

.blog-settings__studio-card strong {
  font-size: var(--fs-sm);
}

.blog-settings__studio-card span {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.blog-settings__studio-status {
  margin-top: 0.15rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-style: normal;
  font-weight: 600;
}

.blog-settings__avatar {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
}

.blog-settings__badge {
  padding: 0.08rem 0.45rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.blog-settings__badge--live {
  color: var(--c-positive);
  border-color: var(--c-positive);
}

.blog-settings__banner {
  margin-bottom: 1rem;
  background: var(--c-surface-2);
  color: var(--c-text);
  border: 1px solid var(--c-border);
}

.blog-settings__banner--ok {
  border-color: var(--c-positive);
}

.blog-settings__banner--error {
  border-color: var(--c-negative);
}

.blog-settings__banner--warn {
  border-color: var(--c-warning);
}

.blog-settings__contrast {
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.blog-settings__contrast-title {
  margin: 0;
  font-weight: 600;
}

.blog-settings__contrast-list {
  margin: 0.4rem 0;
  padding-left: 1.1rem;
}

.blog-settings__contrast-list code {
  color: var(--c-text);
}

.blog-settings__contrast-note {
  margin: 0;
  color: var(--c-text-muted);
}

.blog-settings__banner-body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  flex-wrap: wrap;
}

.blog-settings__start-list {
  display: grid;
  gap: 0.6rem;
  margin: 0 0 0.9rem;
  padding-left: 1.25rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.blog-settings__start-list strong {
  color: var(--c-text);
}

.blog-settings__start-link {
  margin-left: 0.3rem;
  color: var(--c-link);
  white-space: nowrap;
}

#look,
#content,
#membership {
  scroll-margin-top: 80px;
}

.blog-settings__themes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
}

.blog-settings__theme {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-height: 8.25rem;
  padding: 0.7rem 0.75rem;
  border: 1px solid;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: box-shadow 120ms ease, transform 120ms ease;
}

.blog-settings__theme:hover {
  transform: translateY(-1px);
}

.blog-settings__theme:has(input:disabled) {
  cursor: default;
}

.blog-settings__theme:has(input:disabled):hover {
  transform: none;
}

.blog-settings__theme:focus-within {
  box-shadow: 0 0 0 3px var(--c-focus);
  outline: 2px solid transparent;
}

.blog-settings__theme--active {
  box-shadow: 0 0 0 2px var(--c-primary);
}

.blog-settings__theme input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  appearance: none;
  -webkit-appearance: none;
  border: 0;
  opacity: 0 !important;
  cursor: pointer;
}

.blog-settings__theme-swatches {
  display: flex;
  gap: 0.3rem;
  margin-bottom: 0.25rem;
}

.blog-settings__theme-swatches span {
  width: 0.85rem;
  height: 0.85rem;
  border: 1px solid color-mix(in srgb, currentColor 28%, transparent);
  border-radius: 50%;
}

.blog-settings__theme strong {
  font-size: var(--fs-sm);
  line-height: 1.25;
}

.blog-settings__theme-mood {
  font-size: var(--fs-2xs);
  line-height: 1.35;
  opacity: 0.78;
}

.blog-settings__look-preview {
  margin-top: 0.35rem;
  padding-top: 0.8rem;
  border-top: 1px solid var(--c-border-subtle);
}

.blog-settings__look-preview-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-bottom: 0.45rem;
}

.blog-settings__look-preview-head .blog-settings__hint {
  margin: 0.1rem 0 0;
}

.blog-settings__look-warning {
  margin-bottom: 0.5rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 45%, transparent);
  background: color-mix(in srgb, var(--c-warning) 10%, transparent);
  color: var(--c-text);
  font-size: var(--fs-xs);
}

@media (max-width: 640px) {
  .blog-settings__themes {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.blog-settings__errors {
  margin: 0;
  padding-left: 1.1rem;
  font-size: var(--fs-sm);
}

.blog-settings__link-button {
  border: 0;
  background: none;
  color: var(--c-link);
  padding: 0;
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
}

.blog-settings__field {
  margin-bottom: 0.9rem;
}

.blog-settings__field:last-child {
  margin-bottom: 0;
}

.blog-settings__label {
  display: block;
  font-size: var(--fs-xs);
  color: var(--c-text-muted);
  margin-bottom: 0.3rem;
}

.blog-settings__accent {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.blog-settings__color {
  width: 42px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--c-border);
  border-radius: 6px;
  background: none;
  cursor: pointer;
}

.blog-settings__accent-input {
  flex: 1;
  min-width: 11rem;
}

.blog-settings__toggles {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-top: 0.35rem;
}

.blog-settings__og {
  display: block;
  width: 100%;
  max-width: 480px;
  aspect-ratio: 1200 / 630;
  object-fit: cover;
  border: 1px solid var(--c-border);
  border-radius: 10px;
  margin: 0.75rem 0;
  background: var(--c-surface-2);
}

.blog-settings__og-actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.blog-settings__brand-preview {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  margin-top: 0.5rem;
}

.blog-settings__logo-preview {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--c-border);
}

.blog-settings__hero-preview {
  width: 180px;
  height: 95px;
  border-radius: var(--radius-md);
  object-fit: cover;
  border: 1px solid var(--c-border);
}

.blog-settings__block {
  padding: 0.75rem;
  margin-bottom: 0.75rem;
  border: 1px solid var(--c-border);
  border-radius: 10px;
  background: var(--c-surface);
}

.blog-settings__block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.blog-settings__block-actions {
  display: flex;
  align-items: center;
  gap: 0.15rem;
  flex-wrap: wrap;
}

.blog-settings__block-field {
  margin-top: 0.6rem;
}

.blog-settings__css :deep(textarea) {
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  max-height: 22rem;
  overflow-y: auto;
}

.blog-settings__actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-top: 0.5rem;
}

.blog-settings__size {
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.blog-settings__footnote {
  margin: 1.25rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.6;
}

.blog-settings__savebar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 20;
  border-top: 1px solid var(--c-border);
  background: color-mix(in srgb, var(--c-header) 96%, transparent);
  backdrop-filter: blur(10px);
  box-shadow: var(--shadow-card);
}

.blog-settings__savebar-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem 1rem;
  flex-wrap: wrap;
  max-width: 860px;
  margin: 0 auto;
  padding: 0.6rem 1rem calc(0.6rem + env(safe-area-inset-bottom));
}

.blog-settings__savebar-copy {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.blog-settings__savebar-copy strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.blog-settings__savebar-size--over {
  color: var(--c-warning);
  font-weight: 600;
}

.blog-settings__savebar-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

@media (max-width: 599px) {
  .blog-settings__shell {
    padding-bottom: 7rem;
  }

  .blog-settings__row {
    flex-direction: column;
    align-items: stretch;
  }

  .blog-settings__savebar-copy {
    display: none;
  }

  .blog-settings__savebar--error .blog-settings__savebar-copy {
    display: flex;
  }

  .blog-settings__savebar-actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>

<script>
import { t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import { openLogin } from 'src/utils/openLogin'
import { openSigningQueue } from 'src/utils/openSigningQueue'
import { BLOG_MAX_AUTHORS, BLOG_MAX_BLOCKS, BLOG_MAX_BYTES, BLOG_MAX_CSS, BLOG_MAX_CSS_DECODED, BLOG_MAX_HIDDEN_POSTS, BLOG_MAX_HIDDEN_TAGS, BLOG_MAX_PINNED, BLOG_MAX_SHOP_FEATURED, BLOG_MAX_SHOP_TAGS } from 'src/config/blog'
import { fetchAccount } from 'src/services/chain/chainData'
import { accountProfile } from 'src/services/account/accountMetadata'
import { decodeBlogCss, encodeBlogCss, isEncodedBlogCss } from 'src/services/blog/blogCss'
import { claimBlog, defaultBlogBlocks, parsePostReference, readBlogSettings, sanitizeBlogCss, updateBlog, blogSettingsSize } from 'src/services/blog/blogSettings'
import { defaultVaultSettings } from 'src/services/vault/vaultSettings'
import { NEWSLETTER_PROVIDERS, defaultNewsletterSettings } from 'src/services/newsletter'
import { vaultRecurrencePhrase } from 'src/services/vault/vaultPayments'
import { blogBaseUrl, encodeBlogLabel, isReservedBlogLabel, isValidHiveAccountName } from 'src/services/blog/blogHost'
import { createBlogSocialCardFile } from 'src/services/blog/blogSocialCard'
import { auditBlogCssAccessibility, auditBlogCssContrast } from 'src/services/blog/blogCssContrast'
import { BLOG_THEMES, blogOgImagePath, resolveBlogTheme } from 'src/themes/blogThemes'
import { readAccountTheme } from 'src/themes/account'
import { blogLookSource } from 'src/services/designModel'
import ImageUploadButton from 'components/ImageUploadButton.vue'
import VaultSettings from 'components/blog/VaultSettings.vue'
import BlogDesignPreview from 'components/theme/BlogDesignPreview.vue'
import CustomisePanelHeader from 'components/customise/CustomisePanelHeader.vue'

function parseAuthorItems (value) {
  const seen = new Set()
  const items = []
  for (const raw of String(value || '').split(/[\n,]+/)) {
    const text = raw.trim().toLowerCase()
    if (!text) continue
    let name = text.replace(/^@+/, '')
    if (/^https?:\/\//.test(text)) name = parsePostReference(text).author
    if (!isValidHiveAccountName(name) || seen.has(name)) continue
    seen.add(name)
    items.push(name)
    if (items.length >= BLOG_MAX_AUTHORS) break
  }
  return items
}

function parseNavLinks (value) {
  return String(value || '')
    .split('\n')
    .map(line => {
      const [label, ...rest] = line.split('|')
      return { label: String(label || '').trim(), href: rest.join('|').trim() }
    })
    .filter(item => item.label && item.href)
}

function parsePinnedItems (value) {
  const seen = new Set()
  const items = []
  for (const raw of String(value || '').split(/[\n,]+/)) {
    const permlink = parsePostReference(raw).permlink
    if (!permlink || seen.has(permlink)) continue
    seen.add(permlink)
    items.push(permlink)
    if (items.length >= BLOG_MAX_PINNED) break
  }
  return items
}

function parseHiddenPosts (value) {
  const seen = new Set()
  const items = []
  for (const raw of String(value || '').split(/[\n,]+/)) {
    const parsed = parsePostReference(raw)
    const isUrl = /^https?:\/\//i.test(raw)
    const isFallback = /(^|\/)p\/[a-z0-9]/i.test(raw)
    const looksLikeAuthorRef = /(^|\/)@[a-z0-9.-]+\//i.test(raw) || /^[a-z0-9.-]+\//i.test(raw)
    if (!parsed.permlink || (looksLikeAuthorRef && !parsed.author) || (isUrl && !parsed.author && !isFallback)) continue
    const reference = parsed.author
      ? parsed.author + '/' + parsed.permlink
      : parsed.permlink
    if (seen.has(reference)) continue
    seen.add(reference)
    items.push(reference)
    if (items.length >= BLOG_MAX_HIDDEN_POSTS) break
  }
  return items
}

function parseHiddenTags (value) {
  const seen = new Set()
  const items = []
  for (const raw of String(value || '').split(/[\s,]+/)) {
    const tag = raw.trim().toLowerCase().replace(/^#+/, '')
    if (!/^[a-z0-9][a-z0-9-]{0,23}$/.test(tag) || seen.has(tag)) continue
    seen.add(tag)
    items.push(tag)
    if (items.length >= BLOG_MAX_HIDDEN_TAGS) break
  }
  return items
}

function parseShopTags (value) {
  const seen = new Set()
  const items = []
  for (const raw of String(value || '').split(/[\n,]+/)) {
    const tag = raw.trim().toLowerCase().replace(/^#+/, '')
    if (!/^[a-z0-9][a-z0-9-]{0,23}$/.test(tag) || seen.has(tag)) continue
    seen.add(tag)
    items.push(tag)
    if (items.length >= BLOG_MAX_SHOP_TAGS) break
  }
  return items
}

function parsePortfolioItems (value) {
  const seen = new Set()
  const items = []
  for (const raw of String(value || '').split(/[\n,]+/)) {
    const permlink = parsePostReference(raw).permlink
    if (!permlink || seen.has(permlink)) continue
    seen.add(permlink)
    items.push(permlink)
    if (items.length >= 12) break
  }
  return items
}

function parseFeaturedItems (value) {
  const seen = new Set()
  const items = []
  for (const raw of String(value || '').split(/[\n,]+/)) {
    const { author, permlink } = parsePostReference(raw)
    if (!author || !permlink) continue
    const item = author + '/' + permlink
    if (seen.has(item)) continue
    seen.add(item)
    items.push(item)
    if (items.length >= BLOG_MAX_SHOP_FEATURED) break
  }
  return items
}

export default {
  name: 'BlogSettings',
  components: { ImageUploadButton, VaultSettings, BlogDesignPreview, CustomisePanelHeader },
  data () {
    return {
      lookup: '',
      newsletterProviders: NEWSLETTER_PROVIDERS,
      accountName: '',
      account: null,
      settings: null,
      claimed: false,
      loading: false,
      saving: false,
      ogGenerating: false,
      ogMessage: '',
      error: '',
      errors: [],
      unreadableCss: '',
      queued: false,
      queuedMessage: '',
      savedSnapshot: '',
      form: {
        title: '',
        description: '',
        theme: 'auto',
        accent: '',
        mode: 'auto',
        layout: 'grid',
        width: 'comfortable',
        typography: 'theme',
        hero: 'cover',
        heroFocus: 'center',
        showTags: true,
        showReadingTime: true,
        navText: '',
        blocks: defaultBlogBlocks(),
        css: '',
        logo: '',
        heroImage: '',
        favicon: '',
        portfolioEnabled: false,
        portfolioTitle: 'Portfolio',
        portfolioDescription: '',
        portfolioLayout: 'grid',
        portfolioItemsText: '',
        shopEnabled: false,
        shopTitle: 'Shop',
        shopDescription: '',
        shopSource: 'account',
        shopTagsText: '',
        shopFeaturedText: '',
        shopLayout: 'grid',
        shopSort: 'newest',
        shopShowSoldOut: false,
        vault: defaultVaultSettings(null),
        newsletter: defaultNewsletterSettings(),
        pinnedText: '',
        hiddenPostsText: '',
        hiddenTagsText: '',
        authorsText: '',
        community: '',
        showPayout: false,
        showComments: true,
        ogImage: '',
        customDomain: ''
      }
    }
  },
  computed: {
    sectionNav () {
      return [
        { id: 'identity', label: t('blogSettings.sectionBasics') },
        { id: 'look', label: t('blogSettings.sectionLook') },
        { id: 'branding', label: t('blogSettings.sectionBranding') },
        { id: 'layout', label: t('blogSettings.sectionLayout') },
        { id: 'sections', label: t('blogSettings.sectionSections') },
        { id: 'shop', label: t('blogSettings.sectionShop') },
        { id: 'content', label: t('blogSettings.sectionContent') },
        { id: 'address', label: t('blogSettings.sectionAddress') },
        { id: 'membership', label: t('blogSettings.sectionMembership') },
        { id: 'tools', label: t('blogSettings.sectionTools') }
      ]
    },
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    canEdit () {
      return Boolean(this.accountName && this.loggedInUser === this.accountName)
    },
    dirty () {
      if (!this.canEdit || !this.savedSnapshot || this.loading) return false
      try {
        return JSON.stringify(this.form) !== this.savedSnapshot
      } catch {
        return false
      }
    },
    reservedLabel () {
      return isReservedBlogLabel(encodeBlogLabel(this.accountName))
    },
    hostLabel () {
      if (this.reservedLabel) return this.accountName ? 'banksia.io/@' + this.accountName : ''
      const label = encodeBlogLabel(this.accountName)
      return label ? label + '.banksia.io' : ''
    },
    publicUrl () {
      if (this.reservedLabel) {
        return this.accountName ? 'https://banksia.io/@' + this.accountName : ''
      }
      return blogBaseUrl(this.accountName)
    },
    rssUrl () {
      return this.publicUrl ? this.publicUrl + '/rss.xml' : ''
    },
    vaultCadence () {
      return vaultRecurrencePhrase(this.form.vault && this.form.vault.recurrence)
    },
    avatar () {
      if (!this.account) return ''
      const profile = this.accountProfile
      const image = typeof profile.profile_image === 'string' ? profile.profile_image.trim() : ''
      return /^https:\/\//i.test(image)
        ? image
        : 'https://images.hive.blog/u/' + this.account.name + '/avatar'
    },
    accountProfile () {
      return accountProfile(this.account)
    },
    accountTheme () {
      return this.account ? readAccountTheme(this.account).theme : null
    },
    blogLook () {
      return blogLookSource({
        theme: this.form.theme,
        accent: this.form.accent,
        css: this.form.css
      }, this.accountTheme)
    },
    previewBlogTheme () {
      return this.blogLook.theme || resolveBlogTheme({ theme: this.form.theme, accent: this.form.accent }, this.accountTheme)
    },
    previewBlogMode () {
      return this.form.mode === 'light' || this.form.mode === 'dark' ? this.form.mode : ''
    },
    previewBlogTitle () {
      return this.form.title || this.accountProfile.name || this.accountName || t('blogSettings.yourBlog')
    },
    themeChoices () {
      const auto = {
        value: 'auto',
        label: t('blogSettings.themeUseSkin'),
        caption: t('blogSettings.themeUseSkinCaption'),
        swatches: ['#0d1114', '#e4eaed', '#3e92cc'],
        style: {
          background: 'var(--c-surface-2)',
          color: 'var(--c-text)',
          borderColor: 'var(--c-border)'
        }
      }
      return [
        auto,
        ...BLOG_THEMES.map(theme => ({
          value: theme.id,
          label: theme.name,
          caption: theme.mood,
          swatches: [theme.tokens.surface || theme.tokens.bg, theme.tokens.text, theme.tokens.primary],
          style: {
            background: theme.tokens.bg,
            color: theme.tokens.text,
            borderColor: theme.tokens.border
          }
        }))
      ]
    },
    modeOptions () {
      return [
        { label: t('blogSettings.modeAuto'), value: 'auto' },
        { label: t('blogSettings.modeLight'), value: 'light' },
        { label: t('blogSettings.modeDark'), value: 'dark' }
      ]
    },
    layoutOptions () {
      return [
        { label: t('blogSettings.layoutGrid'), value: 'grid' },
        { label: t('blogSettings.layoutList'), value: 'list' },
        { label: t('blogSettings.layoutMagazine'), value: 'magazine' }
      ]
    },
    widthOptions () {
      return [
        { label: t('blogSettings.widthNarrow'), value: 'narrow' },
        { label: t('blogSettings.widthComfortable'), value: 'comfortable' },
        { label: t('blogSettings.widthWide'), value: 'wide' }
      ]
    },
    typographyOptions () {
      return [
        { label: t('blogSettings.typographyTheme'), value: 'theme' },
        { label: t('blogSettings.typographySerif'), value: 'serif' },
        { label: t('blogSettings.typographySans'), value: 'sans' },
        { label: t('blogSettings.typographyMonospace'), value: 'mono' }
      ]
    },
    heroOptions () {
      return [
        { label: t('blogSettings.heroCover'), value: 'cover' },
        { label: t('blogSettings.heroMinimal'), value: 'minimal' }
      ]
    },
    heroFocusOptions () {
      return [
        { label: t('blogSettings.focusCenter'), value: 'center' },
        { label: t('blogSettings.focusTop'), value: 'top' },
        { label: t('blogSettings.focusBottom'), value: 'bottom' },
        { label: t('blogSettings.focusLeft'), value: 'left' },
        { label: t('blogSettings.focusRight'), value: 'right' },
        { label: t('blogSettings.focusTopLeft'), value: 'top left' },
        { label: t('blogSettings.focusTopRight'), value: 'top right' },
        { label: t('blogSettings.focusBottomLeft'), value: 'bottom left' },
        { label: t('blogSettings.focusBottomRight'), value: 'bottom right' }
      ]
    },
    blockLayoutOptions () {
      return [
        { label: t('blogSettings.layoutUsePage'), value: '' },
        { label: t('blogSettings.layoutGrid'), value: 'grid' },
        { label: t('blogSettings.layoutList'), value: 'list' },
        { label: t('blogSettings.layoutMagazine'), value: 'magazine' }
      ]
    },
    portfolioLayoutOptions () {
      return [
        { label: t('blogSettings.portfolioLayoutGrid'), value: 'grid' },
        { label: t('blogSettings.portfolioLayoutMasonry'), value: 'masonry' }
      ]
    },
    shopSourceOptions () {
      return [
        { label: t('blogSettings.sourceAccount'), value: 'account' },
        { label: t('blogSettings.sourceAuthors'), value: 'authors' },
        { label: t('blogSettings.sourceTag'), value: 'tag' }
      ]
    },
    shopLayoutOptions () {
      return [
        { label: t('blogSettings.shopLayoutGrid'), value: 'grid' },
        { label: t('blogSettings.shopLayoutList'), value: 'list' }
      ]
    },
    shopSortOptions () {
      return [
        { label: t('blogSettings.sortNewest'), value: 'newest' },
        { label: t('blogSettings.sortPriceAsc'), value: 'price-asc' },
        { label: t('blogSettings.sortPriceDesc'), value: 'price-desc' }
      ]
    },
    metadataBytes () {
      if (!this.settings) return 0
      const draft = this.formSettings()
      // The stored CSS is gzip+base64. Estimate the stored size while the
      // editor holds plain text, so the meter reflects what will be queued
      // rather than the (much larger) source.
      const source = draft.css || ''
      draft.css = source
        ? 'x'.repeat(Math.min(BLOG_MAX_CSS, Math.ceil(source.length * 0.4) + 8))
        : (this.unreadableCss || '')
      return blogSettingsSize(draft)
    },
    maxBlogBytes () {
      return BLOG_MAX_BYTES
    },
    overBudget () {
      return this.metadataBytes > this.maxBlogBytes
    },
    cssLimit () {
      return BLOG_MAX_CSS_DECODED
    },
    cssContrastWarnings () {
      return auditBlogCssContrast(this.form.css || '', { includeUnresolved: true })
    },
    cssContrastIssues () {
      return this.cssContrastWarnings.filter(item => item.kind === 'contrast')
    },
    cssAccessibilityWarnings () {
      return auditBlogCssAccessibility(this.form.css || '')
    },
    cssUnresolvedCount () {
      return this.cssContrastWarnings.filter(item => item.kind === 'unresolved').length
    },
    cssContrastTitle () {
      return this.cssContrastIssues.length
        ? t('blogSettings.cssContrastHard')
        : t('blogSettings.cssContrastUnchecked')
    },
    ogPreview () {
      if (this.form.ogImage) return this.form.ogImage
      return 'https://banksia.io' + blogOgImagePath(this.form.theme)
    }
  },
  watch: {
    '$route.query.account' () {
      this.syncFromRoute()
    },
    loggedInUser (value) {
      if (!this.accountName && value) {
        this.accountName = value
        this.load()
      }
    }
  },
  created () {
    this.syncFromRoute()
    this.updateMeta()
  },
  mounted () {
    window.addEventListener('beforeunload', this.onBeforeUnload)
  },
  beforeUnmount () {
    window.removeEventListener('beforeunload', this.onBeforeUnload)
  },
  beforeRouteLeave (to, from, next) {
    if (!this.dirty || this.saving || this.queued) return next()
    const leave = window.confirm(t('blogSettings.confirmLeave'))
    next(leave)
  },
  methods: {
    syncFromRoute () {
      const query = String(this.$route.query.account || '').trim().toLowerCase().replace(/^@+/, '')
      const next = query || this.loggedInUser || ''
      if (next !== this.accountName) {
        this.accountName = next
        if (next) this.load()
      } else if (next && !this.account) {
        this.load()
      }
    },
    openAccount () {
      const name = String(this.lookup || '').trim().toLowerCase().replace(/^@+/, '')
      if (!name) return
      this.$router.push({ path: '/customise/blog', query: { account: name } })
    },
    signIn () {
      openLogin()
    },
    reviewQueue () {
      openSigningQueue()
    },
    onBeforeUnload (event) {
      if (!this.dirty || this.queued) return
      event.preventDefault()
      // Chromium still requires returnValue for the confirmation prompt.
      event.returnValue = ''
    },
    async copyPublicUrl () {
      const url = this.publicUrl
      if (!url) return
      try {
        await navigator.clipboard.writeText(url)
        this.$q.notify({ message: t('blogSettings.blogLinkCopied'), color: 'primary', icon: 'link', timeout: 2000 })
      } catch {
        this.$q.notify({
          message: t('blogSettings.copyAddress', { url }),
          color: 'primary',
          icon: 'link',
          timeout: 8000
        })
      }
    },
    async copyRssUrl () {
      const url = this.rssUrl
      if (!url) return
      try {
        await navigator.clipboard.writeText(url)
        this.$q.notify({ message: t('blogSettings.rssCopied'), color: 'primary', icon: 'rss_feed', timeout: 2000 })
      } catch {
        this.$q.notify({
          message: t('blogSettings.copyFeedUrl', { url }),
          color: 'primary',
          icon: 'rss_feed',
          timeout: 8000
        })
      }
    },
    async load () {
      if (!this.accountName) return
      this.loading = true
      this.account = null
      this.error = ''
      this.errors = []
      this.queued = false
      try {
        const account = await fetchAccount(this.accountName, { force: true })
        if (!account) {
          this.error = t('blogSettings.accountLoadError')
          this.account = null
          return
        }
        this.account = account
        const read = readBlogSettings(account)
        let css = read.settings.css || ''
        this.unreadableCss = ''
        if (isEncodedBlogCss(css)) {
          try {
            css = sanitizeBlogCss(await decodeBlogCss(css), { max: BLOG_MAX_CSS_DECODED })
          } catch {
            this.unreadableCss = read.settings.css
            css = ''
            this.errors = [t('blogSettings.cssUnreadable')]
          }
        }
        this.settings = { ...read.settings, css }
        this.claimed = read.claimed
        if (read.error) this.error = read.error
        this.populateForm(this.settings)
      } catch (error) {
        this.error = error && error.message ? error.message : t('blogSettings.loadError')
      } finally {
        this.loading = false
      }
    },
    populateForm (settings) {
      this.form = {
        title: settings.title || '',
        description: settings.description || '',
        theme: settings.theme || 'auto',
        accent: settings.accent || '',
        mode: settings.mode || 'auto',
        layout: settings.layout || 'grid',
        width: settings.width || 'comfortable',
        typography: settings.typography || 'theme',
        hero: settings.hero || 'cover',
        heroFocus: settings.heroFocus || 'center',
        showTags: settings.showTags !== false,
        showReadingTime: settings.showReadingTime !== false,
        navText: (settings.nav || []).map(link => link.label + ' | ' + link.href).join('\n'),
        blocks: (settings.blocks || defaultBlogBlocks()).map(block => ({ ...block })),
        css: settings.css || '',
        logo: settings.logo || '',
        heroImage: settings.heroImage || '',
        favicon: settings.favicon || '',
        portfolioEnabled: settings.portfolio?.enabled === true,
        portfolioTitle: settings.portfolio?.title || 'Portfolio',
        portfolioDescription: settings.portfolio?.description || '',
        portfolioLayout: settings.portfolio?.layout || 'grid',
        portfolioItemsText: (settings.portfolio?.items || []).join('\n'),
        shopEnabled: settings.shop?.enabled === true,
        shopTitle: settings.shop?.title || 'Shop',
        shopDescription: settings.shop?.description || '',
        shopSource: settings.shop?.source || 'account',
        shopTagsText: (() => {
          const tags = Array.isArray(settings.shop?.tags) && settings.shop.tags.length
            ? settings.shop.tags
            : (settings.shop?.tag ? [settings.shop.tag] : [])
          return tags.join(', ')
        })(),
        shopFeaturedText: (settings.shop?.featured || []).join('\n'),
        shopLayout: settings.shop?.layout || 'grid',
        shopSort: settings.shop?.sort || 'newest',
        shopShowSoldOut: settings.shop?.showSoldOut === true,
        vault: settings.vault ? { ...settings.vault, bulletin: { ...settings.vault.bulletin } } : defaultVaultSettings(this.account),
        newsletter: settings.newsletter ? { ...settings.newsletter } : defaultNewsletterSettings(),
        pinnedText: (settings.pinned || []).join(', '),
        hiddenPostsText: (settings.hiddenPosts || []).join('\n'),
        hiddenTagsText: (settings.hiddenTags || []).join(', '),
        authorsText: (settings.authors || []).join(', '),
        community: settings.community || '',
        showPayout: settings.showPayout === true,
        showComments: settings.showComments !== false,
        ogImage: settings.ogImage || '',
        customDomain: settings.customDomain || ''
      }
      this.savedSnapshot = JSON.stringify(this.form)
    },
    formSettings () {
      return {
        ...this.settings,
        title: this.form.title,
        description: this.form.description,
        theme: this.form.theme,
        accent: this.form.accent,
        mode: this.form.mode,
        layout: this.form.layout,
        width: this.form.width,
        typography: this.form.typography,
        hero: this.form.hero,
        heroFocus: this.form.heroFocus,
        showTags: this.form.showTags,
        showReadingTime: this.form.showReadingTime,
        nav: parseNavLinks(this.form.navText),
        blocks: this.form.blocks,
        css: this.form.css,
        logo: this.form.logo,
        heroImage: this.form.heroImage,
        favicon: this.form.favicon,
        portfolio: {
          enabled: this.form.portfolioEnabled,
          title: this.form.portfolioTitle,
          description: this.form.portfolioDescription,
          layout: this.form.portfolioLayout,
          items: parsePortfolioItems(this.form.portfolioItemsText)
        },
        shop: (() => {
          const tags = parseShopTags(this.form.shopTagsText)
          return {
            enabled: this.form.shopEnabled,
            title: this.form.shopTitle,
            description: this.form.shopDescription,
            source: this.form.shopSource,
            tags,
            tag: tags[0] || '',
            featured: parseFeaturedItems(this.form.shopFeaturedText),
            layout: this.form.shopLayout,
            showSoldOut: this.form.shopShowSoldOut,
            sort: this.form.shopSort
          }
        })(),
        pinned: parsePinnedItems(this.form.pinnedText),
        hiddenPosts: parseHiddenPosts(this.form.hiddenPostsText),
        hiddenTags: parseHiddenTags(this.form.hiddenTagsText),
        authors: parseAuthorItems(this.form.authorsText),
        community: this.form.community,
        showPayout: this.form.showPayout,
        showComments: this.form.showComments,
        ogImage: this.form.ogImage,
        customDomain: this.form.customDomain,
        vault: this.form.vault,
        newsletter: { ...this.form.newsletter }
      }
    },
    queueVaultOperation (operation) {
      if (!this.canEdit || !this.account || !operation) return
      this.queued = true
      this.queuedMessage = t('blogSettings.vaultQueued')
      this.$hiveStore.addToQueue([this.accountName, 'posting', operation])
    },
    confirmClearCustomCss () {
      if (!this.form.css) return
      this.$q.dialog({
        title: t('blogSettings.clearCssTitle'),
        message: t('blogSettings.clearCssMessage'),
        persistent: true,
        ok: { label: t('blogSettings.clearCssOk'), color: 'negative', noCaps: true },
        cancel: { label: t('blogSettings.keepIt'), noCaps: true }
      }).onOk(() => {
        this.form.css = ''
        this.unreadableCss = ''
        this.$q.notify({ message: t('blogSettings.cssCleared'), color: 'primary', timeout: 4000 })
      })
    },
    async submit () {
      if (!this.canEdit || !this.account) return
      this.errors = []
      this.queued = false
      this.saving = true
      try {
        const candidate = this.formSettings()
        const plainCss = sanitizeBlogCss(candidate.css || '', { max: BLOG_MAX_CSS_DECODED })
        if (plainCss) {
          try {
            candidate.css = await encodeBlogCss(plainCss)
          } catch {
            if (plainCss.length <= BLOG_MAX_CSS) {
              candidate.css = plainCss
            } else {
              this.errors = [t('blogSettings.cssCompressUnsupported')]
              this.$q.notify({ message: this.errors[0], color: 'negative', timeout: 7000 })
              return
            }
          }
        } else {
          candidate.css = this.unreadableCss || ''
        }
        const result = this.claimed
          ? updateBlog(this.account, candidate)
          : claimBlog(this.account, candidate)
        if (!result.ok || !result.operation) {
          this.errors = [result.error || t('blogSettings.invalidSettings')]
          this.$q.notify({ message: this.errors[0], color: 'negative', timeout: 7000 })
          return
        }
        this.$hiveStore.addToQueue([this.accountName, 'posting', result.operation])
        this.queued = true
        this.queuedMessage = this.claimed
          ? t('blogSettings.blogUpdateQueued')
          : t('blogSettings.blogClaimQueued')
        this.$q.notify({
          message: t('blogSettings.approveInQueue', { message: this.queuedMessage }),
          color: 'primary',
          icon: 'schedule',
          timeout: 6000
        })
        this.settings = { ...result.settings, css: plainCss }
        this.unreadableCss = ''
        this.form.blocks = (result.settings.blocks || []).map(block => ({ ...block }))
        this.savedSnapshot = JSON.stringify(this.form)
        // `claimed` reflects the chain, not the queue. Keep the preview badge
        // and the "Claim this blog" label until the user approves the action
        // and reloads the account metadata.
      } finally {
        this.saving = false
      }
    },
    async reload () {
      if (this.dirty && !window.confirm(t('blogSettings.confirmReload'))) return
      this.queued = false
      await this.load()
    },
    async generateOgImage () {
      if (!this.canEdit || !this.account) return
      this.ogGenerating = true
      this.ogMessage = ''
      try {
        const file = await createBlogSocialCardFile({
          title: this.form.title || this.account.name,
          account: this.account.name,
          description: this.form.description,
          theme: this.form.theme,
          accent: this.form.accent
        })
        const uploader = this.$refs.ogUpload
        if (!uploader) throw new Error(t('blogSettings.uploaderNotReady'))
        const count = await uploader.uploadFiles([file])
        if (!count) this.ogMessage = t('blogSettings.socialCardUploadFailed')
      } catch (error) {
        this.ogMessage = error && error.message ? error.message : t('blogSettings.socialCardGenerateFailed')
      } finally {
        this.ogGenerating = false
      }
    },
    onOgUploaded (items) {
      const url = Array.isArray(items) && items[0] ? items[0].url : ''
      if (!url) return
      this.form.ogImage = url
      this.ogMessage = t('blogSettings.notifySocialCardUploaded')
    },
    onBrandingUploaded (field, items) {
      const url = Array.isArray(items) && items[0] ? items[0].url : ''
      if (!url || !['logo', 'heroImage', 'favicon'].includes(field)) return
      this.form[field] = url
    },
    blockLabel (type) {
      const labels = {
        hero: t('blogSettings.blockHero'),
        pinned: t('blogSettings.blockPinned'),
        archive: t('blogSettings.blockArchive'),
        about: t('blogSettings.blockAbout'),
        contact: t('blogSettings.blockContact'),
        text: t('blogSettings.blockText')
      }
      return labels[type] || type
    },
    moveBlock (index, delta) {
      const next = index + delta
      if (next < 0 || next >= this.form.blocks.length) return
      const blocks = [...this.form.blocks]
      const [item] = blocks.splice(index, 1)
      blocks.splice(next, 0, item)
      this.form.blocks = blocks
    },
    removeBlock (index) {
      if (!this.form.blocks[index] || this.form.blocks[index].type !== 'text') return
      this.form.blocks.splice(index, 1)
    },
    addTextBlock () {
      if (this.form.blocks.length >= BLOG_MAX_BLOCKS) return
      this.form.blocks.push({ type: 'text', visible: true, title: '', body: '', layout: '' })
    },
    resetBlocks () {
      this.form.blocks = defaultBlogBlocks()
    },
    updateMeta () {
      setPageMeta({
        title: t('blogSettings.metaTitle'),
        description: t('blogSettings.metaDescription'),
        url: '/customise/blog',
        type: 'website',
        noindex: true
      })
    }
  }
}
</script>
