// Blog newsletter settings.
//
// Banksia does not run an email list. A blog can point its signup form at
// Buttondown's hosted embed endpoint or at any provider's HTTPS form action.
// The settings are public metadata, so they contain no API keys.

export const NEWSLETTER_PROVIDERS = Object.freeze([
  { label: 'Buttondown', value: 'buttondown' },
  { label: 'Custom form', value: 'custom' }
])

const PROVIDER_VALUES = NEWSLETTER_PROVIDERS.map(provider => provider.value)
const BUTTONDOWN_USERNAME_RE = /^[a-z0-9][a-z0-9-]{1,40}$/
const HTTPS_RE = /^https:\/\/[^\s]+$/i

export function defaultNewsletterSettings () {
  return {
    enabled: false,
    provider: 'buttondown',
    username: '',
    actionUrl: '',
    heading: 'Get new posts by email',
    note: 'No spam. Unsubscribe anytime.',
    buttonLabel: 'Subscribe'
  }
}

function text (value, maxLength, fallback = '') {
  const cleaned = String(value === undefined || value === null ? fallback : value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ') // eslint-disable-line no-control-regex
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
  return cleaned
}

/**
 * Normalize public newsletter settings.
 *
 * @returns {{ settings: object, errors: string[] }}
 */
export function normalizeNewsletterSettings (value) {
  const errors = []
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  if (value !== undefined && value !== null && (typeof value !== 'object' || Array.isArray(value))) {
    errors.push('newsletter must be an object')
  }

  const enabled = input.enabled === true
  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') {
    errors.push('newsletter.enabled must be a boolean')
  }

  let provider = String(input.provider || 'buttondown').trim().toLowerCase()
  if (!PROVIDER_VALUES.includes(provider)) {
    errors.push('newsletter.provider must be one of: ' + PROVIDER_VALUES.join(', '))
    provider = 'buttondown'
  }

  let username = String(input.username || '').trim().toLowerCase().replace(/^@+/, '')
  if (username && !BUTTONDOWN_USERNAME_RE.test(username)) {
    errors.push('newsletter.username must be a Buttondown username such as alice')
    username = ''
  }
  if (enabled && provider === 'buttondown' && !username) {
    errors.push('newsletter.username is required for a Buttondown signup')
  }

  let actionUrl = String(input.actionUrl || '').trim()
  if (actionUrl && !HTTPS_RE.test(actionUrl)) {
    errors.push('newsletter.actionUrl must be an https URL')
    actionUrl = ''
  }
  if (enabled && provider === 'custom' && !actionUrl) {
    errors.push('newsletter.actionUrl is required for a custom signup form')
  }

  return {
    settings: {
      enabled,
      provider,
      username,
      actionUrl,
      heading: text(input.heading, 80) || 'Get new posts by email',
      note: input.note === undefined || input.note === null
        ? 'No spam. Unsubscribe anytime.'
        : text(input.note, 160),
      buttonLabel: text(input.buttonLabel, 24) || 'Subscribe'
    },
    errors
  }
}

/** The public form action for the configured provider, or ''. */
export function newsletterActionUrl (settings) {
  if (!settings || settings.enabled !== true) return ''
  if (settings.provider === 'custom') {
    return HTTPS_RE.test(String(settings.actionUrl || '')) ? String(settings.actionUrl).trim() : ''
  }
  const username = String(settings.username || '').trim().toLowerCase()
  return BUTTONDOWN_USERNAME_RE.test(username)
    ? 'https://buttondown.com/api/emails/embed-subscribe/' + username
    : ''
}
