import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Quasar } from 'quasar'
import { reactive } from 'vue'

const state = reactive({
  providerId: 'system',
  quality: 'balanced',
  voice: '',
  language: 'auto',
  rate: 1,
  status: 'idle',
  error: '',
  progress: 0,
  progressText: '',
  voices: [{ id: 'system-voice', label: 'System Voice', language: 'en-US' }],
  systemVoices: [{ id: 'system-voice', label: 'System Voice', language: 'en-US' }],
  installed: {},
  downloadPrompt: null,
  systemSupported: true,
  providerLoaded: false,
  modelReady: false
})

const controller = {
  syncFromPrefs: vi.fn(),
  refreshInstalled: vi.fn(async () => {}),
  setProvider: vi.fn(async id => { state.providerId = id }),
  setQuality: vi.fn(async quality => { state.quality = quality }),
  setRate: vi.fn(rate => { state.rate = rate }),
  setVoice: vi.fn(voice => { state.voice = voice }),
  clearDownloadPrompt: vi.fn(() => { state.downloadPrompt = null }),
  remove: vi.fn(async () => true),
  checkInstalled: vi.fn(async () => ({ installed: false }))
}

vi.mock('../../src/services/tts/controller', () => ({
  ttsState: state,
  ttsController: controller
}))

async function mountPicker () {
  const Component = (await import('../../src/components/tts/TtsEnginePicker.vue')).default
  return mount(Component, {
    global: {
      plugins: [[Quasar, {}]],
      stubs: {
        QToggle: {
          props: ['modelValue', 'label'],
          emits: ['update:modelValue'],
          template: '<label class="q-toggle-stub"><input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)"><span>{{ label }}</span></label>'
        },
        TtsDownloadDialog: {
          props: ['modelValue', 'providerId', 'quality'],
          template: '<div class="tts-dialog-stub" />'
        }
      }
    }
  })
}

describe('TtsEnginePicker', () => {
  it('starts on the system engine and exposes every engine', async () => {
    const wrapper = await mountPicker()
    expect(wrapper.text()).toContain('System voice')
    expect(wrapper.text()).toContain('Pocket TTS 18M')
    expect(wrapper.text()).toContain('Pocket TTS 100M')
    expect(wrapper.text()).not.toContain('Kokoro 82M')
    expect(wrapper.text()).not.toContain('Supertonic 3')
    expect(wrapper.text()).toContain('English only')
    expect(wrapper.text()).toContain('6 languages')
    const system = wrapper.findAll('.tts-engine__select')[0]
    expect(system.attributes('aria-pressed')).toBe('true')
    expect(wrapper.text()).toContain('✓ installed')
  })

  it('opens the download dialog when a local engine is selected', async () => {
    const wrapper = await mountPicker()
    const pocket = wrapper.findAll('.tts-engine__select')[1]
    await pocket.trigger('click')
    await flushPromises()
    expect(controller.setProvider).toHaveBeenCalledWith('pocket-18m')
    expect(wrapper.vm.downloadOpen).toBe(false)
    const download = wrapper.findAll('.tts-engine__action').find(button => button.text() === 'Download')
    await download.trigger('click')
    expect(wrapper.vm.downloadOpen).toBe(true)
    expect(wrapper.vm.downloadProviderId).toBe('pocket-18m')
  })

  it('changes quality, speed and voice through the controller', async () => {
    state.providerId = 'pocket-18m'
    state.voices = [{ id: 'alba', label: 'Alba', language: 'en' }]
    state.installed = {
      'pocket-18m:fast': { installed: true, bytes: 70_142_095 },
      'pocket-18m:balanced': { installed: false, bytes: 0 }
    }
    const wrapper = await mountPicker()
    const chips = wrapper.findAll('.tts-picker__chip')
    const balanced = chips.find(chip => chip.text() === 'Balanced')
    await balanced.trigger('click')
    expect(controller.setQuality).toHaveBeenCalledWith('balanced')

    const fast = chips.find(chip => chip.text() === '1.15×')
    await fast.trigger('click')
    expect(controller.setRate).toHaveBeenCalledWith(1.15)

    await wrapper.find('#tts-voice-select').setValue('alba')
    expect(controller.setVoice).toHaveBeenCalledWith('alba')
  })

  it('shows language choices for Pocket TTS 100M', async () => {
    state.providerId = 'pocket-100m'
    state.quality = 'fr'
    state.installed = { 'pocket-100m:fr': { installed: true, bytes: 178_128_769 } }
    state.voices = [{ id: 'alba', label: 'Alba', language: 'multilingual' }]
    const wrapper = await mountPicker()
    const chips = wrapper.findAll('.tts-picker__chip').map(chip => chip.text())
    expect(chips).toContain('French')
    expect(chips).toContain('German')
    expect(chips).toContain('Spanish')
    expect(chips).toContain('Italian')
    expect(chips).toContain('Portuguese')
    expect(chips).toContain('Dutch')
    expect(chips).not.toContain('English')
    expect(wrapper.text()).toContain('Language')
    expect(wrapper.text()).not.toContain('WebGPU')
  })

  it('shows ready and removes a downloaded model', async () => {
    state.providerId = 'pocket-18m'
    state.quality = 'fast'
    state.installed = { 'pocket-18m:fast': { installed: true, bytes: 70_142_095 } }
    state.voices = [{ id: 'alba', label: 'Alba', language: 'en' }]
    const wrapper = await mountPicker()
    expect(wrapper.text()).toContain('✓ ready')
    const remove = wrapper.findAll('.tts-engine__action').find(button => button.text() === 'Remove')
    expect(remove).toBeTruthy()
    await remove.trigger('click')
    expect(controller.remove).toHaveBeenCalledWith({ providerId: 'pocket-18m', quality: 'fast' })
  })
})
