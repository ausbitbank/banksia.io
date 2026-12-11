// Browser notifications for Vault events.
//
// This is deliberately foreground-only: Banksia has no push backend and the
// service worker does not subscribe to anything. The creator opts in from the
// dashboard, and a notification is shown while a Banksia tab is open. Nothing
// is sent to a server.

import { ignoreError } from 'src/utils/bestEffort'

export function vaultNotificationsSupported () {
  try {
    return typeof window !== 'undefined' && typeof window.Notification === 'function'
  } catch {
    return false
  }
}

export function vaultNotificationPermission () {
  if (!vaultNotificationsSupported()) return 'unsupported'
  try {
    return window.Notification.permission || 'default'
  } catch {
    return 'unsupported'
  }
}

export async function requestVaultNotificationPermission () {
  if (!vaultNotificationsSupported()) return false
  try {
    if (window.Notification.permission === 'granted') return true
    if (window.Notification.permission === 'denied') return false
    const result = await window.Notification.requestPermission()
    return result === 'granted'
  } catch {
    return false
  }
}

export function showVaultNotification (title, body, { tag = '', href = '' } = {}) {
  if (!vaultNotificationsSupported() || window.Notification.permission !== 'granted') return false
  // Callers pass same-origin app paths. Refuse anything else so a future caller
  // cannot turn a notification click into a javascript: or off-site navigation.
  const target = String(href || '').trim()
  const safeHref = target.startsWith('/') && !target.startsWith('//') ? target : ''
  try {
    const notification = new window.Notification(String(title || 'Banksia Vault'), {
      body: String(body || ''),
      tag: String(tag || ''),
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png'
    })
    notification.onclick = () => {
      try {
        window.focus()
        if (safeHref) window.location.assign(safeHref)
      } catch {
        // The notification still dismisses.
        ignoreError()
      }
    }
    return true
  } catch {
    return false
  }
}
