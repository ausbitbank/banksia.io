// SQLite event store for first-party analytics.
//
// One row per consented client event or one row per server-side request. Raw
// rows are pruned by age; creator and operator summaries are SQL queries over
// the same table. No visitor identity is stored beyond a daily-rotating hash.

import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const DAY_MS = 24 * 60 * 60 * 1000

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    day TEXT NOT NULL,
    type TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'client',
    owner TEXT,
    post TEXT,
    product TEXT,
    content_type TEXT,
    path TEXT,
    route TEXT,
    ref TEXT,
    country TEXT,
    device TEXT,
    browser TEXT,
    session TEXT,
    visitor TEXT,
    signed_in INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER,
    scroll_pct INTEGER,
    meta TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_events_owner_day ON events (owner, day, type);
  CREATE INDEX IF NOT EXISTS idx_events_day_type ON events (day, type);
  CREATE INDEX IF NOT EXISTS idx_events_post ON events (post);
  CREATE INDEX IF NOT EXISTS idx_events_product ON events (product);
  CREATE INDEX IF NOT EXISTS idx_events_visitor ON events (visitor);
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS cursors (
    file TEXT PRIMARY KEY,
    inode INTEGER NOT NULL DEFAULT 0,
    offset INTEGER NOT NULL DEFAULT 0,
    checked_at TEXT NOT NULL DEFAULT ''
  );
`

const INSERT_EVENT = `
  INSERT INTO events (
    ts, day, type, source, owner, post, product, content_type, path, route,
    ref, country, device, browser, session, visitor, signed_in, duration_ms,
    scroll_pct, meta
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`

/** Open and migrate the analytics database. */
export function openAnalyticsDb (file) {
  if (!file) throw new Error('An analytics database file is required')
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA synchronous = NORMAL')
  db.exec('PRAGMA busy_timeout = 5000')
  db.exec(SCHEMA)
  ensureSalt(db)
  return db
}

export function getSetting (db, key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
  return row && typeof row.value === 'string' ? row.value : ''
}

export function setSetting (db, key, value) {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, String(value))
}

/** The salt used for daily visitor hashes. Generated once and kept in the DB. */
export function ensureSalt (db) {
  const existing = getSetting(db, 'salt')
  if (existing) return existing
  const salt = randomBytes(32).toString('hex')
  setSetting(db, 'salt', salt)
  return salt
}

function nullable (value) {
  return value === undefined || value === null || value === '' ? null : value
}

function rowValues (event) {
  return [
    Number(event.ts) || Date.now(),
    String(event.day || ''),
    String(event.type || 'route_view'),
    String(event.source || 'client'),
    nullable(event.owner),
    nullable(event.post),
    nullable(event.product),
    nullable(event.content_type),
    nullable(event.path),
    nullable(event.route),
    nullable(event.ref),
    nullable(event.country),
    nullable(event.device),
    nullable(event.browser),
    nullable(event.session),
    nullable(event.visitor),
    event.signed_in ? 1 : 0,
    Number.isFinite(Number(event.duration_ms)) ? Number(event.duration_ms) : null,
    Number.isFinite(Number(event.scroll_pct)) ? Number(event.scroll_pct) : null,
    event.meta ? JSON.stringify(event.meta) : null
  ]
}

/** Insert a batch of events in one transaction. */
export function insertEvents (db, events) {
  const list = Array.isArray(events) ? events.filter(Boolean) : []
  if (!list.length) return 0
  const statement = db.prepare(INSERT_EVENT)
  db.exec('BEGIN')
  try {
    for (const event of list) statement.run(...rowValues(event))
    db.exec('COMMIT')
    return list.length
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function pruneEvents (db, retentionDays, now = Date.now()) {
  const days = Math.max(1, Math.min(365, Number(retentionDays) || 90))
  db.prepare('DELETE FROM events WHERE ts < ?').run(now - days * DAY_MS)
}

export function getCursor (db, file) {
  const row = db.prepare('SELECT inode, offset FROM cursors WHERE file = ?').get(file)
  return row ? { inode: Number(row.inode) || 0, offset: Number(row.offset) || 0 } : null
}

export function setCursor (db, file, { inode = 0, offset = 0, checkedAt = '' } = {}) {
  db.prepare(`
    INSERT INTO cursors (file, inode, offset, checked_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(file) DO UPDATE SET inode = excluded.inode, offset = excluded.offset, checked_at = excluded.checked_at
  `).run(String(file), Number(inode) || 0, Number(offset) || 0, String(checkedAt || ''))
}

function dayKey (value) {
  return new Date(value).toISOString().slice(0, 10)
}

export function dayRange (now, days) {
  const span = Math.max(1, Math.min(365, Number(days) || 30))
  const end = new Date(now)
  const start = new Date(Date.UTC(
    end.getUTCFullYear(),
    end.getUTCMonth(),
    end.getUTCDate() - (span - 1)
  ))
  return { from: dayKey(start), to: dayKey(end), days: span }
}

function fillSeries (rows, from, to) {
  const map = new Map((rows || []).map(row => [row.day, row]))
  const out = []
  const start = new Date(from + 'T00:00:00Z')
  const end = new Date(to + 'T00:00:00Z')
  for (const cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const key = cursor.toISOString().slice(0, 10)
    const row = map.get(key)
    out.push({
      day: key,
      views: Number(row && row.views) || 0,
      uniques: Number(row && row.uniques) || 0
    })
  }
  return out
}

const CLIENT_VIEW_TYPES = "('route_view','content_view','product_view')"
const CREATOR_BASE = `source = 'client' AND owner = ? AND day >= ? AND day <= ? AND type IN ${CLIENT_VIEW_TYPES}`

function creatorParams (account, from, to) {
  return [String(account || '').toLowerCase(), from, to]
}

/** Creator dashboard summary, scoped to content owned by one account. */
export function queryCreatorSummary (db, account, {
  days = 30,
  now = Date.now(),
  limit = 10
} = {}) {
  const range = dayRange(now, days)
  const params = creatorParams(account, range.from, range.to)
  const max = Math.max(1, Math.min(50, Number(limit) || 10))

  const totals = db.prepare(`
    SELECT COUNT(*) AS views,
           COUNT(DISTINCT visitor) AS uniques,
           COUNT(DISTINCT session) AS sessions
    FROM events WHERE ${CREATOR_BASE}
  `).get(...params) || {}

  const posts = db.prepare(`
    SELECT post, COUNT(*) AS views, COUNT(DISTINCT visitor) AS uniques
    FROM events
    WHERE ${CREATOR_BASE} AND post IS NOT NULL AND post <> ''
    GROUP BY post ORDER BY views DESC, post LIMIT ?
  `).all(...params, max)

  const products = db.prepare(`
    SELECT product, COUNT(*) AS views, COUNT(DISTINCT visitor) AS uniques
    FROM events
    WHERE ${CREATOR_BASE} AND product IS NOT NULL AND product <> ''
    GROUP BY product ORDER BY views DESC, product LIMIT ?
  `).all(...params, max)

  const pages = db.prepare(`
    SELECT content_type, path, COUNT(*) AS views, COUNT(DISTINCT visitor) AS uniques
    FROM events
    WHERE ${CREATOR_BASE}
      AND (post IS NULL OR post = '')
      AND (product IS NULL OR product = '')
    GROUP BY content_type, path ORDER BY views DESC, path LIMIT ?
  `).all(...params, max)

  const referrers = db.prepare(`
    SELECT COALESCE(NULLIF(ref, ''), 'direct') AS host,
           COUNT(*) AS views
    FROM events WHERE ${CREATOR_BASE}
    GROUP BY host ORDER BY views DESC, host LIMIT ?
  `).all(...params, max)

  const countries = db.prepare(`
    SELECT country, COUNT(*) AS views
    FROM events WHERE ${CREATOR_BASE} AND country IS NOT NULL AND country <> ''
    GROUP BY country ORDER BY views DESC, country LIMIT ?
  `).all(...params, max)

  const devices = db.prepare(`
    SELECT COALESCE(NULLIF(device, ''), 'unknown') AS device, COUNT(*) AS views
    FROM events WHERE ${CREATOR_BASE}
    GROUP BY device ORDER BY views DESC, device LIMIT ?
  `).all(...params, max)

  const series = db.prepare(`
    SELECT day, COUNT(*) AS views, COUNT(DISTINCT visitor) AS uniques
    FROM events WHERE ${CREATOR_BASE}
    GROUP BY day ORDER BY day
  `).all(...params)

  return {
    account: String(account || '').toLowerCase(),
    ...range,
    views: Number(totals.views) || 0,
    uniques: Number(totals.uniques) || 0,
    sessions: Number(totals.sessions) || 0,
    posts,
    products,
    pages,
    referrers,
    countries,
    devices,
    series: fillSeries(series, range.from, range.to)
  }
}

/** Operator summary across every event, including the server log baseline. */
export function queryOperatorSummary (db, {
  days = 30,
  now = Date.now(),
  limit = 20
} = {}) {
  const range = dayRange(now, days)
  const max = Math.max(1, Math.min(100, Number(limit) || 20))
  const params = [range.from, range.to]

  const clientTotals = db.prepare(`
    SELECT COUNT(*) AS views,
           COUNT(DISTINCT visitor) AS visitors,
           COUNT(DISTINCT session) AS sessions,
           SUM(CASE WHEN signed_in = 1 THEN 1 ELSE 0 END) AS signed_in_views
    FROM events
    WHERE source = 'client' AND day >= ? AND day <= ? AND type IN ${CLIENT_VIEW_TYPES}
  `).get(...params) || {}

  const serverTotal = db.prepare(`
    SELECT COUNT(*) AS requests FROM events
    WHERE source = 'server' AND day >= ? AND day <= ?
  `).get(...params) || {}

  const routes = db.prepare(`
    SELECT COALESCE(NULLIF(route, ''), path, 'unknown') AS route, COUNT(*) AS views
    FROM events
    WHERE source = 'client' AND day >= ? AND day <= ? AND type IN ${CLIENT_VIEW_TYPES}
    GROUP BY route ORDER BY views DESC, route LIMIT ?
  `).all(...params, max)

  const types = db.prepare(`
    SELECT type, COUNT(*) AS events
    FROM events WHERE day >= ? AND day <= ?
    GROUP BY type ORDER BY events DESC, type LIMIT ?
  `).all(...params, max)

  const owners = db.prepare(`
    SELECT owner, COUNT(*) AS views
    FROM events
    WHERE source = 'client' AND day >= ? AND day <= ? AND owner IS NOT NULL AND owner <> ''
    GROUP BY owner ORDER BY views DESC, owner LIMIT ?
  `).all(...params, max)

  const countries = db.prepare(`
    SELECT country, COUNT(*) AS views
    FROM events WHERE day >= ? AND day <= ? AND country IS NOT NULL AND country <> ''
    GROUP BY country ORDER BY views DESC, country LIMIT ?
  `).all(...params, max)

  const devices = db.prepare(`
    SELECT COALESCE(NULLIF(device, ''), 'unknown') AS device, COUNT(*) AS views
    FROM events WHERE day >= ? AND day <= ?
    GROUP BY device ORDER BY views DESC, device LIMIT ?
  `).all(...params, max)

  const series = db.prepare(`
    SELECT day,
           SUM(CASE WHEN source = 'client' THEN 1 ELSE 0 END) AS views,
           SUM(CASE WHEN source = 'server' THEN 1 ELSE 0 END) AS server_requests
    FROM events WHERE day >= ? AND day <= ?
    GROUP BY day ORDER BY day
  `).all(...params)

  const map = new Map(series.map(row => [row.day, row]))
  const filled = []
  const start = new Date(range.from + 'T00:00:00Z')
  const end = new Date(range.to + 'T00:00:00Z')
  for (const cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const key = cursor.toISOString().slice(0, 10)
    const row = map.get(key)
    filled.push({
      day: key,
      views: Number(row && row.views) || 0,
      serverRequests: Number(row && row.server_requests) || 0
    })
  }

  return {
    ...range,
    views: Number(clientTotals.views) || 0,
    visitors: Number(clientTotals.visitors) || 0,
    sessions: Number(clientTotals.sessions) || 0,
    signedInViews: Number(clientTotals.signed_in_views) || 0,
    serverRequests: Number(serverTotal.requests) || 0,
    routes,
    types,
    owners,
    countries,
    devices,
    series: filled
  }
}
