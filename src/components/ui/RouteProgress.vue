<template>
  <div
    v-if="visible"
    class="route-progress"
    role="progressbar"
    :aria-label="$t('routeProgress.aria')"
    :aria-valuetext="$t('routeProgress.aria')"
  >
    <div class="route-progress__bar" aria-hidden="true"></div>
  </div>
</template>

<script>
export default {
  name: 'RouteProgress',
  data () {
    return {
      visible: false,
      timer: 0,
      removeBefore: null,
      removeAfter: null,
      removeError: null
    }
  },
  mounted () {
    const router = this.$router
    if (!router || typeof router.beforeEach !== 'function') return
    this.removeBefore = router.beforeEach((to, from, next) => {
      if (to.path !== from.path) {
        clearTimeout(this.timer)
        // Only show the bar on navigations that take long enough to notice.
        this.timer = setTimeout(() => {
          this.visible = true
        }, 120)
      }
      next()
    })
    if (typeof router.afterEach === 'function') {
      this.removeAfter = router.afterEach(() => this.finish())
    }
    if (typeof router.onError === 'function') {
      this.removeError = router.onError(() => this.finish())
    }
  },
  beforeUnmount () {
    this.finish()
    if (this.removeBefore) this.removeBefore()
    if (this.removeAfter) this.removeAfter()
    if (this.removeError) this.removeError()
  },
  methods: {
    finish () {
      clearTimeout(this.timer)
      this.visible = false
    }
  }
}
</script>

<style scoped>
.route-progress {
  position: fixed;
  top: 0;
  right: 0;
  left: 0;
  z-index: 3000;
  height: 3px;
  overflow: hidden;
  pointer-events: none;
  background: color-mix(in srgb, var(--q-primary, var(--c-focus)) 16%, transparent);
}

.route-progress__bar {
  width: 40%;
  height: 100%;
  background: var(--q-primary, var(--c-focus));
  animation: route-progress 1.1s ease-in-out infinite;
}

@keyframes route-progress {
  0% {
    transform: translateX(-100%);
  }

  100% {
    transform: translateX(300%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .route-progress__bar {
    width: 100%;
    animation: none;
    opacity: 0.75;
  }
}
</style>
