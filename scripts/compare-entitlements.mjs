#!/usr/bin/env node
// Compare a custom-domain store with an entitlement store.
//
// This is the first shadow-read step: run it against a copy of the production
// `domains.json` and the entitlement service's `entitlements.json` before any
// traffic moves. It never writes either file.
//
//   node scripts/compare-entitlements.mjs \
//     --domains /tmp/domains.json \
//     --entitlements /tmp/entitlements.json
//
// Exit code 0 means every paid claim agrees. Exit code 1 means at least one
// claim is missing or differs; inspect the printed rows.

import { readFile } from 'node:fs/promises'
import { compareDomainStores, shadowSummary } from '../deploy/custom-domains/shadow.mjs'

function parseArgs (argv) {
  const args = { domains: '', entitlements: '', graceMs: 0, json: false, limit: 100 }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--json') { args.json = true; continue }
    if (arg === '--domains') { args.domains = argv[++index] || ''; continue }
    if (arg === '--entitlements') { args.entitlements = argv[++index] || ''; continue }
    if (arg === '--grace-ms') { args.graceMs = Number(argv[++index]) || 0; continue }
    if (arg === '--limit') { args.limit = Number(argv[++index]) || 100; continue }
    if (arg === '--help' || arg === '-h') { args.help = true; continue }
  }
  return args
}

async function readJson (file, label) {
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    throw new Error('Could not read the ' + label + ' store at ' + file + ': ' + error.message, { cause: error })
  }
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error('The ' + label + ' store at ' + file + ' is not valid JSON', { cause: error })
  }
}

function printTable (rows) {
  const columns = ['subject', 'reason', 'expected', 'actual']
  const widths = columns.map(column => column.length)
  const cells = rows.map(row => columns.map((column, index) => {
    const value = String(row[column] || '')
    widths[index] = Math.max(widths[index], value.length)
    return value
  }))
  const line = values => values.map((value, index) => value.padEnd(widths[index])).join('  ')
  console.log(line(columns))
  console.log(line(widths.map(width => '-'.repeat(width))))
  for (const row of cells) console.log(line(row))
}

function describe (value) {
  if (!value) return ''
  const status = value.status || '?'
  const paidThrough = value.paidThrough || '—'
  return status + ' / ' + paidThrough
}

async function main () {
  const args = parseArgs(process.argv.slice(2))
  if (args.help || !args.domains || !args.entitlements) {
    console.log('Usage: node scripts/compare-entitlements.mjs --domains <domains.json> --entitlements <entitlements.json> [--grace-ms N] [--json]')
    process.exit(args.help ? 0 : 2)
  }

  const domainStore = await readJson(args.domains, 'custom-domain')
  const entitlementStore = await readJson(args.entitlements, 'entitlement')
  const report = compareDomainStores(domainStore, entitlementStore, {
    graceMs: args.graceMs,
    limit: args.limit
  })

  if (args.json) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log(shadowSummary(report))
    if (report.results.length) {
      printTable(report.results.map(row => ({
        subject: row.subject,
        reason: row.reason,
        expected: describe(row.expected),
        actual: describe(row.actual)
      })))
    }
  }

  process.exit(report.ok ? 0 : 1)
}

main().catch(error => {
  console.error(error && error.message ? error.message : String(error))
  process.exit(2)
})
