// The build paints a pre-hydration LCP image and title into the first HTML.
// Both are absolutely positioned above the app, so they must be removed once
// Vue owns the document or they cover routes whose content has no positioned
// background (for example `/browse` and `@account/wallet`).
export function clearLcpShell (doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return
  for (const id of ['lcp-shell', 'lcp-copy']) {
    const node = doc.getElementById(id)
    if (node && typeof node.remove === 'function') node.remove()
  }
}
