// Calendar reminders for Vault memberships.
//
// A recurring transfer is scheduled on Hive, but readers still benefit from a
// local reminder they control. The reminder is a plain RFC 5545 VCALENDAR built
// in the browser; no server, email address or tracking is involved.

const REMINDER_MINUTES = 30

function pad (value) {
  return String(value).padStart(2, '0')
}

/** UTC timestamp in the iCalendar `YYYYMMDDTHHMMSSZ` form. */
export function reminderStamp (date) {
  const value = date instanceof Date ? date : new Date(date)
  if (!Number.isFinite(value.getTime())) return ''
  return value.getUTCFullYear() + pad(value.getUTCMonth() + 1) + pad(value.getUTCDate()) +
    'T' + pad(value.getUTCHours()) + pad(value.getUTCMinutes()) + pad(value.getUTCSeconds()) + 'Z'
}

function escapeText (value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

/**
 * Build a single renewal/expiry reminder.
 *
 * `nextPayment` wins; `accessUntil` is the fallback for a plan with no open
 * recurring transfer. Returns '' when neither is a valid date.
 */
export function buildRenewalReminder ({
  account = '',
  author = '',
  amount = '',
  nextPayment = '',
  accessUntil = '',
  url = 'https://banksia.io/subscriptions',
  now = new Date()
} = {}) {
  const start = new Date(nextPayment || accessUntil)
  if (!Number.isFinite(start.getTime())) return ''
  const end = new Date(start.getTime() + REMINDER_MINUTES * 60 * 1000)
  const when = nextPayment ? 'payment' : 'access end'
  const title = 'Banksia membership ' + when + ': @' + (author || 'creator')
  const description = (nextPayment
    ? 'A membership payment of ' + (amount || 'your plan amount') + ' to @' + (author || 'the creator') + ' is scheduled.'
    : 'Your membership access to @' + (author || 'the creator') + ' ends.') +
    ' Review it at ' + url
  const uid = 'vault-' + (account || 'reader') + '-' + (author || 'creator') + '-' +
    start.toISOString().slice(0, 10) + '@banksia.io'

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Banksia//Vault//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + uid,
    'DTSTAMP:' + reminderStamp(now),
    'DTSTART:' + reminderStamp(start),
    'DTEND:' + reminderStamp(end),
    'SUMMARY:' + escapeText(title),
    'DESCRIPTION:' + escapeText(description),
    'URL:' + escapeText(url),
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + escapeText(title),
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n')
}
