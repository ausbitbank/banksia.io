import { defineBoot } from '#q-app'
import { isEditableTarget } from 'src/config/keyboard'

// Single-page navigation replaces the page body without a browser load, so the
// keyboard focus would otherwise stay on the link that was just activated (or
// fall back to <body>). Move focus to the new page region for keyboard users
// and announce the new heading for screen readers. Query-only changes (the
// quick-look peek) and in-page hashes are left alone, and an initial load is
// never intercepted.
const FOCUS_SELECTOR = '[data-route-focus], #main-content, #blog-main'
const ANNOUNCER_ID = 'route-announcer'

function announce (text) {
  const region = document.getElementById(ANNOUNCER_ID)
  if (!region || !text) return
  region.textContent = ''
  requestAnimationFrame(() => {
    region.textContent = text
  })
}

function pageHeading () {
  const heading = document.querySelector('h1')
  return (heading?.textContent || document.title || '').replace(/\s+/g, ' ').trim()
}

export default defineBoot(({ router }) => {
  if (typeof window === 'undefined') return

  let lastInput = 'pointer'
  const markKeyboard = () => { lastInput = 'keyboard' }
  const markPointer = () => { lastInput = 'pointer' }
  window.addEventListener('keydown', markKeyboard, true)
  window.addEventListener('pointerdown', markPointer, true)
  window.addEventListener('touchstart', markPointer, { capture: true, passive: true })

  let navigationToken = 0
  router.afterEach((to, from, failure) => {
    if (failure) return
    const initialLoad = from.matched.length === 0
    if (initialLoad || to.path === from.path || to.hash) return

    const token = ++navigationToken
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (token !== navigationToken) return

      announce(pageHeading())

      if (lastInput !== 'keyboard') return
      const active = document.activeElement
      const inCommandPalette = Boolean(active?.closest?.('.command-palette'))
      // A page (search, composer) may have focused its own field by now. Keep
      // that focus, and keep focus inside a dialog that is still open. The
      // command palette is the exception: it is closing because the user just
      // chose a destination.
      if (!inCommandPalette && active && active !== document.body && active.closest?.('[role="dialog"]')) return
      if (!inCommandPalette && isEditableTarget(active)) return

      const target = document.querySelector(FOCUS_SELECTOR)
      target?.focus({ preventScroll: true })
    }))
  })
})
