// Calendar reminders for Hive Open Market subscriptions.
//
// The .ics file is generated on the device. No email, push server or account
// data leaves the page.

const REMINDER_MINUTES = 60

function stamp (value) {
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function escapeText (value) {
  return String(value == null ? '' : value)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

export function buildShopRenewalReminder ({
  account = '',
  seller = '',
  amount = '',
  nextPayment = '',
  product = '',
  url = 'https://banksia.io/orders',
  now = new Date()
} = {}) {
  const start = new Date(nextPayment)
  if (!Number.isFinite(start.getTime())) return ''
  const end = new Date(start.getTime() + REMINDER_MINUTES * 60 * 1000)
  const who = seller ? '@' + seller : 'your seller'
  const uid = 'shop-' + (account || 'buyer') + '-' + (seller || 'seller') + '-' +
    start.toISOString().slice(0, 10) + '@banksia.io'
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Banksia//Shop//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + escapeText(uid),
    'DTSTAMP:' + stamp(now),
    'DTSTART:' + stamp(start),
    'DTEND:' + stamp(end),
    'SUMMARY:' + escapeText('Hive Open Market payment to ' + who),
    'DESCRIPTION:' + escapeText(
      (amount ? amount + ' ' : '') +
      'is scheduled to ' + who +
      (product ? ' for ' + product : '') +
      '. Review or cancel at ' + url
    ),
    'URL:' + escapeText(url),
    'BEGIN:VALARM',
    'TRIGGER:-PT60M',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + escapeText('Hive Open Market renewal reminder'),
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n') + '\r\n'
}

export function shopReminderFileName (seller = '') {
  const who = String(seller || 'seller').replace(/[^a-z0-9._-]/gi, '').toLowerCase()
  return 'banksia-shop-renewal-' + who + '.ics'
}
