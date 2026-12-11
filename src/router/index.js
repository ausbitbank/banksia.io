import { defineRouter } from '#q-app'
import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'
import routes from './routes'
import blogRoutes from './blogRoutes'
import { resolveAppBlogHost } from 'src/services/blog/blogHost'
import { trackRoute } from 'src/services/usageAnalytics'
import { preferredScrollBehavior } from 'src/utils/scroll'

export default defineRouter(function () {
  const createHistory = import.meta.env.QUASAR_VUE_ROUTER_MODE === 'hash'
    ? createWebHashHistory
    : createWebHistory

  // A blog host gets a small, separate route table. The host is fixed for the
  // lifetime of the page, so selecting once at router creation is enough.
  const host = typeof window !== 'undefined' ? window.location.hostname : ''
  const hostInfo = resolveAppBlogHost(host)
  const activeRoutes = hostInfo.mode === 'blog' ? blogRoutes : routes
  const blogAccount = hostInfo.mode === 'blog' ? hostInfo.account : ''

  const router = createRouter({
    scrollBehavior (to, from, savedPosition) {
      if (to.hash) return { el: to.hash, top: 84, behavior: preferredScrollBehavior() }
      // A query-only change (for example opening the quick-look peek) must
      // leave the feed exactly where it was.
      if (to.path === from.path) return false
      if (savedPosition) {
        // Browse feeds restore their loaded pages synchronously, but let Vue
        // commit the restored cards before the browser measures the document.
        return new Promise(resolve => {
          if (typeof requestAnimationFrame !== 'function') {
            resolve(savedPosition)
            return
          }
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(savedPosition)))
        })
      }
      return { left: 0, top: 0 }
    },
    routes: activeRoutes,
    history: createHistory(import.meta.env.QUASAR_VUE_ROUTER_BASE)
  })

  router.afterEach(to => {
    trackRoute(to, { blogAccount })
  })

  return router
})
