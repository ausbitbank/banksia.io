import DOMPurify from 'dompurify'
import { IFRAME_SANDBOX, isAllowedEmbedUrl } from './embedHosts'

// Attributes that rendered community descriptions/rules may keep on iframes.
// `data-embed-src`/`data-video-href` are renderer-only markers and are not
// allowed here: community metadata has no embedded-player surface.
const IFRAME_ATTRS = [
  'allowfullscreen',
  'frameborder',
  'allow',
  'scrolling',
  'referrerpolicy',
  'loading',
  'sandbox'
]

let hooksInstalled = false
// DOMPurify hooks are global. Only run these while this module owns the
// sanitize call so post rendering keeps its own data attributes and image hooks.
let sanitizeActive = false

function installIframeGuard () {
  if (hooksInstalled) return
  hooksInstalled = true

  DOMPurify.addHook('uponSanitizeElement', (node, data) => {
    if (!sanitizeActive) return
    if (data.tagName !== 'iframe') return

    const element = /** @type {Element} */ (node)
    const src = element.getAttribute('src') || ''
    // Only absolute https player URLs with the expected path shape pass.
    if (!isAllowedEmbedUrl(src)) element.remove()
  })

  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (!sanitizeActive) return
    // DOMPurify keeps `data-*` attributes by default. These two are renderer
    // markers, not community metadata, so remove them here.
    node.removeAttribute('data-embed-src')
    node.removeAttribute('data-video-href')
    if (node.tagName !== 'IFRAME') return
    node.setAttribute('sandbox', IFRAME_SANDBOX)
    node.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
    node.setAttribute('loading', 'lazy')
  })
}

/**
 * Sanitize HTML that comes from chain metadata (community descriptions and
 * rules) before attaching it as HTML. Allows normal rich-text markup and
 * video embeds from the known hosts only.
 *
 * Kept apart from `safeHtml.js` so pages that only need text helpers do not
 * pay for DOMPurify in the initial bundle.
 */
export function sanitizeRichHtml (html) {
  if (!html || typeof html !== 'string') return ''
  installIframeGuard()

  sanitizeActive = true
  try {
    return DOMPurify.sanitize(html, {
      ADD_TAGS: ['iframe'],
      ADD_ATTR: IFRAME_ATTRS,
      // A form inside a post has no legitimate use and only invites UI redress.
      FORBID_TAGS: ['form'],
      // Return TrustedHTML where the browser supports it. The output still goes
      // through v-html; the type only changes the Trusted Types bookkeeping.
      RETURN_TRUSTED_TYPE: true
    })
  } finally {
    sanitizeActive = false
  }
}
