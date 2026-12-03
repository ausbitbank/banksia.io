<template>
  <div id="app-root">
    <div id="route-announcer" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></div>
    <router-view />
    <update-banner />
    <analytics-consent />
  </div>
</template>

<script>
import UpdateBanner from 'components/ui/UpdateBanner.vue'
import AnalyticsConsent from 'components/AnalyticsConsent.vue'
import { installAnalyticsFlush } from 'src/services/usageAnalytics'

export default {
  name: 'App',
  components: { UpdateBanner, AnalyticsConsent },
  mounted () {
    installAnalyticsFlush()
    // Quasar initialises its Dark plugin during app creation and can apply the
    // static `dark: true` config after the theme boot. Re-apply once the app is
    // mounted so the saved light theme wins and Quasar components get the
    // correct body--light class.
    this.$appearance?.apply(this.$q)
  }
}
</script>
