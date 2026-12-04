// Respect the user's motion choice for every programmatic scroll. The app
// also exposes a `data-motion="reduced"` opt-out on <html>.
export function preferredScrollBehavior () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 'auto'
  if (document.documentElement?.dataset?.motion === 'reduced') return 'auto'
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'auto'
  return 'smooth'
}

export function scrollToElement (element, options = {}) {
  const target = typeof element === 'string'
    ? (typeof document === 'undefined'
        ? null
        : document.getElementById(element) || document.querySelector(element))
    : element
  if (!target || typeof target.scrollIntoView !== 'function') return null

  const {
    focus = true,
    behavior = preferredScrollBehavior(),
    block = 'start',
    ...rest
  } = options

  // A programmatically scrolled region needs to be focusable so keyboard and
  // screen-reader users land on the moved-to content.
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
  target.scrollIntoView({ behavior, block, ...rest })
  if (focus && typeof target.focus === 'function') target.focus({ preventScroll: true })
  return target
}
