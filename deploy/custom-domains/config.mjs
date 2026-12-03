// Runtime configuration for the custom-domain control plane.
//
// Everything has a safe default except the admin token and the ingress
// addresses. A missing ingress address disables A/AAAA matching, so an apex
// cannot be verified until the operator supplies it.

import {
  CUSTOM_DOMAIN_ANNUAL_PRODUCT_REF,
  CUSTOM_DOMAIN_CNAME_TARGET,
  CUSTOM_DOMAIN_CUTOFF_DAYS,
  CUSTOM_DOMAIN_EXECUTIONS,
  CUSTOM_DOMAIN_GRACE_HOURS,
  CUSTOM_DOMAIN_MAX_HOSTS_PER_ACCOUNT,
  CUSTOM_DOMAIN_PRODUCT_REF,
  CUSTOM_DOMAIN_RECURRENCE_HOURS,
  CUSTOM_DOMAIN_RETAIN_DAYS,
  CUSTOM_DOMAIN_SELLER
} from '../../src/config/customDomains.js'

function text (value, fallback = '') {
  const result = String(value === undefined || value === null ? '' : value).trim()
  return result || fallback
}

function number (value, fallback, { min = -Infinity, max = Infinity } = {}) {
  const result = Number(value)
  if (!Number.isFinite(result)) return fallback
  return Math.max(min, Math.min(max, result))
}

function list (value) {
  if (Array.isArray(value)) return value.map(item => String(item || '').trim()).filter(Boolean)
  return String(value || '').split(',').map(item => item.trim()).filter(Boolean)
}

function bool (value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback
  return value === true || value === '1' || String(value).toLowerCase() === 'true'
}

function mode (value, fallback = 'off') {
  const text = String(value || '').trim().toLowerCase()
  return ['off', 'shadow', 'authoritative'].includes(text) ? text : fallback
}

export function createConfig (env = process.env) {
  return {
    seller: text(env.CUSTOM_DOMAIN_SELLER, CUSTOM_DOMAIN_SELLER).toLowerCase(),
    productRef: text(env.CUSTOM_DOMAIN_PRODUCT, CUSTOM_DOMAIN_PRODUCT_REF).toLowerCase(),
    annualProductRef: text(env.CUSTOM_DOMAIN_ANNUAL_PRODUCT, CUSTOM_DOMAIN_ANNUAL_PRODUCT_REF).toLowerCase(),
    cnameTarget: text(env.CUSTOM_DOMAIN_CNAME_TARGET, CUSTOM_DOMAIN_CNAME_TARGET).toLowerCase(),
    ingressIpv4: list(env.CUSTOM_DOMAIN_INGRESS_IPV4),
    ingressIpv6: list(env.CUSTOM_DOMAIN_INGRESS_IPV6),
    recurrenceHours: number(env.CUSTOM_DOMAIN_RECURRENCE_HOURS, CUSTOM_DOMAIN_RECURRENCE_HOURS, { min: 24, max: 8760 }),
    executions: number(env.CUSTOM_DOMAIN_EXECUTIONS, CUSTOM_DOMAIN_EXECUTIONS, { min: 2, max: 120 }),
    graceHours: number(env.CUSTOM_DOMAIN_GRACE_HOURS, CUSTOM_DOMAIN_GRACE_HOURS, { min: 0, max: 168 }),
    cutoffDays: number(env.CUSTOM_DOMAIN_CUTOFF_DAYS, CUSTOM_DOMAIN_CUTOFF_DAYS, { min: 1, max: 60 }),
    retainDays: number(env.CUSTOM_DOMAIN_RETAIN_DAYS, CUSTOM_DOMAIN_RETAIN_DAYS, { min: 0, max: 365 }),
    maxHostsPerAccount: number(env.CUSTOM_DOMAIN_MAX_HOSTS_PER_ACCOUNT, CUSTOM_DOMAIN_MAX_HOSTS_PER_ACCOUNT, { min: 1, max: 100 }),
    minPrice: number(env.CUSTOM_DOMAIN_MIN_PRICE, 0.001, { min: 0.001, max: 10000 }),
    historyPages: number(env.CUSTOM_DOMAIN_HISTORY_PAGES, 3, { min: 1, max: 10 }),
    historyLimit: number(env.CUSTOM_DOMAIN_HISTORY_LIMIT, 1000, { min: 1, max: 1000 }),
    historyActiveLimit: number(env.CUSTOM_DOMAIN_HISTORY_ACTIVE_LIMIT, 100, { min: 1, max: 1000 }),
    paymentConfirmations: number(env.CUSTOM_DOMAIN_CONFIRMATIONS, 1, { min: 0, max: 20 }),
    productTtlMs: number(env.CUSTOM_DOMAIN_PRODUCT_TTL_MS, 5 * 60 * 1000, { min: 10_000, max: 24 * 60 * 60 * 1000 }),
    dnsIntervalMs: number(env.CUSTOM_DOMAIN_DNS_INTERVAL_MS, 30 * 60 * 1000, { min: 60_000, max: 24 * 60 * 60 * 1000 }),
    onchainIntervalMs: number(env.CUSTOM_DOMAIN_ONCHAIN_INTERVAL_MS, 6 * 60 * 60 * 1000, { min: 60_000, max: 7 * 24 * 60 * 60 * 1000 }),
    // The entitlement service is the new billing ledger. `off` keeps the
    // current control plane authoritative; `shadow` only compares;
    // `authoritative` overlays paid-through and price from the entitlement.
    entitlementsMode: mode(env.CUSTOM_DOMAIN_ENTITLEMENTS_MODE, 'off'),
    entitlementsUrl: text(env.CUSTOM_DOMAIN_ENTITLEMENTS_URL, 'http://127.0.0.1:8786'),
    entitlementsToken: text(env.CUSTOM_DOMAIN_ENTITLEMENTS_TOKEN, ''),
    entitlementsTimeoutMs: number(env.CUSTOM_DOMAIN_ENTITLEMENTS_TIMEOUT_MS, 3000, { min: 500, max: 30_000 }),
    entitlementsShadowGraceMs: number(env.CUSTOM_DOMAIN_ENTITLEMENTS_SHADOW_GRACE_MS, 10 * 60 * 1000, { min: 0, max: 60 * 60 * 1000 }),
    tickIntervalMs: number(env.CUSTOM_DOMAIN_TICK_INTERVAL_MS, 5 * 60 * 1000, { min: 30_000, max: 60 * 60 * 1000 }),
    addGraceMs: number(env.CUSTOM_DOMAIN_ONCHAIN_RELEASE_GRACE_MS, 10 * 60 * 1000, { min: 0, max: 24 * 60 * 60 * 1000 }),
    dataFile: text(env.CUSTOM_DOMAIN_DATA, '/data/domains.json'),
    port: number(env.CUSTOM_DOMAIN_PORT, 8784, { min: 1, max: 65535 }),
    askPort: number(env.CUSTOM_DOMAIN_ASK_PORT, 8785, { min: 1, max: 65535 }),
    host: text(env.CUSTOM_DOMAIN_HOST || env.HOST, '127.0.0.1'),
    adminToken: text(env.CUSTOM_DOMAIN_ADMIN_TOKEN, ''),
    hiveRpcs: list(env.HIVE_RPC_URLS),
    hiveTimeoutMs: number(env.HIVE_RPC_TIMEOUT_MS, 3000, { min: 500, max: 30_000 }),
    dnsTimeoutMs: number(env.CUSTOM_DOMAIN_DNS_TIMEOUT_MS, 5000, { min: 500, max: 30_000 }),
    enablePoller: bool(env.CUSTOM_DOMAIN_POLLER, true),
    logLevel: text(env.CUSTOM_DOMAIN_LOG_LEVEL, 'info')
  }
}
