import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { QBtn, Quasar } from 'quasar'
import DictationPanel from '../../src/components/dictation/DictationPanel.vue'
import { createDictationState, dictationController, dictationState } from '../../src/services/dictation/controller'

function resetState (overrides = {}) {
  Object.assign(dictationState, createDictationState(), overrides)
}

function mountPanel () {
  activeWrapper = mount(DictationPanel, {
    attachTo: document.body,
    global: {
      plugins: [[Quasar, {}]],
      components: { QBtn }
    }
  })
  return activeWrapper
}

let activeWrapper = null

describe('DictationPanel', () => {
  beforeEach(() => resetState())
  afterEach(() => {
    if (activeWrapper) activeWrapper.unmount()
    activeWrapper = null
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('shows live controls and the latest phrase while a session is open', () => {
    resetState({
      panelOpen: true,
      status: 'listening',
      progressText: 'Listening…',
      transcript: 'the first sentence',
      segments: ['the first sentence'],
      elapsedMs: 65_000
    })
    mountPanel()

    expect(document.body.textContent).toContain('Listening live')
    expect(document.body.textContent).toContain('the first sentence')
    expect(document.body.textContent).toContain('01:05')
    expect(document.body.textContent).toContain('3 words')
  })

  it('hides itself once the session is closed', () => {
    resetState({ panelOpen: false, status: 'idle' })
    mountPanel()

    expect(document.body.textContent).not.toContain('Dictation')
  })

  it('shows a cleaned provisional phrase while the writer is speaking', () => {
    resetState({
      panelOpen: true,
      status: 'listening',
      liveActive: true,
      liveText: 'the live words appear here',
      segments: []
    })
    mountPanel()

    expect(document.body.textContent).toContain('the live words appear here')
    expect(document.body.textContent).toContain('LIVE')
    expect(document.body.textContent).toContain('inserted when you pause')
  })

  it('explains a first-load delay while the graph warms up', () => {
    resetState({
      panelOpen: true,
      status: 'listening',
      modelLoading: true,
      segments: [],
      transcript: ''
    })
    mountPanel()

    expect(document.body.textContent).toContain('Loading the speech model…')
    expect(document.body.textContent).toContain('One-time load')
  })

  it('toggles and stops the session from the keyboard', async () => {
    resetState({ panelOpen: true, status: 'paused' })
    const start = vi.spyOn(dictationController, 'startSession').mockResolvedValue({ started: true })
    const stop = vi.spyOn(dictationController, 'stop').mockReturnValue(null)
    mountPanel()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'D', ctrlKey: true, shiftKey: true }))
    await flushPromises()
    expect(start).toHaveBeenCalledTimes(1)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(stop).toHaveBeenCalledTimes(1)
  })

  it('persists a language change from the selector', () => {
    resetState({ panelOpen: true, status: 'paused', language: 'en' })
    const setLanguage = vi.spyOn(dictationController, 'setLanguage').mockReturnValue('es')
    mountPanel()

    const select = document.querySelector('.dictation-panel__language')
    select.value = 'es'
    select.dispatchEvent(new Event('change'))
    expect(setLanguage).toHaveBeenCalledWith('es')
  })

  it('pauses and resumes without ending the session', async () => {
    resetState({ panelOpen: true, status: 'listening', transcript: 'kept text' })
    const pause = vi.spyOn(dictationController, 'pause').mockResolvedValue(true)
    const wrapper = mountPanel()

    await wrapper.vm.togglePause()
    expect(pause).toHaveBeenCalledTimes(1)

    dictationState.status = 'paused'
    await wrapper.vm.$nextTick()
    const resume = vi.spyOn(dictationController, 'resume').mockResolvedValue(true)
    await wrapper.vm.togglePause()
    expect(resume).toHaveBeenCalledTimes(1)
  })

  it('stops the controller from the close button', () => {
    resetState({ panelOpen: true, status: 'listening' })
    const stop = vi.spyOn(dictationController, 'stop').mockReturnValue(null)
    const wrapper = mountPanel()

    wrapper.vm.stop()
    expect(stop).toHaveBeenCalledTimes(1)
  })
})
