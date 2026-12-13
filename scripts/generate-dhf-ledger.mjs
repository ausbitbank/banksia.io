#!/usr/bin/env node
// Build the DHF payout ledger snapshot used by /proposals.
//
// The chain keeps the current state of each proposal, not a payment ledger. The
// real "where did the money go" answer lives in proposal_pay virtual
// operations. HafSQL indexes those operations, so this script asks the public
// database for aggregate totals and writes a small JSON file the SPA can load
// without a runtime HAF dependency.
//
// The first run (or `--full`) rebuilds from Hive genesis. Later runs are
// incremental: the snapshot stores a payment/transfer watermark, and the next
// run reads only rows after it. A daily run therefore touches a few hundred new
// payouts instead of the full ~800k-row history.
//
// Usage:
//   PSQL_BIN=/usr/bin/psql node scripts/generate-dhf-ledger.mjs
//   PSQL_BIN=/usr/bin/psql node scripts/generate-dhf-ledger.mjs --full
//
// Connection defaults match the public HafSQL node. Override with HAFSQL_* env
// vars when running against a private mirror. The snapshot is intentionally
// committed: a normal build must not depend on the public database being up.
//
// Credit: HafSQL is built and maintained by @mahdiyari. The public database is
// funded through DHF proposals; see /proposals?search=mahdiyari.

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { categoryForProposal } from './lib/dhf-categories.mjs'
import {
  DHF_CREDIT,
  finalizeLedger,
  mergePaymentDeltas,
  round,
  validateLedger
} from './lib/dhf-ledger-merge.mjs'

const HIVE_GENESIS_BLOCK = 41818753
const HIVE_GENESIS_DATE = '2020-03-20'
const DAY_MS = 24 * 60 * 60 * 1000

// First block at/after 1 January. Hive produces roughly 10.5M blocks a year;
// these anchors keep the yearly aggregation an indexed range scan instead of a
// full timestamp scan on the shared public node. Add the next anchor each year
// (or run the date lookup once and paste it here).
const YEAR_ANCHORS = [
  { year: 2020, block: HIVE_GENESIS_BLOCK },
  { year: 2021, block: 50043806 },
  { year: 2022, block: 60532107 },
  { year: 2023, block: 71020597 },
  { year: 2024, block: 81520247 },
  { year: 2025, block: 92042658 },
  { year: 2026, block: 102538926 }
]

const HOST = process.env.HAFSQL_HOST || 'hafsql-sql.mahdiyari.info'
const PORT = process.env.HAFSQL_PORT || '5432'
const DATABASE = process.env.HAFSQL_DB || 'haf_block_log'
const USER = process.env.HAFSQL_USER || 'hafsql_public'
const PASSWORD = process.env.HAFSQL_PASSWORD || 'hafsql_public'
const PSQL = process.env.PSQL_BIN || 'psql'
const OUT = resolve(process.cwd(), process.env.DHF_LEDGER_OUT || 'public/data/dhf-ledger.json')

function psql (sql) {
  return execFileSync(PSQL, [
    '-h', HOST,
    '-p', PORT,
    '-U', USER,
    '-d', DATABASE,
    '-v', 'ON_ERROR_STOP=1',
    '-qAt',
    '-c', sql
  ], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: {
      ...process.env,
      PGPASSWORD: PASSWORD,
      PGSSLMODE: 'disable',
      PGCONNECT_TIMEOUT: process.env.PGCONNECT_TIMEOUT || '20'
    }
  }).trim()
}

function queryJson (sql) {
  const text = psql(sql)
  if (!text) return null
  return JSON.parse(text)
}

// Operation ids are above Number.MAX_SAFE_INTEGER. Keep them as decimal
// strings so a watermark never rounds and skips/repeats a payout.
function sqlId (value) {
  const text = String(value ?? '').trim()
  if (!/^\d+$/.test(text)) throw new Error('Invalid operation id: ' + text)
  return text
}

function opCutoffForBlock (block) {
  const value = psql(
    'select min(id) from hafsql.haf_operations where block_num = ' + Number(block)
  ).trim()
  return /^\d+$/.test(value) ? value : null
}

function resolveYearAnchor (year, approximateBlock) {
  const block = Number(psql(`
    select min(block_num)
    from hafsql.haf_blocks
    where block_num between ${approximateBlock - 2_000_000} and ${approximateBlock + 2_000_000}
      and timestamp >= '${year}-01-01'
  `))
  return Number.isFinite(block) && block > 0 ? block : null
}

function parseUtc (value) {
  if (!value) return null
  const text = String(value)
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : null
}

function totalDays (start, end) {
  const from = parseUtc(start)
  const to = parseUtc(end)
  if (from === null || to === null) return 0
  return Math.max(0, Math.ceil((to - from) / DAY_MS))
}

function fetchMetadata () {
  return queryJson(`
    select json_agg(row_to_json(t)) from (
      select cp.proposal_id as id,
             ca.name as creator,
             ra.name as receiver,
             cp.subject,
             cp.permlink,
             cp.start_date,
             cp.end_date,
             cp.daily_pay / 1000.0 as daily_pay_hbd,
             cp.removed
      from hafbe_app.current_proposals cp
      join hafbe_app.accounts_view ca on ca.id = cp.creator_id
      join hafbe_app.accounts_view ra on ra.id = cp.receiver_id
    ) t
  `) || []
}

/**
 * Capture the newest payment and its chain timestamp *before* reading data.
 * Every query is bounded by this source_op, so a payout that lands mid-run is
 * picked up by the next incremental run instead of being counted twice.
 */
function fetchPaymentHead (after = null) {
  const sourceOp = psql('select max(source_op) from hafbe_app.proposal_payments').trim()
  if (!/^\d+$/.test(sourceOp)) return null
  // A no-change incremental run only needs the max, not its block/timestamp.
  if (after && BigInt(sourceOp) <= BigInt(after)) {
    return { sourceOp, paidAt: null, block: null }
  }
  const row = queryJson(`
    select json_build_object(
      'paidAt', to_char(timestamp, 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'block', block_num
    )
    from hafsql.haf_operations
    where id = ${sourceOp}
  `)
  return {
    sourceOp,
    paidAt: row?.paidAt || null,
    block: row?.block || null
  }
}



function fullProposalRows (cutoff, upper) {
  const rows = queryJson(`
    select json_agg(row_to_json(t)) from (
      select cp.proposal_id as id,
             ca.name as creator,
             ra.name as receiver,
             cp.subject,
             cp.permlink,
             cp.start_date,
             cp.end_date,
             cp.daily_pay / 1000.0 as daily_pay_hbd,
             cp.removed,
             pp.paid_hbd
      from hafbe_app.current_proposals cp
      join hafbe_app.accounts_view ca on ca.id = cp.creator_id
      join hafbe_app.accounts_view ra on ra.id = cp.receiver_id
      join (
        select p.proposal_id,
               sum(case when o.body->'value'->>'payment' like '%HIVE' then 0 else p.amount end) / 1000.0 as paid_hbd,
               sum(case when o.body->'value'->>'payment' like '%HIVE' then p.amount else 0 end) / 1000.0 as paid_hive
        from hafbe_app.proposal_payments p
        join hafsql.haf_operations o on o.id = p.source_op
        where p.source_op >= ${cutoff}
          and p.source_op <= ${upper}
        group by p.proposal_id
      ) pp on pp.proposal_id = cp.proposal_id
      order by pp.paid_hbd desc, pp.paid_hive desc
    ) t
  `) || []

  return rows.map(row => {
    const dailyPay = round(row.daily_pay_hbd)
    const paid = round(row.paid_hbd)
    const paidHive = round(row.paid_hive)
    const days = totalDays(row.start_date, row.end_date)
    const isReturn = Number(row.id) === 0
    const isStabilizer = String(row.receiver || '').toLowerCase() === 'hbdstabilizer'
    const flags = { isReturn, isStabilizer }
    return {
      id: Number(row.id),
      creator: row.creator,
      receiver: row.receiver,
      subject: row.subject,
      permlink: row.permlink,
      startDate: row.start_date,
      endDate: row.end_date,
      dailyPayHbd: dailyPay,
      requestedHbd: isReturn ? 0 : round(dailyPay * days),
      paidHbd: paid,
      paidHive,
      // A HIVE-only haircut payout has no HBD-per-day rate to derive days from.
      fundedDays: paid > 0 && dailyPay > 0 ? round(Math.min(days, paid / dailyPay), 1) : null,
      totalDays: days,
      removed: Boolean(row.removed),
      ...flags,
      category: isReturn || isStabilizer ? null : categoryForProposal(row.id, row.receiver)
    }
  })
}

function fullYearRows (anchors, upper) {
  const scans = anchors.map((anchor, index) => {
    const next = anchors[index + 1]
    const bound = next
      ? ' and source_op < ' + next.cutoff
      : ' and source_op <= ' + upper
    return `select ${anchor.year} as year, p.proposal_id,
                   case when o.body->'value'->>'payment' like '%HIVE' then 'HIVE' else 'HBD' end as symbol,
                   p.amount
            from hafbe_app.proposal_payments p
            join hafsql.haf_operations o on o.id = p.source_op
            where p.source_op >= ${anchor.cutoff}${bound}`
  }).join('\nunion all\n')

  return queryJson(`
    select json_agg(row_to_json(t)) from (
      select year, proposal_id,
             sum(case when symbol = 'HBD' then amount else 0 end) / 1000.0 as paid_hbd,
             sum(case when symbol = 'HIVE' then amount else 0 end) / 1000.0 as paid_hive
      from (
        ${scans}
      ) x
      group by 1, 2
      order by 1, 2
    ) t
  `) || []
}

function fullStabilizerReturns () {
  return queryJson(`
    select json_build_object(
      'returnedHbd', coalesce(sum(amount) filter (where symbol = 'HBD'), 0),
      'returnedHive', coalesce(sum(amount) filter (where symbol = 'HIVE'), 0),
      'maxId', coalesce(max(id), 0)::text
    )
    from hafsql.operation_transfer_table
    where from_account = 'hbdstabilizer'
      and to_account = 'hive.fund'
  `) || { returnedHbd: 0, returnedHive: 0, maxId: '0' }
}

function runFull (reason) {
  const head = fetchPaymentHead()
  if (!head) throw new Error('No proposal_payments found on HafSQL')

  const metadata = fetchMetadata()
  const cutoff = opCutoffForBlock(HIVE_GENESIS_BLOCK)
  if (!cutoff) throw new Error('Could not resolve the Hive genesis operation cutoff')

  const anchors = []
  for (const anchor of YEAR_ANCHORS) {
    const opCutoff = opCutoffForBlock(anchor.block)
    if (opCutoff) anchors.push({ year: anchor.year, block: anchor.block, cutoff: opCutoff })
  }
  const currentYear = new Date().getUTCFullYear()
  if (anchors.length && !anchors.some(anchor => anchor.year === currentYear)) {
    const last = anchors[anchors.length - 1]
    const block = resolveYearAnchor(currentYear, (last.block || HIVE_GENESIS_BLOCK) + 10_500_000)
    const opCutoff = block ? opCutoffForBlock(block) : null
    if (opCutoff) anchors.push({ year: currentYear, block, cutoff: opCutoff })
  }
  anchors.sort((a, b) => a.year - b.year)

  const byProposal = fullProposalRows(cutoff, head.sourceOp)
  const proposalKinds = new Map(byProposal.map(row => [row.id, row]))
  const yearTotals = new Map()
  for (const row of fullYearRows(anchors, head.sourceOp)) {
    const meta = proposalKinds.get(Number(row.proposal_id))
    if (!meta || meta.isReturn || meta.isStabilizer) continue
    const year = Number(row.year)
    const entry = yearTotals.get(year) || { paidHbd: 0, paidHive: 0 }
    entry.paidHbd += Number(row.paid_hbd) || 0
    entry.paidHive += Number(row.paid_hive) || 0
    yearTotals.set(year, entry)
  }
  const byYear = [...yearTotals.entries()].map(([year, row]) => ({
    year,
    paidHbd: round(row.paidHbd),
    paidHive: round(row.paidHive)
  }))
  const stabilizer = fullStabilizerReturns()
  const generatedAt = new Date().toISOString()

  const ledger = finalizeLedger({
    byProposal,
    byYear,
    stabilizer,
    proposalsCreated: metadata.length,
    generatedAt,
    watermark: {
      sourceOp: head.sourceOp,
      paidAt: head.paidAt,
      block: head.block,
      transferId: stabilizer.maxId || '0'
    },
    periodFrom: HIVE_GENESIS_DATE,
    credit: DHF_CREDIT
  })

  return {
    ledger,
    mode: 'full',
    changed: true,
    reason,
    stats: {
      paymentGroups: byProposal.length,
      grantsHbd: ledger.totals.grantsHbd,
      grantsHive: ledger.totals.grantsHive
    }
  }
}

function categorySignature (ledger) {
  const proposals = (ledger?.byProposal || [])
    .map(row => `${row.id}:${row.category || ''}`)
    .sort()
    .join('|')
  const receivers = (ledger?.byReceiver || [])
    .map(row => `${row.account}:${row.category || ''}`)
    .sort()
    .join('|')
  return proposals + '||' + receivers
}

function runIncremental (previous) {
  const old = previous.watermark || {}
  const oldSourceOp = sqlId(old.sourceOp)
  const oldTransferId = sqlId(old.transferId || '0')

  // Capture the newest payment before reading deltas, then bound the delta by
  // it. A payout that lands mid-run is picked up next time, never counted twice.
  const head = fetchPaymentHead(oldSourceOp)
  const newSourceOp = head?.sourceOp || oldSourceOp
  const hasNewPayments = BigInt(newSourceOp) > BigInt(oldSourceOp)

  // One query returns both the returned totals and the new transfer watermark.
  // The sum and max(id) come from the same statement snapshot.
  const transferDelta = queryJson(`
    select json_build_object(
      'returnedHbd', coalesce(sum(amount) filter (where symbol = 'HBD'), 0),
      'returnedHive', coalesce(sum(amount) filter (where symbol = 'HIVE'), 0),
      'maxId', coalesce(max(id), 0)::text
    )
    from hafsql.operation_transfer_table
    where id > ${oldTransferId}
      and from_account = 'hbdstabilizer'
      and to_account = 'hive.fund'
  `) || { returnedHbd: 0, returnedHive: 0, maxId: '0' }

  const newTransferId = String(transferDelta.maxId || '0') === '0' ? oldTransferId : String(transferDelta.maxId)
  const hasNewTransfers = BigInt(newTransferId) > BigInt(oldTransferId)

  if (!hasNewPayments && !hasNewTransfers) {
    const recategorised = mergePaymentDeltas(previous, {
      payments: [],
      years: [],
      transfers: {},
      metadata: [],
      proposalsCreated: previous.totals?.proposalsCreated,
      generatedAt: new Date().toISOString(),
      watermark: previous.watermark
    })
    if (categorySignature(previous) !== categorySignature(recategorised)) {
      return {
        ledger: recategorised,
        mode: 'incremental',
        changed: true,
        reason: 'category mapping changed',
        stats: {}
      }
    }
    return { ledger: previous, mode: 'incremental', changed: false, stats: {} }
  }

  const metadata = fetchMetadata()

  // One grouped delta query provides both the per-proposal total and the
  // per-year rows. New payouts are a few hundred rows on a normal day.
  const deltaRows = hasNewPayments
    ? queryJson(`
        select json_agg(row_to_json(t)) from (
          select p.proposal_id as "proposalId",
                 o.body->'value'->>'receiver' as receiver,
                 extract(year from o.timestamp)::int as year,
                 sum(case when o.body->'value'->>'payment' like '%HIVE' then 0 else p.amount end) / 1000.0 as "paidHbd",
                 sum(case when o.body->'value'->>'payment' like '%HIVE' then p.amount else 0 end) / 1000.0 as "paidHive"
          from hafbe_app.proposal_payments p
          join hafsql.haf_operations o on o.id = p.source_op
          where p.source_op > ${oldSourceOp}
            and p.source_op <= ${newSourceOp}
          group by 1, 2, 3
          order by 1, 2, 3
        ) t
      `) || []
    : []

  const paymentMap = new Map()
  for (const row of deltaRows) {
    const key = String(row.proposalId) + '|' + String(row.receiver || '')
    if (!paymentMap.has(key)) {
      paymentMap.set(key, {
        proposalId: Number(row.proposalId),
        receiver: row.receiver,
        paidHbd: 0,
        paidHive: 0
      })
    }
    const entry = paymentMap.get(key)
    entry.paidHbd += Number(row.paidHbd) || 0
    entry.paidHive += Number(row.paidHive) || 0
  }
  const newPayments = [...paymentMap.values()]
    .map(row => ({ ...row, paidHbd: round(row.paidHbd), paidHive: round(row.paidHive) }))
  const newYears = deltaRows

  const generatedAt = new Date().toISOString()
  const watermark = {
    sourceOp: hasNewPayments ? newSourceOp : oldSourceOp,
    paidAt: hasNewPayments ? (head?.paidAt || old.paidAt || null) : (old.paidAt || null),
    block: hasNewPayments ? (head?.block || old.block || null) : (old.block || null),
    transferId: hasNewTransfers ? newTransferId : oldTransferId
  }

  const ledger = mergePaymentDeltas(previous, {
    payments: newPayments,
    years: newYears,
    transfers: transferDelta,
    metadata,
    proposalsCreated: metadata.length,
    generatedAt,
    watermark
  })

  return {
    ledger,
    mode: 'incremental',
    changed: true,
    stats: {
      paymentGroups: newPayments.length,
      paidHbd: round(newPayments.reduce((sum, row) => sum + Number(row.paidHbd || 0), 0)),
      paidHive: round(newPayments.reduce((sum, row) => sum + Number(row.paidHive || 0), 0)),
      transfers: (Number(transferDelta.returnedHbd) || 0) + (Number(transferDelta.returnedHive) || 0)
    }
  }
}

async function readPrevious () {
  if (!existsSync(OUT)) return null
  try {
    return JSON.parse(await readFile(OUT, 'utf8'))
  } catch {
    return null
  }
}

async function writeLedger (ledger) {
  await mkdir(dirname(OUT), { recursive: true })
  const tmp = OUT + '.tmp'
  await writeFile(tmp, JSON.stringify(ledger, null, 2) + '\n')
  await rename(tmp, OUT)
}

async function main () {
  const args = new Set(process.argv.slice(2))
  const forceFull = args.has('--full')
  const previous = forceFull ? null : await readPrevious()

  let result
  const canIncrement = !forceFull &&
    previous &&
    Number(previous.schemaVersion) >= 2 &&
    previous.watermark &&
    previous.watermark.sourceOp

  if (canIncrement) {
    try {
      result = runIncremental(previous)
    } catch (error) {
      console.warn('Incremental refresh failed: ' + error.message)
      console.warn('Falling back to a full rebuild.')
      result = runFull('incremental fallback')
    }
  } else {
    result = runFull(
      forceFull
        ? '--full requested'
        : previous
          ? 'previous snapshot has no watermark'
          : 'no previous snapshot'
    )
  }

  if (!result.changed) {
    console.log('No new payouts since ' + (previous?.watermark?.paidAt || previous?.generatedAt || 'the last snapshot') + '; snapshot unchanged.')
    return
  }

  let errors = validateLedger(result.ledger)
  if (errors.length && result.mode === 'incremental') {
    console.warn('Incremental validation failed:\n - ' + errors.join('\n - '))
    console.warn('Falling back to a full rebuild.')
    result = runFull('incremental validation')
    errors = validateLedger(result.ledger)
  }
  if (errors.length) {
    throw new Error('DHF ledger validation failed:\n - ' + errors.join('\n - '))
  }

  await writeLedger(result.ledger)
  const totals = result.ledger.totals
  console.log((result.mode === 'full' ? 'Full rebuild' : 'Incremental refresh') + ' wrote ' + OUT)
  console.log('Reason: ' + (result.reason || (result.mode === 'incremental' ? 'watermark delta' : 'initial build')))
  if (result.mode === 'incremental') {
    console.log('Delta: ' + (result.stats.paymentGroups || 0) + ' payment groups / ' + (result.stats.paidHbd || 0).toLocaleString('en-US') + ' HBD + ' + (result.stats.paidHive || 0).toLocaleString('en-US') + ' HIVE')
  }
  console.log('Grants:  ' + totals.grantsHbd.toLocaleString('en-US') + ' HBD + ' + totals.grantsHive.toLocaleString('en-US') + ' HIVE across ' + totals.fundedProposals + ' proposals / ' + totals.receivers + ' receivers')
  console.log('Stabilizer: ' + totals.stabilizerHbd.toLocaleString('en-US') + ' HBD in; ' + result.ledger.stabilizer.returnedHbd.toLocaleString('en-US') + ' HBD + ' + result.ledger.stabilizer.returnedHive.toLocaleString('en-US') + ' HIVE returned')
  console.log('Years: ' + result.ledger.byYear.map(row => row.year + '=' + row.paidHbd.toLocaleString('en-US') + ' HBD/' + Number(row.paidHive || 0).toLocaleString('en-US') + ' HIVE').join(', '))
  console.log('Data through: ' + (result.ledger.dataThrough || result.ledger.generatedAt))
}

await main()
