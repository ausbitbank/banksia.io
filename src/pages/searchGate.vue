<template>
  <component :is="page" v-if="page" />
  <q-page v-else>
    <h1 class="page-title">Search</h1>
    <p class="page-intro">Posts, accounts, tags, communities and blocks on Hive.</p>
    <button v-if="failed" type="button" @click="load">Try again</button>
  </q-page>
</template>

<script>
export default {
  data () {
    return { page: null, failed: false, timer: 0, gone: false }
  },
  mounted () {
    this.timer = setTimeout(() => this.load(), 7000)
  },
  beforeUnmount () {
    this.gone = true
    clearTimeout(this.timer)
  },
  methods: {
    load () {
      this.failed = false
      import('./search.vue').then(module => {
        if (this.gone) return
        this.page = module.default
      }).catch(() => {
        if (!this.gone) this.failed = true
      })
    }
  }
}
</script>
