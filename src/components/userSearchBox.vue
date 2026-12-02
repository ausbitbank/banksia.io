<template>
  <q-select clearable new-value-mode="add-unique" filled use-input hide-selected fill-input input-debounce="100" v-model="input" :label="label" :options="usernameSuggestions" @filter="filterFn" @filter-abort="abortFilterFn" style="max-width: 200px;" @update:model-value="onUpdate" @input-value="onInputValue" />
</template>
<script>
import badActorList from 'src/data/badActors.json'
export default {
  name: 'userSearchBox',
  emits: ['selectUsername'],
  data () {
    return {
      input: this.username,
      usernameSuggestions: [],
      filterToken: 0,
      badActors: badActorList
    }
  },
  props: {
    username: { type: String, default: '' },
    label: { type: String, default: '' },
    // Emit each keystroke so a form can reveal actions as soon as a name is
    // typed instead of waiting for Enter or a suggestion selection.
    live: { type: Boolean, default: false }
  },
  watch: {
    username: function (newState) {
      this.input = newState
    }
  },
  methods: {
    filterFn (val, update, _abort) {
      const query = String(val || '').trim()
      const token = ++this.filterToken
      if (query.length < 2) {
        update(() => { this.usernameSuggestions = [] })
        return
      }
      this.searchHiveUsernames(query)
        .then(rows => {
          if (token !== this.filterToken) return
          update(() => { this.usernameSuggestions = rows })
        })
        .catch(() => {
          if (token !== this.filterToken) return
          update(() => { this.usernameSuggestions = [] })
        })
    },
    abortFilterFn () {
      this.filterToken += 1
    },
    async searchHiveUsernames (val) {
      const partialusername = String(val || '').toLowerCase()
      if (partialusername.length < 2) return []
      const data = await this.$hive.api.lookupAccountsAsync(partialusername, 20)
      return Array.isArray(data)
        ? data.filter(el => this.badActors.indexOf(el) === -1)
        : []
    },
    onUpdate (val) {
      this.input = val
      this.$emit('selectUsername', val)
    },
    onInputValue (val) {
      if (!this.live) return
      this.$emit('selectUsername', val)
    }
  }
}
</script>
