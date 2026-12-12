#!/usr/bin/env node
// Measure how long the public bridge takes to expose a new @hiveio blacklist
// entry after the follow operation is on chain.
//
// Usage:
//   node scripts/moderation-latency.mjs
//   NODE=https://api.hive.blog node scripts/moderation-latency.mjs
//
// It watches @hiveio account history, records each new blacklist/unblacklist
// operation, then polls bridge.get_follow_list until the target appears (or
// disappears). Ctrl-C to stop. This is diagnostic only; it is not part of the
// app runtime.

const NODE = process.env.NODE || 'https://api.hive.blog'
const ACCOUNT = process.env.ACCOUNT || 'hiveio'
const OBSERVER = process.env.OBSERVER || ACCOUNT
const FOLLOW_TYPE = process.env.FOLLOW_TYPE || 'blacklisted'
const HISTORY_POLL_MS = Number(process.env.HISTORY_POLL_MS) || 10_000
const LIST_POLL_MS = Number(process.env.LIST_POLL_MS) || 2_000
const MAX_POLL_MS = Number(process.env.MAX_POLL_MS) || 10 * 60_000

async function rpc (method, params) {
  const response = await fetch(NODE, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  })
  if (!response.ok) throw new Error(method + ' HTTP ' + response.status)
  const payload = await response.json()
  if (payload.error) throw new Error(method + ': ' + payload.error.message)
  return payload.result
}

async function listNames () {
  const rows = await rpc('bridge.get_follow_list', [OBSERVER, FOLLOW_TYPE])
  return new Set((rows || []).map(row => String(row && typeof row === 'object' ? row.name : row).toLowerCase()))
}

function followChanges (rows) {
  const changes = []
  for (const [, operation] of rows || []) {
    const [type, data] = operation.op
    if (type !== 'custom_json' || data.id !== 'follow') continue
    let follow
    try { follow = JSON.parse(data.json) } catch { continue }
    if (!Array.isArray(follow) || follow[0] !== 'follow' || !follow[1]) continue
    const what = follow[1].what || []
    if (!what.includes('blacklist') && !what.includes('unblacklist')) continue
    const following = follow[1].following
    const targets = Array.isArray(following) ? following : [following]
    for (const target of targets) {
      if (!target) continue
      changes.push({
        at: Date.parse(operation.timestamp),
        target: String(target).toLowerCase(),
        listed: what.includes('blacklist')
      })
    }
  }
  return changes
}

async function waitForState (target, listed) {
  const started = Date.now()
  while (Date.now() - started < MAX_POLL_MS) {
    const names = await listNames()
    const present = names.has(target)
    if (present === listed) return Date.now() - started
    await new Promise(resolve => setTimeout(resolve, LIST_POLL_MS))
  }
  return null
}

const seen = new Set()

async function tick () {
  const rows = await rpc('condenser_api.get_account_history', [ACCOUNT, -1, 1000])
  const changes = followChanges(rows)
  for (const change of changes) {
    const key = change.at + ':' + change.target + ':' + change.listed
    if (seen.has(key)) continue
    seen.add(key)
    // Only measure changes that happened while this process was watching.
    if (Date.now() - change.at > 30 * 60_000) continue
    const lag = await waitForState(change.target, change.listed)
    const verb = change.listed ? 'blacklist' : 'unblacklist'
    console.log(
      new Date(change.at).toISOString(),
      verb,
      '@' + change.target,
      lag === null ? 'not visible within ' + MAX_POLL_MS / 1000 + 's' : 'bridge visible after ' + (lag / 1000).toFixed(1) + 's'
    )
  }
  return rows
}

console.log('Watching @' + ACCOUNT + ' ' + FOLLOW_TYPE + ' via ' + NODE)
await tick()
setInterval(() => tick().catch(error => console.error('poll failed:', error.message)), HISTORY_POLL_MS)
