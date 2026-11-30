// Custom blog domains.
//
// A custom domain is a paid hosting feature, not a domain registration. The
// owner keeps their registrar and DNS; Banksia serves the same read-only blog
// surface on the hostname after DNS and payment both verify.
//
// The product post is the source of truth for price and recurrence. These
// constants are the safe defaults used when a value is missing or the product
// has not been published yet.

export const CUSTOM_DOMAIN_SELLER = 'banksia-io'
export const CUSTOM_DOMAIN_PRODUCT_PERMLINK = 'custom-domain'
export const CUSTOM_DOMAIN_PRODUCT_REF = CUSTOM_DOMAIN_SELLER + '/' + CUSTOM_DOMAIN_PRODUCT_PERMLINK
export const CUSTOM_DOMAIN_ANNUAL_PRODUCT_PERMLINK = 'custom-domain-annual'
export const CUSTOM_DOMAIN_ANNUAL_PRODUCT_REF = CUSTOM_DOMAIN_SELLER + '/' + CUSTOM_DOMAIN_ANNUAL_PRODUCT_PERMLINK
export const CUSTOM_DOMAIN_PLAN = 'domain'

// The customer points a subdomain at this name. An apex uses A/AAAA records to
// the ingress addresses instead, because most DNS providers cannot put a CNAME
// at the zone root.
export const CUSTOM_DOMAIN_CNAME_TARGET = 'domains.banksia.io'

// Populated by the deploy configuration / control-plane config endpoint. The
// UI never needs these at build time; it asks the control plane.
export const CUSTOM_DOMAIN_INGRESS_IPV4 = Object.freeze([])
export const CUSTOM_DOMAIN_INGRESS_IPV6 = Object.freeze([])

export const CUSTOM_DOMAIN_DEFAULT_PRICE = '3.000 HBD'
export const CUSTOM_DOMAIN_ANNUAL_PRICE = '30.000 HBD'
export const CUSTOM_DOMAIN_RECURRENCE_HOURS = 730
export const CUSTOM_DOMAIN_ANNUAL_PERIOD_HOURS = 8760
// Total monthly payments in one Hive plan. Hive caps a recurrent transfer at
// 730 days, so 24 monthly executions is the maximum. The first month is paid
// with an immediate transfer and the remaining 23 are scheduled.
export const CUSTOM_DOMAIN_EXECUTIONS = 24
export const CUSTOM_DOMAIN_GRACE_HOURS = 24
export const CUSTOM_DOMAIN_CUTOFF_DAYS = 7
// Keep the hostname and certificate alive long enough to serve the suspended
// page. After this window the claim is released and the edge stops renewing.
export const CUSTOM_DOMAIN_RETAIN_DAYS = 30
export const CUSTOM_DOMAIN_MAX_HOSTS_PER_ACCOUNT = 10

export const CUSTOM_DOMAIN_API = '/api/domains'

export const CUSTOM_DOMAIN_PLANS = Object.freeze([
  Object.freeze({
    id: 'monthly',
    label: 'Monthly',
    product: CUSTOM_DOMAIN_PRODUCT_REF,
    price: CUSTOM_DOMAIN_DEFAULT_PRICE,
    periodLabel: 'month',
    oneTime: false
  }),
  Object.freeze({
    id: 'annual',
    label: 'Annual',
    product: CUSTOM_DOMAIN_ANNUAL_PRODUCT_REF,
    price: CUSTOM_DOMAIN_ANNUAL_PRICE,
    periodLabel: 'year',
    oneTime: true
  })
])

export const CUSTOM_DOMAIN_STATUS = Object.freeze({
  PENDING: 'pending',
  ACTIVE: 'active',
  GRACE: 'grace',
  DEGRADED: 'degraded',
  SUSPENDED: 'suspended',
  RELEASED: 'released'
})

export const CUSTOM_DOMAIN_STATUS_LABELS = Object.freeze({
  pending: 'Pending',
  active: 'Active',
  grace: 'Payment due',
  degraded: 'Degraded',
  suspended: 'Suspended',
  released: 'Released'
})

export const CUSTOM_DOMAIN_STATUS_DESCRIPTIONS = Object.freeze({
  pending: 'DNS and the first payment are still being verified.',
  active: 'The custom domain is live and paid.',
  grace: 'The next payment is due. The domain is still live during the 24-hour grace period.',
  degraded: 'The payment is overdue. The blog is still readable with an overdue notice.',
  suspended: 'The grace period has expired. The domain no longer serves the blog.',
  released: 'The domain is no longer attached to this blog.'
})
