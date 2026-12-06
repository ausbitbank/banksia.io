/**
 * Lightweight Banksia Vault detection for post cards and feeds.
 *
 * The full crypto/metadata modules are lazy-loaded only when a post actually
 * carries `banksia_vault`. This helper parses the same JSON shape without
 * pulling WebCrypto or the blog services into every feed card.
 */
export function vaultSummary (value) {
  let root = value
  if (typeof root === 'string') {
    try { root = JSON.parse(root) } catch { return null }
  }
  if (!root || typeof root !== 'object' || Array.isArray(root)) return null
  const meta = root.banksia_vault
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null
  if (meta.mode !== 'section' && meta.mode !== 'post') return null
  if (meta.v === 2) {
    if (!Array.isArray(meta.sections) || !meta.sections.length) return null
    return { mode: meta.mode, sections: true }
  }
  if (meta.v !== 1) return null
  return { mode: meta.mode }
}
