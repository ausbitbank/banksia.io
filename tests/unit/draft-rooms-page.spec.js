import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { QBtn, QFile, QIcon, QInput, QSelect, Quasar } from 'quasar'
import DraftRoomsPage from '../../src/pages/draftRooms.vue'
import {
  addRevision,
  createRoom,
  writeRooms
} from '../../src/services/publishing/draftRooms'

const NOW = 1777000000000

async function seededConflictRoom () {
  let room = await createRoom({
    id: 'room-1',
    revisionId: 'rev-1',
    roomTitle: 'Field conflict room',
    title: 'Base title',
    body: 'alpha\nbeta\ngamma',
    tags: ['base'],
    beneficiaries: [{ account: 'alice', weight: 500 }],
    author: 'base-author',
    createdAt: NOW - 3000,
    updatedAt: NOW - 3000
  }, NOW - 3000)
  room = await addRevision(room, {
    title: 'Their title',
    body: 'alpha\nBETA\ngamma',
    tags: ['theirs'],
    beneficiaries: [{ account: 'bob', weight: 800 }],
    author: 'theirs-author'
  }, NOW - 2000)
  room = await addRevision(room, {
    title: 'Our title',
    body: 'ALPHA\nbeta\ngamma',
    tags: ['ours'],
    beneficiaries: [{ account: 'carol', weight: 700 }],
    author: 'ours-author'
  }, NOW - 1000)
  return room
}

function mountPage () {
  const notify = vi.fn()
  const wrapper = mount(DraftRoomsPage, {
    global: {
      plugins: [[Quasar, {}]],
      components: {
        QBtn,
        QFile,
        QIcon,
        QInput,
        QPage: { template: '<main><slot /></main>' },
        QSelect
      },
      mocks: { $q: { notify } }
    }
  })
  return { wrapper, notify }
}

function findButtonByLabel (wrapper, label) {
  const button = wrapper.findAll('button')
    .find(item => item.text().includes(label))
  expect(button, `button ${label}`).toBeTruthy()
  return button
}

function isDisabled (button) {
  return button.attributes('disabled') !== undefined || button.attributes('aria-disabled') === 'true'
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  localStorage.clear()
})

describe('DraftRoomsPage merge field conflicts and sealing', () => {
  it('shows field conflicts, blocks saving until each is resolved, and never claims a clean merge', async () => {
    const room = await seededConflictRoom()
    expect(writeRooms(localStorage, [room])).toBe(true)
    const { wrapper } = mountPage()
    await flushPromises()
    const vm = wrapper.vm
    const [baseRevision, theirsRevision, oursRevision] = room.revisions

    vm.mergeForm = {
      oursId: oursRevision.id,
      theirsId: theirsRevision.id,
      baseId: baseRevision.id
    }
    vm.runMerge()
    await vm.$nextTick()

    expect(vm.mergeResult.clean).toBe(false)
    expect(vm.mergeResult.conflicts).toEqual([])
    expect(vm.mergeResult.fieldConflicts.map(item => item.field)).toEqual([
      'title',
      'tags',
      'beneficiaries'
    ])
    expect(vm.mergeResolvedText).toBe('ALPHA\nBETA\ngamma')
    expect(vm.canSaveMerge).toBe(false)
    expect(vm.mergeStatusText).toBe('3 conflicting fields remaining — resolve each conflict before saving.')
    expect(wrapper.find('.merge-status').classes()).toContain('conflicted')
    expect(wrapper.find('.merge-status').text()).not.toContain('Clean merge')

    const conflictCards = wrapper.findAll('.conflict-card')
    expect(conflictCards).toHaveLength(3)
    expect(conflictCards[0].text()).toContain('Title conflict')
    expect(conflictCards[0].text()).toContain('Base title')
    expect(conflictCards[0].text()).toContain('Our title')
    expect(conflictCards[0].text()).toContain('Their title')
    expect(conflictCards[1].text()).toContain('Tags conflict')
    expect(conflictCards[2].text()).toContain('Beneficiaries conflict')
    expect(isDisabled(findButtonByLabel(wrapper, 'Save merged as new revision'))).toBe(true)

    await conflictCards[0].findAll('button')[1].trigger('click')
    await conflictCards[1].findAll('button')[1].trigger('click')
    await conflictCards[2].findAll('button')[1].trigger('click')

    expect(vm.mergeFieldChoices).toEqual({
      title: 'theirs',
      tags: 'theirs',
      beneficiaries: 'theirs'
    })
    expect(vm.mergeResult.draft.title).toBe('Their title')
    expect(vm.mergeResult.draft.tags).toEqual(['theirs'])
    expect(vm.mergeResult.draft.beneficiaries).toEqual([{ account: 'bob', weight: 800 }])
    expect(vm.canSaveMerge).toBe(true)
    expect(vm.mergeStatusText).toBe('Conflicts resolved — ready to save as a new revision.')
    expect(wrapper.find('.merge-status').classes()).toContain('clean')
    const saveButton = findButtonByLabel(wrapper, 'Save merged as new revision')
    expect(isDisabled(saveButton)).toBe(false)

    await saveButton.trigger('click')
    await flushPromises()

    expect(vm.activeRoom.revisions).toHaveLength(4)
    expect(vm.activeRoom.base).toMatchObject({
      title: 'Their title',
      body: 'ALPHA\nBETA\ngamma',
      tags: ['theirs'],
      beneficiaries: [{ account: 'bob', weight: 800 }]
    })
    expect(vm.mergeResult).toBeNull()
  })

  it('requires an 8-character passphrase for new seals and keeps the action disabled while short', async () => {
    const room = await createRoom({
      id: 'room-2',
      revisionId: 'rev-a',
      roomTitle: 'Seal room',
      title: 'Seal title',
      body: 'Seal body',
      author: 'alice',
      createdAt: NOW,
      updatedAt: NOW
    }, NOW)
    expect(writeRooms(localStorage, [room])).toBe(true)
    const { wrapper, notify } = mountPage()
    await flushPromises()
    const vm = wrapper.vm
    const sealButton = findButtonByLabel(wrapper, 'Seal & download')

    vm.passphrase = '1'
    await vm.$nextTick()
    expect(vm.minPassphraseLength).toBe(8)
    expect(vm.canSeal).toBe(false)
    expect(isDisabled(sealButton)).toBe(true)
    const passphraseInput = wrapper.findAllComponents(QInput)
      .find(item => item.props('label') === 'Bundle passphrase')
    expect(passphraseInput.props('hint')).toBe('Use at least 8 characters.')
    expect(passphraseInput.props('error')).toBe(true)

    await vm.sealAndDownload()
    await flushPromises()
    expect(vm.sealing).toBe(false)
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Use a passphrase of at least 8 characters.',
      color: 'warning',
      icon: 'info'
    }))

    vm.passphrase = '1234567'
    await vm.$nextTick()
    expect(vm.canSeal).toBe(false)
    expect(isDisabled(sealButton)).toBe(true)

    vm.passphrase = '12345678'
    await vm.$nextTick()
    expect(vm.canSeal).toBe(true)
    expect(isDisabled(sealButton)).toBe(false)
  })
})
