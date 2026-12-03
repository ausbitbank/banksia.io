// Runtime configuration for the analytics collector.

const MAX_DAYS = 90

const DEFAULT_LOGS = [
  '/var/log/nginx/banksia.io.access.log',
  '/var/log/nginx/banksia.blog.access.log'
]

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
  const logFiles = list(env.ANALYTICS_LOG_FILES)
  return {
    dataFile: text(env.ANALYTICS_DATA, '/data/analytics.sqlite'),
    port: number(env.ANALYTICS_PORT, 8787, { min: 1, max: 65535 }),
    host: text(env.ANALYTICS_HOST || env.HOST, '127.0.0.1'),
    adminToken: text(env.ANALYTICS_ADMIN_TOKEN, ''),
    logFiles: logFiles.length ? logFiles : DEFAULT_LOGS,
    domainsFile: text(env.ANALYTICS_DOMAINS_FILE, '/var/lib/banksia-custom-domains/domains.json'),
    entitlementsFile: text(env.ANALYTICS_ENTITLEMENTS_FILE, '/var/lib/banksia/entitlements.json'),
    allowAccounts: list(env.ANALYTICS_ALLOW_ACCOUNTS).map(item => item.toLowerCase()),
    plan: text(env.ANALYTICS_PLAN, 'analytics').toLowerCase(),
    retentionDays: number(env.ANALYTICS_RETENTION_DAYS, 90, { min: 1, max: 365 }),
    maxDays: number(env.ANALYTICS_MAX_DAYS, MAX_DAYS, { min: 1, max: 365 }),
    tickIntervalMs: number(env.ANALYTICS_TICK_INTERVAL_MS, 60_000, { min: 10_000, max: 3_600_000 }),
    enablePoller: bool(env.ANALYTICS_ENABLE_POLLER, true),
    backfill: bool(env.ANALYTICS_BACKFILL, false),
    maxBytesPerTick: number(env.ANALYTICS_MAX_BYTES_PER_TICK, 2 * 1024 * 1024, { min: 65_536, max: 64 * 1024 * 1024 }),
    collectBodyLimit: number(env.ANALYTICS_COLLECT_BODY_LIMIT, 32 * 1024, { min: 4096, max: 256 * 1024 }),
    collectRateLimit: number(env.ANALYTICS_COLLECT_RATE_LIMIT, 240, { min: 30, max: 5000 }),
    operatorAccounts: list(env.ANALYTICS_OPERATOR_ACCOUNTS).length
      ? list(env.ANALYTICS_OPERATOR_ACCOUNTS).map(item => item.toLowerCase().replace(/^@/, ''))
      : ['ausbitbank', 'banksia-io'],
    operatorChallengeTtlMs: number(env.ANALYTICS_OPERATOR_CHALLENGE_TTL_MS, 5 * 60 * 1000, { min: 60_000, max: 15 * 60 * 1000 }),
    operatorSessionTtlMs: number(env.ANALYTICS_OPERATOR_SESSION_TTL_MS, 30 * 60 * 1000, { min: 60_000, max: 8 * 60 * 60 * 1000 }),
    hiveRpcs: list(env.HIVE_RPC_URLS),
    hiveTimeoutMs: number(env.HIVE_RPC_TIMEOUT_MS, 3000, { min: 500, max: 30_000 }),
    logLevel: text(env.ANALYTICS_LOG_LEVEL, 'info')
  }
}
