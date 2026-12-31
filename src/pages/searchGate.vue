<template>
  <component :is="page" v-if="page" />
  <q-page v-else class="search-page">
    <header class="search-head">
      <div class="search-head__text">
        <div class="home-eyebrow">Search</div>
        <h1 class="page-title">Search Hive</h1>
        <p class="page-intro">Accounts, posts, tags, communities, blocks, transactions, proposals and witnesses in one place.</p>
      </div>
    </header>
    <route-loading-preview
      label="Loading search…"
      error-label="We couldn't load search. Check your connection and try again."
      @retry="load"
    >
      <div class="search-gate__skeleton" aria-hidden="true">
        <q-skeleton type="rect" height="56px" />
        <div class="search-gate__tabs">
          <q-skeleton v-for="i in 6" :key="i" type="rect" width="78px" height="32px" />
        </div>
        <div class="search-gate__grid">
          <q-skeleton type="rect" height="360px" />
          <q-skeleton type="rect" height="360px" />
        </div>
      </div>
    </route-loading-preview>
  </q-page>
</template>

<script>
import RouteLoadingPreview from 'components/ui/RouteLoadingPreview.vue'
import { routeGateMixin } from 'src/utils/routeGate'

export default {
  name: 'SearchGate',
  components: { RouteLoadingPreview },
  mixins: [routeGateMixin(() => import('./search.vue'))]
}
</script>

<style scoped>
.search-page {
  width: min(1240px, 100%);
  margin: 0 auto;
  padding: var(--space-4) var(--space-3) var(--space-6);
}

.search-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.search-head__text .page-intro {
  margin: var(--space-2) 0 0;
}

.search-gate__skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-4);
  min-height: 76vh;
}

.search-gate__tabs {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.search-gate__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 330px;
  gap: var(--space-4);
}

@media (max-width: 1023px) {
  .search-gate__grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 599px) {
  .search-page {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }
}
</style>
