// Small, dependency-free helpers for sharing generated PNG cards.
//
// Social intent URLs cannot attach an image directly. The card actions
// therefore download the PNG first (or copy it to the clipboard where the
// browser supports it) and then open the network's composer with the caption
// and link. Discord has no web intent, so it uses the clipboard path.

export const SHARE_NETWORKS = Object.freeze([
  { id: 'x', label: 'X', icon: 'img:/statics/x.svg' },
  { id: 'bluesky', label: 'Bluesky', icon: 'flutter_dash' },
  { id: 'mastodon', label: 'Mastodon', icon: 'img:/statics/mastodon.svg' },
  { id: 'discord', label: 'Discord', icon: 'img:/statics/discord.svg' }
])

function appendUrl (text, url) {
  const message = String(text || '').trim()
  const link = String(url || '').trim()
  if (!link) return message
  if (!message) return link
  return message + '\n\n' + link
}

export function shareIntentUrl (network, { text = '', url = '' } = {}) {
  const message = appendUrl(text, url)
  switch (network) {
    case 'x':
      return 'https://x.com/intent/post?text=' + encodeURIComponent(text) +
        (url ? '&url=' + encodeURIComponent(url) : '')
    case 'bluesky':
      return 'https://bsky.app/intent/compose?text=' + encodeURIComponent(message)
    case 'mastodon':
      return 'https://mastodon.social/share?text=' + encodeURIComponent(message)
    default:
      return ''
  }
}

/** Trigger a browser download for a Blob. Returns false when unavailable. */
export function downloadBlob (blob, filename = 'banksia-card.png') {
  if (!blob || typeof document === 'undefined') return false
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

/** Copy a PNG to the clipboard where the browser supports image items. */
export async function copyImageBlob (blob) {
  if (!blob || typeof navigator === 'undefined') return false
  const clipboard = navigator.clipboard
  if (!clipboard || typeof clipboard.write !== 'function') return false
  if (typeof ClipboardItem === 'undefined') return false
  try {
    await clipboard.write([new ClipboardItem({ 'image/png': blob })])
    return true
  } catch {
    return false
  }
}

/** True when the browser can share files through the native share sheet. */
export function canNativeShareFile (file) {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false
  if (typeof navigator.canShare !== 'function') return false
  try {
    return navigator.canShare({ files: [file] })
  } catch {
    return false
  }
}
