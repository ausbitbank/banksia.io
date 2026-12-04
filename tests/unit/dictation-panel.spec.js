import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { QBtn, Quasar } from 'quasar'
import DictationPanel from '../../src/components/dictation/DictationPanel.vue'
import { createDictationState, dictationController, dictationState } from '../../src/services/dictation/controller'

function resetState (overrides = {}) {
  Object.assign(dictationState, createDictationState(), overrides)
}

function mountPanel () {
  return mount(DictationPanel, {
    attachTo: document.body,
    global: {
      plugins: [[Quasar, {}]],
      components: { QBtn }
    }
  })
}

describe('DictationPanel', () => {
  beforeEach(() => resetState())
  afterEach(() => {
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
    const wrapper = mountPanel()

    expect(document.body.textContent).toContain('Listening…')
    expect(document.body.textContent).toContain('the first sentence')
    expect(document.body.textContent).toContain('01:05')
    expect(document.body.textContent).toContain('3 words')

    wrapper.unmount()
  })

  it('hides itself once the session is closed', () => {
    resetState({ panelOpen: false, status: 'idle' })
    const wrapper = mountPanel()

    expect(document.body.textContent).not.toContain('Dictation')

    wrapper.unmount()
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

    wrapper.unmount()
  })

  it('stops the controller from the close button', () => {
    resetState({ panelOpen: true, status: 'listening' })
    const stop = vi.spyOn(dictationController, 'stop').mockReturnValue(null)
    const wrapper = mountPanel()

    wrapper.vm.stop()
    expect(stop).toHaveBeenCalledTimes(1)

    wrapper.unmount()
  })
})
