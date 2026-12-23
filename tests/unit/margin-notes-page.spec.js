import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

const api = vi.hoisted(() => ({
  apiGetContent: vi.fn(),
  bridgeRequest: vi.fn()
}))

vi.mock('src/services/api', () => api)
vi.mock('src/utils/pageMeta', () => ({ setPageMeta: vi.fn() }))
vi.mock('src/utils/openLogin', () => ({ openLogin: vi.fn() }))

import MarginNotesPage from '../../src/pages/marginNotes.vue'
import { shareNoteUrl } from '../../src/services/publishing/marginNotes'

const POST_BODY = 'Before anchored words after.'
const HASH = 'a'.repeat(64)

function postFixture (overrides = {}) {
  return {
    author: 'alice',
    permlink: 'my-post',
    body: POST_BODY,
    ...overrides
  }
}

function noteMetadata ({ quote = 'anchored words' } = {}) {
  return JSON.stringify({
    app: 'banksia.io',
    format: 'markdown',
    banksia_anchor: {
      v: 1,
      post: { author: 'alice', permlink: 'my-post' },
      anchor: {
        quote,
        prefix: 'before ',
        suffix: ' after',
        offset: 7,
        hash: HASH
      }
    }
  })
}

function discussionWithNote (author = 'bob', permlink = 're-post-1', body = 'Published take') {
  const rootKey = 'alice/my-post'
  const replyKey = author + '/' + permlink
  return {
    [rootKey]: {
      author: 'alice',
      permlink: 'my-post',
      replies: [replyKey]
    },
    [replyKey]: {
      author,
      permlink,
      body,
      created: '2026-01-02T03:04:05',
      json_metadata: noteMetadata(),
      replies: []
    }
  }
}

function makeRouter () {
  const page = { template: '<div />' }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/margin-notes', name: 'margin-notes-index', component: page },
      { path: '/@:author/:permlink/notes', name: 'margin-notes', component: page },
      { path: '/@:author/:permlink', component: page }
    ]
  })
}

const slotStub = { template: '<div><slot /><slot name="avatar" /></div>' }
const buttonStub = { template: '<button><slot /></button>' }

async function mountPage (path) {
  const router = makeRouter()
  await router.push(path)
  await router.isReady()
  const notify = vi.fn()
  const wrapper = mount(MarginNotesPage, {
    global: {
      plugins: [router],
      mocks: {
        $q: { notify },
        $hiveStore: { user: null, addToQueue: vi.fn() }
      },
      components: {
        QPage: slotStub,
        QCard: slotStub,
        QCardSection: slotStub,
        QBanner: slotStub,
        QBtn: buttonStub,
        QChip: slotStub,
        QIcon: true,
        QInput: true,
        QCheckbox: true
      }
    }
  })
  await flushPromises()
  return { wrapper, router, notify }
}

beforeEach(() => {
  localStorage.clear()
  api.apiGetContent.mockReset()
  api.bridgeRequest.mockReset()
  api.apiGetContent.mockResolvedValue(postFixture())
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('margin notes route entry', () => {
  it('loads a published note share link and highlights the matching note', async () => {
    api.bridgeRequest.mockResolvedValue(discussionWithNote())
    const { wrapper } = await mountPage('/@alice/my-post/notes?note=bob%2Fre-post-1#n-bob-re-post-1')

    expect(api.apiGetContent).toHaveBeenCalledWith('alice', 'my-post')
    expect(api.bridgeRequest).toHaveBeenCalledWith('get_discussion', {
      author: 'alice',
      permlink: 'my-post'
    })
    expect(wrapper.vm.activePost).toEqual({ author: 'alice', permlink: 'my-post' })
    expect(wrapper.vm.highlightedNoteId).toBe('published:bob/re-post-1')
    expect(wrapper.vm.sharedNoteMessage).toBe('')
    expect(wrapper.find('[data-note-id="published:bob/re-post-1"]').classes())
      .toContain('mn-note--highlighted')
    expect(wrapper.text()).toContain('Published take')
  })

  it('shows an honest fallback when a shared published note is missing or expired', async () => {
    api.bridgeRequest.mockResolvedValue(discussionWithNote())
    const { wrapper } = await mountPage('/@alice/my-post/notes?note=carol%2Fgone#n-carol-gone')

    expect(wrapper.vm.activePost).toEqual({ author: 'alice', permlink: 'my-post' })
    expect(wrapper.vm.highlightedNoteId).toBe('')
    expect(wrapper.vm.sharedNoteMessage).toContain('not in this post’s published discussion')
    expect(wrapper.vm.sharedNoteMessage).toContain('@carol/gone')
    expect(wrapper.find('.mn-note--highlighted').exists()).toBe(false)
  })

  it('explains when the discussion fails to load for a shared note', async () => {
    api.bridgeRequest.mockRejectedValue(new Error('offline'))
    const { wrapper } = await mountPage('/@alice/my-post/notes?note=bob%2Fre-post-1#n-bob-re-post-1')

    expect(wrapper.vm.highlightedNoteId).toBe('')
    expect(wrapper.vm.sharedNoteMessage).toContain('could not be loaded because the published discussion did not respond')
    expect(wrapper.text()).toContain('Shared note unavailable')
  })

  it('clears the active post when navigating to bare /margin-notes', async () => {
    api.bridgeRequest.mockResolvedValue(discussionWithNote())
    const { wrapper, router } = await mountPage('/@alice/my-post/notes?note=bob%2Fre-post-1#n-bob-re-post-1')
    expect(wrapper.vm.activePost).not.toBeNull()
    expect(wrapper.text()).toContain('Viewing')
    expect(wrapper.text()).toContain('Published take')

    await router.push('/margin-notes')
    await flushPromises()

    expect(wrapper.vm.activePost).toBeNull()
    expect(wrapper.vm.postBody).toBe('')
    expect(wrapper.vm.publishedNotes).toEqual([])
    expect(wrapper.vm.localNotes).toEqual([])
    expect(wrapper.vm.authorInput).toBe('')
    expect(wrapper.vm.permlinkInput).toBe('')
    expect(wrapper.vm.highlightedNoteId).toBe('')
    expect(wrapper.text()).not.toContain('Viewing')
    expect(wrapper.text()).not.toContain('Published take')
  })

  it('keeps the active post for a bare route carrying a matching local shared anchor', async () => {
    const localUrl = shareNoteUrl({
      postAuthor: 'alice',
      postPermlink: 'my-post',
      quote: 'anchored words',
      prefix: 'before ',
      suffix: ' after',
      offset: 7,
      hash: HASH,
      body: 'Local shared take'
    })
    const hash = localUrl.slice(localUrl.indexOf('#'))
    api.bridgeRequest.mockResolvedValue({})
    const { wrapper, router } = await mountPage('/@alice/my-post/notes')

    await router.push('/margin-notes' + hash)
    await flushPromises()

    expect(wrapper.vm.activePost).toEqual({ author: 'alice', permlink: 'my-post' })
    expect(wrapper.vm.sharedNote).toMatchObject({
      kind: 'shared',
      body: 'Local shared take'
    })
    expect(wrapper.vm.sharedNoteMessage).toBe('')
  })
})

describe('margin notes page persistence', () => {
  it('keeps the composer and reports failure when local storage rejects writes', async () => {
    api.bridgeRequest.mockResolvedValue({})
    const { wrapper, notify } = await mountPage('/@alice/my-post/notes')
    wrapper.vm.composeAnchor = {
      quote: 'anchored words',
      prefix: 'before ',
      suffix: ' after',
      offset: 7,
      hash: HASH
    }
    wrapper.vm.composeBody = 'Local take'
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })

    try {
      wrapper.vm.saveLocalNote()
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({
        type: 'negative',
        message: expect.stringContaining('could not be saved locally')
      }))
      expect(wrapper.vm.composeBody).toBe('Local take')
      expect(wrapper.vm.localNotes).toEqual([])
    } finally {
      setItem.mockRestore()
    }

    notify.mockClear()
    wrapper.vm.saveLocalNote()
    expect(wrapper.vm.composeBody).toBe('')
    expect(wrapper.vm.localNotes).toHaveLength(1)
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'positive' }))

    const note = wrapper.vm.localNotes[0]
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    try {
      notify.mockClear()
      wrapper.vm.toggleResolved(note)
      expect(wrapper.vm.localNotes[0].resolved).toBe(false)
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'negative' }))

      notify.mockClear()
      wrapper.vm.deleteLocalNote(note)
      expect(wrapper.vm.localNotes).toHaveLength(1)
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'negative' }))
    } finally {
      blocked.mockRestore()
    }
  })
})
