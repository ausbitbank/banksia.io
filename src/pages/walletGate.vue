<template>
  <component :is="page" v-if="page" />
  <q-page v-else class="wallet-page">
    <h1 class="sr-only">{{ $t('walletGate.title', { username }) }}</h1>
    <route-loading-preview
      :label="$t('walletGate.loading')"
      :error-label="$t('walletGate.loadError')"
      @retry="load"
    >
      <wallet-loading-skeleton :standalone="false" />
    </route-loading-preview>
  </q-page>
</template>

<script>
import RouteLoadingPreview from 'components/ui/RouteLoadingPreview.vue'
import WalletLoadingSkeleton from 'components/wallet/WalletLoadingSkeleton.vue'
import { routeGateMixin } from 'src/utils/routeGate'

export default {
  name: 'WalletGate',
  components: { RouteLoadingPreview, WalletLoadingSkeleton },
  mixins: [routeGateMixin(() => import('./wallet.vue'))],
  computed: {
    username () {
      return this.$route.params.username || ''
    }
  }
}
</script>

<style scoped>
.wallet-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}
</style>
