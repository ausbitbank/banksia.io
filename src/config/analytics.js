// Creator analytics surface constants.

export const ANALYTICS_API = '/api/analytics'
export const ANALYTICS_PLAN = 'analytics'
export const ANALYTICS_PRODUCT = 'banksia-io/banksia-pro'
export const ANALYTICS_PRICE = '1.000 HBD'
export const ANALYTICS_DEFAULT_DAYS = 30

export const ANALYTICS_RANGES = Object.freeze([
  Object.freeze({ id: 7, label: '7 days' }),
  Object.freeze({ id: 30, label: '30 days' }),
  Object.freeze({ id: 90, label: '90 days' })
])

export const ANALYTICS_UNIQUE_NOTE = 'Unique readers are counted from consented first-party events with an anonymised, day-rotating hash. No cookie, account name, raw IP or cross-day identity is stored.'
