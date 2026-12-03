// Split long post text into speech-sized chunks.
//
// Speech engines cap utterance length and some cut off long strings silently.
// Chunking at sentence or word boundaries keeps playback continuous without
// sending one enormous utterance.

export function speechChunks (text, maxLength = 3500) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const limit = Math.max(200, Number(maxLength) || 3500)
  const chunks = []
  let rest = clean

  while (rest.length > limit) {
    let cut = rest.lastIndexOf('. ', limit)
    if (cut < limit * 0.5) cut = rest.lastIndexOf('? ', limit)
    if (cut < limit * 0.5) cut = rest.lastIndexOf('! ', limit)
    if (cut < limit * 0.5) cut = rest.lastIndexOf(' ', limit)
    if (cut < limit * 0.5) cut = limit
    chunks.push(rest.slice(0, cut + 1).trim())
    rest = rest.slice(cut + 1).trim()
  }
  if (rest) chunks.push(rest)
  return chunks.filter(Boolean)
}
