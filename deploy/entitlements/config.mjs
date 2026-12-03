// Runtime configuration for the entitlement control plane.
//
// Everything has a safe default except the admin token. A missing seller falls
// back to `banksia-io`; a missing data file falls back to the container path.

import { ENTITLEMENT_PLAN_DEFAULTS } from '../../src/config/entitlementPlans.js'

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

export function createConfig (env = process.env) {
  return {
    seller: text(env.ENTITLEMENTS_SELLER, 'banksia-io').toLowerCase(),
    dataFile: text(env.ENTITLEMENTS_DATA, '/data/entitlements.json'),
    port: number(env.ENTITLEMENTS_PORT, 8786, { min: 1, max: 65535 }),
    host: text(env.ENTITLEMENTS_HOST || env.HOST, '127.0.0.1'),
    adminToken: text(env.ENTITLEMENTS_ADMIN_TOKEN, ''),
    hiveRpcs: list(env.HIVE_RPC_URLS),
    hiveTimeoutMs: number(env.HIVE_RPC_TIMEOUT_MS, 3000, { min: 500, max: 30_000 }),
    tickIntervalMs: number(env.ENTITLEMENTS_TICK_INTERVAL_MS, 5 * 60 * 1000, { min: 30_000, max: 60 * 60 * 1000 }),
    enablePoller: bool(env.ENTITLEMENTS_ENABLE_POLLER, true),
    historyPages: number(env.ENTITLEMENTS_HISTORY_PAGES, 3, { min: 1, max: 10 }),
    historyLimit: number(env.ENTITLEMENTS_HISTORY_LIMIT, 1000, { min: 1, max: 1000 }),
    historyActiveLimit: number(env.ENTITLEMENTS_HISTORY_ACTIVE_LIMIT, 100, { min: 1, max: 1000 }),
    paymentConfirmations: number(env.ENTITLEMENTS_CONFIRMATIONS, 1, { min: 0, max: 20 }),
    minPrice: number(env.ENTITLEMENTS_MIN_PRICE, 0.001, { min: 0.001, max: 10_000 }),
    productTtlMs: number(env.ENTITLEMENTS_PRODUCT_TTL_MS, 5 * 60 * 1000, { min: 10_000, max: 24 * 60 * 60 * 1000 }),
    addGraceMs: number(env.ENTITLEMENTS_ADD_GRACE_MS, 10 * 60 * 1000, { min: 0, max: 24 * 60 * 60 * 1000 }),
    graceHours: number(env.ENTITLEMENTS_GRACE_HOURS, ENTITLEMENT_PLAN_DEFAULTS.graceHours, { min: 0, max: 168 }),
    cutoffDays: number(env.ENTITLEMENTS_CUTOFF_DAYS, ENTITLEMENT_PLAN_DEFAULTS.cutoffDays, { min: 1, max: 60 }),
    retainDays: number(env.ENTITLEMENTS_RETAIN_DAYS, ENTITLEMENT_PLAN_DEFAULTS.retainDays, { min: 0, max: 365 }),
    enabledPlans: list(env.ENTITLEMENTS_ENABLED_PLANS),
    disabledPlans: list(env.ENTITLEMENTS_DISABLED_PLANS),
    logLevel: text(env.ENTITLEMENTS_LOG_LEVEL, 'info')
  }
}
