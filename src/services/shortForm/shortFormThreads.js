// Pure helpers for turning the flat, depth-tagged short-form reply list into a
// threaded conversation tree.
//
// Replies arrive depth-first from `bridge.get_discussion`, each carrying its
// parent author/permlink. When a parent is present in the list the reply is
// nested under it; replies whose parent is missing (deleted, hidden, or the
// root post itself) stay at the top level in their original chronological
// order. Visual nesting is capped so very deep chains cannot produce an
// unusably narrow column on mobile.

export const MAX_THREAD_DEPTH = 5

export function shortFormReplyKey (reply) {
  if (!reply || typeof reply !== 'object') return ''
  const author = String(reply.author || '').trim().toLowerCase()
  const permlink = String(reply.permlink || '').trim().toLowerCase()
  return author && permlink ? author + '/' + permlink : ''
}

function parentKeyOf (reply) {
  if (!reply || typeof reply !== 'object') return ''
  const author = String(reply.parent_author || '').trim().toLowerCase()
  const permlink = String(reply.parent_permlink || '').trim().toLowerCase()
  return author && permlink ? author + '/' + permlink : ''
}

/** Compact count for buttons and headings; the exact number stays in labels. */
export function formatShortReplyCount (value) {
  const count = Math.max(0, Math.floor(Number(value) || 0))
  if (count < 1000) return String(count)
  if (count < 1000000) {
    const thousands = count / 1000
    const rounded = thousands >= 100 ? Math.round(thousands) : Math.round(thousands * 10) / 10
    return String(rounded).replace(/\.0$/, '') + 'k'
  }
  const millions = count / 1000000
  const rounded = millions >= 100 ? Math.round(millions) : Math.round(millions * 10) / 10
  return String(rounded).replace(/\.0$/, '') + 'm'
}

export function countThreadReplies (node) {
  if (!node || typeof node !== 'object') return 0
  const children = Array.isArray(node.children) ? node.children : []
  return children.reduce((total, child) => total + 1 + countThreadReplies(child), 0)
}

/**
 * Group flat replies into `{ key, reply, depth, children }` nodes.
 *
 * `depth` is capped at `maxDepth` (default 5). Replies deeper than the cap
 * are attached to the deepest ancestor that still has room, so they remain
 * visible inside their branch instead of being dropped or nesting forever.
 */
export function buildShortFormThreads (replies, { rootAuthor = '', rootPermlink = '', maxDepth = MAX_THREAD_DEPTH } = {}) {
  const parsedLimit = Number(maxDepth)
  const limit = Number.isFinite(parsedLimit) ? Math.max(0, Math.min(12, Math.floor(parsedLimit))) : MAX_THREAD_DEPTH
  const rootKey = shortFormReplyKey({ author: rootAuthor, permlink: rootPermlink })
  const input = Array.isArray(replies) ? replies.filter(reply => reply && typeof reply === 'object') : []

  const nodes = []
  const byKey = new Map()
  for (const reply of input) {
    const key = shortFormReplyKey(reply)
    if (!key || byKey.has(key)) continue
    const node = { key, reply, children: [], _parent: null }
    nodes.push(node)
    byKey.set(key, node)
  }

  // First resolve direct parent links, ignoring the root post and unknown
  // parents (both stay at the top level).
  for (const node of nodes) {
    const parentKey = parentKeyOf(node.reply)
    if (!parentKey || parentKey === rootKey || parentKey === node.key) continue
    const parent = byKey.get(parentKey)
    if (parent) node._parent = parent
  }

  // Break accidental cycles (malformed discussion data) by detaching the node
  // that closes the loop.
  for (const node of nodes) {
    const seen = new Set([node])
    let cursor = node._parent
    while (cursor) {
      if (seen.has(cursor)) {
        node._parent = null
        break
      }
      seen.add(cursor)
      cursor = cursor._parent
    }
  }

  const depthCache = new Map()
  const fullDepth = node => {
    if (depthCache.has(node)) return depthCache.get(node)
    const depth = node._parent ? fullDepth(node._parent) + 1 : 0
    depthCache.set(node, depth)
    return depth
  }
  for (const node of nodes) fullDepth(node)

  const attachParent = new Map()
  const depth = new Map()
  for (const node of nodes) {
    let parent = node._parent
    while (parent && fullDepth(parent) >= limit) parent = parent._parent
    if (limit === 0) parent = null
    attachParent.set(node, parent)
    depth.set(node, parent ? fullDepth(parent) + 1 : 0)
  }

  const roots = []
  const childrenOf = new Map(nodes.map(node => [node, []]))
  for (const node of nodes) {
    const parent = attachParent.get(node)
    if (parent) childrenOf.get(parent).push(node)
    else roots.push(node)
  }

  const build = node => ({
    key: node.key,
    reply: node.reply,
    depth: depth.get(node),
    children: childrenOf.get(node).map(build)
  })
  return roots.map(build)
}
