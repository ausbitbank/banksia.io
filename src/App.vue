<template>
  <div id="app-root">
    <div id="route-announcer" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></div>
    <route-progress />
    <router-view />
    <analytics-consent />
  </div>
</template>

<script>
import AnalyticsConsent from 'components/AnalyticsConsent.vue'
import RouteProgress from 'components/ui/RouteProgress.vue'
import { installAnalyticsFlush } from 'src/services/usageAnalytics'
import { clearLcpShell } from 'src/utils/lcpShell'

export default {
  name: 'App',
  components: { AnalyticsConsent, RouteProgress },
  mounted () {
    installAnalyticsFlush()
    // Quasar initialises its Dark plugin during app creation and can apply the
    // static `dark: true` config after the theme boot. Re-apply once the app is
    // mounted so the saved light theme wins and Quasar components get the
    // correct body--light class.
    this.$appearance?.apply(this.$q)
    // Wait for the initial route (including its lazy gate) to resolve, then let
    // two paints land before dropping the pre-hydration LCP image. Clearing
    // earlier removes the image before the route preview is on screen.
    const clearShell = () => clearLcpShell()
    const paint = () => new Promise(resolve => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      } else {
        setTimeout(resolve, 0)
      }
    })
    const ready = this.$router && typeof this.$router.isReady === 'function'
      ? this.$router.isReady()
      : Promise.resolve()
    ready.catch(() => {}).then(paint).then(clearShell)
  }
}
</script>
