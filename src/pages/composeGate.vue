<template>
  <component :is="page" v-if="page" ref="page" />
  <q-page v-else class="compose-page">
    <header class="compose-header">
      <div class="compose-header__intro">
        <div class="home-eyebrow">Creator workflow</div>
        <h1 class="page-title">Write a post</h1>
        <p class="page-intro">Draft locally, preview the rendered post, then queue it for signing with your posting key.</p>
        <button v-if="failed" type="button" @click="load">Try again</button>
      </div>
    </header>
  </q-page>
</template>

<script>
// The composer module is a long main-thread task. Keep the heading up until
// the module has actually loaded, and forward the unsaved-draft guard. Vue
// Router only calls beforeRouteLeave on the route component, which is this gate.
export default {
  data () {
    return { page: null, failed: false, timer: 0, gone: false }
  },
  mounted () {
    // Start the chunk immediately; the 7s timer is only a retry if the import
    // is still pending. Waiting before the first import left the fallback
    // heading up for seven seconds on a cold route.
    this.load()
    this.timer = setTimeout(() => {
      if (!this.page && !this.failed) this.load()
    }, 7000)
  },
  beforeUnmount () {
    this.gone = true
    clearTimeout(this.timer)
  },
  beforeRouteLeave (to, from, next) {
    const child = this.$refs.page
    const guard = child && child.$options.beforeRouteLeave
    if (typeof guard === 'function') guard.call(child, to, from, next)
    else next()
  },
  methods: {
    load () {
      if (this.page) return
      this.failed = false
      import('./compose.vue').then(module => {
        if (this.gone) return
        this.page = module.default
      }).catch(() => {
        if (!this.gone) this.failed = true
      })
    }
  }
}
</script>
