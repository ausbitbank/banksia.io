// Token-aware sentence chunking for the Pocket TTS 100M worker.
//
// The 100M graph pays a fixed cost for its 1024-frame attention cache, so
// synthesising one short sentence at a time wastes most of that cache and
// creates audible gaps between sentences. Merge short sentence segments up to
// the bundle's max_token_per_chunk, and split long segments at soft punctuation
// before falling back to fixed token slices.

export function findBoundaryIndices (ids, boundaryIds) {
  const indices = [0]
  let previousWasBoundary = false
  for (let index = 0; index < ids.length; index++) {
    if (boundaryIds.has(ids[index])) {
      previousWasBoundary = true
    } else {
      if (previousWasBoundary) indices.push(index)
      previousWasBoundary = false
    }
  }
  indices.push(ids.length)
  return indices
}

export function segmentsFromBoundaries (ids, indices, tokenizer) {
  const segments = []
  for (let index = 0; index < indices.length - 1; index++) {
    const start = indices[index]
    const end = indices[index + 1]
    if (end <= start) continue
    const slice = ids.slice(start, end)
    const text = tokenizer.decodeIds(slice).replace(/\s+/g, ' ').trim()
    if (text) segments.push({ ids: slice, text })
  }
  return segments
}

export function buildTokenChunks ({
  tokenIds,
  tokenizer,
  hardBoundaryIds,
  softBoundaryIds,
  limit = 50
}) {
  if (!tokenIds.length) return []
  const maximum = Math.max(1, Number(limit) || 50)
  const segments = segmentsFromBoundaries(
    tokenIds,
    findBoundaryIndices(tokenIds, hardBoundaryIds),
    tokenizer
  )
  const refined = []
  for (const segment of segments) {
    if (segment.ids.length <= maximum) {
      refined.push(segment)
      continue
    }
    const subSegments = segmentsFromBoundaries(
      segment.ids,
      findBoundaryIndices(segment.ids, softBoundaryIds),
      tokenizer
    )
    if (subSegments.length > 1) refined.push(...subSegments)
    else refined.push(segment)
  }

  const chunks = []
  let current = null
  const flush = () => {
    if (!current) return
    chunks.push(current)
    current = null
  }

  for (const segment of refined) {
    if (segment.ids.length > maximum) {
      flush()
      for (let index = 0; index < segment.ids.length; index += maximum) {
        const slice = segment.ids.slice(index, index + maximum)
        const text = tokenizer.decodeIds(slice).replace(/\s+/g, ' ').trim()
        if (text) chunks.push({ ids: slice, text })
      }
      continue
    }
    if (!current) {
      current = { ids: [...segment.ids], text: segment.text }
      continue
    }
    if (current.ids.length + segment.ids.length > maximum) {
      flush()
      current = { ids: [...segment.ids], text: segment.text }
    } else {
      current.ids.push(...segment.ids)
      current.text = (current.text + ' ' + segment.text).replace(/\s+/g, ' ').trim()
    }
  }
  flush()
  if (chunks.length > 1) {
    const tail = chunks[chunks.length - 1]
    const previous = chunks[chunks.length - 2]
    const tailGrace = Math.min(12, Math.floor(maximum / 4))
    if (tail.ids.length <= tailGrace && previous.ids.length + tail.ids.length <= maximum + tailGrace) {
      previous.ids.push(...tail.ids)
      previous.text = (previous.text + ' ' + tail.text).replace(/\s+/g, ' ').trim()
      chunks.pop()
    }
  }
  return chunks
}
