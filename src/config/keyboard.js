// Shared keyboard-navigation configuration.
//
// The shortcut dialog, the global `g` chords and the focus helpers all read
// from this module so a new destination only has to be added once.

import { t } from '../i18n/index.js'

export const GO_TARGETS = Object.freeze({
  h: { get label () { return t('keyboard.home') }, path: '/' },
  e: { get label () { return t('keyboard.explorePosts') }, path: '/created' },
  t: { get label () { return t('keyboard.trending') }, path: '/trending' },
  b: { get label () { return t('keyboard.blocks') }, path: '/blocks' },
  o: { get label () { return t('keyboard.communities') }, path: '/communities' },
  w: { get label () { return t('keyboard.witnesses') }, path: '/witnesses' },
  p: { get label () { return t('keyboard.proposals') }, path: '/proposals' },
  m: { get label () { return t('keyboard.markets') }, path: '/markets' },
  n: { get label () { return t('keyboard.apiNodes') }, path: '/nodes' },
  s: { get label () { return t('keyboard.networkHealth') }, path: '/health' },
  c: { get label () { return t('keyboard.writePost') }, path: '/compose' },
  l: { get label () { return t('keyboard.lightning') }, path: '/lightning' },
  x: { get label () { return t('keyboard.crossChainSwap') }, path: '/swap' },
  a: { get label () { return t('keyboard.accounts') }, path: '/accounts' },
  r: { get label () { return t('keyboard.accountRecovery') }, path: '/recovery' },
  j: { get label () { return t('keyboard.joinHive') }, path: '/join' }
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
