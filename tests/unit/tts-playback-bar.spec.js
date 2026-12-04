import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import ReaderPlaybackBar from '../../src/components/tts/ReaderPlaybackBar.vue'
import {
  registerTtsController,
  resumeTtsFollow,
  ttsPlaybackState
} from '../../src/services/tts/runtime'
import { readerPrefs } from '../../src/services/readerPrefs'

const QBtnStub = {
  name: 'QBtn',
  props: ['label', 'icon', 'ariaLabel'],
  emits: ['click'],
  template: '<button type="button" @click="$emit(\'click\')">{{ label }}</button>'
}

let wrapper = null

function installController (status = 'speaking') {
  const state = reactive({ status, providerId: 'system' })
  const controller = { stop: vi.fn(() => { state.status = 'idle' }) }
  registerTtsController(controller, state)
  return { state, controller }
}

async function mountBar () {
  wrapper = mount(ReaderPlaybackBar, {
    global: { stubs: { QBtn: QBtnStub } }
  })
  await nextTick()
  return wrapper
}

function button (label) {
  return [...document.body.querySelectorAll('.reader-playback button')]
    .find(node => node.textContent.includes(label))
}

describe('ReaderPlaybackBar', () => {
  beforeEach(() => {
    readerPrefs.ttsFollow = true
    resumeTtsFollow()
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    resumeTtsFollow()
    registerTtsController(null, reactive({ status: 'idle', providerId: 'system' }))
    document.body.innerHTML = ''
  })

  it('stops reading from the persistent bar after the menu closes', async () => {
    const { controller } = installController()
    await mountBar()

    expect(document.body.querySelector('.reader-playback')).not.toBeNull()
    button('Stop').click()
    await nextTick()

    expect(controller.stop).toHaveBeenCalledTimes(1)
    expect(document.body.querySelector('.reader-playback')).toBeNull()
  })

  it('stops reading on Escape', async () => {
    const { controller } = installController()
    await mountBar()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()

    expect(controller.stop).toHaveBeenCalledTimes(1)
    expect(ttsPlaybackState.status).toBe('idle')
  })

  it('pauses auto-scroll on manual scroll and offers to resume', async () => {
    installController()
    await mountBar()

    window.dispatchEvent(new Event('wheel'))
    await nextTick()
    expect(ttsPlaybackState.followPaused).toBe(true)
    expect(button('Resume follow')).toBeTruthy()

    button('Resume follow').click()
    await nextTick()
    expect(ttsPlaybackState.followPaused).toBe(false)
    expect(button('Resume follow')).toBeUndefined()
  })
})
