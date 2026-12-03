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
