<template>
  <q-page class="wall-page">
    <div class="wall-shell">
      <customise-panel-header
        icon="collections"
        eyebrow="Design library"
        scope="Explore"
        title="Design library"
        lede="Site themes change Banksia on this device. Profile skins and blog looks are public designs published by Hive accounts. Demo looks can be applied to your own account without leaving this page."
      />

      <div class="wall-filters">
        <q-input v-model="search" dense outlined clearable label="Search author or theme" class="wall-filters__search">
          <template #prepend><q-icon name="search" aria-hidden="true" /></template>
        </q-input>
        <q-select v-model="modeFilter" :options="modeOptions" dense outlined emit-value map-options label="Mode" class="wall-filters__select" />
        <q-select v-model="tagFilter" :options="tagOptions" dense outlined emit-value map-options label="Tag" class="wall-filters__select" />
        <q-select v-model="kindFilter" :options="kindOptions" dense outlined emit-value map-options label="Kind" class="wall-filters__select" />
      </div>

      <q-tabs
        v-model="tab"
        dense
        no-caps
        class="wall-tabs"
        active-color="primary"
        indicator-color="primary"
        align="left"
        aria-label="Theme wall sections"
      >
        <q-tab name="built-in" label="Site themes" icon="invert_colors" />
        <q-tab name="blog" label="Blog looks" icon="auto_stories" />
        <q-tab name="demos" label="Demo skins" icon="collections" />
        <q-tab name="following" label="Following" icon="people" />
        <q-tab name="recent" label="Recent" icon="schedule" />
        <q-tab name="featured" label="Featured" icon="star" />
      </q-tabs>

      <p v-if="tab !== 'built-in' && loggedIn" class="wall-view-hint">{{ viewHint }}</p>

      <q-tab-panels v-model="tab" animated class="wall-panels">
        <q-tab-panel name="built-in">
          <div v-if="filteredBuiltIn.length" class="wall-grid">
            <button
              v-for="theme in filteredBuiltIn"
              :key="theme.id"
              type="button"
              class="wall-card"
              :class="{ 'is-active': theme.id === activeThemeId }"
              :aria-pressed="theme.id === activeThemeId"
              :style="styleFor(theme)"
              @click="applyTheme(theme.id)"
            >
              <span class="wall-card__swatches" aria-hidden="true">
                <span v-for="swatch in swatches(theme)" :key="swatch" :style="{ background: swatch }"></span>
              </span>
              <span class="wall-card__body">
                <span class="wall-card__scope">Site theme · this device</span>
                <span class="wall-card__name">{{ theme.name }}</span>
                <span class="wall-card__mode">{{ theme.mode === 'light' ? 'Light' : 'Dark' }} · {{ theme.mood }}</span>
                <span class="wall-card__mood">{{ theme.description }}</span>
              </span>
              <span class="wall-card__action">
                {{ theme.id === activeThemeId ? 'Active' : 'Use on this device' }}
                <q-icon :name="theme.id === activeThemeId ? 'check_circle' : 'arrow_forward'" size="15px" aria-hidden="true" />
              </span>
            </button>
          </div>
          <div v-else class="wall-empty wall-empty--small">
            <q-icon name="filter_alt_off" size="1.6rem" aria-hidden="true" />
            <h2>No built-in themes match</h2>
            <p>Clear the filters to see all ten themes.</p>
          </div>
        </q-tab-panel>

        <q-tab-panel name="blog">
          <div class="wall-following__head">
            <p class="wall-following__hint">
              {{ filteredBlogThemes.length }} built-in reading themes for an account blog.
              A blog can also use its owner’s published profile skin. Preview one here,
              then choose it in the Blog tab.
            </p>
          </div>
          <div v-if="filteredBlogThemes.length" class="wall-grid">
            <article
              v-for="theme in filteredBlogThemes"
              :key="theme.id"
              class="wall-card wall-card--blog"
              :style="styleFor(theme)"
            >
              <span class="wall-card__swatches" aria-hidden="true">
                <span v-for="swatch in swatches(theme)" :key="swatch" :style="{ background: swatch }"></span>
              </span>
              <span class="wall-card__body">
                <span class="wall-card__scope">Blog look · public blog</span>
                <span class="wall-card__name">{{ theme.name }}</span>
                <span class="wall-card__mode">{{ theme.mode === 'light' ? 'Light' : 'Dark' }} · {{ theme.mood }}</span>
                <span class="wall-card__mood">{{ theme.description }}</span>
              </span>
              <span class="wall-card__actions">
                <q-btn flat dense no-caps icon="visibility" label="Preview" @click="previewBlogTheme(theme)" />
              </span>
            </article>
          </div>
          <div v-else class="wall-empty wall-empty--small">
            <q-icon name="filter_alt_off" size="1.6rem" aria-hidden="true" />
            <h2>No blog looks match</h2>
            <p>Clear the filters to see all five reading themes.</p>
          </div>
        </q-tab-panel>

        <q-tab-panel name="demos">
          <div class="wall-following__head">
            <p class="wall-following__hint">
              {{ filteredDemos.length }} complete {{ filteredDemos.length === 1 ? 'design study' : 'design studies' }}
              you can apply from here. Only the look is copied — your name, avatar, posts and blog
              identity stay yours. Applying adds one update to your signing queue.
            </p>
            <q-btn flat dense no-caps icon="open_in_new" label="Preview the full gallery" :href="demoIndexUrl" target="_blank" rel="noopener noreferrer" />
          </div>
          <div v-if="filteredDemos.length" class="wall-grid">
            <button
              v-for="demo in filteredDemos"
              :key="demo.account"
              type="button"
              class="wall-card wall-card--demo"
              @click="openDemo(demo)"
            >
              <span class="wall-card__swatches" aria-hidden="true">
                <span v-for="swatch in demo.palette" :key="swatch" :style="{ background: swatch }"></span>
              </span>
              <span class="wall-card__body">
                <span class="wall-card__scope">{{ demo.profile ? 'Profile skin + blog look' : 'Blog look' }} · demo</span>
                <span class="wall-card__person">
                  <q-avatar size="24px">
                    <q-img :src="demoAvatarUrl(demo.account)" :alt="'Avatar of @' + demo.account" />
                  </q-avatar>
                  <span>@{{ demo.account }}</span>
                </span>
                <span class="wall-card__name">{{ demo.concept }}</span>
                <span class="wall-card__mode">{{ demo.mode === 'light' ? 'Light' : 'Dark' }} · {{ demo.tags }}</span>
                <span class="wall-card__mood">{{ demo.description }}</span>
              </span>
              <span class="wall-card__action">
                Apply this look
                <q-icon name="auto_fix_high" size="15px" aria-hidden="true" />
              </span>
            </button>
          </div>
          <div v-else class="wall-empty wall-empty--small">
            <q-icon name="filter_alt_off" size="1.6rem" aria-hidden="true" />
            <h2>No demos match</h2>
            <p>Clear the filters to see all curated demo looks.</p>
          </div>
        </q-tab-panel>

        <q-tab-panel v-for="panel in ['following', 'recent', 'featured']" :key="panel" :name="panel">
          <div v-if="!loggedIn" class="wall-empty">
            <q-icon name="login" size="2rem" color="primary" aria-hidden="true" />
            <h2>Sign in to see skins from people you follow</h2>
            <p>The wall reads public profile metadata from the accounts you follow. No extra service is involved.</p>
          </div>

          <div v-else class="wall-following">
            <div class="wall-following__head">
              <p class="wall-following__hint">
                {{ loading ? 'Reading profile metadata…' : visibleSkins.length ? visibleSkins.length + ' published skins in this view.' : 'No published skins match this view yet.' }}
              </p>
              <q-btn flat dense no-caps icon="refresh" label="Refresh" :loading="loading" @click="loadFollowing(true)" />
            </div>

            <div v-if="error" class="wall-error" role="alert">{{ error }}</div>

            <div v-if="visibleSkins.length" class="wall-grid">
              <article
                v-for="item in visibleSkins"
                :key="item.account.name"
                class="wall-card wall-card--skin"
                :class="{ 'wall-card--blocked': isSkinBlocked(item) }"
                :style="isSkinBlocked(item) ? null : styleFor(item.theme)"
              >
                <span v-if="!isSkinBlocked(item)" class="wall-card__swatches" aria-hidden="true">
                  <span v-for="swatch in swatches(item.theme)" :key="swatch" :style="{ background: swatch }"></span>
                </span>
                <span class="wall-card__body">
                  <span class="wall-card__scope">Profile skin · public profile</span>
                  <span class="wall-card__person">
                    <q-avatar size="24px">
                      <q-img :src="avatarFor(item.account.name)" :alt="'Avatar of @' + item.account.name" />
                    </q-avatar>
                    <span>@{{ item.account.name }}</span>
                  </span>
                  <span class="wall-card__name">{{ item.theme.name }}</span>
                  <span class="wall-card__mode">{{ item.theme.mode === 'light' ? 'Light' : 'Dark' }} · {{ item.theme.mood }}</span>
                  <span class="wall-card__mood">{{ item.theme.description }}</span>
                  <span v-if="credentialLabel(item.theme)" class="wall-card__verified">
                    <q-icon name="verified" size="13px" aria-hidden="true" />
                    {{ credentialLabel(item.theme) }}
                  </span>
                  <span v-if="isSkinBlocked(item)" class="wall-card__moderation">
                    <q-icon name="shield" size="13px" aria-hidden="true" />
                    {{ skinDecisionFor(item).label }}
                  </span>
                </span>
                <span class="wall-card__actions">
                  <q-btn v-if="isSkinBlocked(item)" flat dense no-caps icon="visibility" label="Show skin" @click="showSkinAnyway(item)" />
                  <q-btn flat dense no-caps icon="tune" label="Remix" @click="remixSkin(item)" />
                  <q-btn flat dense no-caps icon="palette" label="Preview colours" @click="openAdopt(item)" />
                  <router-link class="wall-card__action" :to="'/@' + item.account.name">
                    Visit
                    <q-icon name="arrow_forward" size="15px" aria-hidden="true" />
                  </router-link>
                </span>
              </article>
            </div>

            <div v-else-if="!loading" class="wall-empty wall-empty--small">
              <q-icon name="palette" size="1.6rem" aria-hidden="true" />
              <h2>{{ tab === 'featured' ? 'No featured skins from your follows' : 'No skins here yet' }}</h2>
              <p v-if="tab === 'featured'">
                Featured is not a global gallery. It only shows skins from accounts you follow that
                carry the <code>featured</code> tag or a verified credential badge.
              </p>
              <p v-else>When someone you follow publishes a skin that matches this view, it will appear here.</p>
              <q-btn unelevated no-caps color="primary" icon="brush" label="Open Skin Studio" to="/customise/profile" />
            </div>
          </div>
        </q-tab-panel>
      </q-tab-panels>

      <q-dialog v-model="adoptOpen">
        <q-card class="wall-dialog">
          <q-card-section>
            <div class="wall-eyebrow">Site theme · this device</div>
            <h2 class="wall-dialog__title">Preview these colours on this device?</h2>
            <p class="wall-dialog__text">
              Uses {{ adoptItem?.theme?.name }} as your local site theme. The author's published
              profile skin and blog look are not changed.
            </p>
            <p v-if="adoptWarning" class="wall-dialog__warning" role="status">
              <q-icon name="shield" size="15px" aria-hidden="true" />
              Your moderation policy hides this author's skin. Previewing the palette is a deliberate local choice; nothing is published.
            </p>
            <div v-if="adoptItem" class="wall-adopt-preview" :style="previewVars(adoptItem.theme)">
              <span class="wall-adopt-preview__swatches" aria-hidden="true">
                <span v-for="swatch in swatches(adoptItem.theme)" :key="swatch" :style="{ background: swatch }"></span>
              </span>
              <span>
                <strong>{{ adoptItem.theme.name }}</strong>
                <span class="wall-adopt-preview__meta">@{{ adoptItem.account.name }} · {{ adoptItem.theme.mode === 'light' ? 'Light' : 'Dark' }}</span>
              </span>
            </div>
          </q-card-section>
          <q-card-actions align="right">
            <q-btn flat no-caps label="Cancel" v-close-popup />
            <q-btn unelevated no-caps color="primary" icon="palette" label="Use on this device" @click="confirmAdopt" />
          </q-card-actions>
        </q-card>
      </q-dialog>

      <q-dialog v-model="blogPreviewOpen">
        <q-card class="wall-dialog wall-blog-dialog">
          <q-card-section>
            <div class="wall-eyebrow">Blog look · public blog</div>
            <h2 class="wall-dialog__title">{{ blogPreviewTheme?.name || 'Blog theme' }}</h2>
            <p class="wall-dialog__text">{{ blogPreviewTheme?.mood }}</p>
            <blog-design-preview
              v-if="blogPreviewTheme"
              :theme="blogPreviewTheme"
              title="Your blog"
              account="yourname"
              height="420px"
            />
          </q-card-section>
          <q-card-actions align="right">
            <q-btn flat no-caps label="Close" v-close-popup />
          </q-card-actions>
        </q-card>
      </q-dialog>

      <demo-look-dialog v-model="demoOpen" :demo="demoSelected" />
    </div>
  </q-page>
</template>

<style scoped>
.wall-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.wall-shell {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.wall-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.wall-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.wall-title {
  margin: 0.3rem 0;
  font-size: clamp(1.7rem, 3.2vw, 2.2rem);
  font-weight: 650;
  letter-spacing: -0.025em;
}

.wall-intro {
  max-width: 72ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.wall-filters {
  display: grid;
  grid-template-columns: minmax(180px, 2fr) repeat(3, minmax(120px, 1fr));
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}

.wall-filters__search,
.wall-filters__select {
  min-width: 0;
}

.wall-tabs {
  border-bottom: 1px solid var(--c-border-subtle);
}

.wall-view-hint {
  margin: var(--space-2) 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.wall-panels {
  background: transparent;
}

.wall-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
  gap: var(--space-3);
}

.wall-card {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.65rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface);
  color: var(--c-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}

.wall-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--c-primary) 45%, var(--c-border-subtle));
  box-shadow: var(--shadow-card);
}

.wall-card.is-active {
  border-color: var(--c-primary);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--c-primary) 24%, transparent);
}

.wall-card--skin {
  cursor: default;
}

.wall-card--blocked {
  border-style: dashed;
  background: var(--c-surface-2);
}

.wall-card--blocked .wall-card__name,
.wall-card--blocked .wall-card__mode,
.wall-card--blocked .wall-card__mood {
  color: var(--c-text-muted);
}

.wall-card__swatches {
  display: flex;
  overflow: hidden;
  height: 54px;
  border-radius: calc(var(--radius-card) - 2px);
}

.wall-card__swatches span {
  flex: 1;
}

.wall-card__body {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.wall-card__person {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-bottom: 0.15rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.wall-card__scope {
  display: inline-flex;
  width: fit-content;
  margin-bottom: 0.1rem;
  padding: 0.05rem 0.35rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.wall-card__name {
  font-size: var(--fs-sm);
  font-weight: 650;
}

.wall-card__mode {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.wall-card__mood {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.wall-card__verified {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: var(--c-positive);
  font-size: var(--fs-2xs);
  font-weight: 650;
}

.wall-card__moderation {
  display: inline-flex;
  align-items: flex-start;
  gap: 0.25rem;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  font-weight: 600;
  line-height: 1.4;
}

.wall-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2rem;
  margin-top: auto;
  padding-top: 0.3rem;
}

.wall-card__actions .q-btn {
  font-size: var(--fs-2xs);
}

a.wall-card {
  color: inherit;
  text-decoration: none;
}

.wall-card--demo:hover {
  border-color: var(--c-primary);
  box-shadow: var(--c-shadow-card);
}

.wall-card__action {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-top: auto;
  padding-top: 0.3rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  text-decoration: none;
}

.wall-card__actions .wall-card__action {
  margin-top: 0;
  padding-top: 0;
}

.wall-card__action:hover {
  color: var(--c-link-hover);
  text-decoration: none;
}

.wall-following__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.wall-following__hint {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.wall-error {
  margin-bottom: var(--space-3);
  padding: 0.6rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 40%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-negative) 8%, transparent);
  color: var(--c-negative);
  font-size: var(--fs-xs);
}

.wall-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  padding: 2.4rem 1rem;
  text-align: center;
}

.wall-empty h2 {
  margin: 0.35rem 0 0;
  font-size: var(--fs-base);
}

.wall-empty p {
  max-width: 56ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.wall-empty--small {
  padding: 1.6rem 1rem;
}

.wall-dialog {
  width: min(520px, 94vw);
  background: var(--c-surface);
}

.wall-blog-dialog {
  width: min(720px, 96vw);
}

.wall-dialog__title {
  margin: 0.2rem 0 0.4rem;
  font-size: var(--fs-base);
}

.wall-dialog__text {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.wall-dialog__warning {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin: 0.6rem 0 0;
  padding: 0.5rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-warning) 10%, transparent);
  color: var(--c-text);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.wall-adopt-preview {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 0.75rem;
  padding: 0.75rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--wall-bg);
  color: var(--c-text);
}

.wall-adopt-preview__swatches {
  display: flex;
  gap: 3px;
}

.wall-adopt-preview__swatches span {
  width: 20px;
  height: 20px;
  border: 1px solid var(--c-border-subtle);
  border-radius: 50%;
}

.wall-adopt-preview__meta {
  display: block;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

@media (max-width: 599px) {
  .wall-filters {
    grid-template-columns: 1fr;
  }

  .wall-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }
}
</style>

<script>
import { fetchAccounts, fetchFollowingNames } from 'src/services/chain/chainData'
import { isCredentialBadge } from 'src/data/badges/credentials'
import { readAccountTheme } from 'src/themes/account'
import { THEMES, getTheme } from 'src/themes/registry'
import { BLOG_THEMES } from 'src/themes/blogThemes'
import { tokensFor } from 'src/themes/tokens'
import BlogDesignPreview from 'components/theme/BlogDesignPreview.vue'
import CustomisePanelHeader from 'components/customise/CustomisePanelHeader.vue'
import DemoLookDialog from 'components/theme/DemoLookDialog.vue'
import { byRecentActivity, isFeaturedSkin } from 'src/themes/wall'
import { DEMO_INDEX_URL, THEME_DEMOS, demoAvatarUrl } from 'src/data/themeDemos'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { setPageMeta } from 'src/utils/pageMeta'
import { useModerationStore } from 'src/stores/moderation'

const EMPTY_SKIN_DECISION = { allowed: true, code: 'allowed', label: '', overrides: [] }

export default {
  name: 'ThemeWall',
  components: { BlogDesignPreview, CustomisePanelHeader, DemoLookDialog },
  mounted () {
    setPageMeta({
      title: 'Design library — site themes, profile skins and blog looks',
      description: 'Site themes for this device, profile skins published by Hive accounts, and reading themes for account blogs.',
      url: '/customise/library'
    })
    this.syncModeration()
  },
  data () {
    return {
      tab: 'built-in',
      builtIn: THEMES,
      blogThemes: BLOG_THEMES,
      demos: THEME_DEMOS,
      demoIndexUrl: DEMO_INDEX_URL,
      skins: [],
      loading: false,
      error: '',
      loadedFor: '',
      search: '',
      modeFilter: 'all',
      tagFilter: 'all',
      kindFilter: 'all',
      modeOptions: [
        { label: 'Any mode', value: 'all' },
        { label: 'Dark', value: 'dark' },
        { label: 'Light', value: 'light' }
      ],
      kindOptions: [
        { label: 'Any kind', value: 'all' },
        { label: 'Credential', value: 'credential' },
        { label: 'Achievement', value: 'achievement' },
        { label: 'Minimal', value: 'minimal' }
      ],
      adoptOpen: false,
      adoptItem: null,
      adoptWarning: false,
      blogPreviewOpen: false,
      blogPreviewTheme: null,
      demoOpen: false,
      demoSelected: null
    }
  },
  computed: {
    activeThemeId () {
      return this.$appearance.effectiveThemeId
    },
    loggedIn () {
      return Boolean(this.$hiveStore.user.username)
    },
    username () {
      return this.$hiveStore.user.username || ''
    },
    moderation () {
      return useModerationStore()
    },
    viewHint () {
      if (this.tab === 'blog') return 'Reading themes for an account blog. A blog can also use the owner’s profile skin.'
      if (this.tab === 'demos') return 'Curated demo looks. Applying one copies the design only and queues a single signing update.'
      if (this.tab === 'recent') return 'Skins from accounts you follow, ordered by their last profile metadata update.'
      if (this.tab === 'featured') return 'Skins from accounts you follow that carry the featured tag or a verified credential badge.'
      return 'Skins published by the accounts you follow.'
    },
    tagOptions () {
      const tags = new Set()
      for (const theme of [...this.builtIn, ...this.blogThemes, ...this.skins.map(item => item.theme)]) {
        for (const tag of Array.isArray(theme.tags) ? theme.tags : []) tags.add(tag)
      }
      for (const demo of this.demos) {
        for (const tag of String(demo.tags || '').split('·')) {
          const clean = tag.trim()
          if (clean) tags.add(clean)
        }
      }
      return [{ label: 'Any tag', value: 'all' }, ...[...tags].sort().map(tag => ({ label: tag, value: tag }))]
    },
    filteredBuiltIn () {
      return this.builtIn.filter(theme => this.matchesFilters(theme, null))
    },
    filteredBlogThemes () {
      const query = this.search.trim().toLowerCase()
      return this.blogThemes.filter(theme => {
        if (query && ![theme.name, theme.mood, theme.description].join(' ').toLowerCase().includes(query)) return false
        if (this.modeFilter !== 'all' && theme.mode !== this.modeFilter) return false
        if (this.tagFilter !== 'all' && !(theme.tags || []).includes(this.tagFilter)) return false
        return true
      })
    },
    filteredDemos () {
      const query = this.search.trim().toLowerCase()
      return this.demos.filter(demo => {
        if (query && ![demo.concept, demo.account, demo.description, demo.tags].join(' ').toLowerCase().includes(query)) return false
        if (this.modeFilter !== 'all' && demo.mode !== this.modeFilter) return false
        const tags = String(demo.tags || '').split('·').map(tag => tag.trim())
        if (this.tagFilter !== 'all' && !tags.includes(this.tagFilter)) return false
        return true
      })
    },
    filteredSkins () {
      return this.skins.filter(item => this.matchesFilters(item.theme, item.account))
    },
    visibleSkins () {
      const rows = this.filteredSkins
      if (this.tab === 'recent') {
        return [...rows].sort(byRecentActivity)
      }
      if (this.tab === 'featured') {
        return rows.filter(item => isFeaturedSkin(item.theme))
      }
      return rows
    },
    skinDecisionsByAuthor () {
      const out = {}
      for (const item of this.visibleSkins) {
        out[item.account.name] = this.moderation.decisionForSkin
          ? this.moderation.decisionForSkin({ author: item.account.name, account: item.account })
          : EMPTY_SKIN_DECISION
      }
      return out
    }
  },
  watch: {
    tab (value) {
      if (!['built-in', 'blog', 'demos'].includes(value) && this.loggedIn && this.loadedFor !== this.username) {
        this.loadFollowing(false)
      }
    },
    username (value) {
      this.skins = []
      this.loadedFor = ''
      this.syncModeration()
      if (value && this.tab !== 'built-in') this.loadFollowing(false)
    }
  },
  methods: {
    demoAvatarUrl,
    openDemo (demo) {
      this.demoSelected = demo
      this.demoOpen = true
    },
    styleFor (theme) {
      const tokens = tokensFor(theme)
      return {
        '--wall-bg': tokens['--c-bg'],
        '--wall-surface': tokens['--c-surface'],
        '--wall-primary': tokens['--c-primary'],
        '--wall-accent': tokens['--c-accent']
      }
    },
    previewVars (theme) {
      const tokens = tokensFor(theme)
      return {
        '--wall-bg': tokens['--c-bg'],
        '--wall-surface': tokens['--c-surface'],
        '--wall-primary': tokens['--c-primary'],
        '--wall-accent': tokens['--c-accent']
      }
    },
    swatches (theme) {
      return [theme.tokens.bg, theme.tokens.surface, theme.tokens.primary, theme.tokens.secondary, theme.tokens.accent, theme.tokens.text]
    },
    matchesFilters (theme, account) {
      const query = this.search.trim().toLowerCase()
      if (query) {
        const haystack = [theme.name, theme.mood, account?.name || ''].join(' ').toLowerCase()
        if (!haystack.includes(query)) return false
      }
      if (this.modeFilter !== 'all' && theme.mode !== this.modeFilter) return false
      if (this.tagFilter !== 'all' && !(theme.tags || []).includes(this.tagFilter)) return false
      if (this.kindFilter !== 'all' && this.kindFor(theme) !== this.kindFilter) return false
      return true
    },
    kindFor (theme) {
      const selected = Array.isArray(theme.profile?.badges?.selected) ? theme.profile.badges.selected : []
      if (selected.some(badge => isCredentialBadge(badge.source, badge.id))) return 'credential'
      if (selected.length) return 'achievement'
      const atmosphere = theme.profile?.atmosphere?.source
      const plain = theme.profile?.avatarFrame === 'none' &&
        theme.profile?.nameplate === 'plain' &&
        (!atmosphere || atmosphere === 'none') &&
        !selected.length
      return plain ? 'minimal' : 'achievement'
    },
    credentialLabel (theme) {
      const selected = Array.isArray(theme.profile?.badges?.selected) ? theme.profile.badges.selected : []
      const credential = selected.find(badge => isCredentialBadge(badge.source, badge.id))
      return credential ? 'Verified credential' : ''
    },
    applyTheme (id) {
      this.$appearance.setTheme(id)
      this.$q.notify({ message: getTheme(id).name + ' applied.', color: 'primary', timeout: 1600 })
    },
    previewBlogTheme (theme) {
      this.blogPreviewTheme = theme
      this.blogPreviewOpen = true
    },
    remixSkin (item) {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('ausbit:theme:remix', JSON.stringify({
          theme: item.theme,
          author: item.account.name
        }))
      }
      this.$router.push('/customise/profile?remix=1')
    },
    skinDecisionFor (item) {
      if (!item || !item.account) return EMPTY_SKIN_DECISION
      return this.skinDecisionsByAuthor[item.account.name] || EMPTY_SKIN_DECISION
    },
    isSkinBlocked (item) {
      return !this.skinDecisionFor(item).allowed
    },
    syncModeration () {
      this.moderation.setScope(this.username || 'guest')
      this.moderation.ensureContext()
    },
    showSkinAnyway (item) {
      if (!item || !item.account) return
      this.moderation.showSkinAuthor(item.account.name)
      this.$q.notify({
        message: 'Skin shown. You can change this in Appearance.',
        color: 'primary',
        timeout: 3000
      })
    },
    openAdopt (item) {
      this.adoptItem = item
      this.adoptWarning = this.isSkinBlocked(item)
      this.adoptOpen = true
    },
    confirmAdopt () {
      if (!this.adoptItem) return
      const result = this.$appearance.adoptCustomTheme(this.adoptItem.theme, this.adoptItem.account.name)
      this.adoptOpen = false
      if (result.ok) {
        this.$q.notify({
          message: 'Site palette updated for this device.',
          caption: 'Previewed from @' + this.adoptItem.account.name + '. Their published profile and blog are unchanged.',
          color: 'primary',
          timeout: 3200
        })
      } else {
        this.$q.notify({ type: 'negative', message: result.errors?.[0] || 'Could not adopt that palette.' })
      }
      this.adoptItem = null
    },
    avatarFor (account) {
      return hiveAvatarUrl(account, 'small')
    },
    async loadFollowing (force) {
      if (!this.username) return
      this.loading = true
      this.error = ''
      try {
        this.moderation.setScope(this.username || 'guest')
        await this.moderation.ensureContext()
        const names = await fetchFollowingNames(this.username, { force })
        // Read every followed account. `fetchAccounts` batches the chain reads
        // and keeps its own results, so a large follow list is not truncated.
        const wanted = names
        if (!wanted.length) {
          this.skins = []
          this.loadedFor = this.username
          return
        }
        const accounts = await fetchAccounts(wanted, { force })
        const rows = []
        for (const account of accounts || []) {
          const result = readAccountTheme(account)
          if (result.theme) rows.push({ account, theme: result.theme })
        }
        rows.sort((a, b) => a.account.name.localeCompare(b.account.name))
        this.skins = rows
        this.loadedFor = this.username
      } catch (error) {
        this.error = error?.message || 'Could not read the following list.'
      } finally {
        this.loading = false
      }
    }
  }
}
</script>
