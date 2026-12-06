// Client-side helpers for the import guide.
//
// The email list is the one part of a migration that cannot be recreated from
// the Hive chain, so the import page lets a creator inspect and clean a CSV
// locally. Nothing is uploaded: the file is read in the browser, cleaned, and
// downloaded again for the creator's chosen email provider.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Split one CSV row, honouring double-quoted cells and escaped quotes. */
export function splitCsvRow (line) {
  const cells = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') {
        quoted = false
      } else {
        cell += char
      }
      continue
    }
    if (char === '"') {
      quoted = true
      continue
    }
    if (char === ',') {
      cells.push(cell)
      cell = ''
      continue
    }
    cell += char
  }
  cells.push(cell)
  return cells
}

/**
 * Extract unique, valid email addresses from a CSV or pasted list.
 *
 * Header cells and non-email columns are ignored. Duplicates are counted but
 * not returned. Invalid values are returned separately so the UI can show what
 * was skipped instead of silently losing rows.
 */
export function parseEmailList (text) {
  const raw = String(text || '').replace(/^\uFEFF/, '')
  const seen = new Set()
  const valid = []
  const invalid = []
  let duplicates = 0

  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue
    for (const cell of splitCsvRow(line)) {
      const candidate = cell
        .trim()
        .replace(/^mailto:/i, '')
        .replace(/^['"]|['"]$/g, '')
      if (!candidate || !candidate.includes('@')) continue
      if (!EMAIL_RE.test(candidate)) {
        invalid.push(candidate)
        continue
      }
      const key = candidate.toLowerCase()
      if (seen.has(key)) {
        duplicates++
        continue
      }
      seen.add(key)
      valid.push(candidate)
    }
  }

  return { valid, invalid, duplicates, total: valid.length + invalid.length + duplicates }
}

/** Stable CSV for the cleaned list. */
export function emailListCsv (emails) {
  const rows = ['email'].concat((Array.isArray(emails) ? emails : []).map(value => String(value || '').trim()))
  return rows.join('\n') + '\n'
}
