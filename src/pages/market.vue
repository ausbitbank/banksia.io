<template>
  <q-page class="market-page">
    <div class="market-shell">
      <header class="market-head">
        <div class="market-head__text">
          <div class="market-eyebrow">
            <span class="home-live-dot is-live" aria-hidden="true"></span>
            Hive exchange
          </div>
          <h1 class="market-head__title">Buy or sell HIVE</h1>
          <p class="market-intro">
            Trade HIVE and HBD directly on the Hive blockchain with no fees. Get a fill
            now from the order book, name your price and wait, or build a ladder and
            quote both sides.
          </p>
        </div>
        <div class="market-actions">
          <q-btn no-caps outline color="primary" icon="currency_exchange" label="Cross-chain swap" to="/swap" />
          <q-btn no-caps outline color="primary" icon="show_chart" label="Price charts" to="/markets" />
          <q-btn no-caps outline color="primary" icon="attach_money" label="HBD tools" to="/markets#hbd-tools" />
        </div>
      </header>

      <internal-market :trade-enabled="true" />
    </div>
  </q-page>
</template>

<script>
import internalMarket from 'components/InternalMarket.vue'
import { setPageMeta } from 'src/utils/pageMeta'

export default {
  name: 'InternalMarketPage',
  components: { internalMarket },
  mounted () {
    setPageMeta({
      title: 'Buy or sell HIVE and HBD — Hive exchange',
      description: 'Trade HIVE and HBD on the Hive exchange with instant order-book fills, price recommendations, limit orders, ladders and two-sided quotes. No trading fees, no deposit step.',
      url: '/market'
    })
  }
}
</script>
