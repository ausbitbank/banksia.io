// Shared keyboard-navigation configuration.
//
// The shortcut dialog, the global `g` chords and the focus helpers all read
// from this module so a new destination only has to be added once.

export const GO_TARGETS = Object.freeze({
  h: { label: 'Home', path: '/' },
  e: { label: 'Explore posts', path: '/created' },
  t: { label: 'Trending', path: '/trending' },
  b: { label: 'Blocks', path: '/blocks' },
  o: { label: 'Communities', path: '/communities' },
  w: { label: 'Witnesses', path: '/witnesses' },
  p: { label: 'Proposals', path: '/proposals' },
  m: { label: 'Markets', path: '/markets' },
  n: { label: 'API nodes', path: '/nodes' },
  s: { label: 'Network health', path: '/health' },
  c: { label: 'Write a post', path: '/compose' },
  l: { label: 'Lightning', path: '/lightning' },
  x: { label: 'Cross-chain swap', path: '/swap' },
  a: { label: 'Accounts', path: '/accounts' },
  r: { label: 'Account recovery', path: '/recovery' },
  j: { label: 'Join Hive', path: '/join' }
})

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

/** True when focus is inside a control that consumes printable keys. */
export function isEditableTarget (target) {
  if (!target) return false
  const element = target.nodeType === 1 ? target : target.parentElement
  if (!element || typeof element.closest !== 'function') return false
  if (TYPING_TAGS.has(element.tagName)) return true
  if (element.isContentEditable) return true
  return Boolean(element.closest('[contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], [role="combobox"]'))
}

/** True while a Quasar dialog is mounted, so global shortcuts do not act behind it. */
export function hasOpenDialog (root = typeof document !== 'undefined' ? document : null) {
  return Boolean(root?.querySelector?.('[role="dialog"]'))
}

/** `⌘K` on Apple platforms, `Ctrl K` elsewhere. */
export function primaryShortcutLabel (key = 'K', platform) {
  const value = platform === undefined
    ? (typeof navigator !== 'undefined' ? navigator.platform || '' : '')
    : platform
  return /Mac|iPhone|iPad|iPod/i.test(value) ? '⌘' + key : 'Ctrl ' + key
}

function visiblePostLinks (root) {
  const seenCards = new Set()
  return Array.from(root.querySelectorAll('[data-post-nav]')).filter(link => {
    if (!link || link.hasAttribute('hidden')) return false
    if (link.closest('[hidden], [aria-hidden="true"]')) return false
    // One stop per card even when a card offers more than one opening control.
    const card = link.closest('article')
    if (card) {
      if (seenCards.has(card)) return false
      seenCards.add(card)
    }
    return true
  })
}

/**
 * Move focus to the next (`direction` 1) or previous (-1) post in a feed.
 * Focus that is already inside a card continues from that card, so pressing
 * `j` from an author link does not jump back to the first post. Returns the
 * focused element, or null when the page has no post links.
 */
export function focusAdjacentPost (direction, root = typeof document !== 'undefined' ? document : null) {
  if (!root) return null
  const links = visiblePostLinks(root)
  if (!links.length) return null

  const active = root.activeElement
  const activeLink = active && typeof active.closest === 'function'
    ? active.closest('[data-post-nav]') || active.closest('article')?.querySelector('[data-post-nav]')
    : null
  const current = activeLink ? links.indexOf(activeLink) : -1

  let next
  if (current === -1) next = direction > 0 ? links[0] : links[links.length - 1]
  else next = links[Math.min(Math.max(current + direction, 0), links.length - 1)]

  if (!next) return null
  next.focus({ preventScroll: true })
  next.scrollIntoView?.({ block: 'center', inline: 'nearest' })
  return next
}
