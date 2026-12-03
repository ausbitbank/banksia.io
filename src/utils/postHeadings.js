// Table-of-contents helpers for rendered post bodies.
//
// The renderer works on HTML, so headings are collected from the DOM after
// sanitisation. A stable slug plus a per-article dedupe keeps TOC links unique
// even when an author repeats a heading.

export function headingSlug (text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'section'
}

/**
 * Assign ids to h2/h3 nodes and return `{ id, text, level }` in document order.
 * Existing ids are respected when they are unique on the page.
 */
export function collectHeadings (root, prefix = 'post-section-') {
  if (!root || typeof root.querySelectorAll !== 'function') return []
  const used = new Set()
  const headings = []
  for (const node of root.querySelectorAll('h2, h3')) {
    const text = String(node.textContent || '').replace(/\s+/g, ' ').trim()
    if (!text) continue
    const base = prefix + headingSlug(text)
    let id = node.id || base
    if (used.has(id) || !isUniqueId(id, node)) {
      let suffix = 2
      id = base + '-' + suffix
      while (used.has(id) || !isUniqueId(id, node)) {
        suffix += 1
        id = base + '-' + suffix
      }
    }
    node.id = id
    used.add(id)
    headings.push({ id, text, level: Number(node.tagName.slice(1)) || 2 })
  }
  return headings
}

function isUniqueId (id, node) {
  if (typeof document === 'undefined') return true
  const existing = document.getElementById(id)
  return !existing || existing === node
}
