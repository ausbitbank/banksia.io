<template>
  <a href="#main-content" class="skip-link">{{ t('common.skipToContent') }}</a>
  <!-- The document element already carries the interface locale (set by
       applyDocumentLang). Do not tag this wrapper: it also contains
       user-authored posts, and browsers would treat that content as the
       interface language and skip translating it. -->
  <q-layout view="hHh lpR fFf">
    <q-header reveal elevated>
      <q-toolbar class="site-toolbar">
        <q-btn ref="menuButton" class="site-toolbar__menu" flat dense round icon="menu" :aria-label="t('nav.menu')" :title="t('nav.menu')" @click="leftDrawerOpen = !leftDrawerOpen"/>
        <q-toolbar-title class="site-toolbar__brand">
          <router-link to="/" class="site-brand" :aria-label="t('nav.brandHome')">
            <img
              src="/statics/banksia-mark-small.svg"
              class="site-brand__mark"
              alt=""
              width="14"
              height="24"
              aria-hidden="true"
            />
            <span class="site-brand__text gt-xs">Banksia</span>
          </router-link>
        </q-toolbar-title>
        <div class="site-toolbar__actions">
          <q-btn
            class="command-trigger gt-xs"
            flat
            no-caps
            :aria-label="t('nav.searchLabel')"
            aria-keyshortcuts="Control+K Meta+K"
            :title="t('nav.searchLabel')"
            @click="openCommandPalette"
          >
            <q-icon name="search" size="18px" aria-hidden="true" />
            <span class="command-trigger__label">{{ t('nav.searchPlaceholder') }}</span>
            <kbd class="command-trigger__kbd">{{ commandShortcutLabel }}</kbd>
          </q-btn>
          <q-btn class="lt-sm site-toolbar__icon" flat dense round icon="search" :aria-label="t('nav.searchLabel')" :title="t('nav.searchShort')" @click="openCommandPalette" />
          <q-btn class="site-toolbar__icon site-toolbar__cta" flat dense no-caps icon="edit_note" :aria-label="t('nav.writeTitle')" :title="t('nav.writeTitle')" @click="openCompose"><span class="site-toolbar__cta-label gt-xs">{{ t('nav.write') }}</span></q-btn>
          <queue v-if="loggedInUser !== null && queue.length > 0" />
          <q-btn
            v-if="cartCount"
            class="site-toolbar__icon"
            flat
            dense
            no-caps
            :to="{ name: 'cart' }"
            :aria-label="t('nav.cartCount', { count: cartCount })"
            :title="t('nav.cartTitle')"
          >
            <span class="site-toolbar__cart-count">{{ cartCount }}</span>
          </q-btn>
          <notifications v-if="loggedInUser !== null" />
          <user-login />
          <q-btn class="site-toolbar__icon" dense flat round icon="settings" :title="t('nav.settings')" :aria-label="t('nav.settings')" color="grey"><q-popup-proxy v-model="settingsOpen" anchor="bottom right" self="top right" :offset="[0, 8]"><settings @hide="settingsOpen = false" /></q-popup-proxy></q-btn>
        </div>
      </q-toolbar>
    </q-header>
    <q-drawer
      v-model="leftDrawerOpen"
      side="left"
      overlay
      elevated
      class="site-drawer"
      :width="300"
      @show="onDrawerShow"
      @hide="onDrawerHide"
    >
      <div ref="drawerNav" class="site-nav__scroll">
        <q-list class="site-nav" role="navigation" :aria-label="t('nav.siteNavigation')" @click="leftDrawerOpen = false">
          <q-item-label header class="site-nav__brand">
            <a
              href="https://hive.io"
              target="_blank"
              rel="noopener noreferrer"
              :title="t('nav.poweredByHive')"
              :aria-label="t('nav.poweredByHive')"
              class="site-nav__badge"
            >
              <img
                src="/statics/badge_powered-by-hive_dark.svg"
                :alt="t('nav.poweredByHive')"
                class="site-nav__badge-img"
              />
            </a>
          </q-item-label>

          <div class="site-nav__quick">
            <q-item clickable class="site-nav__quick-item" @click="openSearch">
              <q-item-section avatar><q-icon name="manage_search" /></q-item-section>
              <q-item-section>
                <q-item-label>{{ t('nav.searchHive') }}</q-item-label>
                <q-item-label caption>{{ t('nav.searchHiveCaption') }}</q-item-label>
              </q-item-section>
            </q-item>
            <q-item clickable class="site-nav__quick-item" @click="openCommandPalette">
              <q-item-section avatar><q-icon name="bolt" /></q-item-section>
              <q-item-section>
                <q-item-label>{{ t('nav.quickJump') }}</q-item-label>
                <q-item-label caption>{{ t('nav.quickJumpCaption') }}</q-item-label>
              </q-item-section>
              <q-item-section side>
                <kbd class="site-nav__kbd">{{ commandShortcutLabel }}</kbd>
              </q-item-section>
            </q-item>
            <q-item clickable class="site-nav__quick-item" @click="openShortcuts">
              <q-item-section avatar><q-icon name="keyboard" /></q-item-section>
              <q-item-section>
                <q-item-label>{{ t('nav.keyboardShortcuts') }}</q-item-label>
                <q-item-label caption>{{ t('nav.keyboardShortcutsCaption') }}</q-item-label>
              </q-item-section>
              <q-item-section side>
                <kbd class="site-nav__kbd">?</kbd>
              </q-item-section>
            </q-item>
            <q-item v-if="!loggedInUser" clickable to="/start" class="site-nav__quick-item">
              <q-item-section avatar><q-icon name="school" /></q-item-section>
              <q-item-section>
                <q-item-label>{{ t('nav.startHere') }}</q-item-label>
                <q-item-label caption>{{ t('nav.startHereCaption') }}</q-item-label>
              </q-item-section>
            </q-item>
            <q-item v-if="!loggedInUser" clickable to="/join" class="site-nav__quick-item">
              <q-item-section avatar><q-icon name="person_add" /></q-item-section>
              <q-item-section>
                <q-item-label>{{ t('nav.joinHive') }}</q-item-label>
                <q-item-label caption>{{ t('nav.joinHiveCaption') }}</q-item-label>
              </q-item-section>
            </q-item>
          </div>

          <q-item-label header class="site-nav__heading">{{ t('nav.explore') }}</q-item-label>
          <q-item clickable to="/saved">
            <q-item-section avatar><q-icon name="bookmark" aria-hidden="true" /></q-item-section>
            <q-item-section>
              <q-item-label>Saved posts</q-item-label>
              <q-item-label caption>reading list on this device</q-item-label>
            </q-item-section>
          </q-item>
          <q-item
            v-for="link in exploreLinks"
            :key="link.key"
            clickable
            :to="link.to"
            :active="isActiveLink(link)"
          >
            <q-item-section avatar><q-icon :name="link.icon" aria-hidden="true" /></q-item-section>
            <q-item-section>
              <q-item-label>{{ t(link.titleKey) }}</q-item-label>
              <q-item-label caption :title="t(link.captionKey)">{{ t(link.captionKey) }}</q-item-label>
            </q-item-section>
          </q-item>
          <q-item-label header class="site-nav__heading">{{ t('nav.tools') }}</q-item-label>
          <q-item
            v-for="link in toolLinks"
            :key="link.key"
            clickable
            :to="link.to"
            :active="isActiveLink(link)"
          >
            <q-item-section avatar><q-icon :name="link.icon" aria-hidden="true" /></q-item-section>
            <q-item-section>
              <q-item-label>{{ t(link.titleKey) }}</q-item-label>
              <q-item-label caption :title="t(link.captionKey)">{{ t(link.captionKey) }}</q-item-label>
            </q-item-section>
          </q-item>
          <q-item-label header class="site-nav__heading">Studio &amp; security</q-item-label>
          <q-item
            v-for="link in studioLinks"
            :key="link.key"
            clickable
            :to="link.to"
            :active="isActiveLink(link)"
          >
            <q-item-section avatar><q-icon :name="link.icon" aria-hidden="true" /></q-item-section>
            <q-item-section>
              <q-item-label>{{ link.title }}</q-item-label>
              <q-item-label caption>{{ link.caption }}</q-item-label>
            </q-item-section>
          </q-item>
          <q-item v-if="loggedInUser" clickable :to="'/@' + loggedInUser + '/till'" :active="isActiveLink({ to: '/@' + loggedInUser + '/till' })">
            <q-item-section avatar><q-icon name="point_of_sale" aria-hidden="true" /></q-item-section>
            <q-item-section>
              <q-item-label>Till</q-item-label>
              <q-item-label caption>Persistent merchant ledger</q-item-label>
            </q-item-section>
          </q-item>
          <q-item-label header class="site-nav__heading">Developers</q-item-label>
          <q-item
            v-for="link in developerLinks"
            :key="link.key"
            clickable
            :to="link.to"
            :active="isActiveLink(link)"
          >
            <q-item-section avatar><q-icon :name="link.icon" aria-hidden="true" /></q-item-section>
            <q-item-section>
              <q-item-label>{{ link.title }}</q-item-label>
              <q-item-label caption>{{ link.caption }}</q-item-label>
            </q-item-section>
          </q-item>
          <q-item v-if="loggedInUser" clickable :to="'/customise/blog?account=' + loggedInUser">
            <q-item-section avatar><q-icon name="web" aria-hidden="true" /></q-item-section>
            <q-item-section>
              <q-item-label>{{ t('nav.myBlog') }}</q-item-label>
              <q-item-label caption>{{ t('nav.myBlogCaption') }}</q-item-label>
            </q-item-section>
          </q-item>
          <q-item v-if="loggedInUser" clickable to="/orders">
            <q-item-section avatar><q-icon name="history" aria-hidden="true" /></q-item-section>
            <q-item-section>
              <q-item-label>{{ t('nav.orders') }}</q-item-label>
              <q-item-label caption>{{ t('nav.ordersCaption') }}</q-item-label>
            </q-item-section>
          </q-item>
          <q-item-label header class="site-nav__heading">{{ t('nav.communityLinks') }}</q-item-label>
          <EssentialLink
            v-for="link in externalLinks"
            :key="link.title"
            v-bind="link"
          />
          <q-item clickable to="/about">
            <q-item-section avatar><q-icon name="help_outline" aria-hidden="true" /></q-item-section>
            <q-item-section>
              <q-item-label>{{ t('nav.aboutBanksia') }}</q-item-label>
              <q-item-label caption>{{ t('nav.aboutBanksiaCaption') }}</q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
      </div>
      <div class="site-nav__footer">
        <span class="site-nav__footer-line">
          <q-icon name="code" size="15px" aria-hidden="true" /> {{ t('nav.footer.withLove') }}
          <router-link to="/@ausbitbank">ausbitbank</router-link>
        </span>
        <span class="site-nav__footer-tag">{{ t('nav.footer.tagline') }}</span>
      </div>
    </q-drawer>
    <q-page-container id="main-content" data-route-focus tabindex="-1">
      <recovery-mode-banner v-if="loggedInUser !== null" />
      <account-welcome v-if="loggedInUser !== null" />
      <error-boundary :key="$route.path">
        <router-view />
      </error-boundary>
      <footer class="site-footer" :aria-label="t('nav.footerNavigation')">
        <nav class="site-footer__links" :aria-label="t('nav.footerNavigation')">
          <router-link to="/created">{{ t('nav.footer.browse') }}</router-link>
          <router-link to="/communities">{{ t('nav.footer.communities') }}</router-link>
          <router-link to="/blogs">{{ t('nav.footer.blogs') }}</router-link>
          <router-link to="/showcase">Showcase</router-link>
          <router-link to="/import">Import</router-link>
          <router-link to="/blocks">{{ t('nav.footer.blocks') }}</router-link>
          <router-link to="/proposals">{{ t('nav.footer.proposals') }}</router-link>
          <router-link to="/nodes">{{ t('nav.footer.nodes') }}</router-link>
          <router-link to="/join">{{ t('nav.footer.join') }}</router-link>
          <router-link to="/start">{{ t('nav.footer.start') }}</router-link>
          <router-link to="/about">{{ t('nav.footer.about') }}</router-link>
        </nav>
        <div class="site-footer__meta">
          <a href="https://hive.io" target="_blank" rel="noopener noreferrer">{{ t('nav.footer.poweredBy') }}</a>
          <span aria-hidden="true">·</span>
          <a href="https://github.com/ausbitbank/banksia.io" target="_blank" rel="noopener noreferrer">{{ t('nav.footer.source') }}</a>
          <span aria-hidden="true">·</span>
          <a :href="discordUrl" target="_blank" rel="noopener noreferrer">Discord</a>
          <span aria-hidden="true">·</span>
          <router-link to="/privacy">{{ t('nav.footer.privacy') }}</router-link>
          <span aria-hidden="true">·</span>
          <router-link to="/terms">{{ t('nav.footer.terms') }}</router-link>
          <span aria-hidden="true">·</span>
          <build-stamp />
        </div>
      </footer>
    </q-page-container>
    <command-palette ref="commandPalette" />
    <post-peek />
    <perf-panel v-if="showPerfPanel" @close="closePerfPanel" />
    <back-to-top />
    <governance-vote-reminder />
    <keyboard-shortcuts />
  </q-layout>
</template>
<style>
.site-toolbar {
  gap: var(--space-1);
  border-bottom: 1px solid var(--border-subtle);
  background: var(--c-header);
  color: var(--c-text);
  box-shadow: 0 1px 0 var(--c-border-subtle);
}

.site-toolbar__brand {
  display: flex;
  align-items: center;
  align-self: stretch;
  min-width: 0;
  padding: 0 var(--space-3) 0 0;
}

.site-toolbar__menu .q-icon {
  font-size: 22px;
}

.site-brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  max-width: 100%;
  color: var(--q-primary);
  font-size: var(--fs-lg);
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1;
  text-decoration: none;
  white-space: nowrap;
}

.site-brand:hover {
  color: var(--c-link-hover);
  text-decoration: none;
}

.site-brand__mark {
  display: block;
  flex: none;
  width: auto;
  height: 22px;
}

.site-brand__text {
  overflow: hidden;
  text-overflow: ellipsis;
}

.site-toolbar__actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex: none;
  min-width: 0;
}

.site-toolbar__actions .q-btn {
  margin: 0;
}

.site-toolbar__icon {
  min-width: 36px;
  min-height: 36px;
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
}

.site-toolbar__icon:hover {
  background: var(--c-overlay);
  color: var(--c-text-strong);
}

.site-toolbar__cart-count {
  min-width: 1.5rem;
  padding: 0.05rem 0.4rem;
  border-radius: 999px;
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  line-height: 1.4;
  text-align: center;
}

.site-toolbar__cta {
  gap: 0.3rem;
  padding: 0 0.6rem 0 0.4rem;
  border: 1px solid var(--border-subtle);
  background: var(--c-overlay-weak);
  color: var(--c-text);
}

.site-toolbar__cta:hover {
  border-color: color-mix(in srgb, var(--c-primary) 40%, transparent);
  background: color-mix(in srgb, var(--c-primary) 10%, transparent);
}

.site-toolbar__cta-label {
  font-size: var(--fs-xs);
  font-weight: 600;
}

.site-drawer {
  background: var(--c-drawer) !important;
  border-right: 1px solid var(--border-subtle);
}

.site-nav__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.site-nav__brand {
  padding: var(--space-4) var(--space-4) var(--space-2);
  min-height: 0;
}

.site-nav__badge {
  display: inline-flex;
  padding: 0.3rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-overlay-weak);
  text-decoration: none;
}

.site-nav__badge:hover {
  border-color: color-mix(in srgb, var(--c-primary) 40%, transparent);
  text-decoration: none;
}

.site-nav__badge-img {
  display: block;
  height: 28px;
  width: auto;
}

.site-nav__quick {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 var(--space-2) var(--space-2);
}

.site-nav__quick .q-item {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-overlay-weak);
}

.site-nav__quick .q-item:hover {
  border-color: color-mix(in srgb, var(--c-primary) 35%, transparent);
  background: color-mix(in srgb, var(--c-primary) 8%, transparent);
}

.site-nav__quick .q-item__section--avatar .q-icon {
  color: var(--c-link);
}

.site-nav__kbd {
  padding: 0.05rem 0.3rem;
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
  background: var(--c-overlay-weak);
  color: var(--c-text-faint);
  font-family: monospace;
  font-size: var(--fs-2xs);
}

.site-nav__heading {
  padding: var(--space-3) var(--space-4) var(--space-1);
  min-height: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.07em;
  line-height: 1.3;
  text-transform: uppercase;
}

.site-nav {
  padding: 0 var(--space-2) var(--space-3);
}

.site-nav .q-item {
  min-height: 46px;
  padding-top: 6px;
  padding-bottom: 6px;
  border-radius: var(--radius-sm);
  color: var(--c-text-soft);
  transition: background 0.15s ease, color 0.15s ease;
}

.site-nav .q-item:hover {
  background: color-mix(in srgb, var(--c-primary) 8%, transparent);
  color: var(--c-text-strong);
}

.site-nav .q-item.q-router-link--active,
.site-nav .q-item--active {
  background: color-mix(in srgb, var(--c-primary) 10%, transparent);
  box-shadow: inset 2px 0 0 var(--c-link);
  color: var(--c-text-strong);
}

.site-nav .q-item__section--avatar {
  min-width: 40px;
  padding-right: 0.6rem;
}

.site-nav .q-item__section--avatar .q-icon {
  color: var(--c-text-faint);
  font-size: 20px;
}

.site-nav .q-item:hover .q-item__section--avatar .q-icon,
.site-nav .q-item.q-router-link--active .q-item__section--avatar .q-icon {
  color: var(--c-link);
}

.site-nav .q-item__label--caption {
  margin-top: 1px;
  overflow: hidden;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.site-nav__footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  margin-top: auto;
  padding: var(--space-3) var(--space-4) var(--space-4);
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  text-align: center;
}

.site-nav__footer-line {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.site-nav__footer-line .q-icon {
  font-size: 1.05em;
  color: var(--c-text-faint);
}

.site-nav__footer-line .site-nav__heart {
  color: var(--c-negative);
}

.site-nav__footer-line a {
  color: var(--c-link);
  font-weight: 600;
  text-decoration: none;
}

.site-nav__footer-tag {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.command-trigger {
  gap: 0.4rem;
  min-width: 255px;
  max-width: 350px;
  min-height: 36px;
  padding: 0.2rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: var(--c-overlay-weak);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  text-transform: none;
}

.command-trigger:hover {
  border-color: color-mix(in srgb, var(--c-primary) 45%, transparent);
  color: var(--c-text);
}

.command-trigger__label {
  flex: 1;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-trigger__kbd {
  padding: 0.05rem 0.3rem;
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
  background: var(--c-overlay-weak);
  color: var(--c-text-subtle);
  font-family: monospace;
  font-size: var(--fs-2xs);
}

@media (max-width: 599px) {
  .site-brand {
    gap: var(--space-2);
  }

  .site-brand__mark {
    height: 22px;
  }

  .site-toolbar__actions {
    gap: 2px;
  }

  /* Phones need thumb-sized targets: keep the desktop row compact but give
     each toolbar control a >=40px hit area here. */
  .site-toolbar__icon,
  .site-toolbar__menu {
    min-width: 40px;
    min-height: 40px;
  }
}

</style>
<script>
import { defineAsyncComponent } from 'vue'
import EssentialLink from 'components/EssentialLink.vue'
import userLogin from 'components/UserLogin.vue'
import BackToTop from 'components/ui/BackToTop.vue'
import BuildStamp from 'components/ui/BuildStamp.vue'
import CommandPalette from 'components/CommandPalette.vue'
import KeyboardShortcuts from 'components/ui/KeyboardShortcuts.vue'
import ErrorBoundary from 'components/ui/ErrorBoundary.vue'
import { primaryShortcutLabel } from 'src/config/keyboard'
import { BRAND } from 'src/config/brand'
import { useCartStore } from 'src/stores/cart'
import { t } from 'src/i18n'

const Notifications = defineAsyncComponent(() => import('components/Notifications.vue'))
const Queue = defineAsyncComponent(() => import('components/Queue.vue'))
const Settings = defineAsyncComponent(() => import('components/SettingsPanel.vue'))
const PerfPanel = defineAsyncComponent(() => import('components/ui/PerfPanel.vue'))
const PostPeek = defineAsyncComponent(() => import('components/PostPeek.vue'))
const AccountWelcome = defineAsyncComponent(() => import('components/onboarding/AccountWelcome.vue'))
const RecoveryModeBanner = defineAsyncComponent(() => import('components/ui/RecoveryModeBanner.vue'))
const GovernanceVoteReminder = defineAsyncComponent(() => import('components/ui/GovernanceVoteReminder.vue'))

export default {
  name: 'MainLayout',
  components: {
    EssentialLink,
    userLogin,
    Notifications,
    CommandPalette,
    queue: Queue,
    settings: Settings,
    PerfPanel,
    PostPeek,
    AccountWelcome,
    BackToTop,
    BuildStamp,
    ErrorBoundary,
    KeyboardShortcuts,
    RecoveryModeBanner,
    GovernanceVoteReminder
  },
  mounted () {
    window.addEventListener('hive:open-command-palette', this.openCommandPalette)
    window.addEventListener('hive:open-search', this.openSearch)
    window.addEventListener('hive:open-settings', this.openSettings)
    if (this.loggedInUser) this.preloadQueueChunk()
  },
  beforeUnmount () {
    window.removeEventListener('hive:open-command-palette', this.openCommandPalette)
    window.removeEventListener('hive:open-search', this.openSearch)
    window.removeEventListener('hive:open-settings', this.openSettings)
  },
  methods: {
    t (key, params) {
      return t(key, params)
    },
    openCommandPalette () {
      if (this.$route.name === 'search') {
        // The search page has its own full-surface search; Ctrl K focuses it
        // instead of stacking the quick-jump palette on top.
        window.dispatchEvent(new CustomEvent('hive:open-search'))
        return
      }
      this.leftDrawerOpen = false
      // Keep the palette synchronous: it owns the input focus, and deferring
      // the chunk would drop the first keys typed after Ctrl+K.
      this.$refs.commandPalette?.openPalette()
    },
    openCompose () {
      this.leftDrawerOpen = false
      this.$router.push('/compose').catch(() => {})
    },
    openSearch () {
      this.leftDrawerOpen = false
      this.$router.push('/search').catch(() => {})
    },
    openSettings () {
      this.leftDrawerOpen = false
      this.settingsOpen = true
    },
    openShortcuts () {
      this.leftDrawerOpen = false
      // KeyboardShortcuts stays synchronous because it owns the global `?`
      // listener; deferring the chunk would drop an early keypress.
      window.dispatchEvent(new CustomEvent('hive:open-shortcuts'))
    },
    focusFirstDrawerItem () {
      const nav = this.$refs.drawerNav
      if (!nav || typeof nav.querySelector !== 'function') return
      const item = nav.querySelector('.q-item')
      if (item && typeof item.focus === 'function') item.focus({ preventScroll: true })
    },
    onDrawerShow () {
      this.$nextTick(this.focusFirstDrawerItem)
    },
    onDrawerHide () {
      // Opening a link closes the drawer and the route change owns focus from
      // there; never yank it back to the toolbar for that transition.
      if (Date.now() - this.routeClosedAt < 700) return
      this.$nextTick(() => {
        const active = document.activeElement
        // A dialog or page action that opened from the drawer keeps its own
        // focus; only restore the button when focus was in (or left) the nav.
        if (active && active !== document.body && !this.$refs.drawerNav?.contains(active)) return
        const button = this.$refs.menuButton
        const el = button?.$el || button
        if (el && typeof el.focus === 'function') el.focus({ preventScroll: true })
      })
    },
    isActiveLink (link) {
      if (!link.to) return false
      if (link.to === '/') return this.$route.path === '/'
      return this.$route.path === link.to || this.$route.path.startsWith(link.to + '/')
    },
    preloadQueueChunk () {
      // Queue is deferred for startup, but a signed-in user may need it while
      // offline. Warm the chunk on idle so it is available from the shell cache.
      const load = () => { import('components/Queue.vue').catch(() => {}) }
      if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(load, { timeout: 3000 })
      } else {
        window.setTimeout(load, 1500)
      }
    },
    closePerfPanel () {
      const query = { ...this.$route.query }
      delete query.perf
      delete query.debug
      this.$router.replace({ path: this.$route.path, query, hash: this.$route.hash }).catch(() => {})
    }
  },
  computed: {
    commandShortcutLabel () {
      return primaryShortcutLabel('K')
    },
    loggedInUser: {
      get () { return this.$hiveStore.user.username }
    },
    queue: {
      get () { return this.$hiveStore.queue }
    },
    cartCount () {
      return useCartStore().count
    },
    showPerfPanel () {
      return this.$route.query.perf === '1' || this.$route.query.debug === 'perf'
    }
  },
  watch: {
    $route: function () {
      this.routeClosedAt = Date.now()
      this.leftDrawerOpen = false
    },
    loggedInUser (value) {
      if (value) this.preloadQueueChunk()
    }
  },
  data () {
    return {
      leftDrawerOpen: false,
      routeClosedAt: 0,
      settingsOpen: false,
      searchSuggestions: null,
      discordUrl: BRAND.discordUrl,
      exploreLinks: [
        {
          key: 'home',
          titleKey: 'nav.links.home.title',
          captionKey: 'nav.links.home.caption',
          icon: 'home',
          to: '/'
        },
        {
          key: 'front',
          titleKey: 'nav.links.front.title',
          captionKey: 'nav.links.front.caption',
          icon: 'dynamic_feed',
          to: '/front'
        },
        {
          key: 'browse',
          titleKey: 'nav.links.browse.title',
          captionKey: 'nav.links.browse.caption',
          icon: 'explore',
          to: '/created'
        },
        {
          key: 'communities',
          titleKey: 'nav.links.communities.title',
          captionKey: 'nav.links.communities.caption',
          icon: 'forum',
          to: '/communities'
        },
        {
          key: 'blogs',
          titleKey: 'nav.links.blogs.title',
          captionKey: 'nav.links.blogs.caption',
          icon: 'rss_feed',
          to: '/blogs'
        },
        {
          key: 'shorts',
          titleKey: 'nav.links.shorts.title',
          captionKey: 'nav.links.shorts.caption',
          icon: 'bolt',
          to: '/shorts'
        },
        {
          key: 'blocks',
          titleKey: 'nav.links.blocks.title',
          captionKey: 'nav.links.blocks.caption',
          icon: 'view_agenda',
          to: '/blocks'
        },
        {
          key: 'witnesses',
          titleKey: 'nav.links.witnesses.title',
          captionKey: 'nav.links.witnesses.caption',
          icon: 'how_to_vote',
          to: '/witnesses'
        },
        {
          key: 'proposals',
          titleKey: 'nav.links.proposals.title',
          captionKey: 'nav.links.proposals.caption',
          icon: 'account_balance',
          to: '/proposals'
        }
      ],
      toolLinks: [
        {
          key: 'search',
          titleKey: 'nav.links.search.title',
          captionKey: 'nav.links.search.caption',
          icon: 'search',
          to: '/search'
        },
        {
          key: 'write',
          titleKey: 'nav.links.write.title',
          captionKey: 'nav.links.write.caption',
          icon: 'edit_note',
          to: '/compose'
        },
        {
          key: 'accounts',
          titleKey: 'nav.links.accounts.title',
          captionKey: 'nav.links.accounts.caption',
          icon: 'switch_account',
          to: '/accounts'
        },
        {
          key: 'appearance',
          titleKey: 'nav.links.appearance.title',
          captionKey: 'nav.links.appearance.caption',
          icon: 'palette',
          to: '/customise/appearance'
        },
        {
          key: 'themes',
          titleKey: 'nav.links.themes.title',
          captionKey: 'nav.links.themes.caption',
          icon: 'collections',
          to: '/customise/library'
        },
        {
          key: 'lightning',
          titleKey: 'nav.links.lightning.title',
          captionKey: 'nav.links.lightning.caption',
          icon: 'bolt',
          to: '/lightning'
        },
        {
          key: 'swap',
          titleKey: 'nav.links.swap.title',
          captionKey: 'nav.links.swap.caption',
          icon: 'currency_exchange',
          to: '/swap'
        },
        {
          key: 'hbd',
          titleKey: 'nav.links.hbd.title',
          captionKey: 'nav.links.hbd.caption',
          icon: 'attach_money',
          to: '/hbd'
        },
        {
          key: 'market',
          titleKey: 'nav.links.market.title',
          captionKey: 'nav.links.market.caption',
          icon: 'store',
          to: '/market'
        },
        {
          key: 'nodes',
          titleKey: 'nav.links.nodes.title',
          captionKey: 'nav.links.nodes.caption',
          icon: 'dns',
          to: '/nodes'
        },
        {
          key: 'magi',
          titleKey: 'nav.links.magi.title',
          captionKey: 'nav.links.magi.caption',
          icon: 'hub',
          to: '/magi'
        },
        {
          key: 'health',
          titleKey: 'nav.links.health.title',
          captionKey: 'nav.links.health.caption',
          icon: 'monitor_heart',
          to: '/health'
        },
        {
          key: 'wallet',
          titleKey: 'nav.links.wallet.title',
          captionKey: 'nav.links.wallet.caption',
          icon: 'account_balance_wallet',
          to: '/wallet'
        },
        {
          key: 'settings',
          titleKey: 'nav.links.settings.title',
          captionKey: 'nav.links.settings.caption',
          icon: 'settings',
          to: '/settings'
        },
        {
          key: 'create',
          titleKey: 'nav.links.create.title',
          captionKey: 'nav.links.create.caption',
          icon: 'group_add',
          to: '/create'
        }
      ],
      studioLinks: [
        { key: 'guard', title: 'Banksia Guard', caption: 'Local signing firewall', icon: 'shield', to: '/guard' },
        { key: 'passkey-approvals', title: 'Passkey approvals', caption: 'Digest-bound grants', icon: 'key', to: '/security/approvals' },
        { key: 'device-trust', title: 'Device trust', caption: 'Revocable device keys', icon: 'devices', to: '/devices' },
        { key: 'kit', title: 'Banksia Kit', caption: 'Encrypted local capsule', icon: 'inventory_2', to: '/kit' },
        { key: 'draft-rooms', title: 'Draft rooms', caption: 'Encrypted editorial handoff', icon: 'meeting_room', to: '/drafts/rooms' },
        { key: 'media-vault', title: 'Media vault', caption: 'Originals, rights and usages', icon: 'perm_media', to: '/studio/media' },
        { key: 'basis', title: 'Basis', caption: 'Cost basis and realized P&L', icon: 'calculate', to: '/portfolio/ledger' },
        { key: 'treasury', title: 'Treasury Desk', caption: 'Multisig co-signing', icon: 'account_balance_wallet', to: '/treasury' },
        { key: 'payout-studio', title: 'Payout Studio', caption: 'Splits and settlements', icon: 'payments', to: '/payout-studio' },
        { key: 'wire', title: 'Banksia Wire', caption: 'Provenance-linked syndication', icon: 'hub', to: '/wire' },
        { key: 'publishing-assistant', title: 'Publishing Assistant', caption: 'Draft preflight and clips', icon: 'auto_awesome', to: '/assistant' },
        { key: 'margin-notes', title: 'Margin notes', caption: 'Anchored discussions', icon: 'sticky_note_2', to: '/margin-notes' },
        { key: 'recipes', title: 'Banksia Recipes', caption: 'Local rules; never auto-sign', icon: 'rule', to: '/recipes' }
      ],
      developerLinks: [
        { key: 'action-builder', title: 'Action links', caption: 'Build unsigned handoff links', icon: 'link', to: '/developers/actions' },
        { key: 'action-review', title: 'Review action link', caption: 'Explicit queue handoff', icon: 'fact_check', to: '/actions/review' },
        { key: 'embed-builder', title: 'Embeds', caption: 'Read-only cards and oEmbed', icon: 'code', to: '/developers/embed' },
        { key: 'query-studio', title: 'Query Studio', caption: 'Read-only chain queries', icon: 'manage_search', to: '/developers/query' }
      ],
      externalLinks: [
        {
          title: 'Developer Docs',
          caption: 'developers.hive.io',
          icon: 'code',
          link: 'https://developers.hive.io'
        },
        {
          title: 'Hive Source',
          caption: 'gitlab.syncad.com/hive',
          icon: 'code',
          link: 'https://gitlab.syncad.com/hive/'
        },
        {
          title: 'Site Source',
          caption: 'github.com/ausbitbank/banksia.io',
          icon: 'code',
          link: 'https://github.com/ausbitbank/banksia.io'
        },
        {
          title: 'Banksia Discord',
          caption: 'discord.gg/wBVFKaGEuk',
          icon: 'img:/statics/discord.svg',
          link: 'https://discord.gg/wBVFKaGEuk'
        },
        {
          title: 'Hive Discord',
          caption: 'myhive.li/discord',
          icon: 'chat',
          link: 'https://myhive.li/discord'
        },
        {
          title: 'Hive Telegram',
          caption: 't.me/hiveblockchain',
          icon: 'chat',
          link: 'https://t.me/hiveblockchain'
        },
        {
          title: 'OpenHive.chat',
          caption: 'openhive.chat',
          icon: 'chat',
          link: 'https://openhive.chat'
        },
        {
          title: 'Browse with peakD',
          caption: 'peakD.com',
          icon: 'web',
          link: 'https://peakd.com/@ausbitbank'
        },
        {
          title: 'Browse with Hive.blog',
          caption: 'Hive.blog/@ausbitbank',
          icon: 'web_asset',
          link: 'https://hive.blog/@ausbitbank'
        },
        {
          title: 'Trade HIVE on Binance',
          caption: 'Binance.com affiliate link',
          icon: 'monetization_on',
          link: 'https://www.binance.com/en/register?ref=WOL9Y5F6'
        },
        {
          title: 'Buy gift cards & pay bills with Bitrefill',
          caption: 'Bitrefill.com affiliate link',
          icon: 'monetization_on',
          link: 'https://www.bitrefill.com/invite/cs7elmlq'
        },
        {
          title: 'Anonymous Servers for Crypto',
          caption: 'Privex.io affiliate link',
          icon: 'monetization_on',
          link: 'https://www.privex.io/?r=ausbitbank'
        }
      ]
    }
  }
}
</script>
