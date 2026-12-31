<template>
  <q-page class="settings-index-page">
    <div class="settings-index-shell">
      <page-header
        eyebrow="Settings"
        title="Your settings"
        intro="Preferences are saved in this browser. Account actions are approved by the signing method you chose, and Banksia never stores your keys on a server."
      />

      <div class="settings-quick" role="note">
        <q-icon name="tips_and_updates" size="20px" aria-hidden="true" />
        <div>
          <strong>Just need a theme or language?</strong>
          <p>Open the gear icon in the top bar for quick preferences without leaving the page.</p>
        </div>
      </div>

      <h2 class="settings-index-h2 settings-index-h2--first">Preferences</h2>
      <section class="settings-index-panel" aria-label="Quick preferences">
        <settings inline />
      </section>

      <section aria-labelledby="settings-index-look">
        <h2 id="settings-index-look" class="settings-index-h2">Design and customisation</h2>
        <div class="settings-index-grid">
          <router-link class="settings-tile" to="/customise">
            <q-icon name="tune" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">Customise</h3>
              <p class="settings-tile__copy">One place for your site theme, profile skin and blog look.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/customise/appearance">
            <q-icon name="palette" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">Site appearance</h3>
              <p class="settings-tile__copy">Theme, interface language and reading comfort for this device.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/customise/library">
            <q-icon name="collections" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">Design library</h3>
              <p class="settings-tile__copy">Site themes, profile skins and blog looks with previews.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/customise/profile">
            <q-icon name="brush" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">Profile skin</h3>
              <p class="settings-tile__copy">Create the public design for your profile and posts.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
        </div>
      </section>

      <section aria-labelledby="settings-index-account">
        <h2 id="settings-index-account" class="settings-index-h2">Your account</h2>
        <div class="settings-index-grid">
          <router-link class="settings-tile" to="/customise/blog">
            <q-icon name="web" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">Blog look and settings</h3>
              <p class="settings-tile__copy">Design the blog look, then manage its content, shop, memberships and domain.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/accounts">
            <q-icon name="switch_account" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">Accounts on this device</h3>
              <p class="settings-tile__copy">Switch accounts and manage saved sign-ins.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/recovery">
            <q-icon name="health_and_safety" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">Account recovery</h3>
              <p class="settings-tile__copy">Check your recovery setup and trusted contacts.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/guard">
            <q-icon name="shield" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">Banksia Guard</h3>
              <p class="settings-tile__copy">Set signing limits, allowlists, quiet hours and panic lock for this browser.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
        </div>
      </section>

      <section aria-labelledby="settings-index-feed">
        <h2 id="settings-index-feed" class="settings-index-h2">Reading and feeds</h2>
        <div class="settings-index-grid">
          <router-link class="settings-tile" to="/settings/moderation">
            <q-icon name="shield" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">Moderation</h3>
              <p class="settings-tile__copy">Choose what you see, tag filters and local overrides.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/settings/relay-provider">
            <q-icon name="hub" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">Relay provider</h3>
              <p class="settings-tile__copy">Publish or update a managed relay listing.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/relays/operator">
            <q-icon name="monitor_heart" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">Relay operator console</h3>
              <p class="settings-tile__copy">Health, capacity, served blogs and payments for a relay you run.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
          <router-link class="settings-tile" to="/start">
            <q-icon name="school" size="22px" class="settings-tile__icon" aria-hidden="true" />
            <div>
              <h3 class="settings-tile__title">New to Hive?</h3>
              <p class="settings-tile__copy">The plain-English guide to accounts, keys and safety.</p>
            </div>
            <q-icon name="arrow_forward" size="18px" class="settings-tile__arrow" aria-hidden="true" />
          </router-link>
        </div>
      </section>

      <section aria-labelledby="settings-index-privacy">
        <h2 id="settings-index-privacy" class="settings-index-h2">Privacy</h2>
        <div class="settings-index-panel settings-privacy">
          <div>
            <strong>Usage analytics</strong>
            <p>
              First-party only: no cookies, no third-party trackers and no
              account identity. <router-link to="/privacy">Privacy</router-link>.
            </p>
          </div>
          <q-toggle
            :model-value="analyticsOn"
            label="Allow analytics"
            @update:model-value="setAnalytics"
          />
        </div>
      </section>
    </div>
  </q-page>
</template>

<script>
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
      title: 'Settings — banksia.io',
      description: 'Appearance, language, blog settings, moderation, account recovery and saved accounts for Banksia, a Hive explorer, wallet and publishing tool.',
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
