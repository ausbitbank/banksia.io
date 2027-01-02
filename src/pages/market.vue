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
import { t } from 'src/i18n'

export default {
  name: 'InternalMarketPage',
  components: { internalMarket, MarketPageHeader },
  mounted () {
    setPageMeta({
      title: t('market.metaTitle'),
      description: t('market.metaDescription'),
      url: '/market'
    })
  }
}
</script>
