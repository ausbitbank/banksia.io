// Tiny lifecycle bridge for the lazy TTS controller.
//
// ReaderListen lives inside the Quasar menu and unmounts when the menu closes.
// Playback must not stop there. ReaderTools outlives the menu, so it can call
// stopActiveTts() on navigation without importing the controller into the post
// chunk.

let activeController = null

export function registerTtsController (controller) {
  activeController = controller
}

export function stopActiveTts () {
  try {
    activeController?.stop()
  } catch {}
}

export function activeTtsController () {
  return activeController
}
