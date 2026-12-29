// Shared loader for lazy route gates. The import starts immediately on mount;
// if it rejects, the gate exposes a retry that starts a fresh request.
export function routeGateMixin (importPage) {
  return {
    data () {
      return { page: null, failed: false, gone: false, request: 0 }
    },
    mounted () {
      this.load()
    },
    beforeUnmount () {
      this.gone = true
    },
    methods: {
      load () {
        if (this.page) return
        this.failed = false
        const request = ++this.request
        importPage().then(module => {
          if (this.gone || request !== this.request) return
          this.page = module.default || module
        }).catch(() => {
          if (!this.gone && request === this.request) this.failed = true
        })
      }
    }
  }
}
