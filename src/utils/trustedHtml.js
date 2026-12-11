// Trusted Types bridge for the reviewed v-html sites.
//
// The factory is a no-op where the API is unavailable (Firefox, Safari, jsdom).
// In Chromium, `v-html` receives a TrustedHTML value, so the write is not
// treated as an inline-HTML injection once `require-trusted-types-for 'script'`
// is enforced. Only pass already-sanitized markup to this helper: the policy
// name is allowlisted in the CSP so it cannot silently become a second sink.
export const TRUSTED_HTML_POLICY = 'banksia-html'

let policy = null

export function trustedHtml (value) {
  const html = String(value ?? '')
  if (typeof window === 'undefined') return html
  const trustedTypes = /** @type {any} */ (window).trustedTypes
  if (!trustedTypes) return html
  if (!policy) {
    try {
      policy = trustedTypes.createPolicy(TRUSTED_HTML_POLICY, {
        createHTML: input => String(input ?? '')
      })
    } catch {
      return html
    }
  }
  try {
    return policy.createHTML(html)
  } catch {
    return html
  }
}
