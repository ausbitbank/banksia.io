// Tiny lifecycle bridge for the lazy TTS controller.
//
// ReaderListen lives inside the Quasar menu and unmounts when the menu closes.
// Playback must not stop there. ReaderTools outlives the menu, so it can show a
// persistent playback bar and stop the reading session on navigation without
// importing the controller into the post chunk.

import { bestEffort } from 'src/utils/bestEffort'

import { reactive, watch } from 'vue'

let activeController = null
let stateWatch = null

export const ttsPlaybackState = reactive({
  status: 'idle',
  providerId: 'system',
  followPaused: false
})

export function registerTtsController (controller, state = controller?.state) {
  activeController = controller
  stateWatch?.()
  stateWatch = null
  if (!state) return
  stateWatch = watch(
    () => [state.status, state.providerId],
    ([status, providerId]) => {
      ttsPlaybackState.status = status
      ttsPlaybackState.providerId = providerId
      if (status === 'idle') ttsPlaybackState.followPaused = false
    },
    { immediate: true }
  )
}

export function pauseTtsFollow () {
  ttsPlaybackState.followPaused = true
}

export function resumeTtsFollow () {
  ttsPlaybackState.followPaused = false
}

export function stopActiveTts () {
  bestEffort(() => activeController?.stop())
  resumeTtsFollow()
}

export function activeTtsController () {
  return activeController
}
