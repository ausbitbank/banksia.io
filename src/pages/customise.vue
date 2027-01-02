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
          :aria-label="$t('customise.sectionsAria')"
        >
          <q-route-tab name="appearance" :label="$t('customise.tabAppearance')" icon="palette" to="/customise/appearance" />
          <q-route-tab name="profile" :label="$t('customise.tabProfile')" icon="brush" to="/customise/profile" />
          <q-route-tab name="blog" :label="$t('customise.tabBlog')" icon="web" to="/customise/blog" />
          <q-route-tab name="library" :label="$t('customise.tabLibrary')" icon="collections" to="/customise/library" />
        </q-tabs>
        <p class="customise-tabs-hint">
          <span><strong>{{ $t('customise.hintSiteTerm') }}</strong> {{ $t('customise.hintSiteText') }}</span>
          <span><strong>{{ $t('customise.hintProfileTerm') }}</strong> {{ $t('customise.hintAnd') }} <strong>{{ $t('customise.hintBlogTerm') }}</strong> {{ $t('customise.hintPublicText') }}</span>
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
    titleKey: 'customise.metaAppearanceTitle',
    descriptionKey: 'customise.metaAppearanceDescription'
  },
  '/customise/profile': {
    titleKey: 'customise.metaProfileTitle',
    descriptionKey: 'customise.metaProfileDescription'
  },
  '/customise/blog': {
    titleKey: 'customise.metaBlogTitle',
    descriptionKey: 'customise.metaBlogDescription',
    noindex: true
  },
  '/customise/library': {
    titleKey: 'customise.metaLibraryTitle',
    descriptionKey: 'customise.metaLibraryDescription'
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
        title: this.$t(page.titleKey),
        description: this.$t(page.descriptionKey),
        url: PAGES[path] ? path : '/customise',
        noindex: Boolean(page.noindex)
      })
    }
  }
}
</script>
