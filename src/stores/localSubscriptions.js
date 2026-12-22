// Reactive local topic follows.
//
// The storage and validation rules live in `services/localSubscriptions.js`.
// This store keeps the UI in sync across the front page, tag headers and the
// manage dialog, and writes one versioned payload to localStorage.

import { defineStore } from 'pinia'
import {
  addLocalBlog,
  addLocalCommunity,
  addLocalTag,
  emptyLocalSubscriptions,
  localSubscriptionCount,
  localSubscriptionSources,
  normalizeLocalBlog,
  normalizeLocalCommunity,
  normalizeLocalSubscriptions,
  normalizeLocalTag,
  mergeLocalSubscriptions,
  readLocalSubscriptions,
  removeLocalBlog,
  removeLocalCommunity,
  removeLocalTag,
  toggleLocalBlog,
  toggleLocalCommunity,
  toggleLocalTag,
  writeLocalSubscriptions
} from 'src/services/localSubscriptions'
import { ignoreError } from 'src/utils/bestEffort'

function storage () {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    // Private mode or blocked storage.
    ignoreError()
  }
  return null
}

function payload (state) {
  const clean = normalizeLocalSubscriptions(state)
  return {
    tags: clean.tags,
    communities: clean.communities,
    blogs: clean.blogs,
    updatedAt: clean.updatedAt
  }
}

export const useLocalSubscriptionsStore = defineStore('localSubscriptions', {
  state: () => ({
    ...emptyLocalSubscriptions(),
    loaded: false
  }),
  getters: {
    count: state => localSubscriptionCount(state),
    sources: state => localSubscriptionSources(state),
    hasTag: state => tag => state.tags.includes(normalizeLocalTag(tag)),
    hasCommunity: state => community => state.communities.includes(normalizeLocalCommunity(community)),
    hasBlog: state => blog => state.blogs.includes(normalizeLocalBlog(blog))
  },
  actions: {
    load () {
      if (this.loaded) return this
      const stored = readLocalSubscriptions(storage())
      this.tags = stored.tags
      this.communities = stored.communities
      this.blogs = stored.blogs
      this.updatedAt = stored.updatedAt
      this.loaded = true
      return this
    },
    replace (state) {
      return this.persist(normalizeLocalSubscriptions(state))
    },
    merge (state) {
      return this.persist(mergeLocalSubscriptions(payload(this), state))
    },
    persist (state) {
      const next = normalizeLocalSubscriptions(state)
      this.tags = next.tags
      this.communities = next.communities
      this.blogs = next.blogs
      this.updatedAt = next.updatedAt || Date.now()
      this.loaded = true
      writeLocalSubscriptions(storage(), next)
      return this
    },
    addTag (tag) {
      this.load()
      return this.persist(addLocalTag(payload(this), tag))
    },
    removeTag (tag) {
      this.load()
      return this.persist(removeLocalTag(payload(this), tag))
    },
    toggleTag (tag) {
      this.load()
      return this.persist(toggleLocalTag(payload(this), tag))
    },
    addCommunity (community) {
      this.load()
      return this.persist(addLocalCommunity(payload(this), community))
    },
    removeCommunity (community) {
      this.load()
      return this.persist(removeLocalCommunity(payload(this), community))
    },
    toggleCommunity (community) {
      this.load()
      return this.persist(toggleLocalCommunity(payload(this), community))
    },
    addBlog (blog) {
      this.load()
      return this.persist(addLocalBlog(payload(this), blog))
    },
    removeBlog (blog) {
      this.load()
      return this.persist(removeLocalBlog(payload(this), blog))
    },
    toggleBlog (blog) {
      this.load()
      return this.persist(toggleLocalBlog(payload(this), blog))
    }
  }
})
