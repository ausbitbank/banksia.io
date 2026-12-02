// Warn before a page unload throws away freshly generated private keys.
//
// Key-generation pages keep the only copy in component state. A refresh,
// closed tab or typed URL would lose it permanently, so the browser asks for
// confirmation until the owner marks the backup as saved.
export default {
  methods: {
    guardUnsavedKeys (event) {
      if (!this.keys || this.confirmedSaved) return undefined
      event.preventDefault()
      event.returnValue = ''
      return ''
    }
  },
  mounted () {
    if (typeof window !== 'undefined') window.addEventListener('beforeunload', this.guardUnsavedKeys)
  },
  beforeUnmount () {
    if (typeof window !== 'undefined') window.removeEventListener('beforeunload', this.guardUnsavedKeys)
  }
}
