// Fetch one over-sized pool page across all short-form formats.
//
// The unified feed does not need a backend index for its first version: read a
// generous page from each existing format firehose in parallel, tag every post
// with the format it came from, and let the pure ranker filter and merge. A
// failed format must not take the whole feed down, so requests settle
// independently and partial errors are reported alongside the items.

import { SHORT_FORM_FORMATS, fetchShortFormPage } from './shortForm'

export const SHORT_FORM_POOL_LIMIT = 40

function postKey (post) {
  const author = String(post && post.author || '').trim().toLowerCase()
  const permlink = String(post && post.permlink || '').trim().toLowerCase()
  return author && permlink ? author + '/' + permlink : ''
}

function errorMessage (reason) {
  if (!reason) return 'Unknown error'
  return reason.message || String(reason)
}

/**
 * Read one page from each requested format.
 *
 * `cursors` maps format id to the opaque cursor returned by the previous call.
 * Returns `{ items, cursors, done, errors }`, where `items` is de-duplicated
 * and sorted newest-first across formats.
 */
export async function fetchShortFormPoolPage ({
  formats = SHORT_FORM_FORMATS,
  limit = SHORT_FORM_POOL_LIMIT,
  sort = 'new',
  observer = '',
  cursors = {},
  request = null
} = {}) {
  const wanted = Math.max(1, Math.min(50, Number(limit) || SHORT_FORM_POOL_LIMIT))
  const requested = (Array.isArray(formats) ? formats : SHORT_FORM_FORMATS)
    .filter(format => SHORT_FORM_FORMATS.includes(format))
  const nextCursors = { ...(cursors && typeof cursors === 'object' ? cursors : {}) }
  const errors = []

  const settled = await Promise.allSettled(requested.map(format => {
    const options = {
      sort,
      limit: wanted,
      observer: observer || '',
      cursor: nextCursors[format] || null
    }
    if (request) options.request = request
    return fetchShortFormPage(format, options).then(page => ({ format, page }))
  }))

  const items = []
  const seen = new Set()
  let done = true

  settled.forEach((result, index) => {
    const format = requested[index]
    if (result.status === 'rejected') {
      errors.push({ format, message: errorMessage(result.reason) })
      done = false
      return
    }
    const page = result.value.page || { items: [], cursor: null, done: true }
    nextCursors[format] = page.cursor || null
    if (!page.done) done = false
    for (const post of Array.isArray(page.items) ? page.items : []) {
      const key = postKey(post)
      if (!key || seen.has(key)) continue
      seen.add(key)
      items.push({ ...post, _format: format })
    }
  })

  items.sort((a, b) => Date.parse(b.created || '') - Date.parse(a.created || ''))

  return {
    items,
    cursors: nextCursors,
    done,
    errors
  }
}

export { postKey as shortFormPoolKey }
