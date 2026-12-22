import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import { useHiveStore } from '../../src/stores/hive'
import CommentForm from '../../src/components/CommentForm.vue'
import { QUICK_DRAFT_STORAGE_KEY, quickDraftScope, readQuickDraft } from '../../src/services/quickDrafts'

function mountCreateForm (store, overrides = {}) {
  return shallowMount(CommentForm, {
    props: {
      parentAuthor: 'peak.snaps',
      parentPermlink: 'snap-container-1',
      submitLabel: 'Reply',
      autofocus: false,
      ...overrides
    },
    global: {
      plugins: [{ install (app) { app.config.globalProperties.$hiveStore = store } }],
      mocks: { $q: { screen: { gt: { xs: true } }, notify: () => {} } }
    }
  })
}

function draftStore () {
  setActivePinia(createPinia())
  const store = reactive(useHiveStore())
  store.user.username = 'alice'
  store.user.settings = { ...store.user.settings, beneficiary: [] }
  return store
}

function mountEditForm (store, overrides = {}) {
  return shallowMount(CommentForm, {
    props: {
      parentAuthor: 'peak.snaps',
      parentPermlink: 'snap-container-1',
      mode: 'edit',
      initialBody: 'original body',
      author: 'alice',
      permlink: 'hive-snaps-abc123',
      jsonMetadata: '{"app":"peakd","tags":["snaps"]}',
      ...overrides
    },
    global: {
      plugins: [{ install (app) { app.config.globalProperties.$hiveStore = store } }],
      mocks: { $q: { screen: { gt: { xs: true } }, notify: () => {} } }
    }
  })
}

describe('comment form', () => {
  // The queue persistence path resolves a deferred module after the test body;
  // let it finish before the file tears down the Vite module runner.
  afterEach(() => new Promise(resolve => setTimeout(resolve, 100)))
  beforeEach(() => localStorage.clear())

  it('keeps the original parent author when editing a Snap comment', async () => {
    setActivePinia(createPinia())
    const store = reactive(useHiveStore())
    store.user.username = 'alice'
    store.user.settings = { ...store.user.settings, beneficiary: [] }

    const wrapper = mountEditForm(store)
    wrapper.vm.body = 'updated body'
    await wrapper.vm.$nextTick()
    wrapper.vm.submit()

    expect(store.queue).toHaveLength(1)
    const operation = store.queue[0][2][1]
    expect(operation).toMatchObject({
      parent_author: 'peak.snaps',
      parent_permlink: 'snap-container-1',
      author: 'alice',
      permlink: 'hive-snaps-abc123',
      body: 'updated body',
      _edit: true
    })
    await flushPromises()
    wrapper.unmount()
  })

  it('saves and restores a comment draft per target', async () => {
    const store = draftStore()
    const scope = quickDraftScope({ kind: 'comment', account: 'alice', parentAuthor: 'peak.snaps', parentPermlink: 'snap-container-1' })
    const first = mountCreateForm(store)
    first.vm.body = 'half-written reply'
    first.vm.saveQuickDraft()
    expect(readQuickDraft(scope).body).toBe('half-written reply')
    first.unmount()

    const second = mountCreateForm(store)
    expect(second.vm.body).toBe('half-written reply')
    expect(second.vm.draftLabel).toBe('Draft restored from this device')
    second.unmount()
  })

  it('discards a local draft explicitly and keeps it out of storage', async () => {
    const store = draftStore()
    const scope = quickDraftScope({ kind: 'comment', account: 'alice', parentAuthor: 'peak.snaps', parentPermlink: 'snap-container-1' })
    const wrapper = mountCreateForm(store)
    wrapper.vm.body = 'throw this away'
    wrapper.vm.saveQuickDraft()
    expect(readQuickDraft(scope).body).toBe('throw this away')

    wrapper.vm.discardQuickDraft()
    expect(wrapper.vm.body).toBe('')
    expect(readQuickDraft(scope)).toBeNull()
    wrapper.unmount()
  })

  it('clears the local draft after the comment is queued', async () => {
    const store = draftStore()
    const scope = quickDraftScope({ kind: 'comment', account: 'alice', parentAuthor: 'peak.snaps', parentPermlink: 'snap-container-1' })
    const wrapper = mountCreateForm(store)
    wrapper.vm.body = 'ready to queue'
    wrapper.vm.saveQuickDraft()
    expect(localStorage.getItem(QUICK_DRAFT_STORAGE_KEY)).toContain('ready to queue')

    wrapper.vm.submit()
    expect(store.queue).toHaveLength(1)
    expect(wrapper.vm.body).toBe('')
    expect(readQuickDraft(scope)).toBeNull()
    await flushPromises()
    wrapper.unmount()
  })
})
