import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { QBtn, QFile, QIcon, QInput, QLinearProgress, QSelect, Quasar } from 'quasar'

const mediaState = vi.hoisted(() => ({ adapter: null }))

vi.mock('src/services/media/mediaVault', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    listMedia: (options = {}) => actual.listMedia({ ...options, adapter: mediaState.adapter }),
    getMedia: (id, options = {}) => actual.getMedia(id, { ...options, adapter: mediaState.adapter }),
    updateMediaMetadata: (id, patch, options = {}) =>
      actual.updateMediaMetadata(id, patch, { ...options, adapter: mediaState.adapter }),
    repairStoredMediaMetadata: (id, patch, options = {}) =>
      actual.repairStoredMediaMetadata(id, patch, { ...options, adapter: mediaState.adapter }),
    deleteMedia: (id, options = {}) =>
      actual.deleteMedia(id, { ...options, adapter: mediaState.adapter }),
    addUsage: (id, usage, options = {}) =>
      actual.addUsage(id, usage, { ...options, adapter: mediaState.adapter }),
    removeUsage: (id, target, options = {}) =>
      actual.removeUsage(id, target, { ...options, adapter: mediaState.adapter })
  }
})

import MediaVaultPage from '../../src/pages/mediaVault.vue'
import { createMemoryMediaAdapter } from '../../src/services/media/mediaVault'

const NOW = 1777000000000

function damagedRecords () {
  const corrupt = {
    id: 'corrupt',
    version: 1,
    filename: 'corrupt.png',
    mime: 'image/png',
    size: 20,
    sha256: 'not-a-hash',
    alt: 'Kept alt',
    credit: 'Kept credit',
    license: 'CC BY 4.0',
    licenseUrl: '',
    sourceUrl: '',
    notes: '',
    createdAt: NOW,
    updatedAt: NOW,
    tags: [],
    usages: [{ note: 'Old usage', addedAt: NOW }]
  }
  const future = {
    id: 'future',
    version: 99,
    filename: 'future.png',
    mime: 'image/png',
    size: 24,
    sha256: 'f'.repeat(64),
    alt: 'Future alt',
    credit: 'Future maker',
    license: 'CC BY 4.0',
    licenseUrl: '',
    sourceUrl: '',
    notes: '',
    createdAt: NOW - 1000,
    updatedAt: NOW - 1000,
    tags: [],
    usages: [{ note: 'Future usage', addedAt: NOW - 1000 }]
  }
  return { corrupt, future }
}

async function mountPage (options = {}) {
  const notify = vi.fn()
  let pendingDelete = null
  const dialog = vi.fn(() => ({
    onOk (callback) {
      pendingDelete = callback
      return { onDismiss () {} }
    }
  }))
  const wrapper = mount(MediaVaultPage, {
    global: {
      plugins: [[Quasar, {}]],
      components: {
        QBtn,
        QFile,
        QIcon,
        QInput,
        QLinearProgress,
        QPage: { template: '<main><slot /></main>' },
        QSelect
      },
      mocks: {
        $q: options.withDialog ? { notify, dialog } : { notify }
      }
    }
  })
  await flushPromises()
  return {
    wrapper,
    notify,
    dialog,
    runPendingDelete: async () => {
      expect(pendingDelete).toBeTypeOf('function')
      await pendingDelete()
    }
  }
}

beforeEach(() => {
  mediaState.adapter = createMemoryMediaAdapter()
})

describe('MediaVaultPage damaged and unsupported records', () => {
  it('shows preserved records in cards, audit and detail with repair actions', async () => {
    const { corrupt, future } = damagedRecords()
    await mediaState.adapter.put(corrupt)
    await mediaState.adapter.put(future, new Blob(['future original']))

    const { wrapper, notify } = await mountPage()

    expect(wrapper.findAll('.mv-card--damaged')).toHaveLength(2)
    expect(wrapper.text()).toContain('Damaged record')
    expect(wrapper.text()).toContain('Unsupported version')
    expect(wrapper.text()).toContain('2 issues')
    expect(wrapper.text()).toContain('Metadata is incomplete or invalid.')
    expect(wrapper.text()).toContain('Metadata uses an unsupported record version and is preserved read-only.')

    const vm = wrapper.vm
    expect(vm.selected.id).toBe('corrupt')
    expect(vm.isBrokenRecord).toBe(true)
    expect(wrapper.find('.mv-detail__status').text()).toContain('Damaged media record.')
    expect(wrapper.find('.mv-detail__status').text()).toContain('SHA-256 hash is missing or invalid.')
    expect(wrapper.find('#mv-meta-title').exists()).toBe(true)
    expect(wrapper.text()).toContain('Re-import & repair')
    expect(wrapper.text()).toContain('Repair metadata')

    await vm.selectMedia('future')
    await flushPromises()
    expect(vm.isUnsupportedRecord).toBe(true)
    expect(vm.isReadOnlyRecord).toBe(true)
    expect(vm.selectedProblems).toEqual(['Record version 99 is not supported by this app.'])
    expect(wrapper.find('.mv-detail__status').text()).toContain('Unsupported media record (version 99).')
    expect(wrapper.find('#mv-meta-title').exists()).toBe(false)
    expect(wrapper.find('#mv-usage-title').exists()).toBe(false)
    expect(wrapper.find('#mv-snippet-title').exists()).toBe(false)
    expect(wrapper.text()).toContain('Delete original')

    await vm.selectMedia('corrupt')
    await flushPromises()
    const restored = new File([new Uint8Array(24).fill(6)], 'restored.png', { type: 'image/png' })
    vm.edit.alt = 'Repaired alt'
    vm.reimportFile = restored
    await vm.reimportSelected()
    await flushPromises()

    expect(vm.selected).toMatchObject({
      id: 'corrupt',
      filename: 'restored.png',
      mime: 'image/png',
      size: 24,
      alt: 'Repaired alt'
    })
    expect(vm.selected.status).toBeUndefined()
    expect(vm.detail.status).toBeUndefined()
    expect(vm.detail.blob).toBe(restored)
    expect(wrapper.find('.mv-detail__status').exists()).toBe(false)
    expect(wrapper.find('#mv-usage-title').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Damaged record')
    expect(wrapper.text()).toContain('Unsupported version')
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Original re-imported and metadata repaired.',
      color: 'primary'
    }))
  })

  it('lets the creator delete an unsupported record with explicit confirmation', async () => {
    const { corrupt, future } = damagedRecords()
    await mediaState.adapter.put(corrupt)
    await mediaState.adapter.put(future, new Blob(['future original']))

    const { wrapper, notify, dialog, runPendingDelete } = await mountPage({ withDialog: true })
    const vm = wrapper.vm
    await vm.selectMedia('future')
    await flushPromises()

    vm.confirmDelete()
    expect(dialog).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Delete this original?',
      message: expect.stringContaining('future.png')
    }))
    await runPendingDelete()
    await flushPromises()

    expect(vm.items.map(item => item.id)).toEqual(['corrupt'])
    expect(vm.selectedId).toBe('corrupt')
    expect(vm.detail.filename).toBe('corrupt.png')
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Deleted future.png.',
      color: 'primary'
    }))
    expect(await mediaState.adapter.get('future')).toBeNull()
    expect(await mediaState.adapter.get('corrupt')).not.toBeNull()
  })
})
