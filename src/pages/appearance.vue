<template>
  <q-page class="theme-page">
    <div class="theme-shell">
      <customise-panel-header
        icon="palette"
        :eyebrow="$t('appearancePage.eyebrow')"
        :scope="$t('appearancePage.scope')"
        :title="$t('appearancePage.title')"
        :lede="$t('appearancePage.lede')"
      />

      <section class="theme-section" aria-labelledby="theme-site-title">
        <div class="theme-section__head">
          <div>
            <h2 id="theme-site-title" class="theme-section__title">{{ $t('appearancePage.siteTheme') }}</h2>
            <p class="theme-section__hint">{{ $t('appearancePage.siteThemeHint') }}</p>
          </div>
          <q-btn
            flat
            no-caps
            dense
            icon="restart_alt"
            :label="$t('appearancePage.resetTheme')"
            @click="resetTheme"
          />
        </div>

        <div role="group" class="theme-grid" :aria-label="$t('appearancePage.siteThemesAria')">
          <button
            v-for="item in themes"
            :key="item.id"
            type="button"
            class="theme-card"
            :class="{ 'is-active': item.id === activeThemeId }"
            :aria-pressed="item.id === activeThemeId"
            :style="previewStyle(item)"
            @click="selectTheme(item.id)"
          >
            <span class="theme-card__preview" aria-hidden="true">
              <span class="theme-card__chrome">
                <span class="theme-card__dot"></span>
                <span class="theme-card__dot"></span>
                <span class="theme-card__dot"></span>
                <span class="theme-card__addr"></span>
              </span>
              <span class="theme-card__body">
                <span class="theme-card__line theme-card__line--title"></span>
                <span class="theme-card__line"></span>
                <span class="theme-card__line theme-card__line--short"></span>
                <span class="theme-card__chip"></span>
              </span>
            </span>
            <span class="theme-card__meta">
              <span class="theme-card__name">{{ item.name }}</span>
              <span class="theme-card__badges">
                <span class="theme-card__badge">{{ item.mode === 'light' ? $t('appearancePage.modeLight') : $t('appearancePage.modeDark') }}</span>
                <span v-if="item.tags.includes('seasonal')" class="theme-card__badge">{{ $t('appearancePage.seasonal') }}</span>
                <span v-if="item.effects?.backdrop && item.effects.backdrop !== 'none'" class="theme-card__badge">{{ $t('appearancePage.scene') }}</span>
                <span v-if="item.tags.includes('high-contrast')" class="theme-card__badge">{{ $t('appearancePage.highContrast') }}</span>
              </span>
            </span>
            <span class="theme-card__mood">{{ item.mood }}</span>
            <span class="theme-card__swatches" aria-hidden="true">
              <span
                v-for="swatch in swatches(item)"
                :key="swatch"
                class="theme-card__swatch"
                :style="{ background: swatch }"
              ></span>
            </span>
            <span v-if="item.id === activeThemeId" class="theme-card__check">
              <q-icon name="check_circle" size="18px" aria-hidden="true" /> {{ $t('appearancePage.active') }}
            </span>
          </button>
        </div>
      </section>

      <section class="theme-section" aria-labelledby="theme-options-title">
        <div class="theme-section__head">
          <div>
            <h2 id="theme-options-title" class="theme-section__title">{{ $t('appearancePage.comfort') }}</h2>
            <p class="theme-section__hint">{{ $t('appearancePage.comfortHint') }}</p>
          </div>
        </div>

        <div class="theme-options">
          <div class="theme-option">
            <div class="theme-option__text">
              <div class="theme-option__label">{{ $t('appearancePage.followSystem') }}</div>
              <div class="theme-option__hint">{{ $t('appearancePage.followSystemHint') }}</div>
            </div>
            <q-toggle
              :model-value="$appearance.followSystem"
              color="primary"
              :aria-label="$t('appearancePage.followSystem')"
              @update:model-value="$appearance.setFollowSystem($event)"
            />
          </div>

          <div class="theme-option">
            <div class="theme-option__text">
              <div class="theme-option__label">{{ $t('appearancePage.profileSkins') }}</div>
              <div class="theme-option__hint">{{ $t('appearancePage.profileSkinsHint') }}</div>
            </div>
            <q-select
              :model-value="$appearance.profileSkins"
              :options="skinOptions"
              dense
              outlined
              emit-value
              map-options
              class="theme-option__select"
              :aria-label="$t('appearancePage.profileSkinsAria')"
              @update:model-value="$appearance.setProfileSkins($event)"
            />
          </div>

          <div class="theme-option">
            <div class="theme-option__text">
              <div class="theme-option__label">{{ $t('appearancePage.motion') }}</div>
              <div class="theme-option__hint">{{ $t('appearancePage.motionHint') }}</div>
            </div>
            <q-select
              :model-value="$appearance.motion"
              :options="motionOptions"
              dense
              outlined
              emit-value
              map-options
              class="theme-option__select"
              :aria-label="$t('appearancePage.motionAria')"
              @update:model-value="$appearance.setMotion($event)"
            />
          </div>

          <div class="theme-option">
            <div class="theme-option__text">
              <div class="theme-option__label">{{ $t('appearancePage.highContrast') }}</div>
              <div class="theme-option__hint">{{ $t('appearancePage.highContrastHint') }}</div>
            </div>
            <q-toggle
              :model-value="$appearance.highContrast"
              color="primary"
              :aria-label="$t('appearancePage.highContrast')"
              @update:model-value="$appearance.setHighContrast($event)"
            />
          </div>

          <div class="theme-option">
            <div class="theme-option__text">
              <div class="theme-option__label">{{ $t('appearancePage.skinEffects') }}</div>
              <div class="theme-option__hint">{{ $t('appearancePage.skinEffectsHint') }}</div>
            </div>
            <q-select
              :model-value="$appearance.skinEffects"
              :options="skinEffectOptions"
              dense
              outlined
              emit-value
              map-options
              class="theme-option__select"
              :aria-label="$t('appearancePage.skinEffectsAria')"
              @update:model-value="$appearance.setSkinEffects($event)"
            />
          </div>

          <div class="theme-option">
            <div class="theme-option__text">
              <div class="theme-option__label">{{ $t('appearancePage.showStatusLines') }}</div>
              <div class="theme-option__hint">{{ $t('appearancePage.showStatusLinesHint') }}</div>
            </div>
            <q-toggle
              :model-value="$appearance.showSkinStatus"
              color="primary"
              :aria-label="$t('appearancePage.showStatusLinesAria')"
              @update:model-value="$appearance.setShowSkinStatus($event)"
            />
          </div>

          <div class="theme-option">
            <div class="theme-option__text">
              <div class="theme-option__label">{{ $t('appearancePage.showExtras') }}</div>
              <div class="theme-option__hint">{{ $t('appearancePage.showExtrasHint') }}</div>
            </div>
            <q-toggle
              :model-value="$appearance.showSkinExtras"
              color="primary"
              :aria-label="$t('appearancePage.showExtrasAria')"
              @update:model-value="$appearance.setShowSkinExtras($event)"
            />
          </div>
        </div>
      </section>

      <section id="skin-safety" class="theme-section" aria-labelledby="theme-safety-title">
        <div class="theme-section__head">
          <div>
            <h2 id="theme-safety-title" class="theme-section__title">{{ $t('appearancePage.skinSafety') }}</h2>
            <p class="theme-section__hint">{{ $t('appearancePage.skinSafetyHint') }}</p>
          </div>
        </div>

        <div class="theme-options">
          <div class="theme-option">
            <div class="theme-option__text">
              <div class="theme-option__label">{{ $t('appearancePage.mutedAccounts') }}</div>
              <div class="theme-option__hint">{{ $t('appearancePage.mutedAccountsHint') }}</div>
            </div>
            <q-icon name="shield" size="20px" color="primary" aria-hidden="true" />
          </div>

          <div class="theme-option">
            <div class="theme-option__text">
              <div class="theme-option__label">{{ $t('appearancePage.negativeReputation') }}</div>
              <div class="theme-option__hint">{{ $t('appearancePage.negativeReputationHint') }}</div>
            </div>
            <q-icon name="shield" size="20px" color="primary" aria-hidden="true" />
          </div>

          <div class="theme-option">
            <div class="theme-option__text">
              <div class="theme-option__label">{{ $t('appearancePage.followsBeatMuteLists') }}</div>
              <div class="theme-option__hint">{{ $t('appearancePage.followsBeatMuteListsHint') }}</div>
            </div>
            <q-toggle
              :model-value="moderation.skinSettings.followedMuteListOverride"
              color="primary"
              :aria-label="$t('appearancePage.followedMuteListAria')"
              @update:model-value="moderation.setSkinSetting('followedMuteListOverride', $event)"
            />
          </div>

          <div class="theme-option">
            <div class="theme-option__text">
              <div class="theme-option__label">{{ $t('appearancePage.trustFollowedReputation') }}</div>
              <div class="theme-option__hint">{{ $t('appearancePage.trustFollowedReputationHint') }}</div>
            </div>
            <q-toggle
              :model-value="moderation.skinSettings.followedReputationOverride"
              color="primary"
              :aria-label="$t('appearancePage.followedReputationAria')"
              @update:model-value="moderation.setSkinSetting('followedReputationOverride', $event)"
            />
          </div>
        </div>

        <p class="theme-section__hint" role="status">{{ moderationContextNote }}</p>

        <div v-if="shownSkinAuthors.length" class="theme-ignored">
          <p class="theme-section__hint">{{ $t('appearancePage.shownSkins') }}</p>
          <ul class="theme-ignored">
            <li v-for="author in shownSkinAuthors" :key="author" class="theme-ignored__row">
              <router-link :to="'/@' + author" class="theme-ignored__author">@{{ author }}</router-link>
              <q-btn
                flat
                dense
                no-caps
                icon="shield"
                :label="$t('appearancePage.useDefaultSafety')"
                :aria-label="$t('appearancePage.useDefaultSafetyAria', { account: author })"
                @click="clearSkinOverride(author)"
              />
            </li>
          </ul>
        </div>
      </section>

      <section v-if="customThemeActive" class="theme-section" aria-labelledby="theme-adopted-title">
        <div class="theme-section__head">
          <div>
            <h2 id="theme-adopted-title" class="theme-section__title">{{ $t('appearancePage.adoptedPalette') }}</h2>
            <p class="theme-section__hint">{{ $t('appearancePage.adoptedPaletteHint') }}</p>
          </div>
          <q-btn flat dense no-caps icon="undo" :label="$t('appearancePage.useHiveDark')" @click="clearAdopted" />
        </div>
        <div class="theme-adopted" :style="previewStyle($appearance.customTheme)">
          <span class="theme-adopted__swatches" aria-hidden="true">
            <span v-for="swatch in swatches($appearance.customTheme)" :key="swatch" :style="{ background: swatch }"></span>
          </span>
          <span>
            <strong>{{ $appearance.customTheme.name }}</strong>
            <span class="theme-adopted__mood">{{ $appearance.customTheme.mood }}</span>
          </span>
        </div>
      </section>

      <section
        v-if="ignoredSkinAuthors.length"
        class="theme-section"
        aria-labelledby="theme-ignored-title"
      >
        <div class="theme-section__head">
          <div>
            <h2 id="theme-ignored-title" class="theme-section__title">{{ $t('appearancePage.ignoredSkins') }}</h2>
            <p class="theme-section__hint">{{ $t('appearancePage.ignoredSkinsHint') }}</p>
          </div>
        </div>
        <ul class="theme-ignored">
          <li v-for="author in ignoredSkinAuthors" :key="author" class="theme-ignored__row">
            <router-link :to="'/@' + author" class="theme-ignored__author">@{{ author }}</router-link>
            <q-btn
              flat
              dense
              no-caps
              icon="undo"
              :label="$t('appearancePage.showAgain')"
              :aria-label="$t('appearancePage.showAgainAria', { account: author })"
              @click="restoreSkin(author)"
            />
          </li>
        </ul>
      </section>

    </div>
  </q-page>
</template>

<style scoped>
.theme-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.theme-shell {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.theme-head {
  margin-bottom: var(--space-5);
}

.theme-head__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.theme-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.theme-title {
  margin: 0.35rem 0 0.4rem;
  font-size: clamp(1.7rem, 3.4vw, 2.3rem);
  font-weight: 650;
  letter-spacing: -0.025em;
  line-height: 1.1;
}

.theme-intro {
  max-width: 70ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-base);
  line-height: 1.55;
}

.theme-wall-link {
  margin-top: 0.9rem;
}

.theme-section {
  margin-top: var(--space-5);
}

.theme-section__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.theme-section__title {
  margin: 0;
  font-size: var(--fs-base);
  font-weight: 600;
}

.theme-section__hint {
  max-width: 70ch;
  margin: 0.2rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.theme-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: var(--space-3);
}

.theme-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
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

.theme-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--c-primary) 45%, var(--c-border-subtle));
  box-shadow: var(--shadow-card);
}

.theme-card.is-active {
  border-color: var(--c-primary);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--c-primary) 24%, transparent);
}

 .theme-card__preview {
   display: block;
   overflow: hidden;
   border: 1px solid var(--preview-border);
   border-radius: calc(var(--radius-card) - 2px);
   background-color: var(--preview-bg);
   background-image:
     linear-gradient(
       180deg,
       color-mix(in srgb, var(--preview-bg) 58%, transparent),
       color-mix(in srgb, var(--preview-bg) 74%, transparent)
     ),
     var(--preview-image, none);
   background-position: center;
   background-size: cover;
   background-repeat: no-repeat;
 }

.theme-card__chrome {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
   border-bottom: 1px solid var(--preview-border);
   background: color-mix(in srgb, var(--preview-surface) 80%, transparent);
 }

.theme-card__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--preview-accent);
  opacity: 0.7;
}

.theme-card__addr {
  flex: 1;
  height: 5px;
  margin-left: 4px;
  border-radius: 999px;
  background: var(--preview-border);
}

.theme-card__body {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 12px 10px;
}

.theme-card__line {
  display: block;
  height: 5px;
  border-radius: 999px;
  background: var(--preview-muted);
  opacity: 0.45;
}

.theme-card__line--title {
  width: 62%;
  height: 8px;
  background: var(--preview-text);
  opacity: 0.82;
}

.theme-card__line--short {
  width: 44%;
}

.theme-card__chip {
  width: 34%;
  height: 10px;
  margin-top: 3px;
  border-radius: 999px;
  background: var(--preview-primary);
}

.theme-card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.theme-card__name {
  font-size: var(--fs-sm);
  font-weight: 600;
}

.theme-card__badges {
  display: flex;
  gap: 0.25rem;
}

.theme-card__badge {
  padding: 0.08rem 0.34rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.theme-card__mood {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.theme-card__swatches {
  display: flex;
  gap: 4px;
  margin-top: auto;
  padding-top: 0.2rem;
}

.theme-card__swatch {
  width: 18px;
  height: 18px;
  border: 1px solid var(--c-border-subtle);
  border-radius: 50%;
}

.theme-card__check {
  position: absolute;
  top: 0.6rem;
  right: 0.6rem;
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.12rem 0.4rem;
  border-radius: var(--radius-pill);
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
}

.theme-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: var(--space-3);
}

.theme-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 0.8rem 0.9rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.theme-option__text {
  min-width: 0;
}

.theme-option__label {
  font-size: var(--fs-sm);
  font-weight: 600;
}

.theme-option__hint {
  margin-top: 0.1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.theme-option__select {
  flex: 0 0 170px;
  min-width: 150px;
}

.theme-ignored {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.theme-ignored__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.45rem 0.65rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-surface);
}

.theme-ignored__author {
  color: var(--c-link);
  font-weight: 600;
}

.theme-adopted {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem;
  border: 1px solid var(--preview-border, var(--c-border-subtle));
  border-radius: var(--radius-card);
  background: var(--preview-bg, var(--c-surface));
  color: var(--preview-text, var(--c-text));
}

.theme-adopted__swatches {
  display: flex;
  gap: 3px;
}

.theme-adopted__swatches span {
  width: 20px;
  height: 20px;
  border: 1px solid var(--c-border-subtle);
  border-radius: 50%;
}

.theme-adopted__mood {
  display: block;
  color: var(--preview-muted, var(--c-text-muted));
  font-size: var(--fs-2xs);
}

.theme-signin-hint {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.theme-section--profile {
  padding: 1rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background:
    linear-gradient(120deg, color-mix(in srgb, var(--c-primary) 8%, transparent), transparent 55%),
    var(--c-surface);
}

@media (max-width: 599px) {
  .theme-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .theme-option {
    align-items: flex-start;
    flex-direction: column;
  }

  .theme-option__select {
    flex: 0 0 auto;
    width: 100%;
  }
}
</style>

<script>
 import { t } from 'src/i18n'
 import { THEMES, DEFAULT_THEME_ID } from 'src/themes/registry'
 import { backdropUrlForTheme } from 'src/themes/backdrops'
 import { setPageMeta } from 'src/utils/pageMeta'
import { useModerationStore } from 'src/stores/moderation'
import CustomisePanelHeader from 'components/customise/CustomisePanelHeader.vue'

export default {
  name: 'AppearancePage',
  components: { CustomisePanelHeader },
  mounted () {
    setPageMeta({
      title: t('appearancePage.metaTitle'),
      description: t('appearancePage.metaDescription'),
      url: '/customise/appearance'
    })
    this.syncModeration()
  },
  data () {
    return {
      themes: THEMES
    }
  },
  computed: {
    skinOptions () {
      return [
        { label: t('appearancePage.skinOptionAll'), value: 'on' },
        { label: t('appearancePage.skinOptionProfile'), value: 'profile' },
        { label: t('appearancePage.skinOptionOff'), value: 'off' }
      ]
    },
    motionOptions () {
      return [
        { label: t('appearancePage.motionOptionSystem'), value: 'system' },
        { label: t('appearancePage.motionOptionReduced'), value: 'reduced' },
        { label: t('appearancePage.motionOptionFull'), value: 'full' }
      ]
    },
    skinEffectOptions () {
      return [
        { label: t('appearancePage.effectOptionFull'), value: 'full' },
        { label: t('appearancePage.effectOptionCalm'), value: 'calm' }
      ]
    },
    activeThemeId () {
      return this.$appearance.effectiveThemeId
    },
    loggedIn () {
      return Boolean(this.$hiveStore.user.username)
    },
    moderation () {
      return useModerationStore()
    },
    ignoredSkinAuthors () {
      return this.$appearance.ignoredSkinAuthors
    },
    customThemeActive () {
      return this.$appearance.customThemeActive
    },
    shownSkinAuthors () {
      return this.moderation.skinShowAuthors || []
    },
    moderationContextNote () {
      const moderation = this.moderation
      if (!moderation) return ''
      if (!this.loggedIn) {
        return t('appearancePage.moderationSignedOut')
      }
      if (moderation.context.status === 'loading' || moderation.context.status === 'idle') {
        return t('appearancePage.moderationLoading')
      }
      if (moderation.context.status === 'error') {
        return t('appearancePage.moderationError')
      }
      const muted = moderation.context.muted.length
      const lists = moderation.context.followedMuteOwners.length
      const base = t('appearancePage.moderationChecked', {
        muted: t('appearancePage.moderationMutedCount', { count: muted }),
        lists: t('appearancePage.moderationListsCount', { count: lists })
      })
      const errors = Number(moderation.context.listErrors) || 0
      if (errors > 0) {
        return base + ' ' + t('appearancePage.moderationListErrors', { count: errors })
      }
      return base
    }
  },
  watch: {
    '$hiveStore.user.username' () {
      this.syncModeration()
    }
  },
  methods: {
    selectTheme (id) {
      this.$appearance.setTheme(id)
    },
    clearAdopted () {
      this.$appearance.clearCustomTheme()
      this.$q.notify({ message: t('appearancePage.notifyAdoptedRemoved'), color: 'primary', timeout: 1800 })
    },
    resetTheme () {
      this.$appearance.setTheme(DEFAULT_THEME_ID)
      this.$q.notify({ message: t('appearancePage.notifyReset'), color: 'primary', timeout: 1600 })
    },
    restoreSkin (author) {
      this.$appearance.unignoreSkinAuthor(author)
    },
    syncModeration () {
      this.moderation.setScope(this.$hiveStore.user.username || 'guest')
      this.moderation.ensureContext()
    },
    clearSkinOverride (author) {
      this.moderation.clearSkinOverride(author)
      this.$q.notify({
        message: t('appearancePage.notifySafetyRestored', { account: author }),
        color: 'primary',
        timeout: 2200
      })
    },
     previewStyle (theme) {
       const t = theme.tokens
       const backdrop = backdropUrlForTheme(theme)
       return {
         '--preview-bg': t.bg,
         '--preview-surface': t.surface,
         '--preview-text': t.text,
         '--preview-muted': t.muted,
         '--preview-primary': t.primary,
         '--preview-accent': t.accent,
         '--preview-border': t.border,
         '--preview-image': backdrop ? `url("${backdrop}")` : 'none'
       }
     },
    swatches (theme) {
      return [theme.tokens.bg, theme.tokens.surface, theme.tokens.primary, theme.tokens.accent, theme.tokens.text]
    }
  }
}
</script>
