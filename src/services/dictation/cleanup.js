// Conservative cleanup for locally transcribed dictation.
//
// The ASR model supplies the words; this pass only removes obvious verbal
// filler, fixes spacing and capitalisation, and expands the two spoken layout
// commands that are unambiguous ("new line", "new paragraph"). It deliberately
// does not rewrite meaning or invent sentence punctuation.

const FILLERS = /\b(?:um+|uh+|uhm+|erm|ah|hmm+|mm+|mhm)\b[,]?/gi
const NON_SPEECH = /\[(?:blank_?audio|music|applause|silence|no speech|noise|inaudible)\]|\((?:silence|music|applause|inaudible)\)/gi
const LAYOUT_COMMANDS = [
  [/\bnew paragraph\b/gi, '\n\n'],
  [/\bnew line\b/gi, '\n']
]

export function cleanTranscript (text) {
  let out = String(text || '')
  out = out.replace(/\s+/g, ' ').trim()
  for (const [pattern, replacement] of LAYOUT_COMMANDS) {
    out = out.replace(pattern, replacement)
  }
  out = out.replace(FILLERS, ' ')
  out = out.replace(NON_SPEECH, ' ')
  out = out.replace(/[ \t]{2,}/g, ' ')
  out = out.replace(/\s+([,.;:!?])/g, '$1')
  out = out.replace(/([,.;:!?])(?=[^\s,.;:!?])/g, '$1 ')
  out = out.replace(/([.!?]){2,}/g, '$1')
  out = out.replace(/\.\s*,/g, '.')
  // Repeated words are a common streaming artefact ("the the").
  out = out.replace(/\b([a-z][a-z'-]*)(?:\s+\1\b)+/gi, '$1')
  out = out.replace(/[ \t]+\n/g, '\n')
  out = out.replace(/\n[ \t]+/g, '\n')
  out = out.replace(/\n{3,}/g, '\n\n')
  out = out.trim()
  out = out.replace(/^([a-z])/, letter => letter.toUpperCase())
  out = out.replace(/([.!?]\s+)([a-z])/g, (match, lead, letter) => lead + letter.toUpperCase())
  out = out.replace(/\bi\b/g, 'I')
  return out.trim()
}

const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/g

/** Latin words plus one count per CJK character (whitespace tokenisation fails there). */
export function countTranscriptWords (text) {
  const source = String(text || '')
  const cjk = (source.match(CJK) || []).length
  const words = source.replace(CJK, ' ').trim().split(/\s+/).filter(Boolean).length
  return cjk + words
}
