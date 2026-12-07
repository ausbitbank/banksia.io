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
import { clearLcpShell } from 'src/utils/lcpShell'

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
    // Let the first Vue paint land, then drop the pre-hydration LCP image and
    // title so they cannot sit above transparent route content.
    const clearShell = () => clearLcpShell()
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(clearShell))
    } else {
      setTimeout(clearShell, 0)
    }
  }
}
</script>
