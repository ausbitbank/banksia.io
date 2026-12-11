// Turn Harper's WASM lint objects into plain, transferable records.
//
// Harper spans count Unicode scalar values (code points), while textarea
// selection and JS string slicing count UTF-16 code units. These helpers do the
// conversion once per lint and free the WASM objects afterwards.

import { bestEffort } from 'src/utils/bestEffort'

/** Build a code-point-index -> UTF-16-index lookup for one string. */
export function createCodePointIndex (text) {
  const offsets = [0]
  let codeUnit = 0
  for (const char of text) {
    codeUnit += char.length
    offsets.push(codeUnit)
  }
  const length = offsets.length - 1
  return index => offsets[Math.max(0, Math.min(Number(index) || 0, length))]
}

/**
 * Ranges inside fenced or inline code. Harper is generally good at Markdown,
 * but skipping these avoids noise from code samples and command examples.
 */
export function markdownCodeRanges (text) {
  const ranges = []
  const fence = /(^|\n)(```|~~~)[^\n]*\n[\s\S]*?(?:\n\2|$)/g
  let match
  while ((match = fence.exec(text))) {
    const start = match.index + match[1].length
    ranges.push([start, match.index + match[0].length])
  }
  const inline = /`[^`\n]+`/g
  while ((match = inline.exec(text))) {
    ranges.push([match.index, match.index + match[0].length])
  }
  return ranges
}

function inRanges (start, end, ranges) {
  return ranges.some(([from, to]) => start >= from && end <= to)
}

function shouldSkipProblem (problem) {
  const value = String(problem || '').trim()
  if (!value) return true
  if (/^[@#]/.test(value)) return true
  if (/^https?:\/\//i.test(value)) return true
  if (/^hive-\d+$/i.test(value)) return true
  if (/^[\w.-]+\.(?:io|com|org|dev|net|xyz|app)$/i.test(value)) return true
  return false
}

/**
 * @param {Array} lints Harper Lint objects.
 * @param {string} text The exact source string that was linted.
 * @returns {Array<{message:string,kind:string,problem:string,start:number,end:number,suggestions:Array<{replacement:string,kind:number}>}>}
 */
export function serializeHarperLints (lints, text) {
  const source = String(text || '')
  const toCodeUnit = createCodePointIndex(source)
  const codeRanges = markdownCodeRanges(source)
  const out = []

  for (const lint of lints || []) {
    let span = null
    let suggestionObjects = []
    try {
      span = lint.span()
      const problem = String(lint.get_problem_text() || '')
      const start = toCodeUnit(span.start)
      const end = toCodeUnit(span.end)
      if (end <= start) continue
      if (inRanges(start, end, codeRanges)) continue
      if (shouldSkipProblem(problem)) continue

      suggestionObjects = lint.suggestions() || []
      const suggestions = suggestionObjects.map(suggestion => ({
        replacement: String(suggestion.get_replacement_text() || ''),
        kind: Number(suggestion.kind())
      }))
      out.push({
        message: String(lint.message() || ''),
        kind: String(lint.lint_kind_pretty?.() || ''),
        problem,
        start,
        end,
        suggestions
      })
    } finally {
      bestEffort(() => span?.free?.())
      for (const suggestion of suggestionObjects) {
        bestEffort(() => suggestion.free?.())
      }
      bestEffort(() => lint.free?.())
    }
  }

  return out
}
