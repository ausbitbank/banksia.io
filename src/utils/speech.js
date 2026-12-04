// Split long post text into speech-sized chunks.
//
// Speech engines cap utterance length and some cut off long strings silently.
// Chunking at sentence or word boundaries keeps playback continuous without
// sending one enormous utterance.

export function normalizeSpeechText (text) {
  return String(text || '').replace(/\s+/g, ' ').trim()
}

/** The word containing a character offset, including its punctuation. */
export function wordRangeAt (text, offset) {
  const source = String(text || '')
  if (!source) return null
  const index = Math.min(Math.max(0, Math.floor(Number(offset) || 0)), source.length - 1)
  let start = index
  while (start > 0 && !/\s/.test(source[start - 1])) start -= 1
  let end = index
  while (end < source.length && !/\s/.test(source[end])) end += 1
  if (end <= start) return null
  return { start, end, text: source.slice(start, end) }
}

export function speechPlan (text, maxLength = 3500) {
  const clean = normalizeSpeechText(text)
  if (!clean) return { text: '', chunks: [] }
  const limit = Math.max(200, Number(maxLength) || 3500)
  const chunkText = []
  let rest = clean

  while (rest.length > limit) {
    let cut = rest.lastIndexOf('. ', limit)
    if (cut < limit * 0.5) cut = rest.lastIndexOf('? ', limit)
    if (cut < limit * 0.5) cut = rest.lastIndexOf('! ', limit)
    if (cut < limit * 0.5) cut = rest.lastIndexOf(' ', limit)
    if (cut < limit * 0.5) cut = limit
    chunkText.push(rest.slice(0, cut + 1).trim())
    rest = rest.slice(cut + 1).trim()
  }
  if (rest) chunkText.push(rest)

  let cursor = 0
  const chunks = chunkText.filter(Boolean).map(chunk => {
    let start = clean.indexOf(chunk, cursor)
    if (start === -1) start = Math.min(cursor, clean.length)
    cursor = start + chunk.length
    return { text: chunk, start, end: start + chunk.length }
  })
  return { text: clean, chunks }
}

export function speechChunks (text, maxLength = 3500) {
  return speechPlan(text, maxLength).chunks.map(chunk => chunk.text)
}

/** Pick the best installed voice for a document language. */
export function selectSpeechVoice (voices, lang = 'en') {
  const list = Array.isArray(voices) ? voices.filter(Boolean) : []
  if (!list.length) return null
  const base = String(lang || 'en').toLowerCase().split('-')[0]
  const matches = voice => String(voice.lang || '').toLowerCase().startsWith(base)
  return list.find(voice => matches(voice) && voice.default) ||
    list.find(voice => matches(voice) && voice.localService) ||
    list.find(matches) ||
    list.find(voice => voice.default) ||
    list[0]
}

/** Human-readable reason why speech cannot start, or '' when it can. */
export function speechUnavailableReason (speechSupported, voices) {
  if (!speechSupported) return 'This browser does not expose speech synthesis.'
  if (!Array.isArray(voices) || voices.length === 0) {
    return 'No system speech voice is available. On Linux, install speech-dispatcher and a voice such as espeak-ng, then check again.'
  }
  return ''
}
