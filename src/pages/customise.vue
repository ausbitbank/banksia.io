<template>
  <div class="customise-surface">
    <div class="customise-tabs-wrap">
      <div class="customise-tabs-inner">
        <q-tabs
          dense
          no-caps
          active-color="primary"
          indicator-color="primary"
          align="left"
          class="customise-tabs"
          aria-label="Customisation sections"
        >
          <q-route-tab name="appearance" label="Site appearance" icon="palette" to="/customise/appearance" />
          <q-route-tab name="profile" label="Profile skin" icon="brush" to="/customise/profile" />
          <q-route-tab name="blog" label="Blog look and settings" icon="web" to="/customise/blog" />
          <q-route-tab name="library" label="Design library" icon="collections" to="/customise/library" />
        </q-tabs>
        <p class="customise-tabs-hint">
          <span><strong>Site</strong> is this device.</span>
          <span><strong>Profile</strong> and <strong>blog</strong> are public designs.</span>
        </p>
      </div>
    </div>
    <router-view v-slot="{ Component }">
      <keep-alive>
        <component :is="Component" />
      </keep-alive>
    </router-view>
  </div>
</template>

<style scoped>
.customise-surface {
  min-width: 0;
}

.customise-tabs-wrap {
  border-bottom: 1px solid var(--c-border-subtle);
  background: color-mix(in srgb, var(--c-bg) 94%, transparent);
}

.customise-tabs-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  width: min(1180px, 100%);
  margin: 0 auto;
  padding: 0 var(--space-4);
  flex-wrap: wrap;
}

.customise-tabs {
  min-width: 0;
}

.customise-tabs-hint {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  flex-wrap: wrap;
}

.customise-tabs-hint strong {
  color: var(--c-text-muted);
  font-weight: 650;
}

@media (max-width: 720px) {
  .customise-tabs-inner {
    align-items: stretch;
    flex-direction: column;
    gap: 0.15rem;
    padding-bottom: 0.35rem;
  }

  .customise-tabs-hint {
    padding: 0 0.25rem 0.25rem;
  }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'

const PAGES = {
  '/customise/appearance': {
    title: 'Site appearance — banksia.io',
    description: 'Choose a site theme for this device, follow your system appearance, and control profile skins, motion and contrast on banksia.io.'
  },
  '/customise/profile': {
    title: 'Skin Studio — design your Hive profile skin',
    description: 'Design a palette, backdrop, avatar frame, profile shelf and the matching blog skin, with profile and blog previews, then publish with posting authority.'
  },
  '/customise/blog': {
    title: 'Blog look and settings — banksia.io',
    description: 'Design and manage the public reading page at yourname.banksia.io, with a live preview before saving.',
    noindex: true
  },
  '/customise/library': {
    title: 'Design library — site themes, profile skins and blog looks',
    description: 'Site themes for this device, profile skins published by Hive accounts, and reading themes for account blogs.'
  }
}

export default {
  name: 'CustomisePage',
  watch: {
    '$route.path' () {
      this.applyMeta()
    }
  },
  mounted () {
    this.applyMeta()
  },
  methods: {
    applyMeta () {
      const path = String(this.$route?.path || '/customise').replace(/\/$/, '')
      const page = PAGES[path] || PAGES['/customise/appearance']
      setPageMeta({
        title: page.title,
        description: page.description,
        url: PAGES[path] ? path : '/customise',
        noindex: Boolean(page.noindex)
      })
    }
  }
}
</script>
