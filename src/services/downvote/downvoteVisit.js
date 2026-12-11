// Last-visit marker for the vote-history pages.
//
// The timestamp is local to this device and account. It lets the page show what
// is new without silently marking anything as read on the chain. Upvotes and
// downvotes keep separate markers so one view does not hide new rows in the
// other.

import { LocalStorage } from 'quasar'
import { ignoreError } from 'src/utils/bestEffort'

const KEY_PREFIX = 'banksia:downvotes:last-visit:v1:'

function keyFor (scope, account, kind = 'down') {
  const base = KEY_PREFIX + String(scope || 'guest').toLowerCase() + ':' + String(account || '').toLowerCase()
  return kind === 'up' ? base + ':up' : base
}

export function loadLastVisit (scope = 'guest', account = '', kind = 'down') {
  try {
    const value = Number(LocalStorage.getItem(keyFor(scope, account, kind)))
    return Number.isFinite(value) && value > 0 ? value : 0
  } catch {
    return 0
  }
}

export function saveLastVisit (scope = 'guest', account = '', time = Date.now(), kind = 'down') {
  const value = Number(time)
  if (!Number.isFinite(value) || value <= 0) return 0
  try {
    LocalStorage.set(keyFor(scope, account, kind), String(Math.round(value)))
  } catch {
    // Ignore quota/private-mode failures; the in-memory value still works.
    ignoreError()
  }
  return Math.round(value)
}
