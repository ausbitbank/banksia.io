<template>
  <component :is="page" v-if="page" />
  <q-page v-else class="market-page">
    <div class="market-shell">
      <market-page-header />
      <route-loading-preview
        label="Loading the Hive exchange…"
        error-label="We couldn't load the Hive exchange. Check your connection and try again."
        @retry="load"
      >
        <div class="market-gate__skeleton" aria-hidden="true">
          <q-skeleton type="rect" height="94px" />
          <div class="market-gate__grid">
            <q-skeleton type="rect" height="390px" />
            <q-skeleton type="rect" height="390px" />
          </div>
          <q-skeleton type="rect" height="260px" />
        </div>
      </route-loading-preview>
    </div>
  </q-page>
</template>

<script>
import MarketPageHeader from 'components/MarketPageHeader.vue'
import RouteLoadingPreview from 'components/ui/RouteLoadingPreview.vue'
import { routeGateMixin } from 'src/utils/routeGate'

export default {
  name: 'MarketGate',
  components: { MarketPageHeader, RouteLoadingPreview },
  mixins: [routeGateMixin(() => import('./market.vue'))]
}
</script>

<style scoped>
.market-gate__skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-height: 70vh;
}

.market-gate__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
}

@media (max-width: 899px) {
  .market-gate__grid {
    grid-template-columns: 1fr;
  }
}
</style>
