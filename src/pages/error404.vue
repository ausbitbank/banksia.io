<template>
  <main class="not-found-page">
    <div class="not-found-card">
      <div class="not-found-eyebrow">{{ $t('error404.eyebrow') }}</div>
      <h1 class="not-found-title">{{ $t('error404.title') }}</h1>
      <p class="not-found-intro">{{ $t('error404.intro') }}</p>

      <form class="not-found-search" @submit.prevent="search">
        <q-input
          v-model="query"
          dense
          outlined
          :label="$t('error404.searchLabel')"
          :aria-label="$t('error404.searchLabel')"
          class="not-found-search__input"
        />
        <q-btn type="submit" no-caps unelevated color="primary" icon="search" :label="$t('common.search')" class="not-found-search__submit" />
      </form>
      <p v-if="searchHint" class="not-found-hint" role="status">{{ searchHint }}</p>
      <p class="not-found-examples">
        {{ $t('error404.examplesLead') }} <code>@ausbitbank</code>, <code>#hive</code>, <code>111744678</code>
        {{ $t('error404.examplesOr') }} <code>proposal 392</code>.
      </p>

      <nav class="not-found-links" :aria-label="$t('error404.quickLinksAria')">
        <router-link to="/">{{ $t('common.home') }}</router-link>
        <router-link to="/start">{{ $t('nav.startHere') }}</router-link>
        <router-link to="/created">{{ $t('home.links.browse') }}</router-link>
        <router-link to="/communities">{{ $t('nav.links.communities.title') }}</router-link>
        <router-link to="/blocks">{{ $t('home.links.blocks') }}</router-link>
        <router-link to="/witnesses">{{ $t('home.links.witnesses') }}</router-link>
        <router-link to="/proposals">{{ $t('home.links.proposals') }}</router-link>
        <router-link to="/markets">{{ $t('home.links.markets') }}</router-link>
        <router-link to="/health">{{ $t('shortcuts.go.health') }}</router-link>
        <router-link to="/join">{{ $t('nav.joinHive') }}</router-link>
        <router-link to="/about">{{ $t('nav.footer.about') }}</router-link>
      </nav>
    </div>
  </main>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { parseSearchRoute } from 'src/services/search/search'
import { t } from 'src/i18n'

export default {
  name: 'Error404',
  data () {
    return {
      query: '',
      searchHint: ''
    }
  },
  mounted () {
    setPageMeta({
      title: t('error404.metaTitle'),
      description: t('error404.metaDescription'),
      noindex: true
    })
  },
  methods: {
    search () {
      const query = String(this.query || '').trim()
      if (!query) return
      const result = parseSearchRoute(query)
      if (result) {
        this.searchHint = ''
        this.$router.push(result.path).catch(() => {})
        return
      }
      this.searchHint = ''
      this.$router.push({ name: 'search', query: { q: query } }).catch(() => {})
    }
  }
}
</script>

<style scoped>
.not-found-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: var(--space-5) var(--space-4);
  background: var(--c-bg);
}

.not-found-card {
  width: 100%;
  max-width: 620px;
  padding: var(--space-6);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  text-align: center;
}

.not-found-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.not-found-title {
  margin: 0.3rem 0 0.45rem;
  font-size: clamp(1.6rem, 4vw, 2.15rem);
  font-weight: 600;
  line-height: 1.15;
}

.not-found-intro {
  margin: 0 auto 1rem;
  max-width: 52ch;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.not-found-search {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.not-found-search__input {
  flex: 1;
  min-width: 0;
}

.not-found-search__submit {
  color: var(--c-on-primary);
}

.not-found-hint {
  margin: 0.45rem 0 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.not-found-examples {
  margin: 0.5rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.not-found-examples code {
  color: var(--c-text-muted);
}

.not-found-links {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem 1rem;
  flex-wrap: wrap;
  margin-top: 1.1rem;
  font-size: var(--fs-xs);
  font-weight: 600;
}

.not-found-links a {
  color: var(--c-link);
  text-decoration: none;
}

.not-found-links a:hover {
  text-decoration: underline;
}

@media (max-width: 599px) {
  .not-found-card {
    padding: var(--space-4);
  }

  .not-found-search {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
