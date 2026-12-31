<template>
  <q-page class="market-page">
    <div class="market-shell">
      <market-page-header />

      <internal-market :trade-enabled="true" />
    </div>
  </q-page>
</template>

<script>
import internalMarket from 'components/InternalMarket.vue'
import MarketPageHeader from 'components/MarketPageHeader.vue'
import { setPageMeta } from 'src/utils/pageMeta'

export default {
  name: 'InternalMarketPage',
  components: { internalMarket, MarketPageHeader },
  mounted () {
    setPageMeta({
      title: 'Buy or sell HIVE and HBD — Hive exchange',
      description: 'Trade HIVE and HBD on the Hive exchange with instant order-book fills, price recommendations, limit orders, ladders and two-sided quotes. No trading fees, no deposit step.',
      url: '/market'
    })
  }
}
</script>
