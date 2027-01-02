// Entitlement plan registry.
//
// A plan is the durable description of one paid capability. The on-chain HOM
// product remains the source of truth for price and recurrence; these defaults
// are used only to publish the product, render it before publishing, and choose
// the lifecycle windows. Adding a monetization surface should mean adding a
// plan here plus one product post, not building another control plane.

import { t } from '../i18n/index.js'

export const ENTITLEMENT_PLAN_DEFAULTS = Object.freeze({
  graceHours: 24,
  cutoffDays: 7,
  retainDays: 30,
  maxPerAccount: 10,
  autoCreate: true
})

export const ENTITLEMENT_PLANS = Object.freeze([
  Object.freeze({
    kind: 'custom_domain',
    get label () { return t('plan.customDomain.label') },
    get description () { return t('plan.customDomain.description') },
    enabled: true,
    subjectType: 'host',
    products: Object.freeze([
      Object.freeze({ ref: 'banksia-io/custom-domain', oneTime: false }),
      Object.freeze({ ref: 'banksia-io/custom-domain-annual', oneTime: true })
    ]),
    defaultProduct: 'banksia-io/custom-domain',
    price: '3.000 HBD',
    recurrenceHours: 730,
    graceHours: 24,
    cutoffDays: 7,
    retainDays: 30,
    maxPerAccount: 10,
    // DNS and the on-chain blog declaration are verified by the existing
    // custom-domain control plane. This service records the money and waits for
    // that plane to open the gate.
    autoCreate: false
  }),
  Object.freeze({
    kind: 'vault_relay',
    get label () { return t('plan.vaultRelay.label') },
    get description () { return t('plan.vaultRelay.description') },
    enabled: true,
    subjectType: 'account',
    products: Object.freeze([
      Object.freeze({ ref: 'banksia-io/relay-service', oneTime: false })
    ]),
    defaultProduct: 'banksia-io/relay-service',
    price: '5.000 HBD',
    recurrenceHours: 730,
    graceHours: 72,
    cutoffDays: 7,
    retainDays: 7,
    maxPerAccount: 3,
    autoCreate: true
  }),
  Object.freeze({
    kind: 'analytics',
    get label () { return t('plan.analytics.label') },
    get description () { return t('plan.analytics.description') },
    enabled: true,
    subjectType: 'account',
    products: Object.freeze([
      Object.freeze({ ref: 'banksia-io/banksia-pro', oneTime: true })
    ]),
    defaultProduct: 'banksia-io/banksia-pro',
    price: '1.000 HBD',
    recurrenceHours: 730,
    graceHours: 72,
    cutoffDays: 14,
    retainDays: 30,
    maxPerAccount: 1,
    autoCreate: true
  }),
  // Example plan: disabled until an operator publishes the product and flips
  // `enabled` (or lists the kind in ENTITLEMENTS_ENABLED_PLANS).
  Object.freeze({
    kind: 'alerts',
    get label () { return t('plan.alerts.label') },
    get description () { return t('plan.alerts.description') },
    enabled: false,
    subjectType: 'account',
    products: Object.freeze([
      Object.freeze({ ref: 'banksia-io/alerts', oneTime: false })
    ]),
    defaultProduct: 'banksia-io/alerts',
    price: '3.000 HBD',
    recurrenceHours: 730,
    graceHours: 72,
    cutoffDays: 14,
    retainDays: 30,
    maxPerAccount: 1,
    autoCreate: true
  })
])

/** One enabled plan by kind, or null. */
export function getEntitlementPlan (kind) {
  const wanted = String(kind || '').trim().toLowerCase()
  return ENTITLEMENT_PLANS.find(plan => plan.kind === wanted && plan.enabled !== false) || null
}

/** Every enabled plan. */
export function listEntitlementPlans () {
  return ENTITLEMENT_PLANS.filter(plan => plan.enabled !== false)
}
