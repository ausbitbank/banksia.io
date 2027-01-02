<template>
  <q-page class="settings-index-page">
    <div class="settings-index-shell">
      <page-header
        :eyebrow="$t('settings.title')"
        :title="$t('settingsIndex.title')"
        :intro="$t('settingsIndex.intro')"
      />

      <div class="settings-quick" role="note">
        <q-icon name="tips_and_updates" size="20px" aria-hidden="true" />
        <div>
          <strong>{{ $t('settingsIndex.quickPrompt') }}</strong>
          <p>{{ $t('settingsIndex.quickHint') }}</p>
        </div>
      </div>

      <h2 class="settings-index-h2 settings-index-h2--first">{{ $t('settings.eyebrow') }}</h2>
      <section class="settings-index-panel" :aria-label="$t('settingsIndex.quickPreferences')">
        <settings inline />
      </section>

      <section aria-labelledby="settings-index-look">
        <h2 id="settings-index-look" class="settings-index-h2">{{ $t('settingsIndex.designSection') }}</h2>
        <div class="settings-index-grid">
          <router-link class="settings-tile" to="/customise">
            <q-icon name="tune" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('home.links.customise') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.customiseCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/customise/appearance">
            <q-icon name="palette" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('settingsIndex.siteAppearanceTitle') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.siteAppearanceCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/customise/library">
            <q-icon name="collections" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('settingsIndex.designLibraryTitle') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.designLibraryCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/customise/profile">
            <q-icon name="brush" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('skinStudio.eyebrow') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.profileSkinCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
        </div>
      </section>

      <section aria-labelledby="settings-index-account">
        <h2 id="settings-index-account" class="settings-index-h2">{{ $t('settingsIndex.accountSection') }}</h2>
        <div class="settings-index-grid">
          <router-link class="settings-tile" to="/customise/blog">
            <q-icon name="web" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('settingsIndex.blogLookTitle') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.blogLookCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/accounts">
            <q-icon name="switch_account" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('userLogin.accountsOnDevice') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.accountsCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/recovery">
            <q-icon name="health_and_safety" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('shortcuts.go.recovery') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.recoveryCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/guard">
            <q-icon name="shield" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('nav.links.guard.title') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.guardCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
        </div>
      </section>

      <section aria-labelledby="settings-index-feed">
        <h2 id="settings-index-feed" class="settings-index-h2">{{ $t('settingsIndex.readingSection') }}</h2>
        <div class="settings-index-grid">
          <router-link class="settings-tile" to="/settings/moderation">
            <q-icon name="shield" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('moderationPage.title') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.moderationCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/settings/relay-provider">
            <q-icon name="hub" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('settingsIndex.relayProviderTitle') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.relayProviderCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/relays/operator">
            <q-icon name="monitor_heart" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('settingsIndex.relayOperatorTitle') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.relayOperatorCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/start">
            <q-icon name="school" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">{{ $t('guest.title') }}</h3>
              <p class="settings-tile__copy">{{ $t('settingsIndex.newToHiveCopy') }}</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
        </div>
      </section>

      <section aria-labelledby="settings-index-privacy">
        <h2 id="settings-index-privacy" class="settings-index-h2">{{ $t('nav.footer.privacy') }}</h2>
        <div class="settings-index-panel settings-privacy">
          <div>
            <strong>{{ $t('settingsIndex.usageAnalytics') }}</strong>
            <p>
              {{ $t('settingsIndex.analyticsPolicyBefore') }}
              <router-link to="/privacy">{{ $t('nav.footer.privacy') }}</router-link>.
            </p>
          </div>
          <q-toggle
            :model-value="analyticsOn"
            :label="$t('settingsIndex.allowAnalytics')"
            @update:model-value="setAnalytics"
          />
        </div>
      </section>
    </div>
  </q-page>
</template>

<script>
import { t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import PageHeader from 'components/ui/PageHeader.vue'
import Settings from 'components/SettingsPanel.vue'
import { analyticsAllowed, setAnalyticsConsent } from 'src/services/usageAnalytics'

export default {
  name: 'SettingsIndexPage',
  components: { PageHeader, Settings },
  data () {
    return { analyticsOn: false }
  },
  mounted () {
    this.analyticsOn = analyticsAllowed()
    setPageMeta({
      title: t('settingsIndex.metaTitle'),
      description: t('settingsIndex.metaDescription'),
      url: '/settings'
    })
  },
  methods: {
    setAnalytics (value) {
      setAnalyticsConsent(value ? 'granted' : 'denied')
      this.analyticsOn = Boolean(value)
    }
  }
}
</script>

<style scoped>
.settings-index-page {
  padding-bottom: var(--space-6);
}

.settings-index-shell {
  width: min(980px, 100%);
  margin: 0 auto;
  padding: var(--space-5) var(--space-4);
}

.settings-quick {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  margin: 0 0 var(--space-5);
  padding: 0.8rem 0.95rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 26%, transparent);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-primary) 6%, transparent);
  color: var(--c-text-soft);
}

.settings-quick > .q-icon {
  flex: none;
  margin-top: 0.1rem;
  color: var(--c-primary-soft);
}

.settings-quick p {
  margin: 0.1rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.settings-index-panel {
  margin: 0 0 var(--space-5);
}

.settings-index-panel :deep(.settings-card) {
  width: 100%;
  max-width: none;
  max-height: none;
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.settings-index-panel :deep(.settings-scroll) {
  overflow: visible;
  max-height: none;
}

.settings-index-h2 {
  margin: var(--space-5) 0 var(--space-3);
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.settings-index-h2--first {
  margin-top: 0;
}

.settings-index-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: var(--space-3);
}

.settings-tile {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: inherit;
  text-decoration: none;
  transition: border-color 0.16s ease, background 0.16s ease, transform 0.16s ease;
}

.settings-tile:hover {
  border-color: color-mix(in srgb, var(--c-primary) 42%, var(--border-subtle));
  background: color-mix(in srgb, var(--c-primary) 7%, transparent);
  transform: translateY(-1px);
  text-decoration: none;
}

.settings-tile__icon {
  flex: none;
  color: var(--c-primary-soft);
}

.settings-tile__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.settings-tile__copy {
  margin: 0.2rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.settings-tile__arrow {
  flex: none;
  margin-left: auto;
  color: var(--c-text-faint);
}

.settings-privacy {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.settings-privacy p {
  margin: 4px 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

@media (max-width: 599px) {
  .settings-privacy {
    align-items: flex-start;
    flex-direction: column;
  }

  .settings-index-page {
    padding-bottom: var(--space-5);
  }

  .settings-index-shell {
    padding: var(--space-4) var(--space-3);
  }
}
</style>
